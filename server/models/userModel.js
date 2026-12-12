function findUserByEmail(db, email) {
  return db
    .prepare(
      `SELECT u.id, u.school_id, u.name, u.email, u.password_hash, u.role, u.class_id, u.roll_number,
              s.name AS school_name, s.code AS school_code, c.name AS class_name
       FROM users u
       JOIN schools s ON s.id = u.school_id
       LEFT JOIN classes c ON c.id = u.class_id
       WHERE lower(u.email) = lower(?)`
    )
    .get(email);
}

function listSchoolClasses(db, schoolId) {
  return db
    .prepare(
      `SELECT c.id, c.name, c.teacher_id, u.name AS teacher_name
       FROM classes c
       LEFT JOIN users u ON u.id = c.teacher_id
       WHERE c.school_id = ?
       ORDER BY c.name ASC`
    )
    .all(schoolId);
}

function listSchoolTeachers(db, schoolId) {
  return db
    .prepare(
      `SELECT u.id, u.name, u.email, u.school_id,
              GROUP_CONCAT(c.name, ', ') AS assigned_classes
       FROM users u
       LEFT JOIN classes c ON c.teacher_id = u.id
       WHERE u.school_id = ? AND u.role = 'teacher'
       GROUP BY u.id
       ORDER BY u.id DESC`
    )
    .all(schoolId);
}

function createTeacher(db, { schoolId, name, email, passwordHash, className }) {
  const runCreate = db.transaction(() => {
    const userRes = db
      .prepare(
        `INSERT INTO users (school_id, name, email, password_hash, role, class_id, roll_number)
         VALUES (?, ?, ?, ?, 'teacher', NULL, NULL)`
      )
      .run(schoolId, name, email, passwordHash);

    const teacherId = userRes.lastInsertRowid;

    if (className) {
      db.prepare(
        'INSERT INTO classes (school_id, name, teacher_id) VALUES (?, ?, ?)'
      ).run(schoolId, className, teacherId);
    }

    return db
      .prepare(
        `SELECT u.id, u.name, u.email, u.school_id,
                GROUP_CONCAT(c.name, ', ') AS assigned_classes
         FROM users u
         LEFT JOIN classes c ON c.teacher_id = u.id
         WHERE u.id = ?
         GROUP BY u.id`
      )
      .get(teacherId);
  });

  return runCreate();
}

function removeTeacher(db, { teacherId, schoolId }) {
  const runRemove = db.transaction(() => {
    const teacher = db
      .prepare("SELECT id, school_id, name FROM users WHERE id = ? AND role = 'teacher'")
      .get(teacherId);

    if (!teacher) return { outcome: 'not_found' };
    if (teacher.school_id !== schoolId) return { outcome: 'forbidden_school' };

    const teacherClasses = db
      .prepare('SELECT id FROM classes WHERE teacher_id = ? AND school_id = ?')
      .all(teacherId, schoolId);
    const classIds = teacherClasses.map((c) => c.id);

    // Clean up dependent records in safe foreign-key order
    db.prepare(
      'DELETE FROM decision_records WHERE request_id IN (SELECT id FROM correction_requests WHERE requested_by = ?)'
    ).run(teacherId);
    db.prepare('DELETE FROM correction_requests WHERE requested_by = ?').run(teacherId);

    if (classIds.length > 0) {
      const placeholders = classIds.map(() => '?').join(', ');
      db.prepare(
        `DELETE FROM decision_records WHERE request_id IN (SELECT id FROM correction_requests WHERE class_id IN (${placeholders}))`
      ).run(...classIds);
      db.prepare(`DELETE FROM correction_requests WHERE class_id IN (${placeholders})`).run(
        ...classIds
      );
      db.prepare(`DELETE FROM student_requests WHERE class_id IN (${placeholders})`).run(
        ...classIds
      );
      db.prepare(`DELETE FROM session_attendance WHERE class_id IN (${placeholders})`).run(
        ...classIds
      );
      db.prepare(`DELETE FROM class_sessions WHERE class_id IN (${placeholders})`).run(
        ...classIds
      );
      db.prepare(`DELETE FROM attendance WHERE class_id IN (${placeholders})`).run(...classIds);
      db.prepare(`UPDATE users SET class_id = NULL WHERE class_id IN (${placeholders})`).run(
        ...classIds
      );
      db.prepare(`DELETE FROM classes WHERE id IN (${placeholders})`).run(...classIds);
    }

    db.prepare('DELETE FROM leave_requests WHERE user_id = ?').run(teacherId);
    db.prepare('DELETE FROM student_requests WHERE decided_by = ?').run(teacherId);
    db.prepare('DELETE FROM class_sessions WHERE teacher_id = ?').run(teacherId);
    db.prepare("DELETE FROM users WHERE id = ? AND school_id = ? AND role = 'teacher'").run(
      teacherId,
      schoolId
    );

    return { outcome: 'deleted', teacher };
  });

  return runRemove();
}

