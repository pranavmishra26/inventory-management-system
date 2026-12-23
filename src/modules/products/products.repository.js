const prisma = require('../../config/prisma');
const catalogEdit = require('../../utils/catalogEdit');

// Every product response includes its category's id and name (a JOIN).
const withCategory = { category: { select: { id: true, name: true } } };

// Translates API filters into a Prisma `where` object (= the SQL WHERE clause).
function buildWhere({ search, categoryId, active }) {
  const where = {};
  if (search) {
    // WHERE (name ILIKE '%search%' OR sku ILIKE '%search%')
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { sku: { contains: search, mode: 'insensitive' } },
      { category: { name: { contains: search, mode: 'insensitive' } } },
    ];
  }
  if (categoryId !== undefined) where.categoryId = categoryId;
  if (active !== undefined) where.active = active;
  return where;
}

function findMany(filters, { skip, take }) {
  return prisma.product.findMany({
    where: buildWhere(filters),
    include: withCategory,
    orderBy: { id: 'asc' },
    skip,
    take,
  });
}

function count(filters) {
  return prisma.product.count({ where: buildWhere(filters) });
}

function findById(id) {
  return prisma.product.findUnique({ where: { id }, include: withCategory });
}

function create(data) {
  return prisma.product.create({ data, include: withCategory });
}

function update(id, data) {
  return catalogEdit(prisma.product, id, data, withCategory);
}

module.exports = { findMany, count, findById, create, update };
