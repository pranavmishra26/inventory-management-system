const { z } = require('zod');
const { booleanQuery, searchQuery, paginationSchema } = require('../../utils/commonSchemas');

const createWarehouseSchema = z.strictObject({
  name: z.string().trim().min(1, 'Name is required').max(100),
  location: z.string().trim().min(1, 'Location is required').max(200),
});

const updateWarehouseSchema = createWarehouseSchema
  .extend({ active: z.boolean() })
  .partial()
  .extend({ updatedAt: z.iso.datetime({ precision: 3 }) })
  .refine((body) => Object.keys(body).length > 1, 'Provide at least one field to update');

const listWarehousesQuery = z.strictObject({
  page: paginationSchema.shape.page.removeDefault().optional(),
  limit: paginationSchema.shape.limit.removeDefault().optional(),
  search: searchQuery,
  active: booleanQuery.optional(),
});

module.exports = { createWarehouseSchema, updateWarehouseSchema, listWarehousesQuery };
