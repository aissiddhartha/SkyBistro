const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { pool } = require('./db');
const { sign, optionalAuth, requireAuth, requireAdmin } = require('./auth');
const v = require('./validate');
const { encrypt, decrypt } = require('./encryption');

const router = express.Router();

const ORDER_STATUSES = ['Pending', 'Preparing', 'Ready', 'Completed', 'Cancelled'];
const RES_STATUSES = ['Pending', 'Accepted', 'Rejected', 'Cancelled'];
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10); // keeps login timing similar for unknown users

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again in a few minutes.' },
});

const toId = (value) => v.integer(value, 'ID', { min: 1, max: 2147483647 });

/* ------------------------------ AUTH ------------------------------ */
router.post('/register', authLimiter, async (req, res) => {
  const username = v.username(req.body.username);
  const password = v.password(req.body.password);
  const name = v.text(req.body.name, 'Full name', { max: 80 });
  const hash = await bcrypt.hash(password, 10);
  try {
    const { rows } = await pool.query(
      `INSERT INTO users (username, password_hash, name, role) VALUES ($1, $2, $3, 'customer')
       RETURNING id, name, role`,
      [username, hash, name]
    );
    res.status(201).json({ message: 'Registration successful! Please log in.', user: rows[0] });
  } catch (err) {
    if (err.code === '23505') throw new v.HttpError(409, 'That username is already taken.');
    throw err;
  }
});

router.post('/login', authLimiter, async (req, res) => {
  const username = v.text(req.body.username, 'Username', { max: 30 });
  const password = v.text(req.body.password, 'Password', { max: 72 });
  const { rows } = await pool.query(
    'SELECT id, name, role, password_hash FROM users WHERE LOWER(username) = LOWER($1)',
    [username]
  );
  const user = rows[0];
  const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !ok) throw new v.HttpError(401, 'Invalid username or password.');
  const publicUser = { id: user.id, name: user.name, role: user.role };
  res.json({ message: 'Login successful', token: sign(publicUser), user: publicUser });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: { id: req.user.sub, name: req.user.name, role: req.user.role } });
});

/* ------------------------------ MENU ------------------------------ */
router.get('/menu', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT id, name, category, price, description, available FROM menu_items
     ORDER BY category, name`
  );
  res.json(rows);
});

function menuBody(body) {
  return {
    name: v.text(body.name, 'Name', { max: 80 }),
    category: v.text(body.category, 'Category', { max: 30 }),
    price: v.money(body.price, 'Price'),
    description: v.text(body.description, 'Description', { max: 300, optional: true }),
    available: body.available === undefined ? true : Boolean(body.available),
  };
}

router.post('/menu', requireAdmin, async (req, res) => {
  const m = menuBody(req.body);
  const { rows } = await pool.query(
    `INSERT INTO menu_items (name, category, price, description, available)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [m.name, m.category, m.price, m.description, m.available]
  );
  res.status(201).json({ id: rows[0].id, message: 'Menu item added.' });
});

router.put('/menu/:id', requireAdmin, async (req, res) => {
  const id = toId(req.params.id);
  const m = menuBody(req.body);
  const { rowCount } = await pool.query(
    `UPDATE menu_items SET name=$1, category=$2, price=$3, description=$4, available=$5 WHERE id=$6`,
    [m.name, m.category, m.price, m.description, m.available, id]
  );
  if (!rowCount) throw new v.HttpError(404, 'Menu item not found.');
  res.json({ message: 'Menu item updated.' });
});

router.delete('/menu/:id', requireAdmin, async (req, res) => {
  const { rowCount } = await pool.query('DELETE FROM menu_items WHERE id = $1', [toId(req.params.id)]);
  if (!rowCount) throw new v.HttpError(404, 'Menu item not found.');
  res.json({ message: 'Menu item deleted.' });
});

/* ----------------------------- ORDERS ----------------------------- */
const ORDER_SELECT = `
  SELECT o.id, o.user_id AS "userId", o.customer_name AS "customerName", o.notes,
         o.total, o.status, o.created_at AS "createdAt",
         COALESCE(json_agg(json_build_object('name', oi.name, 'qty', oi.quantity, 'price', oi.unit_price)
                  ORDER BY oi.id) FILTER (WHERE oi.id IS NOT NULL), '[]') AS items
  FROM orders o LEFT JOIN order_items oi ON oi.order_id = o.id`;

