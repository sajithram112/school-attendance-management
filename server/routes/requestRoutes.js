const express = require('express');
const { requireAuth } = require('../middleware/auth');
const {
  submitRequest,
  listMyRequests,
  listSchoolQueue,
  getRequestDetail,
  decideRequest
} = require('../controllers/requestController');

function createRequestRoutes(db) {
  const router = express.Router();

  router.use(requireAuth(db));

  router.post('/', submitRequest(db));
  router.get('/my', listMyRequests(db));
  router.get('/', listSchoolQueue(db));
  router.get('/:id', getRequestDetail(db));
  router.post('/:id/decide', decideRequest(db));

  return router;
}

module.exports = createRequestRoutes;
