const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { listAttendance } = require('../controllers/attendanceController');

function createAttendanceRoutes(db) {
  const router = express.Router();

  router.get('/', requireAuth(db), listAttendance(db));

  return router;
}

module.exports = createAttendanceRoutes;
