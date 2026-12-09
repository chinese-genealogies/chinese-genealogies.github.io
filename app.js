/* Reading Chinese Genealogies — companion site.
   Draws every panel from data/<layout>.json, which holds the pipeline's own
   cached output on the pages shown (see build/export.py). */
'use strict';

const S = { layout: null, D: null, page: 0, person: null, rec: null, cache: {}, band: 0, cut: null, hmode: 'final', pour: null };

const LAYOUTS = {
  vertical: { name: 'Vertical', book: 'Yin lineage genealogy, 1876', blurb: 'Full-height columns, one man per column' },
  horizontal: { name: 'Horizontal', book: 'Ma lineage genealogy', blurb: 'Stacked bands, one generation per band' },
  pedigree: { name: 'Pedigree', book: 'Cheng lineage genealogy', blurb: 'Kinship drawn as lines, with no prose' },
};

/* ---------------------------------------------------------------- helpers */
const NS = 'http://www.w3.org/2000/svg';
function build(el, a, kids) {
  for (const [k, v] of Object.entries(a || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.setAttribute('class', v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
const h = (t, a, ...k) => build(document.createElement(t), a, k);
const s = (t, a, ...k) => build(document.createElementNS(NS, t), a, k);
const $ = (q, r = document) => r.querySelector(q);
const clear = el => { while (el.firstChild) el.firstChild.remove(); return el; };
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const zh = t => `<span class="zh">${esc(t)}</span>`;
const sum = a => a.reduce((x, y) => x + y, 0);
const pct = x => `${Math.round(x * 100)}%`;
const pkey = id => { const m = /page_0*(\d+)_det_(\d+)/.exec(id || ''); return m ? `${+m[1]}_${m[2]}` : null; };
const cnNum = n => {
  const d = '〇一二三四五六七八九';
  if (n == null) return '';
  if (n < 10) return d[n];
  if (n < 20) return '十' + (n % 10 ? d[n % 10] : '');
  return d[Math.floor(n / 10)] + '十' + (n % 10 ? d[n % 10] : '');
};
const genLabel = g => (g == null ? '?' : cnNum(g) + '世');
const coreName = t => String(t || '').replace(/【[^】]*】/g, '').replace(/\[[^\]]*\]/g, '').replace(/\([^)]*\)/g, '').replace(/公$/, '').trim();

const tipEl = $('#tip');
function tip(ev, html) {
  tipEl.innerHTML = html; tipEl.hidden = false;
  const r = tipEl.getBoundingClientRect(), p = 14;
  let x = ev.clientX + p, y = ev.clientY + p;
  if (x + r.width > innerWidth - 8) x = ev.clientX - r.width - p;
  if (y + r.height > innerHeight - 8) y = ev.clientY - r.height - p;
  tipEl.style.left = x + 'px'; tipEl.style.top = y + 'px';
}
const untip = () => { tipEl.hidden = true; };
function onTip(el, fn) {
  el.addEventListener('pointermove', ev => tip(ev, fn(ev)));
  el.addEventListener('pointerleave', untip);
  return el;
}

const pageById = id => S.D.pages.find(p => p.id === id);
const pageByKey = k => S.D.pages.find(p => pkey(p.id) === k);
const P5 = pg => S.D.step5[pg.id];
const cur = () => S.D.pages[S.page];
const box = c => [c.x - c.w / 2, c.y - c.h / 2, c.x + c.w / 2, c.y + c.h / 2];
function ubox(chars, idx) {
  let x1 = 1e9, y1 = 1e9, x2 = -1e9, y2 = -1e9;
  for (const i of idx) { const b = box(chars[i]); x1 = Math.min(x1, b[0]); y1 = Math.min(y1, b[1]); x2 = Math.max(x2, b[2]); y2 = Math.max(y2, b[3]); }
  return [x1, y1, x2, y2];
}
function rect(b, pad, a) { return s('rect', Object.assign({ x: b[0] - pad, y: b[1] - pad, width: b[2] - b[0] + 2 * pad, height: b[3] - b[1] + 2 * pad, rx: 3 }, a)); }
const normSize = c => {
  let w = c.w, hh = c.h;
  if (hh / w <= 0.9) hh = w;
  if (w / hh <= 0.9) hh = w;
  return Math.sqrt(w * hh);
};

/* Otsu's cut on character sizes, as step5_common._find_size_threshold */
function otsu(chars) {
  const sz = chars.map(normSize).sort((a, b) => a - b), n = sz.length;
  if (n < 2) return { sizes: sz, cuts: [], vars: [], t: 0, single: true };
  const pre = [0]; for (const v of sz) pre.push(pre[pre.length - 1] + v);
  const cuts = [], vars = []; let best = -1, t = 0;
  for (let i = 1; i < n; i++) {
    if (sz[i] === sz[i - 1]) continue;
    const m0 = pre[i] / i, m1 = (pre[n] - pre[i]) / (n - i), v = i * (n - i) * (m0 - m1) ** 2;
    cuts.push((sz[i - 1] + sz[i]) / 2); vars.push(v);
    if (v > best) { best = v; t = (sz[i - 1] + sz[i]) / 2; }
  }
  const lo = sz.filter(v => v <= t), hi = sz.filter(v => v > t);
  const m0 = sum(lo) / (lo.length || 1), m1 = sum(hi) / (hi.length || 1);
  return { sizes: sz, cuts, vars, t, m0, m1, ratio: m1 / m0, single: !(m1 / m0 >= 1.2) };
}

/* one page as an SVG: the scan, and an overlay group drawn in page pixels */
function pageView(pg, o = {}) {
  const W = pg.W, H = pg.H, m = Object.assign({ t: 0, r: 0, b: 0, l: 0 }, o.margin || {});
  const vw = W + m.l + m.r, vh = H + m.t + m.b;
  const svg = s('svg', { viewBox: `${-m.l} ${-m.t} ${vw} ${vh}`, role: 'img', 'aria-label': o.label || `page ${pg.label}` });
  const img = s('image', { href: pg.img, x: 0, y: 0, width: W, height: H, preserveAspectRatio: 'none' });
  svg.append(img, s('rect', { x: 0, y: 0, width: W, height: H, fill: 'none', style: { stroke: 'var(--hair)' }, 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke' }));
  const ov = s('g', { class: 'ov' }); svg.append(ov);
  const el = h('div', { class: 'pv' + (o.narrow ? ' narrow' : '') }, svg);
  if (o.canvas) {
    const cv = h('canvas', { width: W, height: H });
    Object.assign(cv.style, { inset: 'auto', left: `${m.l / vw * 100}%`, top: `${m.t / vh * 100}%`, width: `${W / vw * 100}%`, height: `${H / vh * 100}%` });
    el.append(cv);
    return { el, svg, ov, img, W, H, m, cv };
  }
  return { el, svg, ov, img, W, H, m };
}
// numbered tags: small squares, like the seals on the pages
const disk = (x, y, r, n, a = {}) => s('g', a,
  s('rect', { x: x - r, y: y - r, width: 2 * r, height: 2 * r, rx: r * .28, style: { fill: a.hollow ? 'var(--panel)' : (a.rust ? 'var(--rust)' : 'var(--accent)'), stroke: a.rust ? 'var(--rust)' : 'var(--accent)' }, 'stroke-width': 1.3 }),
  s('text', { x, y: y + r * 0.36, 'text-anchor': 'middle', 'font-size': r * 1.0, 'font-weight': 500, style: { fill: a.hollow ? 'var(--accent)' : '#fff', fontFamily: 'var(--mono)' } }, String(n)));
const arrowHead = (x, y, dir, sz, color) => s('path', { d: dir === 'left' ? `M${x} ${y}l${sz} ${-sz * .55}v${sz * 1.1}z` : dir === 'down' ? `M${x} ${y}l${-sz * .55} ${-sz}h${sz * 1.1}z` : `M${x} ${y}l${-sz} ${-sz * .55}v${sz * 1.1}z`, style: { fill: color } });

function legend(items) {
  return h('div', { class: 'legend' }, items.map(([sw, label]) => h('span', {}, sw, label)));
}
const sw = (style, cls = 'sw') => h('span', { class: cls, style });

/* ============================================================ picker */
function schematic(kind) {
  const g = s('svg', { viewBox: '0 0 92 70', 'aria-hidden': 'true' });
  const R = (x, y, w, hh, st) => g.append(s('rect', { x, y, width: w, height: hh, rx: 1.5, style: st, 'stroke-width': 1 }));
  const soft = { fill: 'var(--accent-soft)', stroke: 'var(--accent)' }, gray = { fill: 'var(--hair2)', stroke: 'var(--gray)' }, none = { fill: 'var(--panel)', stroke: 'var(--gray)' };
  if (kind === 'vertical') {
    for (let i = 0; i < 3; i++) { const x = 64 - i * 26; R(x, 6, 18, 9, gray); R(x, 18, 18, 14, soft); R(x, 35, 18, 29, none); }
    g.append(s('path', { d: 'M86 8V60', style: { stroke: 'var(--accent)' }, 'stroke-width': 1.2 })); g.append(arrowHead(86, 64, 'down', 4, 'var(--accent)'));
  } else if (kind === 'horizontal') {
    R(4, 4, 70, 62, none);
    for (let b = 0; b < 4; b++) for (let i = 0; i < 4; i++) R(58 - i * 17, 8 + b * 15, 13, 11, b === 1 ? soft : { fill: 'var(--panel)', stroke: 'var(--hair)' });
    R(79, 4, 9, 62, { fill: 'var(--rust-soft)', stroke: 'var(--rust)' });
  } else {
    const N = (x, y, st) => R(x - 6, y - 4, 12, 9, st);
    const L = d => g.append(s('path', { d, fill: 'none', style: { stroke: 'var(--accent)' }, 'stroke-width': 1.2 }));
    N(46, 8, none); L('M46 13V20M24 20H68M24 20V26M68 20V26');
    N(24, 30, soft); N(68, 30, soft); L('M24 35V42M12 42H36M12 42V48M36 42V48M68 35V42M56 42H80M56 42V48M68 42V48M80 42V48');
    [12, 36, 56, 68, 80].forEach(x => N(x, 52, soft));
  }
  return g;
}
function drawPicker() {
  const el = clear($('#picker'));
  for (const [k, L] of Object.entries(LAYOUTS)) {
    el.append(h('button', { class: 'pick', type: 'button', 'aria-pressed': String(S.layout === k), onclick: () => load(k) },
      schematic(k), h('div', {}, h('div', { class: 'nm' }, L.name), h('div', { class: 'bk' }, L.blurb), h('div', { class: 'bk', id: 'pk-' + k }, L.book))));
  }
}

/* ============================================================ rail */
function drawRail() {
  const el = clear($('#rail'));
  const items = [['s1', '1', 'Page Images to Ordered Text'], ['s2', '2', 'Ordered Text to Records'], ['s3', '3', 'Records to a Family Tree'], ['out', '✓', 'The Tree']];
  items.forEach(([id, n, t], i) => {
    if (i) el.append(h('span', { class: 'sep', 'aria-hidden': 'true' }, '→'));
    el.append(h('a', { href: '#' + id, 'data-sec': id }, h('span', { class: 'badge sm' + (n === '✓' ? ' hollow' : '') }, n), t));
  });
  el.append(h('span', { class: 'cur', id: 'railcur' }));
}
function railCur() {
  const c = $('#railcur'); if (!c || !S.D) return;
  const p = S.follow && finalById()[S.follow];
  c.textContent = `${LAYOUTS[S.layout].name} · page ${cur().label}${p ? ` · following ${p.name}` : ''}`;
}
function watchSections() {
  const obs = new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting) document.querySelectorAll('.rail a').forEach(a => a.classList.toggle('on', a.dataset.sec === e.target.id));
  }, { rootMargin: '-40% 0px -55% 0px' });
  ['s1', 's2', 's3', 'out'].forEach(id => obs.observe($('#' + id)));
}

/* ============================================================ strip */
function drawStrip() {
  const el = clear($('#strip'));
  S.D.pages.forEach((pg, i) => {
    el.append(h('button', { class: 'th', type: 'button', role: 'option', 'aria-current': String(i === S.page), 'aria-label': `page ${pg.label}`, onclick: () => setPage(i) },
      h('img', { src: pg.img, alt: '', loading: 'lazy' }), pg.label));
  });
  $('#pages-note').textContent = `${S.D.book.title} · ${S.D.pages.length} pages · R and L are the right and left halves of a scan`;
}
function setPage(i) {
  S.page = i; S.band = 0; S.cut = null; S.pour = null;
  document.querySelectorAll('#strip .th').forEach((t, j) => t.setAttribute('aria-current', String(j === i)));
  railCur();
  drawLocate(); drawOCR(); drawOtsu(); drawReader(); drawCorrect();
}

/* page selector shown inside page-level panels */
function pagePicker(onpick) {
  return h('div', { class: 'seg', role: 'group', 'aria-label': 'Page' },
    S.D.pages.slice().reverse().map(pg => h('button', { type: 'button', 'aria-pressed': String(pg.id === cur().id), onclick: () => (onpick || setPage)(S.D.pages.indexOf(pg)) }, pg.label)));
}

/* ============================================================ 1.1 locate and classify */
const CLS = ['vertical', 'horizontal', 'pedigree', 'illustration', 'empty'];
const clsColor = c => `var(--c-${CLS.includes(c) ? c : 'empty'})`;
function drawLocate() {
  const el = clear($('#b-locate')), pg = cur();
  // the scan, with the page boxes numbered in reading order
  const scan = S.D.scans.find(sc => sc.boxes.some(b => b.crop === pg.id)) || S.D.scans[0];
  const svg = s('svg', { viewBox: `0 -46 ${scan.W} ${scan.H + 46}`, role: 'img', 'aria-label': 'scan with page boxes' });
  svg.append(s('image', { href: scan.img, x: 0, y: 0, width: scan.W, height: scan.H, style: { filter: 'var(--scan-filter)' } }));
  const g = s('g', { class: 'ov' }); svg.append(g);
  const boxes = scan.boxes.slice().sort((a, b) => b.bbox[0] - a.bbox[0]);
  const r = scan.W * 0.018;
  g.append(s('path', { d: `M${scan.W - 10} -22H14`, style: { stroke: 'var(--accent)' }, 'stroke-width': 1.3 }));
  g.append(arrowHead(8, -22, 'left', r * .9, 'var(--accent)'));
  boxes.forEach((b, i) => {
    const [x1, y1, x2, y2] = b.bbox, here = b.crop === pg.id, inSet = !!pageById(b.crop);
    g.append(s('rect', { x: x1, y: y1, width: x2 - x1, height: y2 - y1, rx: 3, style: { fill: here ? 'var(--accent)' : 'none', fillOpacity: .1, stroke: 'var(--accent)', strokeDasharray: inSet ? '' : '5 4' }, 'stroke-width': here ? 2.4 : 1.4 }));
    g.append(s('line', { x1: (x1 + x2) / 2, y1: -22 + r, x2: (x1 + x2) / 2, y2: y1 - 3, style: { stroke: 'var(--accent)' }, 'stroke-width': 1, 'stroke-dasharray': '1 2.2' }));
    g.append(disk((x1 + x2) / 2, -22, r, i + 1, { hollow: !here }));
  });
  const left = h('div', { class: 'panel' }, h('div', { class: 'ctrls' }, pagePicker()),
    h('div', { class: 'ptitle' }, `scan ${+scan.id.replace(/\D/g, '')}`, h('span', { class: 'lbl' }, 'page boxes numbered in reading order; the selected page is filled')), h('div', { class: 'pv' }, svg));
  // the classifier's scores for this page, and the pages around it
  const C = S.D.classes, P = C.pages[pg.id], revised = P.label !== P.final;
  const bars = h('div', {});
  for (const [k, v] of Object.entries(P.scores || {}).sort((a, b) => b[1] - a[1])) {
    bars.append(h('div', { style: { display: 'grid', gridTemplateColumns: '92px 1fr 44px', gap: '10px', alignItems: 'center', margin: '5px 0' } },
      h('span', { style: { fontSize: '14px' } }, k),
      h('span', { style: { height: '12px', background: 'var(--hair2)', borderRadius: '2px', overflow: 'hidden' } }, h('i', { style: { display: 'block', height: '100%', width: pct(v), background: clsColor(k) } })),
      h('span', { class: 'lbl', style: { textAlign: 'right', fontFamily: 'var(--mono)' } }, pct(v))));
  }
  const n = C.ids.length, ids = new Set(S.D.pages.map(p => p.id));
  const idx = C.ids.map((id, i) => ids.has(id) ? i : -1).filter(i => i >= 0);
  const W0 = Math.max(0, Math.min(...idx) - 10), W1 = Math.min(n - 1, Math.max(...idx) + 10);
  const cells = h('div', { style: { display: 'flex', flexDirection: 'row-reverse', gap: '2px', overflowX: 'auto', padding: '4px 0 2px' } });
  for (let i = W0; i <= W1; i++) {
    const inSet = ids.has(C.ids[i]), rev = C.raw[i] !== C.final[i], here = C.ids[i] === pg.id;
    const c = h('div', { style: { flex: 'none', width: '25px', textAlign: 'center' } },
      h('div', { style: { height: '13px', background: clsColor(C.raw[i]), borderRadius: '2px 2px 0 0', opacity: .5 + .5 * (C.conf[i] || 0) } }),
      h('div', { style: { height: '13px', background: clsColor(C.final[i]), borderRadius: '0 0 2px 2px', outline: rev ? '2px solid var(--rust)' : 'none', outlineOffset: '-1px' } }),
      h('div', { class: 'lbl', style: { fontSize: '10px', fontFamily: 'var(--mono)', color: inSet ? 'var(--ink)' : 'var(--muted)', fontWeight: here ? 700 : 400, borderTop: inSet ? '2px solid var(--ink)' : '2px solid transparent', marginTop: '2px' } }, C.ids[i].replace(/page_0*(\d+)_det_(\d)/, (_, a, b) => a + (b === '2' ? 'R' : 'L'))));
    onTip(c, () => `page ${C.ids[i].replace('page_', '')}<br>classifier: <b>${C.raw[i]}</b> (${pct(C.conf[i])})<br>after revision: <b>${C.final[i]}</b>`);
    cells.append(c);
  }
  const right = h('div', { class: 'panel' },
    h('div', { class: 'ptitle' }, `page ${pg.label}: layout scores`, h('span', { class: 'lbl' }, `classifier: ${P.label} · after revision: `, h('b', { style: { color: revised ? 'var(--rust)' : 'var(--ink)' } }, P.final))), bars,
    revised ? h('p', { class: 'note', style: { color: 'var(--rust)' } }, 'Revised: the classifier’s label disagreed with the page’s band evidence and with its neighbors, and was decided again.') : null,
    h('div', { class: 'ptitle', style: { marginTop: '16px' } }, 'the pages around it', h('span', { class: 'lbl' }, 'top: classifier (fainter: less sure) · bottom: after revision · outlined: revised · underlined: these pages')), cells,
    legend(CLS.map(c => [sw({ background: clsColor(c), borderColor: clsColor(c) }), c])),
    h('p', { class: 'note' }, 'Illustration and empty pages leave the pipeline here; the other three classes each go to their own reader.'));
  el.append(h('div', { class: 'two' }, left, right));
}

/* ============================================================ 1.3 OCR */
function drawOCR() {
  const el = clear($('#b-ocr')), pg = cur(), P = P5(pg), ch = P.chars;
  let showOrder = S.ocrOrder || false;
  const v = pageView(pg);
  const col = c => (c.t.startsWith('(') || c.t === '?' || c.p < 0.5) ? 'var(--rust)' : c.p < 0.9 ? 'var(--gray)' : 'var(--accent)';
  const g = s('g', {}); v.ov.append(g);
  ch.forEach((c, i) => {
    const r = rect(box(c), 1, { rx: 1.5, class: 'hit', style: { fill: col(c), fillOpacity: .08, stroke: col(c) }, 'stroke-width': c.p < 0.9 ? 1.6 : 1 });
    onTip(r, () => `<span class="zh" style="font-size:22px">${esc(c.alts[0]?.[0] || c.t)}</span><br>${c.alts.map(a => `${zh(a[0])} ${pct(a[1])}`).join(' · ')}`);
    g.append(r);
  });
  const path = s('polyline', { points: ch.map(c => `${c.x},${c.y}`).join(' '), fill: 'none', style: { stroke: 'var(--rust)', display: showOrder ? '' : 'none' }, 'stroke-width': 1.2, opacity: .85 });
  v.ov.append(path);
  const btn = h('button', { class: 'btn', type: 'button', 'aria-pressed': String(showOrder), onclick: () => { showOrder = S.ocrOrder = !showOrder; path.style.display = showOrder ? '' : 'none'; btn.setAttribute('aria-pressed', String(showOrder)); btn.textContent = showOrder ? 'hide the engine’s order' : 'show the engine’s order'; } }, showOrder ? 'hide the engine’s order' : 'show the engine’s order');
  const left = h('div', { class: 'panel' }, h('div', { class: 'ctrls' }, pagePicker(), btn), v.el,
    legend([[sw({ color: 'var(--accent)' }), 'confident'], [sw({ color: 'var(--gray)' }), 'less sure'], [sw({ color: 'var(--rust)' }), 'uncertain: alternatives kept'], [h('span', { style: { width: '16px', borderTop: '1.5px solid var(--rust)', display: 'inline-block' } }), 'order the engine lists them in']]));
  // the least certain characters, with their glyphs
  const doubt = ch.map((c, i) => [c, i]).filter(([c]) => c.p < 0.9 || c.t.startsWith('(') || c.t === '?').sort((a, b) => a[0].p - b[0].p).slice(0, 12);
  const list = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '8px' } });
  for (const [c] of doubt) {
    const [x1, y1, x2, y2] = box(c), pad = 3;
    const glyph = s('svg', { viewBox: `${x1 - pad} ${y1 - pad} ${x2 - x1 + 2 * pad} ${y2 - y1 + 2 * pad}`, style: { width: '44px', height: '44px', flex: 'none', background: 'var(--panel)', border: '1px solid var(--hair)', borderRadius: '3px' } },
      s('image', { href: pg.img, x: 0, y: 0, width: pg.W, height: pg.H, style: { filter: 'var(--scan-filter)' } }));
    list.append(h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, glyph,
      h('div', { style: { fontSize: '13px', lineHeight: '1.35' } }, c.alts.slice(0, 3).map(a => h('div', {}, h('span', { class: 'zh', style: { fontSize: '17px', marginRight: '6px' } }, a[0]), h('span', { class: 'lbl' }, pct(a[1])))))));
  }
  const nU = ch.filter(c => c.t.startsWith('(') || c.t === '?').length;
  const right = h('div', { class: 'panel' },
    h('div', { class: 'stats' }, h('span', {}, h('b', {}, ch.length), 'characters'), h('span', {}, h('b', {}, nU), 'left as alternatives')),
    h('div', { class: 'ptitle' }, 'the least certain characters', h('span', { class: 'lbl' }, 'the glyph, and the engine’s candidates')), doubt.length ? list : h('div', { class: 'empty-note' }, 'Every character on this page was read with confidence.'),
    h('p', { class: 'note' }, 'Where no candidate is clearly ahead, both are kept, as (A/B), for the correction step of Stage 2 to decide against the image.'));
  el.append(h('div', { class: 'two wide-l' }, left, right));
}

