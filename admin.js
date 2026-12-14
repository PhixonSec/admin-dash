import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import { getAuth, setPersistence, browserSessionPersistence, signInWithEmailAndPassword, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import { firebaseConfig } from './firebase-config.js';
import { STATUS, DEPT, CATEGORY, PRIORITY, SERVICES, SIZES, SERVICE_DEPT } from './meta.js';
import { timeBars, hBars, donut } from './charts.js';

const auth = getAuth(initializeApp(firebaseConfig));
const $ = (id) => document.getElementById(id);
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text; // textContent only: messages are untrusted input
  return e;
}
const DAY = 864e5;
const DEFAULTS = { status: 'all', dept: 'all', category: 'all', priority: 'all', service: 'all', size: 'all', q: '', sort: 'new' };
const filters = { ...DEFAULTS };
const checked = new Set();
const drafts = {};
let items = [];
let selected = null;
let tab = 'overview';
let timer = null;

/* ---------- data ---------- */
async function api(method, body) {
  const token = await auth.currentUser.getIdToken();
  const r = await fetch('/api/messages', {
    method,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401 || r.status === 403) { await signOut(auth); throw new Error('Not authorised.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Request failed.');
  return j;
}
const chunk = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };

function norm(it) {
  it.status = STATUS[it.status] ? it.status : 'new';
  it.dept = DEPT[it.department] ? it.department : (it.data && SERVICE_DEPT[it.data.serviceType]) || 'general';
  it.category = CATEGORY[it.category] ? it.category : '';
  it.priority = PRIORITY[it.priority] ? it.priority : 'normal';
  it.notes = it.notes || '';
  return it;
}
function apply(it, patch) {
  Object.keys(patch).forEach((k) => {
    if (k === 'department') it.dept = patch[k];
    else it[k] = patch[k];
  });
  if ('status' in patch) it.closedAt = patch.status === 'closed' ? Date.now() : null;
}
function showErr(m) { $('app-error').textContent = m || ''; }

async function load(quiet) {
  if (!quiet) showErr('');
  try {
    items = (await api('GET')).items.map(norm);
    if (selected && !items.some((i) => i.id === selected)) selected = null;
    [...checked].forEach((id) => { if (!items.some((i) => i.id === id)) checked.delete(id); });
    $('updated').textContent = 'Updated ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    renderAll();
  } catch (e) { if (!quiet) showErr(e.message); }
}

async function update(ids, patch, focusKey) {
  const snaps = ids.map((id) => items.find((x) => x.id === id)).filter(Boolean).map((it) => ({ id: it.id, copy: { ...it } }));
  snaps.forEach((s) => apply(items.find((x) => x.id === s.id), patch));
  renderAll(focusKey);
  try {
    for (const part of chunk(ids, 50)) await api('POST', { action: 'update', ids: part, patch });
    $('updated').textContent = 'Saved ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return true;
  } catch (e) {
    snaps.forEach((s) => Object.assign(items.find((x) => x.id === s.id), s.copy));
    renderAll();
    showErr(e.message);
    return false;
  }
}
async function remove(ids) {
  try {
    for (const part of chunk(ids, 50)) await api('POST', { action: 'delete', ids: part });
    items = items.filter((i) => !ids.includes(i.id));
    ids.forEach((id) => checked.delete(id));
    if (ids.includes(selected)) selected = null;
    renderAll();
  } catch (e) { showErr(e.message); }
}

/* ---------- helpers ---------- */
const fmt = (ms) => (ms ? new Date(ms).toLocaleString() : 'unknown');
const ago = (ms) => { const h = (Date.now() - ms) / 36e5; return h < 1 ? '<1h' : h < 48 ? Math.floor(h) + 'h' : Math.floor(h / 24) + 'd'; };
const label = (it) => (it.error ? 'Could not decrypt' : it.data.name);
const waiting = (it) => it.status === 'new' && it.createdAt && Date.now() - it.createdAt > 2 * DAY;
const dayKey = (d) => d.toLocaleDateString('en-CA');
function hay(it) { return it.data ? [it.data.name, it.data.email, it.data.company, it.data.message, it.notes].join(' ').toLowerCase() : ''; }

function view() {
  const q = filters.q.trim().toLowerCase();
  const r = items.filter((i) =>
    (filters.status === 'all' || i.status === filters.status) &&
    (filters.dept === 'all' || i.dept === filters.dept) &&
    (filters.category === 'all' || i.category === filters.category) &&
    (filters.priority === 'all' || i.priority === filters.priority) &&
    (filters.service === 'all' || (i.data && i.data.serviceType === filters.service)) &&
    (filters.size === 'all' || (i.data && i.data.companySize === filters.size)) &&
    (!q || hay(i).includes(q)));
  const rank = { high: 0, normal: 1, low: 2 };
  if (filters.sort === 'old') r.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  else if (filters.sort === 'priority') r.sort((a, b) => rank[a.priority] - rank[b.priority] || (b.createdAt || 0) - (a.createdAt || 0));
  else r.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return r;
}

/* ---------- navigation ---------- */
function setTab(name) {
  tab = name;
  $('overview-view').hidden = name !== 'overview';
  $('inbox-view').hidden = name !== 'inbox';
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === name));
  history.replaceState(null, '', '#' + name);
}
function go(patch, name) {
  Object.assign(filters, patch);
  syncControls();
  setTab(name);
  renderInbox();
}

