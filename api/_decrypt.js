import crypto from 'node:crypto';

export function decryptRecord(id, rec) {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(Buffer.from(process.env.ENCRYPTION_PRIVATE_KEY, 'base64'));
  const shared = ecdh.computeSecret(Buffer.from(rec.ephemeralPub, 'base64'));
  const key = Buffer.from(crypto.hkdfSync('sha256', shared, Buffer.from(rec.salt, 'base64'), 'phixon-contact-v1', 32));
  const buf = Buffer.from(rec.ciphertext, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(rec.iv, 'base64'));
  d.setAAD(Buffer.from(id));
  d.setAuthTag(buf.subarray(buf.length - 16));
  const pt = Buffer.concat([d.update(buf.subarray(0, buf.length - 16)), d.final()]);
  return JSON.parse(pt.toString('utf8'));
}