/* ============================================================ 1.4 Otsu */
function drawOtsu() {
  const el = clear($('#b-otsu')), pg = cur(), P = P5(pg), ch = P.chars;
  const hz = P.class === 'horizontal';
  $('#cap-otsu').textContent = hz
    ? 'A name is set large and its entry text small, so size alone gives each character its role. Otsu’s method places the cut where the two groups lie furthest apart; on a banded page it is made band by band. Drag the cut to see characters change role.'
    : 'A name is set large and its heading and entry text small, so size alone gives each character its role. Otsu’s method places the cut where the two groups lie furthest apart. Drag the cut to see characters change role.';
  let members = ch.map((_, i) => i), bandBox = null;
  const H5 = P.horizontal;
  if (hz) {
    const bands = H5.bands.map((b, i) => [b, i]).filter(([b]) => b.chars.length);
    if (!bands.some(([, i]) => i === S.band)) S.band = bands[0] ? bands[0][1] : 0;
    const b = H5.bands[S.band]; members = b.chars; bandBox = b;
  }
  const O = otsu(members.map(i => ch[i]));
  const t0 = O.single ? 0 : O.t;
  if (S.cut == null) S.cut = O.t;
  const v = pageView(pg), g = s('g', {}); v.ov.append(g);
  if (bandBox) v.ov.append(s('rect', { x: 3, y: bandBox.y1, width: pg.W - 6, height: bandBox.y2 - bandBox.y1, rx: 3, fill: 'none', style: { stroke: 'var(--accent)' }, 'stroke-width': 1.6 }));
  const inSet = new Set(members);
  const rects = ch.map((c, i) => {
    const r = rect(box(c), 1, { rx: 1.5 }); if (!inSet.has(i)) r.style.opacity = .18; g.append(r); return r;
  });
  const info = h('div', { class: 'stats' });
  const paint = () => {
    const tt = S.cut;
    let nb = 0, ns = 0;
    ch.forEach((c, i) => {
      const big = !(O.single && Math.abs(tt - O.t) < 1e-9) ? normSize(c) > tt : true;
      if (inSet.has(i)) big ? nb++ : ns++;
      Object.assign(rects[i].style, big ? { fill: 'var(--accent)', fillOpacity: .22, stroke: 'var(--accent)' } : { fill: 'none', fillOpacity: 0, stroke: 'var(--gray)' });
      rects[i].setAttribute('stroke-width', big ? 1.6 : .9);
    });
    build(clear(info), {}, [h('span', {}, h('b', {}, nb), 'large'), h('span', {}, h('b', {}, ns), 'small'),
      O.single && Math.abs(tt - O.t) < 1e-9 ? h('span', { style: { color: 'var(--rust)' } }, 'groups too close in size: left undivided') : null]);
  };
  // histogram
  const w = 520, hh = 230, pad = { l: 16, r: 16, t: 16, b: 34 };
  const lo = O.sizes[0], hi = O.sizes[O.sizes.length - 1], span = Math.max(1, hi - lo);
  const X = x => pad.l + (x - (lo - span * .04)) / (span * 1.08) * (w - pad.l - pad.r);
  const Xinv = px => (px - pad.l) / (w - pad.l - pad.r) * span * 1.08 + lo - span * .04;
  const nb = 36, bin = span * 1.08 / nb, counts = new Array(nb).fill(0);
  O.sizes.forEach(v2 => counts[Math.min(nb - 1, Math.floor((v2 - (lo - span * .04)) / bin))]++);
  const cmax = Math.sqrt(Math.max(...counts)), base = hh - pad.b;
  const hs = s('svg', { viewBox: `0 0 ${w} ${hh}`, role: 'img', 'aria-label': 'character size distribution with the cut', style: { touchAction: 'none', cursor: 'ew-resize' } });
  counts.forEach((c2, i) => { if (c2) hs.append(s('rect', { x: X(lo - span * .04 + i * bin) + .5, y: base - Math.sqrt(c2) / cmax * (base - pad.t - 30), width: Math.max(1, (w - pad.l - pad.r) / nb - 1.5), height: Math.sqrt(c2) / cmax * (base - pad.t - 30), style: { fill: 'var(--hair)' } })); });
  if (O.vars.length) {
    const vm = Math.max(...O.vars);
    hs.append(s('polyline', { points: O.cuts.map((c2, i) => `${X(c2)},${base - O.vars[i] / vm * (base - pad.t)}`).join(' '), fill: 'none', style: { stroke: 'var(--ink)' }, 'stroke-width': 1.3 }));
  }
  hs.append(s('line', { x1: pad.l, y1: base, x2: w - pad.r, y2: base, style: { stroke: 'var(--gray)' } }));
  hs.append(s('text', { x: pad.l, y: hh - 10, 'font-size': 12.5, style: { fill: 'var(--muted)', fontFamily: 'var(--caption)' } }, 'smaller characters'));
  hs.append(s('text', { x: w - pad.r, y: hh - 10, 'text-anchor': 'end', 'font-size': 12.5, style: { fill: 'var(--muted)', fontFamily: 'var(--caption)' } }, 'larger'));
  const otsuLine = s('line', { x1: X(O.t), x2: X(O.t), y1: pad.t - 4, y2: base, style: { stroke: O.single ? 'var(--rust)' : 'var(--accent)', strokeDasharray: O.single ? '5 4' : '' }, 'stroke-width': 1.4, opacity: .55 });
  const cutLine = s('line', { y1: pad.t - 6, y2: base, style: { stroke: 'var(--accent)' }, 'stroke-width': 2.2 });
  const knob = s('circle', { r: 7, cy: pad.t - 6, style: { fill: 'var(--accent)', stroke: 'var(--panel)' }, 'stroke-width': 2 });
  hs.append(otsuLine, cutLine, knob);
  const place = () => { const x = X(S.cut); cutLine.setAttribute('x1', x); cutLine.setAttribute('x2', x); knob.setAttribute('cx', x); };
  let drag = false;
  const move = ev => {
    const r = hs.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * w;
    S.cut = Math.max(lo, Math.min(hi, Xinv(px))); place(); paint();
  };
  hs.addEventListener('pointerdown', ev => { drag = true; hs.setPointerCapture(ev.pointerId); move(ev); });
  hs.addEventListener('pointermove', ev => { if (drag) move(ev); });
  hs.addEventListener('pointerup', () => { drag = false; });
  place(); paint();
  const reset = h('button', { class: 'btn', type: 'button', onclick: () => { S.cut = O.t; place(); paint(); } }, 'back to Otsu’s cut');
  const bandSel = hz ? h('div', { class: 'seg', role: 'group', 'aria-label': 'Band' }, H5.bands.map((b, i) => b.chars.length ? h('button', { type: 'button', 'aria-pressed': String(i === S.band), onclick: () => { S.band = i; S.cut = null; drawOtsu(); } }, `band ${i + 1}`) : null)) : null;
  const left = h('div', { class: 'panel' }, h('div', { class: 'ctrls' }, pagePicker(), bandSel), v.el,
    legend([[sw({ color: 'var(--accent)', background: 'color-mix(in srgb, var(--accent) 22%, transparent)' }), 'larger class: names'], [sw({ color: 'var(--gray)' }), 'smaller class: headings and entry text']]));
  const right = h('div', { class: 'panel' }, h('div', { class: 'ptitle' }, hz ? `band ${S.band + 1}: character sizes` : 'character sizes', h('span', { class: 'lbl' }, 'counts on a square-root scale')), info, hs,
    h('div', { class: 'ctrls', style: { marginTop: '6px' } }, reset),
    legend([[h('span', { style: { width: '18px', borderTop: '1.4px solid var(--ink)', display: 'inline-block' } }), 'separation of the two groups, for every cut'], [h('span', { style: { width: '3px', height: '14px', background: 'var(--accent)', display: 'inline-block' } }), 'the cut']]),
    O.single ? h('p', { class: 'note', style: { color: 'var(--rust)' } }, 'Otsu’s method returns a cut even on a page set in one size of type. Here the two groups it finds are within a fifth of each other in mean size, so the page is treated as having a single size and left undivided.') : null);
  el.append(h('div', { class: 'two even' }, left, right));
}

/* ============================================================ 1.3 book-level parameters */
// the corpus values are those the paper reports (Appendix A, Table A2)
function statStrip({ value, thr, ranges, thrLabel }) {
  const w = 460, hh = 78, X = x => 14 + x * (w - 28);
  const svg = s('svg', { viewBox: `0 0 ${w} ${hh}`, role: 'img', style: { display: 'block', width: '100%', maxWidth: w + 'px' } });
  svg.append(s('line', { x1: X(0), x2: X(1), y1: 40, y2: 40, style: { stroke: 'var(--gray)' } }));
  [0, .5, 1].forEach(t => { svg.append(s('line', { x1: X(t), x2: X(t), y1: 40, y2: 44, style: { stroke: 'var(--gray)' } })); svg.append(s('text', { x: X(t), y: 58, 'text-anchor': 'middle', 'font-size': 11.5, style: { fill: 'var(--muted)', fontFamily: 'var(--mono)' } }, String(t))); });
  ranges.forEach(([a, b, lab], i) => {
    svg.append(s('rect', { x: X(a) - 3, y: 33, width: Math.max(6, X(b) - X(a) + 6), height: 14, rx: 3, style: { fill: 'var(--hair)' } }));
    svg.append(s('text', { x: (X(a) + X(b)) / 2, y: 74, 'text-anchor': a > .5 ? 'end' : 'start', 'font-size': 12, style: { fill: 'var(--muted)', fontFamily: 'var(--caption)' }, transform: a > .5 ? `translate(${X(b) - (X(a) + X(b)) / 2 + 3} 0)` : `translate(${X(a) - (X(a) + X(b)) / 2 - 3} 0)` }, lab));
  });
  svg.append(s('line', { x1: X(thr), x2: X(thr), y1: 26, y2: 50, style: { stroke: 'var(--ink2)' }, 'stroke-width': 1.2, 'stroke-dasharray': '3 2.5' }));
  const above = value >= thr;   // the book's label goes on its own side of the threshold, the threshold's label on the other
  svg.append(s('text', { x: above ? X(thr) - 5 : X(thr) + 5, y: 24, 'text-anchor': above ? 'end' : 'start', 'font-size': 11.5, style: { fill: 'var(--ink2)', fontFamily: 'var(--caption)' } }, thrLabel));
  svg.append(s('circle', { cx: X(value), cy: 40, r: 6.5, style: { fill: 'var(--rust)', stroke: 'var(--panel)' }, 'stroke-width': 1.5 }));
  const shown = (Math.round(Math.round(value * 1000) / 10) / 100).toFixed(2);   // 0.595 → 0.60, as the paper rounds
  const anchor = value > .8 ? 'end' : value < .2 ? 'start' : above ? 'start' : 'end';
  svg.append(s('text', { x: X(value) + (anchor === 'start' ? -8 : anchor === 'end' ? 8 : 0), y: 14, 'text-anchor': anchor, 'font-size': 12.5, style: { fill: 'var(--rust)', fontFamily: 'var(--caption)', fontWeight: 600 } }, `this book: ${shown}`));
  return svg;
}
function bandHist(H5) {
  const BB = S.D.bands_book;
  if (!BB) return null;
  const hs2 = BB.heights, lo = hs2[Math.floor(hs2.length * .01)] * .85, hi = hs2[Math.floor(hs2.length * .99)] * 1.08, w = 460, hh = 124, nb = 44;
  const X = x => 10 + (x - lo) / (hi - lo) * (w - 20), counts = new Array(nb).fill(0);
  hs2.forEach(x => { if (x <= hi) counts[Math.min(nb - 1, Math.floor((x - lo) / (hi - lo) * nb))]++; });
  const cm = Math.sqrt(Math.max(...counts));
  const hist = s('svg', { viewBox: `0 0 ${w} ${hh}`, role: 'img', 'aria-label': 'heights of every band detected in the book', style: { display: 'block', width: '100%', maxWidth: w + 'px' } });
  counts.forEach((c, i) => { if (c) hist.append(s('rect', { x: X(lo + i * (hi - lo) / nb), y: 84 - Math.sqrt(c) / cm * 66, width: (w - 20) / nb - 1, height: Math.sqrt(c) / cm * 66, style: { fill: 'var(--hair)' } })); });
  hist.append(s('line', { x1: X(BB.q1), x2: X(BB.q1), y1: 10, y2: 86, style: { stroke: 'var(--accent)' }, 'stroke-width': 2 }));
  const qx = X(BB.q1), right = qx < w * .55;
  hist.append(s('text', { x: right ? qx + 6 : qx - 6, y: 20, 'text-anchor': right ? 'start' : 'end', 'font-size': 12.5, style: { fill: 'var(--accent)', fontFamily: 'var(--caption)' } }, 'typical band: the lower quartile'));
  if (H5) H5.bands.forEach(b => { if (b.chars.length) hist.append(s('line', { x1: X(b.y2 - b.y1), x2: X(b.y2 - b.y1), y1: 88, y2: 98, style: { stroke: 'var(--rust)' }, 'stroke-width': 1.6 })); });
  hist.append(s('text', { x: 10, y: 118, 'font-size': 12, style: { fill: 'var(--muted)', fontFamily: 'var(--caption)' } }, H5 ? 'ticks: the bands of the selected page' : ''));
  hist.append(s('line', { x1: 10, y1: 86, x2: w - 10, y2: 86, style: { stroke: 'var(--gray)' } }));
  hist.append(s('text', { x: w - 10, y: 118, 'text-anchor': 'end', 'font-size': 12, style: { fill: 'var(--muted)', fontFamily: 'var(--caption)' } }, 'every band detected in the book, by height'));
  return hist;
}
function drawBook() {
  const el = clear($('#b-book')), D = S.D, B = D.binding, bp = D.book_params || {}, pg = cur(), P = P5(pg);
  $('#cap-book').textContent = 'Some conventions are fixed once for a whole book, by its compiler or by its digitizer, and a single page rarely shows them reliably. Each is therefore decided from one statistic computed over every page of the book. Across the corpus, the statistic for each binary convention falls into two groups with a wide empty gap between them, so no setting is made by hand.';
  const panel = (title, sub, body, verdict) => h('div', { class: 'panel' }, h('div', { class: 'ptitle' }, title, h('span', { class: 'lbl' }, sub)), body,
    verdict ? h('p', { class: 'note', style: { marginBottom: 0 } }, verdict) : null);
  const items = [];
  if (B) items.push(panel('one or two printed pages per scan', 'share of the book’s scans on which the page detector finds more than one page',
    statStrip({ value: B.f, thr: .5, thrLabel: 'two pages per scan from 0.50', ranges: [[.01, .08, 'all other books'], [.60, .98, 'books printed as facing pages']] }),
    B.mode === 'spread' ? 'Two facing pages per scan: each scan is cut into its pages, read right before left.' : 'One printed page per scan.'));
  if (D.layout === 'vertical' && bp.vertical_leading_fraction != null) items.push(panel('name at the edge of its entry, or centered', 'share of named entries with a column of entry text to the right of the name',
    statStrip({ value: bp.vertical_leading_fraction, thr: .6, thrLabel: 'centered from 0.60', ranges: [[0, .28, 'all other books'], [.94, .94, 'the book that centers its names']] }),
    bp.vertical_centred_names ? 'Names are centered: the column to the right of each name is read as the start of his entry.' : 'Names stand at the right-hand edge of their entries, so each entry is read from its name leftward.'));
  if (D.layout === 'horizontal') { const hist = bandHist(P.class === 'horizontal' ? P.horizontal : null); if (hist) items.push(panel('typical band height', 'the lower quartile of every band detected in the book', hist, 'The reference against which the reader repairs bands the detector split or merged, and the height of a band it adds where a band holds no text.')); }
  if (D.layout === 'pedigree') items.push(h('div', { class: 'panel' }, h('p', { class: 'note', style: { margin: 0 } }, 'The pedigree reader needs no other book-level parameter: it works from the lines on each page.')));
  el.append(h('div', { class: 'two even' }, ...items));
}

/* ============================================================ 1.5 readers */
function drawReader() {
  const pg = cur(), P = P5(pg);
  const caps = {
    vertical: ['Reading Vertical Pages', 'Large characters anchor the page. A heading set in small type, in its own column or in short columns beside a name, joins the name nearest to it horizontally; the text after a name is his entry. Entries are returned right to left, one line each.'],
    horizontal: ['Reading Horizontal Pages', 'Bands are detected as objects, checked against the book’s typical band height, and completed where a band holds no text. Each band is then read like a vertical page, right to left, and returned on its own with its number, because an entry continues into the same band of the next page. A column of notes that crosses every band is returned apart from them.'],
    pedigree: ['Reading Pedigree Pages', 'A pedigree states kinship only by its lines. The characters are masked out and the remaining ink thinned to one pixel; from each man a search follows the lines downward, never up, and every man of the next layer inside its span is his son. When the page comes into view, the search is run from every man, one layer after the next; select a man to trace his line alone.'],
  };
  const [tt, cc] = caps[P.class];
  $('#h-reader').textContent = tt; $('#cap-reader').textContent = cc;
  const el = clear($('#b-reader'));
  if (P.class === 'vertical') readerVertical(el, pg, P);
  else if (P.class === 'horizontal') readerHorizontal(el, pg, P);
  else readerPedigree(el, pg, P);
}

function tokenLine(line, isOrphan) {
  const toks = line.split(' ').filter(Boolean), out = [];
  const hasName = toks.some(t => !t.startsWith('【'));
  toks.forEach((t, k) => {
    if (t.startsWith('【')) {
      const kind = isOrphan && !hasName ? 'cont' : (k === 0 && hasName ? 'head' : 'body');
      out.push(h('span', { class: 'tok ' + kind }, t.replace(/^【|】$/g, '')));
    } else out.push(h('span', { class: 'tok name' }, t));
  });
  return out;
}

