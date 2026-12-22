const { z } = require('zod');
const { paginationSchema, searchQuery } = require('../../utils/commonSchemas');

const orderItemSchema = z.strictObject({
  productId: z.number().int().positive().max(2147483647),
  quantity: z
    .number({ error: 'Quantity must be a number' })
    .int('Quantity must be a whole number')
    .positive('Quantity must be greater than 0')
    .max(1_000_000),
});

const createOrderSchema = z.strictObject({
  warehouseId: z.number().int().positive().max(2147483647),
  items: z
    .array(orderItemSchema)
    .min(1, 'An order needs at least one item')
    .max(100)
    .refine(
      (items) => new Set(items.map((i) => i.productId)).size === items.length,
      'Each product can appear only once per order',
    ),
});

const listOrdersQuery = paginationSchema.extend({
  search: searchQuery,
  warehouseId: z.coerce.number().int().positive().max(2147483647).optional(),
  status: z.enum(['PENDING', 'CONFIRMED', 'DISPATCHED', 'CANCELLED']).optional(),
});

module.exports = { createOrderSchema, listOrdersQuery };
