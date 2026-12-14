// Dependency-free charts. No inline styles or markup strings, so they work under a strict CSP.
const NS = 'http://www.w3.org/2000/svg';

function s(tag, attrs, text) {
  const e = document.createElementNS(NS, tag);
  Object.keys(attrs || {}).forEach((k) => e.setAttribute(k, attrs[k]));
  if (text != null) e.textContent = text;
  return e;
}
function tip(node, text) { node.append(s('title', {}, text)); }
function h(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// days: [{ key, label, n }]
export function timeBars(box, days) {
  box.replaceChildren();
  const W = 600, H = 170, p = { l: 28, r: 8, t: 10, b: 24 };
  const max = Math.max(1, ...days.map((d) => d.n));
  const base = H - p.b;
  const svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Submissions per day, last 30 days', class: 'chart-svg' });
  [0, max].forEach((v) => {
    const y = p.t + (base - p.t) * (1 - v / max);
    svg.append(s('line', { x1: p.l, x2: W - p.r, y1: y, y2: y, class: 'grid' }));
    svg.append(s('text', { x: p.l - 6, y: y + 4, 'text-anchor': 'end', class: 'axis' }, String(v)));
  });
  const bw = (W - p.l - p.r) / days.length;
  days.forEach((d, i) => {
    if (d.n) {
      const bh = (base - p.t) * (d.n / max);
      const r = s('rect', { x: p.l + i * bw + 1, y: base - bh, width: Math.max(1, bw - 2), height: bh, class: 'bar' });
      tip(r, d.label + ': ' + d.n);
      svg.append(r);
    }
  });
  [0, Math.floor(days.length / 2), days.length - 1].forEach((i, n) => {
    svg.append(s('text', { x: p.l + i * bw + bw / 2, y: H - 6, 'text-anchor': n === 0 ? 'start' : n === 2 ? 'end' : 'middle', class: 'axis' }, days[i].label));
  });
  box.append(svg);
}

// entries: [{ key, label, value }]
export function hBars(box, entries, o) {
  o = o || {};
  box.replaceChildren();
  if (!entries.some((e) => e.value)) { box.append(h('p', 'muted pad', 'No data yet.')); return; }
  const max = Math.max(1, ...entries.map((e) => e.value));
  entries.forEach((e) => {
    const b = h('button', 'hrow' + (o.active === e.key ? ' on' : ''));
    b.type = 'button';
    const track = h('span', 'htrack');
    const fill = h('span', 'hfill');
    fill.style.width = (e.value / max) * 100 + '%'; // CSSOM, allowed by CSP
    track.append(fill);
    b.append(h('span', 'hl', e.label), track, h('span', 'hv', String(e.value)));
    b.addEventListener('click', () => o.onPick && o.onPick(e.key));
    box.append(b);
  });
}

// segs: [{ key, label, value }]
export function donut(box, segs, o) {
  o = o || {};
  box.replaceChildren();
  const total = segs.reduce((a, x) => a + x.value, 0);
  const wrap = h('div', 'donut');
  const svg = s('svg', { viewBox: '0 0 42 42', role: 'img', 'aria-label': 'Messages by status', class: 'donut-svg' });
  svg.append(s('circle', { cx: 21, cy: 21, r: 15.915, class: 'ring' }));
  let acc = 0;
  if (total) {
    segs.forEach((x) => {
      if (!x.value) return;
      const pct = (x.value / total) * 100;
      const c = s('circle', { cx: 21, cy: 21, r: 15.915, 'stroke-dasharray': pct + ' ' + (100 - pct), 'stroke-dashoffset': 25 - acc, class: 'seg seg-' + x.key + (o.active === x.key ? ' on' : '') });
      tip(c, x.label + ': ' + x.value);
      c.addEventListener('click', () => o.onPick && o.onPick(x.key));
      svg.append(c);
      acc += pct;
    });
  }
  svg.append(s('text', { x: 21, y: 23, 'text-anchor': 'middle', class: 'donut-n' }, String(total)));
  const legend = h('div', 'legend');
  segs.forEach((x) => {
    const b = h('button', 'lrow' + (o.active === x.key ? ' on' : ''));
    b.type = 'button';
    b.append(h('span', 'dot dot-' + x.key), h('span', 'hl', x.label), h('span', 'hv', String(x.value)));
    b.addEventListener('click', () => o.onPick && o.onPick(x.key));
    legend.append(b);
  });
  wrap.append(svg, legend);
  box.append(wrap);
}