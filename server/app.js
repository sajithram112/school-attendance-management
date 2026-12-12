const express = require('express');
const cors = require('cors');
const createAuthRoutes = require('./routes/authRoutes');
const createAttendanceRoutes = require('./routes/attendanceRoutes');
const createRequestRoutes = require('./routes/requestRoutes');
const createSessionRoutes = require('./routes/sessionRoutes');
const createManageRoutes = require('./routes/manageRoutes');
const createLeaveRoutes = require('./routes/leaveRoutes');

function createApp(db) {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.get('/api/health', (req, res) => {
    res.json({ ok: true });
  });

  app.use('/api/auth', createAuthRoutes(db));
  app.use('/api/attendance', createAttendanceRoutes(db));
  app.use('/api/requests', createRequestRoutes(db));
  app.use('/api/sessions', createSessionRoutes(db));
  app.use('/api/manage', createManageRoutes(db));
  app.use('/api/leaves', createLeaveRoutes(db));

  app.use((req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: 'Unexpected server error.' });
  });

  return app;
}

module.exports = createApp;