// Guests may order; the price is always calculated on the server from the menu table.
router.post('/orders', requireAuth, async (req, res) => {
  const customerName = v.text(req.body.customerName || req.user.name, 'Name', { max: 80 });
  const notes = v.text(req.body.notes, 'Notes', { max: 300, optional: true });
  const items = req.body.items;
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) v.text(null, 'At least one item');

  const wanted = new Map();
  for (const it of items) {
    const id = toId(it && it.id);
    const qty = v.integer(it && it.qty, 'Quantity', { min: 1, max: 20 });
    wanted.set(id, Math.min((wanted.get(id) || 0) + qty, 20));
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: menu } = await client.query(
      'SELECT id, name, price FROM menu_items WHERE id = ANY($1::int[]) AND available',
      [[...wanted.keys()]]
    );
    if (menu.length !== wanted.size) throw new v.HttpError(400, 'One or more items are no longer available.');
    const total = menu.reduce((sum, m) => sum + Math.round(m.price * 100) * wanted.get(m.id), 0) / 100;

    const { rows } = await client.query(
      `INSERT INTO orders (user_id, customer_name, notes, total) VALUES ($1, $2, $3, $4) RETURNING id`,
      [req.user ? req.user.sub : null, customerName, notes, total]
    );
    for (const m of menu) {
      await client.query(
        `INSERT INTO order_items (order_id, menu_item_id, name, unit_price, quantity) VALUES ($1,$2,$3,$4,$5)`,
        [rows[0].id, m.id, m.name, m.price, wanted.get(m.id)]
      );
    }
    await client.query('COMMIT');
    res.status(201).json({ id: rows[0].id, total, message: 'Order placed successfully!' });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
});

// Staff see every order; customers see only their own.
router.get('/orders', requireAuth, async (req, res) => {
  const userId = req.user.role === 'admin' ? null : req.user.sub;
  const { rows } = await pool.query(
    `${ORDER_SELECT} WHERE ($1::int IS NULL OR o.user_id = $1) GROUP BY o.id ORDER BY o.created_at DESC LIMIT 200`,
    [userId]
  );
  res.json(rows);
});

router.patch('/orders/:id', requireAdmin, async (req, res) => {
  const status = v.oneOf(req.body.status, 'Status', ORDER_STATUSES);
  const { rowCount } = await pool.query('UPDATE orders SET status = $1 WHERE id = $2', [status, toId(req.params.id)]);
  if (!rowCount) throw new v.HttpError(404, 'Order not found.');
  res.json({ message: 'Order status updated.' });
});

router.patch('/orders/:id/cancel', requireAuth, async (req, res) => {
  const { rowCount } = await pool.query(
    `UPDATE orders SET status = 'Cancelled' WHERE id = $1 AND user_id = $2 AND status = 'Pending'`,
    [toId(req.params.id), req.user.sub]
  );
  if (!rowCount) throw new v.HttpError(400, 'Only your own pending orders can be cancelled.');
  res.json({ message: 'Order cancelled.' });
});

/* --------------------------- RESERVATIONS --------------------------- */
const RES_SELECT = `
  SELECT id, user_id AS "userId", customer_name AS "customerName", email,
         to_char(res_date, 'YYYY-MM-DD') AS date, to_char(res_time, 'HH24:MI') AS time,
         to_char(end_time, 'HH24:MI') AS "endTime", table_no AS "tableNo",
         guests, status, notes, created_at AS "createdAt"
  FROM reservations`;

const toMinutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

// A table is taken from the start time up to (but not including) the end time, so a booking
// 14:00-16:00 blocks 14:00 to 15:59 and the next guest can start at exactly 16:00.
// Cancelled and rejected bookings free the table again.
async function findClash(db, { date, tableNo, start, end, ignoreId = 0 }) {
  const { rows } = await db.query(
    `SELECT to_char(res_time, 'HH24:MI') AS s, to_char(end_time, 'HH24:MI') AS e
     FROM reservations
     WHERE res_date = $1 AND table_no = $2 AND id <> $5
       AND status IN ('Pending', 'Accepted')
       AND res_time < $4::time AND end_time > $3::time
     LIMIT 1`,
    [date, tableNo, start, end, ignoreId]
  );
  return rows[0];
}

const clashMessage = (tableNo, c) =>
  `Table ${tableNo} is already booked from ${c.s} to ${c.e} on that date. Please choose another table or time.`;

// Public: which slots are taken on a date (no personal details), used by the booking form.
router.get('/reservations/booked', async (req, res) => {
  const date = v.futureDate(req.query.date);
  const { rows } = await pool.query(
    `SELECT table_no AS "tableNo", to_char(res_time, 'HH24:MI') AS start, to_char(end_time, 'HH24:MI') AS "end"
     FROM reservations
     WHERE res_date = $1 AND table_no IS NOT NULL AND status IN ('Pending', 'Accepted')
     ORDER BY table_no, res_time`,
    [date]
  );
  res.json(rows);
});