/* ---------- overview ---------- */
function renderKpis() {
  const box = $('kpis');
  box.replaceChildren();
  const n = (s) => items.filter((i) => i.status === s).length;
  const closed = items.filter((i) => i.status === 'closed' && i.closedAt && i.createdAt);
  let avg = '—';
  if (closed.length) {
    const h = closed.reduce((a, i) => a + (i.closedAt - i.createdAt), 0) / closed.length / 36e5;
    avg = h < 48 ? h.toFixed(1) + ' h' : (h / 24).toFixed(1) + ' d';
  }
  const wait = items.filter(waiting).length;
  [
    ['Total', items.length, () => go({ ...DEFAULTS }, 'inbox'), ''],
    ['New', n('new'), () => go({ ...DEFAULTS, status: 'new' }, 'inbox'), ''],
    ['In progress', n('in_progress'), () => go({ ...DEFAULTS, status: 'in_progress' }, 'inbox'), ''],
    ['Closed', n('closed'), () => go({ ...DEFAULTS, status: 'closed' }, 'inbox'), ''],
    ['Waiting > 48h', wait, () => go({ ...DEFAULTS, status: 'new', sort: 'old' }, 'inbox'), wait ? ' warn' : ''],
    ['Avg time to close', avg, null, ''],
  ].forEach(([l, v, fn, cls]) => {
    const b = el('button', 'kpi' + cls);
    b.type = 'button';
    b.append(el('div', 'v', String(v)), el('div', 'l', l));
    if (fn) b.addEventListener('click', fn); else b.disabled = true;
    box.append(b);
  });
}

function renderCharts() {
  const days = [];
  const now = new Date();
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    days.push({ key: dayKey(d), label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), n: 0 });
  }
  const idx = {};
  days.forEach((d, i) => { idx[d.key] = i; });
  items.forEach((i) => { if (i.createdAt) { const k = dayKey(new Date(i.createdAt)); if (k in idx) days[idx[k]].n++; } });
  timeBars($('chart-time'), days);

  donut($('chart-status'), Object.keys(STATUS).map((k) => ({ key: k, label: STATUS[k], value: items.filter((i) => i.status === k).length })), {
    active: filters.status !== 'all' ? filters.status : null,
    onPick: (k) => go({ ...DEFAULTS, status: k }, 'inbox'),
  });
  hBars($('chart-service'), SERVICES.map((s) => ({ key: s, label: s, value: items.filter((i) => i.data && i.data.serviceType === s).length })), {
    active: filters.service !== 'all' ? filters.service : null,
    onPick: (k) => go({ ...DEFAULTS, service: k }, 'inbox'),
  });
  hBars($('chart-size'), SIZES.map((s) => ({ key: s, label: s, value: items.filter((i) => i.data && i.data.companySize === s).length })), {
    active: filters.size !== 'all' ? filters.size : null,
    onPick: (k) => go({ ...DEFAULTS, size: k }, 'inbox'),
  });
}

/* ---------- inbox ---------- */
function renderChips() {
  const box = $('active-filters');
  box.replaceChildren();
  [['service', 'Service'], ['size', 'Size']].forEach(([k, l]) => {
    if (filters[k] === 'all') return;
    const c = el('button', 'chip', l + ': ' + filters[k] + ' ×');
    c.type = 'button';
    c.addEventListener('click', () => { filters[k] = 'all'; renderChips(); renderBulk(); renderList(); });
    box.append(c);
  });
  if (JSON.stringify(filters) !== JSON.stringify(DEFAULTS)) {
    const c = el('button', 'chip', 'Clear all filters');
    c.type = 'button';
    c.addEventListener('click', () => { Object.assign(filters, DEFAULTS); syncControls(); renderInbox(); });
    box.append(c);
  }
}

