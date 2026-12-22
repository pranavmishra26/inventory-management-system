import { useEffect, useRef, useState } from 'react';
import { Plus, X, Trash2 } from 'lucide-react';
import { api } from './api';

function Pick({ label, options, name, ...props }) {
  return <label>{label}
    <select required aria-label={label} name={name} defaultValue="" {...props}>
      <option value="" disabled>Choose {label.toLowerCase()}</option>
      {options.map(x => <option key={x.id} value={x.id}>
        {x.sku && x.sku + ' · '}{x.name}{!x.active && x.active !== undefined ? ' (inactive)' : ''}
      </option>)}
    </select>
  </label>;
}

function Quantity() {
  return <label>Quantity<input type="number" name="quantity" min="1" max="1000000" defaultValue="1" required /></label>;
}

function Lines({ products }) {
  const [lines, setLines] = useState([0]);
  const count = useRef(1);
  return <>
    {lines.map(id => <div key={id} className="line">
      <Pick label="Product" options={products} name="productId" />
      <Quantity />
      {lines.length > 1 && <button type="button" className="icon" aria-label="Remove item"
        onClick={() => setLines(lines.filter(x => x !== id))}><Trash2 /></button>}
    </div>)}
    <button type="button" disabled={lines.length >= Math.min(100, products.length)}
      onClick={() => setLines([...lines, count.current++])}><Plus />Add item</button>
  </>;
}

function Fields({ action, row, catalog }) {
  const { products, warehouses, categories } = catalog;
  const active = x => x.active;
  const transfer = action === 'Transfer';
  const outbound = action === 'Stock out';
  const [source, setSource] = useState('');
  if (action === 'New order') return <>
    <Pick label="Warehouse" name="warehouseId" options={warehouses.filter(active)} />
    <Lines products={products.filter(active)} />
    <small>Prices are saved when you create the order. Stock leaves on confirmation.</small>
  </>;
  if (transfer || outbound || action === 'Stock in') return <>
    <Pick label="Product" name="productId" options={outbound ? products : products.filter(active)} />
    {transfer ? <>
      <Pick label="Source" name="sourceWarehouseId" options={warehouses} onChange={e => setSource(e.target.value)} />
      <Pick key={source} label="Destination" name="destinationWarehouseId"
        options={warehouses.filter(w => w.active && String(w.id) !== source)} />
    </> : <Pick label="Warehouse" name="warehouseId" options={outbound ? warehouses : warehouses.filter(active)} />}
    <Quantity />
  </>;
  if (['Confirm','Cancel','Dispatch'].includes(action)) return <>
    <p>{action} order <strong>{row.orderNumber}</strong>?</p>
    {row.items.map(i => <div className="between" key={i.id}>{i.product.name}<b>{i.quantity} × {i.unitPrice}</b></div>)}
    <small>{action === 'Confirm' ? 'This deducts stock.' : action === 'Dispatch' ?
      'Dispatched orders cannot be cancelled.' : row.status === 'CONFIRMED' ? 'Stock will be restored.' : 'No stock has been deducted.'}</small>
  </>;
  const product = action.endsWith('product');
  const warehouse = action.endsWith('warehouse');
  return <>
    <label>Name<input name="name" required maxLength={product ? 200 : 100} defaultValue={row?.name} /></label>
    {product && <>
      <div className="pair">
        <label>SKU<input name="sku" required disabled={!!row} maxLength="50" defaultValue={row?.sku} /></label>
        <label>Price<input name="price" type="number" min="0.01" max="99999999.99" step="0.01" required defaultValue={row?.price} /></label>
      </div>
      <Pick label="Category" name="categoryId" options={categories} defaultValue={row?.categoryId ?? ''} />
    </>}
    {warehouse ? <label>Location<input name="location" required maxLength="200" defaultValue={row?.location} /></label> :
      <label>Description<input name="description" maxLength={product ? 1000 : 500} defaultValue={row?.description || ''} /></label>}
    {row && <label className="check"><input type="checkbox" name="active" defaultChecked={row.active} /> Active</label>}
  </>;
}

function operation(action, row, form) {
  if (['Confirm','Cancel','Dispatch'].includes(action)) {
    return { path: '/orders/' + row.id + '/' + action.toLowerCase(), method: 'POST' };
  }
  let body = Object.fromEntries(form);
  for (const field of ['productId','warehouseId','sourceWarehouseId','destinationWarehouseId','quantity','categoryId','price']) {
    if (field in body) body[field] = Number(body[field]);
  }
  const keyed = { 'Stock in': '/stock/in', 'Stock out': '/stock/out', Transfer: '/stock/transfer', 'New order': '/orders' };
  if (action === 'New order') {
    const quantities = form.getAll('quantity');
    const items = form.getAll('productId').map((id,i) => ({ productId: Number(id), quantity: Number(quantities[i]) }));
    body = { warehouseId: body.warehouseId, items };
  }
  if (keyed[action]) return { path: keyed[action], body, method: 'POST', keyed: true };
  const base = action.endsWith('warehouse') ? '/warehouses' : action.endsWith('product') ? '/products' : '/categories';
  if (row) body.active = form.has('active');
  return { path: base + (row ? '/' + row.id : ''), method: row ? 'PATCH' : 'POST', body };
}

export default function Editor({ action, row, catalog, session, close, saved, logout }) {
  const dialog = useRef(null);
  const intent = useRef({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { dialog.current.showModal(); }, []);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const op = operation(action, row, new FormData(event.currentTarget));
      const signature = JSON.stringify(op);
      if (op.keyed && intent.current.signature !== signature) {
        intent.current = { signature, key: crypto.randomUUID() };
      }
      await api(op.path, { ...op, token: session.token, key: intent.current.key });
      saved();
    } catch (err) {
      if (err.status === 401) return logout();
      setError(err.message);
      setBusy(false);
    }
  }
  return <dialog aria-label={action} ref={dialog} onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
    <form onSubmit={submit}>
      <div className="between"><h2>{action}</h2><button type="button" className="icon" disabled={busy} onClick={close} aria-label="Close"><X /></button></div>
      <Fields action={action} row={row} catalog={catalog} />
      {error && <div role="alert">{error}</div>}
      <div className="actions"><button type="button" disabled={busy} onClick={close}>Back</button>
        <button className={action === 'Cancel' ? 'danger' : 'primary'} disabled={busy}>{busy ? 'Saving…' : action.startsWith('Edit') ? 'Save changes' : action}</button>
      </div>
    </form>
  </dialog>;
}
