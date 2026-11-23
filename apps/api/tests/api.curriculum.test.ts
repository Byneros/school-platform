import { after, test } from "node:test";
import assert from "node:assert/strict";

import prisma from "../src/utils/prisma.js";
import { withServer } from "./helpers/testServer.js";
import { authToken } from "./helpers/auth.js";
import { apiGet, apiPatch, apiPost } from "./helpers/request.js";

after(async () => {
  await prisma.$disconnect();
});

test("curriculum catalog is shared while lesson plans and task links stay teacher-owned", async () => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const schoolA = await prisma.school.create({
    data: { code: `CURRICULUM-A-${suffix}`, name: "Curriculum Tenant A" },
  });
  const schoolB = await prisma.school.create({
    data: { code: `CURRICULUM-B-${suffix}`, name: "Curriculum Tenant B" },
  });
  const source = await prisma.curriculumSource.create({
    data: {
      area: "TEST_ONLY",
      title: "Synthetic test fixture, not an official DBA source",
      authority: "Automated test fixture",
      sourceUrl: "https://example.test/test-only",
      sourceDocumentSha256: "a".repeat(64),
      verifiedBy: "Automated test fixture",
      edition: suffix,
      verifiedAt: new Date("2026-01-01T00:00:00.000Z"),
      attribution: "Test fixture only",
    },
  });
  const rightPrimary = await prisma.basicLearningRight.create({
    data: {
      sourceId: source.id,
      area: source.area,
      subject: "Mathematics",
      code: `TEST-${suffix}-1`,
      gradeLevel: "PRIMERO",
      statement: "Synthetic test fixture; not curricular content.",
      sourceLocator: "Automated test only",
      contentOrigin: "OFFICIAL",
      status: "APPROVED",
    },
  });
  const rightSecondary = await prisma.basicLearningRight.create({
    data: {
      sourceId: source.id,
      area: source.area,
      subject: "Mathematics",
      code: `TEST-${suffix}-2`,
      gradeLevel: "SEGUNDO",
      statement: "Synthetic test fixture; not curricular content.",
      sourceLocator: "Automated test only",
      contentOrigin: "OFFICIAL",
      status: "APPROVED",
    },
  });
  const rightScience = await prisma.basicLearningRight.create({
    data: {
      sourceId: source.id,
      area: source.area,
      subject: "Science",
      code: `TEST-${suffix}-3`,
      gradeLevel: "PRIMERO",
      statement: "Synthetic test fixture; not curricular content.",
      sourceLocator: "Automated test only",
      contentOrigin: "OFFICIAL",
      status: "APPROVED",
    },
  });
  let planId = "";
  let taskId = "";
  let taskTitle = "";
  let teacherId = "";
  let customRightId = "";
  let reviewerGrantId = "";
  const users: string[] = [];

  try {
    const userA = await prisma.user.create({
      data: {
        email: `curriculum-a-${suffix}@example.test`,
        passwordHash: "test",
        fullName: "Curriculum Teacher A",
        role: "TEACHER",
        schoolId: schoolA.id,
      },
    });
    users.push(userA.id);
    const teacherA = await prisma.teacher.create({
      data: {
        userId: userA.id,
        schoolId: schoolA.id,
        subjectSchedules: {
          Mathematics: [{ dayOfWeek: "MONDAY", gradeLevel: "PRIMERO", group: "1" }],
        },
      },
    });
    teacherId = teacherA.id;
    const userB = await prisma.user.create({
      data: {
        email: `curriculum-b-${suffix}@example.test`,
        passwordHash: "test",
        fullName: "Curriculum Teacher B",
        role: "TEACHER",
        schoolId: schoolB.id,
      },
    });
    users.push(userB.id);
    await prisma.teacher.create({
      data: {
        userId: userB.id,
        schoolId: schoolB.id,
        subjectSchedules: {
          Mathematics: [{ dayOfWeek: "MONDAY", gradeLevel: "PRIMERO", group: "1" }],
        },
      },
    });
    const reviewerUser = await prisma.user.create({
      data: {
        email: `curriculum-reviewer-${suffix}@example.test`,
        passwordHash: "test",
        fullName: "Curriculum Reviewer",
        role: "TEACHER",
        schoolId: schoolA.id,
      },
    });
    users.push(reviewerUser.id);
    await prisma.teacher.create({
      data: {
        userId: reviewerUser.id,
        schoolId: schoolA.id,
        subjectSchedules: {
          Science: [{ dayOfWeek: "MONDAY", gradeLevel: "SEGUNDO", group: "2" }],
        },
      },
    });
    const adminUser = await prisma.user.create({
      data: {
        email: `curriculum-admin-${suffix}@example.test`,
        passwordHash: "test",
        fullName: "Curriculum Administrator",
        role: "ADMIN",
        schoolId: schoolA.id,
      },
    });
    users.push(adminUser.id);

    await withServer(async (baseUrl) => {
      const tokenA = authToken("TEACHER", userA.id, schoolA.id);
      const tokenB = authToken("TEACHER", userB.id, schoolB.id);
      const reviewerToken = authToken("TEACHER", reviewerUser.id, schoolA.id);
      const missingGradeResponse = await apiGet(baseUrl, tokenA, "/api/teacher/curriculum/rights");
      assert.equal(missingGradeResponse.status, 400);

      const catalogResponse = await apiGet(
        baseUrl,
        tokenB,
        "/api/teacher/curriculum/rights?gradeLevel=PRIMERO&area=TEST_ONLY"
      );
      assert.equal(catalogResponse.status, 200);
      const catalog = (await catalogResponse.json()) as Array<{ id: string }>;
      assert.ok(catalog.some((right) => right.id === rightPrimary.id));
      assert.ok(!catalog.some((right) => right.id === rightSecondary.id));

      const combinedFilterResponse = await apiGet(
        baseUrl,
        tokenB,
        `/api/teacher/curriculum/rights?gradeLevel=PRIMERO&area=TEST_ONLY&subject=mathematics&search=${encodeURIComponent(rightPrimary.code)}`
      );
      assert.equal(combinedFilterResponse.status, 200);
      const filteredCatalog = (await combinedFilterResponse.json()) as Array<{ id: string }>;
      assert.deepEqual(
        filteredCatalog.map((right) => right.id),
        [rightPrimary.id]
      );

      const createCustomResponse = await apiPost(
        baseUrl,
        tokenA,
        "/api/teacher/curriculum/rights",
        {
          area: "MATEMATICAS",
          subject: "Mathematics",
          academicPeriod: "P1",
          academicYear: 2026,
          code: `CUSTOM-${suffix}`,
          gradeLevel: "PRIMERO",
          statement: "Synthetic test-only custom DBA.",
          competencies: "Test competency",
          evidence: "Test evidence",
        }
      );
      assert.equal(createCustomResponse.status, 201);
      const customRight = (await createCustomResponse.json()) as {
        id: string;
        status: string;
        contentOrigin: string;
      };
      customRightId = customRight.id;
      assert.equal(customRight.status, "DRAFT");
      assert.equal(customRight.contentOrigin, "CUSTOM");

      const updateDraftResponse = await apiPatch(
        baseUrl,
        tokenA,
        `/api/teacher/curriculum/rights/${customRightId}`,
        { statement: "Updated synthetic test-only custom DBA." }
      );
      assert.equal(updateDraftResponse.status, 200);

      const officialEditResponse = await apiPatch(
        baseUrl,
        tokenA,
        `/api/teacher/curriculum/rights/${rightPrimary.id}`,
        { statement: "Official DBA must remain immutable." }
      );
      assert.equal(officialEditResponse.status, 404);

      const unauthorizedSubjectResponse = await apiPost(
        baseUrl,
        tokenA,
        "/api/teacher/curriculum/rights",
        {
          area: "CIENCIAS",
          subject: "Science",
          code: `UNAUTHORIZED-${suffix}`,
          gradeLevel: "PRIMERO",
          statement: "Must be rejected.",
        }
      );
      assert.equal(unauthorizedSubjectResponse.status, 403);

      const submitResponse = await apiPost(
        baseUrl,
        tokenA,
        `/api/teacher/curriculum/rights/${customRightId}/submit`,
        {}
      );
      assert.equal(submitResponse.status, 200);
      assert.equal(((await submitResponse.json()) as { status: string }).status, "PENDING_REVIEW");

      const assignReviewerResponse = await apiPost(
        baseUrl,
        authToken("ADMIN", adminUser.id, schoolA.id),
        "/api/admin/curriculum/reviewers",
        { userId: reviewerUser.id }
      );
      assert.equal(assignReviewerResponse.status, 201);
      reviewerGrantId = reviewerUser.id;

      const pendingRightsResponse = await apiGet(
        baseUrl,
        reviewerToken,
        "/api/teacher/curriculum/rights?gradeLevel=PRIMERO"
      );
      assert.equal(pendingRightsResponse.status, 200);
      const pendingRights = (await pendingRightsResponse.json()) as Array<{
        id: string;
        status: string;
        canReview: boolean;
        isOwner: boolean;
      }>;
      const pendingCustomRight = pendingRights.find((right) => right.id === customRightId);
      assert.equal(pendingCustomRight?.status, "PENDING_REVIEW");
      assert.equal(pendingCustomRight?.canReview, true);
      assert.equal(pendingCustomRight?.isOwner, false);

      const selfReviewResponse = await apiPost(
        baseUrl,
        tokenA,
        `/api/teacher/curriculum/rights/${customRightId}/review`,
        { decision: "APPROVE" }
      );
      assert.equal(selfReviewResponse.status, 403);

      const reviewResponse = await apiPost(
        baseUrl,
        reviewerToken,
        `/api/teacher/curriculum/rights/${customRightId}/review`,
        { decision: "APPROVE", comment: "Reviewed in automated test." }
      );
      assert.equal(reviewResponse.status, 200);
      assert.equal(((await reviewResponse.json()) as { status: string }).status, "APPROVED");

      const otherSchoolCustom = await apiPatch(
        baseUrl,
        tokenB,
        `/api/teacher/curriculum/rights/${customRightId}`,
        { statement: "Cross-school edit must be rejected." }
      );
      assert.equal(otherSchoolCustom.status, 404);

      const otherSchoolCatalog = await apiGet(
        baseUrl,
        tokenB,
        "/api/teacher/curriculum/rights?gradeLevel=PRIMERO"
      );
      assert.equal(otherSchoolCatalog.status, 200);
      const otherSchoolRights = (await otherSchoolCatalog.json()) as Array<{ id: string }>;
      assert.ok(!otherSchoolRights.some((right) => right.id === customRightId));

      const versionsResponse = await apiGet(
        baseUrl,
        tokenA,
        `/api/teacher/curriculum/rights/${customRightId}/versions`
      );
      assert.equal(versionsResponse.status, 200);
      const versions = (await versionsResponse.json()) as Array<{ version: number }>;
      assert.equal(versions.length, 2);
      assert.deepEqual(
        versions.map((version) => version.version),
        [2, 1]
      );

      const reviewersResponse = await apiGet(
        baseUrl,
        authToken("ADMIN", adminUser.id, schoolA.id),
        "/api/admin/curriculum/reviewers"
      );
      assert.equal(reviewersResponse.status, 200);
      const reviewers = (await reviewersResponse.json()) as Array<{
        userId: string;
        user: { fullName: string };
      }>;
      assert.ok(reviewers.some((grant) => grant.userId === reviewerUser.id));

      const createPlanResponse = await apiPost(baseUrl, tokenA, "/api/teacher/curriculum/plans", {
        gradeLevel: "PRIMERO",
        group: "1",
        subject: "Mathematics",
        title: `Lesson plan ${suffix}`,
        objectives: "Test objective",
        activities: "Test activity",
        learningRightIds: [rightPrimary.id],
      });
      assert.equal(createPlanResponse.status, 201);
      const createdPlan = (await createPlanResponse.json()) as { id: string };
      planId = createdPlan.id;

      const ownPlanResponse = await apiGet(baseUrl, tokenA, "/api/teacher/curriculum/plans");
      assert.equal(ownPlanResponse.status, 200);
      const ownPlans = (await ownPlanResponse.json()) as Array<{ id: string }>;
      assert.ok(ownPlans.some((plan) => plan.id === planId));

      const otherPlanResponse = await apiGet(baseUrl, tokenB, "/api/teacher/curriculum/plans");
      assert.equal(otherPlanResponse.status, 200);
      assert.deepEqual(await otherPlanResponse.json(), []);

      const crossTenantUpdate = await apiPatch(
        baseUrl,
        tokenB,
        `/api/teacher/curriculum/plans/${planId}`,
        { title: "Unauthorized update" }
      );
      assert.equal(crossTenantUpdate.status, 404);

      const wrongGradePlan = await apiPost(baseUrl, tokenA, "/api/teacher/curriculum/plans", {
        gradeLevel: "PRIMERO",
        group: "1",
        subject: "Mathematics",
        title: `Invalid grade association ${suffix}`,
        objectives: "Test objective",
        activities: "Test activity",
        learningRightIds: [rightSecondary.id],
      });
      assert.equal(wrongGradePlan.status, 400);

      const wrongSubjectPlan = await apiPost(baseUrl, tokenA, "/api/teacher/curriculum/plans", {
        gradeLevel: "PRIMERO",
        group: "1",
        subject: "Mathematics",
        title: `Invalid subject association ${suffix}`,
        objectives: "Test objective",
        activities: "Test activity",
        learningRightIds: [rightScience.id],
      });
      assert.equal(wrongSubjectPlan.status, 400);

      taskTitle = `Task ${suffix}`;
      const createTaskResponse = await apiPost(baseUrl, tokenA, "/api/teacher/tasks", {
        gradeLevel: "PRIMERO",
        group: "1",
        period: "P1",
        title: taskTitle,
        subject: "Mathematics",
        maxScore: 5,
        learningRightIds: [rightPrimary.id],
      });
      const createdTask = (await createTaskResponse.json()) as { id: string };
      taskId = createdTask.id;
      assert.equal(createTaskResponse.status, 200);
      const tasks = await prisma.task.findMany({
        where: { teacherId: teacherA.id, title: taskTitle },
        include: { learningRights: true },
      });
      assert.equal(tasks.length, 1);
      assert.equal(tasks[0].id, taskId);
      assert.deepEqual(
        tasks[0].learningRights.map((link) => link.learningRightId),
        [rightPrimary.id]
      );

      const progressResponse = await apiGet(
        baseUrl,
        tokenA,
        "/api/teacher/curriculum/progress?gradeLevel=PRIMERO&group=1&period=P1"
      );
      assert.equal(progressResponse.status, 200);
      const progress = (await progressResponse.json()) as Array<{
        learningRight: { id: string };
        linkedTaskCount: number;
        studentsWithRecordedScores: number;
      }>;
      const primaryProgress = progress.find((item) => item.learningRight.id === rightPrimary.id);
      assert.equal(primaryProgress?.linkedTaskCount, 1);
      assert.equal(primaryProgress?.studentsWithRecordedScores, 0);
    });
  } finally {
    if (planId) await prisma.lessonPlan.deleteMany({ where: { id: planId } });
    const testTasks = await prisma.task.findMany({
      where: { teacherId, title: taskTitle },
      select: { id: true },
    });
    const testTaskIds = [...new Set([...testTasks.map((task) => task.id), taskId].filter(Boolean))];
    if (testTaskIds.length) {
      await prisma.taskScore.deleteMany({ where: { taskId: { in: testTaskIds } } });
      await prisma.task.deleteMany({ where: { id: { in: testTaskIds } } });
    }
    if (customRightId) {
      await prisma.curriculumAuditEvent.deleteMany({ where: { learningRightId: customRightId } });
      await prisma.basicLearningRight.deleteMany({ where: { id: customRightId } });
    }
    if (reviewerGrantId) {
      await prisma.curriculumReviewer.deleteMany({
        where: { userId: reviewerGrantId, schoolId: schoolA.id },
      });
    }
    if (users.length) {
      await prisma.teacher.deleteMany({ where: { userId: { in: users } } });
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    }
    await prisma.basicLearningRight.deleteMany({ where: { sourceId: source.id } });
    await prisma.curriculumSource.deleteMany({ where: { id: source.id } });
    await prisma.school.deleteMany({ where: { id: { in: [schoolA.id, schoolB.id] } } });
  }
});
