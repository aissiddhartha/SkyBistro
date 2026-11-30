require('dotenv').config();
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { pool } = require('../src/db');

async function setPassword(username, password) {
  const hash = await bcrypt.hash(password, 10);

  const role = username === 'admin' ? 'admin' : 'customer';
  const name = username === 'admin' ? 'Administrator' : 'Demo Customer';

  await pool.query(
    `INSERT INTO users (username, password_hash, name, role)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (LOWER(username))
     DO UPDATE SET password_hash = EXCLUDED.password_hash`,
    [username, hash, name, role]
  );
}

(async () => {
  try {
    await pool.query(
      fs.readFileSync(path.join(__dirname, '../db/schema.sql'), 'utf8')
    );

    await pool.query(
      fs.readFileSync(path.join(__dirname, '../db/seed.sql'), 'utf8')
    );

    if (process.env.ADMIN_PASSWORD)
      await setPassword('admin', process.env.ADMIN_PASSWORD);

    if (process.env.DEMO_PASSWORD)
      await setPassword('demo', process.env.DEMO_PASSWORD);

    console.log('Database is ready.');
  } catch (err) {
    console.error('DB init failed:', err.message || err.code || err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();