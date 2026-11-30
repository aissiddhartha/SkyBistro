/* SkyBistro frontend. No inline handlers (works with a strict Content-Security-Policy);
   all text from the server is escaped before it is put in the page. */
'use strict';

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => `$${Number(n).toFixed(2)}`;
const fmtDate = (iso) => new Date(iso).toLocaleString('en-NZ', { dateStyle: 'medium', timeStyle: 'short' });
const EMOJI = { Starters: '🥗', Mains: '🍽️', Desserts: '🍰', Beverages: '🍷' };
const TABS = ['menu', 'reserve', 'dashboard', 'auth', 'admin'];
const ADMIN_TABS = ['overview', 'menu', 'orders', 'reservations'];

const store = {
  get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
  set(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* storage blocked */ } },
  del(key) { try { localStorage.removeItem(key); } catch { /* storage blocked */ } },
};
// An order placed before logging in is kept here until the customer has logged in.
const pending = {
  get() { try { return JSON.parse(sessionStorage.getItem('skybistro_pending_order')); } catch { return null; } },
  set(val) { try { sessionStorage.setItem('skybistro_pending_order', JSON.stringify(val)); } catch { /* storage blocked */ } },
  del() { try { sessionStorage.removeItem('skybistro_pending_order'); } catch { /* storage blocked */ } },
};

let token = store.get('skybistro_token');
let user = store.get('skybistro_user');
let menu = [];
let adminMenu = [];
let bookedSlots = [];
let category = 'All';
let registering = false;
const cart = new Map(); // menu item id -> quantity