function renderBulk() {
  const bar = $('bulk');
  bar.hidden = !checked.size;
  if (!checked.size) return;
  $('bulk-count').textContent = checked.size + ' selected';
  const v = view();
  $('chk-all').checked = v.length > 0 && v.every((i) => checked.has(i.id));
}

function renderList() {
  const list = $('list');
  const top = list.scrollTop;
  list.replaceChildren();
  const v = view();
  $('count').textContent = v.length + ' / ' + items.length;
  if (!v.length) { list.append(el('p', 'muted pad', 'No messages match.')); return; }
  v.forEach((it) => {
    const row = el('div', 'row' + (it.id === selected ? ' sel' : ''));
    row.setAttribute('role', 'listitem');
    row.dataset.id = it.id;
    const chk = el('input', 'chk');
    chk.type = 'checkbox';
    chk.checked = checked.has(it.id);
    chk.setAttribute('aria-label', 'Select message');
    chk.addEventListener('change', () => { if (chk.checked) checked.add(it.id); else checked.delete(it.id); renderBulk(); });
    const b = el('button', 'rowmain');
    b.type = 'button';
    const t = el('div', 'top');
    const badges = el('div', 'badges');
    badges.append(el('span', 'badge ' + it.status, STATUS[it.status]));
    if (it.priority === 'high') badges.append(el('span', 'badge high', 'High'));
    if (waiting(it)) badges.append(el('span', 'badge wait', 'Waiting'));
    t.append(el('span', 'name', label(it)), badges);
    const sub = el('div', 'sub', (it.error ? it.id.slice(0, 8) : it.data.company) + ' · ' + DEPT[it.dept] + (it.category ? ' · ' + CATEGORY[it.category] : '') + ' · ' + (it.createdAt ? ago(it.createdAt) + ' ago' : 'unknown'));
    b.append(t, sub);
    b.addEventListener('click', () => { selected = it.id; renderList(); renderDetail(); });
    row.append(chk, b);
    list.append(row);
  });
  list.scrollTop = top;
}

function field(text, control) {
  const w = el('div', 'fld');
  w.append(el('label', 'lbl', text), control);
  return w;
}
function select(map, value, onChange, aria, blank, key) {
  const s = el('select');
  s.setAttribute('aria-label', aria);
  if (key) s.dataset.f = key;
  if (blank) { const o = el('option', '', blank); o.value = ''; s.append(o); }
  Object.keys(map).forEach((k) => { const o = el('option', '', map[k]); o.value = k; s.append(o); });
  s.value = value;
  s.addEventListener('change', () => onChange(s.value));
  return s;
}
function btn(text, cls, fn) {
  const b = el('button', 'ghost' + (cls ? ' ' + cls : ''), text);
  b.type = 'button';
  b.addEventListener('click', fn);
  return b;
}

