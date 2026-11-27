import { after, test } from "node:test";
import assert from "node:assert/strict";

import prisma from "../src/utils/prisma.js";
import writeXlsxFile from "write-excel-file/node";
import type { SheetData } from "write-excel-file/node";
import { withServer } from "./helpers/testServer.js";
import { authToken } from "./helpers/auth.js";
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "./helpers/request.js";
import { deletePromotionSettings } from "../src/utils/academicClosureSettings.js";

after(async () => {
  await prisma.$disconnect();
});

test("teacher cannot grade or register attendance for an enrollment in another school", async () => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const schoolA = await prisma.school.create({
    data: { code: `TENANT-A-${suffix}`, name: "Tenant A" },
  });
  const schoolB = await prisma.school.create({
    data: { code: `TENANT-B-${suffix}`, name: "Tenant B" },
  });
  let enrollmentId = "";
  let taskAId = "";

  try {
    const teacherUserA = await prisma.user.create({
      data: {
        email: `tenant-a-${suffix}@example.test`,
        passwordHash: "test",
        fullName: "Tenant A Teacher",
        role: "TEACHER",
        schoolId: schoolA.id,
      },
    });
    const teacherA = await prisma.teacher.create({
      data: {
        userId: teacherUserA.id,
        schoolId: schoolA.id,
        subjectSchedules: {
          Mathematics: [{ dayOfWeek: "MONDAY", gradeLevel: "PRIMERO", group: "1" }],
        },
      },
    });
    const teacherUserB = await prisma.user.create({
      data: {
        email: `tenant-b-${suffix}@example.test`,
        passwordHash: "test",
        fullName: "Tenant B Teacher",
        role: "TEACHER",
        schoolId: schoolB.id,
      },
    });
    const teacherB = await prisma.teacher.create({
      data: { userId: teacherUserB.id, schoolId: schoolB.id },
    });
    const studentB = await prisma.student.create({
      data: { fullName: "Tenant B Student", gradeLevel: "PRIMERO", schoolId: schoolB.id },
    });
    const classB = await prisma.class.create({
      data: {
        teacherId: teacherB.id,
        gradeLevel: "PRIMERO",
        studentGroup: "1",
        academicYear: 2026,
        schoolId: schoolB.id,
      },
    });
    const enrollmentB = await prisma.enrollment.create({
      data: {
        studentId: studentB.id,
        classId: classB.id,
        year: 2026,
        status: "ACTIVE",
        studentGradeLevel: "PRIMERO",
        guardianFullName: "Acudiente",
        guardianDocNumber: "TEST",
        guardianRelation: "Acudiente",
        contactPhone: "0000000000",
        schoolId: schoolB.id,
      },
    });
    enrollmentId = enrollmentB.id;
    const taskA = await prisma.task.create({
      data: {
        teacherId: teacherA.id,
        gradeLevel: "PRIMERO",
        group: "1",
        period: "P1",
        title: "Tenant A task",
        maxScore: 5,
      },
    });
    taskAId = taskA.id;

    await withServer(async (baseUrl) => {
      const token = authToken("TEACHER", teacherUserA.id, schoolA.id);
      const gradeResponse = await apiPost(baseUrl, token, "/api/grades", {
        enrollmentId: enrollmentB.id,
        period: "1",
        name: "Test",
        score: 4,
        maxScore: 5,
      });
      assert.equal(gradeResponse.status, 404);

      const taskScoreResponse = await apiPost(baseUrl, token, "/api/teacher/tasks/score", {
        taskId: taskA.id,
        enrollmentId: enrollmentB.id,
        score: 4,
      });
      assert.equal(taskScoreResponse.status, 404);

      const attendanceResponse = await apiPost(baseUrl, token, "/api/attendance", {
        enrollmentId: enrollmentB.id,
        date: "2026-09-25T00:00:00.000Z",
        status: "PRESENT",
      });
      assert.equal(attendanceResponse.status, 404);

      const teacherStudentsResponse = await apiGet(baseUrl, token, "/api/teacher/students");
      assert.equal(teacherStudentsResponse.status, 200);
      assert.deepEqual(await teacherStudentsResponse.json(), []);

      const teacherEnrollmentsResponse = await apiGet(baseUrl, token, "/api/teacher/enrollments");
      assert.equal(teacherEnrollmentsResponse.status, 200);
      assert.deepEqual(await teacherEnrollmentsResponse.json(), []);

      const taskBoardResponse = await apiGet(
        baseUrl,
        token,
        "/api/teacher/tasks/board?gradeLevel=PRIMERO&group=1&period=P1"
      );
      assert.equal(taskBoardResponse.status, 200);
      const taskBoardBody = (await taskBoardResponse.json()) as {
        students: Array<{ studentId: string }>;
      };
      assert.deepEqual(taskBoardBody.students, []);
    });

    assert.equal(await prisma.grade.count({ where: { enrollmentId: enrollmentB.id } }), 0);
    assert.equal(await prisma.attendance.count({ where: { enrollmentId: enrollmentB.id } }), 0);
  } finally {
    if (taskAId) {
      await prisma.taskScore.deleteMany({ where: { taskId: taskAId } });
      await prisma.task.deleteMany({ where: { id: taskAId } });
    }
    if (enrollmentId) {
      await prisma.grade.deleteMany({ where: { enrollmentId } });
      await prisma.attendance.deleteMany({ where: { enrollmentId } });
      await prisma.enrollment.deleteMany({ where: { id: enrollmentId } });
    }
    await prisma.class.deleteMany({ where: { schoolId: { in: [schoolA.id, schoolB.id] } } });
    await prisma.student.deleteMany({ where: { schoolId: { in: [schoolA.id, schoolB.id] } } });
    await prisma.teacher.deleteMany({ where: { schoolId: { in: [schoolA.id, schoolB.id] } } });
    await prisma.user.deleteMany({ where: { schoolId: { in: [schoolA.id, schoolB.id] } } });
    await prisma.school.deleteMany({ where: { id: { in: [schoolA.id, schoolB.id] } } });
  }
});

