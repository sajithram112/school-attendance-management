const { verifyPassword } = require('../db');
const { createToken } = require('../middleware/auth');
const { findUserByEmail } = require('../models/userModel');

function login(db) {
  return (req, res) => {
    const email = String(req.body?.email || '').trim();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = findUserByEmail(db, email);
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = createToken(user);
    return res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        schoolId: user.school_id,
        schoolName: user.school_name,
        schoolCode: user.school_code,
        classId: user.class_id,
        className: user.class_name,
        rollNumber: user.roll_number
      }
    });
  };
}

function getCurrentUser(req, res) {
  return res.json({
    user: {
      id: req.user.id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
      schoolId: req.user.school_id,
      schoolName: req.user.school_name,
      schoolCode: req.user.school_code,
      classId: req.user.class_id,
      className: req.user.class_name,
      rollNumber: req.user.roll_number
    }
  });
}

module.exports = {
  login,
  getCurrentUser
};