function readerVertical(el, pg, P) {
  const ch = P.chars, mt = pg.H * 0.075;
  const v = pageView(pg, { margin: { t: mt } });
  const units = [];      // one per returned line: {segs:[...], anchor}
  P.vertical.forEach(reg => {
    const segs = reg.segments;
    const hasOrphan = segs.some(sg => sg.role === 'continued');
    if (hasOrphan) units.push({ segs: segs.map((sg, i) => i).filter(i => segs[i].role === 'continued').map(i => segs[i]), line: reg.lines[0], orphan: true });
    reg.order.forEach((mi, k) => {
      const mine = segs.filter((sg, i) => i === mi || sg.owner === mi);
      units.push({ segs: mine, anchor: segs[mi], line: reg.lines[k + (hasOrphan ? 1 : 0)] || segs[mi].text });
    });
  });
  const gsegs = s('g', {}), glinks = s('g', {}); v.ov.append(glinks, gsegs);
  const unitEls = units.map(() => []);
  units.forEach((u, ui) => {
    for (const sg of u.segs) {
      const b = ubox(ch, sg.chars);
      const st = sg.role === 'name' ? { fill: 'var(--accent)', fillOpacity: .12, stroke: 'var(--accent)', sw: 1.6 }
        : sg.role === 'heading' ? { fill: 'var(--rust)', fillOpacity: .06, stroke: 'var(--rust)', sw: 1.4 }
          : sg.role === 'continued' ? { fill: 'none', fillOpacity: 0, stroke: 'var(--gray)', sw: 2.6 }
            : { fill: 'none', fillOpacity: 0, stroke: 'var(--gray)', sw: 1 };
      const r = rect(b, 2, { style: { fill: st.fill, fillOpacity: st.fillOpacity, stroke: st.stroke }, 'stroke-width': st.sw, 'data-sw': st.sw });
      gsegs.append(r); unitEls[ui].push(r);
      if (sg.role === 'heading' && u.anchor) {
        const nb = ubox(ch, u.anchor.chars);
        glinks.append(s('line', { x1: (b[0] + b[2]) / 2, y1: b[3] + 2, x2: (nb[0] + nb[2]) / 2, y2: nb[1] - 3, style: { stroke: 'var(--rust)' }, 'stroke-width': 1 }));
      }
    }
  });
  // reading order rail above the page
  const r = pg.W * 0.021, yr = -mt / 2;
  v.ov.append(s('path', { d: `M${pg.W - 4} ${yr}H${10}`, style: { stroke: 'var(--accent)' }, 'stroke-width': 1.3 }), arrowHead(4, yr, 'left', r * .9, 'var(--accent)'));
  const disks = units.map((u, ui) => {
    const all = u.segs.flatMap(sg => sg.chars), b = ubox(ch, u.anchor ? u.anchor.chars : all);
    const top = ubox(ch, all)[1], x = (b[0] + b[2]) / 2;
    v.ov.append(s('line', { x1: x, y1: yr + r, x2: x, y2: top - 4, style: { stroke: 'var(--accent)' }, 'stroke-width': .9, 'stroke-dasharray': '1 2.2' }));
    const d = disk(x, yr, r, ui + 1, { hollow: u.orphan }); v.ov.append(d); return d;
  });
  const lines = h('div', { class: 'lines' });
  const lineEls = units.map((u, ui) => {
    const ln = h('div', { class: 'line' }, h('span', { class: 'badge sm' + (u.orphan ? ' hollow' : '') }, ui + 1), h('div', {}, tokenLine(u.line, u.orphan)));
    lines.append(ln); return ln;
  });
  const hl = (ui, on) => {
    lineEls[ui].classList.toggle('hl', on);
    unitEls[ui].forEach(r2 => r2.setAttribute('stroke-width', on ? +r2.dataset.sw + 1.4 : r2.dataset.sw));
    disks[ui].style.transform = on ? '' : ''; disks[ui].querySelector('rect').setAttribute('stroke-width', on ? 3 : 1.3);
  };
  const fp = S.follow && finalById()[S.follow];
  const mine = units.findIndex(u => u.anchor && fp && coreName(u.anchor.text) === fp.name);
  const off = ui => hl(ui, ui === mine);
  lineEls.forEach((ln, ui) => { ln.addEventListener('pointerenter', () => hl(ui, true)); ln.addEventListener('pointerleave', () => off(ui)); });
  unitEls.forEach((els, ui) => els.forEach(r2 => { r2.classList.add('hit'); r2.addEventListener('pointerenter', () => hl(ui, true)); r2.addEventListener('pointerleave', () => off(ui)); }));
  if (mine >= 0) hl(mine, true);
  let timer = null;
  const play = h('button', { class: 'btn', type: 'button', onclick: () => {
    if (vObs) { vObs.disconnect(); vObs = null; }
    if (timer) { clearInterval(timer); timer = null; units.forEach((_, i) => hl(i, false)); if (mine >= 0) hl(mine, true); play.textContent = '▶ play the reading order'; return; }
    let k = 0; play.textContent = '■ stop'; S.vplayed = true;
    timer = setInterval(() => { if (!play.isConnected) { clearInterval(timer); return; } units.forEach((_, i) => hl(i, false)); if (k >= units.length) { clearInterval(timer); timer = null; play.textContent = '▶ play the reading order'; if (mine >= 0) hl(mine, true); return; } hl(k++, true); }, 850);
  } }, '▶ play the reading order');
  const left = h('div', { class: 'panel' }, h('div', { class: 'ctrls' }, pagePicker(), play), v.el,
    legend([[sw({ color: 'var(--accent)', background: 'color-mix(in srgb, var(--accent) 12%, transparent)' }), 'name'], [sw({ color: 'var(--rust)' }), 'heading'], [sw({ color: 'var(--gray)' }), 'entry text'], [sw({ color: 'var(--gray)', borderWidth: '2.5px' }), 'continued from the previous page'], [h('span', { style: { width: '16px', borderTop: '1px solid var(--rust)', display: 'inline-block', transform: 'rotate(-30deg)' } }), 'heading joined to its name']]));
  const right = h('div', { class: 'panel' }, h('div', { class: 'ptitle' }, 'the annotated transcription', h('span', { class: 'lbl' }, 'one line per entry, recognition errors included')), lines);
  el.append(h('div', { class: 'two even' }, left, right));
  // the reading order plays once by itself, the first time a vertical page comes into view
  if (vObs) { vObs.disconnect(); vObs = null; }
  if (!S.vplayed && !reduceMotion() && units.length > 1) {
    vObs = new IntersectionObserver(es => {
      if (!es.some(e => e.isIntersecting) || timer) return;
      vObs.disconnect(); vObs = null;
      setTimeout(() => { if (play.isConnected && !timer && !S.vplayed) play.click(); }, 400);
    }, { threshold: 0.5 });
    vObs.observe(v.el);
  }
}
let vObs = null;

function bandSplit(text) {
  const out = []; let curB = null;
  text.split('\n').forEach(l => {
    const m = /^\[row(\d+)\]/.exec(l.trim()), rm = /^\[remark column (\d+)\]/.exec(l.trim());
    if (m) { curB = { band: +m[1], lines: [] }; out.push(curB); }
    else if (rm) { curB = { remark: +rm[1], lines: [] }; out.push(curB); }
    else if (curB && l.trim()) curB.lines.push(l.trim());
  });
  return out;
}

function readerHorizontal(el, pg, P) {
  const ch = P.chars, H5 = P.horizontal, mr = pg.W * 0.1;
  const v = pageView(pg, { margin: { r: mr } });
  const mode = S.hmode;
  const g = s('g', {}); v.ov.append(g);
  const bandEls = [];
  if (mode === 'raw') {
    H5.raw.forEach(r => g.append(s('rect', { x: 6, y: r.y1, width: pg.W - 12, height: r.y2 - r.y1, rx: 3, fill: 'none', style: { stroke: 'var(--rust)', strokeDasharray: '6 4' }, 'stroke-width': 1.5 })));
  } else {
    const rr = pg.W * 0.024, xr = pg.W + mr * .5;
    const nonEmpty = H5.bands.map(b => b.chars.length > 0);
    g.append(s('path', { d: `M${xr} ${H5.bands[0].y1}V${H5.bands[H5.bands.length - 1].y2 - 6}`, style: { stroke: 'var(--accent)' }, 'stroke-width': 1.3 }), arrowHead(xr, H5.bands[H5.bands.length - 1].y2, 'down', rr * .9, 'var(--accent)'));
    H5.bands.forEach((b, i) => {
      const r2 = s('rect', { x: 5, y: b.y1 + 3, width: pg.W - 10, height: b.y2 - b.y1 - 6, rx: 3, style: { fill: 'var(--accent)', fillOpacity: .04, stroke: 'var(--accent)', strokeDasharray: nonEmpty[i] ? '' : '6 4' }, 'stroke-width': 1.6 });
      g.append(r2); bandEls.push(r2);
      const ym = (b.y1 + b.y2) / 2;
      g.append(s('line', { x1: pg.W - 5, y1: ym, x2: xr - rr, y2: ym, style: { stroke: 'var(--accent)' }, 'stroke-width': .9, 'stroke-dasharray': '1 2.2' }));
      g.append(disk(xr, ym, rr, i + 1, { hollow: !nonEmpty[i] }));
      // columns in the order read: one dot per column, right to left
      const cols = b.calls.flatMap(c => c.columns);
      if (cols.length > 1) {
        const pts = cols.map(col => { const bb = ubox(ch, col); return [(bb[0] + bb[2]) / 2, b.y1 + 14]; });
        g.append(s('polyline', { points: pts.map(p => p.join(',')).join(' '), fill: 'none', style: { stroke: 'var(--accent)' }, 'stroke-width': 1, opacity: .75 }));
        pts.forEach(p => g.append(s('circle', { cx: p[0], cy: p[1], r: pg.W * 0.0045, style: { fill: 'var(--accent)' } })));
      }
    });
    H5.remark.forEach(cl => g.append(rect(ubox(ch, cl), 4, { style: { fill: 'var(--rust)', fillOpacity: .06, stroke: 'var(--rust)' }, 'stroke-width': 1.8 })));
  }
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'What to show' },
    h('button', { type: 'button', 'aria-pressed': String(mode === 'raw'), onclick: () => { S.hmode = 'raw'; drawReader(); } }, 'detector output'),
    h('button', { type: 'button', 'aria-pressed': String(mode !== 'raw'), onclick: () => { S.hmode = 'final'; drawReader(); } }, 'settled bands, read'));
  const left = h('div', { class: 'panel' }, h('div', { class: 'ctrls' }, pagePicker(), seg), v.el,
    mode === 'raw'
      ? legend([[sw({ color: 'var(--rust)', borderStyle: 'dashed' }), `the detector’s boxes (${H5.raw.length}), before repair`]])
      : legend([[sw({ color: 'var(--accent)' }), 'band'], [sw({ color: 'var(--accent)', borderStyle: 'dashed' }), 'band with no text'], [sw({ color: 'var(--rust)' }), 'column crossing every band'], [h('span', { style: { width: '18px', borderTop: '1px solid var(--accent)', display: 'inline-block' } }), 'columns in reading order']]));
  // output, band by band
  const out = h('div', { class: 'lines', style: { maxHeight: '520px' } });
  bandSplit(P.text).forEach(b => {
    const isR = b.remark != null;
    const ln = h('div', { class: 'line' }, h('span', { class: 'badge sm' + (isR ? ' rust' : '') }, isR ? '×' : b.band),
      h('div', { style: { fontFamily: 'var(--cjk)' } }, b.lines.slice(0, 6).map(l => h('div', {}, tokenLine(l.replace(/】【/g, '').replace(/^(\S) (\S)(?= |$)/, '$1$2'), false))), b.lines.length > 6 ? h('div', { class: 'lbl' }, `… ${b.lines.length - 6} more columns`) : null));
    if (!isR && bandEls[b.band - 1]) {
      ln.addEventListener('pointerenter', () => { bandEls[b.band - 1].style.fillOpacity = .16; });
      ln.addEventListener('pointerleave', () => { bandEls[b.band - 1].style.fillOpacity = .04; });
    }
    out.append(ln);
  });
  const right = h('div', {},
    h('div', { class: 'panel' }, h('div', { class: 'ptitle' }, 'the annotated transcription', h('span', { class: 'lbl' }, 'one stream per band, with its number; the column of notes apart')), out));
  el.append(h('div', { class: 'two even' }, left, right));
}

function readerPedigree(el, pg, P) {
  const ch = P.chars, PD = P.pedigree, ml = pg.W * 0.08;
  const v = pageView(pg, { margin: { l: ml }, canvas: true });
  const skel = s('image', { href: pg.img.replace(/page_/, 'skeleton_page_'), x: 0, y: 0, width: pg.W, height: pg.H, style: { display: 'none' } });
  v.svg.insertBefore(skel, v.ov);
  const g = s('g', {}), gs = s('g', {}); v.ov.append(g, gs);
  const nodeEls = PD.nodes.map((n, i) => {
    const r = s('rect', { x: n.x1 - 4, y: n.y1 - 4, width: n.x2 - n.x1 + 8, height: n.y2 - n.y1 + 8, rx: 3, class: 'hit', style: { fill: 'var(--gray)', fillOpacity: .1, stroke: 'var(--gray)' }, 'stroke-width': 1.2 });
    r.addEventListener('click', () => pour(i));
    onTip(r, () => `${zh(coreName(n.text) || n.text)}<br><span class="lbl">layer ${n.generation + 1}${PD.pours.some(p => p.parent === i && p.children.length) ? ' · select to trace his line alone' : ''}</span>`);
    g.append(r); return r;
  });
  // layer numbers on a rail at the left
  const layers = {};
  PD.nodes.forEach(n => (layers[n.generation] = layers[n.generation] || []).push((n.y1 + n.y2) / 2));
  const rr = pg.W * 0.022;
  Object.entries(layers).forEach(([gen, ys]) => g.append(disk(-ml / 2, sum(ys) / ys.length, rr, +gen + 1, { hollow: true })));
  const ctx = v.cv.getContext('2d');
  const css = (k, d) => getComputedStyle(document.documentElement).getPropertyValue(k).trim() || d;
  const accent = css('--accent', '#1c3f78');
  // each search, with the lowest point it reached and the line of its span drawn under it
  const P2 = PD.pours.map(p => { let maxY = 0; for (let k = 1; k < p.order.length; k += 2) maxY = Math.max(maxY, p.order[k]); return Object.assign({ n: p.order.length / 2, maxY }, p); });
  const pourOf = pi => P2.find(q => q.parent === pi);
  const NODE = {
    idle: { fill: 'var(--gray)', fillOpacity: .1, stroke: 'var(--gray)' },
    from: { fill: 'var(--rust)', fillOpacity: .22, stroke: 'var(--rust)' },
    son: { fill: 'var(--rust)', fillOpacity: .1, stroke: 'var(--rust)' },
    linked: { fill: 'var(--accent)', fillOpacity: .12, stroke: 'var(--accent)' },
  };
  const paintNode = (i, k) => { Object.assign(nodeEls[i].style, NODE[k]); nodeEls[i].setAttribute('stroke-width', k === 'from' ? 2.4 : k === 'idle' ? 1.2 : 1.8); };
  // searches are drawn opaque on layers of their own, then laid on the page at the opacity wanted
  const layer = () => { const c = h('canvas', { width: pg.W, height: pg.H }), x = c.getContext('2d'); x.fillStyle = accent; return { c, x }; };
  const doneL = layer(), frontL = layer();
  const lay = (L, a) => { ctx.globalAlpha = a; ctx.drawImage(L.c, 0, 0); ctx.globalAlpha = 1; };
  // the pixels a search has reached so far, and the newest of them, its front
  const dots = (x, p, upto) => { const o = p.order; for (let k = 0; k < upto; k++) x.fillRect(o[2 * k] - 2, o[2 * k + 1] - 2, 5, 5); };
  const front = (p, upto) => { const o = p.order; if (upto >= p.n) return; for (let k = Math.max(0, upto - 45); k < upto; k++) frontL.x.fillRect(o[2 * k] - 6, o[2 * k + 1] - 6, 13, 13); };
  // one frame: the layers already traced, faded, under the searches still running
  const frame = (active, doneA) => {
    ctx.clearRect(0, 0, pg.W, pg.H); frontL.x.clearRect(0, 0, pg.W, pg.H);
    if (doneA) lay(doneL, doneA);
    ctx.fillStyle = accent; active.forEach(([p, upto]) => { dots(ctx, p, upto); front(p, upto); });
    lay(frontL, .3);
  };
  // the span under a man, and a drop to each son inside it
  function spanMarks(p, into, pi) {
    const yb = p.maxY + PD.avg_w * 0.35, [a, b] = p.span;
    into.append(s('path', { d: `M${a} ${yb - 10}V${yb}H${b}V${yb - 10}`, fill: 'none', style: { stroke: 'var(--rust)' }, 'stroke-width': 2.2 }));
    p.children.forEach(ci => { const nd = PD.nodes[ci]; into.append(s('line', { x1: nd.cx, y1: Math.max(yb, 0), x2: nd.cx, y2: nd.y1 - 6, style: { stroke: 'var(--rust)' }, 'stroke-width': 1.2, 'stroke-dasharray': '3 3' })); });
    return yb;
  }
  let anim = null, wait = null;
  const halt = () => { if (anim) cancelAnimationFrame(anim); if (wait) clearTimeout(wait); anim = wait = null; };
  const resetView = () => { halt(); ctx.clearRect(0, 0, pg.W, pg.H); doneL.x.clearRect(0, 0, pg.W, pg.H); ctx.globalAlpha = 1; ctx.fillStyle = accent; clear(gs); nodeEls.forEach((_, i) => paintNode(i, 'idle')); rows.forEach(r => r.classList.remove('hl', 'pending', 'found')); };

  // one man: his search, his span and the sons inside it
  function pour(pi) {
    resetView(); setStatus('');
    rows.forEach(r => r.classList.toggle('hl', r.dataset.p == pi));
    const p = pourOf(pi);
    if (!p) { paintNode(pi, 'from'); return; }
    S.pour = pi;
    paintNode(pi, 'from');
    const t0 = performance.now(), dur = Math.min(2200, 500 + p.n * 0.35);
    const step = now => {
      const upto = Math.min(p.n, Math.floor((now - t0) / dur * p.n));
      frame([[p, upto]], 0);
      if (upto < p.n) { anim = requestAnimationFrame(step); return; }
      anim = null; spanMarks(p, gs);
      PD.nodes.forEach((nd, ci) => { if (nd.generation === PD.nodes[pi].generation + 1 && p.children.includes(ci)) paintNode(ci, 'son'); });
    };
    anim = requestAnimationFrame(step);
  }

  // the whole page: every man's search, one layer after the next
  const tracing = P2.filter(p => p.children.length);
  const waves = [...new Set(tracing.map(p => PD.nodes[p.parent].generation))].sort((a, b) => a - b).map(g => tracing.filter(p => PD.nodes[p.parent].generation === g));
  const linkedN = new Set(tracing.flatMap(p => [p.parent, ...p.children])).size, pairsN = sum(tracing.map(p => p.children.length));
  // the man being followed stays marked once the page is traced
  const fp = S.follow && finalById()[S.follow];
  const mineN = fp ? PD.nodes.findIndex(n => coreName(n.text).endsWith(fp.name)) : -1;
  function tour(instant) {
    resetView(); S.pour = null; S.toured = pg.id; replay.hidden = false;
    rows.forEach(r => r.classList.add('pending'));
    const done = [];
    let found = 0;
    doneL.x.fillStyle = accent;
    const markRows = p => rows.forEach(r => { if (r.dataset.p == p.parent) { r.classList.remove('pending', 'hl'); r.classList.add('found'); } });
    const finish = () => {
      frame([], .62); clear(gs);
      tracing.forEach(p => [p.parent, ...p.children].forEach(i => paintNode(i, 'linked')));
      rows.forEach(r => r.classList.remove('pending', 'hl'));
      if (mineN >= 0) { paintNode(mineN, 'from'); rows.forEach(r => { if (r.dataset.p == mineN) r.classList.add('hl'); }); }
      setStatus(h('span', {}, h('b', {}, pairsN), ' father–son links among ', h('b', {}, linkedN), ' men, traced from the lines alone'), true);
    };
    if (instant || reduceMotion()) { tracing.forEach(p => { done.push(p); dots(doneL.x, p, p.n); markRows(p); }); finish(); return; }
    let w = 0;
    const wave = () => {
      if (w >= waves.length) { finish(); return; }
      const W = waves[w], gen = PD.nodes[W[0].parent].generation, g2 = s('g', { style: { transition: 'opacity .6s' } }); gs.append(g2);
      gs.querySelectorAll('g').forEach(x => { if (x !== g2) x.style.opacity = 0; });
      // men placed by the layers already traced go back to the linked colour
      done.forEach(p => [p.parent, ...p.children].forEach(i => paintNode(i, 'linked')));
      W.forEach(p => paintNode(p.parent, 'from'));
      rows.forEach(r => { if (W.some(p => r.dataset.p == p.parent)) r.classList.add('hl'); });
      setStatus(h('span', {}, h('span', { class: 'badge sm hollow' }, gen + 1), ' → ', h('span', { class: 'badge sm hollow' }, gen + 2),
        ` tracing from ${W.length === 1 ? 'one man' : W.length + ' men'} · `, h('b', {}, found), ' links so far'));
      const maxN = Math.max(...W.map(p => p.n)), rate = maxN / Math.min(2600, 900 + maxN * 0.6), t0 = performance.now(), fin = new Set();
      const step = now => {
        const k = Math.floor((now - t0) * rate);
        frame(W.map(p => [p, Math.min(p.n, k)]), .3);
        W.forEach(p => {
          if (k >= p.n && !fin.has(p)) {
            fin.add(p); spanMarks(p, g2); found += p.children.length; markRows(p);
            p.children.forEach(ci => paintNode(ci, 'son'));
            setStatus(h('span', {}, h('span', { class: 'badge sm hollow' }, gen + 1), ' → ', h('span', { class: 'badge sm hollow' }, gen + 2),
              ` tracing from ${W.length === 1 ? 'one man' : W.length + ' men'} · `, h('b', {}, found), ' links so far'));
          }
        });
        if (fin.size < W.length) { anim = requestAnimationFrame(step); return; }
        anim = null; done.push(...W); W.forEach(p => dots(doneL.x, p, p.n)); w++;
        wait = setTimeout(wave, 700);
      };
      anim = requestAnimationFrame(step);
    };
    wave();
  }

  let showSkel = false;
  const tog = h('button', { class: 'btn', type: 'button', 'aria-pressed': 'false', onclick: () => { showSkel = !showSkel; skel.style.display = showSkel ? '' : 'none'; v.img.style.opacity = showSkel ? .18 : 1; tog.textContent = showSkel ? 'show the page' : 'show the structural ink'; } }, 'show the structural ink');
  const replay = h('button', { class: 'btn', type: 'button', onclick: () => tour(false) }, '▶ trace the whole page');
  const status = h('div', { class: 'tour-status', 'aria-live': 'polite' });
  function setStatus(content, final) { clear(status).append(content || ''); status.classList.toggle('on', !!content); status.classList.toggle('final', !!final); }
  // relations the reader returns
  const nm = i => coreName(PD.nodes[i].text) || PD.nodes[i].text;
  const rows = [];
  const list = h('div', { class: 'lines' });
  PD.relations.forEach(r => {
    const row = h('div', { class: 'line', 'data-p': r.parent, style: { cursor: 'pointer' }, onclick: () => pour(r.parent) },
      h('span', { class: 'zh', style: { fontSize: '17px', minWidth: '4em' } }, nm(r.parent)), h('span', { class: 'lbl' }, '→'),
      h('span', { class: 'zh', style: { fontSize: '16px' } }, r.children.map(nm).join('、')));
    rows.push(row); list.append(row);
  });
  const linked = new Set(PD.relations.flatMap(r => [r.parent, ...r.children]));
  const iso = PD.nodes.map((n, i) => i).filter(i => !linked.has(i));
  const right = h('div', { class: 'panel' },
    h('div', { class: 'ptitle' }, 'the annotated transcription', h('span', { class: 'lbl' }, 'father–son pairs; select one to trace it')),
    PD.relations.length ? list : h('div', { class: 'empty-note' }, 'The reader recovers no pairs from this pedigree: its layers are confused by the long title and the generation labels in the margin. Stage 2 corrects the pedigree against the image.'),
    iso.length ? h('p', { class: 'note' }, 'Left unlinked: ', h('span', { class: 'zh' }, iso.map(nm).join('、'))) : null,
    P.portals && P.portals.length ? h('p', { class: 'note' }, `Branches crossing a margin: ${P.portals.length}, recorded with the height at which they cross.`) : null);
  const stage = h('div', { class: 'pv-stage' }, v.el, status);
  const left = h('div', { class: 'panel' }, h('div', { class: 'ctrls' }, pagePicker(), replay, tog), stage,
    legend([[h('span', { class: 'badge sm hollow' }, '1'), 'generation layer'], [h('span', { style: { width: '14px', height: '4px', background: 'var(--accent)', display: 'inline-block' } }), 'the search from one man'], [sw({ color: 'var(--rust)' }), 'his span, and the sons inside it']]));
  el.append(h('div', { class: 'two wide-l' }, left, right));
  if (!tracing.length) replay.hidden = true;
  // a man chosen earlier is traced again; otherwise the whole page is traced once it comes into view
  if (pedObs) { pedObs.disconnect(); pedObs = null; }
  if (S.pour != null && pourOf(S.pour)) { setTimeout(() => pour(S.pour), 250); return; }
  if (!tracing.length) return;
  if (S.toured === pg.id) { tour(true); return; }
  rows.forEach(r => r.classList.add('pending'));
  pedObs = new IntersectionObserver(es => {
    if (!es.some(e => e.isIntersecting)) return;
    pedObs.disconnect(); pedObs = null;
    setTimeout(() => tour(false), 350);
  }, { threshold: 0.3 });
  pedObs.observe(v.el);
}
let pedObs = null;

