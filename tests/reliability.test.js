const { app, prisma, request, resetDb, createUserAndLogin, auth } = require('./helpers');
const repository = require('../src/modules/inventory/inventory.repository');

let token;
const stock = { productId: 1, warehouseId: 1, quantity: 2 };
const transfer = { productId: 1, sourceWarehouseId: 1, destinationWarehouseId: 2, quantity: 2 };
const order = { warehouseId: 1, items: [{ productId: 1, quantity: 2 }] };
const post = (path, body, key = 'intent', jwt = token) =>
  request(app).post(path).set(auth(jwt)).set('Idempotency-Key', key).send(body);
const balances = async () => (await prisma.inventory.findMany({ orderBy: { warehouseId: 'asc' } })).map(r => r.quantity);

beforeEach(async () => {
  await resetDb();
  token = (await createUserAndLogin('STAFF')).token;
  await prisma.category.create({ data: { name: 'Tools' } });
  await prisma.product.create({ data: { name: 'Saw', sku: 'SAW', price: 9.99, categoryId: 1 } });
  for (const name of ['East','West']) await prisma.warehouse.create({ data: { name, location: name } });
  await prisma.inventory.create({ data: { productId: 1, warehouseId: 1, quantity: 10 } });
});
afterEach(() => jest.restoreAllMocks());
afterAll(() => prisma.$disconnect());

test.each([
  ['/stock/in', stock, [12], 1],
  ['/stock/out', stock, [8], 1],
  ['/stock/transfer', transfer, [8,2], 2],
  ['/orders', order, [10], 0],
])('%s commits once and replays six concurrent requests', async (path, input, expected, count) => {
  const results = await Promise.all(Array.from({ length: 6 }, () => post(path, input)));
  expect(results.map(r => r.status)).toEqual(Array(6).fill(201));
  for (const r of results) expect(r.body).toEqual(results[0].body);
  const reordered = await post(path, Object.fromEntries(Object.entries(input).reverse()));
  expect(reordered.body).toEqual(results[0].body);
  const changed = input.items ? { ...order, items: [{ productId: 1, quantity: 1 }] } : { ...input, quantity: 1 };
  await post(path, changed).expect(409);
  expect(await balances()).toEqual(expected);
  expect(await prisma.stockMovement.count()).toBe(count);
  expect(await prisma.order.count()).toBe(path === '/orders' ? 1 : 0);
  const records = await prisma.idempotencyRecord.findMany();
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({ status: 201, body: results[0].body, userId: 1, key: 'intent' });
});

test('simultaneous conflicting requests have one winner, different users and operations are independent', async () => {
  const results = await Promise.all([post('/stock/in', stock), post('/stock/in', { ...stock, quantity: 5 })]);
  expect(results.map(r => r.status).sort()).toEqual([201,409]);
  const other = await createUserAndLogin('ADMIN');
  await post('/stock/in', stock, 'intent', other.token).expect(201);
  await post('/stock/out', stock).expect(201);
  expect(await prisma.idempotencyRecord.count()).toBe(3);
  await post('/stock/in', stock, 'invalid key').expect(400);
});

test('opposite transfers conserve stock and link exactly one movement of each type', async () => {
  await prisma.inventory.create({ data: { productId: 1, warehouseId: 2, quantity: 10 } });
  const reverse = { ...transfer, sourceWarehouseId: 2, destinationWarehouseId: 1 };
  const results = await Promise.all(Array.from({ length: 8 }, (_, i) =>
    post('/stock/transfer', i % 2 ? reverse : transfer, String(i))));
  for (const r of results) {
    expect(r.status).toBe(201);
    const { transferId, source, destination } = r.body.data;
    expect(transferId).toBeTruthy();
    const movements = await prisma.stockMovement.findMany({ where: { transferId }, orderBy: { id: 'asc' } });
    expect(movements).toMatchObject([
      { type: 'STOCK_OUT', quantity: 2, warehouseId: source.warehouseId, performedById: 1 },
      { type: 'STOCK_IN', quantity: 2, warehouseId: destination.warehouseId, performedById: 1 },
    ]);
  }
  expect(await balances()).toEqual([10,10]);
  expect(await prisma.stockMovement.count()).toBe(16);
});

test('second movement failure rolls back both quantities, history and replay, then permits retry', async () => {
  const real = repository.createMovement;
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(repository, 'createMovement').mockImplementationOnce(real).mockRejectedValueOnce(Error('failure'));
  await post('/stock/transfer', transfer).expect(500);
  expect(await balances()).toEqual([10]);
  expect(await prisma.stockMovement.count()).toBe(0);
  expect(await prisma.idempotencyRecord.count()).toBe(0);
  await post('/stock/transfer', transfer).expect(201);
  expect(await balances()).toEqual([8,2]);
});

test('invalid, unauthorized or underfunded transfers leave no side effects', async () => {
  const viewer = await createUserAndLogin('VIEWER');
  await post('/stock/transfer', transfer, 'intent', viewer.token).expect(403);
  await post('/stock/transfer', { ...transfer, destinationWarehouseId: 1 }).expect(400);
  await post('/stock/transfer', { ...transfer, destinationWarehouseId: 3 }).expect(404);
  await post('/stock/transfer', { ...transfer, quantity: 11 }).expect(409);
  await post('/stock/transfer', { ...transfer, sourceWarehouseId: 2, destinationWarehouseId: 1 }).expect(409);
  expect(await balances()).toEqual([10]);
  expect(await prisma.stockMovement.count()).toBe(0);
  expect(await prisma.idempotencyRecord.count()).toBe(0);
});

test('inactive source can drain, inactive product or destination cannot receive', async () => {
  await prisma.warehouse.update({ where: { id: 1 }, data: { active: false } });
  await post('/stock/transfer', transfer).expect(201);
  await post('/stock/transfer', { ...transfer, sourceWarehouseId: 2, destinationWarehouseId: 1 }, 'back').expect(409);
  await prisma.product.updateMany({ data: { active: false } });
  await post('/stock/transfer', transfer, 'again').expect(409);
  await post('/stock/transfer', transfer).expect(201);
  expect(await balances()).toEqual([8,2]);
});

test('if the replay insert fails, its business write is rolled back too', async () => {
  const { created } = require('../src/utils/idempotency');
  let wrote = false;
  // The operation column is VARCHAR(40). A too-long internal name fails only at INSERT.
  await expect(created('x'.repeat(41), stock, { id: 1 }, 'rollback', async tx => {
    await tx.inventory.updateMany({ data: { quantity: 100 } });
    wrote = true;
    return { quantity: 100 };
  })).rejects.toThrow();
  expect(wrote).toBe(true);
  expect(await balances()).toEqual([10]);
  expect(await prisma.idempotencyRecord.count()).toBe(0);
});

test('a full destination rolls back the source debit and does not consume a key', async () => {
  await prisma.inventory.create({ data: { productId: 1, warehouseId: 2, quantity: 2147483647 } });
  const r = await post('/stock/transfer', transfer).expect(409);
  expect(r.body.error.code).toBe('STOCK_LIMIT');
  expect(await balances()).toEqual([10,2147483647]);
  expect(await prisma.idempotencyRecord.count()).toBe(0);
  expect(await prisma.stockMovement.count()).toBe(0);
});
