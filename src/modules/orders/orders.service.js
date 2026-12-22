const { Prisma } = require('@prisma/client');
const { lockCatalog } = require('../inventory/catalogLocks');
const { created } = require('../../utils/idempotency');
const crypto = require('node:crypto');
const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { toSkipTake, buildMeta } = require('../../utils/pagination');
const inventoryRepository = require('../inventory/inventory.repository');
const ordersRepository = require('./orders.repository');

// The state machine: which status an order must be in to move to the target status.
const REQUIRED_PREVIOUS_STATUS = {
  CONFIRMED: 'PENDING',
  DISPATCHED: 'CONFIRMED',
};

// e.g. ORD-20260927-4F7K2Q  (unique constraint in the DB guards against the tiny collision chance)
function generateOrderNumber() {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const random = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ORD-${date}-${random}`;
}

function formatOrder(order) {
  let total = new Prisma.Decimal(0);
  const items = order.items.map(item => {
    total = total.plus(item.unitPrice.times(item.quantity));
    return { ...item, unitPrice: item.unitPrice.toFixed(2) };
  });
  return { ...order, items, total: total.toFixed(2) };
}

async function getOrder(id, db) {
  const order = await ordersRepository.findById(id, db);
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', `Order ${id} not found`);
  return formatOrder(order);
}

async function listOrders({ page, limit, status }) {
  const [orders, total] = await Promise.all([
    ordersRepository.findMany({ status }, toSkipTake({ page, limit })),
    ordersRepository.count({ status }),
  ]);
  return { data: orders.map(formatOrder), meta: buildMeta({ page, limit }, total) };
}

function createOrder(input, user, key) {
  const { warehouseId, items } = input;
  return created('orders.create', input, user, key, async tx => {
    const products = await lockCatalog(tx, items.map(i => i.productId), warehouseId);
    const order = await ordersRepository.createWithItems({
      orderNumber: generateOrderNumber(),
      warehouseId,
      createdById: user.id,
      items: items.map(({ productId, quantity }) => ({
        productId, quantity, unitPrice: products.get(productId).price,
      })),
    }, tx);
    return formatOrder(order);
  });
}

// Moves an order to `to`, but only if it is currently in the required previous status.
async function transitionStatus(id, to, db) {
  const from = REQUIRED_PREVIOUS_STATUS[to];
  const moved = await ordersRepository.updateStatusIf(id, from, to, db);
  if (!moved) {
    const order = await getOrder(id, db); // 404 if it does not exist at all
    throw new AppError(
      409,
      'INVALID_STATUS_TRANSITION',
      `Cannot change order from ${order.status} to ${to} (must be ${from})`,
    );
  }
}

async function confirmOrder(id, user) {
  return prisma.$transaction(async (tx) => {
    await transitionStatus(id, 'CONFIRMED', tx);

    const order = await getOrder(id, tx);
    // Items come back sorted by productId (see orders.repository). Two orders that share
    // products therefore lock inventory rows in the same order, which avoids deadlocks.
    const { items } = order;
    await lockCatalog(tx, items.map(i => i.productId), order.warehouseId);

    // Step 2: check all items first so the error can list every shortage at once.
    const shortages = [];
    for (const item of items) {
      const stock = await inventoryRepository.findOne(item.productId, order.warehouseId, tx);
      const available = stock ? stock.quantity : 0;
      if (available < item.quantity) {
        shortages.push({ productId: item.productId, sku: item.product.sku, requested: item.quantity, available });
      }
    }
    if (shortages.length > 0) {
      throw new AppError(409, 'INSUFFICIENT_STOCK', 'Not enough stock to confirm this order', shortages);
    }

    // Step 3: deduct + record. The conditional decrement is the real guarantee: if another
    // request took the stock between step 2 and now, it returns false and we roll back.
    for (const item of items) {
      const ok = await inventoryRepository.decrementStockIfAvailable(
        item.productId,
        order.warehouseId,
        item.quantity,
        tx,
      );
      if (!ok) {
        throw new AppError(409, 'INSUFFICIENT_STOCK', 'Stock changed while confirming; please retry', [
          { productId: item.productId, sku: item.product.sku, requested: item.quantity },
        ]);
      }
      await inventoryRepository.createMovement(
        {
          type: 'STOCK_OUT',
          quantity: item.quantity,
          productId: item.productId,
          warehouseId: order.warehouseId,
          performedById: user.id,
          orderId: order.id,
        },
        tx,
      );
    }
    return getOrder(id, tx);
  });
}

async function dispatchOrder(id) {
  return prisma.$transaction(async tx => {
    await transitionStatus(id, 'DISPATCHED', tx);
    return getOrder(id, tx);
  });
}

async function cancelOrder(id, user) {
  return prisma.$transaction(async tx => {
    // Read the previous state under the same row lock used by confirm/dispatch.
    const from = await ordersRepository.lockStatus(id, tx);
    if (!from) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found');
    if (!['PENDING', 'CONFIRMED'].includes(from)) {
      throw new AppError(409, 'INVALID_STATUS_TRANSITION', 'Only pending or confirmed orders can be cancelled');
    }
    await ordersRepository.updateStatusIf(id, from, 'CANCELLED', tx);
    if (from === 'CONFIRMED') {
      const { warehouseId, items } = await getOrder(id, tx);
      for (const { productId, quantity } of items) {
        await inventoryRepository.incrementStock(productId, warehouseId, quantity, tx);
        await inventoryRepository.createMovement({
          type: 'STOCK_IN', orderId: id, performedById: user.id, warehouseId, productId, quantity,
        }, tx);
      }
    }
    return getOrder(id, tx);
  });
}

module.exports = { listOrders, getOrder, createOrder, confirmOrder, dispatchOrder, cancelOrder };