/* ============================================================ 2.1 correct */
function diffHTML(runs) {
  return runs.map(([op, a, b]) => {
    if (op === 'eq') return esc(b);
    if (op === 'fix') return `<span class="fix" title="${esc(a)} → ${esc(b)}">${esc(b)}</span>`;
    if (op === 'ins') return `<span class="ins">${esc(b)}</span>`;
    if (op === 'del') return `<span class="del">${esc(a)}</span>`;
    if (op === 'mov') return `<span class="mov" title="moved here from later in the reader’s text">${esc(b)}</span>`;
    if (op === 'mvd') return `<span class="mvd" title="moved earlier">${esc(a)}</span>`;
    return `<span class="sub"><s>${esc(a)}</s><ins>${esc(b)}</ins></span>`;
  }).join('');
}
function diffStats(runs) {
  const c = { fix: 0, sub: 0, mov: 0, ins: 0, del: 0 };
  runs.forEach(([op, a, b]) => { if (op in c) c[op] += op === 'ins' || op === 'mov' ? b.length : op === 'del' ? a.length : 1; });
  return c;
}
const diffCounts = st => h('div', { class: 'stats' }, h('span', {}, h('b', {}, st.fix), 'resolved'), h('span', {}, h('b', {}, st.sub), 'corrected'),
  st.mov ? h('span', {}, h('b', {}, st.mov), 'moved') : null, h('span', {}, h('b', {}, st.ins), 'added'), h('span', {}, h('b', {}, st.del), 'dropped'));
// only the kinds of change that occur on the page are explained
const diffLegend = st => legend([
  [h('span', { class: 'diff' }, h('span', { class: 'fix' }, '祿')), 'uncertain character resolved'],
  [h('span', { class: 'diff' }, h('span', { class: 'sub' }, h('s', {}, '亂'), h('ins', {}, '配'))), 'misread, corrected'],
  st && st.mov ? [h('span', { class: 'diff' }, h('span', { class: 'mvd' }, '富公'), ' ', h('span', { class: 'mov' }, '富公')), 'moved into reading order'] : null,
  !st || st.ins ? [h('span', { class: 'diff' }, h('span', { class: 'ins' }, '二世')), 'added, not in the OCR'] : null,
  !st || st.del ? [h('span', { class: 'diff' }, h('span', { class: 'del' }, '五人')), 'dropped'] : null].filter(Boolean));

function drawCorrect() {
  const el = clear($('#b-correct')), pg = cur(), P = P5(pg), C = S.D.step6[pg.id];
  const caps = {
    vertical: 'A vision–language model receives the page image with the reader’s text and corrects one against the other: it resolves uncertain characters, repairs misreadings and untangles interleaved columns, but may not add characters the OCR engine did not find.',
    horizontal: 'The vision–language model corrects each band against the image, under the same rules: it resolves uncertain characters and repairs misreadings, but may not add characters the OCR engine did not find, nor move text from one band to another.',
    pedigree: 'A pedigree is corrected as a set of father–son pairs. The vision–language model checks each name and the notes beside it against the image and keeps the pairs the line tracing found, together with the branches that cross the margins.',
  };
  $('#cap-correct').textContent = caps[P.class];
  if (P.class === 'pedigree') return correctPedigree(el, pg, P, C);
  const v = pageView(pg, { narrow: true });
  let body, st = null;
  if (C.rows) {
    st = diffStats(C.rows.flatMap(r => r.diff));
    body = h('div', {},
      diffCounts(st),
      h('div', { class: 'diff' }, C.rows.map(r => [h('div', { class: 'bandhead' }, h('span', { class: 'badge sm' }, r.band), `band ${r.band}`), h('div', { html: diffHTML(r.diff) })])));
    P.horizontal.bands.forEach((b, i) => { if (b.chars.length) v.ov.append(s('rect', { x: 4, y: b.y1 + 3, width: pg.W - 8, height: b.y2 - b.y1 - 6, rx: 3, fill: 'none', style: { stroke: 'var(--accent)' }, 'stroke-width': 1.2 })); });
  } else if (C.diff) {
    st = diffStats(C.diff);
    body = h('div', {},
      diffCounts(st),
      h('div', { class: 'diff', html: diffHTML(C.diff) }));
  } else body = h('div', { class: 'empty-note' }, 'No text on this page.');
  el.append(h('div', { class: 'two' },
    h('div', { class: 'panel' }, h('div', { class: 'ctrls' }, pagePicker()), v.el),
    h('div', { class: 'panel' }, h('div', { class: 'ptitle' }, 'the reader’s text, corrected', h('span', { class: 'lbl' }, 'punctuation and brackets aside')), st ? diffLegend(st) : null, h('div', { style: { height: '8px' } }), body)));
}

function correctPedigree(el, pg, P, C) {
  const PD = P.pedigree, v = pageView(pg);
  const nodeOf = name => {
    const c = coreName(name), tail = c.slice(-2);
    let i = PD.nodes.findIndex(n => coreName(n.text) === c);
    if (i < 0 && tail.length === 2) i = PD.nodes.findIndex(n => coreName(n.text).endsWith(tail));
    return i;
  };
  const key = (a, b) => `${a}>${b}`;
  const reader = new Set(PD.relations.flatMap(r => r.children.map(c => key(r.parent, c))));
  const corr = new Set(), unmatched = [];
  (C.after.relationships || []).forEach(r => {
    const f = nodeOf(r.father);
    (r.children || []).forEach(c => { const k = nodeOf(c); if (f >= 0 && k >= 0) corr.add(key(f, k)); else unmatched.push([r.father, c]); });
  });
  PD.nodes.forEach(n => v.ov.append(s('rect', { x: n.x1 - 3, y: n.y1 - 3, width: n.x2 - n.x1 + 6, height: n.y2 - n.y1 + 6, rx: 3, style: { fill: 'var(--panel)', fillOpacity: .15, stroke: 'var(--gray)' }, 'stroke-width': 1 })));
  const edge = (k, st) => {
    const [a, b] = k.split('>').map(Number), A = PD.nodes[a], B = PD.nodes[b];
    const ym = (A.y2 + B.y1) / 2;
    v.ov.append(s('path', { d: `M${A.cx} ${A.y2 + 4}V${ym}H${B.cx}V${B.y1 - 4}`, fill: 'none', style: st, 'stroke-width': 2.4 }));
  };
  let both = 0, add = 0, rem = 0;
  for (const k of new Set([...reader, ...corr])) {
    if (reader.has(k) && corr.has(k)) { both++; edge(k, { stroke: 'var(--ink2)', opacity: .75 }); }
    else if (corr.has(k)) { add++; edge(k, { stroke: 'var(--accent)' }); }
    else { rem++; edge(k, { stroke: 'var(--rust)', strokeDasharray: '6 4' }); }
  }
  const rel = h('div', { class: 'lines' }, (C.after.relationships || []).map(r => h('div', { class: 'line' },
    h('span', { class: 'zh', style: { fontSize: '16px', minWidth: '5em' } }, coreName(r.father)), h('span', { class: 'lbl' }, '→'),
    h('span', { class: 'zh', style: { fontSize: '15px' } }, (r.children || []).map(coreName).join('、')))));
  el.append(h('div', { class: 'two wide-l' },
    h('div', { class: 'panel' }, h('div', { class: 'ctrls' }, pagePicker()), v.el,
      legend([[h('span', { style: { width: '18px', borderTop: '2.4px solid var(--ink2)', display: 'inline-block' } }), 'found by the reader and kept'], add ? [h('span', { style: { width: '18px', borderTop: '2.4px solid var(--accent)', display: 'inline-block' } }), 'added against the image'] : null, rem ? [h('span', { style: { width: '18px', borderTop: '2.4px dashed var(--rust)', display: 'inline-block' } }), 'removed'] : null].filter(Boolean))),
    h('div', { class: 'panel' },
      h('div', { class: 'stats' }, h('span', {}, h('b', {}, both), 'kept'), h('span', {}, h('b', {}, add), 'added'), h('span', {}, h('b', {}, rem), 'removed')),
      h('div', { class: 'ptitle' }, 'the corrected pedigree', h('span', { class: 'lbl' }, 'what the next step reads')), rel,
      null)));
}

/* ============================================================ 2.2 continuation */
function step7Units() {
  const U = S.D.step7.units, raw = S.D.step7.persons;
  // replay Step 7's context: each unit sees the last non-empty set of new records
  let tail = null;
  const out = [];
  const rid = (r, unitPages) => {
    if (r.record_type !== 'person') return null;
    const ks = new Set((r.source_pages || unitPages).map(pkey));
    const m = raw.find(p => p.name === r.name && (p.source_pages || []).some(x => ks.has(pkey(x))));
    return m ? m.id : null;
  };
  U.forEach(u => {
    const res = u.result || {}, ctxRecs = tail ? tail.map(t => Object.assign({}, t)) : [];
    const conts = (res.continuation || []).map(c => {
      let ci = c.prev_index ?? (ctxRecs.length - 1);
      if (ci < 0 || ci >= ctxRecs.length) ci = ctxRecs.length - 1;
      return Object.assign({}, c, { target: ctxRecs[ci] || null, ci });
    });
    conts.forEach(c => { if (c.target) { const t = tail[c.ci]; if (t.record_type === 'essay') t.content = (t.content || '') + c.append_text; else t.bio = (t.bio || '') + c.append_text; } });
    const news = (res.new_records || []).map((r, k) => Object.assign({}, r, { _id: rid(r, u.page_ids) || (r.record_type === 'essay' ? `essay:${u.key}:${k}` : null), _unit: u.key }));
    out.push({ key: u.key, pages: u.page_ids, row: u.row, ctx: ctxRecs, conts, news, source: u.source_text });
    if (news.length) tail = news.map(r => Object.assign({}, r));
  });
  // carry ids onto continuation targets
  out.forEach(u => u.conts.forEach(c => { if (c.target && !c.target._id) { const src = out.flatMap(x => x.news).find(r => r.name === c.target.name && r._unit === c.target._unit); if (src) c.target._id = src._id; } }));
  return out;
}

function drawCont() {
  const el = clear($('#b-cont')), L = S.layout;
  $('#cap-cont').textContent = L === 'horizontal'
    ? 'An entry continues into the same band of the next page, so each band is read as one stream across the pages, with its own chain of context. Select a record to see where its text lies.'
    : 'The LLM reads one page at a time, given the previous page’s records cut to their last 150 characters. It returns continuations, which extend one of those records, and new records, which become the context for the next page. Select a record.';
  const units = step7Units();
  if (L === 'horizontal') return contHorizontal(el, units);
  // few pages: wide columns holding two records a row; many pages: narrow ones
  const n = units.length, gap = 12, colW = n <= 3 ? 250 : 106, per = colW >= 200 ? 2 : 1, rowH = 30, top = 60;
  const bw = (colW - 16 - (per - 1) * 8) / per;
  const rowsOf = u => u.conts.length + Math.ceil(u.news.length / per);
  const W = n * colW + (n - 1) * gap, H = top + Math.max(...units.map(rowsOf)) * (rowH + 8) + 12;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, style: { width: '100%', maxWidth: `${W}px`, minWidth: `${Math.min(W, n * 80)}px`, display: 'block', margin: '0 auto' }, role: 'img', 'aria-label': 'records by page, with continuations' });
  const X = i => W - (i + 1) * colW - i * gap;            // right to left
  const pos = {};                                         // record id -> [x, y] of its left edge
  const recEls = [];
  units.forEach((u, i) => {
    const x = X(i), pg = pageByKey(pkey(u.pages[0]));
    svg.append(s('rect', { x, y: 0, width: colW, height: H, rx: 4, style: { fill: 'var(--ground)' } }));
    svg.append(s('text', { x: x + colW / 2, y: 22, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 600, style: { fill: 'var(--ink)', fontFamily: 'var(--serif)' } }, `page ${pg ? pg.label : ''}`));
    svg.append(s('text', { x: x + colW / 2, y: 40, 'text-anchor': 'middle', 'font-size': 11.5, style: { fill: 'var(--muted)', fontFamily: 'var(--caption)' } }, `${u.news.length} new${u.conts.length ? ` · ${u.conts.length} continued` : ''}`));
    let y = top;
    u.conts.forEach(c => {
      const g = s('g', { class: 'hit', onclick: () => { S.rec = c.target && c.target._id; drawContDetail(units); } });
      g.append(s('rect', { x: x + 8, y, width: colW - 16, height: rowH, rx: 3, style: { fill: 'var(--rust-soft)', stroke: 'var(--rust)', strokeDasharray: '4 3' }, 'stroke-width': 1.2 }));
      g.append(s('text', { x: x + colW / 2, y: y + 20, 'text-anchor': 'middle', 'font-size': 15, style: { fill: 'var(--rust)', fontFamily: 'var(--cjk)' } }, '… ' + (c.target ? (c.target.name || c.target.title || '(essay)') : '?')));
      svg.append(g);
      const tp = c.target && pos[c.target._id || c.target.title || c.target.name];
      if (tp) svg.append(s('path', { d: `M${x + colW - 8} ${y + rowH / 2}C${x + colW + gap} ${y + rowH / 2} ${tp[0] - gap - 10} ${tp[1]} ${tp[0] - 6} ${tp[1]}`, fill: 'none', style: { stroke: 'var(--rust)' }, 'stroke-width': 1.3, 'stroke-dasharray': '4 3' }), arrowHead(tp[0], tp[1], 'right', 6, 'var(--rust)'));
      y += rowH + 8;
    });
    u.news.forEach((r, k) => {
      const id = r._id || r.title || r.name, isE = r.record_type === 'essay';
      const bx = x + 8 + (k % per) * (bw + 8), by = y + Math.floor(k / per) * (rowH + 8);
      const me = id === rawOf(S.follow);
      const g = s('g', { class: 'hit', onclick: () => { S.rec = id; drawContDetail(units); } });
      const rr = s('rect', { x: bx, y: by, width: bw, height: rowH, rx: 3, style: { fill: isE ? 'var(--panel)' : 'var(--accent-soft)', stroke: isE ? 'var(--gray)' : 'var(--accent)' }, 'stroke-width': 1.2 });
      g.append(rr, s('text', { x: bx + bw / 2, y: by + 20, 'text-anchor': 'middle', 'font-size': isE ? 12 : 16, style: { fill: me ? 'var(--rust)' : 'var(--ink)', fontWeight: me ? 700 : 400, fontFamily: isE ? 'var(--caption)' : 'var(--cjk)' } }, isE ? (r.title ? r.title.slice(0, per > 1 ? 5 : 7) + '…' : 'essay, no title') : r.name));
      recEls.push([id, rr]);
      svg.append(g);
      pos[id] = [bx, by + rowH / 2];
    });
  });
  const wrap = h('div', { style: { overflowX: 'auto' } }, svg);
  const detail = h('div', { id: 'cont-detail', style: { marginTop: '14px' } });
  el.append(h('div', { class: 'panel' }, h('div', { class: 'ptitle' }, 'records, page by page', h('span', { class: 'lbl' }, 'pages right to left · dashed: text that continues a record of the previous page')), wrap,
    legend([[sw({ color: 'var(--accent)', background: 'var(--accent-soft)' }), 'new person record'], [sw({ color: 'var(--gray)' }), 'new essay record'], [sw({ color: 'var(--rust)', background: 'var(--rust-soft)', borderStyle: 'dashed' }), 'continuation of a record on the previous page']])), detail);
  S._recEls = recEls;
  if (!S.rec) { const c = units.find(u => u.conts.some(c2 => c2.target && c2.target.record_type === 'person')); S.rec = c ? c.conts.find(c2 => c2.target && c2.target.record_type === 'person').target._id : null; }
  drawContDetail(units);
}

