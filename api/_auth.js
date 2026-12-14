import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

function init() {
  if (!getApps().length) {
    initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  }
}

export function db() {
  init();
  return getFirestore();
}

// Valid Firebase ID token AND the single admin UID. Anything else is rejected.
export async function requireAdmin(req, res) {
  const m = (req.headers.authorization || '').match(/^Bearer (.+)$/);
  if (!m) { res.status(401).json({ error: 'Unauthorized' }); return false; }
  try {
    init();
    const decoded = await getAuth().verifyIdToken(m[1], true);
    if (!process.env.ADMIN_UID || decoded.uid !== process.env.ADMIN_UID) {
      res.status(403).json({ error: 'Forbidden' });
      return false;
    }
    return true;
  } catch {
    res.status(401).json({ error: 'Unauthorized' });
    return false;
  }
}