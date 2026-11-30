const crypto = require('crypto');

const ALGORITHM = 'aes-256-gcm';
const PREFIX = 'enc:v1:';

function getKey() {
  const key = process.env.ENCRYPTION_KEY;

  if (!key || !/^[a-fA-F0-9]{64}$/.test(key)) {
    throw new Error(
      'ENCRYPTION_KEY must contain 64 hexadecimal characters.'
    );
  }

  return Buffer.from(key, 'hex');
}

function encrypt(value) {
  if (typeof value !== 'string') {
    throw new Error('Encryption requires a string.');
  }

  const key = getKey();
  const iv = crypto.randomBytes(12);

  const cipher = crypto.createCipheriv(
    ALGORITHM,
    key,
    iv
  );

  const encrypted = Buffer.concat([
    cipher.update(value, 'utf8'),
    cipher.final()
  ]);

  const authTag = cipher.getAuthTag();

  return PREFIX + [
    iv.toString('hex'),
    authTag.toString('hex'),
    encrypted.toString('hex')
  ].join(':');
}

function decrypt(value) {
  if (typeof value !== 'string' || !value.startsWith(PREFIX)) {
    throw new Error('Invalid encrypted data.');
  }

  const parts = value.slice(PREFIX.length).split(':');

  if (
    parts.length !== 3 ||
    !/^[a-fA-F0-9]{24}$/.test(parts[0]) ||
    !/^[a-fA-F0-9]{32}$/.test(parts[1]) ||
    !/^(?:[a-fA-F0-9]{2})*$/.test(parts[2])
  ) {
    throw new Error('Invalid encrypted data format.');
  }

  const [ivHex, tagHex, encryptedHex] = parts;

  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    getKey(),
    Buffer.from(ivHex, 'hex')
  );

  decipher.setAuthTag(
    Buffer.from(tagHex, 'hex')
  );

  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedHex, 'hex')),
    decipher.final()
  ]);

  return decrypted.toString('utf8');
}

function isEncrypted(value) {
  return typeof value === 'string' &&
    value.startsWith(PREFIX);
}

module.exports = {
  encrypt,
  decrypt,
  isEncrypted,
  getKey
};