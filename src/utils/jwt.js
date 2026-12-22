const jwt = require('jsonwebtoken');
const env = require('../config/env');

function signToken(user) {
  // `sub` (subject) is the standard claim for "who this token is about".
  return jwt.sign({ sub: String(user.id), role: user.role }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN,
  });
}

// Throws TokenExpiredError / JsonWebTokenError if invalid (mapped to 401 in errorHandler).
function verifyToken(token) {
  return jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
}

module.exports = { signToken, verifyToken };
