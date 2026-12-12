function createSession(db, { schoolId, classId, teacherId, title, startTime, endTime }) {
  const runCreate = db.transaction(() => {
    const result = db
      .prepare(
        `INSERT INTO class_sessions (school_id, class_id, teacher_id, title, start_time, end_time)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(schoolId, classId, teacherId, title, startTime, endTime);

    const sessionId = result.lastInsertRowid;

    // Create initial 'not_attended' record for every student enrolled in this class
    const students = db
      .prepare(
        `SELECT id
         FROM users
         WHERE role = 'student' AND school_id = ? AND class_id = ?`
      )
      .all(schoolId, classId);

    const insertInitial = db.prepare(
      `INSERT INTO session_attendance (session_id, school_id, class_id, student_id, status)
       VALUES (?, ?, ?, ?, 'not_attended')`
    );

    for (const student of students) {
      insertInitial.run(sessionId, schoolId, classId, student.id);
    }

    return findSessionById(db, sessionId);
  });

  return runCreate();
}

function findSessionById(db, sessionId) {
  return db
    .prepare(
      `SELECT
         cs.id,
         cs.school_id,
         cs.class_id,
         cs.teacher_id,
         cs.title,
         cs.start_time,
         cs.end_time,
         cs.created_at,
         c.name AS class_name,
         u.name AS teacher_name
       FROM class_sessions cs
       JOIN classes c ON c.id = cs.class_id
       JOIN users u ON u.id = cs.teacher_id
       WHERE cs.id = ?`
    )
    .get(sessionId);
}

function getTeacherSessions(db, teacherId, schoolId) {
  return db
    .prepare(
      `SELECT
         cs.id,
         cs.school_id,
         cs.class_id,
         cs.teacher_id,
         cs.title,
         cs.start_time,
         cs.end_time,
         cs.created_at,
         c.name AS class_name
       FROM class_sessions cs
       JOIN classes c ON c.id = cs.class_id
       WHERE cs.teacher_id = ? AND cs.school_id = ?
       ORDER BY cs.start_time DESC, cs.id DESC`
    )
    .all(teacherId, schoolId);
}

function getStudentSessions(db, studentId, schoolId, classId) {
  return db
    .prepare(
      `SELECT
         cs.id,
         cs.school_id,
         cs.class_id,
         cs.teacher_id,
         cs.title,
         cs.start_time,
         cs.end_time,
         cs.created_at,
         c.name AS class_name,
         u.name AS teacher_name,
         COALESCE(sa.status, 'not_attended') AS attendance_status,
         sa.joined_at,
         sa.left_at,
         sa.arrival_status,
         sa.left_early_minutes,
         sa.marked_status,
         sr.id AS student_request_id,
         sr.proposed_status AS student_request_proposed,
         sr.reason AS student_request_reason,
         sr.status AS student_request_status,
         sr.decided_at AS student_request_decided_at
       FROM class_sessions cs
       JOIN classes c ON c.id = cs.class_id
       JOIN users u ON u.id = cs.teacher_id
       LEFT JOIN session_attendance sa
         ON sa.session_id = cs.id AND sa.student_id = ?
       LEFT JOIN student_requests sr
         ON sr.id = (
           SELECT id FROM student_requests
           WHERE session_id = cs.id AND student_id = ?
           ORDER BY id DESC
           LIMIT 1
         )
       WHERE cs.school_id = ? AND cs.class_id = ?
       ORDER BY cs.start_time DESC, cs.id DESC`
    )
    .all(studentId, studentId, schoolId, classId);
}

function getSessionStudents(db, sessionId, schoolId, classId) {
  return db
    .prepare(
      `SELECT
         u.id AS student_id,
         u.name AS student_name,
         u.roll_number,
         u.email,
         COALESCE(sa.status, 'not_attended') AS attendance_status,
         sa.joined_at,
         sa.left_at,
         COALESCE(sa.arrival_status, 'not_attended') AS timing_status,
         COALESCE(sa.left_early_minutes, 0) AS left_early_minutes,
         sa.marked_status
       FROM users u
       LEFT JOIN session_attendance sa
         ON sa.session_id = ? AND sa.student_id = u.id
       WHERE u.role = 'student' AND u.school_id = ? AND u.class_id = ?
       ORDER BY u.roll_number ASC, u.name ASC`
    )
    .all(sessionId, schoolId, classId);
}

function findStudentAttendance(db, sessionId, studentId) {
  return db
    .prepare(
      `SELECT *
       FROM session_attendance
       WHERE session_id = ? AND student_id = ?`
    )
    .get(sessionId, studentId);
}

function recordStudentAttend(db, { sessionId, schoolId, classId, studentId, joinedAt, arrivalStatus }) {
  const existing = findStudentAttendance(db, sessionId, studentId);
  if (existing) {
    db.prepare(
      `UPDATE session_attendance
       SET status = 'attended', joined_at = ?, arrival_status = ?
       WHERE session_id = ? AND student_id = ?`
    ).run(joinedAt, arrivalStatus, sessionId, studentId);
  } else {
    db.prepare(
      `INSERT INTO session_attendance
       (session_id, school_id, class_id, student_id, status, joined_at, arrival_status)
       VALUES (?, ?, ?, ?, 'attended', ?, ?)`
    ).run(sessionId, schoolId, classId, studentId, joinedAt, arrivalStatus);
  }

  return findStudentAttendance(db, sessionId, studentId);
}

function recordStudentLeave(db, { sessionId, studentId, leftAt, leftEarlyMinutes }) {
  db.prepare(
    `UPDATE session_attendance
     SET left_at = ?, left_early_minutes = ?
     WHERE session_id = ? AND student_id = ?`
  ).run(leftAt, leftEarlyMinutes, sessionId, studentId);

  return findStudentAttendance(db, sessionId, studentId);
}

function findStudentById(db, studentId) {
  return db
    .prepare(
      `SELECT id, school_id, class_id, name, roll_number, role
       FROM users
       WHERE id = ? AND role = 'student'`
    )
    .get(studentId);
}

function markStudentSessionAttendance(db, { session, student, status }) {
  const runMark = db.transaction(() => {
    const existing = findStudentAttendance(db, session.id, student.id);
    if (existing) {
      db.prepare(
        `UPDATE session_attendance
         SET marked_status = ?
         WHERE session_id = ? AND student_id = ?`
      ).run(status, session.id, student.id);
    } else {
      db.prepare(
        `INSERT INTO session_attendance
         (session_id, school_id, class_id, student_id, status, marked_status)
         VALUES (?, ?, ?, ?, 'not_attended', ?)`
      ).run(session.id, session.school_id, session.class_id, student.id, status);
    }

    const attendanceDate = String(session.start_time).slice(0, 10);
    const rollNumber = student.roll_number || `STU-${student.id}`;
    const existingMain = db
      .prepare(
        `SELECT id
         FROM attendance
         WHERE school_id = ? AND class_id = ? AND roll_number = ? AND attendance_date = ?`
      )
      .get(session.school_id, session.class_id, rollNumber, attendanceDate);

    const now = new Date().toISOString();
    if (existingMain) {
      db.prepare(
        `UPDATE attendance
         SET status = ?, updated_at = ?
         WHERE id = ?`
      ).run(status, now, existingMain.id);
    } else {
      db.prepare(
        `INSERT INTO attendance
         (school_id, class_id, student_name, roll_number, attendance_date, status, submitted, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
      ).run(
        session.school_id,
        session.class_id,
        student.name,
        rollNumber,
        attendanceDate,
        status,
        now
      );
    }

    return findStudentAttendance(db, session.id, student.id);
  });

  return runMark();
}

