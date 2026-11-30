// Usage: node scripts/smoke-test.js [BASE_URL]      (default http://localhost:3000)
// Needs Node 20+. Set ADMIN_PASSWORD to also test the staff endpoints.
// Works against the deployed Azure / second-cloud URL too, which is handy before recording the demo.
const BASE = (process.argv[2] || process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@12345';
let passed = 0;
let failed = 0;

async function call(method, path, body, token) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* no body */ }
  return { status: res.status, data };
}

function check(name, condition, detail = '') {
  if (condition) { passed += 1; console.log(`  PASS  ${name}`); }
  else { failed += 1; console.log(`  FAIL  ${name} ${detail}`); }
}

(async () => {
  console.log(`Smoke testing ${BASE}\n`);
  const stamp = Date.now().toString(36);
  const username = `test_${stamp}`;
  const password = 'TestPass123';

  let r = await call('GET', '/api/health');
  check('health endpoint reports database up', r.status === 200 && r.data.database === 'up', JSON.stringify(r.data));

  r = await call('GET', '/api/menu');
  check('menu lists items', r.status === 200 && r.data.length > 0);
  const menu = r.data || [];

  r = await call('POST', '/api/register', { username, password, name: 'Smoke Tester' });
  check('register customer', r.status === 201, JSON.stringify(r.data));
  r = await call('POST', '/api/register', { username, password, name: 'Smoke Tester' });
  check('duplicate username rejected (409)', r.status === 409);
  r = await call('POST', '/api/register', { username: 'x', password: 'short', name: '' });
  check('invalid registration rejected (400)', r.status === 400);

  r = await call('POST', '/api/login', { username, password: 'wrong-password' });
  check('wrong password rejected (401)', r.status === 401);
  r = await call('POST', '/api/login', { username, password });
  check('login returns token', r.status === 200 && !!r.data.token);
  const token = r.data && r.data.token;

  r = await call('GET', '/api/me', null, token);
  check('token identifies customer', r.status === 200 && r.data.user.role === 'customer');

  const [a, b] = menu;
  r = await call('POST', '/api/orders', { items: [{ id: a.id, qty: 2 }, { id: b.id, qty: 1 }], total: 0.01 }, token);
  const expected = Math.round((a.price * 2 + b.price) * 100) / 100;
  check('order total is calculated by the server, not the client', r.status === 201 && r.data.total === expected, JSON.stringify(r.data));
  const orderId = r.data && r.data.id;
  r = await call('POST', '/api/orders', { items: [{ id: a.id, qty: 1 }], customerName: 'Guest' });
  check('order without login rejected (401)', r.status === 401);
  r = await call('POST', '/api/orders', { items: [{ id: 999999, qty: 1 }], customerName: 'Guest' }, token);
  check('order with unknown item rejected', r.status === 400);
  r = await call('POST', '/api/orders', { items: [], customerName: 'Guest' }, token);
  check('empty order rejected', r.status === 400);

  r = await call('GET', '/api/orders', null, token);
  check('customer sees own orders only', r.status === 200 && r.data.length === 1 && r.data[0].items.length === 2);

  // A random future date and table, so running the test again on the same database does not clash with an earlier run.
  const day = new Date(Date.now() + (3 + Math.floor(Math.random() * 360)) * 86400000).toISOString().slice(0, 10);
  const tableNo = 1 + Math.floor(Math.random() * 10);
  const slot = { email: 'test@example.com', date: day, tableNo, time: '19:00', endTime: '21:00', guests: 4 };
  r = await call('POST', '/api/reservations', slot, token);
  check('create table booking', r.status === 201, JSON.stringify(r.data));
  const resId = r.data && r.data.id;
  r = await call('POST', '/api/reservations', { ...slot, time: '20:00', endTime: '22:00' }, token);
  check('overlapping booking of the same table rejected (409)', r.status === 409, JSON.stringify(r.data));
  r = await call('POST', '/api/reservations', { ...slot, time: '21:00', endTime: '22:00' }, token);
  check('booking that starts when the other ends is allowed', r.status === 201, JSON.stringify(r.data));
  r = await call('GET', `/api/reservations/booked?date=${day}`);
  check('booked slots are listed publicly', r.status === 200 && r.data.some((b) => b.tableNo === tableNo && b.start === '19:00'));
  r = await call('POST', '/api/reservations', { customerName: 'X', email: 'bad', date: '2020-01-01', time: '19:00', endTime: '21:00', tableNo: 1, guests: 2 });
  check('invalid booking rejected', r.status === 400);

  r = await call('GET', '/api/orders');
  check('orders require login (401)', r.status === 401);
  r = await call('DELETE', `/api/menu/${a.id}`);
  check('menu delete without login rejected (401)', r.status === 401);
  r = await call('DELETE', `/api/menu/${a.id}`, null, token);
  check('menu delete as customer rejected (403)', r.status === 403);
  r = await call('GET', '/api/admin/stats', null, token);
  check('admin stats as customer rejected (403)', r.status === 403);

  r = await call('POST', '/api/login', { username: 'admin', password: ADMIN_PASSWORD });
  if (r.status !== 200) {
    console.log('  SKIP  staff tests (could not log in as admin; set ADMIN_PASSWORD)');
  } else {
    const admin = r.data.token;
    r = await call('POST', '/api/menu', { name: `Test dish ${stamp}`, category: 'Specials', price: 9.5, description: 'temp' }, admin);
    check('admin creates menu item', r.status === 201);
    const newId = r.data && r.data.id;
    r = await call('PUT', `/api/menu/${newId}`, { name: `Test dish ${stamp}`, category: 'Specials', price: 11, description: 'edited', available: true }, admin);
    check('admin updates menu item', r.status === 200);
    r = await call('DELETE', `/api/menu/${newId}`, null, admin);
    check('admin deletes menu item', r.status === 200);
    r = await call('PATCH', `/api/orders/${orderId}`, { status: 'Preparing' }, admin);
    check('admin updates order status', r.status === 200);
    r = await call('PATCH', `/api/orders/${orderId}`, { status: 'Bogus' }, admin);
    check('invalid order status rejected', r.status === 400);
    r = await call('PATCH', `/api/reservations/${resId}`, { status: 'Accepted', notes: 'Window table' }, admin);
    check('admin accepts reservation with note', r.status === 200);
    r = await call('GET', '/api/reservations', null, token);
    check('customer sees staff note', r.status === 200 && r.data.some((x) => x.id === resId && x.notes === 'Window table' && x.status === 'Accepted'));
    r = await call('GET', '/api/admin/stats', null, admin);
    check('admin stats', r.status === 200 && r.data.orders >= 1);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error('Smoke test crashed:', err.message); process.exit(1); });