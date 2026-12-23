const prisma = require('../../config/prisma');
const catalogEdit = require('../../utils/catalogEdit');

function whereFor({ active, search }) {
  if (!search) return { active };
  const text = { contains: search, mode: 'insensitive' };
  return { active, OR: [{ name: text }, { location: text }] };
}

function findAll(filters, pagination) {
  return prisma.warehouse.findMany({ where: whereFor(filters), orderBy: { name: 'asc' }, ...pagination });
}

function count(filters) {
  return prisma.warehouse.count({ where: whereFor(filters) });
}

function findById(id) {
  return prisma.warehouse.findUnique({ where: { id } });
}

function create(data) {
  return prisma.warehouse.create({ data });
}

function update(id, data) {
  return catalogEdit(prisma.warehouse, id, data);
}

module.exports = { count, findAll, findById, create, update };
