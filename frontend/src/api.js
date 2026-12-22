export async function api(path, { token, method, body, key, signal } = {}) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body) headers['Content-Type'] = 'application/json';
  if (key) headers['Idempotency-Key'] = key;
  const response = await fetch(path, { method, headers, body: JSON.stringify(body), signal });
  const result = await response.json();
  if (!response.ok) {
    const detail = result.error?.details?.[0];
    const message = detail?.message ? [detail.field, detail.message].filter(Boolean).join(' · ') : result.error?.message;
    const error = new Error(message || 'Request failed. Please retry.');
    error.status = response.status;
    throw error;
  }
  return result;
}

const paths = {
  Inventory: '/inventory', Orders: '/orders', Movements: '/stock/movements',
  Products: '/products', Warehouses: '/warehouses',
};

export function loadPage(section, { search, warehouseId, page }, token, signal) {
  const query = new URLSearchParams({ page, limit: 10 });
  if (search) query.set('search', search);
  if (warehouseId) query.set('warehouseId', warehouseId);
  return api(paths[section] + '?' + query, { token, signal });
}

// Reference data changes only on navigation and refresh, never while typing.
export async function load(session, section, signal) {
  const options = { token: session.token, signal };
  const [warehouses, categories, summary] = await Promise.all([
    ['Inventory','Movements','Orders'].includes(section) ? api('/warehouses', options) : null,
    section === 'Products' ? api('/categories', options) : null,
    section === 'Inventory' ? api('/inventory/summary', options) : null,
  ]);
  return { warehouses: warehouses?.data, categories: categories?.data, summary: summary?.data };
}
