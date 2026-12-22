const AppError = require('../utils/AppError');

function validate(schemas) {
  return (req, res, next) => {
    const issues = [];

    for (const part of ['params', 'query', 'body']) {
      if (!schemas[part]) continue;
      const result = schemas[part].safeParse(req[part] ?? {});
      if (!result.success) {
        for (const issue of result.error.issues) {
          issues.push({ location: part, field: issue.path.join('.'), message: issue.message });
        }
        continue;
      }
      if (part === 'query') {
        // Express 5 makes req.query a read-only getter, so we shadow it with our parsed copy.
        Object.defineProperty(req, 'query', { value: result.data, writable: true });
      } else {
        req[part] = result.data;
      }
    }

    if (issues.length > 0) {
      return next(new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', issues));
    }
    next();
  };
}

module.exports = validate;
