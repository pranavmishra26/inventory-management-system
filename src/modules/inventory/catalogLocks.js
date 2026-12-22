const { Prisma } = require('@prisma/client');
const AppError = require('../../utils/AppError');

// Hold shared locks until the stock/order transaction commits. Concurrent readers
// coexist, while an UPDATE of price or active must serialize with this decision.
async function lockCatalog(tx, productIds, warehouseId, { sourceId, outbound = false } = {}) {
  const products = await tx.$queryRaw`
    SELECT id, sku, price, active FROM products
    WHERE id IN (${Prisma.join(productIds)}) ORDER BY id FOR SHARE`;
  const byId = new Map(products.map(p => [p.id, p]));
  const missing = productIds.filter(id => !byId.has(id));
  if (missing.length) {
    throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Some products do not exist', { productIds: missing });
  }
  const warehouseIds = sourceId === undefined ? [warehouseId] : [sourceId, warehouseId];
  const warehouses = await tx.$queryRaw`
    SELECT id, active FROM warehouses
    WHERE id IN (${Prisma.join(warehouseIds)}) ORDER BY id FOR SHARE`;
  if (warehouses.length !== warehouseIds.length) {
    throw new AppError(404, 'WAREHOUSE_NOT_FOUND', 'Warehouse not found');
  }
  if (outbound) return byId;
  const inactive = products.filter(p => !p.active).map(p => p.sku);
  if (inactive.length) {
    throw new AppError(409, 'PRODUCT_INACTIVE', 'Product is inactive', { skus: inactive });
  }
  if (!warehouses.find(w => w.id === warehouseId).active) {
    throw new AppError(409, 'WAREHOUSE_INACTIVE', 'Warehouse is inactive');
  }
  return byId;
}

module.exports = { lockCatalog };
