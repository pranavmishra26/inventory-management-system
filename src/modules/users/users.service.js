const bcrypt = require('bcryptjs');
const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { toSkipTake, buildMeta } = require('../../utils/pagination');
const usersRepository = require('./users.repository');

async function listUsers(pagination) {
  const [users, total] = await Promise.all([
    usersRepository.findMany(toSkipTake(pagination)),
    usersRepository.count(),
  ]);
  return { data: users, meta: buildMeta(pagination, total) };
}

async function getUser(id, db) {
  const user = await usersRepository.findById(id, db);
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', `User ${id} not found`);
  return user;
}

async function changeRole(targetId, newRole, currentUser) {
  // Prevents an admin from demoting themselves and locking everyone out of admin actions.
  if (targetId === currentUser.id) {
    throw new AppError(409, 'CANNOT_CHANGE_OWN_ROLE', 'You cannot change your own role');
  }
  return prisma.$transaction(async tx => {
    // Match bootstrap's lock. Role changes wait here while ordinary reads can proceed.
    await tx.$executeRaw`LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE`;
    const actor = await usersRepository.findById(currentUser.id, tx);
    if (actor?.role !== 'ADMIN') {
      throw new AppError(403, 'FORBIDDEN', 'Administrator privileges are required to change roles');
    }
    await getUser(targetId, tx);
    return usersRepository.updateRole(targetId, newRole, tx);
  });
}

async function createUser({ name, email, password, role }, db) {
  if (await usersRepository.findByEmail(email, db)) {
    throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
  }
  const passwordHash = await bcrypt.hash(password, 10);
  return usersRepository.create({ name, email, passwordHash, role }, db);
}

module.exports = { createUser, listUsers, getUser, changeRole };
