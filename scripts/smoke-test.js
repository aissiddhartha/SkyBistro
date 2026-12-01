
require('dotenv').config();
const crypto = require('node:crypto');

const BASE = (
  process.argv[2] ||
  process.env.BASE_URL ||
  'http://localhost:3001'
).replace(/\/$/, '');

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

let passed = 0;
let failed = 0;

async function call(method, path, body, token) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body == null ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });

  let data = null;

  try {
    data = await res.json();
  } catch {
    // Response does not contain JSON.
  }

  return {
    status: res.status,
    data,
    headers: res.headers,
  };
}

function check(name, condition) {
  if (condition) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    console.log(`  FAIL  ${name}`);
  }

  return Boolean(condition);
}

function requireCheck(name, condition) {
  if (!check(name, condition)) {
    throw new Error(`Required test failed: ${name}`);
  }
}

async function main() {
  console.log('\n=== SkyBistro Automated Smoke Test ===');
  console.log(`Target: ${BASE}`);
  console.log(`Timestamp: ${new Date().toISOString()}\n`);

  if (!ADMIN_PASSWORD) {
    throw new Error('ADMIN_PASSWORD must be configured.');
  }

  const stamp = crypto.randomBytes(6).toString('hex');
  const username = `test_${stamp}`;
  const secondUsername = `other_${stamp}`;
  const password = crypto.randomBytes(16).toString('hex');
  const email = `test_${stamp}@example.com`;

  let r;

  // 1. Application health

  console.log('\n--- Application Health ---');

  r = await call('GET', '/api/health');

  requireCheck(
    'Health endpoint reports database up',
    r.status === 200 && r.data?.database === 'up'
  );

  check(
    'Instance identification header exists',
    Boolean(r.headers.get('x-instance-id'))
  );

  r = await call('GET', '/api/instance');

  check('Instance endpoint responds', r.status === 200);

  r = await call('GET', '/api/menu');

  requireCheck(
    'Menu contains at least two items',
    r.status === 200 &&
      Array.isArray(r.data) &&
      r.data.length >= 2
  );

  const [a, b] = r.data;

  // 2. Authentication

  console.log('\n--- Authentication ---');

  r = await call('POST', '/api/register', {
    username,
    password,
    name: 'Smoke Tester',
  });

  requireCheck('Customer registration', r.status === 201);

  r = await call('POST', '/api/register', {
    username,
    password,
    name: 'Smoke Tester',
  });

  check('Duplicate username rejected', r.status === 409);

  r = await call('POST', '/api/register', {
    username: 'x',
    password: 'short',
    name: '',
  });

  check('Invalid registration rejected', r.status === 400);

  r = await call('POST', '/api/login', {
    username,
    password: 'wrong-password',
  });

  check('Incorrect password rejected', r.status === 401);

  r = await call('POST', '/api/login', {
    username,
    password,
  });

  requireCheck(
    'Customer login returns token',
    r.status === 200 && Boolean(r.data?.token)
  );

  const token = r.data.token;

  r = await call('GET', '/api/me', null, token);

  check(
    'Token identifies customer',
    r.status === 200 && r.data?.user?.role === 'customer'
  );

  // 3. Food ordering

  console.log('\n--- Food Ordering ---');

  r = await call(
    'POST',
    '/api/orders',
    {
      items: [
        { id: a.id, qty: 2 },
        { id: b.id, qty: 1 },
      ],
      total: 0.01,
    },
    token
  );

  const expected = Math.round(
    (a.price * 2 + b.price) * 100
  ) / 100;

  requireCheck(
    'Order created with server-calculated total',
    r.status === 201 && r.data?.total === expected
  );

  const orderId = r.data.id;

  r = await call('POST', '/api/orders', {
    items: [{ id: a.id, qty: 1 }],
  });

  check('Unauthenticated order rejected', r.status === 401);

  r = await call(
    'POST',
    '/api/orders',
    { items: [{ id: 999999, qty: 1 }] },
    token
  );

  check('Unknown menu item rejected', r.status === 400);

  r = await call(
    'POST',
    '/api/orders',
    { items: [] },
    token
  );

  check('Empty order rejected', r.status === 400);

  r = await call('GET', '/api/orders', null, token);

  check(
    'Customer can view own order history',
    r.status === 200 &&
      Array.isArray(r.data) &&
      r.data.length === 1 &&
      r.data[0].id === orderId &&
      r.data[0].items?.length === 2
  );

  // 4. Table reservations

  console.log('\n--- Table Reservations ---');

  let slot;
  let resId;

  // Retry another date/table if a previous test occupies it.
  for (let attempt = 0; attempt < 10; attempt++) {
    const day = new Date(
      Date.now() +
      (3 + Math.floor(Math.random() * 360)) * 86400000
    ).toISOString().slice(0, 10);

    slot = {
      email,
      date: day,
      tableNo: 1 + Math.floor(Math.random() * 10),
      time: '19:00',
      endTime: '21:00',
      guests: 4,
    };

    const booked = await call(
      'GET',
      `/api/reservations/booked?date=${day}`
    );

    requireCheck(
      'Public booking availability accessible',
      booked.status === 200 && Array.isArray(booked.data)
    );

    // Select a table without existing bookings on that date.
    if (booked.data.some(x => x.tableNo === slot.tableNo)) {
      continue;
    }

    r = await call(
      'POST',
      '/api/reservations',
      slot,
      token
    );

    if (r.status === 201) {
      resId = r.data?.id;
      break;
    }

    if (r.status !== 409) break;
  }

  requireCheck('Create table reservation', Boolean(resId));

  r = await call(
    'POST',
    '/api/reservations',
    { ...slot, time: '20:00', endTime: '22:00' },
    token
  );

  check('Overlapping booking rejected', r.status === 409);

  r = await call(
    'POST',
    '/api/reservations',
    { ...slot, time: '21:00', endTime: '22:00' },
    token
  );

  check('Adjacent booking allowed', r.status === 201);

  r = await call(
    'GET',
    `/api/reservations/booked?date=${slot.date}`
  );

  check(
    'Public booked slots are listed',
    r.status === 200 &&
      Array.isArray(r.data) &&
      r.data.some(
        x => x.tableNo === slot.tableNo &&
          x.start === '19:00'
      )
  );

  check(
    'Public booking endpoint hides personal information',
    r.status === 200 &&
      Array.isArray(r.data) &&
      r.data.every(
        x => !('email' in x) &&
          !('customer_name' in x) &&
          !('customerName' in x) &&
          !('user_id' in x) &&
          !('notes' in x)
      )
  );

  r = await call('POST', '/api/reservations', {
    ...slot,
    email: 'bad',
    date: '2020-01-01',
  }, token);

  check('Invalid reservation rejected', r.status === 400);

  // 5. Encryption and authorized decryption

  console.log('\n--- Application Encryption ---');

  r = await call('GET', '/api/reservations', null, token);

  check(
    'Authorized customer receives decrypted email',
    r.status === 200 &&
      Array.isArray(r.data) &&
      r.data.some(x => x.id === resId && x.email === email)
  );

  r = await call('GET', '/api/reservations');

  check(
    'Unauthenticated reservation history rejected',
    r.status === 401
  );

  // 6. Authorization and customer isolation

  console.log('\n--- Access Control ---');

  r = await call('GET', '/api/orders');

  check('Order history requires login', r.status === 401);

  r = await call('DELETE', `/api/menu/${a.id}`);

  check('Unauthenticated menu deletion rejected', r.status === 401);

  r = await call(
    'DELETE',
    `/api/menu/${a.id}`,
    null,
    token
  );

  check('Customer menu deletion rejected', r.status === 403);

  r = await call('GET', '/api/admin/stats', null, token);

  check('Customer admin access rejected', r.status === 403);

  r = await call('POST', '/api/register', {
    username: secondUsername,
    password,
    name: 'Second Smoke Tester',
  });

  requireCheck('Second customer registration', r.status === 201);

  r = await call('POST', '/api/login', {
    username: secondUsername,
    password,
  });

  requireCheck(
    'Second customer login',
    r.status === 200 && Boolean(r.data?.token)
  );

  const secondToken = r.data.token;

  r = await call('GET', '/api/orders', null, secondToken);

  check(
    'Second customer cannot view first customer orders',
    r.status === 200 &&
      Array.isArray(r.data) &&
      r.data.length === 0
  );

  r = await call(
    'GET',
    '/api/reservations',
    null,
    secondToken
  );

  check(
    'Second customer cannot view first customer reservations',
    r.status === 200 &&
      Array.isArray(r.data) &&
      r.data.length === 0
  );

  // 7. Administrator functionality

  console.log('\n--- Administrator Functionality ---');

  r = await call('POST', '/api/login', {
    username: 'admin',
    password: ADMIN_PASSWORD,
  });

  requireCheck(
    'Administrator login',
    r.status === 200 && Boolean(r.data?.token)
  );

  const admin = r.data.token;

  r = await call(
    'POST',
    '/api/menu',
    {
      name: `Test dish ${stamp}`,
      category: 'Specials',
      price: 9.5,
      description: 'Temporary smoke test item',
    },
    admin
  );

  requireCheck(
    'Administrator creates menu item',
    r.status === 201 && Boolean(r.data?.id)
  );

  const newId = r.data.id;

  try {
    r = await call(
      'PUT',
      `/api/menu/${newId}`,
      {
        name: `Test dish ${stamp}`,
        category: 'Specials',
        price: 11,
        description: 'Updated smoke test item',
        available: true,
      },
      admin
    );

    check('Administrator updates menu item', r.status === 200);
  } finally {
    r = await call(
      'DELETE',
      `/api/menu/${newId}`,
      null,
      admin
    );

    check('Administrator deletes test menu item', r.status === 200);
  }

  r = await call(
    'PATCH',
    `/api/orders/${orderId}`,
    { status: 'Preparing' },
    admin
  );

  check('Administrator updates order status', r.status === 200);

  r = await call(
    'PATCH',
    `/api/orders/${orderId}`,
    { status: 'Bogus' },
    admin
  );

  check('Invalid order status rejected', r.status === 400);

  r = await call(
    'PATCH',
    `/api/reservations/${resId}`,
    { status: 'Accepted', notes: 'Window table' },
    admin
  );

  check('Administrator accepts reservation', r.status === 200);

  r = await call('GET', '/api/reservations', null, admin);

  check(
    'Administrator receives decrypted reservation email',
    r.status === 200 &&
      Array.isArray(r.data) &&
      r.data.some(x => x.id === resId && x.email === email)
  );

  r = await call('GET', '/api/reservations', null, token);

  check(
    'Customer sees updated reservation status and note',
    r.status === 200 &&
      Array.isArray(r.data) &&
      r.data.some(
        x => x.id === resId &&
          x.status === 'Accepted' &&
          x.notes === 'Window table'
      )
  );

  r = await call('GET', '/api/admin/stats', null, admin);

  check(
    'Administrator dashboard statistics',
    r.status === 200 && r.data?.orders >= 1
  );
}

main()
  .catch(err => {
    if (failed === 0) failed++;
    console.error('\nTest stopped:', err.message);
  })
  .finally(() => {
    console.log('\n=== Final Test Results ===');
    console.table({
      'Passed tests': passed,
      'Failed tests': failed,
      'Total checks': passed + failed,
      'Overall result': failed === 0 ? 'PASS' : 'FAIL',
    });

    process.exitCode = failed === 0 ? 0 : 1;
  });
