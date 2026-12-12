const { findClassById } = require('../models/attendanceModel');
const {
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
  findPendingStudentRequest,
  createStudentRequest,
  getStudentRequestsForTeacher,
  decideStudentRequest
} = require('../models/sessionModel');

const ALLOWED_MARKS = ['present', 'absent', 'late', 'excused'];

function postClassSession(db) {
  return (req, res) => {
    if (req.user.role !== 'teacher') {
      return res.status(403).json({
        error: 'Permission denied: only teachers can post class sessions.'
      });
    }

    const classId = Number(req.body?.classId);
    const title = String(req.body?.title || '').trim();
    const startTime = String(req.body?.startTime || '').trim();
    const endTime = String(req.body?.endTime || '').trim();

    if (!Number.isInteger(classId) || classId <= 0) {
      return res.status(400).json({ error: 'Please select a valid standard/class.' });
    }
    if (title.length < 2) {
      return res.status(400).json({ error: 'Please enter a class subject or title.' });
    }

    const startMs = Date.parse(startTime);
    const endMs = Date.parse(endTime);
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
      return res.status(400).json({ error: 'Valid start time and end time are required.' });
    }
    if (endMs <= startMs) {
      return res.status(400).json({ error: 'End time must be after start time.' });
    }

    const classRow = findClassById(db, classId);
    if (!classRow) {
      return res.status(404).json({ error: 'Class not found.' });
    }
    if (classRow.school_id !== req.user.school_id) {
      return res.status(403).json({
        error: 'Permission denied: class belongs to another school.'
      });
    }
    if (classRow.teacher_id !== req.user.id) {
      return res.status(403).json({
        error: 'Permission denied: you can only post sessions for your assigned classes.'
      });
    }

    const session = createSession(db, {
      schoolId: req.user.school_id,
      classId,
      teacherId: req.user.id,
      title,
      startTime: new Date(startMs).toISOString(),
      endTime: new Date(endMs).toISOString()
    });

    return res.status(201).json({
      message: `Posted ${session.title} for ${session.class_name}.`,
      session
    });
  };
}

function listSessions(db) {
  return (req, res) => {
    if (req.user.role === 'teacher') {
      const sessions = getTeacherSessions(db, req.user.id, req.user.school_id);
      return res.json({ sessions });
    }

    if (req.user.role === 'student') {
      if (!req.user.class_id) {
        return res.json({ sessions: [] });
      }
      const sessions = getStudentSessions(
        db,
        req.user.id,
        req.user.school_id,
        req.user.class_id
      );
      return res.json({ sessions });
    }

    return res.status(403).json({
      error: 'Permission denied: principals do not join or post class sessions.'
    });
  };
}

function listSessionStudents(db) {
  return (req, res) => {
    if (req.user.role !== 'teacher') {
      return res.status(403).json({
        error: 'Permission denied: only teachers can view class session attendance.'
      });
    }

    const sessionId = Number(req.params.id);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      return res.status(400).json({ error: 'Invalid session ID.' });
    }

    const session = findSessionById(db, sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Class session not found.' });
    }
    if (session.school_id !== req.user.school_id) {
      return res.status(403).json({
        error: 'Permission denied: session belongs to another school.'
      });
    }
    if (session.teacher_id !== req.user.id) {
      return res.status(403).json({
        error: 'Permission denied: you are not the teacher for this session.'
      });
    }

    const students = getSessionStudents(db, session.id, session.school_id, session.class_id);
    return res.json({ session, students });
  };
}