function assembled(recId, units) {
  // the pieces of one record, page by page
  const pieces = [];
  units.forEach(u => {
    u.news.forEach(r => { if ((r._id || r.title || r.name) === recId) pieces.push({ page: u.pages[0], text: r.bio || r.content || '', kind: 'new', unit: u }); });
    u.conts.forEach(c => { if (c.target && (c.target._id || c.target.title || c.target.name) === recId) pieces.push({ page: u.pages[0], text: c.append_text, kind: 'cont', unit: u, c }); });
  });
  return pieces;
}

function drawContDetail(units) {
  const el = $('#cont-detail'); if (!el) return; clear(el);
  (S._recEls || []).forEach(([id, r]) => r.setAttribute('stroke-width', id === S.rec ? 2.6 : 1.2));
  const pieces = assembled(S.rec, units);
  if (!pieces.length) return;
  const first = pieces[0], name = (first.unit.news.find(r => (r._id || r.title || r.name) === S.rec) || {}).name || '';
  const bio = h('div', { class: 'bio' });
  pieces.forEach((p, i) => {
    if (i) bio.append(h('span', { class: 'brk', title: 'page break' }));
    const pg = pageByKey(pkey(p.page));
    bio.append(h('span', { class: 'pchip' }, `page ${pg ? pg.label : ''}`), h('span', { style: p.kind === 'cont' ? { background: 'var(--rust-soft)' } : {} }, p.text.trim()));
  });
  const blocks = [h('div', { class: 'ptitle' }, 'the record as assembled', h('span', { class: 'lbl' }, 'each piece labeled with the page it was read on')), bio];
  const cont = pieces.find(p => p.kind === 'cont');
  const ctxBox = (ctx, from, mark) => h('div', { class: 'ctx' }, h('div', { class: 'ptitle' }, `what the LLM saw from page ${from ? from.label : ''}`, h('span', { class: 'lbl' }, 'its records, each cut to the last 150 characters')),
    ctx.length ? h('div', { style: { maxHeight: '380px', overflowY: 'auto' } }, ctx.map((r, i) => {
      const text = r.bio || r.content || '', t = text.length > 150 ? text.slice(-150) : text;
      return h('div', { style: { padding: '6px 8px', margin: '6px 0', borderRadius: '4px', border: i === mark ? '1.5px solid var(--rust)' : '1px solid var(--hair)', background: 'var(--panel)' } },
        h('div', { class: 'lbl' }, `record ${i}${r.name ? ' · ' : ''}`, r.name ? h('span', { class: 'zh' }, r.name) : (r.title ? h('span', { class: 'zh' }, r.title) : null)),
        h('div', { class: 'tail' }, text.length > 150 ? h('span', { class: 'ell' }, '…') : null, t.replace(/\n/g, ' ')));
    })) : h('div', { class: 'note' }, 'Nothing: this is the first page read.'));
  if (cont) {
    const pgPrev = pageByKey(pkey(first.page)), pgCur = pageByKey(pkey(cont.page));
    blocks.push(h('div', { class: 'two even', style: { marginTop: '14px' } }, ctxBox(cont.unit.ctx, pgPrev, cont.c.ci),
      h('div', { class: 'ctx' }, h('div', { class: 'ptitle' }, `what it returned for page ${pgCur ? pgCur.label : ''}`),
        h('div', { class: 'arrowtxt' }, `continuation of record ${cont.c.ci}`),
        h('div', { class: 'kv' }, h('span', { class: 'k' }, 'text to append'), h('span', { class: 'zh' }, cont.c.append_text.trim().replace(/\n/g, ' ')),
          ...Object.entries(cont.c.update_fields || {}).filter(([, v]) => v != null && !(Array.isArray(v) && !v.length)).flatMap(([k, v]) => [h('span', { class: 'k' }, `update ${k}`), h('span', { class: 'zh' }, Array.isArray(v) ? v.join('、') : String(v))])),
        h('p', { class: 'note' }, 'The code appends the text and adds this page to the record’s source pages. The decision follows the tests of the prompt: the page must open by completing a cut sentence or with the next part of an unfinished entry, and never with a new title or a new person.'))));
  } else {
    const ui = units.indexOf(first.unit), prevU = ui > 0 ? units[ui - 1] : null;
    const pgPrev = prevU ? pageByKey(pkey(prevU.pages[0])) : null, pgCur = pageByKey(pkey(first.page));
    blocks.push(h('div', { class: 'two even', style: { marginTop: '14px' } }, ctxBox(first.unit.ctx, pgPrev, -1),
      h('div', { class: 'ctx' }, h('div', { class: 'ptitle' }, `what it returned for page ${pgCur ? pgCur.label : ''}`),
        h('div', { class: 'arrowtxt', style: { color: 'var(--accent)' } }, first.unit.conts.length ? 'a continuation of an earlier record, then new records' : 'new records only'),
        h('p', { class: 'note' }, first.unit.conts.length ? 'This record is new: the page’s opening text went to the record it continues, and this entry starts after it.' : 'Nothing on this page continues the records it was shown, so every entry on it starts a record of its own.'))));
  }
  el.append(h('div', { class: 'panel' }, ...blocks));
}

function contHorizontal(el, units) {
  const pages = S.D.pages, n = pages.length, bands = 5;
  const cellW = 236, gap = 16, laneH = 132, W = n * cellW + (n - 1) * gap + 40, H = bands * laneH + 30;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, style: { width: '100%', minWidth: `${W * .75}px` }, role: 'img', 'aria-label': 'bands read across pages' });
  const X = i => W - 40 - (i + 1) * cellW - i * gap;
  pages.forEach((pg, i) => svg.append(s('text', { x: X(i) + cellW / 2, y: 16, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 600, style: { fill: 'var(--ink)', fontFamily: 'var(--serif)' } }, `page ${pg.label}`)));
  const E = S.D.entries, fin = S.D.final, idmap = S.D.resolve.id_map || {};
  const recEls = [];
  for (let b = 0; b < bands; b++) {
    const y0 = 26 + b * laneH, u = units.find(x => x.row == b + 1 || x.key.endsWith(`_r${b + 1}`));
    svg.append(disk(W - 18, y0 + 34, 11, b + 1));
    pages.forEach((pg, i) => {
      const BD = P5(pg).horizontal.bands[b]; if (!BD) return;
      const x = X(i), bh = BD.y2 - BD.y1, sc = cellW / pg.W, ih = Math.min(80, bh * sc);
      const inner = s('svg', { x, y: y0, width: cellW, height: ih, viewBox: `0 ${BD.y1} ${pg.W} ${ih / sc}`, preserveAspectRatio: 'xMidYMin slice' },
        s('image', { href: pg.img, x: 0, y: 0, width: pg.W, height: pg.H, style: { filter: 'var(--scan-filter)' } }));
      svg.append(inner, s('rect', { x, y: y0, width: cellW, height: ih, fill: 'none', style: { stroke: BD.chars.length ? 'var(--accent)' : 'var(--hair)' }, 'stroke-width': 1 }));
    });
    // the stream: one arrow through the lane, right to left
    svg.append(s('path', { d: `M${W - 34} ${y0 + 86}H${X(n - 1) + 6}`, style: { stroke: 'var(--accent)' }, 'stroke-width': 1, opacity: .6 }), arrowHead(X(n - 1), y0 + 86, 'left', 6, 'var(--accent)'));
    if (!u) continue;
    // each record under the lane, where its characters lie
    u.news.forEach((r, k) => {
      const fid = idmap[r._id]; if (!fid || !E[fid]) return;
      const yy = y0 + 92 + (k % 2) * 17;
      const segs = [];
      pages.forEach((pg, i) => {
        const idx = E[fid][pg.id]; if (!idx) return;
        const P = P5(pg), bb = ubox(P.chars, idx), sc = cellW / pg.W;
        segs.push([X(i) + bb[0] * sc, X(i) + bb[2] * sc]);
      });
      if (!segs.length) return;
      const g = s('g', { class: 'hit', onclick: () => { S.rec = r._id; drawContDetailH(units); } });
      segs.forEach(([a, c]) => { const rr = s('rect', { x: a, y: yy, width: Math.max(8, c - a), height: 12, rx: 2, style: { fill: 'var(--accent-soft)', stroke: 'var(--accent)' }, 'stroke-width': 1.1 }); g.append(rr); recEls.push([r._id, rr]); });
      for (let j = 1; j < segs.length; j++) g.append(s('line', { x1: segs[j - 1][0], y1: yy + 6, x2: segs[j][1], y2: yy + 6, style: { stroke: 'var(--accent)' }, 'stroke-width': 1, 'stroke-dasharray': '3 3' }));
      const mid = segs[0];
      g.append(s('text', { x: (mid[0] + mid[1]) / 2, y: yy + 10.5, 'text-anchor': 'middle', 'font-size': 11.5, style: { fill: 'var(--ink)', fontFamily: 'var(--cjk)' } }, r.name));
      onTip(g, () => `${zh(r.name)} <span class="lbl">band ${b + 1}${segs.length > 1 ? ' · crosses a page break' : ''}</span>`);
      svg.append(g);
    });
  }
  S._recEls = recEls;
  el.append(h('div', { class: 'panel' }, h('div', { class: 'ptitle' }, 'five bands, read across the pages', h('span', { class: 'lbl' }, 'each lane is one band; bars mark where each record’s characters lie; dashed: across a page break')),
    h('div', { style: { overflowX: 'auto' } }, svg)), h('div', { id: 'cont-detail', style: { marginTop: '14px' } }));
  if (!S.rec) {
    const all = units.flatMap(u => u.news);
    const cross = all.find(r => { const f = idmap[r._id]; return f && E[f] && Object.keys(E[f]).length > 1; });
    S.rec = (cross || all[0] || {})._id;
  }
  drawContDetailH(units);
}

function drawContDetailH(units) {
  const el = $('#cont-detail'); if (!el) return; clear(el);
  (S._recEls || []).forEach(([id, r]) => r.setAttribute('stroke-width', id === S.rec ? 2.6 : 1.1));
  const u = units.find(x => x.news.some(r => r._id === S.rec)); if (!u) return;
  const r = u.news.find(x => x._id === S.rec), fid = (S.D.resolve.id_map || {})[r._id], E = S.D.entries[fid] || {};
  const views = S.D.pages.filter(pg => E[pg.id]).map(pg => {
    const v = pageView(pg); v.ov.append(rect(ubox(P5(pg).chars, E[pg.id]), 5, { style: { fill: 'var(--accent)', fillOpacity: .12, stroke: 'var(--accent)' }, 'stroke-width': 2 }));
    return h('div', {}, h('div', { class: 'lbl' }, `page ${pg.label}`), v.el);
  });
  el.append(h('div', { class: 'panel' }, h('div', { class: 'ptitle' }, h('span', { class: 'zh', style: { fontSize: '18px' } }, r.name), h('span', { class: 'lbl' }, `read in band ${u.row || u.key.slice(-1)} across ${u.pages.length} pages`)),
    h('div', { class: 'two even' }, h('div', { style: { display: 'grid', gridTemplateColumns: `repeat(${views.length}, minmax(0,1fr))`, gap: '10px', direction: 'rtl' } }, views),
      h('div', {}, h('div', { class: 'bio' }, (r.bio || '').trim()), h('p', { class: 'note' }, 'The band’s text on every page it spans is given to the LLM in one piece, so an entry cut by the page edge arrives whole. Context carries over only between windows of pages, band by band.')))));
}

/* where each character of a record came from (build/export.py: provenance) */
function provHTML(fid, bio) {
  const pv = (S.D.provenance || {})[fid];
  if (!pv || S.layout === 'pedigree' || pv.length !== bio.length) return esc(bio);
  let out = '', cur = null;
  for (let i = 0; i < bio.length; i++) {
    const m = pv[i] === 'a' ? 'pa' : pv[i] === 'f' ? 'pf' : null;
    if (m !== cur) { if (cur) out += '</span>'; if (m) out += `<span class="${m}">`; cur = m; }
    out += esc(bio[i]);
  }
  return out + (cur ? '</span>' : '');
}
const provCount = (fid, bio) => { const pv = (S.D.provenance || {})[fid] || ''; return [...pv].filter(c => c === 'a').length; };
function provLegend() {
  if (S.layout === 'pedigree') return h('p', { class: 'note' }, 'A pedigree has no prose: each record holds the name and the notes printed beside it, and its father and sons are the lines the reader traced.');
  const anyAdded = Object.values(S.D.provenance || {}).some(v => v.includes('a'));
  return h('div', { class: 'provleg' },
    h('span', {}, h('i', {}, '字'), 'has a box on the page'),
    h('span', {}, h('i', { style: { boxShadow: 'inset 0 -2px 0 var(--accent-mid)' } }, '統'), 'box read otherwise by OCR, corrected in Stage 2'),
    anyAdded ? h('span', {}, h('i', { style: { color: 'var(--rust)', background: 'var(--rust-soft)', boxShadow: 'inset 0 -1.5px 0 var(--rust)' } }, '字'), 'no box on the page') : null);
}

/* ============================================================ 2.3 record */
function highlightBio(bio, needles) {
  if (!needles.length) return esc(bio);
  const marks = new Array(bio.length).fill(false);
  needles.filter(Boolean).forEach(nd => { let i = bio.indexOf(nd); while (i >= 0) { for (let k = 0; k < nd.length; k++) marks[i + k] = true; i = bio.indexOf(nd, i + nd.length); } });
  let out = '', open = false;
  for (let i = 0; i < bio.length; i++) {
    if (marks[i] && !open) { out += '<mark>'; open = true; }
    if (!marks[i] && open) { out += '</mark>'; open = false; }
    out += esc(bio[i]);
  }
  return out + (open ? '</mark>' : '');
}
const GEN_RE = n => [`${cnNum(n)}世`, `第${cnNum(n)}世`];
const ORD = ['', '長', '次', '三', '四', '五', '六', '七', '八', '九', '十'];
function drawRecord() {
  const el = clear($('#b-record')), raw = S.D.step7.persons;
  if (!S.recView || !raw.find(p => p.id === S.recView)) {
    const best = raw.filter(p => p.record_type === 'person').sort((a, b) => ((b.sons || []).length * 20 + (b.source_pages || []).length * 30 + (b.bio || '').length / 10) - ((a.sons || []).length * 20 + (a.source_pages || []).length * 30 + (a.bio || '').length / 10))[0];
    S.recView = best && best.id;
  }
  const p = raw.find(x => x.id === S.recView);
  const chips = h('div', { class: 'pp', style: { marginBottom: '12px' } }, raw.map(x => h('button', { type: 'button', 'aria-pressed': String(x.id === S.recView), onclick: () => { S.recView = x.id; drawRecord(); } }, x.name)));
  const fidR = rawToFinal(p.id), finR = S.D.final.find(x => x.id === fidR);
  const base = () => finR && finR.bio === p.bio ? provHTML(fidR, p.bio || '') : esc(p.bio || '');
  const bio = h('div', { class: 'bio', html: base() });
  const rows = [
    ['name', p.name, 'the personal name (hui)', [p.name]],
    ['aliases', (p.aliases || []).join('、'), 'courtesy and style names', p.aliases || []],
    ['father', p.father, 'as cited in the entry', [p.father]],
    ['adoptive father', p.adoptive_father, 'where the entry names one', [p.adoptive_father]],
    ['sons', (p.sons || []).join('、'), 'exactly as printed', p.sons || []],
    ['generation', p.generation, 'only where stated with shi 世', p.generation ? GEN_RE(p.generation) : []],
    ['birth order', p.birth_order, 'rank among his brothers', p.birth_order ? [`${ORD[p.birth_order] || ''}子`, `${ORD[p.birth_order] || ''}房`] : []],
    ['order name', p.order_name, 'hangdi identifier', [p.order_name]],
    ['source pages', (p.source_pages || []).map(x => { const pg = pageByKey(pkey(x)); return pg ? pg.label : x; }).filter((v, i, a) => a.indexOf(v) === i).join(' · '), 'supplied by code', []],
  ];
  const card = h('div', { class: 'card' }, rows.map(([k, v, note, needles]) => {
    const row = h('div', { class: 'row' }, h('span', { class: 'k' }, k, h('small', {}, note)),
      h('span', { class: 'v' }, v == null || v === '' ? h('span', { class: 'none' }, '—') : String(v)));
    row.addEventListener('pointerenter', () => { bio.innerHTML = highlightBio(p.bio || '', needles.filter(Boolean)); });
    row.addEventListener('pointerleave', () => { bio.innerHTML = base(); });
    return row;
  }));
  const essays = S.D.step7.essays || [], dec = S.D.step7.essay_decisions || [];
  const essayBox = essays.length ? h('div', { class: 'panel', style: { marginTop: '14px' } }, h('div', { class: 'ptitle' }, 'essay records', h('span', { class: 'lbl' }, 'reviewed once more by the LLM at the end of the book')),
    essays.map((e, i) => {
      const d = dec.find(x => x.index === i) || {};
      return h('div', { class: 'line' }, h('span', { class: 'pchip', style: { color: d.action === 'discard' ? 'var(--rust)' : 'var(--accent)', borderColor: 'currentColor' } }, d.action === 'discard' ? 'discarded' : d.action === 'merge' ? 'merged' : 'kept'),
        h('div', {}, h('div', {}, e.title ? h('span', { class: 'zh' }, e.title) : h('i', {}, 'untitled')), h('div', { class: 'zh lbl', style: { fontSize: '14px' } }, (e.content || '').replace(/\n/g, '').slice(0, 60) + '…'),
          d.action === 'discard' ? h('div', { class: 'note' }, 'a heading copied as an essay, with no body of its own') : d.action === 'keep' && !e.title ? h('div', { class: 'note' }, 'the last page of a preface; its opening lies before these pages') : null));
    })) : null;
  el.append(chips, h('div', { class: 'two even' }, card, h('div', {}, bio, provLegend(), h('p', { class: 'note' }, 'Point at a field on the left to see the words it was read from. The entry text is kept whole, so every field can be checked against it and anything not extracted here can still be coded from it.'))));
  if (essayBox) el.append(essayBox);
}

/* ============================================================ 3.x shared */
function treeOrder() {
  const F = S.D.final, byId = Object.fromEntries(F.map(p => [p.id, p]));
  const kids = id => (byId[id].son_ids || []).map(k => byId[k]).filter(Boolean).sort((a, b) => (a.birth_order || 99) - (b.birth_order || 99));
  const roots = F.filter(p => !p.father_id || !byId[p.father_id]).sort((a, b) => (a.generation ?? 99) - (b.generation ?? 99) || (a.birth_order || 99) - (b.birth_order || 99));
  const out = [], seen = new Set();
  const walk = p => { if (seen.has(p.id)) return; seen.add(p.id); out.push(p); kids(p.id).forEach(walk); };
  roots.forEach(walk); F.forEach(walk);
  return out;
}
const rawToFinal = id => (S.D.resolve.id_map || {})[id];

