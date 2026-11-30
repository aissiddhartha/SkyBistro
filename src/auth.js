const jwt = require('jsonwebtoken');

let secret = process.env.JWT_SECRET;
if (!secret) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set when NODE_ENV=production');
  }
  secret = 'dev-only-secret-change-me';
  console.warn('WARNING: JWT_SECRET not set, using an insecure development secret.');
}

const sign = (user) =>
  jwt.sign({ sub: user.id, role: user.role, name: user.name }, secret, { expiresIn: '8h' });

function optionalAuth(req, res, next) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    try {
      req.user = jwt.verify(header.slice(7), secret);
    } catch {
      /* invalid or expired token: treat as a guest */
    }
  }
  next();
}

function requireAuth(req, res, next) {
  optionalAuth(req, res, () => {
    if (!req.user) return res.status(401).json({ error: 'Please log in to continue.' });
    next();
  });
}

function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Staff access only.' });
    next();
  });
}

module.exports = { sign, optionalAuth, requireAuth, requireAdmin };
