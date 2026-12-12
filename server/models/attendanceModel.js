function getTeacherClasses(db, teacherId, schoolId) {
  return db
    .prepare(
      `SELECT id, name, school_id, teacher_id
       FROM classes
       WHERE teacher_id = ? AND school_id = ?
       ORDER BY name ASC`
    )
    .all(teacherId, schoolId);
}

function findClassById(db, classId) {
  return db
    .prepare(
      `SELECT id, school_id, name, teacher_id
       FROM classes
       WHERE id = ?`
    )
    .get(classId);
}

function getTeacherAttendance(db, teacherId, schoolId, classId = null) {
  let sql = `
    SELECT
      a.id,
      a.school_id,
      a.class_id,
      c.name AS class_name,
      a.student_name,
      a.roll_number,
      a.attendance_date,
      a.status,
      a.submitted,
      a.updated_at,
      cr.id AS pending_request_id,
      cr.proposed_status AS pending_proposed_status
    FROM attendance a
    JOIN classes c ON c.id = a.class_id
    LEFT JOIN correction_requests cr
      ON cr.attendance_id = a.id AND cr.status = 'pending'
    WHERE a.school_id = ?
      AND c.school_id = ?
      AND c.teacher_id = ?
      AND a.submitted = 1
  `;
  const params = [schoolId, schoolId, teacherId];

  if (classId) {
    sql += ' AND a.class_id = ?';
    params.push(classId);
  }

  sql += ' ORDER BY a.attendance_date DESC, c.name ASC, a.roll_number ASC';

  return db.prepare(sql).all(...params);
}

function findAttendanceWithClass(db, attendanceId) {
  return db
    .prepare(
      `SELECT
         a.id,
         a.school_id,
         a.class_id,
         a.student_name,
         a.roll_number,
         a.attendance_date,
         a.status,
         a.submitted,
         c.teacher_id,
         c.name AS class_name
       FROM attendance a
       JOIN classes c ON c.id = a.class_id
       WHERE a.id = ?`
    )
    .get(attendanceId);
}

module.exports = {
  getTeacherClasses,
  findClassById,
  getTeacherAttendance,
  findAttendanceWithClass
};
