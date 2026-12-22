const env = require('./config/env');
const prisma = require('./config/prisma');
const app = require('./app');
const log = require('./utils/log');
const { once } = require('node:events');

async function start() {
  await prisma.$queryRaw`SELECT 1`;
  const server = app.listen(env.PORT);
  await once(server, 'listening');
  log('listening', { port: env.PORT });

  let draining = false;
  async function shutdown(signal) {
    if (draining) return;
    draining = true;
    log('draining', { signal });
    const deadline = setTimeout(() => {
      log('shutdown_timeout', {}, 'error');
      process.exit(1);
    }, 20000);
    deadline.unref();
    try {
      await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
      await prisma.$disconnect();
      log('stopped');
    } catch (error) {
      log('shutdown_failed', { name: error.name }, 'error');
      process.exitCode = 1;
    }
  }
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => shutdown(signal));
}

start().catch(async error => {
  log('startup_failed', { name: error.name, code: error.code }, 'error');
  process.exitCode = 1;
  await prisma.$disconnect();
});
