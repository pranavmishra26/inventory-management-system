import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import {
  Layers3, Boxes, Package, Warehouse, ClipboardList, History, LogOut, Search, RefreshCw,
  ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Plus, ChevronLeft, ChevronRight, ArrowRight,
} from 'lucide-react';
import { api, load, loadPage } from './api';
import Editor from './Forms';
import './style.css';

const navigation = { Inventory: Boxes, Products: Package, Warehouses: Warehouse, Orders: ClipboardList, Movements: History };
const columns = {
  Inventory: ['Product', 'SKU', 'Warehouse', 'Status', 'On hand'],
  Products: ['Product', 'SKU', 'Category', 'Price', 'Status'],
  Warehouses: ['Warehouse', 'Location', 'Status'],
  Orders: ['Order', 'Warehouse', 'Items', 'Total', 'Status', 'Actions'],
  Movements: ['Date', 'Product', 'Warehouse', 'Quantity', 'Reference', 'By'],
};
const number = value => value.toLocaleString();
const date = value => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const Brand = () => <div className="brand"><span><Layers3 /></span>Stockroom</div>;

function Login({ signIn, notice }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(notice);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const body = Object.fromEntries(new FormData(event.currentTarget));
      const response = await api('/auth/login', { method: 'POST', body });
      signIn(response.data);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return <main className="login"><form onSubmit={submit}>
    <Brand />
    <div><h1>Sign in</h1><p>Use your inventory account to continue.</p></div>
    <label>Email<input type="email" required name="email" autoComplete="username" /></label>
    <label>Password<input type="password" required name="password" autoComplete="current-password" /></label>
    {error && <div role="alert">{error}</div>}
    <button className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}<ArrowRight /></button>
    <small>Need access? Contact your administrator.</small>
  </form></main>;
}

function Status({ value }) {
  const text = typeof value === 'boolean' ? value ? 'Active' : 'Inactive' : value;
  return <span className={'status ' + text.toLowerCase()}>{text.toLowerCase()}</span>;
}

function Stats({ catalog }) {
  const { products, warehouses, units } = catalog.summary;
  const cards = [
    [Boxes, 'Units on hand', BigInt(units)],
    [Package, 'Products', products],
    [Warehouse, 'Warehouses', warehouses],
  ];
  return <div className="stats">{cards.map(([Icon, name, value]) =>
    <div className="card" key={name}><span><Icon /></span><div><small>{name}</small><strong>{number(value)}</strong></div></div>)}</div>;
}

function cells(section, row, edit, admin) {
  const modify = label => admin ? [<button className="text" onClick={() => edit(label,row)}>Edit</button>] : [];
  switch (section) {
    case 'Inventory': return [<b>{row.product.name}</b>, <code>{row.product.sku}</code>, row.warehouse.name,
      <Status value={row.product.active && row.warehouse.active} />, <b>{number(row.quantity)}</b>];
    case 'Products': return [<b>{row.name}</b>, <code>{row.sku}</code>, row.category.name, row.price,
      <Status value={row.active} />, ...modify('Edit product')];
    case 'Warehouses': return [<b>{row.name}</b>, row.location, <Status value={row.active} />, ...modify('Edit warehouse')];
    case 'Orders': return [
      <><b>{row.orderNumber}</b><small>{date(row.createdAt)}</small></>, row.warehouse.name,
      <details><summary>{row.items.length} {row.items.length === 1 ? 'item' : 'items'}</summary>
        {row.items.map(i => <small key={i.id}>{i.product.name} · {i.quantity} × {i.unitPrice}</small>)}</details>,
      row.total, <Status value={row.status} />,
      ['PENDING','CONFIRMED'].includes(row.status) ? <div className="buttons">
        <button className="text" onClick={() => edit(row.status === 'PENDING' ? 'Confirm' : 'Dispatch', row)}>
          {row.status === 'PENDING' ? 'Confirm' : 'Dispatch'}</button>
        <button className="text red" onClick={() => edit('Cancel', row)}>Cancel</button></div> : '—',
    ];
    case 'Movements': return [date(row.createdAt), <b>{row.product.name}</b>, row.warehouse.name,
      <strong className={row.type === 'STOCK_IN' ? 'green' : 'red'}>{row.type === 'STOCK_IN' ? '+' : '−'}{number(row.quantity)}</strong>,
      row.orderId ? 'Order #' + row.orderId : row.transferId ? <code title={row.transferId}>Transfer {row.transferId.slice(0,8)}</code> : 'Manual', row.performedBy.name];
  }
}

