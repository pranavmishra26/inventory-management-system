const AppError = require('../../utils/AppError');
const warehousesRepository = require('./warehouses.repository');

const { toSkipTake, buildMeta } = require('../../utils/pagination');

async function listWarehouses({ page, limit, ...filters }) {
  // Preserve the original unpaged response for selectors and existing clients.
  if (page === undefined && limit === undefined) return { data: await warehousesRepository.findAll(filters) };
  const paging = { page: page ?? 1, limit: limit ?? 20 };
  const [data, total] = await Promise.all([
    warehousesRepository.findAll(filters, toSkipTake(paging)), warehousesRepository.count(filters),
  ]);
  return { data, meta: buildMeta(paging, total) };
}

async function getWarehouse(id) {
  const warehouse = await warehousesRepository.findById(id);
  if (!warehouse) throw new AppError(404, 'WAREHOUSE_NOT_FOUND', `Warehouse ${id} not found`);
  return warehouse;
}

function createWarehouse(data) {
  return warehousesRepository.create(data);
}

// Deactivation is a versioned PATCH setting active to false. Rows are never deleted, so
// stock movement and order history that reference this warehouse stay valid.
async function updateWarehouse(id, data) {
  await getWarehouse(id);
  return warehousesRepository.update(id, data);
}

module.exports = { listWarehouses, getWarehouse, createWarehouse, updateWarehouse };