test("import requires an explicit school context even for global administrators", async () => {
  await withServer(async (baseUrl) => {
    const response = await apiPost(
      baseUrl,
      authToken("SUPER_ADMIN", "global-admin", null),
      "/api/reports/import-template/import",
      { mode: "validate", fileBase64: "invalid" }
    );
    assert.equal(response.status, 403);
  });
});

test("student documents are unique by school, type, and number", async () => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const schoolA = await prisma.school.create({
    data: { code: `DOC-A-${suffix}`, name: "Document Tenant A" },
  });
  const schoolB = await prisma.school.create({
    data: { code: `DOC-B-${suffix}`, name: "Document Tenant B" },
  });
  const adminA = await prisma.user.create({
    data: {
      email: `doc-admin-a-${suffix}@example.test`,
      passwordHash: "test",
      fullName: "Document Admin A",
      role: "ADMIN",
      schoolId: schoolA.id,
    },
  });
  const adminB = await prisma.user.create({
    data: {
      email: `doc-admin-b-${suffix}@example.test`,
      passwordHash: "test",
      fullName: "Document Admin B",
      role: "ADMIN",
      schoolId: schoolB.id,
    },
  });

  try {
    await withServer(async (baseUrl) => {
      const payload = {
        fullName: "Student One",
        documentType: "REGISTRO_CIVIL",
        documentNumber: `DOC-${suffix}`,
        gradeLevel: "PRIMERO",
      };
      const first = await apiPost(
        baseUrl,
        authToken("ADMIN", adminA.id, schoolA.id),
        "/api/students",
        payload
      );
      assert.equal(first.status, 200);
      const firstStudent = (await first.json()) as { id: string };

      const sameIdentity = await apiPost(
        baseUrl,
        authToken("ADMIN", adminA.id, schoolA.id),
        "/api/students",
        payload
      );
      assert.equal(sameIdentity.status, 409);

      const differentType = await apiPost(
        baseUrl,
        authToken("ADMIN", adminA.id, schoolA.id),
        "/api/students",
        { ...payload, documentType: "PASAPORTE" }
      );
      assert.equal(differentType.status, 200);
      const otherStudent = (await differentType.json()) as { id: string };

      const otherSchool = await apiPost(
        baseUrl,
        authToken("ADMIN", adminB.id, schoolB.id),
        "/api/students",
        payload
      );
      assert.equal(otherSchool.status, 200);

      const duplicateUpdate = await apiPatch(
        baseUrl,
        authToken("ADMIN", adminA.id, schoolA.id),
        `/api/students/${otherStudent.id}`,
        { documentType: payload.documentType, documentNumber: payload.documentNumber }
      );
      assert.equal(duplicateUpdate.status, 409);

      const incompleteIdentity = await apiPost(
        baseUrl,
        authToken("ADMIN", adminA.id, schoolA.id),
        "/api/students",
        { ...payload, documentNumber: undefined }
      );
      assert.equal(incompleteIdentity.status, 400);
      assert.ok(firstStudent.id);
    });
  } finally {
    await prisma.student.deleteMany({ where: { schoolId: { in: [schoolA.id, schoolB.id] } } });
    await prisma.user.deleteMany({ where: { id: { in: [adminA.id, adminB.id] } } });
    await prisma.school.deleteMany({ where: { id: { in: [schoolA.id, schoolB.id] } } });
  }
});

