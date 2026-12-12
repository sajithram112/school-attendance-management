const express = require('express');
const { requireAuth } = require('../middleware/auth');
const {
  getTeachers,
  addTeacher,
  deleteTeacher,
  getStudents,
  addStudent,
  deleteStudent,
  getActivityLogs
} = require('../controllers/manageController');

function createManageRoutes(db) {
  const router = express.Router();

  router.use(requireAuth(db));

  router.get('/teachers', getTeachers(db));
  router.post('/teachers', addTeacher(db));
  router.delete('/teachers/:id', deleteTeacher(db));

  router.get('/students', getStudents(db));
  router.post('/students', addStudent(db));
  router.delete('/students/:id', deleteStudent(db));

  router.get('/logs', getActivityLogs(db));

  return router;
}

module.exports = createManageRoutes;
