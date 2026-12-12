const crypto = require('crypto');

const TOKEN_SECRET = process.env.AUTH_SECRET || 'school-erp-local-secret-key';

function createToken(user) {
  const payload = Buffer.from(
    JSON.stringify({
      userId: user.id,
      role: user.role,
      schoolId: user.school_id,
      iat: Date.now()
    })
  ).toString('base64url');

  const signature = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(payload)
    .digest('base64url');

  return `${payload}.${signature}`;
}

function readToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;

  const [payload, signature] = parts;
  const expected = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

function requireAuth(db) {
  return (req, res, next) => {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }

    const token = header.slice(7).trim();
    const decoded = readToken(token);
    if (!decoded || !decoded.userId) {
      return res.status(401).json({ error: 'Invalid or expired session token.' });
    }

    const user = db
      .prepare(
        `SELECT u.id, u.school_id, u.name, u.email, u.role, u.class_id, u.roll_number,
                s.name AS school_name, s.code AS school_code, c.name AS class_name
         FROM users u
         JOIN schools s ON s.id = u.school_id
         LEFT JOIN classes c ON c.id = u.class_id
         WHERE u.id = ?`
      )
      .get(decoded.userId);

    if (!user) {
      return res.status(401).json({ error: 'User account not found.' });
    }

    req.user = user;
    next();
  };
}

module.exports = {
  createToken,
  readToken,
  requireAuth
};
