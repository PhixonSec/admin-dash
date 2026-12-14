import { requireAdmin, db } from './_auth.js';
import { decryptRecord } from './_decrypt.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!(await requireAdmin(req, res))) return;
  const col = db().collection('contacts');
  try {
    if (req.method === 'GET') {
      const snap = await col.orderBy('createdAt', 'desc').limit(200).get();
      const items = snap.docs.map((d) => {
        const r = d.data();
        let data = null;
        let error = false;
        try { data = decryptRecord(d.id, r); } catch { error = true; }
        return {
          id: d.id,
          status: r.status,
          createdAt: r.createdAt && r.createdAt.toMillis ? r.createdAt.toMillis() : null,
          data,
          error,
        };
      });
      return res.status(200).json({ items });
    }
    const id = String((req.body && req.body.id) || '');
    if (!/^[0-9a-f-]{36}$/.test(id)) return res.status(400).json({ error: 'Bad id' });
    if (req.method === 'PATCH') {
      const status = req.body.status;
      if (!['new', 'handled'].includes(status)) return res.status(400).json({ error: 'Bad status' });
      await col.doc(id).update({ status });
      return res.status(200).json({ ok: true });
    }
    if (req.method === 'DELETE') {
      await col.doc(id).delete();
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    console.error('messages error:', e && e.message);
    return res.status(500).json({ error: 'Server error' });
  }
}