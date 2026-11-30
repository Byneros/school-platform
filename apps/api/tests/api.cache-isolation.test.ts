import { after, test } from "node:test";
import assert from "node:assert/strict";

import prisma from "../src/utils/prisma.js";
import { withServer } from "./helpers/testServer.js";
import { authToken } from "./helpers/auth.js";
import { apiGet } from "./helpers/request.js";

after(async () => {
  await prisma.$disconnect();
});

test("cached teacher responses are not shared between users", async () => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const school = await prisma.school.create({
    data: { code: `CACHE-${suffix}`, name: "Cache Isolation School" },
  });
  const users: string[] = [];
  const planIds: string[] = [];

  try {
    const owner = await prisma.user.create({
      data: {
        email: `cache-owner-${suffix}@example.test`,
        passwordHash: "test",
        fullName: "Cache Owner",
        role: "TEACHER",
        schoolId: school.id,
      },
    });
    users.push(owner.id);
    const ownerTeacher = await prisma.teacher.create({
      data: {
        userId: owner.id,
        schoolId: school.id,
        subjectSchedules: {
          Mathematics: [{ dayOfWeek: "MONDAY", gradeLevel: "PRIMERO", group: "1" }],
        },
      },
    });
    const other = await prisma.user.create({
      data: {
        email: `cache-other-${suffix}@example.test`,
        passwordHash: "test",
        fullName: "Cache Other",
        role: "TEACHER",
        schoolId: school.id,
      },
    });
    users.push(other.id);
    await prisma.teacher.create({
      data: {
        userId: other.id,
        schoolId: school.id,
        subjectSchedules: {
          Mathematics: [{ dayOfWeek: "MONDAY", gradeLevel: "PRIMERO", group: "1" }],
        },
      },
    });

    const plan = await prisma.lessonPlan.create({
      data: {
        schoolId: school.id,
        teacherId: ownerTeacher.id,
        gradeLevel: "PRIMERO",
        group: "1",
        subject: "Mathematics",
        title: `Cache plan ${suffix}`,
        objectives: "Test objective",
        activities: "Test activity",
      },
    });
    planIds.push(plan.id);

    await withServer(async (baseUrl) => {
      const ownerResponse = await apiGet(
        baseUrl,
        authToken("TEACHER", owner.id, school.id),
        "/api/teacher/curriculum/plans"
      );
      assert.equal(ownerResponse.status, 200);
      const ownerPlans = (await ownerResponse.json()) as Array<{ id: string }>;
      assert.deepEqual(
        ownerPlans.map((item) => item.id),
        [plan.id]
      );

      const otherResponse = await apiGet(
        baseUrl,
        authToken("TEACHER", other.id, school.id),
        "/api/teacher/curriculum/plans"
      );
      assert.equal(otherResponse.status, 200);
      const otherPlans = (await otherResponse.json()) as Array<{ id: string }>;
      assert.deepEqual(
        otherPlans.map((item) => item.id),
        [],
        "another teacher must never receive a cached copy of someone else's plans"
      );
    });
  } finally {
    if (planIds.length) await prisma.lessonPlan.deleteMany({ where: { id: { in: planIds } } });
    if (users.length) {
      await prisma.teacher.deleteMany({ where: { userId: { in: users } } });
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    }
    await prisma.school.deleteMany({ where: { id: school.id } });
  }
});
