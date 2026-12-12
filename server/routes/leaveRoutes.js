const express = require('express');
const { requireAuth } = require('../middleware/auth');
const {
  submitLeave,
  listMyLeaves,
  listSchoolLeaves,
  decideLeave
} = require('../controllers/leaveController');

function createLeaveRoutes(db) {
  const router = express.Router();

  router.use(requireAuth(db));

  router.post('/', submitLeave(db));
  router.get('/my', listMyLeaves(db));
  router.get('/', listSchoolLeaves(db));
  router.post('/:id/decide', decideLeave(db));

  return router;
}

module.exports = createLeaveRoutes;
