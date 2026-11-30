// Small, dependency-free input validation helpers. Each throws HttpError(400) on bad input.
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const bad = (msg) => {
  throw new HttpError(400, msg);
};

function text(value, label, { min = 1, max = 100, optional = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (optional) return '';
    bad(`${label} is required.`);
  }
  if (typeof value !== 'string') bad(`${label} must be text.`);
  const v = value.trim();
  if (v.length < min) bad(`${label} must be at least ${min} characters.`);
  if (v.length > max) bad(`${label} must be at most ${max} characters.`);
  return v;
}

function integer(value, label, { min, max }) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) bad(`${label} must be a whole number from ${min} to ${max}.`);
  return n;
}

function money(value, label) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0 || n > 10000) bad(`${label} must be a positive amount.`);
  return Math.round(n * 100) / 100;
}

function email(value) {
  const v = text(value, 'Email', { max: 120 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) bad('Please enter a valid email address.');
  return v;
}

function username(value) {
  const v = text(value, 'Username', { min: 3, max: 30 });
  if (!/^[A-Za-z0-9_.-]+$/.test(v)) bad('Username can only contain letters, numbers, dots, dashes and underscores.');
  return v;
}

function password(value) {
  if (typeof value !== 'string' || value.length < 8) bad('Password must be at least 8 characters.');
  if (value.length > 72) bad('Password must be at most 72 characters.');
  return value;
}

function oneOf(value, label, allowed) {
  if (!allowed.includes(value)) bad(`${label} must be one of: ${allowed.join(', ')}.`);
  return value;
}

function futureDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) bad('Please choose a valid date.');
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) bad('Please choose a valid date.');
  const today = new Date();
  const todayStr = new Date(today.getTime() + 14 * 3600 * 1000).toISOString().slice(0, 10); // UTC+14: accept "today" in any timezone
  if (value < todayStr) bad('Reservation date cannot be in the past.');
  return value;
}

function timeOfDay(value) {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) bad('Please choose a valid time.');
  return value;
}

module.exports = { HttpError, text, integer, money, email, username, password, oneOf, futureDate, timeOfDay };
