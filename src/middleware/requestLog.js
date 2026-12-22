const { randomUUID } = require('node:crypto');
const log = require('../utils/log');

module.exports = function requestLog(req, res, next) {
  const start = performance.now();
  req.id = randomUUID();
  res.setHeader('X-Request-Id', req.id);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  res.on('finish', () => {
    if (process.env.NODE_ENV === 'test') return;
    log('http', {
      requestId: req.id, method: req.method, route: req.route?.path,
      module: req.baseUrl, userId: req.user?.id, status: res.statusCode,
      durationMs: Math.round(performance.now() - start),
    });
  });
  next();
};