test("failed Excel import rolls back earlier writes and returns downloadable error fields", async () => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const school = await prisma.school.create({
    data: { code: `IMPORT-${suffix}`, name: "Import Test" },
  });
  const admin = await prisma.user.create({
    data: {
      email: `import-admin-${suffix}@example.test`,
      passwordHash: "test",
      fullName: "Import Admin",
      role: "ADMIN",
      schoolId: school.id,
    },
  });
  const importedEmail = `rollback-${suffix}@example.test`;

  try {
    const workbook = await writeXlsxFile([
      {
        sheet: "USUARIOS",
        data: [
          ["email", "fullName", "role"],
          [importedEmail, "Must Roll Back", "TEACHER"],
        ] as SheetData,
      },
      {
        sheet: "PAGOS",
        data: [
          ["invoiceId", "amount", "paidAt", "method"],
          ["MISSING-INVOICE", 25, "2026-09-25", "CASH"],
        ] as SheetData,
      },
    ]).toBuffer();
    const fileBase64 = Buffer.from(workbook).toString("base64");

    await withServer(async (baseUrl) => {
      const response = await apiPost(
        baseUrl,
        authToken("ADMIN", admin.id, school.id),
        "/api/reports/import-template/import",
        { mode: "import", fileBase64 }
      );
      assert.equal(response.status, 200);
      const body = (await response.json()) as {
        errors: Array<{
          field: string;
          value: string;
          message: string;
          recommendation: string;
        }>;
      };
      assert.equal(body.errors.length, 1);
      assert.ok(body.errors[0].field);
      assert.ok(body.errors[0].message);
      assert.ok(body.errors[0].recommendation);
    });

    assert.equal(await prisma.user.count({ where: { email: importedEmail } }), 0);
  } finally {
    await prisma.importHistory.deleteMany({ where: { createdById: admin.id } });
    await prisma.user.delete({ where: { id: admin.id } });
    await prisma.school.delete({ where: { id: school.id } });
  }
});

