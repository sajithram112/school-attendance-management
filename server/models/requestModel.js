function findRequestById(db, requestId) {
  return db
    .prepare(
      `SELECT
         r.id,
         r.school_id,
         r.class_id,
         r.attendance_id,
         r.requested_by,
         r.original_status,
         r.proposed_status,
         r.reason,
         r.status,
         r.requested_at,
         r.decided_by,
         r.decided_at,
         c.name AS class_name,
         a.student_name,
         a.roll_number,
         a.attendance_date,
         a.status AS current_attendance_status,
         req_user.name AS requested_by_name,
         dec_user.name AS decided_by_name,
         dr.id AS decision_record_id,
         dr.final_attendance_status
       FROM correction_requests r
       JOIN classes c ON c.id = r.class_id
       JOIN attendance a ON a.id = r.attendance_id
       JOIN users req_user ON req_user.id = r.requested_by
       LEFT JOIN users dec_user ON dec_user.id = r.decided_by
       LEFT JOIN decision_records dr ON dr.request_id = r.id
       WHERE r.id = ?`
    )
    .get(requestId);
}

function findPendingRequestForAttendance(db, attendanceId) {
  return db
    .prepare(
      `SELECT id
       FROM correction_requests
       WHERE attendance_id = ? AND status = 'pending'`
    )
    .get(attendanceId);
}

function createCorrectionRequest(db, data) {
  const requestedAt = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO correction_requests
       (school_id, class_id, attendance_id, requested_by, original_status, proposed_status, reason, status, requested_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
    )
    .run(
      data.schoolId,
      data.classId,
      data.attendanceId,
      data.requestedBy,
      data.originalStatus,
      data.proposedStatus,
      data.reason,
      requestedAt
    );

  return findRequestById(db, result.lastInsertRowid);
}

function getRequestsByTeacher(db, teacherId, schoolId) {
  return db
    .prepare(
      `SELECT
         r.id,
         r.school_id,
         r.class_id,
         r.attendance_id,
         r.requested_by,
         r.original_status,
         r.proposed_status,
         r.reason,
         r.status,
         r.requested_at,
         r.decided_by,
         r.decided_at,
         c.name AS class_name,
         a.student_name,
         a.roll_number,
         a.attendance_date,
         a.status AS current_attendance_status,
         dec_user.name AS decided_by_name,
         dr.id AS decision_record_id,
         dr.final_attendance_status
       FROM correction_requests r
       JOIN classes c ON c.id = r.class_id
       JOIN attendance a ON a.id = r.attendance_id
       LEFT JOIN users dec_user ON dec_user.id = r.decided_by
       LEFT JOIN decision_records dr ON dr.request_id = r.id
       WHERE r.requested_by = ? AND r.school_id = ?
       ORDER BY
         CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END,
         r.requested_at DESC,
         r.id DESC`
    )
    .all(teacherId, schoolId);
}

function getSchoolQueue(db, schoolId, statusFilter = 'all') {
  let sql = `
    SELECT
      r.id,
      r.school_id,
      r.class_id,
      r.attendance_id,
      r.requested_by,
      r.original_status,
      r.proposed_status,
      r.reason,
      r.status,
      r.requested_at,
      r.decided_by,
      r.decided_at,
      c.name AS class_name,
      a.student_name,
      a.roll_number,
      a.attendance_date,
      a.status AS current_attendance_status,
      req_user.name AS requested_by_name,
      dec_user.name AS decided_by_name,
      dr.id AS decision_record_id,
      dr.final_attendance_status
    FROM correction_requests r
    JOIN classes c ON c.id = r.class_id
    JOIN attendance a ON a.id = r.attendance_id
    JOIN users req_user ON req_user.id = r.requested_by
    LEFT JOIN users dec_user ON dec_user.id = r.decided_by
    LEFT JOIN decision_records dr ON dr.request_id = r.id
    WHERE r.school_id = ?
  `;
  const params = [schoolId];

  if (statusFilter && statusFilter !== 'all') {
    sql += ' AND r.status = ?';
    params.push(statusFilter);
  }

  sql += `
    ORDER BY
      CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END,
      r.requested_at DESC,
      r.id DESC
  `;

  return db.prepare(sql).all(...params);
}

function decideCorrectionRequest(db, { requestId, schoolId, principalId, decision }) {
  const runDecision = db.transaction(() => {
    const existing = db
      .prepare(
        `SELECT id, school_id, attendance_id, original_status, proposed_status, status
         FROM correction_requests
         WHERE id = ?`
      )
      .get(requestId);

    if (!existing) {
      return { outcome: 'not_found' };
    }

    if (existing.school_id !== schoolId) {
      return { outcome: 'forbidden_school' };
    }

    const now = new Date().toISOString();

    const updateReq = db
      .prepare(
        `UPDATE correction_requests
         SET status = ?, decided_by = ?, decided_at = ?
         WHERE id = ? AND school_id = ? AND status = 'pending'`
      )
      .run(decision, principalId, now, requestId, schoolId);

    if (updateReq.changes === 0) {
      return {
        outcome: 'already_decided',
        request: findRequestById(db, requestId)
      };
    }

    const attendanceRow = db
      .prepare('SELECT status FROM attendance WHERE id = ? AND school_id = ?')
      .get(existing.attendance_id, schoolId);

    let finalAttendanceStatus = attendanceRow ? attendanceRow.status : existing.original_status;

    if (decision === 'approved') {
      finalAttendanceStatus = existing.proposed_status;
      db.prepare(
        `UPDATE attendance
         SET status = ?, updated_at = ?
         WHERE id = ? AND school_id = ?`
      ).run(finalAttendanceStatus, now, existing.attendance_id, schoolId);
    }

    db.prepare(
      `INSERT INTO decision_records
       (request_id, school_id, attendance_id, decided_by, decision, original_status, proposed_status, final_attendance_status, decided_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      requestId,
      schoolId,
      existing.attendance_id,
      principalId,
      decision,
      existing.original_status,
      existing.proposed_status,
      finalAttendanceStatus,
      now
    );

    return {
      outcome: 'decided',
      request: findRequestById(db, requestId)
    };
  });

  return runDecision.immediate();
}

module.exports = {
  findRequestById,
  findPendingRequestForAttendance,
  createCorrectionRequest,
  getRequestsByTeacher,
  getSchoolQueue,
  decideCorrectionRequest
};
