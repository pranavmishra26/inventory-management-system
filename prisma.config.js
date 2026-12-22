const { defineConfig } = require('prisma/config');

// The test runner has already installed the guarded URL. Production and dev
// commands can also load .env. Generation does not need a running database.
if (process.env.NODE_ENV !== 'test') require('dotenv').config({ quiet: true });
module.exports = defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL },
});
