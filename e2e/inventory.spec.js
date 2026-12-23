const { test, expect } = require('@playwright/test');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const bcrypt = require('bcryptjs');
require('../tests/database').configure();
const { app, prisma, resetDb } = require('../tests/helpers');

const password = randomUUID();
const button = (root, name) => root.getByRole('button', { name, exact: true });
const dialog = page => page.getByRole('dialog');
const choose = (page, field, value) =>
  dialog(page).getByRole('combobox', { name: field, exact: true }).selectOption({ label: value });
let server, base;

test.beforeAll(async () => {
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});

test.afterAll(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await prisma.$disconnect();
});

test.beforeEach(async ({ page }) => {
  await resetDb();
  const hash = await bcrypt.hash(password, 4);
  await prisma.user.createMany({
    data: ['ADMIN','STAFF','VIEWER'].map(role => ({
      role, name: role + ' example', email: role.toLowerCase() + '@example.org', passwordHash: hash,
    })),
  });
  await prisma.category.create({ data: { name: 'Peripherals' } });
  await prisma.product.create({ data: { sku: 'M01', name: 'Mouse', price: 799, categoryId: 1 } });
  await prisma.warehouse.createMany({ data: [{ name: 'East', location: 'Delhi' }, { name: 'West', location: 'Pune' }] });
  await prisma.inventory.create({ data: { productId: 1, warehouseId: 1, quantity: 8 } });
  await page.goto(base);
});

async function login(page, role = 'staff', pass = password) {
  await page.getByLabel('Email').fill(role + '@example.org');
  await page.getByLabel('Password').fill(pass);
  await button(page, 'Sign in').click();
  if (pass === password) await expect(page.locator('tbody')).toContainText('Mouse');
}

async function submit(page, name) {
  await button(dialog(page), name).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('table')).toBeVisible();
}

async function changeStock(page, action, quantity) {
  await button(page, action).click();
  await choose(page, 'Product', 'M01 · Mouse');
  if (action === 'Transfer') {
    await choose(page, 'Source', 'East');
    await choose(page, 'Destination', 'West');
  } else await choose(page, 'Warehouse', 'East');
  await dialog(page).getByLabel('Quantity').fill(String(quantity));
  await submit(page, action);
}

async function order(page) {
  await button(page, 'Orders').click();
  await button(page, 'New order').click();
  await choose(page, 'Warehouse', 'East');
  await choose(page, 'Product', 'M01 · Mouse');
  await dialog(page).getByLabel('Quantity').fill('2');
  await submit(page, 'New order');
  await expect(page.locator('tbody')).toContainText('1598.00');
}

async function transition(page, action) {
  await button(page, action).click();
  await submit(page, action);
}

const quantity = (page, warehouse) => page.getByRole('row').filter({ hasText: warehouse }).locator('td').last();

test('sign in, dashboard totals and sign out', async ({ page }) => {
  await login(page);
  await expect(page.locator('.stats strong').first()).toHaveText('8');
  await button(page, 'Sign out').click();
  await expect(button(page, 'Sign in')).toBeVisible();
});

test('bad credentials return a visible error', async ({ page }) => {
  await login(page, 'staff', 'wrong');
  await expect(page.getByRole('alert')).toContainText('Invalid email or password');
});

test('viewer has read-only catalog and inventory controls at mobile width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'viewer');
  for (const name of ['Stock in','Transfer','Orders','Movements']) await expect(button(page, name)).toHaveCount(0);
  await button(page, 'Products').click();
  await expect(page.locator('tbody')).toContainText('Mouse');
  await expect(button(page, 'New product')).toHaveCount(0);
  expect(await page.locator('html').evaluate(root => root.scrollWidth)).toBeLessThanOrEqual(390);
});

test('admin creates a product through the catalog', async ({ page }) => {
  await login(page, 'admin');
  await button(page, 'Products').click();
  await button(page, 'New product').click();
  for (const [field, value] of Object.entries({ Name: 'Keyboard', SKU: 'K01', Price: '30.95' })) {
    await dialog(page).getByLabel(field).fill(value);
  }
  await choose(page, 'Category', 'Peripherals');
  await submit(page, 'New product');
  await expect(page.locator('tbody')).toContainText('Keyboard');
});

for (const [section, model, name] of [['Products', 'product', 'Mouse'], ['Warehouses', 'warehouse', 'East']]) {
  test(`${section} reject a stale edit and allow a refreshed form to save`, async ({ page }) => {
    await login(page, 'admin');
    await button(page, section).click();
    const row = page.getByRole('row').filter({ hasText: name });
    await button(row, 'Edit').click();
    await dialog(page).getByLabel('Name').fill('Obsolete');
    await prisma[model].update({ where: { id: 1 }, data: { active: false } });
    await button(dialog(page), 'Save changes').click();
    await expect(dialog(page).getByRole('alert')).toContainText('refresh the list and retry');
    expect(await prisma[model].findUnique({ where: { id: 1 } })).toMatchObject({ name, active: false });
    await button(dialog(page), 'Close').click();
    await button(page, 'Refresh').click();
    await expect(row.locator('.status.inactive')).toBeVisible();
    await button(row, 'Edit').click();
    await expect(dialog(page).getByLabel('Active')).not.toBeChecked();
    await dialog(page).getByLabel('Name').fill(name + ' revised');
    await submit(page, 'Save changes');
    await expect(row).toContainText(name + ' revised');
    await expect(row.locator('.status.inactive')).toBeVisible();
  });
}

