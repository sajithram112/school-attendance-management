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

module.exports = {
  findUserByEmail,
  listSchoolClasses,
  listSchoolTeachers,
  createTeacher,
  removeTeacher,
  listSchoolStudents,
  createStudent,
  removeStudent
};