function findStudentRequestById(db, requestId) {
  return db
    .prepare(
      `SELECT
         sr.*,
         cs.title AS session_title,
         cs.start_time,
         cs.teacher_id,
         c.name AS class_name,
         stu.name AS student_name,
         stu.roll_number,
         dec.name AS decided_by_name
       FROM student_requests sr
       JOIN class_sessions cs ON cs.id = sr.session_id
       JOIN classes c ON c.id = sr.class_id
       JOIN users stu ON stu.id = sr.student_id
       LEFT JOIN users dec ON dec.id = sr.decided_by
       WHERE sr.id = ?`
    )
    .get(requestId);
}

function findPendingStudentRequest(db, sessionId, studentId) {
  return db
    .prepare(
      `SELECT id
       FROM student_requests
       WHERE session_id = ? AND student_id = ? AND status = 'pending'`
    )
    .get(sessionId, studentId);
}

function createStudentRequest(db, data) {
  const now = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO student_requests
       (school_id, class_id, session_id, student_id, original_status, proposed_status, reason, status, requested_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
    )
    .run(
      data.schoolId,
      data.classId,
      data.sessionId,
      data.studentId,
      data.originalStatus,
      data.proposedStatus,
      data.reason,
      now
    );

  return findStudentRequestById(db, result.lastInsertRowid);
}

function getStudentRequestsForTeacher(db, teacherId, schoolId) {
  return db
    .prepare(
      `SELECT
         sr.*,
         cs.title AS session_title,
         cs.start_time,
         c.name AS class_name,
         stu.name AS student_name,
         stu.roll_number,
         dec.name AS decided_by_name
       FROM student_requests sr
       JOIN class_sessions cs ON cs.id = sr.session_id
       JOIN classes c ON c.id = sr.class_id
       JOIN users stu ON stu.id = sr.student_id
       LEFT JOIN users dec ON dec.id = sr.decided_by
       WHERE sr.school_id = ? AND c.teacher_id = ?
       ORDER BY
         CASE WHEN sr.status = 'pending' THEN 0 ELSE 1 END,
         sr.requested_at DESC,
         sr.id DESC`
    )
    .all(schoolId, teacherId);
}

function decideStudentRequest(db, { requestId, schoolId, teacherId, decision }) {
  const runDecide = db.transaction(() => {
    const existing = findStudentRequestById(db, requestId);
    if (!existing) {
      return { outcome: 'not_found' };
    }
    if (existing.school_id !== schoolId || existing.teacher_id !== teacherId) {
      return { outcome: 'forbidden' };
    }

    const now = new Date().toISOString();
    const updateReq = db
      .prepare(
        `UPDATE student_requests
         SET status = ?, decided_by = ?, decided_at = ?
         WHERE id = ? AND status = 'pending'`
      )
      .run(decision, teacherId, now, requestId);

    if (updateReq.changes === 0) {
      return {
        outcome: 'already_decided',
        request: findStudentRequestById(db, requestId)
      };
    }

    if (decision === 'approved') {
      const session = findSessionById(db, existing.session_id);
      const student = findStudentById(db, existing.student_id);
      if (session && student) {
        markStudentSessionAttendance(db, {
          session,
          student,
          status: existing.proposed_status
        });
      }
    }

    return {
      outcome: 'decided',
      request: findStudentRequestById(db, requestId)
    };
  });

  return runDecide.immediate();
}

module.exports = {
  createSession,
  findSessionById,
  getTeacherSessions,
  getStudentSessions,
  getSessionStudents,
  findStudentAttendance,
  recordStudentAttend,
  recordStudentLeave,
  findStudentById,
  markStudentSessionAttendance,
  findStudentRequestById,
  findPendingStudentRequest,
  createStudentRequest,
  getStudentRequestsForTeacher,
  decideStudentRequest
};
