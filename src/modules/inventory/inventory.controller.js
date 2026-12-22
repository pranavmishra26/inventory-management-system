const inventoryService = require('./inventory.service');

async function list(req, res) {
  res.json(await inventoryService.listInventory(req.query));
}

async function getOne(req, res) {
  const { productId, warehouseId } = req.params;
  res.json({ data: await inventoryService.getInventoryItem(productId, warehouseId) });
}

function writeStock(action) {
  return async (req, res) => {
    const result = await action(req.body, req.user, req.get('Idempotency-Key'));
    res.status(result.status).json(result.body);
  };
}

async function movements(req, res) {
  res.json(await inventoryService.listMovements(req.query));
}

module.exports = {
  list, getOne, movements,
  stockIn: writeStock(inventoryService.stockIn),
  stockOut: writeStock(inventoryService.stockOut),
  transfer: writeStock(inventoryService.transfer),
};