test("financial and parent routes cannot access another school's records", async () => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const schoolA = await prisma.school.create({
    data: { code: `FIN-A-${suffix}`, name: "Finance Tenant A" },
  });
  const schoolB = await prisma.school.create({
    data: { code: `FIN-B-${suffix}`, name: "Finance Tenant B" },
  });
  const admin = await prisma.user.create({
    data: {
      email: `finance-admin-${suffix}@example.test`,
      passwordHash: "test",
      fullName: "Finance Admin",
      role: "ADMIN",
      schoolId: schoolA.id,
    },
  });
  const parentUser = await prisma.user.create({
    data: {
      email: `finance-parent-${suffix}@example.test`,
      passwordHash: "test",
      fullName: "Finance Parent",
      role: "PARENT",
      schoolId: schoolA.id,
    },
  });
  const parent = await prisma.parent.create({
    data: { userId: parentUser.id, schoolId: schoolA.id },
  });
  const teacherUser = await prisma.user.create({
    data: {
      email: `finance-teacher-${suffix}@example.test`,
      passwordHash: "test",
      fullName: "Finance Teacher",
      role: "TEACHER",
      schoolId: schoolB.id,
    },
  });
  const teacher = await prisma.teacher.create({
    data: { userId: teacherUser.id, schoolId: schoolB.id },
  });
  const student = await prisma.student.create({
    data: {
      fullName: "Finance Tenant B Student",
      gradeLevel: "PRIMERO",
      schoolId: schoolB.id,
    },
  });
  const classEntity = await prisma.class.create({
    data: {
      teacherId: teacher.id,
      gradeLevel: "PRIMERO",
      studentGroup: "1",
      academicYear: 2026,
      schoolId: schoolB.id,
    },
  });
  const enrollment = await prisma.enrollment.create({
    data: {
      studentId: student.id,
      classId: classEntity.id,
      year: 2026,
      status: "ACTIVE",
      studentGradeLevel: "PRIMERO",
      guardianFullName: "Finance Parent",
      guardianDocNumber: `DOC-${suffix}`,
      guardianRelation: "Acudiente",
      contactPhone: "0000000000",
      contactEmail: parentUser.email,
      schoolId: schoolB.id,
    },
  });
  const grade = await prisma.grade.create({
    data: {
      enrollmentId: enrollment.id,
      period: "1",
      name: "Test",
      score: 4,
      maxScore: 5,
    },
  });
  const invoice = await prisma.invoice.create({
    data: {
      studentId: student.id,
      amount: 100,
      dueDate: new Date("2026-10-01T00:00:00.000Z"),
      status: "PENDING",
    },
  });
  const payment = await prisma.payment.create({
    data: {
      invoiceId: invoice.id,
      amount: 25,
      paidAt: new Date("2026-09-25T00:00:00.000Z"),
      method: "CASH",
    },
  });
  const notification = await prisma.notification.create({
    data: {
      title: "Tenant B notification",
      body: "Private tenant message",
      status: "PENDING",
      createdById: teacherUser.id,
      schoolId: schoolB.id,
    },
  });
  const observation = await prisma.studentObservation.create({
    data: {
      studentId: student.id,
      createdById: teacherUser.id,
      date: new Date("2026-09-25T00:00:00.000Z"),
      type: "ACADEMIC",
      detail: "Private tenant observation",
    },
  });
  await prisma.notificationRecipient.create({
    data: { notificationId: notification.id, parentId: parent.id },
  });

  try {
    await withServer(async (baseUrl) => {
      const adminToken = authToken("ADMIN", admin.id, schoolA.id);
      const parentToken = authToken("PARENT", parentUser.id, schoolA.id);

      const invoicesResponse = await apiGet(baseUrl, adminToken, "/api/invoices");
      assert.equal(invoicesResponse.status, 200);
      const invoicesBody = (await invoicesResponse.json()) as { data: unknown[]; total: number };
      assert.equal(invoicesBody.total, 0);
      assert.equal(invoicesBody.data.length, 0);

      const paymentsResponse = await apiGet(baseUrl, adminToken, "/api/payments");
      assert.equal(paymentsResponse.status, 200);
      const paymentsBody = (await paymentsResponse.json()) as { data: unknown[]; total: number };
      assert.equal(paymentsBody.total, 0);
      assert.equal(paymentsBody.data.length, 0);

      const closurePreviewResponse = await apiGet(
        baseUrl,
        adminToken,
        "/api/academic-closure/preview?year=2026"
      );
      assert.equal(closurePreviewResponse.status, 200);
      const closurePreviewBody = (await closurePreviewResponse.json()) as {
        data: unknown[];
        total: number;
      };
      assert.equal(closurePreviewBody.total, 0);
      assert.equal(closurePreviewBody.data.length, 0);

      const suggestionsResponse = await apiGet(baseUrl, adminToken, "/api/suggestions?type=global");
      assert.equal(suggestionsResponse.status, 200);
      const suggestions = (await suggestionsResponse.json()) as Array<{ value?: string }>;
      assert.equal(
        suggestions.some((item) =>
          [student.fullName, teacherUser.email].includes(item.value || "")
        ),
        false
      );

      const notificationsResponse = await apiGet(baseUrl, adminToken, "/api/notifications");
      assert.equal(notificationsResponse.status, 200);
      const notificationsBody = (await notificationsResponse.json()) as {
        data: Array<{ id: string }>;
      };
      assert.equal(
        notificationsBody.data.some((item) => item.id === notification.id),
        false
      );

      const observationsResponse = await apiGet(baseUrl, adminToken, "/api/student-observations");
      assert.equal(observationsResponse.status, 200);
      const observationsBody = (await observationsResponse.json()) as {
        data: Array<{ id: string }>;
        total: number;
      };
      assert.equal(observationsBody.total, 0);
      assert.equal(
        observationsBody.data.some((item) => item.id === observation.id),
        false
      );

      const allowedStudentsResponse = await apiGet(
        baseUrl,
        adminToken,
        "/api/student-observations/allowed-students"
      );
      assert.equal(allowedStudentsResponse.status, 200);
      assert.deepEqual(await allowedStudentsResponse.json(), []);

      const createObservationResponse = await apiPost(
        baseUrl,
        adminToken,
        "/api/student-observations",
        { studentId: student.id, type: "ACADEMIC", detail: "Cross tenant observation" }
      );
      assert.equal(createObservationResponse.status, 404);

      const updateObservationResponse = await apiPatch(
        baseUrl,
        adminToken,
        `/api/student-observations/${observation.id}`,
        { detail: "Changed from another school" }
      );
      assert.equal(updateObservationResponse.status, 404);

      const deleteObservationResponse = await apiDelete(
        baseUrl,
        adminToken,
        `/api/student-observations/${observation.id}`
      );
      assert.equal(deleteObservationResponse.status, 404);

      const notificationUpdateResponse = await apiPatch(
        baseUrl,
        adminToken,
        `/api/notifications/${notification.id}`,
        { title: "Changed by another school" }
      );
      assert.equal(notificationUpdateResponse.status, 404);

      const notificationApprovalResponse = await apiPost(
        baseUrl,
        adminToken,
        `/api/notifications/${notification.id}/approve`,
        {}
      );
      assert.equal(notificationApprovalResponse.status, 404);

      const createCrossSchoolNotificationResponse = await apiPost(
        baseUrl,
        adminToken,
        "/api/notifications/admin",
        {
          title: "Cross-tenant",
          body: "Should not be sent",
          audience: "PARENTS",
          studentId: student.id,
        }
      );
      assert.equal(createCrossSchoolNotificationResponse.status, 404);

      const createInvoiceResponse = await apiPost(baseUrl, adminToken, "/api/invoices", {
        studentId: student.id,
        amount: 50,
        dueDate: "2026-10-01T00:00:00.000Z",
      });
      assert.equal(createInvoiceResponse.status, 404);

      const updateInvoiceResponse = await apiPatch(
        baseUrl,
        adminToken,
        `/api/invoices/${invoice.id}`,
        { amount: 75 }
      );
      assert.equal(updateInvoiceResponse.status, 404);

      const createPaymentResponse = await apiPost(baseUrl, adminToken, "/api/payments", {
        invoiceId: invoice.id,
        amount: 25,
        paidAt: "2026-09-25T00:00:00.000Z",
        method: "CASH",
      });
      assert.equal(createPaymentResponse.status, 404);

      const childrenResponse = await apiGet(baseUrl, parentToken, "/api/parent/children");
      assert.equal(childrenResponse.status, 200);
      assert.deepEqual(await childrenResponse.json(), []);

      const boletinesResponse = await apiGet(baseUrl, parentToken, "/api/parent/boletines");
      assert.equal(boletinesResponse.status, 200);
      const boletinesBody = (await boletinesResponse.json()) as { data: unknown[]; total: number };
      assert.equal(boletinesBody.total, 0);
      assert.equal(boletinesBody.data.length, 0);

      const parentInvoicesResponse = await apiGet(baseUrl, parentToken, "/api/parent/invoices");
      assert.equal(parentInvoicesResponse.status, 200);
      const parentInvoicesBody = (await parentInvoicesResponse.json()) as {
        data: unknown[];
        total: number;
      };
      assert.equal(parentInvoicesBody.total, 0);
      assert.equal(parentInvoicesBody.data.length, 0);

      const parentNotificationsResponse = await apiGet(
        baseUrl,
        parentToken,
        "/api/parent/notifications"
      );
      assert.equal(parentNotificationsResponse.status, 200);
      const parentNotificationsBody = (await parentNotificationsResponse.json()) as {
        data: Array<{ notification: { id: string } | null }>;
        total: number;
      };
      assert.equal(parentNotificationsBody.total, 0);
      assert.equal(
        parentNotificationsBody.data.some((item) => item.notification?.id === notification.id),
        false
      );
    });

    assert.equal(
      await prisma.guardian.count({ where: { parentId: parent.id, studentId: student.id } }),
      0
    );
    assert.equal(await prisma.invoice.count({ where: { studentId: student.id } }), 1);
    assert.equal(await prisma.payment.count({ where: { id: payment.id } }), 1);
  } finally {
    await prisma.notificationRecipient.deleteMany({ where: { notificationId: notification.id } });
    await prisma.notification.deleteMany({ where: { id: notification.id } });
    await prisma.studentObservation.deleteMany({ where: { id: observation.id } });
    await prisma.payment.deleteMany({ where: { invoiceId: invoice.id } });
    await prisma.invoice.deleteMany({ where: { studentId: student.id } });
    await prisma.grade.deleteMany({ where: { id: grade.id } });
    await prisma.enrollment.deleteMany({ where: { id: enrollment.id } });
    await prisma.class.deleteMany({ where: { id: classEntity.id } });
    await prisma.student.deleteMany({ where: { id: student.id } });
    await prisma.parent.deleteMany({ where: { id: parent.id } });
    await prisma.teacher.deleteMany({ where: { id: teacher.id } });
    await prisma.user.deleteMany({
      where: { id: { in: [admin.id, parentUser.id, teacherUser.id] } },
    });
    await prisma.school.deleteMany({ where: { id: { in: [schoolA.id, schoolB.id] } } });
  }
});

