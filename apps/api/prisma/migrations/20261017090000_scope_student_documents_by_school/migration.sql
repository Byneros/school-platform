DROP INDEX IF EXISTS "Student_documentNumber_key";

CREATE UNIQUE INDEX "Student_schoolId_documentType_documentNumber_key"
  ON "Student"("schoolId", "documentType", "documentNumber");

CREATE INDEX "Student_schoolId_documentNumber_idx"
  ON "Student"("schoolId", "documentNumber");
