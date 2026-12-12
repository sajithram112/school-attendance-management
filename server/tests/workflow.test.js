const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { initDb } = require('../db');
const { migrateData } = require('../migrate/migrate');
const createApp = require('../app');

function createTestServer() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'erp-test-'));
  const dbPath = path.join(tempDir, 'test.db');
  const db = initDb(dbPath);
  migrateData(db);

  const app = createApp(db);
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    db,
    baseUrl,
    close: () => {
      server.close();
      db.close();
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  };
}

async function loginAs(baseUrl, email, password = 'password123') {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  assert.equal(res.status, 200);
  return res.json();
}

test('unauthenticated requests are rejected with 401', async () => {
  const ctx = createTestServer();
  try {
    const res = await fetch(`${ctx.baseUrl}/api/requests`);
    assert.equal(res.status, 401);
  } finally {
    ctx.close();
  }
});

test('school and class isolation enforced on server', async () => {
  const ctx = createTestServer();
  try {
    const oakTeacher1 = await loginAs(ctx.baseUrl, 'teacher1.oak@school.test');
    const oakPrincipal = await loginAs(ctx.baseUrl, 'principal.oak@school.test');
    const mapPrincipal = await loginAs(ctx.baseUrl, 'principal.map@school.test');

    // Look up classes and attendance entries directly in test DB to craft cross-class/cross-school attempts
    const oakClass5B = ctx.db
      .prepare("SELECT id FROM classes WHERE name = 'Grade 5 - B'")
      .get();
    const oak5BAttendance = ctx.db
      .prepare('SELECT id FROM attendance WHERE class_id = ? LIMIT 1')
      .get(oakClass5B.id);

    const mapClass7A = ctx.db
      .prepare("SELECT id FROM classes WHERE name = 'Grade 7 - A'")
      .get();
    const map7AAttendance = ctx.db
      .prepare('SELECT id FROM attendance WHERE class_id = ? LIMIT 1')
      .get(mapClass7A.id);

    // 1. Class isolation: Oakridge teacher 1 cannot view or submit for Grade 5 - B (assigned to teacher 2)
    const classRes = await fetch(`${ctx.baseUrl}/api/attendance?classId=${oakClass5B.id}`, {
      headers: { Authorization: `Bearer ${oakTeacher1.token}` }
    });
    assert.equal(classRes.status, 403);

    const wrongClassReq = await fetch(`${ctx.baseUrl}/api/requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakTeacher1.token}`
      },
      body: JSON.stringify({
        attendanceId: oak5BAttendance.id,
        proposedStatus: 'present',
        reason: 'Trying to edit another teacher class'
      })
    });
    assert.equal(wrongClassReq.status, 403);

    // 2. School isolation: Oakridge teacher 1 cannot view or submit for Maplewood class
    const crossSchoolClassRes = await fetch(`${ctx.baseUrl}/api/attendance?classId=${mapClass7A.id}`, {
      headers: { Authorization: `Bearer ${oakTeacher1.token}` }
    });
    assert.equal(crossSchoolClassRes.status, 403);

    const crossSchoolReq = await fetch(`${ctx.baseUrl}/api/requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakTeacher1.token}`
      },
      body: JSON.stringify({
        attendanceId: map7AAttendance.id,
        proposedStatus: 'present',
        reason: 'Trying to edit another school attendance'
      })
    });
    assert.equal(crossSchoolReq.status, 403);

    // 3. School isolation on principal queue and decision
    const oakQueueRes = await fetch(`${ctx.baseUrl}/api/requests`, {
      headers: { Authorization: `Bearer ${oakPrincipal.token}` }
    });
    assert.equal(oakQueueRes.status, 200);
    const oakQueueData = await oakQueueRes.json();
    assert.ok(oakQueueData.requests.length > 0);
    for (const item of oakQueueData.requests) {
      assert.equal(item.school_id, oakPrincipal.user.schoolId);
    }

    const oakRequestId = oakQueueData.requests[0].id;
    const crossSchoolDecide = await fetch(`${ctx.baseUrl}/api/requests/${oakRequestId}/decide`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mapPrincipal.token}`
      },
      body: JSON.stringify({ decision: 'approved' })
    });
    assert.equal(crossSchoolDecide.status, 403);

    // 4. Role isolation: Teacher cannot decide a request
    const teacherDecide = await fetch(`${ctx.baseUrl}/api/requests/${oakRequestId}/decide`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakTeacher1.token}`
      },
      body: JSON.stringify({ decision: 'approved' })
    });
    assert.equal(teacherDecide.status, 403);
  } finally {
    ctx.close();
  }
});