function Table({ section, catalog, admin, edit, session, logout }) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState({ search: '', warehouseId: '', page: 1 });
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const next = search.trim();
    if (next === query.search) return;
    const timer = setTimeout(() => setQuery(prev => ({ ...prev, search: next, page: 1 })), 300);
    return () => clearTimeout(timer);
  }, [search, query.search]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError('');
    setResult(null);
    loadPage(section, query, session.token, signal).then(data => {
      if (signal.aborted) return;
      const last = Math.max(1, data.meta.totalPages);
      if (query.page > last) setQuery({ ...query, page: last });
      else setResult(data);
    }).catch(err => {
      if (signal.aborted) return;
      if (err.status === 401) logout('Session expired. Sign in again.');
      else setError(err.message);
    });
    return () => controller.abort();
  }, [section, query, session, logout]);
  const { page: current, warehouseId } = query;
  const pages = Math.max(1, result?.meta.totalPages || 1);
  const total = result?.meta.total || 0;
  const setPage = page => setQuery({ ...query, page });
  const headers = [...columns[section]];
  if (admin && ['Products','Warehouses'].includes(section)) headers.push('Actions');
  return <section className="panel">
    <div className="toolbar">
      <label className="search"><Search /><input aria-label="Search" type="search" value={search}
        placeholder={section === 'Inventory' ? 'Search products or SKU' : 'Search ' + section.toLowerCase()}
        maxLength={100} onChange={e => setSearch(e.target.value)} /></label>
      {['Inventory','Orders','Movements'].includes(section) && <select aria-label="Filter by warehouse" value={warehouseId}
        onChange={e => setQuery({ ...query, warehouseId: e.target.value, page: 1 })}>
        <option value="">All warehouses</option>
        {catalog.warehouses.map(w => <option value={w.id} key={w.id}>{w.name}</option>)}
      </select>}
    </div>
    {error ? <div role="alert">{error} <button onClick={() => setQuery({ ...query })}>Retry</button></div>
      : !result ? <p className="empty" role="status">Loading records…</p> : <>
    <div className="scroll"><table><thead><tr>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{result.data.map(r => <tr key={r.id}>
        {cells(section,r,edit,admin).map((cell,i) => <td key={headers[i]} data-label={headers[i]}>{cell}</td>)}
      </tr>)}</tbody></table></div>
    {!total && <p className="empty">{query.search || warehouseId ? 'No matching records.' : 'No records yet.'}</p>}
    <footer><small>{total} {total === 1 ? 'record' : 'records'}</small>
      <div className="buttons">
        <button className="icon" aria-label="Previous page" disabled={current === 1} onClick={() => setPage(current-1)}><ChevronLeft /></button>
        {current} / {pages}
        <button className="icon" aria-label="Next page" disabled={current === pages} onClick={() => setPage(current+1)}><ChevronRight /></button>
      </div>
    </footer></>}
  </section>;
}

function Workspace({ session, logout }) {
  const { user } = session;
  const admin = user.role === 'ADMIN';
  const operator = user.role !== 'VIEWER';
  const [section, setSection] = useState('Inventory');
  const [catalog, setCatalog] = useState(null);
  const [editor, setEditor] = useState(null);
  const [error, setError] = useState('');
  const [version, refresh] = useState(0);
  const edit = (action, row) => setEditor({ action, row });
  useEffect(() => {
    const controller = new AbortController();
    setCatalog(null);
    setError('');
    load(session, section, controller.signal).then(data => {
      if (!controller.signal.aborted) setCatalog(data);
    }).catch(err => {
      if (controller.signal.aborted) return;
      if (err.status === 401) logout('Session expired. Sign in again.');
      else setError(err.message);
    });
    return () => controller.abort();
  }, [session, section, version, logout]);

  const actions = {
    Inventory: operator ? [['Transfer',ArrowLeftRight],['Stock out',ArrowUpRight],['Stock in',ArrowDownLeft]] : [],
    Products: admin ? [['New category',Plus],['New product',Plus]] : [],
    Warehouses: admin ? [['New warehouse',Plus]] : [],
    Orders: operator ? [['New order',Plus]] : [],
    Movements: [],
  }[section];
  return <div className="layout">
    <aside><Brand />
      <nav>{Object.entries(navigation).map(([name,Icon]) =>
        (operator || !['Orders','Movements'].includes(name)) &&
        <button key={name} aria-current={section === name ? 'page' : undefined}
          onClick={() => { if (name !== section) { setCatalog(null); setSection(name); } }}><Icon />{name}</button>)}</nav>
      <div className="profile"><div><strong>{user.name}</strong><small>{user.role.toLowerCase()}</small></div>
        <button className="icon" aria-label="Sign out" title="Sign out" onClick={() => logout()}><LogOut /></button></div>
    </aside>
    <main>
      <header><div className="buttons"><h1>{section}</h1>
        <button className="icon" aria-label="Refresh" onClick={() => { setCatalog(null); refresh(v => v+1); }}><RefreshCw /></button></div>
        <div className="buttons">{actions.map(([label,Icon],i) =>
          <button disabled={!catalog} key={label} className={i === actions.length-1 ? 'primary' : ''} onClick={() => edit(label)}>
            <Icon />{label}</button>)}</div>
      </header>
      {error ? <div role="alert">{error} <button onClick={() => refresh(v => v+1)}>Retry</button></div> : !catalog ?
        <p role="status">Loading {section.toLowerCase()}…</p> : <>
          {section === 'Inventory' && <Stats catalog={catalog} />}
          <Table key={section} section={section} catalog={catalog} admin={admin} edit={edit} session={session} logout={logout} />
          {editor && <Editor {...editor} catalog={catalog} session={session} close={() => setEditor(null)}
            saved={() => { setEditor(null); setCatalog(null); refresh(v => v+1); }} logout={() => logout('Session expired. Sign in again.')} />}
        </>}
    </main>
  </div>;
}

function App() {
  const [session, setSession] = useState(null);
  const [notice, setNotice] = useState('');
  function logout(message = '') { setNotice(message); setSession(null); }
  return session ? <Workspace session={session} logout={logout} /> : <Login signIn={setSession} notice={notice} />;
}
createRoot(document.getElementById('root')).render(<App />);
