const {
  createLeaveRequest,
  getMyLeaveRequests,
  getSchoolLeaveRequests,
  decideLeaveRequest
} = require('../models/leaveModel');

function submitLeave(db) {
  return (req, res) => {
    if (req.user.role !== 'teacher' && req.user.role !== 'student') {
      return res.status(403).json({
        error: 'Permission denied: only teachers and students can submit leave or permission requests.'
      });
    }

    const requestType = String(req.body?.requestType || '').trim().toLowerCase();
    const timing = String(req.body?.timing || '').trim().toLowerCase();
    const leaveDate = String(req.body?.leaveDate || '').trim();
    const reason = String(req.body?.reason || '').trim();

    if (requestType !== 'leave' && requestType !== 'permission') {
      return res.status(400).json({ error: 'Request type must be "leave" or "permission".' });
    }
    if (timing !== 'pre' && timing !== 'post') {
      return res.status(400).json({ error: 'Timing must be "pre" or "post".' });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(leaveDate)) {
      return res.status(400).json({ error: 'Valid date (YYYY-MM-DD) is required.' });
    }
    if (reason.length < 3) {
      return res.status(400).json({ error: 'Please provide a clear reason (at least 3 characters).' });
    }

    const leave = createLeaveRequest(db, {
      schoolId: req.user.school_id,
      userId: req.user.id,
      userRole: req.user.role,
      requestType,
      timing,
      leaveDate,
      reason
    });

    return res.status(201).json({
      message: `Submitted ${timing} ${requestType} request for ${leaveDate}.`,
      leave
    });
  };
}

function listMyLeaves(db) {
  return (req, res) => {
    if (req.user.role !== 'teacher' && req.user.role !== 'student') {
      return res.status(403).json({
        error: 'Permission denied: only teachers and students can view their leave requests.'
      });
    }

    const leaves = getMyLeaveRequests(db, req.user.id, req.user.school_id);
    return res.json({ leaves });
  };
}

function listSchoolLeaves(db) {
  return (req, res) => {
    if (req.user.role !== 'principal') {
      return res.status(403).json({
        error: 'Permission denied: only principals can review school leave and permission requests.'
      });
    }

    const statusFilter = String(req.query.status || 'all').toLowerCase();
    if (!['all', 'pending', 'approved', 'rejected'].includes(statusFilter)) {
      return res.status(400).json({ error: 'Invalid status filter.' });
    }

    const leaves = getSchoolLeaveRequests(db, req.user.school_id, statusFilter);
    return res.json({ leaves });
  };
}

function decideLeave(db) {
  return (req, res) => {
    if (req.user.role !== 'principal') {
      return res.status(403).json({
        error: 'Permission denied: only principals can approve or reject leave requests.'
      });
    }

    const leaveId = Number(req.params.id);
    const decision = String(req.body?.decision || '').trim().toLowerCase();

    if (!Number.isInteger(leaveId) || leaveId <= 0) {
      return res.status(400).json({ error: 'Invalid request ID.' });
    }
    if (decision !== 'approved' && decision !== 'rejected') {
      return res.status(400).json({ error: 'Decision must be "approved" or "rejected".' });
    }

    const result = decideLeaveRequest(db, {
      leaveId,
      schoolId: req.user.school_id,
      principalId: req.user.id,
      decision
    });

    if (result.outcome === 'not_found') {
      return res.status(404).json({ error: 'Leave request not found.' });
    }
    if (result.outcome === 'forbidden_school') {
      return res.status(403).json({
        error: 'Permission denied: cannot decide requests from another school.'
      });
    }
    if (result.outcome === 'already_decided') {
      return res.status(409).json({
        error: `This request has already been ${result.leave.status}.`,
        leave: result.leave
      });
    }

    const msg =
      decision === 'approved'
        ? `Approved ${result.leave.timing} ${result.leave.request_type} for ${result.leave.user_name}.`
        : `Rejected ${result.leave.timing} ${result.leave.request_type} for ${result.leave.user_name}.`;

    return res.json({
      message: msg,
      leave: result.leave
    });
  };
}

module.exports = {
  submitLeave,
  listMyLeaves,
  listSchoolLeaves,
  decideLeave
};
