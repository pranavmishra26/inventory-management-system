const { z } = require('zod');
const { paginationSchema, searchQuery } = require('../../utils/commonSchemas');

const positiveId = z.coerce.number().int().positive().max(2147483647);

const inventoryListQuery = paginationSchema.extend({
  search: searchQuery,
  productId: positiveId.optional(), // ?productId=1 -> that product across all warehouses
  warehouseId: positiveId.optional(), // ?warehouseId=1 -> everything in that warehouse
});

const inventoryItemParams = z.object({
  productId: positiveId,
  warehouseId: positiveId,
});

const stockChangeSchema = z.strictObject({
  productId: z.number().int().positive().max(2147483647),
  warehouseId: z.number().int().positive().max(2147483647),
  quantity: z
    .number({ error: 'Quantity must be a number' })
    .int('Quantity must be a whole number')
    .positive('Quantity must be greater than 0')
    .max(1_000_000, 'Quantity is too large for a single movement'),
});

const transferSchema = z.strictObject({
  productId: stockChangeSchema.shape.productId,
  sourceWarehouseId: stockChangeSchema.shape.warehouseId,
  destinationWarehouseId: stockChangeSchema.shape.warehouseId,
  quantity: stockChangeSchema.shape.quantity,
}).refine(x => x.sourceWarehouseId !== x.destinationWarehouseId, 'Warehouses must differ');

const movementsQuery = paginationSchema.extend({
  search: searchQuery,
  productId: positiveId.optional(),
  warehouseId: positiveId.optional(),
  type: z.enum(['STOCK_IN', 'STOCK_OUT']).optional(),
});

module.exports = { transferSchema, inventoryListQuery, inventoryItemParams, stockChangeSchema, movementsQuery };
