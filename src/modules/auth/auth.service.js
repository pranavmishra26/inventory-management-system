const bcrypt = require('bcryptjs');
const { randomUUID } = require('node:crypto');
const AppError = require('../../utils/AppError');
const { signToken } = require('../../utils/jwt');
const usersRepository = require('../users/users.repository');

const dummyHash = bcrypt.hashSync(randomUUID(), 10);

async function login({ email, password }) {
  const user = await usersRepository.findByEmailWithPassword(email);
  const valid = await bcrypt.compare(password, user?.passwordHash ?? dummyHash);
  if (!valid || !user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }
  const { passwordHash, ...publicUser } = user;
  return { token: signToken(user), user: publicUser };
}

module.exports = { login };
