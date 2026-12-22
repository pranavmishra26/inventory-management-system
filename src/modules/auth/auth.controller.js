const authService = require('./auth.service');


async function login(req, res) {
  const result = await authService.login(req.body);
  res.json({ data: result });
}

module.exports = { login };
