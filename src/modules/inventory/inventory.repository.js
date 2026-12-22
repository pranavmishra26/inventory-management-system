const AppError = require('../../utils/AppError');
const prisma = require('../../config/prisma');

const inventoryInclude = {
  product: { select: { id: true, sku: true, name: true, active: true } },
  warehouse: { select: { id: true, name: true, active: true } },
};

const movementInclude = {
  product: { select: { id: true, sku: true, name: true } },
  warehouse: { select: { id: true, name: true } },
  performedBy: { select: { id: true, name: true, email: true } },
};

function inventoryWhere({ productId, warehouseId, search }) {
  const where = {};
  if (productId !== undefined) where.productId = productId;
  if (warehouseId !== undefined) where.warehouseId = warehouseId;
  if (search) {
    const text = { contains: search, mode: 'insensitive' };
    where.OR = [{ product: { sku: text } }, { product: { name: text } }, { warehouse: { name: text } }];
  }
  return where;
}

function findInventory(filters, { skip, take }) {
  return prisma.inventory.findMany({
    where: inventoryWhere(filters),
    include: inventoryInclude,
    orderBy: [{ productId: 'asc' }, { warehouseId: 'asc' }],
    skip,
    take,
  });
}

function countInventory(filters) {
  return prisma.inventory.count({ where: inventoryWhere(filters) });
}

function findOne(productId, warehouseId, db = prisma) {
  return db.inventory.findUnique({
    where: { productId_warehouseId: { productId, warehouseId } },
    include: inventoryInclude,
  });
}

// Keep the write in one statement even when callers need the related records.
// The transaction holds the row lock through the follow-up read and movement insert.
async function incrementStock(productId, warehouseId, quantity, tx) {
  const written = await tx.$executeRaw`
    INSERT INTO inventory ("productId", "warehouseId", quantity, "updatedAt")
    VALUES (${productId}, ${warehouseId}, ${quantity}, CURRENT_TIMESTAMP)
    ON CONFLICT ("productId", "warehouseId") DO UPDATE
    SET quantity = inventory.quantity + EXCLUDED.quantity,
        "updatedAt" = CURRENT_TIMESTAMP
    WHERE inventory.quantity <= 2147483647 - EXCLUDED.quantity
  `;
  if (!written) throw new AppError(409, 'STOCK_LIMIT', 'Stock exceeds the inventory capacity');
  return findOne(productId, warehouseId, tx);
}

// The balance predicate and deduction must remain a single conditional UPDATE.
async function decrementStockIfAvailable(productId, warehouseId, quantity, db = prisma) {
  const result = await db.inventory.updateMany({
    where: { productId, warehouseId, quantity: { gte: quantity } },
    data: { quantity: { decrement: quantity } },
  });
  return result.count === 1;
}

function createMovement(data, db = prisma) {
  return db.stockMovement.create({ data, include: movementInclude });
}

function movementWhere({ productId, warehouseId, type, search }) {
  const where = inventoryWhere({ productId, warehouseId, search });
  if (search) {
    where.OR.push({ performedBy: { name: { contains: search, mode: 'insensitive' } } });
    // The table displays the first eight digits of each UUID.
    const uuid = search.match(/^(?:transfer )?([0-9a-f]{8})(?:-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?$/i);
    if (uuid) where.OR.push({ transferId: search.includes('-') ? search.slice(-36) : {
      gte: uuid[1] + '-0000-0000-0000-000000000000', lte: uuid[1] + '-ffff-ffff-ffff-ffffffffffff',
    } });
  }
  if (type !== undefined) where.type = type;
  return where;
}

function findMovements(filters, { skip, take }) {
  return prisma.stockMovement.findMany({
    where: movementWhere(filters),
    include: movementInclude,
    orderBy: { id: 'desc' }, // newest first
    skip,
    take,
  });
}

function countMovements(filters) {
  return prisma.stockMovement.count({ where: movementWhere(filters) });
}

// One statement gives all three cards the same database snapshot.
async function summary() {
  const [row] = await prisma.$queryRaw`
    SELECT (SELECT COALESCE(sum(quantity), 0)::text FROM inventory) AS units,
           (SELECT count(*)::int FROM products) AS products,
           (SELECT count(*)::int FROM warehouses) AS warehouses`;
  return row;
}

module.exports = {
  summary,
  findInventory,
  countInventory,
  findOne,
  incrementStock,
  decrementStockIfAvailable,
  createMovement,
  findMovements,
  countMovements,
};
