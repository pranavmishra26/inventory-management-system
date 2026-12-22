// Inventory business rules.
//
// Rules enforced here:
//   - product and warehouse must exist                     -> 404
//   - inactive products / warehouses cannot RECEIVE stock  -> 409
//   - stock can never go negative                          -> 409 INSUFFICIENT_STOCK
//   - every change writes a StockMovement in the SAME transaction as the quantity change
// (Quantity > 0 is checked by Zod before we get here, and again by DB CHECK constraints.)

const { lockCatalog } = require('./catalogLocks');
const { randomUUID } = require('node:crypto');
const { created } = require('../../utils/idempotency');
const AppError = require('../../utils/AppError');
const { toSkipTake, buildMeta } = require('../../utils/pagination');
const productsService = require('../products/products.service');
const warehousesService = require('../warehouses/warehouses.service');
const inventoryRepository = require('./inventory.repository');

async function loadProductAndWarehouse(productId, warehouseId) {
  const [product, warehouse] = await Promise.all([
    productsService.findProductOrThrow(productId), // 404 PRODUCT_NOT_FOUND
    warehousesService.getWarehouse(warehouseId), // 404 WAREHOUSE_NOT_FOUND
  ]);
  return { product, warehouse };
}

async function listInventory({ page, limit, ...filters }) {
  const [rows, total] = await Promise.all([
    inventoryRepository.findInventory(filters, toSkipTake({ page, limit })),
    inventoryRepository.countInventory(filters),
  ]);
  return { data: rows, meta: buildMeta({ page, limit }, total) };
}

async function getInventoryItem(productId, warehouseId) {
  const { product, warehouse } = await loadProductAndWarehouse(productId, warehouseId);
  const row = await inventoryRepository.findOne(productId, warehouseId);
  // Both exist but stock was never received here: that is simply 0 units, not an error.
  return (
    row ?? {
      productId,
      warehouseId,
      quantity: 0,
      product: { id: product.id, sku: product.sku, name: product.name, active: product.active },
      warehouse: { id: warehouse.id, name: warehouse.name, active: warehouse.active },
    }
  );
}

function stockIn(input, user, key) {
  const { productId, warehouseId, quantity } = input;
  return created('stock.in', input, user, key, async tx => {
    await lockCatalog(tx, [productId], warehouseId);
    const inventory = await inventoryRepository.incrementStock(productId, warehouseId, quantity, tx);
    const movement = await inventoryRepository.createMovement(
      { type: 'STOCK_IN', quantity, productId, warehouseId, performedById: user.id }, tx);
    return { inventory, movement };
  });
}

async function deduct(tx, productId, warehouseId, quantity) {
  const ok = await inventoryRepository.decrementStockIfAvailable(productId, warehouseId, quantity, tx);
  const row = await inventoryRepository.findOne(productId, warehouseId, tx);
  if (!ok) {
    throw new AppError(409, 'INSUFFICIENT_STOCK', 'Not enough stock to remove', {
      productId, warehouseId, requested: quantity, available: row?.quantity ?? 0,
    });
  }
  return row;
}

function stockOut(input, user, key) {
  const { productId, warehouseId, quantity } = input;
  return created('stock.out', input, user, key, async tx => {
    await lockCatalog(tx, [productId], warehouseId, { outbound: true });
    const inventory = await deduct(tx, productId, warehouseId, quantity);
    const movement = await inventoryRepository.createMovement(
      { type: 'STOCK_OUT', quantity, productId, warehouseId, performedById: user.id }, tx);
    return { inventory, movement };
  });
}

function transfer(input, user, key) {
  const { productId, sourceWarehouseId, destinationWarehouseId, quantity } = input;
  return created('stock.transfer', input, user, key, async tx => {
    await lockCatalog(tx, [productId], destinationWarehouseId, { sourceId: sourceWarehouseId });
    // Acquire inventory locks in ascending warehouse order in both directions,
    // including when the destination doesn't exist yet. Either write can roll back.
    let source, destination;
    for (const id of [sourceWarehouseId, destinationWarehouseId].sort((a, b) => a - b)) {
      if (id === sourceWarehouseId) source = await deduct(tx, productId, id, quantity);
      else destination = await inventoryRepository.incrementStock(productId, id, quantity, tx);
    }
    const transferId = randomUUID();
    const common = { productId, quantity, transferId, performedById: user.id };
    const outgoing = await inventoryRepository.createMovement(
      { ...common, type: 'STOCK_OUT', warehouseId: sourceWarehouseId }, tx);
    const incoming = await inventoryRepository.createMovement(
      { ...common, type: 'STOCK_IN', warehouseId: destinationWarehouseId }, tx);
    return { transferId, source, destination, movements: [outgoing, incoming] };
  });
}

async function listMovements({ page, limit, ...filters }) {
  const [rows, total] = await Promise.all([
    inventoryRepository.findMovements(filters, toSkipTake({ page, limit })),
    inventoryRepository.countMovements(filters),
  ]);
  return { data: rows, meta: buildMeta({ page, limit }, total) };
}

module.exports = { listInventory, getInventoryItem, stockIn, stockOut, transfer, listMovements };