/* ============================================================ 3.1 dates */
const TRAD = { 永乐: '永樂', 正统: '正統', 天顺: '天順', 隆庆: '隆慶', 万历: '萬曆', 天启: '天啟', 崇祯: '崇禎', 顺治: '順治', 嘉庆: '嘉慶', 咸丰: '咸豐', 光绪: '光緒', 宣统: '宣統', 至正: '至正' };
const trad = t => TRAD[t] || t;
function datesOf() {
  // birth/death years by final id, with the expression the model transcribed
  const T = S.D.transcriptions || {}, out = {};
  const DC = S.D.resolve.date_constraints || {};
  const P6 = (S.D.resolve.phase6 || {}).nodes || {};
  for (const [rid, n] of Object.entries(P6)) {
    const fid = rawToFinal(rid); if (!fid) continue;
    out[fid] = { birth: n.birth, death: n.death };
  }
  for (const v of Object.values(T)) {
    const p = v && v.parsed; if (!p) continue;
    const fid = rawToFinal(p.person_id); if (!fid) continue;
    out[fid] = Object.assign(out[fid] || {}, {
      bexp: [p.birth_reign, p.birth_year_in_reign ? `${p.birth_year_in_reign}年` : '', p.birth_ganzhi, p.birth_month ? `${p.birth_month}月` : ''].filter(Boolean).join(' '),
      dexp: [p.death_reign, p.death_year_in_reign ? `${p.death_year_in_reign}年` : '', p.death_ganzhi, p.death_month ? `${p.death_month}月` : ''].filter(Boolean).join(' '),
      breign: p.birth_reign,
    });
  }
  return out;
}
function drawDates() {
  const el = clear($('#b-dates')), order = treeOrder(), D = datesOf();
  const ys = Object.values(D).flatMap(d => [d.birth, d.death]).filter(Boolean);
  if (!ys.length) { el.append(h('div', { class: 'empty-note' }, 'No entry on these pages carries a date the pipeline can convert.')); return; }
  const y0 = Math.floor((Math.min(...ys) - 8) / 10) * 10, y1 = Math.ceil((Math.max(...ys) + 8) / 10) * 10;
  const rowH = 22, W = 900, L = 90, R = 20, top = 58, H = top + order.length * rowH + 30;
  const X = y => L + (y - y0) / (y1 - y0) * (W - L - R);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, style: { minWidth: '680px' }, role: 'img', 'aria-label': 'birth and death years on the calendar, with reign periods' });
  // reigns
  const rg = (S.D.reigns || []).filter(r => r[2] >= y0 && r[1] <= y1);
  rg.forEach((r, i) => {
    const a = X(Math.max(r[1], y0)), b = X(Math.min(r[2] + 1, y1));
    svg.append(s('rect', { x: a, y: 18, width: Math.max(0, b - a), height: H - 38, style: { fill: i % 2 ? 'var(--ground)' : 'var(--panel)' } }));
    if (b - a > 26) svg.append(s('text', { x: (a + b) / 2, y: 34, 'text-anchor': 'middle', 'font-size': 13, style: { fill: 'var(--ink2)', fontFamily: 'var(--cjk)' } }, trad(r[0])));
  });
  for (let y = Math.ceil(y0 / 50) * 50; y <= y1; y += 50) {
    svg.append(s('line', { x1: X(y), x2: X(y), y1: top - 10, y2: H - 22, style: { stroke: 'var(--hair)' }, 'stroke-dasharray': '2 3' }));
    svg.append(s('text', { x: X(y), y: H - 6, 'text-anchor': 'middle', 'font-size': 12, style: { fill: 'var(--muted)', fontFamily: 'var(--caption)', fontVariantNumeric: 'tabular-nums' } }, y));
  }
  order.forEach((p, i) => {
    const d = D[p.id] || {}, y = top + i * rowH + rowH / 2;
    if (p.id === S.follow) svg.append(s('rect', { x: 4, y: y - rowH / 2 + 1, width: W - 8, height: rowH - 2, rx: 3, style: { fill: 'var(--rust-soft)', opacity: .55 } }));
    svg.append(s('text', { x: L - 12, y: y + 5, 'text-anchor': 'end', 'font-size': 15, style: { fill: p.id === S.follow ? 'var(--rust)' : 'var(--ink)', fontWeight: p.id === S.follow ? 700 : 400, fontFamily: 'var(--cjk)' } }, p.name));
    const g = s('g', { class: 'hit' });
    if (d.birth && d.death) g.append(s('line', { x1: X(d.birth), x2: X(d.death), y1: y, y2: y, style: { stroke: 'var(--accent)' }, 'stroke-width': 5, 'stroke-linecap': 'round', opacity: .35 }));
    if (d.birth) g.append(s('circle', { cx: X(d.birth), cy: y, r: 5, style: { fill: 'var(--accent)' } }));
    if (d.death) g.append(s('circle', { cx: X(d.death), cy: y, r: 4, style: { fill: 'var(--panel)', stroke: 'var(--accent)' }, 'stroke-width': 1.6 }));
    if (!d.birth && !d.death) g.append(s('text', { x: L + 4, y: y + 4, 'font-size': 12, style: { fill: 'var(--gray)', fontFamily: 'var(--caption)' } }, 'no date'));
    onTip(g, () => `${zh(p.name)}<br>${d.bexp ? `born ${zh(d.bexp)} → <b>${d.birth ?? 'no year'}</b><br>` : ''}${d.dexp ? `died ${zh(d.dexp)} → <b>${d.death ?? 'no year'}</b>` : ''}`);
    svg.append(g);
  });
  el.append(h('div', { class: 'panel' }, h('div', { class: 'ptitle' }, 'lifespans on the calendar', h('span', { class: 'lbl' }, 'bands: reign periods · point at a row for the date as written')),
    h('div', { style: { overflowX: 'auto' } }, svg), legend([[h('span', { style: { width: '10px', height: '10px', borderRadius: '50%', background: 'var(--accent)', display: 'inline-block' } }), 'birth'], [h('span', { style: { width: '9px', height: '9px', borderRadius: '50%', border: '1.6px solid var(--accent)', display: 'inline-block' } }), 'death']]),
    h('p', { class: 'note' }, 'The years are used only as constraints: they rule out merges and links that no genealogy could contain, such as a father born after his son.')));
}

/* ============================================================ 3.2 merge */
function drawMerge() {
  const el = clear($('#b-merge')), order = treeOrder(), F = S.D.final, byId = Object.fromEntries(F.map(p => [p.id, p]));
  const pages = S.D.pages, E = S.D.entries;
  const ownPages = p => { const e = E[p.id]; if (e) return Object.keys(e); return (p.source_pages || []).map(x => (pageByKey(pkey(x)) || {}).id).filter(Boolean); };
  const W = 150 + pages.length * 62, rowH = 26, top = 44, H = top + order.length * rowH + 10;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, style: { width: `${W}px`, maxWidth: '100%' }, role: 'img', 'aria-label': 'where each man is mentioned' });
  const X = i => W - 30 - i * 62;
  pages.forEach((pg, i) => svg.append(s('text', { x: X(i), y: 22, 'text-anchor': 'middle', 'font-size': 13, style: { fill: 'var(--ink)', fontFamily: 'var(--serif)' } }, pg.label)));
  svg.append(s('text', { x: W - 30 - (pages.length - 1) * 62 - 36, y: 22, 'text-anchor': 'end', 'font-size': 12, style: { fill: 'var(--muted)', fontFamily: 'var(--caption)' } }, 'pages'));
  order.forEach((p, r) => {
    const y = top + r * rowH;
    if (p.id === S.follow) svg.append(s('rect', { x: 4, y: y - rowH / 2 + 2, width: W - 8, height: rowH - 4, rx: 3, style: { fill: 'var(--rust-soft)', opacity: .6 } }));
    svg.append(s('text', { x: 16, y: y + 5, 'font-size': 15, style: { fill: p.id === S.follow ? 'var(--rust)' : 'var(--ink)', fontWeight: p.id === S.follow ? 700 : 400, fontFamily: 'var(--cjk)' } }, p.name));
    const marks = [];
    // the page of an entry on which a name is printed; else the entry's first page
    const where = (q, name) => {
      const ps = ownPages(q);
      const hit = ps.filter(id => { const e = (E[q.id] || {})[id]; if (!e) return false; const P = S.D.step5[id]; return e.map(i => P.chars[i].t).join('').includes(name); });
      return hit.length ? hit : ps.slice(0, 1);
    };
    ownPages(p).forEach(id => marks.push([pages.findIndex(x => x.id === id), 'own']));
    const f = byId[p.father_id];
    if (f && (f.sons || []).includes(p.name)) where(f, p.name).forEach(id => marks.push([pages.findIndex(x => x.id === id), 'list']));
    (p.son_ids || []).forEach(k => { const c = byId[k]; if (c && (c.stated_fathers || [c.stated_father]).some(n => n === p.name || (p.aliases || []).includes(n))) where(c, p.name).forEach(id => marks.push([pages.findIndex(x => x.id === id), 'cited'])); });
    const xs = marks.filter(m => m[0] >= 0).map(m => X(m[0]));
    if (xs.length > 1) svg.append(s('line', { x1: Math.min(...xs), x2: Math.max(...xs), y1: y, y2: y, style: { stroke: 'var(--hair)' }, 'stroke-width': 2 }));
    const seen = {};
    marks.filter(m => m[0] >= 0).forEach(([i, kind]) => {
      const k = `${i}${kind}`; if (seen[k]) return; seen[k] = 1;
      const off = kind === 'own' ? 0 : kind === 'list' ? -13 : 13, x = X(i) + off;
      const g = s('g', { class: 'hit' });
      if (kind === 'own') g.append(s('circle', { cx: x, cy: y, r: 6.5, style: { fill: 'var(--accent)' } }));
      else if (kind === 'list') g.append(s('circle', { cx: x, cy: y, r: 5, style: { fill: 'var(--panel)', stroke: 'var(--accent)' }, 'stroke-width': 1.8 }));
      else g.append(s('rect', { x: x - 4.5, y: y - 4.5, width: 9, height: 9, transform: `rotate(45 ${x} ${y})`, style: { fill: 'var(--panel)', stroke: 'var(--rust)' }, 'stroke-width': 1.8 }));
      onTip(g, () => `${zh(p.name)} on page ${pages[i].label}: ${kind === 'own' ? 'his own entry' : kind === 'list' ? 'in his father’s list of sons' : 'cited as father in a son’s entry'}`);
      svg.append(g);
    });
    if ((p.merged_ids || []).length > 1) svg.append(s('text', { x: 16 + 16 * p.name.length + 8, y: y + 4, 'font-size': 11.5, style: { fill: 'var(--rust)', fontFamily: 'var(--caption)' } }, `${p.merged_ids.length} records merged`));
  });
  const merged = F.filter(p => (p.merged_ids || []).length > 1);
  el.append(h('div', { class: 'panel' }, h('div', { class: 'ptitle' }, 'one row per man', h('span', { class: 'lbl' }, 'pages right to left')), h('div', { style: { overflowX: 'auto' } }, svg),
    legend([[h('span', { style: { width: '12px', height: '12px', borderRadius: '50%', background: 'var(--accent)', display: 'inline-block' } }), 'his own entry'], [h('span', { style: { width: '10px', height: '10px', borderRadius: '50%', border: '1.8px solid var(--accent)', display: 'inline-block' } }), 'named in his father’s list of sons'], [h('span', { style: { width: '9px', height: '9px', border: '1.8px solid var(--rust)', transform: 'rotate(45deg)', display: 'inline-block' } }), 'cited as father by a son']]),
    h('p', { class: 'note' }, merged.length ? `Records merged into one person: ${merged.map(p => p.name).join(', ')}.` : 'On these pages every man has exactly one entry, so no two records needed merging; his other mentions are the evidence the next step links on. A record is merged with another of the same name only when a stated father or other positive evidence ties them, so namesakes are never joined by name alone.')));
}

/* ============================================================ 3.3 fathers */
const EVID = [
  ['sons', 'his list of sons names the child', 'var(--accent)'],
  ['gen1', 'generations differ by exactly one', 'color-mix(in srgb, var(--accent) 72%, var(--panel))'],
  ['dates_ok', 'birth years 13 to 70 apart', 'color-mix(in srgb, var(--accent) 36%, var(--panel))'],
  ['brother', 'a brother named in the entry', 'color-mix(in srgb, var(--accent) 24%, var(--panel))'],
  ['alias', 'his courtesy name in the entry', 'color-mix(in srgb, var(--accent) 16%, var(--panel))'],
  ['gen_one', 'only one of the two states a generation', 'color-mix(in srgb, var(--gray) 40%, var(--panel))'],
  ['dates_bad', 'birth years implausibly close or far', 'var(--rust)'],
];
const VETO = { zibei: 'shares a generation character', gen_far: 'generations too far apart', dates: 'birth and death years impossible for a father' };
function drawFathers() {
  const el = clear($('#b-fathers')), rows = (S.D.resolve.phase4 || []).slice();
  const ord = treeOrder().map(p => p.name);
  rows.sort((a, b) => ord.indexOf(a.child_name) - ord.indexOf(b.child_name));
  const max = 420;
  const list = h('div', {});
  rows.forEach(r => {
    r.candidates.forEach((c, k) => {
      const bar = h('div', { class: 'bar' });
      if (c.veto) bar.append(h('i', { style: { width: '100%', background: 'repeating-linear-gradient(45deg, var(--rust-soft) 0 5px, var(--panel) 5px 10px)' } }));
      else c.parts.filter(p => p[1] > 0).sort((a, b) => EVID.findIndex(e => e[0] === a[0]) - EVID.findIndex(e => e[0] === b[0])).forEach(([key, v]) => {
        const e = EVID.find(x => x[0] === key);
        const seg = h('i', { style: { width: `${v / max * 100}%`, background: e ? e[2] : 'var(--hair)' } });
        onTip(seg, () => `${e ? e[1] : key}: <b>+${v}</b>`); bar.append(seg);
      });
      const neg = c.parts.filter(p => p[1] < 0);
      list.append(h('div', { class: 'score-row', style: r.child === rawOf(S.follow) ? { background: 'var(--rust-soft)', borderRadius: '4px' } : {} },
        h('span', { class: 'who' }, k ? '' : h('span', { class: r.child === rawOf(S.follow) ? 'follow-name' : '' }, r.child_name), h('small', {}, k ? '' : '← '), h('span', { style: { color: c.chosen ? 'var(--accent)' : 'var(--muted)' } }, c.name), k === 0 && r.candidates.length > 1 ? h('small', {}, `${r.candidates.length} candidates`) : null),
        h('div', {}, bar, neg.length ? h('div', { class: 'lbl', style: { color: 'var(--rust)' } }, neg.map(n => `${EVID.find(e => e[0] === n[0])[1]} ${n[1]}`).join('; ')) : null, c.veto ? h('div', { class: 'lbl', style: { color: 'var(--rust)' } }, `veto: ${VETO[c.veto] || c.veto}`) : null),
        h('span', { class: 'num' }, c.veto ? '✕' : c.score)));
    });
    if (!r.candidates.length) list.append(h('div', { class: 'score-row' }, h('span', { class: 'who' }, r.child_name, h('small', {}, '← '), h('span', { style: { color: 'var(--rust)' } }, r.cited)), h('span', { class: 'lbl' }, 'no record of this name on these pages'), h('span', {})));
  });
  const weak = rows.filter(r => r.candidates.length === 1 && !(r.candidates[0].parts || []).some(p => p[0] === 'sons'));
  el.append(h('div', { class: 'two wide-l' },
    h('div', { class: 'panel' }, h('div', { class: 'ptitle' }, 'every cited father, and his candidates', h('span', { class: 'lbl' }, 'bar length: score; point at a segment')), list),
    h('div', { class: 'panel' }, h('div', { class: 'ptitle' }, 'the evidence', h('span', { class: 'lbl' }, 'and its weight')),
      h('div', {}, EVID.map(([k, lab, color]) => h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '5px 0', fontSize: '14px' } },
        h('span', { style: { width: '16px', height: '12px', background: color, borderRadius: '2px', flex: 'none' } }), h('span', { style: { flex: 1 } }, lab),
        h('span', { class: 'lbl', style: { fontVariantNumeric: 'tabular-nums' } }, { sons: '+200', gen1: '+100', dates_ok: '+40', brother: '+30', alias: '+20', gen_one: '+10', dates_bad: '−250' }[k])))),
      h('div', { style: { marginTop: '10px', fontSize: '14px' } }, h('b', {}, 'vetoes'), ' remove a candidate outright: the child not zero to two generations below him and not in his list of sons; a shared generation character; the father born 20 or more years after the child, or more than 160 before; or the child born more than 40 years after the father’s death.'),
      h('div', { style: { marginTop: '8px', fontSize: '14px' } }, h('b', {}, 'the choice'), ': there is no pass mark. A sole candidate is linked unless vetoed; among several, the highest score wins, and a tie on weak evidence is left for the repair step.'),
      weak.length ? h('p', { class: 'note' }, 'Low scores, where no list of sons names the child: ', weak.map(r => { const f = S.D.final.find(p => p.name === r.cited); return f && (f.sons || []).length ? `${r.child_name} (${r.cited}’s list reads ${(f.sons || []).join('、')})` : `${r.child_name} (${r.cited}’s entry breaks off before his sons, or has none)`; }).join('; '), '. A unique name that no veto rejects is still linked.') : null)));
}

/* ============================================================ 3.4 repair */
function rootNote() {
  // the men still without a father when no one was reconsidered: the heads of the tree, citing none
  const F = S.D.final, ids = new Set(F.map(p => p.id));
  const roots = F.filter(p => !p.father_id || !ids.has(p.father_id)).map(p => p.name);
  if (roots.length <= 1) return 'Every man but the first ancestor on these pages has a father.';
  return h('span', {}, 'Every man has a father except ', h('span', { class: 'zh' }, roots.join('、')), ', who head', roots.length > 1 ? '' : 's', ' the lines on these pages and cite', roots.length > 1 ? '' : 's', ' no father; there is no one above them to search.');
}
function drawRepair() {
  const el = clear($('#b-repair')), O = S.D.orphans || [], rep = (((S.D.resolve.report || {}).datasets || {}).total || {});
  const topo = rep.phase5_topology || [];
  const F = S.D.final;
  const cards = O.map(o => {
    const p = F.find(x => x.name === o.name) || {};
    const act = o.action || 'keep';
    const R0 = o.reason || '';
    const why = !R0 || R0.startsWith('no candidates') ? `No man of the generation above him on these pages is a candidate.`
      : R0.startsWith('no generation info') ? 'With no generation for him, there is no generation above to search, and no list of sons names him.' : R0;
    return h('div', { class: 'card', style: { padding: '10px 12px' } },
      h('div', { style: { display: 'flex', gap: '10px', alignItems: 'baseline', flexWrap: 'wrap' } }, h('span', { class: 'zh', style: { fontSize: '19px' } }, o.name),
        h('span', { class: 'pchip', style: { color: act === 'attach' ? 'var(--accent)' : 'var(--muted)' } }, act === 'keep' ? 'kept without a father' : act),
        p.stated_father ? h('span', { class: 'lbl' }, 'cites ', h('span', { class: 'zh' }, p.stated_father), ', who has no entry on these pages') : h('span', { class: 'lbl' }, 'cites no father')),
      h('div', { class: 'note', style: { marginTop: '4px' } }, /[一-鿿]/.test(why) ? h('span', { class: 'zh' }, why) : why));
  });
  el.append(h('div', { class: 'two' },
    h('div', { class: 'panel' }, h('div', { class: 'ptitle' }, 'the tree as a whole'),
      h('div', { class: 'kv' }, h('span', { class: 'k' }, 'cycles broken'), h('span', {}, String(topo.filter(t => /cycle/.test(JSON.stringify(t))).length)), h('span', { class: 'k' }, 'links cut for dates'), h('span', {}, String(topo.filter(t => /revers|date/.test(JSON.stringify(t))).length)), h('span', { class: 'k' }, 'men reconsidered'), h('span', {}, String(O.length))),
      h('p', { class: 'note' }, 'A cycle is broken at the link whose generations fit worst, and a link is cut where the father was born more than a sexagenary cycle after his descendants.' + (topo.length ? '' : ' Neither occurs on these pages.'))),
    h('div', { class: 'panel' }, h('div', { class: 'ptitle' }, 'men left without a father', h('span', { class: 'lbl' }, 'reconsidered against the generation above')), cards.length ? h('div', { style: { display: 'grid', gap: '8px' } }, cards) : h('div', { class: 'empty-note' }, rootNote()),
      h('p', { class: 'note' }, 'For each, candidates are gathered from the generation above and filtered by the same vetoes; the LLM reads their entries and may attach him to one of them as a biological or adoptive son, discard the record as not a member of the lineage, or leave him unattached. Without the LLM a man is attached only when exactly one list of sons names him.'))));
}