function listSchoolStudents(db, schoolId) {
  return db
    .prepare(
      `SELECT u.id, u.name, u.email, u.roll_number, u.class_id, u.school_id,
              c.name AS class_name
       FROM users u
       LEFT JOIN classes c ON c.id = u.class_id
       WHERE u.school_id = ? AND u.role = 'student'
       ORDER BY u.id DESC`
    )
    .all(schoolId);
}

function createStudent(db, { schoolId, name, email, passwordHash, classId, rollNumber }) {
  const result = db
    .prepare(
      `INSERT INTO users (school_id, name, email, password_hash, role, class_id, roll_number)
       VALUES (?, ?, ?, ?, 'student', ?, ?)`
    )
    .run(schoolId, name, email, passwordHash, classId, rollNumber);

  return db
    .prepare(
      `SELECT u.id, u.name, u.email, u.roll_number, u.class_id, u.school_id,
              c.name AS class_name
       FROM users u
       LEFT JOIN classes c ON c.id = u.class_id
       WHERE u.id = ?`
    )
    .get(result.lastInsertRowid);
}

function removeStudent(db, { studentId, schoolId }) {
  const runRemove = db.transaction(() => {
    const student = db
      .prepare("SELECT id, school_id, name FROM users WHERE id = ? AND role = 'student'")
      .get(studentId);

    if (!student) return { outcome: 'not_found' };
    if (student.school_id !== schoolId) return { outcome: 'forbidden_school' };

    db.prepare('DELETE FROM leave_requests WHERE user_id = ?').run(studentId);
    db.prepare('DELETE FROM student_requests WHERE student_id = ?').run(studentId);
    db.prepare('DELETE FROM session_attendance WHERE student_id = ?').run(studentId);
    db.prepare("DELETE FROM users WHERE id = ? AND school_id = ? AND role = 'student'").run(
      studentId,
      schoolId
    );

    return { outcome: 'deleted', student };
  });

  return runRemove();
}

function getSchoolActivityLogs(db, schoolId) {
  const sessions = db
    .prepare(
      `SELECT
         cs.id,
         cs.title,
         cs.start_time,
         cs.end_time,
         cs.created_at,
         c.name AS class_name,
         u.name AS teacher_name
       FROM class_sessions cs
       JOIN classes c ON c.id = cs.class_id
       JOIN users u ON u.id = cs.teacher_id
       WHERE cs.school_id = ?
       ORDER BY cs.created_at DESC, cs.id DESC`
    )
    .all(schoolId);

  const attendanceStmt = db.prepare(
    `SELECT
       sa.student_id,
       stu.name AS student_name,
       stu.roll_number,
       sa.status AS attendance_status,
       sa.arrival_status,
       sa.joined_at,
       sa.left_at,
       sa.left_early_minutes,
       sa.marked_status
     FROM session_attendance sa
     JOIN users stu ON stu.id = sa.student_id
     WHERE sa.session_id = ? AND sa.school_id = ?
     ORDER BY stu.roll_number ASC, stu.name ASC`
  );

  const sessionLogs = sessions.map((s) => ({
    ...s,
    students: attendanceStmt.all(s.id, schoolId)
  }));

  const decisions = db
    .prepare(
      `SELECT
         dr.id,
         dr.decision,
         dr.original_status,
         dr.proposed_status,
         dr.final_attendance_status,
         dr.decided_at,
         a.student_name,
         a.roll_number,
         a.attendance_date,
         c.name AS class_name,
         dec.name AS decided_by_name
       FROM decision_records dr
       JOIN attendance a ON a.id = dr.attendance_id
       JOIN classes c ON c.id = a.class_id
       JOIN users dec ON dec.id = dr.decided_by
       WHERE dr.school_id = ?
       ORDER BY dr.decided_at DESC, dr.id DESC`
    )
    .all(schoolId);

  return { sessionLogs, decisions };
}

module.exports = {
  findUserByEmail,
  listSchoolClasses,
  listSchoolTeachers,
  createTeacher,
  removeTeacher,
  listSchoolStudents,
  createStudent,
  removeStudent,
  getSchoolActivityLogs
};
