const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const env = require('./env');

// One bounded pool per process, shared by all repositories.
const adapter = new PrismaPg({ connectionString: env.DATABASE_URL, max: 10, connectionTimeoutMillis: 5000 });
module.exports = new PrismaClient({
  adapter,
  transactionOptions: { maxWait: 10000, timeout: 15000 },
});
