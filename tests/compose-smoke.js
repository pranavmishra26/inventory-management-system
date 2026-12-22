const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');

async function smoke() {
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password, PORT, COMPOSE_PROJECT_NAME } = process.env;
  assert.match(COMPOSE_PROJECT_NAME || '', /^imsci-[0-9-]+$/);
  assert.ok(email && password && /^\d+$/.test(PORT));
  const url = 'http://127.0.0.1:' + PORT;
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      if ((await fetch(url + '/health/ready', { signal: AbortSignal.timeout(2000) })).ok) break;
    } catch { /* Wait for the new app container. */ }
    await delay(1000);
  }
  for (const path of ['/', '/docs/', '/openapi.json', '/health', '/health/ready']) {
    assert.equal((await fetch(url + path)).status, 200, path);
  }

  let token;
  async function request(path, data, status = 201) {
    const response = await fetch(url + path, {
      method: data ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: data ? JSON.stringify(data) : undefined,
    });
    assert.equal(response.status, status, path + ' returned ' + response.status);
    return (await response.json()).data;
  }
  token = (await request('/auth/login', { email, password }, 200)).token;
  if (process.argv[2] === 'create') {
    const category = await request('/categories', { name: 'Demo' });
    const product = await request('/products', { name: 'Mouse', sku: 'M1', price: 799, categoryId: category.id });
    const source = await request('/warehouses', { name: 'East', location: 'Delhi' });
    const destination = await request('/warehouses', { name: 'West', location: 'Pune' });
    const pair = { productId: product.id, warehouseId: source.id };
    await request('/stock/in', { ...pair, quantity: 12 });
    await request('/stock/out', { ...pair, quantity: 2 });
    await request('/stock/transfer', {
      productId: product.id, sourceWarehouseId: source.id, destinationWarehouseId: destination.id, quantity: 4,
    });
    const order = await request('/orders', {
      warehouseId: source.id, items: [{ productId: product.id, quantity: 2 }],
    });
    await request('/orders/' + order.id + '/confirm', {}, 200);
    await request('/orders/' + order.id + '/cancel', {}, 200);
  }
  assert.deepEqual((await request('/inventory', null, 200)).map(r => r.quantity), [6,4]);
  assert.equal((await request('/stock/movements', null, 200)).length, 6);
  const [order] = await request('/orders', null, 200);
  assert.equal(order.status, 'CANCELLED');
  assert.equal(order.total, '1598.00');
  console.log('Verified application, balances, movements and cancellation', process.argv[2]);
}
smoke().catch(error => { console.error(error.message); process.exitCode = 1; });
