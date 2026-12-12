function findLeaveById(db, leaveId) {
  return db
    .prepare(
      `SELECT
         lr.*,
         u.name AS user_name,
         u.email AS user_email,
         u.roll_number,
         c.name AS class_name,
         dec.name AS decided_by_name
       FROM leave_requests lr
       JOIN users u ON u.id = lr.user_id
       LEFT JOIN classes c ON c.id = u.class_id
       LEFT JOIN users dec ON dec.id = lr.decided_by
       WHERE lr.id = ?`
    )
    .get(leaveId);
}

function createLeaveRequest(db, { schoolId, userId, userRole, requestType, timing, leaveDate, reason }) {
  const now = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO leave_requests
       (school_id, user_id, user_role, request_type, timing, leave_date, reason, status, requested_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
    )
    .run(schoolId, userId, userRole, requestType, timing, leaveDate, reason, now);

  return findLeaveById(db, result.lastInsertRowid);
}

function getMyLeaveRequests(db, userId, schoolId) {
  return db
    .prepare(
      `SELECT
         lr.*,
         dec.name AS decided_by_name
       FROM leave_requests lr
       LEFT JOIN users dec ON dec.id = lr.decided_by
       WHERE lr.user_id = ? AND lr.school_id = ?
       ORDER BY
         CASE WHEN lr.status = 'pending' THEN 0 ELSE 1 END,
         lr.requested_at DESC,
         lr.id DESC`
    )
    .all(userId, schoolId);
}

function getSchoolLeaveRequests(db, schoolId, statusFilter = 'all') {
  let sql = `
    SELECT
      lr.*,
      u.name AS user_name,
      u.email AS user_email,
      u.roll_number,
      c.name AS class_name,
      dec.name AS decided_by_name
    FROM leave_requests lr
    JOIN users u ON u.id = lr.user_id
    LEFT JOIN classes c ON c.id = u.class_id
    LEFT JOIN users dec ON dec.id = lr.decided_by
    WHERE lr.school_id = ?
  `;
  const params = [schoolId];

  if (statusFilter && statusFilter !== 'all') {
    sql += ' AND lr.status = ?';
    params.push(statusFilter);
  }

  sql += `
    ORDER BY
      CASE WHEN lr.status = 'pending' THEN 0 ELSE 1 END,
      lr.requested_at DESC,
      lr.id DESC
  `;

  return db.prepare(sql).all(...params);
}

function decideLeaveRequest(db, { leaveId, schoolId, principalId, decision }) {
  const runDecision = db.transaction(() => {
    const existing = findLeaveById(db, leaveId);
    if (!existing) {
      return { outcome: 'not_found' };
    }
    if (existing.school_id !== schoolId) {
      return { outcome: 'forbidden_school' };
    }

    const now = new Date().toISOString();
    const updateRes = db
      .prepare(
        `UPDATE leave_requests
         SET status = ?, decided_by = ?, decided_at = ?
         WHERE id = ? AND school_id = ? AND status = 'pending'`
      )
      .run(decision, principalId, now, leaveId, schoolId);

    if (updateRes.changes === 0) {
      return {
        outcome: 'already_decided',
        leave: findLeaveById(db, leaveId)
      };
    }

    return {
      outcome: 'decided',
      leave: findLeaveById(db, leaveId)
    };
  });

  return runDecision.immediate();
}

module.exports = {
  findLeaveById,
  createLeaveRequest,
  getMyLeaveRequests,
  getSchoolLeaveRequests,
  decideLeaveRequest
};