function renderDetail(focusKey) {
  const box = $('detail');
  if (!focusKey && document.activeElement && document.activeElement.id === 'notes') return; // don't clobber typing
  box.replaceChildren();
  const it = items.find((i) => i.id === selected);
  if (!it) { box.append(el('p', 'muted', 'Select a message.')); return; }

  const head = el('div', 'dhead');
  head.append(el('h2', '', label(it)));
  const bs = el('div', 'badges');
  bs.append(el('span', 'badge ' + it.status, STATUS[it.status]), el('span', 'badge', DEPT[it.dept]));
  if (it.priority === 'high') bs.append(el('span', 'badge high', 'High'));
  if (waiting(it)) bs.append(el('span', 'badge wait', 'Waiting > 48h'));
  head.append(bs);
  box.append(head);

  const qa = el('div', 'actions');
  if (it.status === 'new') qa.append(btn('Start', 'primary', () => update([it.id], { status: 'in_progress' }, 'status')));
  if (it.status !== 'closed') qa.append(btn('Close', '', () => update([it.id], { status: 'closed' }, 'status')));
  else qa.append(btn('Reopen', '', () => update([it.id], { status: 'in_progress' }, 'status')));
  box.append(qa);

  const ctl = el('div', 'ctl');
  ctl.append(
    field('Status', select(STATUS, it.status, (v) => update([it.id], { status: v }, 'status'), 'Status', '', 'status')),
    field('Department', select(DEPT, it.dept, (v) => update([it.id], { department: v }, 'department'), 'Department', '', 'department')),
    field('Category', select(CATEGORY, it.category, (v) => update([it.id], { category: v }, 'category'), 'Category', 'None', 'category')),
    field('Priority', select(PRIORITY, it.priority, (v) => update([it.id], { priority: v }, 'priority'), 'Priority', '', 'priority')),
  );
  box.append(ctl);

  if (it.error) {
    box.append(el('p', 'err', 'Decryption failed. Wrong key or tampered record.'));
  } else {
    const d = it.data;
    const dl = el('dl', 'kv');
    [['Email', d.email], ['Company', d.company], ['Size', d.companySize], ['Service', d.serviceType], ['Received', fmt(it.createdAt)]]
      .concat(it.closedAt ? [['Closed', fmt(it.closedAt)]] : [])
      .forEach(([k, v]) => dl.append(el('dt', '', k), el('dd', '', v)));
    box.append(dl, el('div', 'msg', d.message));
  }

  const notes = el('div', 'notes');
  const nl = el('label', 'lbl', 'Internal notes (encrypted)');
  nl.htmlFor = 'notes';
  const ta = el('textarea');
  ta.id = 'notes';
  ta.maxLength = 2000;
  ta.value = drafts[it.id] !== undefined ? drafts[it.id] : it.notes;
  const ns = el('span', 'muted');
  const save = async () => {
    const text = ta.value.trim();
    delete drafts[it.id];
    ns.textContent = 'Saving…';
    const ok = await update([it.id], { notes: text });
    if (!ok) drafts[it.id] = text;
    ns.textContent = ok ? 'Saved' : 'Not saved';
  };
  ta.addEventListener('input', () => { drafts[it.id] = ta.value; ns.textContent = 'Unsaved'; });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); } });
  const nrow = el('div', 'nrow');
  nrow.append(btn('Save notes', '', save), ns);
  notes.append(nl, ta, nrow);
  box.append(notes);

  const acts = el('div', 'actions');
  if (!it.error) {
    const d = it.data;
    const a = el('a', 'ghost', 'Reply by email');
    a.href = 'mailto:' + encodeURIComponent(d.email) + '?subject=' + encodeURIComponent('Re: your Phixon enquiry') + '&body=' + encodeURIComponent('Hi ' + d.name + ',\n\n');
    a.addEventListener('click', () => { if (it.status === 'new') update([it.id], { status: 'in_progress' }); });
    const copy = btn('Copy email', '', async () => {
      try { await navigator.clipboard.writeText(d.email); copy.textContent = 'Copied'; } catch { copy.textContent = 'Copy failed'; }
      setTimeout(() => { copy.textContent = 'Copy email'; }, 1500);
    });
    acts.append(a, copy);
  }
  const del = btn('Delete', 'danger', () => {
    if (!del.dataset.armed) {
      del.dataset.armed = '1';
      del.textContent = 'Confirm delete';
      setTimeout(() => { delete del.dataset.armed; del.textContent = 'Delete'; }, 4000);
      return;
    }
    remove([it.id]);
  });
  acts.append(del);
  box.append(acts);

  if (focusKey) { const f = box.querySelector('[data-f="' + focusKey + '"]'); if (f) f.focus(); }
}

function renderInbox(focusKey) {
  renderChips();
  renderBulk();
  renderList();
  renderDetail(focusKey);
}
function renderAll(focusKey) {
  renderKpis();
  renderCharts();
  renderInbox(focusKey);
  const n = items.filter((i) => i.status === 'new').length;
  $('new-count').textContent = String(n);
  $('new-count').hidden = !n;
}

/* ---------- controls ---------- */
function fill(id, map, firstLabel, firstValue) {
  const s = $(id);
  s.replaceChildren();
  const o = el('option', '', firstLabel);
  o.value = firstValue;
  s.append(o);
  Object.keys(map).forEach((k) => { const x = el('option', '', map[k]); x.value = k; s.append(x); });
}
function syncControls() {
  $('q').value = filters.q;
  $('f-status').value = filters.status;
  $('f-dept').value = filters.dept;
  $('f-category').value = filters.category;
  $('f-priority').value = filters.priority;
  $('f-sort').value = filters.sort;
}
fill('f-status', STATUS, 'All statuses', 'all');
fill('f-dept', DEPT, 'All departments', 'all');
fill('f-category', CATEGORY, 'All categories', 'all');
fill('f-priority', PRIORITY, 'All priorities', 'all');
fill('b-status', STATUS, 'Set status…', '');
fill('b-department', DEPT, 'Set department…', '');
fill('b-category', CATEGORY, 'Set category…', '');
syncControls();

