CREATE TYPE "CurriculumContentOrigin" AS ENUM ('OFFICIAL', 'ADAPTED', 'AI_SUGGESTION');
CREATE TYPE "LessonPlanStatus" AS ENUM ('DRAFT', 'READY');

ALTER TABLE "Task" ADD COLUMN "subject" TEXT;
ALTER TABLE "Task" ADD COLUMN "lessonPlanId" TEXT;

CREATE TABLE "CurriculumSource" (
    "id" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "authority" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "sourceDocumentSha256" TEXT NOT NULL,
    "verifiedBy" TEXT NOT NULL,
    "edition" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "verifiedAt" TIMESTAMP(3) NOT NULL,
    "attribution" TEXT NOT NULL,
    "termsUrl" TEXT,
    "rightsNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CurriculumSource_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BasicLearningRight" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "gradeLevel" "GradeLevel" NOT NULL,
    "statement" TEXT NOT NULL,
    "sourceLocator" TEXT,
    "contentOrigin" "CurriculumContentOrigin" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "BasicLearningRight_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TaskLearningRight" (
    "taskId" TEXT NOT NULL,
    "learningRightId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TaskLearningRight_pkey" PRIMARY KEY ("taskId", "learningRightId")
);

CREATE TABLE "LessonPlan" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "gradeLevel" "GradeLevel" NOT NULL,
    "group" TEXT,
    "subject" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "objectives" TEXT NOT NULL,
    "activities" TEXT NOT NULL,
    "resources" TEXT,
    "evaluationCriteria" TEXT,
    "status" "LessonPlanStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "LessonPlan_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LessonPlanLearningRight" (
    "lessonPlanId" TEXT NOT NULL,
    "learningRightId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LessonPlanLearningRight_pkey" PRIMARY KEY ("lessonPlanId", "learningRightId")
);

CREATE UNIQUE INDEX "CurriculumSource_area_edition_key" ON "CurriculumSource"("area", "edition");
CREATE INDEX "CurriculumSource_sourceUrl_idx" ON "CurriculumSource"("sourceUrl");
CREATE UNIQUE INDEX "BasicLearningRight_sourceId_gradeLevel_code_key" ON "BasicLearningRight"("sourceId", "gradeLevel", "code");
CREATE INDEX "BasicLearningRight_gradeLevel_sourceId_idx" ON "BasicLearningRight"("gradeLevel", "sourceId");
CREATE INDEX "TaskLearningRight_learningRightId_idx" ON "TaskLearningRight"("learningRightId");
CREATE INDEX "LessonPlan_schoolId_teacherId_gradeLevel_group_idx" ON "LessonPlan"("schoolId", "teacherId", "gradeLevel", "group");
CREATE INDEX "LessonPlan_teacherId_updatedAt_idx" ON "LessonPlan"("teacherId", "updatedAt");
CREATE INDEX "LessonPlanLearningRight_learningRightId_idx" ON "LessonPlanLearningRight"("learningRightId");
CREATE INDEX "Task_lessonPlanId_idx" ON "Task"("lessonPlanId");

ALTER TABLE "BasicLearningRight" ADD CONSTRAINT "BasicLearningRight_sourceId_fkey"
    FOREIGN KEY ("sourceId") REFERENCES "CurriculumSource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TaskLearningRight" ADD CONSTRAINT "TaskLearningRight_taskId_fkey"
    FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TaskLearningRight" ADD CONSTRAINT "TaskLearningRight_learningRightId_fkey"
    FOREIGN KEY ("learningRightId") REFERENCES "BasicLearningRight"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LessonPlan" ADD CONSTRAINT "LessonPlan_schoolId_fkey"
    FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LessonPlan" ADD CONSTRAINT "LessonPlan_teacherId_fkey"
    FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LessonPlanLearningRight" ADD CONSTRAINT "LessonPlanLearningRight_lessonPlanId_fkey"
    FOREIGN KEY ("lessonPlanId") REFERENCES "LessonPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LessonPlanLearningRight" ADD CONSTRAINT "LessonPlanLearningRight_learningRightId_fkey"
    FOREIGN KEY ("learningRightId") REFERENCES "BasicLearningRight"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Task" ADD CONSTRAINT "Task_lessonPlanId_fkey"
    FOREIGN KEY ("lessonPlanId") REFERENCES "LessonPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;