test('teacher submits request and principal approves it, updating attendance and audit record', async () => {
  const ctx = createTestServer();
  try {
    const oakTeacher1 = await loginAs(ctx.baseUrl, 'teacher1.oak@school.test');
    const oakPrincipal = await loginAs(ctx.baseUrl, 'principal.oak@school.test');

    // Fetch teacher's assigned attendance records and pick one without a pending request
    const attRes = await fetch(`${ctx.baseUrl}/api/attendance`, {
      headers: { Authorization: `Bearer ${oakTeacher1.token}` }
    });
    assert.equal(attRes.status, 200);
    const attData = await attRes.json();
    const target = attData.records.find((r) => !r.pending_request_id && r.status === 'late');
    assert.ok(target, 'Expected a submitted late attendance record without a pending request');

    // Submit correction request: late -> present
    const createRes = await fetch(`${ctx.baseUrl}/api/requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakTeacher1.token}`
      },
      body: JSON.stringify({
        attendanceId: target.id,
        proposedStatus: 'present',
        reason: 'School bus arrived late due to traffic diversion'
      })
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    const requestId = created.request.id;
    assert.equal(created.request.status, 'pending');
    assert.equal(created.request.original_status, 'late');
    assert.equal(created.request.proposed_status, 'present');

    // Principal approves the request
    const approveRes = await fetch(`${ctx.baseUrl}/api/requests/${requestId}/decide`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakPrincipal.token}`
      },
      body: JSON.stringify({ decision: 'approved' })
    });
    assert.equal(approveRes.status, 200);
    const approvedData = await approveRes.json();

    assert.equal(approvedData.request.status, 'approved');
    assert.equal(approvedData.request.decided_by, oakPrincipal.user.id);
    assert.ok(approvedData.request.decided_at);
    assert.equal(approvedData.request.current_attendance_status, 'present');

    // Verify DB consistency between attendance and decision_records
    const dbAttendance = ctx.db.prepare('SELECT status FROM attendance WHERE id = ?').get(target.id);
    assert.equal(dbAttendance.status, 'present');

    const decisions = ctx.db
      .prepare('SELECT * FROM decision_records WHERE request_id = ?')
      .all(requestId);
    assert.equal(decisions.length, 1);
    assert.equal(decisions[0].decision, 'approved');
    assert.equal(decisions[0].original_status, 'late');
    assert.equal(decisions[0].proposed_status, 'present');
    assert.equal(decisions[0].final_attendance_status, 'present');
    assert.equal(decisions[0].decided_by, oakPrincipal.user.id);
  } finally {
    ctx.close();
  }
});

test('principal rejection leaves attendance unchanged and creates one decision record', async () => {
  const ctx = createTestServer();
  try {
    const oakPrincipal = await loginAs(ctx.baseUrl, 'principal.oak@school.test');

    const queueRes = await fetch(`${ctx.baseUrl}/api/requests?status=pending`, {
      headers: { Authorization: `Bearer ${oakPrincipal.token}` }
    });
    assert.equal(queueRes.status, 200);
    const queueData = await queueRes.json();
    const targetReq = queueData.requests[0];
    assert.ok(targetReq);

    const rejectRes = await fetch(`${ctx.baseUrl}/api/requests/${targetReq.id}/decide`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakPrincipal.token}`
      },
      body: JSON.stringify({ decision: 'rejected' })
    });
    assert.equal(rejectRes.status, 200);
    const rejectData = await rejectRes.json();

    assert.equal(rejectData.request.status, 'rejected');
    assert.equal(rejectData.request.current_attendance_status, targetReq.original_status);

    const dbAttendance = ctx.db
      .prepare('SELECT status FROM attendance WHERE id = ?')
      .get(targetReq.attendance_id);
    assert.equal(dbAttendance.status, targetReq.original_status);

    const decisions = ctx.db
      .prepare('SELECT * FROM decision_records WHERE request_id = ?')
      .all(targetReq.id);
    assert.equal(decisions.length, 1);
    assert.equal(decisions[0].decision, 'rejected');
    assert.equal(decisions[0].final_attendance_status, targetReq.original_status);
  } finally {
    ctx.close();
  }
});

