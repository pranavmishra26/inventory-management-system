const { app, prisma, request, resetDb, createUserAndLogin, auth } = require('./helpers');
const { randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');
const bootstrap = require('../prisma/bootstrap');
const input = { name: 'Tester', email: 'test@example.org', password: randomUUID() };

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

test('bootstrap serializes attempts and refuses to replace the first admin', async () => {
  const attempts = await Promise.allSettled([bootstrap(input), bootstrap({ ...input, email: 'other@example.org' })]);
  expect(attempts.filter(a => a.status === 'fulfilled')).toHaveLength(1);
  expect(await prisma.user.count({ where: { role: 'ADMIN' } })).toBe(1);
  await expect(bootstrap(input)).rejects.toThrow('Admin exists');
});

test('public signup is disabled and only an admin may choose a role', async () => {
  await request(app).post('/auth/register').send({ ...input, role: 'ADMIN' }).expect(404);
  await request(app).post('/users').send(input).expect(401);
  for (const role of ['STAFF', 'VIEWER']) {
    const { token } = await createUserAndLogin(role);
    await request(app).post('/users').set(auth(token)).send(input).expect(403);
  }
  const { token } = await createUserAndLogin('ADMIN');
  await request(app).post('/users').set(auth(token)).send({ ...input, password: '🙂'.repeat(20) }).expect(400);
  const res = await request(app).post('/users').set(auth(token)).send({ ...input, role: 'STAFF' }).expect(201);
  expect(res.body.data.role).toBe('STAFF');
  expect(res.body.data.passwordHash).toBeUndefined();
});

test('expired, malformed and orphaned tokens are rejected', async () => {
  const { user, token } = await createUserAndLogin('ADMIN');
  const expired = jwt.sign({ sub: String(user.id) }, process.env.JWT_SECRET, { expiresIn: -1 });
  const r = await request(app).get('/users').set(auth(expired)).expect(401);
  expect(r.body.error.code).toBe('TOKEN_EXPIRED');
  await request(app).get('/users').set(auth(token + ' extra')).expect(401);
  await prisma.user.delete({ where: { id: user.id } });
  await request(app).get('/users').set(auth(token)).expect(401);
});

test('failed logins are rate limited per IP', async () => {
  for (let i = 0; i < 10; i++) {
    await request(app).post('/auth/login').send({ email: input.email, password: input.password }).expect(401);
  }
  const res = await request(app).post('/auth/login').send({ email: input.email, password: input.password }).expect(429);
  expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
});