function attendSession(db) {
  return (req, res) => {
    if (req.user.role !== 'student') {
      return res.status(403).json({
        error: 'Permission denied: only students can attend a class.'
      });
    }

    const sessionId = Number(req.params.id);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      return res.status(400).json({ error: 'Invalid session ID.' });
    }

    const session = findSessionById(db, sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Class session not found.' });
    }
    if (session.school_id !== req.user.school_id) {
      return res.status(403).json({
        error: 'Permission denied: class belongs to another school.'
      });
    }
    if (session.class_id !== req.user.class_id) {
      return res.status(403).json({
        error: 'Permission denied: this class is for a different standard.'
      });
    }

    const existing = findStudentAttendance(db, session.id, req.user.id);
    if (existing && existing.status === 'attended') {
      return res.status(409).json({
        error: 'You have already joined this class session.',
        attendance: existing
      });
    }

    const nowMs = Date.now();
    const startMs = Date.parse(session.start_time);
    const graceMs = 5 * 60 * 1000;

    let arrivalStatus = 'late';
    if (nowMs < startMs) {
      arrivalStatus = 'early';
    } else if (nowMs <= startMs + graceMs) {
      arrivalStatus = 'on_time';
    }

    const attendance = recordStudentAttend(db, {
      sessionId: session.id,
      schoolId: req.user.school_id,
      classId: req.user.class_id,
      studentId: req.user.id,
      joinedAt: new Date(nowMs).toISOString(),
      arrivalStatus
    });

    return res.status(201).json({
      message: `Joined class (${arrivalStatus.replace('_', ' ')}).`,
      attendance
    });
  };
}

function leaveSession(db) {
  return (req, res) => {
    if (req.user.role !== 'student') {
      return res.status(403).json({
        error: 'Permission denied: only students can leave a class session.'
      });
    }

    const sessionId = Number(req.params.id);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      return res.status(400).json({ error: 'Invalid session ID.' });
    }

    const session = findSessionById(db, sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Class session not found.' });
    }
    if (session.school_id !== req.user.school_id || session.class_id !== req.user.class_id) {
      return res.status(403).json({ error: 'Permission denied.' });
    }

    const existing = findStudentAttendance(db, session.id, req.user.id);
    if (!existing || existing.status !== 'attended') {
      return res.status(400).json({ error: 'You have not attended this class yet.' });
    }
    if (existing.left_at) {
      return res.status(409).json({ error: 'You already left this class session.' });
    }

    const nowMs = Date.now();
    const endMs = Date.parse(session.end_time);
    const leftEarlyMinutes = nowMs < endMs ? Math.max(1, Math.ceil((endMs - nowMs) / 60000)) : 0;

    const attendance = recordStudentLeave(db, {
      sessionId: session.id,
      studentId: req.user.id,
      leftAt: new Date(nowMs).toISOString(),
      leftEarlyMinutes
    });

    const msg =
      leftEarlyMinutes > 0
        ? `Left class ${leftEarlyMinutes} min before end time.`
        : 'Left class after session end time.';

    return res.json({
      message: msg,
      attendance
    });
  };
}

function markStudentAttendance(db) {
  return (req, res) => {
    if (req.user.role !== 'teacher') {
      return res.status(403).json({
        error: 'Permission denied: only teachers can mark attendance.'
      });
    }

    const sessionId = Number(req.params.id);
    const studentId = Number(req.body?.studentId);
    const status = String(req.body?.status || '').trim().toLowerCase();

    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      return res.status(400).json({ error: 'Invalid session ID.' });
    }
    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({ error: 'Valid studentId is required.' });
    }
    if (!ALLOWED_MARKS.includes(status)) {
      return res.status(400).json({
        error: 'Status must be one of: present, absent, late, excused.'
      });
    }

    const session = findSessionById(db, sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Class session not found.' });
    }
    if (session.school_id !== req.user.school_id || session.teacher_id !== req.user.id) {
      return res.status(403).json({ error: 'Permission denied.' });
    }

    const student = findStudentById(db, studentId);
    if (!student) {
      return res.status(404).json({ error: 'Student not found.' });
    }
    if (student.school_id !== req.user.school_id || student.class_id !== session.class_id) {
      return res.status(403).json({
        error: 'Permission denied: student does not belong to this class.'
      });
    }

    const record = markStudentSessionAttendance(db, { session, student, status });

    return res.json({
      message: `Marked ${student.name} as ${status}.`,
      attendance: record
    });
  };
}

