const { Router } = require('express');
const { rateLimit } = require('express-rate-limit');
const validate = require('../../middleware/validate');
const { loginSchema } = require('./auth.schemas');
const controller = require('./auth.controller');

const router = Router();
const limitLogin = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'LOGIN_LIMIT', message: 'Too many login attempts. Try again later.' } },
});
router.post('/login', limitLogin, validate({ body: loginSchema }), controller.login);
module.exports = router;
