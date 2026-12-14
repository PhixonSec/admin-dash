import crypto from 'node:crypto';

// ECDH (P-256) + HKDF-SHA256 + AES-256-GCM. Fresh ephemeral key, salt and IV per record.
// pubB64 = recipient public key, uncompressed point, base64.
export function encrypt(data, id, pubB64) {
  const eph = crypto.createECDH('prime256v1');
  eph.generateKeys();
  const shared = eph.computeSecret(Buffer.from(pubB64, 'base64'));
  const salt = crypto.randomBytes(16);
  const key = Buffer.from(crypto.hkdfSync('sha256', shared, salt, 'phixon-contact-v1', 32));
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from(id)); // binds ciphertext to its record ID
  const ct = Buffer.concat([c.update(JSON.stringify(data), 'utf8'), c.final()]);
  const tag = c.getAuthTag();
  return {
    ephemeralPub: eph.getPublicKey().toString('base64'),
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    ciphertext: Buffer.concat([ct, tag]).toString('base64'),
  };
}