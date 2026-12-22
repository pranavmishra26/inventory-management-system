const { Prisma } = require('@prisma/client');
const AppError = require('../utils/AppError');

function send(res, status, code, message, details) {
  const body = { error: { code, message } };
  if (details) body.error.details = details;
  return res.status(status).json(body);
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof AppError) {
    return send(res, err.statusCode, err.code, err.message, err.details);
  }

  if (err.type === 'entity.parse.failed') {
    return send(res, 400, 'INVALID_JSON', 'Request body is not valid JSON');
  }
  if (err.type && err.status >= 400 && err.status < 500) {
    return send(res, err.status, 'BAD_REQUEST', err.message);
  }

  if (err.name === 'TokenExpiredError') {
    return send(res, 401, 'TOKEN_EXPIRED', 'Token has expired, please log in again');
  }
  if (err.name === 'JsonWebTokenError' || err.name === 'NotBeforeError') {
    return send(res, 401, 'INVALID_TOKEN', 'Invalid token');
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      // Unique constraint violated (e.g. duplicate SKU). The driver tells us which field(s).
      const fields = err.meta?.driverAdapterError?.cause?.constraint?.fields ?? err.meta?.target;
      const which = Array.isArray(fields) ? fields.join(', ') : 'a unique field';
      return send(res, 409, 'DUPLICATE_VALUE', `A record with this ${which} already exists`);
    }
    if (err.code === 'P2025') {
      return send(res, 404, 'NOT_FOUND', 'Record not found');
    }
    if (err.code === 'P2003') {
      return send(res, 409, 'INVALID_REFERENCE', 'Referenced record does not exist or is still in use');
    }
  }

  if (err.cause?.code === '23514') {
    return send(res, 409, 'CONSTRAINT_VIOLATION', 'The operation violates a data integrity rule');
  }

  require('../utils/log')('request_failed', { requestId: req.id, name: err.name, code: err.code }, 'error');
  return send(res, 500, 'INTERNAL_ERROR', 'Something went wrong');
}

module.exports = errorHandler;