test("invoices and payments are scoped to the administrator's school", async () => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const schoolA = await prisma.school.create({
    data: { code: `BILL-A-${suffix}`, name: "Billing A" },
  });
  const schoolB = await prisma.school.create({
    data: { code: `BILL-B-${suffix}`, name: "Billing B" },
  });
  const admin = await prisma.user.create({
    data: {
      email: `billing-admin-${suffix}@example.test`,
      passwordHash: "test",
      fullName: "Billing Admin",
      role: "ADMIN",
      schoolId: schoolA.id,
    },
  });
  const studentA = await prisma.student.create({
    data: { fullName: "Billing Student A", gradeLevel: "PRIMERO", schoolId: schoolA.id },
  });
  const studentB = await prisma.student.create({
    data: { fullName: "Billing Student B", gradeLevel: "PRIMERO", schoolId: schoolB.id },
  });
  const invoiceA = await prisma.invoice.create({
    data: {
      studentId: studentA.id,
      amount: 100,
      dueDate: new Date("2026-12-01T00:00:00.000Z"),
      status: "PENDING",
    },
  });
  const invoiceB = await prisma.invoice.create({
    data: {
      studentId: studentB.id,
      amount: 200,
      dueDate: new Date("2026-12-01T00:00:00.000Z"),
      status: "PENDING",
    },
  });
  const paymentA = await prisma.payment.create({
    data: {
      invoiceId: invoiceA.id,
      amount: 25,
      paidAt: new Date("2026-11-01T00:00:00.000Z"),
      method: "CASH",
    },
  });
  const paymentB = await prisma.payment.create({
    data: {
      invoiceId: invoiceB.id,
      amount: 50,
      paidAt: new Date("2026-11-01T00:00:00.000Z"),
      method: "CASH",
    },
  });
  const invoiceIds = [invoiceA.id, invoiceB.id];

  try {
    await withServer(async (baseUrl) => {
      const token = authToken("ADMIN", admin.id, schoolA.id);

      const invoicesResponse = await apiGet(baseUrl, token, "/api/invoices");
      assert.equal(invoicesResponse.status, 200);
      const invoicesBody = (await invoicesResponse.json()) as { data: Array<{ id: string }> };
      assert.ok(invoicesBody.data.some((invoice) => invoice.id === invoiceA.id));
      assert.equal(
        invoicesBody.data.some((invoice) => invoice.id === invoiceB.id),
        false
      );

      const paymentsResponse = await apiGet(baseUrl, token, "/api/payments");
      assert.equal(paymentsResponse.status, 200);
      const paymentsBody = (await paymentsResponse.json()) as { data: Array<{ id: string }> };
      assert.ok(paymentsBody.data.some((payment) => payment.id === paymentA.id));
      assert.equal(
        paymentsBody.data.some((payment) => payment.id === paymentB.id),
        false
      );

      const createForOther = await apiPost(baseUrl, token, "/api/invoices", {
        studentId: studentB.id,
        amount: 50,
        dueDate: "2026-12-15T00:00:00.000Z",
      });
      assert.equal(createForOther.status, 404);

      const paymentForOther = await apiPost(baseUrl, token, "/api/payments", {
        invoiceId: invoiceB.id,
        amount: 10,
        paidAt: "2026-11-20T00:00:00.000Z",
        method: "CASH",
      });
      assert.equal(paymentForOther.status, 404);

      const patchOther = await apiPatch(baseUrl, token, `/api/invoices/${invoiceB.id}`, {
        status: "PAID",
      });
      assert.equal(patchOther.status, 404);

      const createOwn = await apiPost(baseUrl, token, "/api/invoices", {
        studentId: studentA.id,
        amount: 75,
        dueDate: "2026-12-20T00:00:00.000Z",
      });
      assert.equal(createOwn.status, 200);
      const ownInvoice = (await createOwn.json()) as { id: string };
      invoiceIds.push(ownInvoice.id);

      const paymentForOwn = await apiPost(baseUrl, token, "/api/payments", {
        invoiceId: ownInvoice.id,
        amount: 75,
        paidAt: "2026-11-21T00:00:00.000Z",
        method: "CASH",
      });
      assert.equal(paymentForOwn.status, 200);
    });

    assert.equal(
      (await prisma.invoice.findUnique({ where: { id: invoiceB.id } }))?.status,
      "PENDING"
    );
    assert.equal(await prisma.payment.count({ where: { invoiceId: invoiceB.id } }), 1);
  } finally {
    await prisma.payment.deleteMany({ where: { invoiceId: { in: invoiceIds } } });
    await prisma.invoice.deleteMany({ where: { id: { in: invoiceIds } } });
    await prisma.student.deleteMany({ where: { id: { in: [studentA.id, studentB.id] } } });
    await prisma.user.deleteMany({ where: { id: admin.id } });
    await prisma.school.deleteMany({ where: { id: { in: [schoolA.id, schoolB.id] } } });
  }
});

