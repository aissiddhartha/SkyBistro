require('dotenv').config();
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { pool } = require('./src/db');
const routes = require('./src/routes');
const { HttpError } = require('./src/validate');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('trust proxy', 1); // behind Azure / Cloud Run / Render load balancers
app.use(helmet({ contentSecurityPolicy: { useDefaults: true, directives: { 'upgrade-insecure-requests': null } } }));
if (process.env.CORS_ORIGIN) {
  app.use(cors({ origin: process.env.CORS_ORIGIN.split(',').map((s) => s.trim()) }));
}
app.use(express.json({ limit: '100kb' }));

// Health and scaling-demo endpoints (kept outside the rate limiter on purpose)
app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'up' });
  } catch {
    res.status(503).json({ status: 'degraded', database: 'down' });
  }
});

// Scaling-demo endpoints, OFF unless ENABLE_LOAD_TEST=true (set it only while recording the scaling demo).
// /api/instance shows which instance answered; /api/load burns CPU for a moment so autoscaling has something to react to.
if (process.env.ENABLE_LOAD_TEST === 'true') {
  const os = require('os');
  const instanceId = () => process.env.WEBSITE_INSTANCE_ID || process.env.K_REVISION || os.hostname();
  app.get('/api/instance', (req, res) => res.json({ instance: os.hostname(), id: String(instanceId()).slice(0, 12) }));
  app.get('/api/load', (req, res) => {
    const ms = Math.min(Math.max(parseInt(req.query.ms, 10) || 200, 10), 2000);
    const end = Date.now() + ms;
    let x = 0;
    while (Date.now() < end) x += Math.sqrt(Math.random());
    res.json({ instance: os.hostname(), burnedMs: ms });
  });
}

app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 600, standardHeaders: true, legacyHeaders: false }));
app.use('/api', routes);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

app.use(express.static(path.join(__dirname, 'public')));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

const server = app.listen(PORT, '0.0.0.0', () => console.log(`SkyBistro listening on port ${PORT}`));

// Graceful shutdown so scale-in events do not drop in-flight requests
function shutdown(signal) {
  console.log(`${signal} received, shutting down...`);
  server.close(() => pool.end().finally(() => process.exit(0)));
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));