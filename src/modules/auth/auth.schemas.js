const { z } = require('zod');

const email = z.string().trim().max(254).toLowerCase().pipe(z.email());
const password = z.string().min(1).refine(p => Buffer.byteLength(p) <= 72, 'Maximum 72 UTF-8 bytes');
const loginSchema = z.strictObject({ email, password });

module.exports = { loginSchema };
