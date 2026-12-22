const { createHash } = require('node:crypto');
const prisma = require('../config/prisma');
const AppError = require('./AppError');

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])]));
  }
  return value;
}

// Only validated inputs reach this function. Keys are optional for existing clients.
function created(operation, input, user, key, run) {
  if (key !== undefined && !/^[A-Za-z0-9._:-]{1,128}$/.test(key)) {
    throw new AppError(400, 'INVALID_KEY', 'Invalid Idempotency-Key');
  }
  return prisma.$transaction(async tx => {
    if (key === undefined) return { status: 201, body: { data: await run(tx) } };

    const scope = { userId: user.id, operation, key };
    const requestHash = createHash('sha256').update(JSON.stringify(canonical(input))).digest('hex');
    // Serialize even a missing key. The next statement gets a fresh snapshot
    // under READ COMMITTED. A lock hash collision merely queues unrelated work.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify(scope)}, 0))`;
    const saved = await tx.idempotencyRecord.findUnique({ where: { userId_operation_key: scope } });
    if (saved) {
      if (saved.requestHash !== requestHash) {
        throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Key already used for a different request');
      }
      return { status: saved.status, body: saved.body };
    }

    const body = JSON.parse(JSON.stringify({ data: await run(tx) }));
    await tx.idempotencyRecord.create({ data: { ...scope, requestHash, status: 201, body } });
    return { status: 201, body };
  }, { isolationLevel: 'ReadCommitted', maxWait: 10000, timeout: 15000 });
}

module.exports = { created };
