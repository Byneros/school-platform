import { Router } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../utils/prisma.js";
import { getSchoolId, studentScope, withSchool } from "../utils/schoolDb.js";
import { requireAuth, requireRole } from "../middlewares/auth.js";
import { validate } from "../utils/validate.js";
import { createStudentSchema, updateStudentSchema } from "../schemas/students.js";

const router = Router();
const preschoolGrades = new Set(["PRE_JARDIN", "JARDIN", "TRANSICION"]);

function normalizeGroup(value?: string | null) {
  const normalized = String(value || "")
    .trim()
    .toUpperCase();
  return normalized || null;
}

function isValidGroupForGrade(gradeLevel: string, studentGroup: string | null) {
  if (!studentGroup) return true;
  if (preschoolGrades.has(gradeLevel)) return ["A", "B", "C"].includes(studentGroup);
  return ["1", "2", "3"].includes(studentGroup);
}

router.get("/", requireAuth, requireRole(["ADMIN", "TEACHER"]), async (_req, res) => {
  const page = Number(_req.query.page || 1);
  const pageSize = Number(_req.query.pageSize || 10);
  const search = String(_req.query.search || "").trim();
  const gradeLevel = String(_req.query.gradeLevel || "").trim();
  const excludeEnrolledYear = Number(_req.query.excludeEnrolledYear || 0);

  const normalizeGrade = (s: string) =>
    s
      .toUpperCase()
      .replace(/\s+/g, "_")
      .replace(/[ÁÀÂÄ]/g, "A")
      .replace(/[ÉÈÊË]/g, "E")
      .replace(/[ÍÌÎÏ]/g, "I")
      .replace(/[ÓÒÔÖ]/g, "O")
      .replace(/[ÚÙÛÜ]/g, "U")
      .replace(/Ñ/g, "N")
      .replace(/[°º]/g, "")
      .replace(/^GRADO_?/g, "");

  const gradeAliasMap: Record<string, string> = {
    "0": "TRANSICION",
    "1": "PRIMERO",
    "2": "SEGUNDO",
    "3": "TERCERO",
    "4": "CUARTO",
    "5": "QUINTO",
    "6": "SEXTO",
    "7": "SEPTIMO",
    "8": "OCTAVO",
    "9": "NOVENO",
    "10": "DECIMO",
    "11": "ONCE",
  };

  const rawGradeMatch = search ? normalizeGrade(search) : "";
  const gradeMatch = gradeAliasMap[rawGradeMatch] || rawGradeMatch;
  const isGrade = [
    "PRE_JARDIN",
    "JARDIN",
    "TRANSICION",
    "PRIMERO",
    "SEGUNDO",
    "TERCERO",
    "CUARTO",
    "QUINTO",
    "SEXTO",
    "SEPTIMO",
    "OCTAVO",
    "NOVENO",
    "DECIMO",
    "ONCE",
  ].includes(gradeMatch);

  const whereFromSearch: Prisma.StudentWhereInput = search
    ? {
        OR: [
          { fullName: { contains: search, mode: "insensitive" } },
          ...(isGrade ? [{ gradeLevel: gradeMatch as any }] : []),
        ],
      }
    : {};

  const finalWhere: Prisma.StudentWhereInput = {
    ...studentScope(_req),
    ...whereFromSearch,
    ...(gradeLevel ? { gradeLevel: gradeLevel as any } : {}),
    ...(excludeEnrolledYear
      ? { enrollments: { none: { year: excludeEnrolledYear, status: { not: "INACTIVE" } } } }
      : {}),
  };

  const [data, total] = await Promise.all([
    prisma.student.findMany({
      where: finalWhere,
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.student.count({ where: finalWhere }),
  ]);

  res.json({ data, total, page, pageSize });
});

router.get("/simple", requireAuth, requireRole(["TEACHER", "ADMIN"]), async (_req, res) => {
  const students = await prisma.student.findMany({
    where: studentScope(_req),
    select: {
      id: true,
      fullName: true,
      gradeLevel: true,
      studentGroup: true,
      enrollments: {
        select: { year: true },
        orderBy: [{ year: "desc" }, { id: "desc" }],
        take: 1,
      },
    },
    orderBy: { fullName: "asc" },
  });
  res.json(
    students.map((s) => ({
      id: s.id,
      fullName: s.fullName,
      gradeLevel: s.gradeLevel,
      studentGroup: s.studentGroup,
      latestYear: s.enrollments?.[0]?.year || null,
    }))
  );
});

router.get("/:id/profile", requireAuth, requireRole(["ADMIN", "TEACHER"]), async (req, res) => {
  const studentId = String(req.params.id || "").trim();
  if (!studentId) return res.status(400).json({ message: "Estudiante invalido" });

  const student = await prisma.student.findFirst({
    where: {
      id: studentId,
      ...studentScope(req),
    },
    include: {
      enrollments: {
        include: { class: true },
        orderBy: [{ year: "desc" }, { id: "desc" }],
        take: 1,
      },
    },
  });

  if (!student) return res.status(404).json({ message: "Estudiante no encontrado" });

  const latestEnrollment = student.enrollments[0];
  res.json({
    id: student.id,
    fullName: student.fullName,
    birthDate: student.birthDate,
    gradeLevel: student.gradeLevel,
    studentGroup: student.studentGroup,
    latestEnrollment: latestEnrollment
      ? {
          id: latestEnrollment.id,
          classId: latestEnrollment.classId,
          year: latestEnrollment.year,
          status: latestEnrollment.status,
          studentBirthPlaceDept: latestEnrollment.studentBirthPlaceDept,
          studentBirthPlaceCity: latestEnrollment.studentBirthPlaceCity,
          studentGender: latestEnrollment.studentGender,
          studentDocType: latestEnrollment.studentDocType,
          studentDocNumber: latestEnrollment.studentDocNumber,
          studentAddress: latestEnrollment.studentAddress,
          guardianFullName: latestEnrollment.guardianFullName,
          guardianDocType: latestEnrollment.guardianDocType,
          guardianDocNumber: latestEnrollment.guardianDocNumber,
          guardianRelation: latestEnrollment.guardianRelation,
          contactPhone: latestEnrollment.contactPhone,
          contactEmail: latestEnrollment.contactEmail,
        }
      : null,
  });
});

router.post(
  "/",
  requireAuth,
  requireRole(["ADMIN"]),
  validate(createStudentSchema),
  async (req, res) => {
    const { body } = (req as any).validated;
    const normalizedGroup = normalizeGroup(body.studentGroup);
    if (!isValidGroupForGrade(body.gradeLevel, normalizedGroup)) {
      return res.status(400).json({
        message: preschoolGrades.has(body.gradeLevel)
          ? "Para preescolar el grupo debe ser A, B o C"
          : "Para primaria/secundaria el grupo debe ser 1, 2 o 3",
      });
    }
    if (body.documentType && body.documentNumber) {
      const duplicate = await prisma.student.findFirst({
        where: {
          schoolId: getSchoolId(req),
          documentType: body.documentType,
          documentNumber: body.documentNumber,
        },
        select: { id: true },
      });
      if (duplicate) {
        return res.status(409).json({ message: "El documento ya pertenece a otro estudiante" });
      }
    }
    try {
      const student = await prisma.student.create({
        data: withSchool(req, {
          ...body,
          studentGroup: normalizedGroup,
        }),
      });
      return res.json(student);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return res.status(409).json({ message: "El documento ya pertenece a otro estudiante" });
      }
      throw error;
    }
  }
);

router.patch(
  "/:id",
  requireAuth,
  requireRole(["ADMIN"]),
  validate(updateStudentSchema),
  async (req, res) => {
    const { params, body } = (req as any).validated;
    const current = await prisma.student.findFirst({
      where: {
        id: params.id,
        ...studentScope(req),
      },
      select: {
        id: true,
        gradeLevel: true,
        studentGroup: true,
        documentType: true,
        documentNumber: true,
      },
    });
    if (!current) return res.status(404).json({ message: "Estudiante no encontrado" });

    const nextGradeLevel = body.gradeLevel || current.gradeLevel;
    const nextGroup =
      body.studentGroup !== undefined ? normalizeGroup(body.studentGroup) : current.studentGroup;
    if (!isValidGroupForGrade(nextGradeLevel, nextGroup)) {
      return res.status(400).json({
        message: preschoolGrades.has(nextGradeLevel)
          ? "Para preescolar el grupo debe ser A, B o C"
          : "Para primaria/secundaria el grupo debe ser 1, 2 o 3",
      });
    }

    const nextDocumentType = body.documentType ?? current.documentType;
    const nextDocumentNumber = body.documentNumber ?? current.documentNumber;
    if (Boolean(nextDocumentType) !== Boolean(nextDocumentNumber)) {
      return res.status(400).json({
        message: "El tipo y el número de documento deben indicarse juntos",
      });
    }
    if (nextDocumentType && nextDocumentNumber) {
      const duplicate = await prisma.student.findFirst({
        where: {
          schoolId: getSchoolId(req),
          documentType: nextDocumentType,
          documentNumber: nextDocumentNumber,
          id: { not: current.id },
        },
        select: { id: true },
      });
      if (duplicate) {
        return res.status(409).json({ message: "El documento ya pertenece a otro estudiante" });
      }
    }
    try {
      const student = await prisma.student.update({
        where: { id: params.id },
        data: {
          ...body,
          ...(body.studentGroup !== undefined
            ? { studentGroup: normalizeGroup(body.studentGroup) }
            : {}),
          ...(body.birthDate ? { birthDate: new Date(body.birthDate) } : {}),
        },
      });
      return res.json(student);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return res.status(409).json({ message: "El documento ya pertenece a otro estudiante" });
      }
      throw error;
    }
  }
);