function submitStudentRequest(db) {
  return (req, res) => {
    if (req.user.role !== 'student') {
      return res.status(403).json({
        error: 'Permission denied: only students can submit attendance requests here.'
      });
    }

    const sessionId = Number(req.params.id);
    const proposedStatus = String(req.body?.proposedStatus || '').trim().toLowerCase();
    const reason = String(req.body?.reason || '').trim();

    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      return res.status(400).json({ error: 'Invalid session ID.' });
    }
    if (!ALLOWED_MARKS.includes(proposedStatus)) {
      return res.status(400).json({
        error: 'Proposed status must be one of: present, absent, late, excused.'
      });
    }
    if (reason.length < 3) {
      return res.status(400).json({
        error: 'Please enter a clear reason (at least 3 characters).'
      });
    }

    const session = findSessionById(db, sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Class session not found.' });
    }
    if (session.school_id !== req.user.school_id || session.class_id !== req.user.class_id) {
      return res.status(403).json({
        error: 'Permission denied: you can only request corrections for your own class.'
      });
    }

    const attendanceRow = findStudentAttendance(db, session.id, req.user.id);
    if (!attendanceRow || !attendanceRow.marked_status) {
      return res.status(400).json({
        error: 'Corrections can only be requested after the teacher marks attendance.'
      });
    }
    if (attendanceRow.marked_status === proposedStatus) {
      return res.status(400).json({
        error: 'Proposed status must be different from your current marked status.'
      });
    }

    const pending = findPendingStudentRequest(db, session.id, req.user.id);
    if (pending) {
      return res.status(409).json({
        error: 'You already have a pending correction request for this class.'
      });
    }

    const created = createStudentRequest(db, {
      schoolId: req.user.school_id,
      classId: req.user.class_id,
      sessionId: session.id,
      studentId: req.user.id,
      originalStatus: attendanceRow.marked_status,
      proposedStatus,
      reason
    });

    return res.status(201).json({
      message: `Correction request sent to ${session.teacher_name}.`,
      request: created
    });
  };
}

function listTeacherStudentRequests(db) {
  return (req, res) => {
    if (req.user.role !== 'teacher') {
      return res.status(403).json({
        error: 'Permission denied: only teachers can view student correction requests.'
      });
    }

    const requests = getStudentRequestsForTeacher(db, req.user.id, req.user.school_id);
    return res.json({ requests });
  };
}

function decideTeacherStudentRequest(db) {
  return (req, res) => {
    if (req.user.role !== 'teacher') {
      return res.status(403).json({
        error: 'Permission denied: only teachers can decide student correction requests.'
      });
    }

    const requestId = Number(req.params.requestId);
    const decision = String(req.body?.decision || '').trim().toLowerCase();

    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({ error: 'Invalid request ID.' });
    }
    if (decision !== 'approved' && decision !== 'rejected') {
      return res.status(400).json({ error: 'Decision must be "approved" or "rejected".' });
    }

    const result = decideStudentRequest(db, {
      requestId,
      schoolId: req.user.school_id,
      teacherId: req.user.id,
      decision
    });

    if (result.outcome === 'not_found') {
      return res.status(404).json({ error: 'Student correction request not found.' });
    }
    if (result.outcome === 'forbidden') {
      return res.status(403).json({
        error: 'Permission denied: you can only decide requests for your own classes.'
      });
    }
    if (result.outcome === 'already_decided') {
      return res.status(409).json({
        error: `This request has already been ${result.request.status}.`,
        request: result.request
      });
    }

    const msg =
      decision === 'approved'
        ? `Approved ${result.request.student_name}: status updated from ${result.request.original_status} to ${result.request.proposed_status}.`
        : `Rejected ${result.request.student_name}: status remains ${result.request.original_status}.`;

    return res.json({
      message: msg,
      request: result.request
    });
  };
}

module.exports = {
  postClassSession,
  listSessions,
  listSessionStudents,
  attendSession,
  leaveSession,
  markStudentAttendance,
  submitStudentRequest,
  listTeacherStudentRequests,
  decideTeacherStudentRequest
};
