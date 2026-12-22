const { z } = require('zod');
const { loginSchema } = require('../auth/auth.schemas');

const role = z.enum(['ADMIN', 'STAFF', 'VIEWER']);
const changeRoleSchema = z.strictObject({ role });
const createUserSchema = loginSchema.extend({
  name: z.string().trim().min(1).max(100),
  password: loginSchema.shape.password.min(12),
  role: role.default('VIEWER'),
});
module.exports = { changeRoleSchema, createUserSchema };