router.post('/reservations', optionalAuth, async (req, res) => {
  const data = {
    name: v.text(req.body.customerName || req.user?.name, 'Name', { max: 80 }),
    email: v.email(req.body.email),
    date: v.futureDate(req.body.date),
    start: v.timeOfDay(req.body.time),
    end: v.timeOfDay(req.body.endTime),
    tableNo: v.integer(req.body.tableNo, 'Table', { min: 1, max: 10 }),
    guests: v.integer(req.body.guests, 'Guests', { min: 1, max: 20 }),
  };
  const minutes = toMinutes(data.end) - toMinutes(data.start);
  if (minutes <= 0) throw new v.HttpError(400, 'The "Until" time must be after the start time.');
  if (minutes < 30 || minutes > 240) throw new v.HttpError(400, 'A booking must be between 30 minutes and 4 hours.');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Serialise bookings for the same table and date so two people cannot grab the same slot at once.
    const dayKey = Math.floor(Date.parse(`${data.date}T00:00:00Z`) / 86400000);
    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [dayKey, data.tableNo]);
    const clash = await findClash(client, data);
    if (clash) throw new v.HttpError(409, clashMessage(data.tableNo, clash));
    const { rows } = await client.query(
      `INSERT INTO reservations (user_id, customer_name, email, res_date, res_time, end_time, table_no, guests)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [req.user ? req.user.sub : null, data.name, encrypt(data.email), data.date, data.start, data.end, data.tableNo, data.guests]
    );
    await client.query('COMMIT');
    res.status(201).json({ id: rows[0].id, message: `Table ${data.tableNo} requested! Staff will confirm shortly.` });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
});

router.get('/reservations', requireAuth, async (req, res) => {
  const userId = req.user.role === 'admin'
    ? null
    : req.user.sub;

  const { rows } = await pool.query(
    `${RES_SELECT}
     WHERE ($1::int IS NULL OR user_id = $1)
     ORDER BY res_date DESC, res_time DESC
     LIMIT 200`,
    [userId]
  );

  const reservations = rows.map((reservation) => ({
    ...reservation,
    email: decrypt(reservation.email)
  }));

  res.json(reservations);
});

router.patch('/reservations/:id', requireAdmin, async (req, res) => {
  const id = toId(req.params.id);
  const status = v.oneOf(req.body.status, 'Status', RES_STATUSES);
  const notes = v.text(req.body.notes, 'Notes', { max: 300, optional: true });
  // Re-accepting a rejected/cancelled booking must not double-book the table.
  if (status === 'Pending' || status === 'Accepted') {
    const { rows } = await pool.query(
      `SELECT to_char(res_date, 'YYYY-MM-DD') AS date, table_no AS "tableNo",
              to_char(res_time, 'HH24:MI') AS start, to_char(end_time, 'HH24:MI') AS "end"
       FROM reservations WHERE id = $1`,
      [id]
    );
    const r = rows[0];
    if (r && r.tableNo && r.end) {
      const clash = await findClash(pool, { date: r.date, tableNo: r.tableNo, start: r.start, end: r.end, ignoreId: id });
      if (clash) throw new v.HttpError(409, clashMessage(r.tableNo, clash));
    }
  }
  const { rowCount } = await pool.query('UPDATE reservations SET status = $1, notes = $2 WHERE id = $3', [status, notes, id]);
  if (!rowCount) throw new v.HttpError(404, 'Reservation not found.');
  res.json({ message: 'Reservation updated.' });
});

router.patch('/reservations/:id/cancel', requireAuth, async (req, res) => {
  const { rowCount } = await pool.query(
    `UPDATE reservations SET status = 'Cancelled'
     WHERE id = $1 AND user_id = $2 AND status IN ('Pending', 'Accepted')`,
    [toId(req.params.id), req.user.sub]
  );
  if (!rowCount) throw new v.HttpError(400, 'Only your own active reservations can be cancelled.');
  res.json({ message: 'Reservation cancelled.' });
});

/* ------------------------------ ADMIN ------------------------------ */
router.get('/admin/stats', requireAdmin, async (req, res) => {
  const { rows } = await pool.query(`
    SELECT
      (SELECT COUNT(*) FROM orders)::int                                   AS orders,
      (SELECT COUNT(*) FROM orders WHERE status = 'Pending')::int          AS "pendingOrders",
      (SELECT COALESCE(SUM(total), 0) FROM orders WHERE status <> 'Cancelled') AS revenue,
      (SELECT COUNT(*) FROM reservations WHERE status = 'Pending')::int    AS "pendingReservations",
      (SELECT COUNT(*) FROM users WHERE role = 'customer')::int            AS customers,
      (SELECT COUNT(*) FROM menu_items)::int                               AS "menuItems"`);
  res.json(rows[0]);
});

module.exports = router;