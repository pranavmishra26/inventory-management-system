const assert = require('node:assert/strict');
require('./database').configure();
const { app, prisma, request, resetDb, createUserAndLogin, auth } = require('./helpers');

async function run() {
  await resetDb();
  const { token } = await createUserAndLogin('STAFF');
  const category = await prisma.category.create({ data: { name: 'Load test' } });
  const product = await prisma.product.create({
    data: { categoryId: category.id, name: 'Widget', sku: 'WIDGET', price: 1 },
  });
  const statuses = {};
  for (let round = 0; round < 20; round++) {
    const warehouse = await prisma.warehouse.create({ data: { name: 'Round ' + round, location: 'Local' } });
    const input = { productId: product.id, warehouseId: warehouse.id, quantity: 1 };
    const responses = await Promise.all(Array.from({ length: 8 }, () =>
      request(app).post('/stock/in').set(auth(token)).send(input)));
    for (const { status } of responses) statuses[status] = (statuses[status] || 0) + 1;
  }
  const rows = await prisma.inventory.findMany();
  const movements = await prisma.stockMovement.count({ where: { type: 'STOCK_IN' } });
  console.log({ statuses, units: rows.reduce((n, row) => n + row.quantity, 0), movements });
  assert.deepEqual(statuses, { 201: 160 });
  assert.equal(rows.length, 20);
  assert.ok(rows.every(row => row.quantity === 8));
  assert.equal(movements, 160);
}

run().catch(err => {
  console.error(err);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
