const prisma = require('../src/config/prisma');
const { createUserSchema } = require('../src/modules/users/users.schemas');
const { createUser } = require('../src/modules/users/users.service');

async function bootstrap(input) {
  const data = createUserSchema.parse({ ...input, role: 'ADMIN' });
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE`;
    if (await tx.user.count({ where: { role: 'ADMIN' } })) throw Error('Admin exists');
    return createUser(data, tx);
  });
}

if (require.main === module) {
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password, ADMIN_NAME: name = 'Administrator' } = process.env;
  bootstrap({ name, email, password })
    .then(() => console.log('First administrator created.'))
    .catch(() => {
      console.error('Bootstrap refused. Check database, admin existence, unique email and password requirements.');
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
module.exports = bootstrap;