test('repeated and competing decisions leave one final outcome and one decision record', async () => {
  const ctx = createTestServer();
  try {
    const oakPrincipal = await loginAs(ctx.baseUrl, 'principal.oak@school.test');

    const queueRes = await fetch(`${ctx.baseUrl}/api/requests?status=pending`, {
      headers: { Authorization: `Bearer ${oakPrincipal.token}` }
    });
    const queueData = await queueRes.json();
    assert.ok(queueData.requests.length >= 2);

    // 1. Sequential repeated decision
    const firstReq = queueData.requests[0];
    const firstDecide = await fetch(`${ctx.baseUrl}/api/requests/${firstReq.id}/decide`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakPrincipal.token}`
      },
      body: JSON.stringify({ decision: 'approved' })
    });
    assert.equal(firstDecide.status, 200);

    const repeatDecide = await fetch(`${ctx.baseUrl}/api/requests/${firstReq.id}/decide`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakPrincipal.token}`
      },
      body: JSON.stringify({ decision: 'rejected' })
    });
    assert.equal(repeatDecide.status, 409);

    const firstRecords = ctx.db
      .prepare('SELECT * FROM decision_records WHERE request_id = ?')
      .all(firstReq.id);
    assert.equal(firstRecords.length, 1);
    assert.equal(firstRecords[0].decision, 'approved');

    // 2. Concurrent competing decisions on the second pending request
    const secondReq = queueData.requests[1];
    const [resA, resB] = await Promise.all([
      fetch(`${ctx.baseUrl}/api/requests/${secondReq.id}/decide`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${oakPrincipal.token}`
        },
        body: JSON.stringify({ decision: 'approved' })
      }),
      fetch(`${ctx.baseUrl}/api/requests/${secondReq.id}/decide`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${oakPrincipal.token}`
        },
        body: JSON.stringify({ decision: 'rejected' })
      })
    ]);

    const statuses = [resA.status, resB.status].sort();
    assert.deepEqual(statuses, [200, 409]);

    const secondRecords = ctx.db
      .prepare('SELECT * FROM decision_records WHERE request_id = ?')
      .all(secondReq.id);
    assert.equal(secondRecords.length, 1);

    const finalReq = ctx.db
      .prepare('SELECT status FROM correction_requests WHERE id = ?')
      .get(secondReq.id);
    assert.equal(finalReq.status, secondRecords[0].decision);

    const finalAttendance = ctx.db
      .prepare('SELECT status FROM attendance WHERE id = ?')
      .get(secondReq.attendance_id);
    assert.equal(finalAttendance.status, secondRecords[0].final_attendance_status);
  } finally {
    ctx.close();
  }
});