test("notification recipients and admin actions are scoped to the school", async () => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const schoolA = await prisma.school.create({
    data: { code: `NOTIF-A-${suffix}`, name: "Notification A" },
  });
  const schoolB = await prisma.school.create({
    data: { code: `NOTIF-B-${suffix}`, name: "Notification B" },
  });
  const adminA = await prisma.user.create({
    data: {
      email: `notif-admin-a-${suffix}@example.test`,
      passwordHash: "test",
      fullName: "Notification Admin A",
      role: "ADMIN",
      schoolId: schoolA.id,
    },
  });
  const adminB = await prisma.user.create({
    data: {
      email: `notif-admin-b-${suffix}@example.test`,
      passwordHash: "test",
      fullName: "Notification Admin B",
      role: "ADMIN",
      schoolId: schoolB.id,
    },
  });
  const parentUserA = await prisma.user.create({
    data: {
      email: `notif-parent-a-${suffix}@example.test`,
      passwordHash: "test",
      fullName: "Parent A",
      role: "PARENT",
      schoolId: schoolA.id,
    },
  });
  const parentUserB = await prisma.user.create({
    data: {
      email: `notif-parent-b-${suffix}@example.test`,
      passwordHash: "test",
      fullName: "Parent B",
      role: "PARENT",
      schoolId: schoolB.id,
    },
  });
  const parentA = await prisma.parent.create({
    data: { userId: parentUserA.id, schoolId: schoolA.id },
  });
  const parentB = await prisma.parent.create({
    data: { userId: parentUserB.id, schoolId: schoolB.id },
  });
  const notificationB = await prisma.notification.create({
    data: {
      title: "Other school notification",
      body: "Body",
      status: "PENDING",
      createdById: adminB.id,
      schoolId: schoolB.id,
    },
  });
  let createdNotificationId = "";

  try {
    await withServer(async (baseUrl) => {
      const token = authToken("ADMIN", adminA.id, schoolA.id);

      const createResponse = await apiPost(baseUrl, token, "/api/notifications/admin", {
        title: "Aviso interno",
        body: "Contenido",
        audience: "PARENTS",
      });
      assert.equal(createResponse.status, 200);
      const created = (await createResponse.json()) as {
        id: string;
        schoolId: string | null;
        parentRecipients: number;
      };
      createdNotificationId = created.id;
      assert.equal(created.schoolId, schoolA.id);
      assert.equal(created.parentRecipients, 1);

      const recipients = await prisma.notificationRecipient.findMany({
        where: { notificationId: created.id },
        select: { parentId: true },
      });
      assert.deepEqual(
        recipients.map((recipient) => recipient.parentId),
        [parentA.id]
      );

      const listResponse = await apiGet(baseUrl, token, "/api/notifications");
      assert.equal(listResponse.status, 200);
      const listBody = (await listResponse.json()) as { data: Array<{ id: string }> };
      assert.ok(listBody.data.some((notification) => notification.id === created.id));
      assert.equal(
        listBody.data.some((notification) => notification.id === notificationB.id),
        false
      );

      const approveOther = await apiPost(
        baseUrl,
        token,
        `/api/notifications/${notificationB.id}/approve`,
        {}
      );
      assert.equal(approveOther.status, 404);

      const patchOther = await apiPatch(baseUrl, token, `/api/notifications/${notificationB.id}`, {
        title: "Changed",
      });
      assert.equal(patchOther.status, 404);
    });

    assert.equal(
      (await prisma.notification.findUnique({ where: { id: notificationB.id } }))?.status,
      "PENDING"
    );
  } finally {
    const notificationIds = [
      notificationB.id,
      ...(createdNotificationId ? [createdNotificationId] : []),
    ];
    await prisma.notificationRecipient.deleteMany({
      where: { notificationId: { in: notificationIds } },
    });
    await prisma.notification.deleteMany({ where: { id: { in: notificationIds } } });
    await prisma.parent.deleteMany({ where: { id: { in: [parentA.id, parentB.id] } } });
    await prisma.user.deleteMany({
      where: { id: { in: [adminA.id, adminB.id, parentUserA.id, parentUserB.id] } },
    });
    await prisma.school.deleteMany({ where: { id: { in: [schoolA.id, schoolB.id] } } });
  }
});

