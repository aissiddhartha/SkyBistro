const fs = require('fs');
const { Pool, types } = require('pg');

// Convert PostgreSQL NUMERIC values to JavaScript numbers.
types.setTypeParser(1700, (v) => parseFloat(v));

// Database connection pool configuration.
const poolMax = Number(process.env.DB_POOL_MAX || '10');

if (!Number.isInteger(poolMax) || poolMax < 1 || poolMax > 100) {
  throw new Error('DB_POOL_MAX must be an integer between 1 and 100.');
}

// Enable verified TLS for cloud database connections.
const sslEnabled = process.env.DB_SSL === 'true';

let ssl;

if (sslEnabled) {
  ssl = {
    rejectUnauthorized: true,
  };

  // Support a trusted CA certificate supplied by the cloud provider.
  if (process.env.DB_CA_CERT_PATH) {
    ssl.ca = fs.readFileSync(
      process.env.DB_CA_CERT_PATH,
      'utf8'
    );
  }

  // Prevent connection-string SSL settings from overriding TLS configuration.
  if (process.env.DATABASE_URL) {
    const databaseUrl = new URL(process.env.DATABASE_URL);

    const sslParameters = [
      'sslmode',
      'sslcert',
      'sslkey',
      'sslrootcert',
      'ssl',
    ];

    if (sslParameters.some((key) => databaseUrl.searchParams.has(key))) {
      throw new Error(
        'Remove SSL parameters from DATABASE_URL and use DB_SSL and DB_CA_CERT_PATH.'
      );
    }
  }
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl,
  max: poolMax,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

// Avoid exposing database connection details in error logs.
pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', {
    code: err.code || 'UNKNOWN',
    type: err.name,
  });
});

module.exports = { pool };
