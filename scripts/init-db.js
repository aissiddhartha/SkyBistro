require('dotenv').config();

const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { pool } = require('../src/db');

const {
  encrypt,
  decrypt,
  isEncrypted,
  getKey
} = require('../src/encryption');

async function setPassword(username, password) {
  const hash = await bcrypt.hash(password, 10);

  const role = username === 'admin'
    ? 'admin'
    : 'customer';

  const name = username === 'admin'
    ? 'Restaurant Staff'
    : 'Demo Customer';

  await pool.query(
    `INSERT INTO users
      (username, password_hash, name, role)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (LOWER(username))
     DO UPDATE SET password_hash = EXCLUDED.password_hash`,
    [username, hash, name, role]
  );
}

async function migrateReservationEmails() {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      'SELECT id, email FROM reservations FOR UPDATE'
    );

    let migrated = 0;

    for (const reservation of rows) {
      if (isEncrypted(reservation.email)) {
        // Verify existing ciphertext can still be decrypted.
        decrypt(reservation.email);
        continue;
      }

      await client.query(
        'UPDATE reservations SET email = $1 WHERE id = $2',
        [
          encrypt(reservation.email),
          reservation.id
        ]
      );

      migrated++;
    }

    await client.query('COMMIT');

    console.log(
      `Reservation emails encrypted: ${migrated}`
    );

  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

(async () => {
  try {
    getKey();

    await pool.query(
      fs.readFileSync(
        path.join(__dirname, '../db/schema.sql'),
        'utf8'
      )
    );

    await pool.query(
      fs.readFileSync(
        path.join(__dirname, '../db/seed.sql'),
        'utf8'
      )
    );

    if (process.env.ADMIN_PASSWORD) {
      await setPassword(
        'admin',
        process.env.ADMIN_PASSWORD
      );
    }

    if (process.env.DEMO_PASSWORD) {
      await setPassword(
        'demo',
        process.env.DEMO_PASSWORD
      );
    }

    await migrateReservationEmails();

    console.log('Database is ready.');

  } catch (err) {
    console.error(
      'DB init failed:',
      err.message || err.code || err
    );

    process.exitCode = 1;

  } finally {
    await pool.end();
  }
})();