/* ---------- helpers ---------- */
function toast(message, type = 'ok') {
  const el = document.createElement('div');
  el.className = `toast${type === 'error' ? ' error' : ''}`;
  el.textContent = message;
  $('toast-area').appendChild(el);
  setTimeout(() => el.remove(), 4500);
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    if (res.status === 401 && token && path !== '/login') { logout(true); }
    const err = new Error((data && data.error) || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// Run an async handler and show any error as a toast instead of failing silently.
const safe = (fn) => async (...args) => {
  try { await fn(...args); } catch (err) { toast(err.message, 'error'); }
};

const badge = (status) => `<span class="badge badge-${esc(status.toLowerCase())}">${esc(status)}</span>`;
const slotText = (r) => (r.endTime ? `${r.time}–${r.endTime}` : r.time);
const tableText = (r) => (r.tableNo ? `Table ${r.tableNo}` : '—');

/* ---------- navigation (the page is kept in the URL, e.g. #reserve or #admin/orders) ---------- */
function updateNav() {
  const loggedIn = Boolean(user);
  $('nav-auth').hidden = loggedIn;
  $('nav-logout').hidden = !loggedIn;
  $('nav-admin').hidden = !(loggedIn && user.role === 'admin');
  $('nav-dashboard').hidden = !(loggedIn && user.role !== 'admin');
  $('order-hint').hidden = loggedIn;
  $('user-chip').hidden = !loggedIn;
  if (loggedIn) {
    const isAdmin = user.role === 'admin';
    $('user-chip').classList.toggle('is-admin', isAdmin);
    $('user-avatar').textContent = (user.name || user.username || '?').trim().charAt(0).toUpperCase();
    $('user-name').textContent = user.name || user.username;
    $('user-role').textContent = isAdmin ? 'Admin' : 'Customer';
  }
  if (loggedIn) {
    $('order-name').value ||= user.name;
    $('res-name').value ||= user.name;
  }
}

// Change the page: updates the URL, which triggers route().
function go(target) {
  if (location.hash === `#${target}`) route();
  else location.hash = target;
}

// Show whatever page the URL asks for (also runs on refresh and on Back/Forward).
function route() {
  const [tabRaw, sub] = location.hash.slice(1).split('/');
  let tab = TABS.includes(tabRaw) ? tabRaw : 'menu';
  if (tab === 'dashboard' && !user) tab = 'auth';
  if (tab === 'dashboard' && user.role === 'admin') tab = 'admin';
  if (tab === 'admin' && !(user && user.role === 'admin')) tab = user ? 'menu' : 'auth';
  if (tab === 'auth' && user) tab = 'menu';
  const wanted = tab === 'admin' ? `admin${sub && ADMIN_TABS.includes(sub) ? `/${sub}` : ''}` : tab;
  if (location.hash.slice(1) !== wanted && !(wanted === 'menu' && !location.hash)) {
    history.replaceState(null, '', `#${wanted}`); // redirected (e.g. not logged in)
  }
  showTab(tab, sub);
}

function showTab(name, sub) {
  document.querySelectorAll('.tab-content').forEach((el) => el.classList.toggle('active', el.id === `tab-${name}`));
  document.querySelectorAll('#main-nav [data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  if (name === 'menu') safe(loadMenu)();
  if (name === 'reserve') prepareReservationForm();
  if (name === 'dashboard') safe(loadDashboard)();
  if (name === 'auth') $('auth-note').hidden = !pending.get();
  if (name === 'admin') showAdminTab(ADMIN_TABS.includes(sub) ? sub : 'overview');
}

function showAdminTab(name) {
  document.querySelectorAll('.admin-sub-content').forEach((el) => el.classList.toggle('active', el.id === `admin-${name}`));
  document.querySelectorAll('[data-admin-tab]').forEach((b) => b.classList.toggle('active', b.dataset.adminTab === name));
  const loaders = { overview: loadStats, menu: loadAdminMenu, orders: loadAdminOrders, reservations: loadAdminReservations };
  safe(loaders[name])();
}

/* ---------- auth ---------- */
function toggleAuth() {
  registering = !registering;
  $('auth-title').textContent = registering ? 'Create account' : 'Login';
  $('auth-submit').textContent = registering ? 'Register' : 'Login';
  $('group-name').hidden = !registering;
  $('pw-hint').hidden = !registering;
  $('auth-name').required = registering;
  $('auth-password').autocomplete = registering ? 'new-password' : 'current-password';
  $('auth-toggle-text').textContent = registering ? 'Already registered?' : 'New here?';
  $('auth-password').minLength = registering ? 8 : 0;
  $('auth-toggle-link').textContent = registering ? 'Login' : 'Create an account';
}

async function handleAuth(e) {
  e.preventDefault();
  const username = $('auth-username').value.trim();
  const password = $('auth-password').value;
  if (registering) {
    const result = await api('/register', { method: 'POST', body: { username, password, name: $('auth-name').value } });
    toast(result.message);
    toggleAuth();
    $('auth-password').value = '';
    return;
  }
  const result = await api('/login', { method: 'POST', body: { username, password } });
  token = result.token;
  user = result.user;
  store.set('skybistro_token', token);
  store.set('skybistro_user', user);
  $('auth-form').reset();
  updateNav();
  toast(`Welcome, ${user.name}!`);
  if (user.role === 'admin') {
    pending.del(); // staff accounts do not place customer orders
    return go('admin');
  }
  if (pending.get()) return placePendingOrder();
  go('menu');
}

function logout(expired = false) {
  token = null;
  user = null;
  store.del('skybistro_token');
  store.del('skybistro_user');
  updateNav();
  go('menu');
  if (expired === true) toast('Your session expired. Please log in again.', 'error');
}

/* ---------- menu & cart ---------- */
async function loadMenu() {
  menu = await api('/menu');
  renderCategories();
  renderMenu();
}

function renderCategories() {
  const cats = ['All', ...new Set(menu.map((m) => m.category))];
  if (!cats.includes(category)) category = 'All';
  $('category-filter').innerHTML = cats
    .map((c) => `<button type="button" class="chip${c === category ? ' active' : ''}" data-category="${esc(c)}">${esc(c)}</button>`)
    .join('');
}

function renderMenu() {
  const items = menu.filter((m) => category === 'All' || m.category === category);
  $('menu-grid').innerHTML = items.length
    ? items.map((m) => `
      <article class="menu-card${m.available ? '' : ' unavailable'}">
        <div>
          <div class="emoji" aria-hidden="true">${EMOJI[m.category] || '⭐'}</div>
          <h3>${esc(m.name)}</h3>
          <p>${esc(m.description)}</p>
        </div>
        <div>
          <div class="price">${money(m.price)}</div>
          ${m.available
            ? `<button class="primary-btn" data-action="add" data-id="${m.id}">Add to order</button>`
            : '<button class="secondary-btn" disabled>Sold out</button>'}
        </div>
      </article>`).join('')
    : '<p class="muted">No dishes in this category.</p>';
  renderCart();
}

function changeQty(id, delta) {
  const next = (cart.get(id) || 0) + delta;
  if (next <= 0) cart.delete(id);
  else cart.set(id, Math.min(next, 20));
  renderCart();
}

function renderCart() {
  // drop anything that disappeared from the menu (only once the menu has loaded)
  if (menu.length) for (const id of [...cart.keys()]) if (!menu.some((m) => m.id === id && m.available)) cart.delete(id);
  let total = 0;
  const rows = [...cart].map(([id, qty]) => {
    const item = menu.find((m) => m.id === id);
    if (!item) return '';
    total += item.price * qty;
    return `<div class="cart-item-row"><span>${esc(item.name)}</span>
      <div class="qty-controls">
        <button type="button" class="qty-btn" data-action="qty" data-id="${id}" data-delta="-1" aria-label="Remove one ${esc(item.name)}">−</button>
        <span>${qty}</span>
        <button type="button" class="qty-btn" data-action="qty" data-id="${id}" data-delta="1" aria-label="Add one ${esc(item.name)}">+</button>
        <strong>${money(item.price * qty)}</strong>
      </div></div>`;
  });
  $('cart-items').innerHTML = rows.length ? rows.join('') : '<p class="muted">Your order is empty.</p>';
  $('cart-total').textContent = total.toFixed(2);
}

function orderPayload() {
  return {
    customerName: $('order-name').value.trim(),
    notes: $('order-notes').value.trim(),
    items: [...cart].map(([id, qty]) => ({ id, qty })),
  };
}

async function submitOrder(e) {
  e.preventDefault();
  if (!cart.size) return toast('Add something to your order first.', 'error');
  if (!user) {
    // Not logged in: keep the order, send the customer to log in, then place it automatically.
    pending.set(orderPayload());
    toast('Please log in or register to place your order. Your order is saved.');
    return go('auth');
  }
  await sendOrder(orderPayload());
}

async function sendOrder(payload) {
  const result = await api('/orders', { method: 'POST', body: payload });
  toast(`${result.message} Total ${money(result.total)}`);
  cart.clear();
  $('order-notes').value = '';
  renderCart();
}

// Runs right after a customer logs in: saves the order made as a guest to their account (staff see it under Orders).
async function placePendingOrder() {
  const payload = pending.get();
  pending.del();
  try {
    await sendOrder({ ...payload, customerName: payload.customerName || user.name });
    go('dashboard');
  } catch (err) {
    toast(`Your order could not be placed: ${err.message}`, 'error');
    go('menu');
  }
}

/* ---------- table booking ---------- */
function prepareReservationForm() {
  if (user) $('res-name').value ||= user.name;
  safe(refreshBooked)();
}

async function refreshBooked() {
  const date = $('res-date').value;
  const tableNo = $('res-table').value;
  const note = $('booked-note');
  if (!date) { note.textContent = 'Choose a date and table to see when it is already booked.'; return; }
  bookedSlots = await api(`/reservations/booked?date=${encodeURIComponent(date)}`);
  if (!tableNo) { note.textContent = 'Now choose a table to see its booked times.'; return; }
  const mine = bookedSlots.filter((b) => String(b.tableNo) === tableNo);
  note.textContent = mine.length
    ? `Table ${tableNo} is already booked: ${mine.map((b) => `${b.start}–${b.end}`).join(', ')}. You can book it before or after those times.`
    : `Table ${tableNo} is free all day on this date.`;
}

async function submitReservation(e) {
  e.preventDefault();
  const result = await api('/reservations', {
    method: 'POST',
    body: {
      customerName: $('res-name').value,
      email: $('res-email').value,
      date: $('res-date').value,
      tableNo: $('res-table').value,
      time: $('res-time').value,
      endTime: $('res-end').value,
      guests: $('res-guests').value,
    },
  });
  toast(result.message);
  $('res-email').value = '';
  if (user) return go('dashboard');
  await refreshBooked();
}

/* ---------- customer dashboard ---------- */
const itemsText = (items) => items.map((i) => `${esc(i.name)} ×${i.qty}`).join(', ');

async function loadDashboard() {
  if (!user) return;
  $('welcome-name').textContent = user.name;
  const [reservations, orders] = await Promise.all([api('/reservations'), api('/orders')]);
  $('my-reservations').innerHTML = reservations.length
    ? reservations.map((r) => `<tr><td>#${r.id}</td><td>${esc(r.date)}</td><td>${esc(slotText(r))}</td><td>${esc(tableText(r))}</td><td>${r.guests}</td>
        <td>${badge(r.status)}</td><td>${esc(r.notes) || '<span class="muted">No notes yet</span>'}</td>
        <td>${['Pending', 'Accepted'].includes(r.status) ? `<button class="danger-btn" data-action="cancel-res" data-id="${r.id}">Cancel</button>` : ''}</td></tr>`).join('')
    : '<tr><td colspan="8" class="muted">No reservations yet.</td></tr>';
  $('my-orders').innerHTML = orders.length
    ? orders.map((o) => `<tr><td>#${o.id}</td><td>${itemsText(o.items)}</td><td>${money(o.total)}</td><td>${badge(o.status)}</td>
        <td>${fmtDate(o.createdAt)}</td>
        <td>${o.status === 'Pending' ? `<button class="danger-btn" data-action="cancel-order" data-id="${o.id}">Cancel</button>` : ''}</td></tr>`).join('')
    : '<tr><td colspan="6" class="muted">No orders yet.</td></tr>';
}

/* ---------- staff portal ---------- */
async function loadStats() {
  const s = await api('/admin/stats');
  const cards = [
    ['Orders', s.orders], ['Pending orders', s.pendingOrders], ['Revenue', money(s.revenue)],
    ['Pending bookings', s.pendingReservations], ['Customers', s.customers], ['Menu items', s.menuItems],
  ];
  $('stat-cards').innerHTML = cards.map(([l, n]) => `<div class="stat"><div class="n">${esc(n)}</div><div class="l">${l}</div></div>`).join('');
}

async function loadAdminMenu() {
  adminMenu = await api('/menu');
  $('admin-menu-body').innerHTML = adminMenu.map((m) => `<tr>
      <td>#${m.id}</td><td><strong>${esc(m.name)}</strong><br><span class="muted small">${esc(m.description)}</span></td>
      <td>${esc(m.category)}</td><td>${money(m.price)}</td><td>${m.available ? 'Yes' : 'No'}</td>
      <td><button class="edit-btn" data-action="edit-menu" data-id="${m.id}">Edit</button>
          <button class="danger-btn" data-action="delete-menu" data-id="${m.id}">Delete</button></td></tr>`).join('');
}

async function saveMenuItem(e) {
  e.preventDefault();
  const id = $('menu-id').value;
  await api(id ? `/menu/${id}` : '/menu', {
    method: id ? 'PUT' : 'POST',
    body: {
      name: $('menu-name').value,
      category: $('menu-category').value,
      price: $('menu-price').value,
      description: $('menu-desc').value,
      available: $('menu-available').checked,
    },
  });
  toast(id ? 'Menu item updated.' : 'Menu item added.');
  resetMenuForm();
  await loadAdminMenu();
}

function editMenu(id) {
  const m = adminMenu.find((x) => x.id === id);
  if (!m) return;
  $('menu-id').value = m.id;
  $('menu-name').value = m.name;
  $('menu-category').value = m.category;
  $('menu-price').value = m.price;
  $('menu-desc').value = m.description;
  $('menu-available').checked = m.available;
  $('menu-form-title').textContent = `Edit dish #${m.id}`;
  $('menu-save').textContent = 'Update dish';
  $('menu-cancel').hidden = false;
  $('menu-name').focus();
}

function resetMenuForm() {
  $('menu-form').reset();
  $('menu-id').value = '';
  $('menu-form-title').textContent = 'Add menu item';
  $('menu-save').textContent = 'Add dish';
  $('menu-cancel').hidden = true;
}

async function loadAdminOrders() {
  const orders = await api('/orders');
  const statuses = ['Pending', 'Preparing', 'Ready', 'Completed', 'Cancelled'];
  $('admin-orders-body').innerHTML = orders.length
    ? orders.map((o) => `<tr><td>#${o.id}</td>
        <td>${esc(o.customerName)}<br><span class="muted small">${fmtDate(o.createdAt)}</span></td>
        <td>${itemsText(o.items)}${o.notes ? `<br><em class="muted small">Note: ${esc(o.notes)}</em>` : ''}</td>
        <td>${money(o.total)}</td><td>${badge(o.status)}</td>
        <td><select data-order-status="${o.id}" aria-label="Status for order ${o.id}">
          ${statuses.map((s) => `<option${s === o.status ? ' selected' : ''}>${s}</option>`).join('')}</select></td></tr>`).join('')
    : '<tr><td colspan="6" class="muted">No orders yet.</td></tr>';
}

async function loadAdminReservations() {
  const list = await api('/reservations');
  $('admin-reservations-body').innerHTML = list.length
    ? list.map((r) => `<tr><td>#${r.id}</td><td>${esc(r.customerName)}</td><td>${esc(r.email)}</td>
        <td>${esc(r.date)} ${esc(slotText(r))}<br><strong>${esc(tableText(r))}</strong></td><td>${r.guests}</td><td>${badge(r.status)}</td>
        <td><input type="text" maxlength="300" id="note-${r.id}" value="${esc(r.notes)}" placeholder="Staff note…" aria-label="Note for reservation ${r.id}">
          <div class="button-row">
            <button class="edit-btn" data-action="res-status" data-id="${r.id}" data-status="Accepted">Accept</button>
            <button class="danger-btn" data-action="res-status" data-id="${r.id}" data-status="Rejected">Reject</button>
            <button class="secondary-btn" data-action="res-status" data-id="${r.id}" data-status="${esc(r.status)}">Save note</button>
          </div></td></tr>`).join('')
    : '<tr><td colspan="7" class="muted">No reservations yet.</td></tr>';
}

/* ---------- events ---------- */
const actions = {
  logout: () => logout(),
  'toggle-auth': toggleAuth,
  add: ({ id }) => changeQty(Number(id), 1),
  qty: ({ id, delta }) => changeQty(Number(id), Number(delta)),
  'cancel-order': async ({ id }) => { await api(`/orders/${id}/cancel`, { method: 'PATCH' }); toast('Order cancelled.'); await loadDashboard(); },
  'cancel-res': async ({ id }) => { await api(`/reservations/${id}/cancel`, { method: 'PATCH' }); toast('Reservation cancelled.'); await loadDashboard(); },
  'edit-menu': ({ id }) => editMenu(Number(id)),
  'menu-cancel': resetMenuForm,
  'delete-menu': async ({ id }) => {
    if (!confirm('Delete this menu item?')) return;
    await api(`/menu/${id}`, { method: 'DELETE' });
    toast('Menu item deleted.');
    await loadAdminMenu();
  },
  'res-status': async ({ id, status }) => {
    await api(`/reservations/${id}`, { method: 'PATCH', body: { status, notes: $(`note-${id}`).value } });
    toast('Reservation updated.');
    await loadAdminReservations();
  },
};

document.addEventListener('click', (e) => {
  if (e.target.closest('#brand')) {
    // Logo: always start again from the home page with a fresh page load.
    e.preventDefault();
    history.replaceState(null, '', location.pathname);
    return location.reload();
  }
  const tab = e.target.closest('[data-tab]');
  if (tab) { e.preventDefault(); return go(tab.dataset.tab); }
  const adminTab = e.target.closest('[data-admin-tab]');
  if (adminTab) return go(`admin/${adminTab.dataset.adminTab}`);
  const chip = e.target.closest('[data-category]');
  if (chip) { category = chip.dataset.category; renderCategories(); return renderMenu(); }
  const el = e.target.closest('[data-action]');
  if (el && actions[el.dataset.action]) {
    e.preventDefault();
    safe(actions[el.dataset.action])(el.dataset);
  }
});

document.addEventListener('change', (e) => {
  const sel = e.target.closest('[data-order-status]');
  if (sel) {
    safe(async () => {
      await api(`/orders/${sel.dataset.orderStatus}`, { method: 'PATCH', body: { status: sel.value } });
      toast('Order status updated.');
      await loadAdminOrders();
    })();
  }
});

$('res-date').addEventListener('change', safe(refreshBooked));
$('res-table').addEventListener('change', safe(refreshBooked));
$('auth-form').addEventListener('submit', safe(handleAuth));
$('order-form').addEventListener('submit', safe(submitOrder));
$('reservation-form').addEventListener('submit', safe(submitReservation));
$('menu-form').addEventListener('submit', safe(saveMenuItem));
window.addEventListener('hashchange', route);

/* ---------- start ---------- */
(function init() {
  const today = new Date();
  $('res-date').min = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  updateNav();
  renderCart();
  route(); // shows the page named in the URL, so a refresh stays on the same page
  if (token) api('/me').catch(() => {}); // clears an expired session
})();