import { FieldValue } from 'firebase-admin/firestore';
import { requireAdmin, db } from './_auth.js';
import { decryptRecord } from './_decrypt.js';
import { encrypt } from './_crypto.js';

const ENUM = {
  status: ['new', 'in_progress', 'closed'],
  department: ['red_team', 'grc', 'hardware', 'antivirus', 'general'],
  category: ['', 'lead', 'support', 'partnership', 'spam', 'other'],
  priority: ['low', 'normal', 'high'],
};
const ID = /^[0-9a-f-]{36}$/;
const ts = (v) => (v && v.toMillis ? v.toMillis() : null);

function cleanIds(v) {
  if (!Array.isArray(v) || !v.length || v.length > 50) return null;
  return v.every((x) => typeof x === 'string' && ID.test(x)) ? v : null;
}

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
        let notes = '';
        if (r.notes) { try { notes = decryptRecord(d.id + ':notes', r.notes).text || ''; } catch { notes = ''; } }
        return {
          id: d.id,
          status: r.status === 'handled' ? 'closed' : r.status,
          department: r.department || null,
          category: r.category || '',
          priority: r.priority || 'normal',
          createdAt: ts(r.createdAt),
          closedAt: ts(r.closedAt),
          notes,
          data,
          error,
        };
      });
      return res.status(200).json({ items });
    }

    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const b = req.body || {};
    const ids = cleanIds(b.ids);
    if (!ids) return res.status(400).json({ error: 'Bad ids' });
    const batch = db().batch();

    if (b.action === 'delete') {
      ids.forEach((id) => batch.delete(col.doc(id)));
      await batch.commit();
      return res.status(200).json({ ok: true });
    }

    if (b.action === 'update') {
      const p = b.patch && typeof b.patch === 'object' ? b.patch : {};
      const upd = {};
      for (const k of Object.keys(ENUM)) {
        if (k in p) {
          if (!ENUM[k].includes(p[k])) return res.status(400).json({ error: 'Bad ' + k });
          upd[k] = p[k];
        }
      }
      if ('status' in upd) upd.closedAt = upd.status === 'closed' ? FieldValue.serverTimestamp() : FieldValue.delete();
      if ('notes' in p) {
        if (typeof p.notes !== 'string' || p.notes.length > 2000 || ids.length !== 1) return res.status(400).json({ error: 'Bad notes' });
        const text = p.notes.trim();
        upd.notes = text ? encrypt({ text }, ids[0] + ':notes', process.env.ENCRYPTION_PUBLIC_KEY) : FieldValue.delete();
      }
      if (!Object.keys(upd).length) return res.status(400).json({ error: 'Nothing to update' });
      upd.updatedAt = FieldValue.serverTimestamp();
      ids.forEach((id) => batch.update(col.doc(id), upd));
      await batch.commit();
      return res.status(200).json({ ok: true });
    }
    return res.status(400).json({ error: 'Bad action' });
  } catch (e) {
    console.error('messages error:', e && e.message);
    return res.status(500).json({ error: 'Server error' });
  }
}