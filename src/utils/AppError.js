class AppError extends Error {
  constructor(statusCode, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode; // e.g. 404
    this.code = code;             // e.g. 'PRODUCT_NOT_FOUND' (stable, machine-readable)
    this.details = details;       // optional extra info (e.g. which items are short)
  }
}

module.exports = AppError;