test("academic closure settings and results are school scoped", async () => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const year = 2030;
  const schoolA = await prisma.school.create({
    data: { code: `CLOSURE-A-${suffix}`, name: "Closure A" },
  });
  const schoolB = await prisma.school.create({
    data: { code: `CLOSURE-B-${suffix}`, name: "Closure B" },
  });
  const adminA = await prisma.user.create({
    data: {
      email: `closure-admin-a-${suffix}@example.test`,
      passwordHash: "test",
      fullName: "Closure Admin A",
      role: "ADMIN",
      schoolId: schoolA.id,
    },
  });
  const adminB = await prisma.user.create({
    data: {
      email: `closure-admin-b-${suffix}@example.test`,
      passwordHash: "test",
      fullName: "Closure Admin B",
      role: "ADMIN",
      schoolId: schoolB.id,
    },
  });
  const teacherUserA = await prisma.user.create({
    data: {
      email: `closure-teacher-a-${suffix}@example.test`,
      passwordHash: "test",
      fullName: "Closure Teacher A",
      role: "TEACHER",
      schoolId: schoolA.id,
    },
  });
  const teacherUserB = await prisma.user.create({
    data: {
      email: `closure-teacher-b-${suffix}@example.test`,
      passwordHash: "test",
      fullName: "Closure Teacher B",
      role: "TEACHER",
      schoolId: schoolB.id,
    },
  });
  const teacherA = await prisma.teacher.create({
    data: { userId: teacherUserA.id, schoolId: schoolA.id },
  });
  const teacherB = await prisma.teacher.create({
    data: { userId: teacherUserB.id, schoolId: schoolB.id },
  });
  const studentA = await prisma.student.create({
    data: { fullName: "Closure Student A", gradeLevel: "PRIMERO", schoolId: schoolA.id },
  });
  const studentB = await prisma.student.create({
    data: { fullName: "Closure Student B", gradeLevel: "PRIMERO", schoolId: schoolB.id },
  });
  const classA = await prisma.class.create({
    data: {
      teacherId: teacherA.id,
      gradeLevel: "PRIMERO",
      studentGroup: "1",
      academicYear: year,
      schoolId: schoolA.id,
    },
  });
  const classB = await prisma.class.create({
    data: {
      teacherId: teacherB.id,
      gradeLevel: "PRIMERO",
      studentGroup: "1",
      academicYear: year,
      schoolId: schoolB.id,
    },
  });
  const enrollmentA = await prisma.enrollment.create({
    data: {
      studentId: studentA.id,
      classId: classA.id,
      year,
      status: "ACTIVE",
      studentGradeLevel: "PRIMERO",
      guardianFullName: "Acudiente A",
      guardianDocNumber: `DOC-A-${suffix}`,
      guardianRelation: "Acudiente",
      contactPhone: "0000000000",
      schoolId: schoolA.id,
    },
  });
  const enrollmentB = await prisma.enrollment.create({
    data: {
      studentId: studentB.id,
      classId: classB.id,
      year,
      status: "ACTIVE",
      studentGradeLevel: "PRIMERO",
      guardianFullName: "Acudiente B",
      guardianDocNumber: `DOC-B-${suffix}`,
      guardianRelation: "Acudiente",
      contactPhone: "0000000000",
      schoolId: schoolB.id,
    },
  });
  await prisma.grade.create({
    data: {
      enrollmentId: enrollmentA.id,
      period: "1",
      name: "Matematicas",
      score: 90,
      maxScore: 100,
    },
  });
  await prisma.grade.create({
    data: {
      enrollmentId: enrollmentB.id,
      period: "1",
      name: "Matematicas",
      score: 90,
      maxScore: 100,
    },
  });

  try {
    await withServer(async (baseUrl) => {
      const tokenA = authToken("ADMIN", adminA.id, schoolA.id);
      const tokenB = authToken("ADMIN", adminB.id, schoolB.id);

      const settingsA = await apiPut(baseUrl, tokenA, "/api/academic-closure/settings", {
        minAverage: 81,
        maxFailedSubjects: 1,
      });
      assert.equal(settingsA.status, 200);

      const settingsB = await apiPut(baseUrl, tokenB, "/api/academic-closure/settings", {
        minAverage: 70,
        maxFailedSubjects: 3,
      });
      assert.equal(settingsB.status, 200);

      const readA = (await (
        await apiGet(baseUrl, tokenA, "/api/academic-closure/settings")
      ).json()) as { minAverage: number; maxFailedSubjects: number };
      const readB = (await (
        await apiGet(baseUrl, tokenB, "/api/academic-closure/settings")
      ).json()) as { minAverage: number; maxFailedSubjects: number };
      assert.deepEqual(readA, { minAverage: 81, maxFailedSubjects: 1 });
      assert.deepEqual(readB, { minAverage: 70, maxFailedSubjects: 3 });

      const runA = await apiPost(baseUrl, tokenA, "/api/academic-closure/run", { year });
      assert.equal(runA.status, 200);
      const runBody = (await runA.json()) as { processed: number };
      assert.equal(runBody.processed, 1);

      const listA = (await (
        await apiGet(baseUrl, tokenA, `/api/academic-closure?year=${year}`)
      ).json()) as { data: Array<{ enrollmentId: string }> };
      assert.ok(listA.data.some((row) => row.enrollmentId === enrollmentA.id));

      const listB = (await (
        await apiGet(baseUrl, tokenB, `/api/academic-closure?year=${year}`)
      ).json()) as { data: Array<{ enrollmentId: string }> };
      assert.equal(
        listB.data.some((row) => row.enrollmentId === enrollmentA.id),
        false
      );
      assert.equal(
        listB.data.some((row) => row.enrollmentId === enrollmentB.id),
        false
      );
    });
  } finally {
    await prisma.academicClosureResult.deleteMany({
      where: { enrollmentId: { in: [enrollmentA.id, enrollmentB.id] } },
    });
    await prisma.grade.deleteMany({
      where: { enrollmentId: { in: [enrollmentA.id, enrollmentB.id] } },
    });
    await prisma.enrollment.deleteMany({
      where: { id: { in: [enrollmentA.id, enrollmentB.id] } },
    });
    await prisma.class.deleteMany({ where: { id: { in: [classA.id, classB.id] } } });
    await prisma.student.deleteMany({ where: { id: { in: [studentA.id, studentB.id] } } });
    await prisma.teacher.deleteMany({ where: { id: { in: [teacherA.id, teacherB.id] } } });
    await prisma.user.deleteMany({
      where: { id: { in: [adminA.id, adminB.id, teacherUserA.id, teacherUserB.id] } },
    });
    await prisma.school.deleteMany({ where: { id: { in: [schoolA.id, schoolB.id] } } });
    await deletePromotionSettings(schoolA.id);
    await deletePromotionSettings(schoolB.id);
  }
});
