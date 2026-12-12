const express = require('express');
const { requireAuth } = require('../middleware/auth');
const {
  postClassSession,
  listSessions,
  listSessionStudents,
  attendSession,
  leaveSession,
  markStudentAttendance,
  submitStudentRequest,
  listTeacherStudentRequests,
  decideTeacherStudentRequest
} = require('../controllers/sessionController');

function createSessionRoutes(db) {
  const router = express.Router();

  router.use(requireAuth(db));

  router.get('/student-requests', listTeacherStudentRequests(db));
  router.post('/student-requests/:requestId/decide', decideTeacherStudentRequest(db));

  router.post('/', postClassSession(db));
  router.get('/', listSessions(db));
  router.get('/:id/students', listSessionStudents(db));
  router.post('/:id/attend', attendSession(db));
  router.post('/:id/leave', leaveSession(db));
  router.post('/:id/mark', markStudentAttendance(db));
  router.post('/:id/correction', submitStudentRequest(db));

  return router;
}

module.exports = createSessionRoutes;
