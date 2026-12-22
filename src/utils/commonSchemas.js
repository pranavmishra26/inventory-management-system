const { z } = require('zod');

// Route params arrive as strings ("42"); coerce turns them into numbers.
const idParamSchema = z.object({
  id: z.coerce.number().int().positive().max(2147483647),
});

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// Query strings are always text. z.coerce.boolean() would turn "false" into true
// (any non-empty string is truthy), so we accept exactly "true" / "false".
const booleanQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

const searchQuery = z.string().trim().min(1).max(100).optional();

module.exports = { searchQuery, idParamSchema, paginationSchema, booleanQuery };
