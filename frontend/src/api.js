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

// Load all catalog choices, including products beyond the first page.
async function list(path, options) {
  const first = await api(path + '?limit=100', options);
  const rows = first.data;
  for (let page = 2; page <= first.meta?.totalPages; page++) {
    const more = await api(path + '?limit=100&page=' + page, options);
    rows.push(...more.data);
  }
  return rows;
}

export async function load(session, section, signal) {
  const options = { token: session.token, signal };
  const paths = { Inventory: '/inventory', Orders: '/orders', Movements: '/stock/movements' };
  const [products, warehouses, categories, entries] = await Promise.all([
    list('/products', options), api('/warehouses', options), api('/categories', options),
    paths[section] ? list(paths[section], options) : [],
  ]);
  return { products, warehouses: warehouses.data, categories: categories.data, entries };
}