/* ============================================================ 3.5 generations */
function drawGens() {
  const el = clear($('#b-gens')), P6 = S.D.resolve.phase6 || {}, F = S.D.final, byId = Object.fromEntries(F.map(p => [p.id, p]));
  const blocks = (P6.blocks || []).map(b => ({ K: b.K, members: b.members.map(rid => ({ rid, fid: rawToFinal(rid), n: P6.nodes[rid] })).filter(m => m.fid) }));
  const order = treeOrder().map(p => p.id);
  // lay each block out as a small tree: x by leaf order, y by its generation (or offset)
  const nodeW = 34, rowH = 56, pad = 26;
  let x0 = 20;
  const placed = [];
  const known = blocks.filter(b => b.K != null);
  const gens = F.map(p => p.generation).filter(g => g != null);
  const gmin = gens.length ? Math.min(...gens) : 0, gmax = gens.length ? Math.max(...gens) : 0;
  const maxPot = Math.max(...blocks.flatMap(b => b.members.map(m => m.n.pot)));
  const floating = blocks.filter(b => b.K == null);
  const levels = known.length ? (gmax - gmin + 1) : (maxPot + 1);
  blocks.sort((a, b) => Math.min(...a.members.map(m => order.indexOf(m.fid))) - Math.min(...b.members.map(m => order.indexOf(m.fid))));
  blocks.reverse();
  blocks.forEach(b => {
    const ids = new Set(b.members.map(m => m.fid));
    const kids = id => (byId[id].son_ids || []).filter(k => ids.has(k)).sort((a, c) => (byId[a].birth_order || 99) - (byId[c].birth_order || 99));
    const roots = b.members.filter(m => !ids.has(byId[m.fid].father_id)).map(m => m.fid);
    const xs = {}; let leaf = 0;
    const lay = id => { const k = kids(id); if (!k.length) { xs[id] = leaf++; return xs[id]; } const v = k.map(lay); xs[id] = (Math.min(...v) + Math.max(...v)) / 2; return xs[id]; };
    roots.forEach(lay);
    const width = Math.max(1, leaf);
    placed.push({ b, xs, x0, width });
    x0 += width * nodeW + pad;
  });
  const W = Math.max(x0 + 70, 420), top = 18, H = top + levels * rowH + 20;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, style: { width: '100%', maxWidth: `${W}px`, minWidth: `${Math.min(W, 520)}px` }, role: 'img', 'aria-label': 'blocks of linked men placed on the generation scale' });
  const Y = (b, m) => top + ((b.K != null ? (b.K + m.n.pot - gmin) : m.n.pot)) * rowH + 18;
  for (let l = 0; l < levels; l++) {
    const y = top + l * rowH + 18;
    svg.append(s('line', { x1: 10, x2: W - 64, y1: y, y2: y, style: { stroke: 'var(--hair2)' } }));
    svg.append(s('text', { x: W - 12, y: y + 5, 'text-anchor': 'end', 'font-size': 14, style: { fill: known.length ? 'var(--ink2)' : 'var(--gray)', fontFamily: 'var(--cjk)' } }, known.length ? genLabel(gmin + l) : `+${l}`));
  }
  placed.forEach(({ b, xs, x0, width }) => {
    const X = id => x0 + (width - 1 - xs[id]) * nodeW + nodeW / 2;      // eldest on the right
    const ys = b.members.map(m => Y(b, m));
    svg.append(s('rect', { x: x0 - 8, y: Math.min(...ys) - 16, width: width * nodeW + 16, height: Math.max(...ys) - Math.min(...ys) + 32, rx: 6, style: { fill: b.K == null ? 'none' : 'var(--accent-soft)', stroke: b.K == null ? 'var(--gray)' : 'var(--accent)', strokeDasharray: b.K == null ? '5 4' : '' }, 'stroke-width': 1.2 }));
    b.members.forEach(m => {
      const p = byId[m.fid];
      if (p.father_id && b.members.some(q => q.fid === p.father_id)) {
        const fm = b.members.find(q => q.fid === p.father_id);
        svg.append(s('path', { d: `M${X(p.father_id)} ${Y(b, fm) + 9}V${(Y(b, fm) + Y(b, m)) / 2}H${X(m.fid)}V${Y(b, m) - 9}`, fill: 'none', style: { stroke: 'var(--ink2)' }, 'stroke-width': 1 }));
      }
    });
    b.members.forEach(m => {
      const p = byId[m.fid], x = X(m.fid), y = Y(b, m), stated = m.n.stated;
      if (m.fid === S.follow) svg.append(s('circle', { cx: x, cy: y, r: 14, style: { fill: 'var(--rust-soft)' } }));
      svg.append(s('circle', { cx: x, cy: y, r: 9, style: { fill: 'var(--panel)', stroke: stated != null ? 'var(--rust)' : 'var(--accent)' }, 'stroke-width': stated != null ? 2 : 1.2 }));
      svg.append(s('text', { x, y: y + 4.5, 'text-anchor': 'middle', 'font-size': 11.5, style: { fill: 'var(--ink)', fontFamily: 'var(--cjk)' } }, p.name[p.name.length - 1]));
      const g = s('g', { class: 'hit' }); g.append(s('circle', { cx: x, cy: y, r: 11, fill: 'transparent' }));
      onTip(g, () => `${zh(p.name)}<br>${stated != null ? `states ${zh(genLabel(stated))}<br>` : ''}${p.generation != null ? `placed at ${zh(genLabel(p.generation))}` : 'no generation'}${m.n.birth ? `<br>born ${m.n.birth}` : ''}`);
      svg.append(g);
    });
  });
  // scatter: birth year against generation
  const dated = F.map(p => ({ p, n: Object.values(P6.nodes || {}).find(n => rawToFinal(Object.keys(P6.nodes).find(k => P6.nodes[k] === n)) === p.id) })).filter(d => d.n && d.n.birth && d.p.generation != null);
  let scatter = null;
  if (dated.length >= 3) {
    const by = dated.map(d => d.n.birth), gs = dated.map(d => d.p.generation);
    const bx0 = Math.min(...by) - 10, bx1 = Math.max(...by) + 10, g0 = Math.min(...gs) - .5, g1 = Math.max(...gs) + .5;
    const w = 420, hh = 250, L = 46, B = 36;
    const X = v => L + (v - bx0) / (bx1 - bx0) * (w - L - 14), Yg = v => 14 + (v - g0) / (g1 - g0) * (hh - B - 14);
    scatter = s('svg', { viewBox: `0 0 ${w} ${hh}`, role: 'img', 'aria-label': 'birth year against generation' });
    for (let g = Math.ceil(g0); g <= g1; g++) { scatter.append(s('line', { x1: L, x2: w - 14, y1: Yg(g), y2: Yg(g), style: { stroke: 'var(--hair2)' } })); scatter.append(s('text', { x: L - 8, y: Yg(g) + 5, 'text-anchor': 'end', 'font-size': 13, style: { fill: 'var(--ink2)', fontFamily: 'var(--cjk)' } }, genLabel(g))); }
    for (let y = Math.ceil(bx0 / 25) * 25; y <= bx1; y += 25) scatter.append(s('text', { x: X(y), y: hh - 12, 'text-anchor': 'middle', 'font-size': 11.5, style: { fill: 'var(--muted)', fontFamily: 'var(--caption)' } }, y));
    dated.forEach(d => {
      const st = d.n.stated != null;
      const c = s('circle', { cx: X(d.n.birth), cy: Yg(d.p.generation), r: 5.5, style: { fill: st ? 'var(--panel)' : 'var(--accent)', stroke: st ? 'var(--rust)' : 'var(--accent)' }, 'stroke-width': st ? 2 : 1 });
      onTip(c, () => `${zh(d.p.name)} · born ${d.n.birth} · ${zh(genLabel(d.p.generation))}${st ? ' (stated)' : ''}`);
      scatter.append(c);
    });
  }
  const anchors = { stated: 'the generations its entries state', cohort: 'its generation characters', dates: 'its birth years', adoptive: 'an adoptive link', none: 'nothing: left without a generation' };
  const P6s = P6.stats || {}, how = Object.entries(P6s.blocks_anchored || {}).map(([k, v]) => `${v} by ${anchors[k] || k}`).join(', ');
  const zi = Object.keys(P6.zibei_levels || {});
  el.append(h('div', { class: 'two wide-l' },
    h('div', { class: 'panel' }, h('div', { class: 'ptitle' }, 'rigid blocks, placed as a whole', h('span', { class: 'lbl' }, `${blocks.length} block${blocks.length > 1 ? 's' : ''}: ${how}`)), h('div', { style: { overflowX: 'auto' } }, svg),
      legend([[h('span', { style: { width: '12px', height: '12px', borderRadius: '50%', border: '2px solid var(--rust)', display: 'inline-block' } }), 'entry states its generation'], [h('span', { style: { width: '12px', height: '12px', borderRadius: '50%', border: '1.2px solid var(--accent)', display: 'inline-block' } }), 'placed through its links'], [sw({ color: 'var(--accent)', background: 'var(--accent-soft)' }), 'a block of linked men'], floating.length ? [sw({ color: 'var(--gray)', borderStyle: 'dashed' }), 'a block nothing places'] : null].filter(Boolean)),
      floating.length ? h('p', { class: 'note' }, `No entry here states a generation, too few men are dated for the book’s birth-year line, and no generation character is validated, so ${floating.length === blocks.length ? 'every block is' : 'these blocks are'} left without a generation rather than given an invented one. Within a block, the offsets are still exact.`) : null,
      zi.length ? h('p', { class: 'note' }, 'Validated generation character: ', h('span', { class: 'zh' }, zi.join(' ')), '. Its bearers must share a generation, which also vetoes any link between two of them.') : null),
    h('div', { class: 'panel' }, h('div', { class: 'ptitle' }, 'birth year against generation', h('span', { class: 'lbl' }, 'dated men only')),
      scatter || h('div', { class: 'empty-note' }, 'Too few men on these pages are dated to show this.'),
      h('p', { class: 'note' }, 'Across a book, birth years fall on a line against generation, and a stated generation far from that line is discarded as a misreading. The line is fitted from at least thirty dated father–son pairs, more than these pages hold, so here it does not veto anything.'))));
}

/* ============================================================ tree */
/* The resolved tree drawn as a hanging-line chart: names set vertically,
   generations as rows, sons right to left in order of birth. */
function buildTree(o) {
  const F = S.D.final, byId = Object.fromEntries(F.map(p => [p.id, p]));
  const kids = id => (byId[id].son_ids || []).map(k => byId[k]).filter(Boolean).sort((a, b) => (a.birth_order || 99) - (b.birth_order || 99));
  const roots = F.filter(p => !p.father_id || !byId[p.father_id]).sort((a, b) => (a.generation ?? 0) - (b.generation ?? 0) || (a.birth_order || 99) - (b.birth_order || 99));
  const depth = {}; const setD = (p, d) => { depth[p.id] = d; kids(p.id).forEach(k => setD(k, d + 1)); }; roots.forEach(r => setD(r, 0));
  const hasGen = F.some(p => p.generation != null);
  const gmin = hasGen ? Math.min(...F.filter(p => p.generation != null).map(p => p.generation)) : 0;
  const level = p => hasGen && p.generation != null ? p.generation - gmin : depth[p.id];
  const { colW, charH, rowH, fs, nodeW } = o;
  const ghosts = roots.some(r => !r.father_id && r.stated_father);
  const top = ghosts ? o.ghostH : o.top;       // room for a cited father above the roots
  const xs = {}; let slot = 0;
  const lay = p => { const k = kids(p.id); if (!k.length) { xs[p.id] = slot++; return xs[p.id]; } const v = k.map(lay); xs[p.id] = (Math.min(...v) + Math.max(...v)) / 2; return xs[p.id]; };
  roots.forEach((r, i) => { if (i) slot += 0.8; lay(r); });
  const nLev = Math.max(...F.map(level)) + 1, W = slot * colW + o.right + o.left, H = top + nLev * rowH - rowH + Math.max(...F.map(p => p.name.length)) * charH + 24;
  const X = p => W - o.right - xs[p.id] * colW;            // eldest on the right
  const Y = p => top + level(p) * rowH;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, style: o.fit ? { width: '100%', maxWidth: `${W}px`, height: 'auto' } : { width: `${W}px`, maxWidth: 'none' }, role: 'img', 'aria-label': 'the resolved family tree' });
  if (o.labels) {
    for (let l = 0; l < nLev; l++) svg.append(s('text', { x: W - o.labelX, y: top + l * rowH + fs, 'text-anchor': 'end', 'font-size': fs - 3, style: { fill: hasGen ? 'var(--ink2)' : 'var(--gray)', fontFamily: 'var(--cjk)' } }, hasGen ? genLabel(gmin + l) : ''));
    svg.append(s('line', { x1: W - o.ruleX, x2: W - o.ruleX, y1: top - 6, y2: H - 10, style: { stroke: 'var(--hair)' } }));
  }
  const nodeH = p => p.name.length * charH + fs * .6;
  F.forEach(p => {
    const k = kids(p.id); if (!k.length) return;
    const x = X(p), y = Y(p) + nodeH(p), yb = Y(k[0]) - rowH * .11;
    svg.append(s('path', { class: 'tedge', d: `M${x} ${y}V${yb}` }));
    if (k.length > 1) svg.append(s('path', { class: 'tedge', d: `M${Math.min(...k.map(X))} ${yb}H${Math.max(...k.map(X))}` }));
    k.forEach(c => svg.append(s('path', { class: 'tedge', d: `M${X(c)} ${yb}V${Y(c)}` })));
  });
  F.filter(p => p.adoptive_father_id && byId[p.adoptive_father_id]).forEach(p => { const f = byId[p.adoptive_father_id]; svg.append(s('path', { d: `M${X(f)} ${Y(f) + nodeH(f)}C${X(f)} ${Y(p) - 30} ${X(p)} ${Y(f) + nodeH(f) + 30} ${X(p)} ${Y(p)}`, fill: 'none', style: { stroke: 'var(--rust)', strokeDasharray: '5 4' }, 'stroke-width': 1.4 })); });
  const cited = {};
  roots.forEach(r => { if (!r.father_id && r.stated_father) (cited[r.stated_father] = cited[r.stated_father] || []).push(r); });
  Object.entries(cited).forEach(([nm, rs]) => {
    const xsR = rs.map(X), yb = Y(rs[0]) - rowH * .1, xm = (Math.min(...xsR) + Math.max(...xsR)) / 2;
    const gy = 10, hh = nm.length * charH + fs * .5;
    svg.append(s('rect', { x: xm - nodeW / 2, y: gy, width: nodeW, height: hh, rx: 3, style: { fill: 'none', stroke: 'var(--gray)', strokeDasharray: '4 3' }, 'stroke-width': 1.1 }));
    [...nm].forEach((c, i) => svg.append(s('text', { x: xm, y: gy + fs * 1.05 + i * charH, 'text-anchor': 'middle', 'font-size': fs - 1, style: { fill: 'var(--gray)', fontFamily: 'var(--cjk)' } }, c)));
    if (o.ghostLabel) {
      const left = xm - nodeW > 200, lx = left ? xm - nodeW : xm + nodeW, la = left ? 'end' : 'start';   // keep the note inside the drawing
      svg.append(s('text', { x: lx, y: gy + 14, 'text-anchor': la, 'font-size': 12, style: { fill: 'var(--muted)', fontFamily: 'var(--caption)' } }, 'cited as their father;'));
      svg.append(s('text', { x: lx, y: gy + 29, 'text-anchor': la, 'font-size': 12, style: { fill: 'var(--muted)', fontFamily: 'var(--caption)' } }, 'his entry is not on these pages'));
    }
    svg.append(s('path', { d: `M${xm} ${gy + hh}V${yb}` + (rs.length > 1 ? `M${Math.min(...xsR)} ${yb}H${Math.max(...xsR)}` : '') + rs.map(r => `M${X(r)} ${yb}V${Y(r)}`).join(''), fill: 'none', style: { stroke: 'var(--gray)', strokeDasharray: '4 3' }, 'stroke-width': 1.1 }));
  });
  const nodes = {};
  F.forEach(p => {
    const x = X(p), y = Y(p), hh = nodeH(p);
    const g = s('g', { class: 'tnode' + (p.id === o.sel ? ' sel' : ''), tabindex: 0, role: 'button', 'aria-label': p.name,
      onclick: () => o.onpick && o.onpick(p.id), onkeydown: e => { if (e.key === 'Enter' && o.onpick) o.onpick(p.id); } });
    if (o.onhover) { g.addEventListener('pointerenter', () => o.onhover(p.id)); g.addEventListener('pointerleave', () => o.onleave && o.onleave(p.id)); }
    g.append(s('rect', { x: x - nodeW / 2, y, width: nodeW, height: hh, rx: 3 }));
    [...p.name].forEach((c, i) => g.append(s('text', { x, y: y + fs * 1.15 + i * charH, 'text-anchor': 'middle', 'font-size': fs }, c)));
    svg.append(g); nodes[p.id] = g;
  });
  return { svg, nodes };
}

function drawTree() {
  const el = clear($('#b-tree')), F = S.D.final, byId = Object.fromEntries(F.map(p => [p.id, p]));
  if (!S.person || !byId[S.person]) S.person = S.follow && byId[S.follow] ? S.follow : (F.find(p => p.father_id && (p.son_ids || []).length) || F[0]).id;
  const { svg } = buildTree({ colW: 38, charH: 21, rowH: 128, fs: 18, nodeW: 28, top: 26, ghostH: 116, right: 90, left: 24,
    labels: true, labelX: 18, ruleX: 62, ghostLabel: true, sel: S.person, onpick: id => { S.person = id; drawTree(); } });
  el.append(h('div', { class: 'panel' }, h('div', { class: 'tree-wrap' }, svg)));
  el.append(personDetail(byId[S.person], byId));
  const ess = (S.D.step7.essays_final || []);
  if (ess.length) el.append(h('div', { class: 'panel', style: { marginTop: '14px' } }, h('div', { class: 'ptitle' }, 'essays', h('span', { class: 'lbl' }, 'the book’s second product')),
    ess.map(e => h('div', { class: 'line' }, h('span', { class: 'pchip' }, (e.source_pages || []).map(x => (pageByKey(pkey(x)) || {}).label).join(' · ')), h('div', { class: 'zh', style: { fontSize: '15px' } }, e.title || '', (e.content || '').replace(/\n/g, '')))) ));
}

function personDetail(p, byId) {
  const f = byId[p.father_id], res = p.father_resolution || {};
  const E = S.D.entries[p.id] || {};
  const views = S.D.pages.filter(pg => E[pg.id]).map(pg => {
    const v = pageView(pg);
    const chars = P5(pg).chars;
    E[pg.id].forEach(i => v.ov.append(rect(box(chars[i]), 1, { rx: 1.5, style: { fill: 'var(--rust)', fillOpacity: .16, stroke: 'var(--rust)' }, 'stroke-width': 1 })));
    v.ov.append(rect(ubox(chars, E[pg.id]), 8, { style: { fill: 'none', stroke: 'var(--rust)' }, 'stroke-width': 2 }));
    return h('div', {}, h('div', { class: 'lbl' }, `page ${pg.label}`), v.el);
  });
  const years = datesOf()[p.id] || {};
  const method = { exact_name: 'exact name', name_scoreboard: 'best of several candidates by score', alias: 'courtesy name', alias_normalization: 'courtesy name', fuzzy: 'visually similar name', order_name: 'hangdi identifier' };
  const kv = [
    ['name', h('span', { class: 'zh', style: { fontSize: '20px' } }, p.name)],
    ['courtesy names', (p.aliases || []).length ? h('span', { class: 'zh' }, p.aliases.join('、')) : '—'],
    ['generation', p.generation != null ? h('span', {}, h('span', { class: 'zh' }, genLabel(p.generation)), p.stated_generation != null ? h('span', { class: 'lbl' }, ' · stated in the entry') : h('span', { class: 'lbl' }, ' · placed through the links')) : h('span', { class: 'lbl' }, 'not placed')],
    ['lived', years.birth || years.death ? `${years.birth ?? '?'} – ${years.death ?? '?'}` : '—'],
    ['father', f ? h('span', {}, h('span', { class: 'zh' }, f.name), h('span', { class: 'lbl' }, ` · cited as ${p.stated_father || '—'}, matched by ${method[res.method] || res.method || '—'}, score ${res.candidate_score ?? '—'}${res.candidate_count > 1 ? ` of ${res.candidate_count} candidates` : ''}`)) : (p.stated_father ? h('span', { class: 'lbl' }, 'cites ', h('span', { class: 'zh' }, p.stated_father), ', who has no entry on these pages') : '—')],
    ['sons', (p.son_ids || []).length ? h('span', { class: 'zh' }, p.son_ids.map(k => byId[k]).filter(Boolean).sort((a, b) => (a.birth_order || 99) - (b.birth_order || 99)).map(x => x.name).join('、')) : '—'],
    ['sons as printed', (p.sons || []).length ? h('span', { class: 'zh' }, p.sons.join('、')) : '—'],
  ];
  return h('div', { class: 'panel', style: { marginTop: '14px' } },
    h('div', { class: 'two' },
      h('div', {}, h('div', { class: 'ptitle' }, 'the record', h('span', { class: 'lbl' }, `id ${p.id}`)), h('div', { class: 'kv' }, kv.flatMap(([k, v]) => [h('span', { class: 'k' }, k), h('span', {}, v)])),
        h('div', { class: 'bio', style: { marginTop: '10px', fontSize: '15px' }, html: provHTML(p.id, p.bio || '') }), provLegend()),
      h('div', {}, h('div', { class: 'ptitle' }, 'where it was read', h('span', { class: 'lbl' }, S.layout !== 'pedigree' && provCount(p.id) ? `his characters on the page; ${provCount(p.id)} of his record have no box on the page` : 'his characters on the page')),
        views.length ? h('div', { class: views.length === 1 ? 'trace' : '', style: { display: 'grid', gridTemplateColumns: `repeat(${Math.min(views.length, 2)}, minmax(0,1fr))`, gap: '10px', direction: 'rtl' } }, views) : h('div', { class: 'empty-note' }, 'not traced'))));
}

