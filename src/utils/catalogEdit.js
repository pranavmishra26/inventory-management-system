const AppError = require('./AppError');

// Check the version in the UPDATE itself, even if both requests read the same row.
async function catalogEdit(model, id, { updatedAt, ...changes }, include) {
  const expected = new Date(updatedAt);
  // PostgreSQL stores these timestamps to milliseconds. Advance even on a same-ms edit.
  const next = new Date(Math.max(Date.now(), expected.getTime() + 1));
  const [row] = await model.updateManyAndReturn({
    where: { id, updatedAt: expected },
    data: { ...changes, updatedAt: next },
    include,
  });
  if (!row) {
    throw new AppError(409, 'STALE_EDIT',
      'This record changed. Close the form, refresh the list and retry with the latest values.');
  }
  return row;
}

module.exports = catalogEdit;
