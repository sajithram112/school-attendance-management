const { findAttendanceWithClass } = require('../models/attendanceModel');
const {
  findRequestById,
  findPendingRequestForAttendance,
  createCorrectionRequest,
  getRequestsByTeacher,
  getSchoolQueue,
  decideCorrectionRequest
} = require('../models/requestModel');

const ALLOWED_STATUSES = ['present', 'absent', 'late', 'excused'];

function submitRequest(db) {
  return (req, res) => {
    if (req.user.role !== 'teacher') {
      return res.status(403).json({
        error: 'Permission denied: only teachers can submit correction requests.'
      });
    }

    const attendanceId = Number(req.body?.attendanceId);
    const proposedStatus = String(req.body?.proposedStatus || '').trim().toLowerCase();
    const reason = String(req.body?.reason || '').trim();

    if (!Number.isInteger(attendanceId) || attendanceId <= 0) {
      return res.status(400).json({ error: 'Valid attendanceId is required.' });
    }
    if (!ALLOWED_STATUSES.includes(proposedStatus)) {
      return res.status(400).json({
        error: 'Proposed status must be one of: present, absent, late, excused.'
      });
    }
    if (reason.length < 3) {
      return res.status(400).json({
        error: 'Please provide a clear reason (at least 3 characters).'
      });
    }

    const entry = findAttendanceWithClass(db, attendanceId);
    if (!entry) {
      return res.status(404).json({ error: 'Attendance record not found.' });
    }
    if (entry.school_id !== req.user.school_id) {
      return res.status(403).json({
        error: 'Permission denied: you cannot request corrections for another school.'
      });
    }
    if (entry.teacher_id !== req.user.id) {
      return res.status(403).json({
        error: 'Permission denied: you are not assigned to this class.'
      });
    }
    if (!entry.submitted) {
      return res.status(400).json({
        error: 'Corrections can only be requested for submitted attendance entries.'
      });
    }
    if (entry.status === proposedStatus) {
      return res.status(400).json({
        error: 'Proposed status must be different from the current status.'
      });
    }

    const existingPending = findPendingRequestForAttendance(db, attendanceId);
    if (existingPending) {
      return res.status(409).json({
        error: 'A pending correction request already exists for this attendance entry.'
      });
    }

    try {
      const created = createCorrectionRequest(db, {
        schoolId: req.user.school_id,
        classId: entry.class_id,
        attendanceId: entry.id,
        requestedBy: req.user.id,
        originalStatus: entry.status,
        proposedStatus,
        reason
      });

      return res.status(201).json({
        message: 'Correction request submitted to principal queue.',
        request: created
      });
    } catch (err) {
      if (String(err.message).includes('UNIQUE constraint failed')) {
        return res.status(409).json({
          error: 'A pending correction request already exists for this attendance entry.'
        });
      }
      throw err;
    }
  };
}

function listMyRequests(db) {
  return (req, res) => {
    if (req.user.role !== 'teacher') {
      return res.status(403).json({
        error: 'Permission denied: only teachers can view their submitted requests.'
      });
    }

    const requests = getRequestsByTeacher(db, req.user.id, req.user.school_id);
    return res.json({ requests });
  };
}

function listSchoolQueue(db) {
  return (req, res) => {
    if (req.user.role !== 'principal') {
      return res.status(403).json({
        error: 'Permission denied: only principals can access the school approval queue.'
      });
    }

    const statusFilter = String(req.query.status || 'all').toLowerCase();
    if (!['all', 'pending', 'approved', 'rejected'].includes(statusFilter)) {
      return res.status(400).json({ error: 'Invalid status filter.' });
    }

    const requests = getSchoolQueue(db, req.user.school_id, statusFilter);
    return res.json({ requests });
  };
}

function getRequestDetail(db) {
  return (req, res) => {
    const requestId = Number(req.params.id);
    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({ error: 'Invalid request ID.' });
    }

    const request = findRequestById(db, requestId);
    if (!request) {
      return res.status(404).json({ error: 'Correction request not found.' });
    }

    if (request.school_id !== req.user.school_id) {
      return res.status(403).json({
        error: 'Permission denied: this request belongs to another school.'
      });
    }

    if (req.user.role === 'teacher' && request.requested_by !== req.user.id) {
      return res.status(403).json({
        error: 'Permission denied: you can only view your own requests.'
      });
    }

    return res.json({ request });
  };
}

function decideRequest(db) {
  return (req, res) => {
    if (req.user.role !== 'principal') {
      return res.status(403).json({
        error: 'Permission denied: only principals can approve or reject requests.'
      });
    }

    const requestId = Number(req.params.id);
    const decision = String(req.body?.decision || '').trim().toLowerCase();

    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({ error: 'Invalid request ID.' });
    }
    if (decision !== 'approved' && decision !== 'rejected') {
      return res.status(400).json({ error: 'Decision must be either "approved" or "rejected".' });
    }

    const result = decideCorrectionRequest(db, {
      requestId,
      schoolId: req.user.school_id,
      principalId: req.user.id,
      decision
    });

    if (result.outcome === 'not_found') {
      return res.status(404).json({ error: 'Correction request not found.' });
    }
    if (result.outcome === 'forbidden_school') {
      return res.status(403).json({
        error: 'Permission denied: you cannot decide requests from another school.'
      });
    }
    if (result.outcome === 'already_decided') {
      return res.status(409).json({
        error: `This request has already been decided (${result.request.status}).`,
        request: result.request
      });
    }

    const actionText =
      decision === 'approved'
        ? `Approved correction for ${result.request.student_name}: attendance updated from ${result.request.original_status} to ${result.request.proposed_status}.`
        : `Rejected correction for ${result.request.student_name}: attendance remains ${result.request.original_status}.`;

    return res.json({
      message: actionText,
      request: result.request
    });
  };
}

module.exports = {
  submitRequest,
  listMyRequests,
  listSchoolQueue,
  getRequestDetail,
  decideRequest
};