test('teacher posts class session, student attends and leaves early, and teacher marks attendance', async () => {
  const ctx = createTestServer();
  try {
    const oakTeacher1 = await loginAs(ctx.baseUrl, 'teacher1.oak@school.test');
    const oakStudent5A = await loginAs(ctx.baseUrl, 'student1.oak@school.test');
    const oakStudent6A = await loginAs(ctx.baseUrl, 'student4.oak@school.test');
    const mapStudent7A = await loginAs(ctx.baseUrl, 'student1.map@school.test');

    const oakClass5A = ctx.db.prepare("SELECT id FROM classes WHERE name = 'Grade 5 - A'").get();
    const oakClass5B = ctx.db.prepare("SELECT id FROM classes WHERE name = 'Grade 5 - B'").get();

    const now = Date.now();
    // 1. Teacher cannot post a session for an unassigned class (Grade 5 - B)
    const forbiddenSession = await fetch(`${ctx.baseUrl}/api/sessions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakTeacher1.token}`
      },
      body: JSON.stringify({
        classId: oakClass5B.id,
        title: 'Unauthorized Class',
        startTime: new Date(now).toISOString(),
        endTime: new Date(now + 30 * 60000).toISOString()
      })
    });
    assert.equal(forbiddenSession.status, 403);

    // 2. Teacher posts a session starting 1 min ago and ending in 30 mins (so join is on_time)
    const createSessionRes = await fetch(`${ctx.baseUrl}/api/sessions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakTeacher1.token}`
      },
      body: JSON.stringify({
        classId: oakClass5A.id,
        title: 'Mathematics',
        startTime: new Date(now - 60000).toISOString(),
        endTime: new Date(now + 30 * 60000).toISOString()
      })
    });
    assert.equal(createSessionRes.status, 201);
    const { session } = await createSessionRes.json();

    // Verify all students in Grade 5 - A start with initial 'not_attended' status in DB
    const initialRows = ctx.db
      .prepare('SELECT student_id, status FROM session_attendance WHERE session_id = ?')
      .all(session.id);
    assert.equal(initialRows.length, 3);
    assert.ok(initialRows.every((r) => r.status === 'not_attended'));

    // 3. Students from other standards or other schools cannot attend this session
    const wrongClassAttend = await fetch(`${ctx.baseUrl}/api/sessions/${session.id}/attend`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${oakStudent6A.token}` }
    });
    assert.equal(wrongClassAttend.status, 403);

    const wrongSchoolAttend = await fetch(`${ctx.baseUrl}/api/sessions/${session.id}/attend`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${mapStudent7A.token}` }
    });
    assert.equal(wrongSchoolAttend.status, 403);

    // 4. Grade 5 - A student attends (status -> attended, arrival_status -> on_time) and leaves early (Get Out)
    const attendRes = await fetch(`${ctx.baseUrl}/api/sessions/${session.id}/attend`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${oakStudent5A.token}` }
    });
    assert.equal(attendRes.status, 201);
    const attendData = await attendRes.json();
    assert.equal(attendData.attendance.status, 'attended');
    assert.equal(attendData.attendance.arrival_status, 'on_time');

    const leaveRes = await fetch(`${ctx.baseUrl}/api/sessions/${session.id}/leave`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${oakStudent5A.token}` }
    });
    assert.equal(leaveRes.status, 200);
    const leaveData = await leaveRes.json();
    assert.ok(leaveData.attendance.left_early_minutes >= 29);

    // 5. Teacher views session students: sees on_time + left_early_minutes and not_attended for others
    const studentsRes = await fetch(`${ctx.baseUrl}/api/sessions/${session.id}/students`, {
      headers: { Authorization: `Bearer ${oakTeacher1.token}` }
    });
    assert.equal(studentsRes.status, 200);
    const studentsData = await studentsRes.json();
    const s1 = studentsData.students.find((s) => s.student_id === oakStudent5A.user.id);
    const notAttended = studentsData.students.find((s) => s.student_id !== oakStudent5A.user.id);
    assert.equal(s1.timing_status, 'on_time');
    assert.ok(s1.left_early_minutes >= 29);
    assert.equal(notAttended.timing_status, 'not_attended');

    // 6. Teacher marks the early-leaver as absent
    const markRes = await fetch(`${ctx.baseUrl}/api/sessions/${session.id}/mark`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakTeacher1.token}`
      },
      body: JSON.stringify({ studentId: s1.student_id, status: 'absent' })
    });
    assert.equal(markRes.status, 200);
    const markData = await markRes.json();
    assert.equal(markData.attendance.marked_status, 'absent');
  } finally {
    ctx.close();
  }
});

test('student submits correction request with reason and teacher approves it', async () => {
  const ctx = createTestServer();
  try {
    const oakTeacher1 = await loginAs(ctx.baseUrl, 'teacher1.oak@school.test');
    const oakTeacher2 = await loginAs(ctx.baseUrl, 'teacher2.oak@school.test');
    const oakStudent5A = await loginAs(ctx.baseUrl, 'student1.oak@school.test');

    const oakClass5A = ctx.db.prepare("SELECT id FROM classes WHERE name = 'Grade 5 - A'").get();
    const now = Date.now();

    const createSessionRes = await fetch(`${ctx.baseUrl}/api/sessions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakTeacher1.token}`
      },
      body: JSON.stringify({
        classId: oakClass5A.id,
        title: 'Science',
        startTime: new Date(now - 60000).toISOString(),
        endTime: new Date(now + 30 * 60000).toISOString()
      })
    });
    assert.equal(createSessionRes.status, 201);
    const { session } = await createSessionRes.json();

    // Teacher marks student absent
    const markRes = await fetch(`${ctx.baseUrl}/api/sessions/${session.id}/mark`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakTeacher1.token}`
      },
      body: JSON.stringify({ studentId: oakStudent5A.user.id, status: 'absent' })
    });
    assert.equal(markRes.status, 200);

    // Student submits correction request with reason
    const reqRes = await fetch(`${ctx.baseUrl}/api/sessions/${session.id}/correction`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakStudent5A.token}`
      },
      body: JSON.stringify({
        proposedStatus: 'excused',
        reason: 'Visited school nurse during class period'
      })
    });
    assert.equal(reqRes.status, 201);
    const reqData = await reqRes.json();
    const requestId = reqData.request.id;
    assert.equal(reqData.request.status, 'pending');

    // Duplicate pending request is blocked
    const dupRes = await fetch(`${ctx.baseUrl}/api/sessions/${session.id}/correction`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakStudent5A.token}`
      },
      body: JSON.stringify({
        proposedStatus: 'present',
        reason: 'Trying duplicate'
      })
    });
    assert.equal(dupRes.status, 409);

    // Unassigned teacher cannot decide this student request
    const wrongTeacherDecide = await fetch(
      `${ctx.baseUrl}/api/sessions/student-requests/${requestId}/decide`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${oakTeacher2.token}`
        },
        body: JSON.stringify({ decision: 'approved' })
      }
    );
    assert.equal(wrongTeacherDecide.status, 403);

    // Assigned teacher views and approves request
    const listRes = await fetch(`${ctx.baseUrl}/api/sessions/student-requests`, {
      headers: { Authorization: `Bearer ${oakTeacher1.token}` }
    });
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    assert.ok(listData.requests.some((r) => r.id === requestId));

    const approveRes = await fetch(
      `${ctx.baseUrl}/api/sessions/student-requests/${requestId}/decide`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${oakTeacher1.token}`
        },
        body: JSON.stringify({ decision: 'approved' })
      }
    );
    assert.equal(approveRes.status, 200);
    const approvedData = await approveRes.json();
    assert.equal(approvedData.request.status, 'approved');

    // Both session_attendance and main attendance table reflect 'excused'
    const sa = ctx.db
      .prepare('SELECT marked_status FROM session_attendance WHERE session_id = ? AND student_id = ?')
      .get(session.id, oakStudent5A.user.id);
    assert.equal(sa.marked_status, 'excused');

    const att = ctx.db
      .prepare('SELECT status FROM attendance WHERE class_id = ? AND roll_number = ? AND attendance_date = ?')
      .get(oakClass5A.id, '5A-01', session.start_time.slice(0, 10));
    assert.equal(att.status, 'excused');

    // Repeat decision returns 409
    const repeatRes = await fetch(
      `${ctx.baseUrl}/api/sessions/student-requests/${requestId}/decide`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${oakTeacher1.token}`
        },
        body: JSON.stringify({ decision: 'rejected' })
      }
    );
    assert.equal(repeatRes.status, 409);
  } finally {
    ctx.close();
  }
});

test('principal manages teachers and students with custom credentials and school isolation', async () => {
  const ctx = createTestServer();
  try {
    const oakPrincipal = await loginAs(ctx.baseUrl, 'principal.oak@school.test');
    const mapPrincipal = await loginAs(ctx.baseUrl, 'principal.map@school.test');
    const oakTeacher1 = await loginAs(ctx.baseUrl, 'teacher1.oak@school.test');

    // 1. Non-principals get 403
    const teacherAccess = await fetch(`${ctx.baseUrl}/api/manage/teachers`, {
      headers: { Authorization: `Bearer ${oakTeacher1.token}` }
    });
    assert.equal(teacherAccess.status, 403);

    // 2. Principal creates a new teacher with specific email/password and class
    const addTeacherRes = await fetch(`${ctx.baseUrl}/api/manage/teachers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakPrincipal.token}`
      },
      body: JSON.stringify({
        name: 'Kavya Rao',
        email: 'kavya.oak@school.test',
        password: 'sharePass99',
        className: 'Grade 8 - A'
      })
    });
    assert.equal(addTeacherRes.status, 201);
    const { teacher } = await addTeacherRes.json();
    assert.equal(teacher.email, 'kavya.oak@school.test');

    // New teacher can sign in with shared credentials
    const newTeacherAuth = await loginAs(ctx.baseUrl, 'kavya.oak@school.test', 'sharePass99');
    assert.equal(newTeacherAuth.user.role, 'teacher');

    // 3. Principal creates a new student assigned to Grade 5 - A
    const oakClass5A = ctx.db.prepare("SELECT id FROM classes WHERE name = 'Grade 5 - A'").get();
    const mapClass7A = ctx.db.prepare("SELECT id FROM classes WHERE name = 'Grade 7 - A'").get();

    // Cannot create student in another school's class
    const crossClassStudent = await fetch(`${ctx.baseUrl}/api/manage/students`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakPrincipal.token}`
      },
      body: JSON.stringify({
        name: 'Cross School',
        email: 'cross@school.test',
        password: 'pass1234',
        rollNumber: '99-01',
        classId: mapClass7A.id
      })
    });
    assert.equal(crossClassStudent.status, 403);

    const addStudentRes = await fetch(`${ctx.baseUrl}/api/manage/students`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakPrincipal.token}`
      },
      body: JSON.stringify({
        name: 'Riya Kapoor',
        email: 'riya.oak@school.test',
        password: 'studentPass77',
        rollNumber: '5A-09',
        classId: oakClass5A.id
      })
    });
    assert.equal(addStudentRes.status, 201);
    const { student } = await addStudentRes.json();

    // New student can sign in with shared credentials
    const newStudentAuth = await loginAs(ctx.baseUrl, 'riya.oak@school.test', 'studentPass77');
    assert.equal(newStudentAuth.user.role, 'student');

    // 4. Maplewood principal cannot delete Oakridge's teacher or student
    const crossDeleteTeacher = await fetch(`${ctx.baseUrl}/api/manage/teachers/${teacher.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${mapPrincipal.token}` }
    });
    assert.equal(crossDeleteTeacher.status, 403);

    const crossDeleteStudent = await fetch(`${ctx.baseUrl}/api/manage/students/${student.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${mapPrincipal.token}` }
    });
    assert.equal(crossDeleteStudent.status, 403);

    // 5. Oakridge principal removes the created student and teacher
    const delStudentRes = await fetch(`${ctx.baseUrl}/api/manage/students/${student.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${oakPrincipal.token}` }
    });
    assert.equal(delStudentRes.status, 200);

    const delTeacherRes = await fetch(`${ctx.baseUrl}/api/manage/teachers/${teacher.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${oakPrincipal.token}` }
    });
    assert.equal(delTeacherRes.status, 200);
  } finally {
    ctx.close();
  }
});

test('students and teachers submit pre/post leave and permission requests, principal approves and views school logs', async () => {
  const ctx = createTestServer();
  try {
    const oakTeacher1 = await loginAs(ctx.baseUrl, 'teacher1.oak@school.test');
    const oakStudent5A = await loginAs(ctx.baseUrl, 'student1.oak@school.test');
    const oakPrincipal = await loginAs(ctx.baseUrl, 'principal.oak@school.test');
    const mapPrincipal = await loginAs(ctx.baseUrl, 'principal.map@school.test');

    // Student submits pre leave
    const stuLeaveRes = await fetch(`${ctx.baseUrl}/api/leaves`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakStudent5A.token}`
      },
      body: JSON.stringify({
        requestType: 'leave',
        timing: 'pre',
        leaveDate: '2026-12-20',
        reason: 'Medical checkup scheduled'
      })
    });
    assert.equal(stuLeaveRes.status, 201);
    const { leave: stuLeave } = await stuLeaveRes.json();

    // Teacher submits post permission
    const tchPermRes = await fetch(`${ctx.baseUrl}/api/leaves`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakTeacher1.token}`
      },
      body: JSON.stringify({
        requestType: 'permission',
        timing: 'post',
        leaveDate: '2026-12-11',
        reason: 'Left 20 minutes early for urgent family matter'
      })
    });
    assert.equal(tchPermRes.status, 201);

    // Non-principals cannot approve leaves or view principal logs
    const teacherDecide = await fetch(`${ctx.baseUrl}/api/leaves/${stuLeave.id}/decide`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakTeacher1.token}`
      },
      body: JSON.stringify({ decision: 'approved' })
    });
    assert.equal(teacherDecide.status, 403);

    const teacherLogs = await fetch(`${ctx.baseUrl}/api/manage/logs`, {
      headers: { Authorization: `Bearer ${oakTeacher1.token}` }
    });
    assert.equal(teacherLogs.status, 403);

    // Maplewood principal cannot decide Oakridge leave
    const crossLeaveDecide = await fetch(`${ctx.baseUrl}/api/leaves/${stuLeave.id}/decide`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mapPrincipal.token}`
      },
      body: JSON.stringify({ decision: 'approved' })
    });
    assert.equal(crossLeaveDecide.status, 403);

    // Oakridge principal approves student leave, repeat gets 409
    const approveLeave = await fetch(`${ctx.baseUrl}/api/leaves/${stuLeave.id}/decide`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakPrincipal.token}`
      },
      body: JSON.stringify({ decision: 'approved' })
    });
    assert.equal(approveLeave.status, 200);
    const approvedData = await approveLeave.json();
    assert.equal(approvedData.leave.status, 'approved');

    const repeatLeave = await fetch(`${ctx.baseUrl}/api/leaves/${stuLeave.id}/decide`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oakPrincipal.token}`
      },
      body: JSON.stringify({ decision: 'rejected' })
    });
    assert.equal(repeatLeave.status, 409);

    // Principal views school class & attendance logs
    const logsRes = await fetch(`${ctx.baseUrl}/api/manage/logs`, {
      headers: { Authorization: `Bearer ${oakPrincipal.token}` }
    });
    assert.equal(logsRes.status, 200);
    const logsData = await logsRes.json();
    assert.ok(logsData.sessionLogs.length >= 1);
    assert.ok(Array.isArray(logsData.decisions));
  } finally {
    ctx.close();
  }
});
