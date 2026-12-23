const { z } = require('zod');
const { paginationSchema } = require('./utils/commonSchemas');
const { loginSchema } = require('./modules/auth/auth.schemas');
const users = require('./modules/users/users.schemas');
const categories = require('./modules/categories/categories.schemas');
const products = require('./modules/products/products.schemas');
const warehouses = require('./modules/warehouses/warehouses.schemas');
const inventory = require('./modules/inventory/inventory.schemas');
const orders = require('./modules/orders/orders.schemas');

const object = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required });
const array = items => ({ type: 'array', items });
const ref = name => ({ $ref: '#/components/schemas/' + name });
const integer = { type: 'integer' };
const string = { type: 'string' };
const active = { type: 'boolean' };
const money = { type: 'string', pattern: '^[0-9]+[.][0-9]{2}$', example: '29.50' };
const timestamp = { type: 'string', format: 'date-time' };
const dates = { createdAt: timestamp, updatedAt: timestamp };
const named = { id: integer, name: string };
const actor = object({ ...named, email: string });
const item = { ...named, sku: string };
const pair = { productId: integer, warehouseId: integer, quantity: integer };
const movement = {
  id: integer, productId: integer, quantity: integer, type: { enum: ['STOCK_IN','STOCK_OUT'] }, createdAt: timestamp,
};
const category = { ...named, description: { type: ['string','null'] }, ...dates };
const order = {
  id: integer,
  orderNumber: { type: 'string', example: 'ORD-20260927-43AEC60D4B7EEC28',
    description: 'New orders use ORD-YYYYMMDD followed by a hyphen and 16 uppercase hex digits. Older numbers remain valid.' },
  status: { enum: ['PENDING','CONFIRMED','CANCELLED','DISPATCHED'] },
  total: money, warehouseId: integer, createdById: integer, warehouse: object(named), createdBy: actor, ...dates,
  items: array(object({ id: integer, orderId: integer, productId: integer, unitPrice: money, quantity: integer, product: object(item) })),
};
const schemas = {
  Error: object({ error: object({ code: string, message: string, details: {} }, ['code','message']) }),
  User: object({ ...named, email: string, role: { enum: ['ADMIN','STAFF','VIEWER'] }, ...dates }),
  Category: object(category),
  CategoryDetail: object({ ...category, _count: object({ products: integer }) }),
  Warehouse: object({ ...named, location: string, active, ...dates }),
  Product: object({ ...item, ...dates, description: category.description, price: money, active, categoryId: integer, category: object(named) }),
  Inventory: object({ id: integer, ...pair, updatedAt: timestamp,
    product: object({ ...item, active }), warehouse: object({ ...named, active }),
  }, [...Object.keys(pair), 'product', 'warehouse']),
  Movement: object({ ...movement, warehouseId: integer, performedById: integer,
    orderId: { type: ['integer','null'] }, transferId: { type: ['string','null'], format: 'uuid' },
    product: object(item), warehouse: object(named), performedBy: actor,
  }),
  StockChange: object({ inventory: ref('Inventory'), movement: ref('Movement') }),
  Transfer: object({ transferId: { type: 'string', format: 'uuid' },
    source: ref('Inventory'), destination: ref('Inventory'), movements: array(ref('Movement')) }),
  Order: object(order),
  OrderDetail: object({ ...order, stockMovements: array(object(movement)) }),
  Pagination: object({ page: integer, limit: integer, total: integer, totalPages: integer }),
};

const paths = {};
const json = schema => ({ 'application/json': { schema } });
const admin = 'ADMIN';
const operators = 'ADMIN or STAFF';
const all = 'Any authenticated role';
const inputSchema = schema => {
  const result = z.toJSONSchema(schema, { io: 'input' });
  delete result.$schema;
  if (result.properties.email) result.properties.email.format = 'email';
  if (result.properties.password) {
    Object.assign(result.properties.password, { format: 'password', writeOnly: true, description: 'Maximum 72 UTF-8 bytes.' });
  }
  return result;
};

