const { app, request, prisma, resetDb, auth, createUserAndLogin } = require('./helpers');
let token;
const get = url => request(app).get(url).set(auth(token)).expect(200);

beforeEach(async () => {
  await resetDb();
  token = (await createUserAndLogin('STAFF')).token;
  await prisma.category.create({ data: { name: 'Supplies' } });
  await prisma.product.create({ data: { name: 'Notebook', sku: 'BK', price: 2.5, categoryId: 1 } });
  await prisma.warehouse.createMany({ data: [
    { name: 'Central', location: 'Jaipur' }, { name: 'West', location: 'Mumbai' },
  ] });
  for (const id of [1,2]) {
    await request(app).post('/stock/in').set(auth(token)).send({ productId: 1, warehouseId: id, quantity: 8 }).expect(201);
    await request(app).post('/orders').set(auth(token)).send({ warehouseId: id, items: [{ productId: 1, quantity: 1 }] }).expect(201);
  }
});
afterAll(() => prisma.$disconnect());

test('dashboard totals cover every balance, including pages outside the current filter', async () => {
  await request(app).get('/inventory/summary').expect(401);
  const viewer = await createUserAndLogin('VIEWER');
  const summary = await request(app).get('/inventory/summary').set(auth(viewer.token)).expect(200);
  expect(summary.body.data).toEqual({ units: '16', products: 1, warehouses: 2 });
  const page = await get('/inventory?search=Note&page=2&limit=1');
  expect(page.body.meta).toEqual({ total: 2, limit: 1, page: 2, totalPages: 2 });
  expect(page.body.data[0].warehouseId).toBe(2);
  expect((await get('/inventory?search=central&warehouseId=2')).body.meta.total).toBe(0);
});

test('warehouse selectors stay unpaged while the table can page and filter', async () => {
  const all = await get('/warehouses');
  expect(all.body.data).toHaveLength(2);
  expect(all.body.meta).toBeUndefined();
  const filtered = await get('/warehouses?search=mum&limit=1');
  expect(filtered.body.data[0].name).toBe('West');
  expect(filtered.body.meta.total).toBe(1);
  expect((await get('/products?search=supplies')).body.meta.total).toBe(1);
});

test('orders and history apply warehouse and text filters to both count and page queries', async () => {
  for (const term of ['pending','notebook','BK','west']) {
    const { body } = await get('/orders?warehouseId=2&search=' + term);
    expect(body.meta.total).toBe(1);
    expect(body.data[0].warehouseId).toBe(2);
  }
  const t = await request(app).post('/stock/transfer').set(auth(token)).send({
    productId: 1, sourceWarehouseId: 1, destinationWarehouseId: 2, quantity: 1,
  }).expect(201);
  const id = t.body.data.transferId;
  for (const term of [id, id.slice(0,8)]) {
    expect((await get('/stock/movements?search=' + term)).body.meta.total).toBe(2);
  }
  expect((await get('/stock/movements?search=central&warehouseId=1&limit=1')).body.meta.total).toBe(2);
});