[['f-status', 'status'], ['f-dept', 'dept'], ['f-category', 'category'], ['f-priority', 'priority'], ['f-sort', 'sort']].forEach(([id, k]) => {
  $(id).addEventListener('change', () => { filters[k] = $(id).value; renderChips(); renderBulk(); renderList(); });
});
$('q').addEventListener('input', () => { filters.q = $('q').value; renderChips(); renderBulk(); renderList(); });
$('q').addEventListener('keydown', (e) => { if (e.key === 'Escape') $('q').blur(); });

[['b-status', 'status'], ['b-department', 'department'], ['b-category', 'category']].forEach(([id, k]) => {
  $(id).addEventListener('change', () => {
    const v = $(id).value;
    $(id).value = '';
    if (v && checked.size) update([...checked], { [k]: v });
  });
});
$('chk-all').addEventListener('change', (e) => {
  view().forEach((i) => { if (e.target.checked) checked.add(i.id); else checked.delete(i.id); });
  renderList(); renderBulk();
});
$('b-clear').addEventListener('click', () => { checked.clear(); renderList(); renderBulk(); });
$('b-delete').addEventListener('click', (e) => {
  const b = e.currentTarget;
  if (!b.dataset.armed) {
    b.dataset.armed = '1';
    b.textContent = 'Confirm delete';
    setTimeout(() => { delete b.dataset.armed; b.textContent = 'Delete'; }, 4000);
    return;
  }
  delete b.dataset.armed;
  b.textContent = 'Delete';
  remove([...checked]);
});

function csv(rows) {
  return rows.map((r) => r.map((c) => {
    let s = String(c == null ? '' : c);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // neutralise spreadsheet formulas
    return '"' + s.replace(/"/g, '""') + '"';
  }).join(',')).join('\r\n');
}
$('export').addEventListener('click', () => {
  const rows = [['id', 'received', 'status', 'department', 'category', 'priority', 'name', 'email', 'company', 'size', 'service', 'message', 'notes']];
  view().forEach((it) => {
    if (!it.data) return;
    const d = it.data;
    rows.push([it.id, it.createdAt ? new Date(it.createdAt).toISOString() : '', it.status, DEPT[it.dept], CATEGORY[it.category] || '', it.priority, d.name, d.email, d.company, d.companySize, d.serviceType, d.message, it.notes]);
  });
  const url = URL.createObjectURL(new Blob(['\ufeff' + csv(rows)], { type: 'text/csv;charset=utf-8' }));
  const a = el('a');
  a.href = url;
  a.download = 'phixon-messages-' + dayKey(new Date()) + '.csv';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$('refresh').addEventListener('click', () => load());
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => setTab(t.dataset.tab)));

document.addEventListener('keydown', (e) => {
  if (!auth.currentUser || tab !== 'inbox' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest && e.target.closest('input,textarea,select')) return;
  const v = view();
  const i = v.findIndex((x) => x.id === selected);
  const cur = v[i];
  if (e.key === 'j' || e.key === 'k') {
    const n = v[Math.min(v.length - 1, Math.max(0, i + (e.key === 'j' ? 1 : -1)))];
    if (n) {
      selected = n.id; renderList(); renderDetail();
      const r = $('list').querySelector('[data-id="' + n.id + '"]');
      if (r) r.scrollIntoView({ block: 'nearest' });
    }
    e.preventDefault();
  } else if (e.key === 'e' && cur) update([cur.id], { status: 'closed' });
  else if (e.key === 'i' && cur) update([cur.id], { status: 'in_progress' });
  else if (e.key === 'x' && cur) { if (checked.has(cur.id)) checked.delete(cur.id); else checked.add(cur.id); renderList(); renderBulk(); }
  else if (e.key === '/') { e.preventDefault(); $('q').focus(); }
});

/* ---------- auth ---------- */
$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const b = e.target.querySelector('button');
  $('login-error').textContent = '';
  b.disabled = true;
  try {
    await setPersistence(auth, browserSessionPersistence);
    await signInWithEmailAndPassword(auth, $('email').value, $('password').value);
    $('password').value = '';
  } catch { $('login-error').textContent = 'Sign-in failed.'; }
  b.disabled = false;
});
$('signout').addEventListener('click', () => signOut(auth));

onAuthStateChanged(auth, (user) => {
  $('login-view').hidden = !!user;
  $('app-view').hidden = !user;
  $('tabs').hidden = !user;
  $('signout').hidden = !user;
  clearInterval(timer);
  if (user) {
    setTab(location.hash === '#inbox' ? 'inbox' : 'overview');
    load();
    timer = setInterval(() => { if (document.visibilityState === 'visible' && auth.currentUser) load(true); }, 60000);
  } else {
    items = []; selected = null; checked.clear();
    $('updated').textContent = '';
  }
});