import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import { getAuth, setPersistence, browserSessionPersistence, signInWithEmailAndPassword, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import { firebaseConfig } from './firebase-config.js';

const auth = getAuth(initializeApp(firebaseConfig));
const $ = (id) => document.getElementById(id);
let items = [];
let filter = 'all';
let selected = null;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text; // textContent only: messages are untrusted input
  return e;
}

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

const fmt = (ms) => (ms ? new Date(ms).toLocaleString() : 'unknown');
const label = (it) => (it.error ? 'Could not decrypt' : it.data.name);

function renderList() {
  const list = $('list');
  list.replaceChildren();
  const shown = items.filter((i) => filter === 'all' || i.status === filter);
  $('count').textContent = shown.length + ' / ' + items.length;
  if (!shown.length) list.append(el('p', 'muted pad', 'No messages.'));
  shown.forEach((it) => {
    const b = el('button', 'row' + (it.id === selected ? ' sel' : ''));
    b.type = 'button';
    b.setAttribute('role', 'listitem');
    const top = el('div', 'top');
    top.append(el('span', 'name', label(it)), el('span', 'badge ' + it.status, it.status));
    const sub = el('div', 'sub', (it.error ? it.id.slice(0, 8) : it.data.company + ' · ' + it.data.serviceType) + ' · ' + fmt(it.createdAt));
    b.append(top, sub);
    b.addEventListener('click', () => { selected = it.id; renderList(); renderDetail(); });
    list.append(b);
  });
}

function renderDetail() {
  const box = $('detail');
  box.replaceChildren();
  const it = items.find((i) => i.id === selected);
  if (!it) { box.append(el('p', 'muted', 'Select a message.')); return; }
  box.append(el('h2', '', label(it)));
  if (it.error) { box.append(el('p', 'err', 'Decryption failed. Wrong key or tampered record.')); }
  else {
    const dl = el('dl', 'kv');
    [['Email', it.data.email], ['Company', it.data.company], ['Size', it.data.companySize], ['Service', it.data.serviceType], ['Received', fmt(it.createdAt)], ['Status', it.status]]
      .forEach(([k, v]) => { dl.append(el('dt', '', k), el('dd', '', v)); });
    box.append(dl, el('div', 'msg', it.data.message));
  }
  const acts = el('div', 'actions');
  if (!it.error) {
    const copy = el('button', 'ghost', 'Copy email');
    copy.type = 'button';
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(it.data.email); copy.textContent = 'Copied'; } catch { copy.textContent = 'Copy failed'; }
      setTimeout(() => { copy.textContent = 'Copy email'; }, 1500);
    });
    acts.append(copy);
  }
  const toggle = el('button', 'ghost', it.status === 'new' ? 'Mark handled' : 'Mark new');
  toggle.type = 'button';
  toggle.addEventListener('click', async () => {
    toggle.disabled = true;
    try {
      const status = it.status === 'new' ? 'handled' : 'new';
      await api('PATCH', { id: it.id, status });
      it.status = status;
      renderList(); renderDetail();
    } catch (e) { $('app-error').textContent = e.message; toggle.disabled = false; }
  });
  const del = el('button', 'ghost danger', 'Delete');
  del.type = 'button';
  let armed = false;
  del.addEventListener('click', async () => {
    if (!armed) {
      armed = true; del.textContent = 'Confirm delete';
      setTimeout(() => { armed = false; del.textContent = 'Delete'; }, 4000);
      return;
    }
    del.disabled = true;
    try {
      await api('DELETE', { id: it.id });
      items = items.filter((i) => i.id !== it.id);
      selected = null;
      renderList(); renderDetail();
    } catch (e) { $('app-error').textContent = e.message; del.disabled = false; }
  });
  acts.append(toggle, del);
  box.append(acts);
}

async function load() {
  $('app-error').textContent = '';
  try {
    items = (await api('GET')).items;
    if (selected && !items.some((i) => i.id === selected)) selected = null;
    renderList(); renderDetail();
  } catch (e) { $('app-error').textContent = e.message; }
}

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button');
  $('login-error').textContent = '';
  btn.disabled = true;
  try {
    await setPersistence(auth, browserSessionPersistence);
    await signInWithEmailAndPassword(auth, $('email').value, $('password').value);
    $('password').value = '';
  } catch { $('login-error').textContent = 'Sign-in failed.'; }
  btn.disabled = false;
});

$('signout').addEventListener('click', () => signOut(auth));
$('refresh').addEventListener('click', load);
$('filters').addEventListener('click', (e) => {
  const c = e.target.closest('.chip');
  if (!c) return;
  filter = c.dataset.filter;
  document.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === c));
  renderList();
});

onAuthStateChanged(auth, (user) => {
  $('login-view').hidden = !!user;
  $('app-view').hidden = !user;
  $('signout').hidden = !user;
  if (user) load(); else { items = []; selected = null; }
});
