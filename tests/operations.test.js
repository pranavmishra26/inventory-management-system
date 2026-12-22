const { execFileSync } = require('node:child_process');
const { app, prisma, request } = require('./helpers');

afterAll(() => prisma.$disconnect());
afterEach(() => jest.restoreAllMocks());

test('liveness, unique request IDs, readiness and unavailable database', async () => {
  const a = await request(app).get('/health').expect(200, { status: 'ok' });
  const b = await request(app).get('/health/ready').expect(200, { status: 'ready' });
  expect(a.headers['x-request-id']).toBeTruthy();
  expect(b.headers['x-request-id']).not.toBe(a.headers['x-request-id']);
  jest.spyOn(prisma, '$queryRaw').mockRejectedValueOnce(Error('database details'));
  await request(app).get('/health/ready').expect(503, { status: 'unavailable' });
});

test('Swagger serves a valid OpenAPI document with all operations', async () => {
  await request(app).get('/docs/').expect(200);
  const { body } = await request(app).get('/openapi.json').expect(200);
  expect(body.paths['/auth/register']).toBeUndefined();
  expect(Object.values(body.paths).flatMap(path => Object.keys(path))).toHaveLength(32);
  // Run the ESM parser in Node, outside Jest's CommonJS runtime.
  execFileSync(process.execPath, ['-e',
    "require('@apidevtools/swagger-parser').validate(require('./src/openapi')).catch(e => { console.error(e); process.exitCode = 1; })",
  ]);
});
