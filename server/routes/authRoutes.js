const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { login, getCurrentUser } = require('../controllers/authController');

function createAuthRoutes(db) {
  const router = express.Router();

  router.post('/login', login(db));
  router.get('/me', requireAuth(db), getCurrentUser);

  return router;
}

module.exports = createAuthRoutes;