router.delete("/:id", requireAuth, requireRole(["ADMIN"]), async (req, res) => {
  const studentId = String(req.params.id || "");
  if (!studentId) return res.status(400).json({ message: "Estudiante invalido" });

  try {
    const student = await prisma.student.findFirst({
      where: {
        id: studentId,
        ...studentScope(req),
      },
    });
    if (!student) return res.status(404).json({ message: "Estudiante no encontrado" });

    await prisma.$transaction(async (tx) => {
      await tx.guardian.deleteMany({ where: { studentId } });
      await tx.notification.updateMany({ where: { studentId }, data: { studentId: null } });
      await tx.studentObservation.deleteMany({ where: { studentId } });
      await tx.certificateRequest.deleteMany({ where: { studentId } });
      await tx.certificateIssue.deleteMany({ where: { studentId } });

      const enrollments = await tx.enrollment.findMany({
        where: { studentId },
        select: { id: true, admissionId: true },
      });
      const enrollmentIds = enrollments.map((e) => e.id);
      const admissionIds = enrollments.map((e) => e.admissionId).filter(Boolean) as string[];

      if (enrollmentIds.length) {
        await tx.academicClosureResult.deleteMany({
          where: { enrollmentId: { in: enrollmentIds } },
        });
        await tx.taskScore.deleteMany({ where: { enrollmentId: { in: enrollmentIds } } });
        await tx.attendance.deleteMany({ where: { enrollmentId: { in: enrollmentIds } } });
        await tx.grade.deleteMany({ where: { enrollmentId: { in: enrollmentIds } } });
        await tx.enrollment.deleteMany({ where: { id: { in: enrollmentIds } } });
      }

      if (admissionIds.length) {
        await tx.admission.updateMany({
          where: { id: { in: admissionIds } },
          data: { status: "APPROVED" },
        });
      }

      const invoices = await tx.invoice.findMany({ where: { studentId }, select: { id: true } });
      const invoiceIds = invoices.map((i) => i.id);
      if (invoiceIds.length) {
        await tx.payment.deleteMany({ where: { invoiceId: { in: invoiceIds } } });
        await tx.invoice.deleteMany({ where: { id: { in: invoiceIds } } });
      }

      await tx.student.delete({ where: { id: studentId } });
    });

    return res.json({ ok: true });
  } catch (error: any) {
    return res.status(400).json({
      message: error?.message || "No fue posible eliminar el estudiante",
    });
  }
});

export default router;
