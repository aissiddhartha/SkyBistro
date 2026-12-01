require('dotenv').config();

const path = require('path');
const os = require('os');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');

const { pool } = require('./src/db');
const routes = require('./src/routes');
const { HttpError } = require('./src/validate');
const { getKey } = require('./src/encryption');

const app = express();
const PORT = process.env.PORT || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const LOAD_TEST_ENABLED = process.env.ENABLE_LOAD_TEST === 'true';
const LOAD_TEST_TOKEN = process.env.LOAD_TEST_TOKEN || '';

// Validate encryption configuration before accepting requests.
getKey();

if (IS_PRODUCTION) {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('A strong JWT_SECRET is required in production.');
  }

  if (LOAD_TEST_ENABLED && LOAD_TEST_TOKEN.length < 32) {
    throw new Error('A strong LOAD_TEST_TOKEN is required.');
  }
}

// Unique identifier for each running application process.
const instanceSource = [
  process.env.WEBSITE_INSTANCE_ID ||
    process.env.HOSTNAME ||
    os.hostname(),
  process.pid,
  crypto.randomUUID()
].join(':');

const INSTANCE_ID = crypto
  .createHash('sha256')
  .update(instanceSource)
  .digest('hex')
  .slice(0, 16);

app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false);

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      'upgrade-insecure-requests': null
    }
  }
}));

if (process.env.CORS_ORIGIN) {
  app.use(cors({
    origin: process.env.CORS_ORIGIN
      .split(',')
      .map((s) => s.trim())
  }));
}

app.use(express.json({ limit: '100kb' }));

// Attach an instance identifier to API responses.
app.use('/api', (req, res, next) => {
  res.setHeader('X-Instance-ID', INSTANCE_ID);
  next();
});

// Application and database health check.
app.get('/api/health', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  try {
    await pool.query('SELECT 1');

    res.json({
      status: 'ok',
      database: 'up',
      instance: INSTANCE_ID
    });
  } catch {
    res.status(503).json({
      status: 'degraded',
      database: 'down',
      instance: INSTANCE_ID
    });
  }
});

// Lightweight instance identification endpoint.
app.get('/api/instance', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  res.json({
    instance: INSTANCE_ID,
    status: 'running'
  });
});

// Protected CPU load endpoint for scaling demonstrations.
if (LOAD_TEST_ENABLED) {
  app.post('/api/load', (req, res) => {
    const suppliedToken = req.get('X-Load-Test-Token') || '';

    const expected = Buffer.from(LOAD_TEST_TOKEN);
    const supplied = Buffer.from(suppliedToken);

    if (
      !expected.length ||
      expected.length !== supplied.length ||
      !crypto.timingSafeEqual(expected, supplied)
    ) {
      return res.status(403).json({
        error: 'Load testing is not authorised.'
      });
    }

    const requestedMs = Number.parseInt(req.query.ms, 10);

    const ms = Math.min(
      Math.max(Number.isFinite(requestedMs) ? requestedMs : 100, 10),
      500
    );

    const end = Date.now() + ms;
    let x = 0;

    while (Date.now() < end) {
      x += Math.sqrt(Math.random());
    }

    res.setHeader('Cache-Control', 'no-store');

    res.json({
      instance: INSTANCE_ID,
      burnedMs: ms
    });
  });
}

// General API rate limiting.
app.use('/api', rateLimit({
  windowMs: 60 * 1000,
  limit: 600,
  standardHeaders: true,
  legacyHeaders: false
}));

app.use('/api', routes);

app.use('/api', (req, res) => {
  res.status(404).json({
    error: 'Not found.'
  });
});

app.use(express.static(path.join(__dirname, 'public')));

// Central error handler.
app.use((err, req, res, next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({
      error: err.message
    });
  }

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: 'Invalid JSON.'
    });
  }

  console.error({
    event: 'application_error',
    instance: INSTANCE_ID,
    type: err.name,
    code: err.code || 'INTERNAL_ERROR'
  });

  res.status(500).json({
    error: 'Something went wrong. Please try again.'
  });
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`SkyBistro listening on port ${PORT}`);
  console.log(`Application instance: ${INSTANCE_ID}`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`Load testing: ${LOAD_TEST_ENABLED ? 'enabled' : 'disabled'}`);
});

// Graceful shutdown during deployments and scale-in.
let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;

  console.log(`${signal} received, shutting down...`);

  server.close(async () => {
    try {
      await pool.end();
      process.exit(0);
    } catch {
      process.exit(1);
    }
  });

  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
