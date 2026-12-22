const { randomBytes } = require('node:crypto');

function testDatabase(url) {
  let target;
  try { target = new URL(url); } catch { throw Error('Set TEST_DATABASE_URL explicitly'); }
  if (!['postgresql:', 'postgres:'].includes(target.protocol) || !target.hostname ||
      !/^\/[a-zA-Z0-9_]+_test$/.test(target.pathname) || target.search || target.hash) {
    throw Error('Use a direct PostgreSQL TEST_DATABASE_URL ending in _test without query options');
  }
  return target.pathname.slice(1);
}

function configure() {
  require('dotenv').config({ path: '.env.test', quiet: true });
  if (process.env.NODE_ENV && process.env.NODE_ENV !== 'test') {
    throw Error('Refusing to override a non-test NODE_ENV');
  }
  const name = testDatabase(process.env.TEST_DATABASE_URL);
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  return name;
}

async function verifyConnection(tx) {
  const expected = testDatabase(process.env.TEST_DATABASE_URL);
  if (process.env.NODE_ENV !== 'test' || process.env.DATABASE_URL !== process.env.TEST_DATABASE_URL) {
    throw Error('Refusing to reset a non-test configuration');
  }
  const [row] = await tx.$queryRaw`SELECT current_database()::text AS name`;
  if (row.name !== expected) throw Error('Connected database differs from TEST_DATABASE_URL');
}

module.exports = { testDatabase, configure, verifyConnection };