function endpoint(method, path, summary, roles, result, options = {}) {
  const { query, body, page, key, status = 200, raw, errors = [] } = options;
  const parameters = [...path.matchAll(/\{(\w+)\}/g)].map(([,name]) => ({
    name, in: 'path', required: true, schema: { type: 'integer', minimum: 1, maximum: 2147483647 },
  }));
  if (query) {
    for (const [name, schema] of Object.entries(inputSchema(query).properties)) {
      parameters.push({ name, in: 'query', schema });
    }
  }
  if (key) parameters.push({
    name: 'Idempotency-Key', in: 'header', schema: { type: 'string', pattern: '^[A-Za-z0-9._:-]{1,128}$' },
    description: 'Optional. Retry with the same user, operation, key and payload to replay the original 201. Changed payload returns 409.',
  });
  const response = raw ? result : page ? object({ data: array(result), meta: ref('Pagination') }) : object({ data: result });
  if (path === '/warehouses' && method === 'get') {
    response.properties.meta = { ...ref('Pagination'), description: 'Returned if page or limit is provided.' };
  }
  const responses = { [status]: { description: 'Success', content: json(response),
    headers: { 'X-Request-Id': { schema: string } } } };
  const codes = new Set([...errors, 500]);
  if (body || parameters.length) codes.add(400);
  if (body) codes.add(413);
  if (roles) codes.add(401);
  if (roles && roles !== all) codes.add(403);
  if (path.includes('{')) codes.add(404);
  for (const code of codes) {
    const error = code === 503 ? object({ status: { const: 'unavailable' } }) : ref('Error');
    responses[code] = { description: require('node:http').STATUS_CODES[code], content: json(error) };
  }
  const op = { tags: [path.split('/')[1]], summary, description: roles || 'Public', parameters, responses };
  if (!roles) op.security = [];
  if (body) {
    const schema = inputSchema(body);
    if (method === 'patch') {
      schema.minProperties = 1;
      if (schema.properties.updatedAt) {
        schema.minProperties = 2;
        schema.properties.updatedAt.description = 'Copy updatedAt from the version you edited, including UTC milliseconds.';
        responses[409].description = 'STALE_EDIT if the record changed. Refresh and retry with the latest values. Unique fields can also conflict.';
      }
    }
    op.requestBody = { required: true, content: json(schema) };
  }
  paths[path] ??= {};
  paths[path][method] = op;
}
endpoint('get','/health','Process liveness',null,object({ status: { const: 'ok' } }),{ raw: true });
endpoint('get','/health/ready','Database readiness',null,object({ status: { const: 'ready' } }),{ raw: true, errors: [503] });
endpoint('post','/auth/login','Sign in · 10 failed attempts per IP per 15 minutes',null,
  object({ token: string, user: ref('User') }), { body: loginSchema, errors: [401,429] });
endpoint('get','/users','List users',admin,ref('User'),{ query: paginationSchema, page: true });
endpoint('get','/users/{id}','Get user',admin,ref('User'));
endpoint('post','/users','Create account',admin,ref('User'),{ body: users.createUserSchema, status: 201, errors: [409] });
endpoint('patch','/users/{id}/role','Change another user’s role',admin,ref('User'),{ body: users.changeRoleSchema, errors: [409] });
paths['/users/{id}/role'].patch.description =
  'ADMIN. Role changes are serialized. The server rechecks the acting administrator inside the transaction (403 if demoted). Changing your own role returns 409.';

for (const [base, name, mod, query, page] of [
  ['/categories','Category',categories],
  ['/warehouses','Warehouse',warehouses,warehouses.listWarehousesQuery],
  ['/products','Product',products,products.listProductsQuery,true],
]) {
  endpoint('get',base,'List ' + base.slice(1),all,page ? ref(name) : array(ref(name)),{ query, page });
  endpoint('get',base + '/{id}','Get ' + name.toLowerCase(),all,ref(name === 'Category' ? 'CategoryDetail' : name));
  endpoint('post',base,'Create ' + name.toLowerCase(),admin,ref(name),{
    body: mod['create' + name + 'Schema'], status: 201, errors: page ? [404,409] : [409],
  });
  endpoint('patch',base + '/{id}','Update ' + name.toLowerCase(),admin,ref(name),{
    body: mod['update' + name + 'Schema'], errors: [409],
  });
}
endpoint('delete','/products/{id}','Deactivate product',admin,ref('Product'),{ errors: [409] });
endpoint('get','/inventory/summary','Global dashboard totals',all,
  object({ units: { type: 'string', pattern: '^[0-9]+$' }, products: integer, warehouses: integer }));
endpoint('get','/inventory','List stock balances',all,ref('Inventory'),{ page: true, query: inventory.inventoryListQuery });
endpoint('get','/inventory/{productId}/{warehouseId}','Get balance, including unstocked pairs',all,ref('Inventory'));
const write = { key: true, status: 201, errors: [404,409] };
for (const direction of ['in','out']) {
  endpoint('post','/stock/' + direction,'Stock ' + direction,operators,ref('StockChange'),{ ...write, body: inventory.stockChangeSchema });
}
endpoint('post','/stock/transfer','Transfer between distinct warehouses to an active destination',operators,
  ref('Transfer'),{ ...write, body: inventory.transferSchema });
endpoint('get','/stock/movements','Movement history',operators,ref('Movement'),{ page: true, query: inventory.movementsQuery });
endpoint('post','/orders','Create pending order with distinct products and server prices',operators,
  ref('Order'),{ ...write, body: orders.createOrderSchema });
endpoint('get','/orders','List orders',operators,ref('Order'),{ query: orders.listOrdersQuery, page: true });
endpoint('get','/orders/{id}','Get order with stock history',operators,ref('OrderDetail'));
for (const [action, summary] of [
  ['confirm','Confirm pending order and deduct stock'], ['dispatch','Dispatch confirmed order'],
  ['cancel','Cancel pending or confirmed order, restoring confirmed stock'],
]) endpoint('post','/orders/{id}/' + action,summary,operators,ref('OrderDetail'),{ errors: [409] });

module.exports = {
  openapi: '3.1.0',
  info: { title: 'Inventory Management API', version: '1.0.0',
    description: 'Use POST /auth/login and paste the returned token in Authorize. Money is returned as decimal strings.' },
  security: [{ bearerAuth: [] }],
  components: { schemas, securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
  paths,
};