/* ============================================================ follow one man */
const FOLLOW = { vertical: '崇', horizontal: '之瑜', pedigree: '乾喜' };
const finalById = () => Object.fromEntries(S.D.final.map(p => [p.id, p]));
const rawOf = fid => { const m = S.D.resolve.id_map || {}; return Object.keys(m).find(k => m[k] === fid); };
const entryPages = fid => S.D.pages.filter(pg => (S.D.entries[fid] || {})[pg.id]);

function setFollow(fid) {
  S.follow = fid; S.person = fid; S.rec = rawOf(fid); S.recView = rawOf(fid); S.pour = null; S.cut = null; S.band = 0;
  const pg = entryPages(fid)[0]; if (pg) S.page = S.D.pages.indexOf(pg);
  document.querySelectorAll('#strip .th').forEach((t, j) => t.setAttribute('aria-current', String(j === S.page)));
  railCur(); drawJourney();
  for (const f of [drawLocate, drawOCR, drawOtsu, drawReader, drawCorrect, drawCont, drawRecord, drawDates, drawMerge, drawFathers, drawRepair, drawGens, drawTree]) { try { f(); } catch (e) { console.error(f.name, e); } }
  heroShow(fid, true);
}

/* a crop of the page around some characters, optionally with their boxes */
function cropSVG(pg, idx, withBoxes) {
  const ch = P5(pg).chars, b = ubox(ch, idx), m = Math.max(b[2] - b[0], b[3] - b[1]);
  const pad = Math.max(14, m * .08, (170 - m) / 2);
  const x = Math.max(0, b[0] - pad), y = Math.max(0, b[1] - pad), w = Math.min(pg.W, b[2] + pad) - x, hh = Math.min(pg.H, b[3] + pad) - y;
  const svg = s('svg', { class: 'crop', viewBox: `${x} ${y} ${w} ${hh}`, preserveAspectRatio: 'xMidYMid meet', style: { aspectRatio: `${w} / ${hh}`, width: w / hh > .6 ? '100%' : 'auto', height: w / hh > .6 ? 'auto' : '240px' } },
    s('image', { href: pg.img, x: 0, y: 0, width: pg.W, height: pg.H }));
  if (withBoxes) {
    const g = s('g', { class: 'ov' }); svg.append(g);
    const big = new Set(idx.filter(i => !ch[i].s));
    idx.forEach(i => g.append(rect(box(ch[i]), 1, { rx: 1.5, style: big.has(i) ? { fill: 'var(--accent)', fillOpacity: .22, stroke: 'var(--accent)' } : { fill: 'none', stroke: 'var(--gray)' }, 'stroke-width': big.has(i) ? 1.6 : .9, 'vector-effect': 'non-scaling-stroke' })));
  }
  return svg;
}

/* what stage 1 returned for this man on a page */
function readerLines(p, pg) {
  const P = P5(pg);
  if (P.class === 'vertical') {
    for (const reg of P.vertical) {
      const segs = reg.segments, orphan = segs.some(g => g.role === 'continued');
      const k = reg.order.findIndex(mi => coreName(segs[mi].text) === p.name);
      if (k >= 0) return { lines: [reg.lines[k + (orphan ? 1 : 0)] || segs[reg.order[k]].text], tok: true };
    }
  } else if (P.class === 'horizontal') {
    for (const b of bandSplit(P.text)) {
      const L = b.lines, i = L.findIndex(l => l.replace(/\s/g, '').startsWith(p.name));
      if (i < 0) continue;
      const out = [L[i]];
      for (let j = i + 1; j < L.length && out.length < 4 && L[j].startsWith('【'); j++) out.push(L[j]);
      return { lines: out.map(l => l.replace(/】【/g, '').replace(/^(\S) (\S)(?= |$)/, '$1$2')), tok: true, band: b.band };
    }
  } else {
    const PD = P.pedigree, nm = i => coreName(PD.nodes[i].text);
    const rows = PD.relations.filter(r => nm(r.parent).endsWith(p.name) || r.children.some(c => nm(c).endsWith(p.name)));
    return { lines: rows.map(r => `${nm(r.parent)} → ${r.children.map(nm).join('、')}`), tok: false };
  }
  return { lines: [], tok: false };
}

function frame(n, title, stageId, body, note) {
  return h('button', { class: 'frame', type: 'button', onclick: () => $('#' + stageId).scrollIntoView({ behavior: 'smooth' }) },
    h('div', { class: 'ft' }, h('span', { class: 'badge sm' + (n === '✓' ? ' hollow' : '') }, n), title), h('div', { class: 'fb' }, body), note ? h('div', { class: 'fn' }, note) : null);
}

function drawJourney() {
  const el = clear($('#journey')), byId = finalById(), p = byId[S.follow]; if (!p) return;
  const rid = rawOf(p.id), raw = S.D.step7.persons.find(x => x.id === rid) || {};
  const pages = entryPages(p.id), pg = pages[0], E = S.D.entries[p.id] || {};
  const order = treeOrder();
  const sel = h('select', { id: 'follow-select', 'aria-label': 'Man to follow', onchange: e => setFollow(e.target.value) },
    order.map(q => h('option', { value: q.id, selected: q.id === p.id ? true : null }, q.name)));
  const frames = [];
  // 1. the scan
  frames.push(frame(1, 'On the page', 's1-1', pg ? cropSVG(pg, E[pg.id], false) : h('span', { class: 'lbl' }, 'not traced'),
    pg ? `page ${pg.label}${pages.length > 1 ? `, continuing on ${pages.slice(1).map(x => x.label).join(', ')}` : ''}` : ''));
  // 2. characters and their sizes
  const nb = pg ? E[pg.id].filter(i => !P5(pg).chars[i].s).length : 0;
  frames.push(frame(1, 'Characters, by size', 's1-2', pg ? cropSVG(pg, E[pg.id], true) : null, pg ? `${E[pg.id].length} characters recognized; ${nb} large` : ''));
  // 3. read in order
  const R = pg ? readerLines(p, pg) : { lines: [] };
  const clip = l => l.replace(/【([^】]{16})[^】]+】/g, '【$1…】');
  frames.push(frame(1, 'Read in order', 's1-4', h('div', { class: 'txt' }, R.lines.length ? R.lines.map(l => h('div', {}, R.tok ? tokenLine(clip(l), false) : (l.length > 40 ? l.slice(0, 38) + '…' : l))) : h('span', { class: 'lbl' }, '—')),
    R.band ? `band ${R.band}, as the reader returns it` : 'as the reader returns it'));
  // 4. joined across pages
  const pieces = assembled(rid, step7Units());
  frames.push(frame(2, 'Joined across pages', 's2-2', h('div', { class: 'txt' }, pieces.map((q, i) => [i ? h('span', { class: 'brk' }) : null,
    h('span', { class: 'pchip' }, (pageByKey(pkey(q.page)) || {}).label || ''), h('span', { style: q.kind === 'cont' ? { background: 'var(--rust-soft)' } : {} }, q.text.replace(/\s+/g, '').slice(0, i ? 30 : 46) + '…')])),
    pieces.some(q => q.kind === 'cont') ? 'the next page’s opening, appended to his record' : S.layout === 'horizontal' ? 'his band read as one stream across the pages' : 'corrected against the image; one piece'));
  // 5. the record
  const sonsTxt = (raw.sons || []).length > 5 ? raw.sons.slice(0, 4).join('、') + `… (${raw.sons.length})` : (raw.sons || []).join('、');
  const kv = [['name', raw.name], ['courtesy', (raw.aliases || []).join('、')], ['father', raw.father], ['sons', sonsTxt], ['generation', raw.generation ? genLabel(raw.generation) : null], ['birth order', raw.birth_order]];
  frames.push(frame(2, 'A record', 's2-3', h('div', { class: 'kvs' }, kv.flatMap(([k, v]) => [h('span', { class: 'k' }, k), h('span', { class: 'v' }, v == null || v === '' ? '—' : String(v))])), 'one field per fact, beside the full text'));
  // 6. his father found
  const row = (S.D.resolve.phase4 || []).find(r => r.child === rid && r.rel === 'biological');
  let fb, fnote;
  if (row && row.candidates.length) {
    const c = row.candidates.find(x => x.chosen) || row.candidates[0];
    fb = h('div', {}, h('div', { class: 'txt', style: { fontSize: '15px' } }, h('span', { class: 'lbl' }, 'cites '), row.cited, h('span', { class: 'lbl' }, ' → '), h('b', { style: { color: 'var(--accent)' } }, c.name)),
      h('div', { class: 'bar', style: { display: 'flex', height: '12px', borderRadius: '2px', overflow: 'hidden', background: 'var(--hair2)', margin: '8px 0 6px' } },
        c.parts.filter(q => q[1] > 0).sort((a, b) => EVID.findIndex(e => e[0] === a[0]) - EVID.findIndex(e => e[0] === b[0])).map(([k, v]) => { const e = EVID.find(x => x[0] === k); return h('i', { style: { width: `${v / 420 * 100}%`, background: e ? e[2] : 'var(--hair)' } }); })),
      h('div', { class: 'kvs' }, c.parts.filter(q => q[1]).sort((a, b) => EVID.findIndex(e => e[0] === a[0]) - EVID.findIndex(e => e[0] === b[0])).map(([k, v]) => [h('span', { class: 'k' }, (v > 0 ? '+' : '') + v), h('span', { class: 'lbl', style: { fontSize: '11.5px' } }, (EVID.find(x => x[0] === k) || [0, k])[1])])));
    fnote = `score ${c.score}${row.candidates.length > 1 ? ` of ${row.candidates.length} candidates` : ', the only candidate'}`;
  } else {
    fb = h('div', { class: 'txt' }, p.stated_father ? [h('span', { class: 'lbl' }, 'cites '), p.stated_father] : h('span', { class: 'lbl' }, 'no father cited'));
    fnote = p.stated_father ? 'his entry is not on these pages, so he stays unattached' : 'he heads a line on these pages and cites no father';
  }
  frames.push(frame(3, 'Father found', 's3-2', fb, fnote));
  // 7. in the tree
  const f = byId[p.father_id], sons = (p.son_ids || []).map(k => byId[k]).filter(Boolean).sort((a, b) => (a.birth_order || 99) - (b.birth_order || 99));
  const shown = sons.slice(0, 6), w = 150, hgt = 190, cw = Math.min(22, (w - 20) / Math.max(1, shown.length));
  const t = s('svg', { viewBox: `0 0 ${w} ${hgt}`, style: { width: '100%', maxWidth: '170px', margin: '0 auto', display: 'block' } });
  const nodeV = (x, y, name, st) => { t.append(s('rect', { x: x - 10, y, width: 20, height: name.length * 15 + 8, rx: 2.5, style: st.box })); [...name].forEach((c2, i) => t.append(s('text', { x, y: y + 15 + i * 15, 'text-anchor': 'middle', 'font-size': 13, style: { fill: st.ink, fontFamily: 'var(--cjk)' } }, c2))); return y + name.length * 15 + 8; };
  const gx = w - 12, rows = [8, 68, 128];
  const glab = (y, g) => g != null && t.append(s('text', { x: gx, y: y + 12, 'text-anchor': 'end', 'font-size': 10.5, style: { fill: 'var(--muted)', fontFamily: 'var(--cjk)' } }, genLabel(g)));
  const cx = 62, base = { box: { fill: 'var(--panel)', stroke: 'var(--accent)' }, ink: 'var(--ink)' }, me = { box: { fill: 'var(--rust-soft)', stroke: 'var(--rust)', strokeWidth: 2 }, ink: 'var(--rust)' };
  if (f) { const yb = nodeV(cx, rows[0], f.name, base); t.append(s('path', { d: `M${cx} ${yb}V${rows[1]}`, style: { stroke: 'var(--ink2)' } })); glab(rows[0], f.generation); }
  const yb = nodeV(cx, rows[1], p.name, me); glab(rows[1], p.generation);
  if (shown.length) {
    const xs = shown.map((_, i) => cx + ((shown.length - 1) / 2 - i) * cw);
    const bar = rows[2] - 10;
    t.append(s('path', { d: `M${cx} ${yb}V${bar}M${Math.min(...xs)} ${bar}H${Math.max(...xs)}` + xs.map(x => `M${x} ${bar}V${rows[2]}`).join(''), fill: 'none', style: { stroke: 'var(--ink2)' } }));
    shown.forEach((c2, i) => nodeV(xs[i], rows[2], c2.name, base)); glab(rows[2], shown[0].generation);
  }
  frames.push(frame('✓', 'In the tree', 'out', t, `${p.generation != null ? genLabel(p.generation) + (p.stated_generation != null ? ', as his entry states' : ', placed through his links') : 'generation not placed'}${sons.length > 6 ? `; ${sons.length} sons` : ''}`));
  el.append(h('div', { class: 'journey-head' }, h('h3', {}, 'Follow One Man'), sel,
    h('span', { class: 'lbl' }, 'From the page to his place in the tree. Choose another man here or in the tree above; the stages below open on him.')),
    h('div', { class: 'frames' }, frames));
}

/* ============================================================ hero */
let heroTimer = null, heroCur = null, heroPaused = false, heroVisible = true;
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function drawHero() {
  const el = clear($('#hero')), D = S.D, F = D.final;
  const gens = F.map(p => p.generation).filter(g => g != null);
  const pvBox = h('div', {}), thumbs = h('div', { class: 'hero-thumbs' });
  D.pages.forEach(pg => thumbs.append(h('button', { type: 'button', 'data-p': pg.id, 'aria-label': `page ${pg.label}`, title: `page ${pg.label}`,
    onclick: () => { const q = treeOrder().find(x => (D.entries[x.id] || {})[pg.id]); if (q) heroShow(q.id, true); } }, h('img', { src: pg.img, alt: '' }))));
  const input = h('div', { class: 'panel hero-in' }, h('div', { class: 'ptitle' }, 'Input', h('span', { class: 'lbl' }, `${D.pages.length} scanned pages, as photographed`)), pvBox, thumbs);
  const stage = (n, t, prob, id) => h('button', { class: 'hstage', type: 'button', onclick: () => $('#' + id).scrollIntoView({ behavior: 'smooth' }) }, h('span', { class: 'badge sm' }, n), h('b', {}, t), h('span', {}, prob));
  const mid = h('div', { class: 'hero-mid' }, h('i', { class: 'ah l' }),
    stage(1, 'From page images to ordered text', 'Layout carries the meaning', 's1'), h('div', { class: 'hdown' }),
    stage(2, 'From ordered text to records', 'Entries are unstructured text', 's2'), h('div', { class: 'hdown' }),
    stage(3, 'From records to a family tree', 'Records are scattered and unlinked', 's3'), h('i', { class: 'ah r' }));
  const T = buildTree({ colW: 27, charH: 15.5, rowH: 74, fs: 14, nodeW: 21, top: 8, ghostH: 60, right: 50, left: 10, labels: gens.length > 0, labelX: 4, ruleX: 40,
    ghostLabel: false, fit: true, sel: S.follow,
    onpick: id => setFollow(id), onhover: id => { heroPaused = true; heroShow(id); }, onleave: () => { heroPaused = false; } });
  S._heroNodes = T.nodes;
  const cap = h('div', { class: 'hero-cap', id: 'hero-cap' });
  const nums = h('div', { class: 'hero-nums' }, h('span', {}, h('b', {}, F.length), 'men'), h('span', {}, h('b', {}, F.filter(p => p.father_id).length), 'father–son links'),
    gens.length ? h('span', {}, h('b', { class: 'zh', style: { fontSize: '17px' } }, `${genLabel(Math.min(...gens))}–${genLabel(Math.max(...gens))}`), 'generations') : h('span', {}, 'no generation stated on these pages'));
  const output = h('div', { class: 'panel hero-out' }, h('div', { class: 'ptitle' }, 'Output', h('span', { class: 'lbl' }, 'a family tree; point at a man to find him on the page, select him to follow')), nums, h('div', { class: 'tree-wrap' }, T.svg), cap);
  el.append(h('div', { class: 'hero-grid' }, input, mid, output));
  S._heroPv = pvBox; S._heroThumbs = thumbs;
  heroShow(S.follow, true);
  if (heroTimer) clearInterval(heroTimer);
  if (!reduceMotion()) heroTimer = setInterval(() => {
    if (heroPaused || !heroVisible || document.hidden) return;
    const order = treeOrder().map(p => p.id), i = order.indexOf(heroCur);
    heroShow(order[(i + 1) % order.length]);
  }, 2600);
}
function heroShow(fid, sticky) {
  if (!S._heroPv) return;
  heroCur = fid;
  const p = finalById()[fid]; if (!p) return;
  Object.entries(S._heroNodes || {}).forEach(([id, g]) => { g.classList.toggle('hot', id === fid); g.classList.toggle('sel', id === S.follow); });
  const pg = entryPages(fid)[0] || S.D.pages[0], idx = (S.D.entries[fid] || {})[pg.id] || [];
  const v = pageView(pg), ch = P5(pg).chars;
  idx.forEach(i => v.ov.append(rect(box(ch[i]), 1, { rx: 1.5, style: { fill: 'var(--rust)', fillOpacity: .18, stroke: 'var(--rust)' }, 'stroke-width': 1 })));
  if (idx.length) v.ov.append(rect(ubox(ch, idx), 7, { style: { fill: 'none', stroke: 'var(--rust)' }, 'stroke-width': 2.2 }));
  clear(S._heroPv).append(v.el);
  S._heroThumbs.querySelectorAll('button').forEach(b => b.setAttribute('aria-current', String(b.dataset.p === pg.id)));
  const byId = finalById(), f = byId[p.father_id], yrs = datesOf()[fid] || {};
  build(clear($('#hero-cap')), {}, [h('span', { class: 'zh', style: { color: 'var(--rust)' } }, p.name), ' ',
    (p.aliases || []).length ? h('span', { class: 'lbl' }, 'courtesy name ', h('span', { class: 'zh' }, p.aliases[0]), ' · ') : null,
    p.generation != null ? h('span', { class: 'lbl' }, h('span', { class: 'zh' }, genLabel(p.generation)), ' · ') : null,
    f ? h('span', { class: 'lbl' }, 'son of ', h('span', { class: 'zh' }, f.name), ' · ') : null,
    yrs.birth ? h('span', { class: 'lbl' }, `born ${yrs.birth} · `) : null,
    h('span', { class: 'lbl' }, `page ${entryPages(fid).map(x => x.label).join(', ')}`)]);
}

/* ============================================================ loading */
async function load(layout) {
  if (S.layout === layout && S.D) return;
  S.layout = layout; S.page = 0; S.person = null; S.rec = null; S.recView = null; S.band = 0; S.cut = null; S.pour = null;
  try { localStorage.setItem('gen-layout', layout); } catch (e) { /* storage unavailable */ }
  if (location.hash.slice(1) !== layout && ['vertical', 'horizontal', 'pedigree'].includes(location.hash.slice(1))) history.replaceState(null, '', '#' + layout);
  drawPicker();
  if (!S.cache[layout]) {
    const r = await fetch(`data/${layout}.json`);
    S.cache[layout] = await r.json();
  }
  S.D = S.cache[layout];
  // follow one man through every stage; start on the page his entry begins on
  const hero = S.D.final.find(p => p.name === FOLLOW[layout]) || S.D.final[0];
  S.follow = hero.id; S.person = hero.id; S.rec = rawOf(hero.id); S.recView = rawOf(hero.id);
  const pi = S.D.pages.indexOf(entryPages(hero.id)[0]); S.page = pi >= 0 ? pi : 0;
  drawStrip(); railCur(); drawHero(); drawJourney();
  const steps = [drawLocate, drawOCR, drawOtsu, drawBook, drawReader, drawCorrect, drawCont, drawRecord, drawDates, drawMerge, drawFathers, drawRepair, drawGens, drawTree];
  for (const f of steps) { try { f(); } catch (e) { console.error(f.name, e); } }
  $('#sources').innerHTML = `Pages: ${esc(S.D.book.title)} (<span class="zh">${esc(S.D.book.key)}</span>), ${S.D.pages.map(p => p.label).join(', ')}.`;
}

drawRail(); watchSections();
new IntersectionObserver(es => { heroVisible = es[0].isIntersecting; }).observe($('#hero'));
let start = 'vertical';
try { start = localStorage.getItem('gen-layout') || start; } catch (e) { /* storage unavailable */ }
const hs = location.hash.slice(1);
if (['vertical', 'horizontal', 'pedigree'].includes(hs)) start = hs;
load(start);
