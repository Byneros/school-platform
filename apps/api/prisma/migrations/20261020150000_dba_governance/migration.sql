ALTER TYPE "CurriculumContentOrigin" ADD VALUE 'CUSTOM';
CREATE TYPE "CurriculumRecordStatus" AS ENUM (
    'DRAFT',
    'PENDING_REVIEW',
    'APPROVED',
    'CHANGES_REQUESTED',
    'ARCHIVED'
);
CREATE TYPE "CurriculumAuditAction" AS ENUM (
    'CREATED',
    'UPDATED',
    'SUBMITTED',
    'APPROVED',
    'CHANGES_REQUESTED',
    'ARCHIVED'
);

ALTER TABLE "BasicLearningRight"
    ALTER COLUMN "sourceId" DROP NOT NULL,
    ADD COLUMN "schoolId" TEXT,
    ADD COLUMN "createdById" TEXT,
    ADD COLUMN "reviewedById" TEXT,
    ADD COLUMN "basedOnId" TEXT,
    ADD COLUMN "area" TEXT,
    ADD COLUMN "subject" TEXT,
    ADD COLUMN "educationalLevel" TEXT,
    ADD COLUMN "academicPeriod" TEXT,
    ADD COLUMN "academicYear" INTEGER,
    ADD COLUMN "competencies" TEXT,
    ADD COLUMN "evidence" TEXT,
    ADD COLUMN "status" "CurriculumRecordStatus" NOT NULL DEFAULT 'DRAFT',
    ADD COLUMN "reviewComment" TEXT,
    ADD COLUMN "submittedAt" TIMESTAMP(3),
    ADD COLUMN "reviewedAt" TIMESTAMP(3);

UPDATE "BasicLearningRight" AS learning_right
SET "area" = curriculum_source."area",
    "status" = 'APPROVED'
FROM "CurriculumSource" AS curriculum_source
WHERE learning_right."sourceId" = curriculum_source."id";

ALTER TABLE "BasicLearningRight" ALTER COLUMN "area" SET NOT NULL;

CREATE TABLE "BasicLearningRightVersion" (
    "id" TEXT NOT NULL,
    "learningRightId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "changeReason" TEXT,
    "changedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BasicLearningRightVersion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CurriculumReviewer" (
    "schoolId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "grantedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CurriculumReviewer_pkey" PRIMARY KEY ("schoolId", "userId")
);

CREATE TABLE "CurriculumAuditEvent" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "learningRightId" TEXT NOT NULL,
    "actorId" TEXT,
    "action" "CurriculumAuditAction" NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CurriculumAuditEvent_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "LessonPlan"
    ADD COLUMN "academicYear" INTEGER,
    ADD COLUMN "academicPeriod" TEXT,
    ADD COLUMN "classId" TEXT;

CREATE UNIQUE INDEX "BasicLearningRight_schoolId_gradeLevel_code_key"
    ON "BasicLearningRight"("schoolId", "gradeLevel", "code");
CREATE INDEX "BasicLearningRight_schoolId_gradeLevel_area_status_idx"
    ON "BasicLearningRight"("schoolId", "gradeLevel", "area", "status");
CREATE INDEX "BasicLearningRight_createdById_status_idx"
    ON "BasicLearningRight"("createdById", "status");
CREATE UNIQUE INDEX "BasicLearningRightVersion_learningRightId_version_key"
    ON "BasicLearningRightVersion"("learningRightId", "version");
CREATE INDEX "BasicLearningRightVersion_changedById_createdAt_idx"
    ON "BasicLearningRightVersion"("changedById", "createdAt");
CREATE INDEX "CurriculumReviewer_userId_idx" ON "CurriculumReviewer"("userId");
CREATE INDEX "CurriculumAuditEvent_schoolId_learningRightId_createdAt_idx"
    ON "CurriculumAuditEvent"("schoolId", "learningRightId", "createdAt");
CREATE INDEX "CurriculumAuditEvent_actorId_createdAt_idx"
    ON "CurriculumAuditEvent"("actorId", "createdAt");
CREATE INDEX "LessonPlan_classId_academicYear_academicPeriod_idx"
    ON "LessonPlan"("classId", "academicYear", "academicPeriod");

ALTER TABLE "BasicLearningRight" ADD CONSTRAINT "BasicLearningRight_schoolId_fkey"
    FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BasicLearningRight" ADD CONSTRAINT "BasicLearningRight_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BasicLearningRight" ADD CONSTRAINT "BasicLearningRight_reviewedById_fkey"
    FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BasicLearningRight" ADD CONSTRAINT "BasicLearningRight_basedOnId_fkey"
    FOREIGN KEY ("basedOnId") REFERENCES "BasicLearningRight"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BasicLearningRightVersion" ADD CONSTRAINT "BasicLearningRightVersion_learningRightId_fkey"
    FOREIGN KEY ("learningRightId") REFERENCES "BasicLearningRight"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BasicLearningRightVersion" ADD CONSTRAINT "BasicLearningRightVersion_changedById_fkey"
    FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CurriculumReviewer" ADD CONSTRAINT "CurriculumReviewer_schoolId_fkey"
    FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CurriculumReviewer" ADD CONSTRAINT "CurriculumReviewer_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CurriculumReviewer" ADD CONSTRAINT "CurriculumReviewer_grantedByUserId_fkey"
    FOREIGN KEY ("grantedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CurriculumAuditEvent" ADD CONSTRAINT "CurriculumAuditEvent_schoolId_fkey"
    FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CurriculumAuditEvent" ADD CONSTRAINT "CurriculumAuditEvent_learningRightId_fkey"
    FOREIGN KEY ("learningRightId") REFERENCES "BasicLearningRight"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CurriculumAuditEvent" ADD CONSTRAINT "CurriculumAuditEvent_actorId_fkey"
    FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "LessonPlan" ADD CONSTRAINT "LessonPlan_classId_fkey"
    FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE SET NULL ON UPDATE CASCADE;
