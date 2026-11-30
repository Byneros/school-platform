import { Router, type Request, type Response } from "express";
import type { Prisma } from "@prisma/client";

import {
  createCustomLearningRightSchema,
  curriculumRightsQuerySchema,
  curriculumReviewerPathSchema,
  curriculumReviewerSchema,
  type GradeLevel,
  learningRightPathSchema,
  reviewLearningRightSchema,
  updateCustomLearningRightSchema,
} from "../schemas/curriculum.js";
import { requireAuth, requireRole } from "../middlewares/auth.js";
import { validate } from "../utils/validate.js";
import prisma from "../utils/prisma.js";

const teacherRouter = Router();
const adminRouter = Router();
const adminCatalogRouter = Router();

function normalized(value: unknown) {
  return String(value || "")
    .trim()
    .toLocaleLowerCase("es")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function schoolContext(req: Request, res: Response) {
  const schoolId = String(req.schoolId || "").trim();
  if (!schoolId) {
    res.status(403).json({ message: "Se requiere contexto institucional para esta operacion." });
    return null;
  }
  return schoolId;
}

function getScheduleSlots(subjectSchedules: unknown) {
  if (
    !subjectSchedules ||
    typeof subjectSchedules !== "object" ||
    Array.isArray(subjectSchedules)
  ) {
    return [];
  }
  const slots: Array<{ subject: string; gradeLevel: string; group: string }> = [];
  for (const [subject, rawSlots] of Object.entries(subjectSchedules as Record<string, unknown>)) {
    const entries = Array.isArray(rawSlots) ? rawSlots : [rawSlots];
    for (const entry of entries) {
      if (!entry || typeof entry !== "object") continue;
      const slot = entry as Record<string, unknown>;
      const gradeLevel = String(slot.gradeLevel || "")
        .trim()
        .toUpperCase();
      if (!gradeLevel) continue;
      slots.push({
        subject,
        gradeLevel,
        group: String(slot.group || "").trim(),
      });
    }
  }
  return slots;
}

async function findTeacher(userId: string, schoolId: string) {
  return prisma.teacher.findFirst({
    where: { userId, schoolId },
    select: { id: true, schoolId: true, subjects: true, subjectSchedules: true },
  });
}

function isAssignedTo(
  teacher: NonNullable<Awaited<ReturnType<typeof findTeacher>>>,
  gradeLevel: string,
  subject: string
) {
  const slots = getScheduleSlots(teacher.subjectSchedules);
  const normalizedSubject = normalized(subject);
  return slots.some(
    (slot) => slot.gradeLevel === gradeLevel && normalized(slot.subject) === normalizedSubject
  );
}

async function isReviewer(userId: string, schoolId: string, role: string) {
  if (role === "ADMIN") return true;
  const grant = await prisma.curriculumReviewer.findUnique({
    where: { schoolId_userId: { schoolId, userId } },
    select: { userId: true },
  });
  return Boolean(grant);
}

function snapshotOf(right: {
  id: string;
  sourceId: string | null;
  schoolId: string | null;
  createdById: string | null;
  reviewedById: string | null;
  basedOnId: string | null;
  area: string;
  subject: string | null;
  educationalLevel: string | null;
  academicPeriod: string | null;
  academicYear: number | null;
  code: string;
  gradeLevel: string;
  statement: string;
  competencies: string | null;
  evidence: string | null;
  sourceLocator: string | null;
  contentOrigin: string;
  status: string;
  reviewComment: string | null;
  submittedAt: Date | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): Prisma.InputJsonObject {
  return {
    id: right.id,
    sourceId: right.sourceId,
    schoolId: right.schoolId,
    createdById: right.createdById,
    reviewedById: right.reviewedById,
    basedOnId: right.basedOnId,
    area: right.area,
    subject: right.subject,
    educationalLevel: right.educationalLevel,
    academicPeriod: right.academicPeriod,
    academicYear: right.academicYear,
    code: right.code,
    gradeLevel: right.gradeLevel,
    statement: right.statement,
    competencies: right.competencies,
    evidence: right.evidence,
    sourceLocator: right.sourceLocator,
    contentOrigin: right.contentOrigin,
    status: right.status,
    reviewComment: right.reviewComment,
    submittedAt: right.submittedAt?.toISOString() || null,
    reviewedAt: right.reviewedAt?.toISOString() || null,
    createdAt: right.createdAt.toISOString(),
    updatedAt: right.updatedAt.toISOString(),
  };
}

async function addVersion(
  tx: Prisma.TransactionClient,
  right: Parameters<typeof snapshotOf>[0],
  changedById: string,
  changeReason: string | null = null
) {
  const latest = await tx.basicLearningRightVersion.findFirst({
    where: { learningRightId: right.id },
    orderBy: { version: "desc" },
    select: { version: true },
  });
  await tx.basicLearningRightVersion.create({
    data: {
      learningRightId: right.id,
      version: (latest?.version || 0) + 1,
      snapshot: snapshotOf(right),
      changedById,
      changeReason,
    },
  });
}

teacherRouter.get(
  "/rights",
  requireAuth,
  requireRole(["TEACHER", "ADMIN"]),
  validate(curriculumRightsQuerySchema),
  async (req, res) => {
    const schoolId = schoolContext(req, res);
    if (!schoolId) return;
    const auth = req.auth!;
    const { query } = req.validated as {
      query: {
        gradeLevel: GradeLevel;
        area?: string;
        subject?: string;
        search?: string;
      };
    };

    let visibility: Prisma.BasicLearningRightWhereInput;
    let reviewerAccess = auth.role === "ADMIN";
    if (auth.role === "TEACHER") {
      const teacher = await findTeacher(auth.userId, schoolId);
      if (!teacher)
        return res.status(403).json({ message: "Docente no encontrado en la institucion." });
      const reviewer = await isReviewer(auth.userId, schoolId, auth.role);
      reviewerAccess = reviewer;
      const slots = getScheduleSlots(teacher.subjectSchedules);
      const subjectsForGrade = Array.from(
        new Set(
          slots.filter((slot) => slot.gradeLevel === query.gradeLevel).map((slot) => slot.subject)
        )
      );
      if (
        !reviewer &&
        (subjectsForGrade.length === 0 ||
          (query.subject &&
            !subjectsForGrade.some((subject) => normalized(subject) === normalized(query.subject))))
      ) {
        return res.status(403).json({ message: "No tienes asignada esa area o grado." });
      }
      const subjects = reviewer
        ? query.subject
          ? [query.subject]
          : undefined
        : query.subject
          ? [query.subject]
          : subjectsForGrade;
      visibility = {
        OR: [
          { sourceId: { not: null }, schoolId: null, status: "APPROVED" },
          { schoolId, status: "APPROVED" },
          {
            schoolId,
            createdById: auth.userId,
            status: { in: ["DRAFT", "CHANGES_REQUESTED", "PENDING_REVIEW"] },
          },
          ...(reviewer ? [{ schoolId, status: "PENDING_REVIEW" as const }] : []),
        ],
        ...(subjects ? { subject: { in: subjects, mode: "insensitive" as const } } : {}),
      };
    } else {
      visibility = { OR: [{ schoolId: null, status: "APPROVED" }, { schoolId }] };
      if (query.subject) visibility.subject = query.subject;
    }

    const rights = await prisma.basicLearningRight.findMany({
      where: {
        AND: [
          visibility,
          { gradeLevel: query.gradeLevel },
          ...(query.area ? [{ area: query.area }] : []),
          ...(query.subject
            ? [{ subject: { equals: query.subject, mode: "insensitive" as const } }]
            : []),
          ...(query.search
            ? [
                {
                  OR: [
                    { code: { contains: query.search, mode: "insensitive" as const } },
                    { statement: { contains: query.search, mode: "insensitive" as const } },
                  ],
                },
              ]
            : []),
        ],
      },
      include: {
        source: true,
        createdBy: { select: { id: true, fullName: true } },
        reviewedBy: { select: { id: true, fullName: true } },
      },
      orderBy: [{ area: "asc" }, { subject: "asc" }, { code: "asc" }],
      take: 500,
    });
    res.json(
      rights.map((right) => ({
        ...right,
        isOwner: right.createdById === auth.userId,
        canReview:
          reviewerAccess && right.schoolId === schoolId && right.createdById !== auth.userId,
      }))
    );
  }
);

teacherRouter.post(
  "/rights",
  requireAuth,
  requireRole(["TEACHER"]),
  validate(createCustomLearningRightSchema),
  async (req, res) => {
    const schoolId = schoolContext(req, res);
    if (!schoolId) return;
    const auth = req.auth!;
    const { body } = req.validated as {
      body: {
        area: string;
        subject: string;
        educationalLevel?: string;
        academicPeriod?: string;
        academicYear?: number;
        code: string;
        gradeLevel: GradeLevel;
        statement: string;
        competencies?: string;
        evidence?: string;
        basedOnId?: string;
      };
    };
    const teacher = await findTeacher(auth.userId, schoolId);
    if (!teacher || !isAssignedTo(teacher, body.gradeLevel, body.subject)) {
      return res.status(403).json({ message: "No tienes asignada esa asignatura y grado." });
    }
    if (body.basedOnId) {
      const baseRight = await prisma.basicLearningRight.findFirst({
        where: {
          id: body.basedOnId,
          gradeLevel: body.gradeLevel,
          sourceId: { not: null },
          schoolId: null,
          status: "APPROVED",
        },
      });
      if (!baseRight) {
        return res
          .status(400)
          .json({ message: "La referencia oficial no existe o no corresponde al grado." });
      }
    }

    try {
      const created = await prisma.$transaction(async (tx) => {
        const right = await tx.basicLearningRight.create({
          data: {
            schoolId,
            createdById: auth.userId,
            basedOnId: body.basedOnId || null,
            area: body.area,
            subject: body.subject,
            educationalLevel: body.educationalLevel || null,
            academicPeriod: body.academicPeriod || null,
            academicYear: body.academicYear || null,
            code: body.code,
            gradeLevel: body.gradeLevel,
            statement: body.statement,
            competencies: body.competencies || null,
            evidence: body.evidence || null,
            contentOrigin: body.basedOnId ? "ADAPTED" : "CUSTOM",
            status: "DRAFT",
          },
        });
        await addVersion(tx, right, auth.userId, "Creacion de borrador");
        await tx.curriculumAuditEvent.create({
          data: {
            schoolId,
            learningRightId: right.id,
            actorId: auth.userId,
            action: "CREATED",
            metadata: { status: right.status, contentOrigin: right.contentOrigin },
          },
        });
        return right;
      });
      res.status(201).json(created);
    } catch (error) {
      if ((error as { code?: string })?.code === "P2002") {
        return res
          .status(409)
          .json({ message: "Ya existe un DBA con ese codigo y grado en la institucion." });
      }
      throw error;
    }
  }
);

teacherRouter.patch(
  "/rights/:id",
  requireAuth,
  requireRole(["TEACHER"]),
  validate(updateCustomLearningRightSchema),
  async (req, res) => {
    const schoolId = schoolContext(req, res);
    if (!schoolId) return;
    const auth = req.auth!;
    const { params, body } = req.validated as {
      params: { id: string };
      body: Record<string, unknown>;
    };
    const current = await prisma.basicLearningRight.findFirst({
      where: {
        id: params.id,
        schoolId,
        createdById: auth.userId,
        status: { in: ["DRAFT", "CHANGES_REQUESTED"] },
      },
    });
    if (!current) {
      return res.status(404).json({ message: "DBA editable no encontrado." });
    }
    const nextGrade = String(body.gradeLevel || current.gradeLevel);
    const nextSubject = String(body.subject || current.subject || "");
    const teacher = await findTeacher(auth.userId, schoolId);
    if (!teacher || !isAssignedTo(teacher, nextGrade, nextSubject)) {
      return res.status(403).json({ message: "No tienes asignada esa asignatura y grado." });
    }
    const basedOnId = body.basedOnId === undefined ? current.basedOnId : body.basedOnId;
    if (basedOnId) {
      const baseRight = await prisma.basicLearningRight.findFirst({
        where: {
          id: String(basedOnId),
          gradeLevel: nextGrade as GradeLevel,
          sourceId: { not: null },
          schoolId: null,
          status: "APPROVED",
        },
      });
      if (!baseRight) {
        return res
          .status(400)
          .json({ message: "La referencia oficial no existe o no corresponde al grado." });
      }
    }

    try {
      const updated = await prisma.$transaction(async (tx) => {
        const changed = await tx.basicLearningRight.updateMany({
          where: {
            id: current.id,
            schoolId,
            createdById: auth.userId,
            status: { in: ["DRAFT", "CHANGES_REQUESTED"] },
          },
          data: {
            ...(body.area !== undefined ? { area: String(body.area) } : {}),
            ...(body.subject !== undefined ? { subject: String(body.subject) } : {}),
            ...(body.educationalLevel !== undefined
              ? { educationalLevel: body.educationalLevel as string }
              : {}),
            ...(body.academicPeriod !== undefined
              ? { academicPeriod: body.academicPeriod as string }
              : {}),
            ...(body.academicYear !== undefined
              ? { academicYear: body.academicYear as number }
              : {}),
            ...(body.code !== undefined ? { code: String(body.code) } : {}),
            ...(body.gradeLevel !== undefined ? { gradeLevel: body.gradeLevel as GradeLevel } : {}),
            ...(body.statement !== undefined ? { statement: String(body.statement) } : {}),
            ...(body.competencies !== undefined
              ? { competencies: body.competencies as string }
              : {}),
            ...(body.evidence !== undefined ? { evidence: body.evidence as string } : {}),
            ...(body.basedOnId !== undefined
              ? {
                  basedOnId: (body.basedOnId as string | null) || null,
                  contentOrigin: body.basedOnId ? "ADAPTED" : "CUSTOM",
                }
              : {}),
            reviewComment: null,
          },
        });
        if (!changed.count) return null;
        const right = await tx.basicLearningRight.findUniqueOrThrow({
          where: { id: current.id },
        });
        await addVersion(tx, right, auth.userId, "Edicion de borrador");
        await tx.curriculumAuditEvent.create({
          data: { schoolId, learningRightId: right.id, actorId: auth.userId, action: "UPDATED" },
        });
        return right;
      });
      if (!updated) {
        return res.status(409).json({ message: "El DBA cambio de estado y ya no puede editarse." });
      }
      res.json(updated);
    } catch (error) {
      if ((error as { code?: string })?.code === "P2002") {
        return res
          .status(409)
          .json({ message: "Ya existe un DBA con ese codigo y grado en la institucion." });
      }
      throw error;
    }
  }
);

teacherRouter.post(
  "/rights/:id/submit",
  requireAuth,
  requireRole(["TEACHER"]),
  validate(learningRightPathSchema),
  async (req, res) => {
    const schoolId = schoolContext(req, res);
    if (!schoolId) return;
    const auth = req.auth!;
    const { id } = req.params;
    const current = await prisma.basicLearningRight.findFirst({
      where: {
        id,
        schoolId,
        createdById: auth.userId,
        status: { in: ["DRAFT", "CHANGES_REQUESTED"] },
      },
    });
    if (!current) return res.status(404).json({ message: "DBA editable no encontrado." });
    const updated = await prisma.$transaction(async (tx) => {
      const changed = await tx.basicLearningRight.updateMany({
        where: {
          id: current.id,
          schoolId,
          createdById: auth.userId,
          status: { in: ["DRAFT", "CHANGES_REQUESTED"] },
        },
        data: { status: "PENDING_REVIEW", submittedAt: new Date(), reviewComment: null },
      });
      if (!changed.count) return null;
      const right = await tx.basicLearningRight.findUniqueOrThrow({
        where: { id: current.id },
      });
      await tx.curriculumAuditEvent.create({
        data: {
          schoolId,
          learningRightId: right.id,
          actorId: auth.userId,
          action: "SUBMITTED",
          metadata: { fromStatus: current.status },
        },
      });
      return right;
    });
    if (!updated) {
      return res
        .status(409)
        .json({ message: "El DBA cambio de estado antes de enviarse a revision." });
    }
    res.json(updated);
  }
);

teacherRouter.post(
  "/rights/:id/review",
  requireAuth,
  requireRole(["TEACHER", "ADMIN"]),
  validate(reviewLearningRightSchema),
  async (req, res) => {
    const schoolId = schoolContext(req, res);
    if (!schoolId) return;
    const auth = req.auth!;
    const { params, body } = req.validated as {
      params: { id: string };
      body: { decision: "APPROVE" | "RETURN" | "ARCHIVE"; comment?: string };
    };
    if (!(await isReviewer(auth.userId, schoolId, auth.role))) {
      return res.status(403).json({ message: "No tienes permisos de revision curricular." });
    }
    if (body.decision === "RETURN" && !body.comment?.trim()) {
      return res.status(400).json({ message: "Indica las correcciones solicitadas." });
    }
    const right = await prisma.basicLearningRight.findFirst({
      where: {
        id: params.id,
        schoolId,
        ...(body.decision === "ARCHIVE" ? { status: "APPROVED" } : { status: "PENDING_REVIEW" }),
      },
    });
    if (!right)
      return res.status(404).json({ message: "DBA pendiente de revision no encontrado." });
    if (right.createdById === auth.userId) {
      return res.status(403).json({ message: "No puedes aprobar o revisar tu propio DBA." });
    }
    const status =
      body.decision === "APPROVE"
        ? "APPROVED"
        : body.decision === "RETURN"
          ? "CHANGES_REQUESTED"
          : "ARCHIVED";
    const action =
      body.decision === "APPROVE"
        ? "APPROVED"
        : body.decision === "RETURN"
          ? "CHANGES_REQUESTED"
          : "ARCHIVED";
    const updated = await prisma.$transaction(async (tx) => {
      const changed = await tx.basicLearningRight.updateMany({
        where: {
          id: right.id,
          schoolId,
          ...(body.decision === "ARCHIVE" ? { status: "APPROVED" } : { status: "PENDING_REVIEW" }),
        },
        data: {
          status,
          reviewedById: auth.userId,
          reviewedAt: new Date(),
          reviewComment: body.comment?.trim() || null,
        },
      });
      if (!changed.count) return null;
      const nextRight = await tx.basicLearningRight.findUniqueOrThrow({
        where: { id: right.id },
      });
      await tx.curriculumAuditEvent.create({
        data: {
          schoolId,
          learningRightId: right.id,
          actorId: auth.userId,
          action,
          metadata: { fromStatus: right.status, comment: body.comment?.trim() || null },
        },
      });
      return nextRight;
    });
    if (!updated) {
      return res
        .status(409)
        .json({ message: "El DBA fue revisado por otra persona antes de esta decision." });
    }
    res.json(updated);
  }
);

teacherRouter.get(
  "/rights/:id/versions",
  requireAuth,
  requireRole(["TEACHER", "ADMIN"]),
  validate(learningRightPathSchema),
  async (req, res) => {
    const schoolId = schoolContext(req, res);
    if (!schoolId) return;
    const auth = req.auth!;
    const right = await prisma.basicLearningRight.findFirst({
      where: {
        id: req.params.id,
        OR: [{ schoolId }, { schoolId: null, sourceId: { not: null }, status: "APPROVED" }],
      },
    });
    if (!right) return res.status(404).json({ message: "DBA no encontrado." });
    if (auth.role === "TEACHER") {
      const reviewer = await isReviewer(auth.userId, schoolId, auth.role);
      const teacher = await findTeacher(auth.userId, schoolId);
      const isOwner = right.createdById === auth.userId;
      const isAssigned =
        teacher && right.subject ? isAssignedTo(teacher, right.gradeLevel, right.subject) : false;
      const isVisible =
        isOwner ||
        (reviewer && right.schoolId === schoolId) ||
        (isAssigned &&
          (right.status === "APPROVED" ||
            (right.status === "PENDING_REVIEW" && reviewer) ||
            (right.schoolId === null && right.sourceId !== null)));
      if (!isVisible) return res.status(404).json({ message: "DBA no encontrado." });
    }
    const versions = await prisma.basicLearningRightVersion.findMany({
      where: { learningRightId: right.id },
      orderBy: { version: "desc" },
      include: { changedBy: { select: { id: true, fullName: true } } },
    });
    res.json(versions);
  }
);

adminCatalogRouter.get("/summary", requireAuth, requireRole(["ADMIN"]), async (_req, res) => {
  const [officialRights, sources] = await Promise.all([
    prisma.basicLearningRight.count({
      where: { sourceId: { not: null }, contentOrigin: "OFFICIAL", status: "APPROVED" },
    }),
    prisma.curriculumSource.count(),
  ]);
  res.json({ officialRights, sources });
});

adminRouter.get("/", requireAuth, requireRole(["ADMIN"]), async (req, res) => {
  const schoolId = schoolContext(req, res);
  if (!schoolId) return;
  const reviewers = await prisma.curriculumReviewer.findMany({
    where: { schoolId },
    include: { user: { select: { id: true, fullName: true, email: true, role: true } } },
    orderBy: { createdAt: "asc" },
  });
  res.json(reviewers);
});

adminRouter.post(
  "/",
  requireAuth,
  requireRole(["ADMIN"]),
  validate(curriculumReviewerSchema),
  async (req, res) => {
    const schoolId = schoolContext(req, res);
    if (!schoolId) return;
    const auth = req.auth!;
    const { body } = req.validated as { body: { userId: string } };
    const target = await prisma.user.findFirst({
      where: { id: body.userId, schoolId, role: "TEACHER", isActive: true },
      select: { id: true },
    });
    if (!target) {
      return res
        .status(400)
        .json({ message: "El revisor debe ser un docente activo de esta institucion." });
    }
    try {
      const grant = await prisma.curriculumReviewer.create({
        data: { schoolId, userId: target.id, grantedByUserId: auth.userId },
      });
      res.status(201).json(grant);
    } catch (error) {
      if ((error as { code?: string })?.code === "P2002") {
        return res
          .status(409)
          .json({ message: "El docente ya tiene permisos de revision curricular." });
      }
      throw error;
    }
  }
);

adminRouter.delete(
  "/:userId",
  requireAuth,
  requireRole(["ADMIN"]),
  validate(curriculumReviewerPathSchema),
  async (req, res) => {
    const schoolId = schoolContext(req, res);
    if (!schoolId) return;
    const { params } = req.validated as { params: { userId: string } };
    const removed = await prisma.curriculumReviewer.deleteMany({
      where: { schoolId, userId: params.userId },
    });
    if (!removed.count)
      return res.status(404).json({ message: "Permiso de revision no encontrado." });
    res.status(204).send();
  }
);

export {
  teacherRouter as teacherCurriculumRoutes,
  adminRouter as adminCurriculumReviewerRoutes,
  adminCatalogRouter as adminCurriculumCatalogRoutes,
};
