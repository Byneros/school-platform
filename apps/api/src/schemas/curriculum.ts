import { z } from "zod";

export const gradeLevelSchema = z.enum([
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
]);

export type GradeLevel = z.infer<typeof gradeLevelSchema>;

const dbaGradeLevelSchema = z.enum([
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
]);

const learningRightIdsSchema = z.array(z.string().min(1)).max(100).default([]);

export const curriculumRightsQuerySchema = z.object({
  query: z.object({
    gradeLevel: gradeLevelSchema,
    area: z.string().trim().min(1).optional(),
    subject: z.string().trim().min(1).max(100).optional(),
    search: z.string().trim().max(120).optional(),
  }),
});

const customLearningRightFields = {
  area: z.string().trim().min(1).max(80),
  subject: z.string().trim().min(1).max(100),
  educationalLevel: z.string().trim().min(1).max(80).optional(),
  academicPeriod: z.enum(["P1", "P2", "P3", "P4"]).optional(),
  academicYear: z.number().int().min(2000).max(2200).optional(),
  code: z.string().trim().min(1).max(80),
  gradeLevel: gradeLevelSchema,
  statement: z.string().trim().min(1).max(10000),
  competencies: z.string().trim().max(10000).optional(),
  evidence: z.string().trim().max(10000).optional(),
  basedOnId: z.string().min(1).optional(),
};

export const createCustomLearningRightSchema = z.object({
  body: z.object(customLearningRightFields),
});

export const updateCustomLearningRightSchema = z
  .object({
    params: z.object({ id: z.string().min(1) }),
    body: z.object({
      area: customLearningRightFields.area.optional(),
      subject: customLearningRightFields.subject.optional(),
      educationalLevel: customLearningRightFields.educationalLevel,
      academicPeriod: customLearningRightFields.academicPeriod,
      academicYear: customLearningRightFields.academicYear,
      code: customLearningRightFields.code.optional(),
      gradeLevel: customLearningRightFields.gradeLevel.optional(),
      statement: customLearningRightFields.statement.optional(),
      competencies: customLearningRightFields.competencies,
      evidence: customLearningRightFields.evidence,
      basedOnId: customLearningRightFields.basedOnId.nullable().optional(),
    }),
  })
  .refine((data) => Object.keys(data.body).length > 0, {
    message: "Debe incluir al menos un campo para actualizar",
  });

export const reviewLearningRightSchema = z.object({
  params: z.object({ id: z.string().min(1) }),
  body: z.object({
    decision: z.enum(["APPROVE", "RETURN", "ARCHIVE"]),
    comment: z.string().trim().max(2000).optional(),
  }),
});

export const curriculumReviewerSchema = z.object({
  body: z.object({ userId: z.string().min(1) }),
});

export const curriculumReviewerPathSchema = z.object({
  params: z.object({ userId: z.string().min(1) }),
});

export const learningRightPathSchema = z.object({
  params: z.object({ id: z.string().min(1) }),
});

const lessonPlanFields = {
  gradeLevel: gradeLevelSchema,
  group: z.string().trim().max(50).optional(),
  subject: z.string().trim().min(1).max(100),
  title: z.string().trim().min(1).max(180),
  objectives: z.string().trim().min(1).max(10000),
  activities: z.string().trim().min(1).max(20000),
  resources: z.string().trim().max(10000).optional(),
  evaluationCriteria: z.string().trim().max(10000).optional(),
  learningRightIds: learningRightIdsSchema,
};

export const createLessonPlanSchema = z.object({
  body: z.object(lessonPlanFields),
});

export const updateLessonPlanSchema = z
  .object({
    params: z.object({ id: z.string().min(1) }),
    body: z.object({
      gradeLevel: gradeLevelSchema.optional(),
      group: z.string().trim().max(50).optional(),
      subject: z.string().trim().min(1).max(100).optional(),
      title: z.string().trim().min(1).max(180).optional(),
      objectives: z.string().trim().min(1).max(10000).optional(),
      activities: z.string().trim().min(1).max(20000).optional(),
      resources: z.string().trim().max(10000).optional(),
      evaluationCriteria: z.string().trim().max(10000).optional(),
      learningRightIds: z.array(z.string().min(1)).max(100).optional(),
      status: z.enum(["DRAFT", "READY"]).optional(),
    }),
  })
  .refine((data) => Object.keys(data.body).length > 0, {
    message: "Debe incluir al menos un campo para actualizar",
  });

export const deleteLessonPlanSchema = z.object({
  params: z.object({ id: z.string().min(1) }),
});

export const curriculumProgressQuerySchema = z.object({
  query: z.object({
    gradeLevel: gradeLevelSchema,
    group: z.string().trim().max(50).optional(),
    period: z.string().trim().min(1).max(20).default("P1"),
  }),
});

const sourceImportSchema = z.object({
  area: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(300),
  authority: z.string().trim().min(1).max(200),
  sourceUrl: z
    .string()
    .url()
    .refine(
      (value) => {
        try {
          const hostname = new URL(value).hostname.toLowerCase();
          return (
            value.startsWith("https://") &&
            (hostname === "colombiaaprende.edu.co" ||
              hostname.endsWith(".colombiaaprende.edu.co") ||
              hostname === "mineducacion.gov.co" ||
              hostname.endsWith(".mineducacion.gov.co"))
          );
        } catch {
          return false;
        }
      },
      {
        message: "La fuente debe usar HTTPS y un dominio oficial de Colombia Aprende o el MEN",
      }
    ),
  sourceDocumentSha256: z.string().regex(/^[a-f0-9]{64}$/i),
  verifiedBy: z.string().trim().min(1).max(200),
  edition: z.string().trim().min(1).max(120),
  publishedAt: z.string().date().optional(),
  verifiedAt: z.string().date(),
  attribution: z.string().trim().min(1).max(500),
  termsUrl: z
    .string()
    .url()
    .refine((value) => value.startsWith("https://"), { message: "Los terminos deben usar HTTPS" })
    .optional(),
  rightsNote: z.string().trim().min(1).max(1000),
  rights: z
    .array(
      z.object({
        code: z.string().trim().min(1).max(80),
        subject: z.string().trim().min(1).max(100),
        gradeLevel: dbaGradeLevelSchema,
        statement: z.string().trim().min(1).max(10000),
        sourceLocator: z.string().trim().min(1).max(300),
      })
    )
    .min(1)
    .max(1000),
});

export const curriculumImportFileSchema = z
  .object({
    formatVersion: z.literal(1),
    sources: z.array(sourceImportSchema).min(1).max(20),
  })
  .superRefine((data, context) => {
    const totalRights = data.sources.reduce((total, source) => total + source.rights.length, 0);
    if (totalRights > 10000) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sources"],
        message: "El archivo no puede superar 10000 derechos DBA por importacion.",
      });
    }
  });
