import { z } from "zod";

export const createStudentSchema = z.object({
  body: z.object({
    fullName: z.string().min(1),
    documentType: z.string().trim().min(1).optional(),
    documentNumber: z.string().trim().min(1).optional(),
    gradeLevel: z.enum([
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
    ]),
    studentGroup: z.string().trim().min(1).max(1).optional(),
    birthDate: z.string().datetime().optional(),
    isActive: z.boolean().optional(),
  }),
}).superRefine(({ body }, ctx) => {
  if (Boolean(body.documentType) !== Boolean(body.documentNumber)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["body", "documentType"],
      message: "El tipo y el número de documento deben indicarse juntos",
    });
  }
});

export const updateStudentSchema = z.object({
  params: z.object({
    id: z.string().min(1),
  }),
  body: z.object({
    fullName: z.string().min(1).optional(),
    documentType: z.string().trim().min(1).optional(),
    documentNumber: z.string().trim().min(1).optional(),
    gradeLevel: z
      .enum([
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
      ])
      .optional(),
    studentGroup: z.string().trim().min(1).max(1).optional(),
    birthDate: z.string().datetime().optional(),
    isActive: z.boolean().optional(),
  }),
});