test('staff can receive and issue stock but cannot edit the catalog', async ({ page }) => {
  await login(page);
  await changeStock(page, 'Stock in', 3);
  await expect(quantity(page, 'East')).toHaveText('11');
  await changeStock(page, 'Stock out', 1);
  await expect(quantity(page, 'East')).toHaveText('10');
  await button(page, 'Products').click();
  await expect(page.locator('tbody')).toContainText('Mouse');
  await expect(button(page, 'Edit')).toHaveCount(0);
});

test('transfer changes both balances and shows both sides in movement history', async ({ page }) => {
  await login(page);
  await changeStock(page, 'Transfer', 3);
  await expect(quantity(page,'East')).toHaveText('5');
  await expect(quantity(page,'West')).toHaveText('3');
  await button(page, 'Movements').click();
  await expect(page.locator('tbody tr')).toHaveCount(2);
  const references = await page.locator('tbody code').allTextContents();
  expect(references).toHaveLength(2);
  expect(references[0]).toBe(references[1]);
});

test('confirmed cancellation restores the original quantity', async ({ page }) => {
  await login(page);
  await order(page);
  await transition(page, 'Confirm');
  await button(page, 'Inventory').click();
  await expect(quantity(page, 'East')).toHaveText('6');
  await button(page, 'Orders').click();
  await transition(page, 'Cancel');
  await expect(page.locator('.status.cancelled')).toBeVisible();
  await button(page, 'Inventory').click();
  await expect(quantity(page, 'East')).toHaveText('8');
});

test('dispatch is final and leaves the saved line price intact', async ({ page }) => {
  await login(page);
  await order(page);
  await prisma.product.update({ where: { id: 1 }, data: { price: 999 } });
  await transition(page, 'Confirm');
  await transition(page, 'Dispatch');
  await expect(page.locator('.status.dispatched')).toBeVisible();
  await expect(page.locator('tbody')).toContainText('1598.00');
  await expect(button(page, 'Cancel')).toHaveCount(0);
  await orderAtNewPrice(page);
});

async function orderAtNewPrice(page) {
  await button(page, 'New order').click();
  await choose(page, 'Warehouse', 'East');
  await choose(page, 'Product', 'M01 · Mouse');
  await dialog(page).getByLabel('Quantity').fill('2');
  await submit(page, 'New order');
  await expect(page.locator('tbody')).toContainText('1998.00');
  await expect(page.locator('tbody')).toContainText('1598.00');
}

test('server pagination, search, empty state and totals cover data beyond page one', async ({ page }) => {
  await prisma.product.createMany({ data: Array.from({ length: 31 }, (_, i) => ({
    sku: 'S' + i, name: 'Spare ' + i, price: 1, categoryId: 1,
  })) });
  await prisma.inventory.createMany({ data: Array.from({ length: 31 }, (_, i) => ({
    productId: i + 2, warehouseId: 1, quantity: 1,
  })) });
  await login(page);
  await expect(page.locator('tbody tr')).toHaveCount(10);
  const next = page.waitForResponse(r => r.url().includes('/inventory?page=2&limit=10'));
  await button(page, 'Next page').click();
  expect((await next).ok()).toBeTruthy();
  await expect(page.locator('tbody')).toContainText('Spare 9');
  await page.getByLabel('Search').fill('Spare 30');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('Spare 30');
  await expect(page.locator('.stats strong').first()).toHaveText('39');
  await page.getByLabel('Search').fill('No such item');
  await expect(page.getByText('No matching records.')).toBeVisible();
  await button(page, 'Stock in').click();
  await dialog(page).getByLabel('Find product').fill('Spare 30');
  await choose(page, 'Product', 'S30 · Spare 30');
});

test('retrying a lost receipt response preserves the key and never doubles the balance', async ({ page }) => {
  await login(page);
  const keys = [];
  await page.route('**/stock/in', async route => {
    keys.push(route.request().headers()['idempotency-key']);
    const response = await route.fetch();
    if (keys.length === 1) await route.abort();
    else await route.fulfill({ response });
  });
  await button(page, 'Stock in').click();
  await choose(page, 'Product', 'M01 · Mouse');
  await choose(page, 'Warehouse', 'East');
  await button(dialog(page), 'Stock in').click();
  await expect(dialog(page).getByRole('alert')).toContainText('may already have been saved. Check movement history');
  await submit(page, 'Stock in');
  expect(keys[0]).toBeTruthy();
  expect(keys).toEqual([keys[0],keys[0]]);
  await expect(quantity(page,'East')).toHaveText('9');
  expect(await prisma.stockMovement.count()).toBe(1);
});

test('a lost order response warns about an existing order and replays the same request', async ({ page }) => {
  await login(page);
  await button(page, 'Orders').click();
  await button(page, 'New order').click();
  await choose(page, 'Warehouse', 'East');
  await choose(page, 'Product', 'M01 · Mouse');
  const keys = [];
  await page.route('**/orders', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    keys.push(route.request().headers()['idempotency-key']);
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    if (keys.length === 1) await route.abort();
    else await route.fulfill({ response });
  });
  await button(dialog(page), 'New order').click();
  await expect(dialog(page).getByRole('alert')).toContainText('may already have been saved. Check Orders');
  expect(await prisma.order.count()).toBe(1);
  await submit(page, 'New order');
  expect(keys[0]).toBeTruthy();
  expect(keys).toEqual([keys[0], keys[0]]);
  expect(await prisma.order.count()).toBe(1);
});
