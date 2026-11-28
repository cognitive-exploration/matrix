import './style.css';
import catalog from './data/catalog.json';

// ---- データ ------------------------------------------------------------
type Aspect = (typeof catalog.aspects)[number];
type Op = (typeof catalog.operations)[number];
const ASPECTS: Aspect[] = catalog.aspects;
const OPS: Op[] = [...catalog.operations].sort((a, b) => a.group - b.group || a.col - b.col);
const GROUPS = catalog.groups;
const aspectById = new Map(ASPECTS.map((a) => [a.id, a]));
const opById = new Map(OPS.map((o) => [o.id, o]));
const cellId = (a: string, c: string) => `${a}-${c}`;

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);

// ---- 端末ごとの記録（失敗しても動く） ----------------------------------
const store = {
  get(key: string): string | null {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set(key: string, v: string) {
    try { localStorage.setItem(key, v); } catch { /* 保存できなくても続行 */ }
  },
};
const seen = new Set<string>(JSON.parse(store.get('cem-seen') ?? '[]'));
const markSeen = (id: string) => {
  if (seen.has(id)) return;
  seen.add(id);
  store.set('cem-seen', JSON.stringify([...seen]));
  document.querySelector(`.cell[data-id="${id}"]`)?.classList.add('seen');
  renderProgress();
};

// ---- ヘッダー ----------------------------------------------------------
$('#meta').textContent = `様相 12 × 認知操作 16 ・ カタログ v${catalog.meta.catalogVersion}`;
function renderProgress() {
  const n = seen.size;
  const el = $('#progress');
  el.innerHTML = `<i style="--p:${(n / 192) * 100}%"></i>${n}<small>/192</small>`;
  el.title = `開いたセル ${n}/192（この端末に保存）。ダブルクリックで記録を消す`;
}
$('#progress').addEventListener('dblclick', () => {
  if (!seen.size || !confirm('開いたセルの記録を消しますか？')) return;
  seen.clear();
  store.set('cem-seen', '[]');
  document.querySelectorAll('.cell.seen').forEach((c) => c.classList.remove('seen'));
  renderProgress();
});

// ---- 地図（12×16 の格子） ----------------------------------------------
const world = $('#world');
const viewport = $('#viewport');
function buildMap() {
  const h: string[] = [];
  h.push(`<div class="corner"><span>様相 ↓</span><span>認知操作 →</span></div>`);
  for (const g of GROUPS) h.push(`<div class="band g${g.row}" style="grid-column:${2 + (g.row - 1) * 4} / span 4">${g.row}. ${esc(g.name)}</div>`);
  OPS.forEach((o, i) =>
    h.push(`<a class="colhead g${o.group}" href="#${o.id}" data-op="${o.id}" style="grid-column:${i + 2}"><small>${o.id}</small><b>${esc(o.name)}</b></a>`),
  );
  ASPECTS.forEach((a, r) => {
    h.push(`<a class="rowhead" href="#${a.id}" data-aspect="${a.id}" style="grid-row:${r + 3}"><small>${a.id}</small><b>${esc(a.name)}</b></a>`);
    OPS.forEach((o, i) => {
      const id = cellId(a.id, o.id);
      h.push(
        `<a class="cell g${o.group}${seen.has(id) ? ' seen' : ''}" href="#${id}" data-id="${id}" data-aspect="${a.id}" data-op="${o.id}" style="grid-row:${r + 3};grid-column:${i + 2}" aria-label="${esc(a.name)} × ${esc(o.name)}"><span class="dot"></span><span class="lbl"><b>${esc(o.name)}</b><i>${esc(a.name)}</i></span></a>`,
      );
    });
  });
  world.innerHTML = h.join('');
  $('#legend').innerHTML = GROUPS.map((g) => `<span class="g${g.row}"><i></i>${esc(g.name)}</span>`).join('');
}

// 十字の強調（行と列）
let hoverA: string | null = null, hoverC: string | null = null;
function setCross(a: string | null, c: string | null) {
  if (a === hoverA && c === hoverC) return;
  hoverA = a; hoverC = c;
  world.classList.toggle('crossing', !!(a || c));
  world.querySelectorAll('.on-row,.on-col').forEach((e) => e.classList.remove('on-row', 'on-col'));
  if (a) world.querySelectorAll(`[data-aspect="${a}"]`).forEach((e) => e.classList.add('on-row'));
  if (c) world.querySelectorAll(`[data-op="${c}"]`).forEach((e) => e.classList.add('on-col'));
}
world.addEventListener('pointerover', (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-aspect],[data-op]');
  if (t) setCross(t.dataset.aspect ?? null, t.dataset.op ?? null);
});
const restCross = () => (route.kind === 'cell' ? setCross(route.a!, route.c!) : setCross(null, null));
world.addEventListener('pointerleave', () => restCross());

// ---- パンとズーム ------------------------------------------------------
const view = { x: 0, y: 0, k: 1 };
const MIN_K = 0.25, MAX_K = 3;
function apply(animate = false) {
  world.classList.toggle('animate', animate);
  world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.k})`;
  world.classList.toggle('zoom-far', view.k < 0.62);
  world.classList.toggle('zoom-near', view.k > 1.35);
}
function fit(animate = false) {
  const vw = viewport.clientWidth, vh = viewport.clientHeight;
  const ww = world.scrollWidth, wh = world.scrollHeight;
  const pad = vw < 640 ? 12 : 40;
  view.k = Math.min(Math.max(Math.min((vw - pad * 2) / ww, (vh - pad * 2) / wh), MIN_K), 1.4);
  // 狭い画面では、縮小しすぎず左上から見せる
  if (vw < 640) view.k = Math.max(view.k, 0.55);
  view.x = Math.max(pad, (vw - ww * view.k) / 2);
  view.y = vw < 640 ? pad : Math.max(pad, (vh - wh * view.k) / 2);
  apply(animate);
}
function zoomAt(px: number, py: number, k: number, animate = false) {
  k = Math.min(MAX_K, Math.max(MIN_K, k));
  view.x = px - ((px - view.x) * k) / view.k;
  view.y = py - ((py - view.y) * k) / view.k;
  view.k = k;
  apply(animate);
}
/** セルがパネルに隠れず見える位置にあれば動かさない。外れていれば最小限だけ移動する */
function reveal(el: HTMLElement) {
  const narrow = window.innerWidth <= 900;
  const panelW = panel.hidden || narrow ? 0 : panel.offsetWidth;
  const panelH = !panel.hidden && narrow ? panel.offsetHeight : 0;
  const vw = viewport.clientWidth - panelW, vh = viewport.clientHeight - panelH;
  const m = 24;
  const x0 = view.x + el.offsetLeft * view.k, y0 = view.y + el.offsetTop * view.k;
  const x1 = x0 + el.offsetWidth * view.k, y1 = y0 + el.offsetHeight * view.k;
  let dx = 0, dy = 0;
  if (x0 < m) dx = m - x0; else if (x1 > vw - m) dx = vw - m - x1;
  if (y0 < m) dy = m - y0; else if (y1 > vh - m) dy = vh - m - y1;
  if (!dx && !dy) return;
  view.x += dx; view.y += dy;
  apply(true);
}
viewport.addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = viewport.getBoundingClientRect();
  const px = e.clientX - r.left, py = e.clientY - r.top;
  // トラックパッドのピンチ（ctrlKey 付きで届く）とマウスホイールは拡大、二本指スクロールは移動
  const isMouseWheel = e.deltaMode === 1 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY));
  if (e.ctrlKey || e.metaKey) zoomAt(px, py, view.k * Math.exp(-e.deltaY * 0.01));
  else if (isMouseWheel) zoomAt(px, py, view.k * Math.exp(-(e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY) * 0.0015));
  else { view.x -= e.deltaX; view.y -= e.deltaY; apply(); }
}, { passive: false });

const pointers = new Map<number, { x: number; y: number }>();
let drag: { x: number; y: number; vx: number; vy: number; moved: boolean } | null = null;
let pinch: { d: number; k: number } | null = null;
viewport.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
  if (pointers.size === 2) {
    const [p, q] = [...pointers.values()];
    pinch = { d: Math.hypot(p.x - q.x, p.y - q.y), k: view.k };
  }
});
viewport.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pointers.size === 2) {
    const [p, q] = [...pointers.values()];
    const r = viewport.getBoundingClientRect();
    zoomAt((p.x + q.x) / 2 - r.left, (p.y + q.y) / 2 - r.top, (pinch.k * Math.hypot(p.x - q.x, p.y - q.y)) / pinch.d);
    if (drag) drag.moved = true;
    return;
  }
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 5) return;
  if (!drag.moved) { drag.moved = true; viewport.setPointerCapture(e.pointerId); viewport.classList.add('grabbing'); }
  view.x = drag.vx + dx; view.y = drag.vy + dy;
  apply();
});
const endPointer = (e: PointerEvent) => {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  if (pointers.size === 0) {
    viewport.classList.remove('grabbing');
    // ドラッグした直後のクリックはセルを開かない
    if (drag?.moved) { const stop = (ev: Event) => { ev.preventDefault(); ev.stopPropagation(); }; window.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0); }
    drag = null;
  }
};
viewport.addEventListener('pointerup', endPointer);
viewport.addEventListener('pointercancel', endPointer);
$('#btn-fit').addEventListener('click', () => fit(true));
window.addEventListener('resize', () => { if (route.kind === 'none') fit(); });

// ---- 暗記マップ --------------------------------------------------------
function buildMemory() {
  $('#map-a').innerHTML = ASPECTS.map(
    (a) => `<a class="tile" href="#${a.id}" data-aspect="${a.id}"><small>${a.id}</small><b>${esc(a.name)}</b><span>${esc(a.summary)}</span></a>`,
  ).join('');
  $('#map-b').innerHTML = GROUPS.map(
    (g) =>
      `<div class="mrow g${g.row}"><span class="mrow-name">${g.row}. ${esc(g.name)}</span>${OPS.filter((o) => o.group === g.row)
        .map((o) => `<a class="tile g${o.group}" href="#${o.id}" data-op="${o.id}"><small>${o.id}</small><b>${esc(o.name)}</b><span>${esc(o.question)}</span></a>`)
        .join('')}</div>`,
  ).join('');
}
const hideBox = $<HTMLInputElement>('#hide-labels');
hideBox.addEventListener('change', () => {
  $('#view-memory').classList.toggle('hidden-labels', hideBox.checked);
  document.querySelectorAll('.tile.revealed').forEach((t) => t.classList.remove('revealed'));
});
// ラベルを隠しているときは、最初のクリックで答えを見せる
$('#view-memory').addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('.tile');
  if (!t || !hideBox.checked || t.classList.contains('revealed')) return;
  e.preventDefault();
  t.classList.add('revealed');
});

// ---- 表示の切り替え ----------------------------------------------------
let currentView: 'map' | 'memory' = 'map';
function setView(v: 'map' | 'memory') {
  currentView = v;
  $('#view-map').hidden = v !== 'map';
  $('#view-memory').hidden = v !== 'memory';
  document.querySelectorAll<HTMLElement>('[data-view]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === v)));
  store.set('cem-view', v);
  if (v === 'map') requestAnimationFrame(() => (route.kind === 'cell' ? reveal(cellEl(route.a!, route.c!)) : fit()));
}
document.querySelectorAll<HTMLElement>('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view as 'map' | 'memory')));

// ---- 詳細パネル（URL のハッシュで開く） --------------------------------
const panel = $('#panel');
type Route = { kind: 'none' | 'cell' | 'aspect' | 'op'; a?: string; c?: string };
let route: Route = { kind: 'none' };
const cellEl = (a: string, c: string) => world.querySelector<HTMLElement>(`.cell[data-id="${cellId(a, c)}"]`)!;

function parseHash(): Route {
  const h = decodeURIComponent(location.hash.slice(1));
  let m = h.match(/^(S\d\d)-(C\d\d)$/);
  if (m && aspectById.has(m[1]) && opById.has(m[2])) return { kind: 'cell', a: m[1], c: m[2] };
  m = h.match(/^S\d\d$/);
  if (m && aspectById.has(h)) return { kind: 'aspect', a: h };
  m = h.match(/^C\d\d$/);
  if (m && opById.has(h)) return { kind: 'op', c: h };
  return { kind: 'none' };
}

const groupChip = (o: Op) => `<a class="crumb g${o.group}" href="#${o.id}">${o.id} ${esc(o.name)}</a>`;
const aspectChip = (a: Aspect) => `<a class="crumb aspect" href="#${a.id}">${a.id} ${esc(a.name)}</a>`;

function aspectSubs(a: Aspect) {
  return `<ul class="subs">${a.subs
    .map((s) => `<li><span class="sid">${s.id}</span><b>${esc(s.name)}</b><span class="ex">${esc(s.examples)}</span></li>`)
    .join('')}</ul>`;
}
function opSubs(o: Op) {
  return `<ul class="subs">${o.subs
    .map((s) => `<li><span class="sid">${s.id}</span><b>${esc(s.name)}</b><span class="ex">${esc(s.example)}</span></li>`)
    .join('')}</ul>`;
}
function opFacts(o: Op) {
  return `<dl class="facts"><dt>入力 → 出力</dt><dd>${esc(o.io)}</dd><dt>適用に必要なもの</dt><dd>${esc(o.requires)}</dd></dl>`;
}

function renderCell(a: Aspect, o: Op) {
  const ai = ASPECTS.indexOf(a), oi = OPS.indexOf(o);
  const nav = (da: number, dc: number, label: string, key: string) => {
    const na = ASPECTS[ai + da], no = OPS[oi + dc];
    return na && no ? `<a class="navbtn" href="#${cellId(na.id, no.id)}" title="${label}"><kbd>${key}</kbd>${esc(da ? na.name : no.name)}</a>` : `<span class="navbtn off"><kbd>${key}</kbd>—</span>`;
  };
  return `
    <h2 class="title"><span>${esc(a.name)}</span><em>×</em><span class="g${o.group}-text">${esc(o.name)}</span></h2>
    <p class="ask"><span class="ask-a">〔${esc(a.name)}：${esc(a.summary)}〕について</span><span class="ask-q">${esc(o.question)}</span></p>
    <nav class="cellnav">${nav(0, -1, '左の操作', '←')}${nav(-1, 0, '上の様相', '↑')}${nav(1, 0, '下の様相', '↓')}${nav(0, 1, '右の操作', '→')}</nav>
    <section><h3>着目する中分類 <small>${a.id} ・ ${a.subs.length}</small></h3>${aspectSubs(a)}</section>
    <section><h3>操作の型 <small>${o.id}</small></h3>${opFacts(o)}</section>
    <section><h3>下位パターン <small>${o.id} ・ ${o.subs.length}</small></h3>${opSubs(o)}</section>`;
}
function renderAspect(a: Aspect) {
  return `
    <h2 class="title"><span>${esc(a.name)}</span></h2>
    <p class="lead">${esc(a.summary)}</p>
    <section><h3>中分類 <small>${a.subs.length}</small></h3>${aspectSubs(a)}</section>
    <section><h3>この様相で使う認知操作</h3><div class="linkgrid">${OPS.map(
      (o) => `<a class="g${o.group}${seen.has(cellId(a.id, o.id)) ? ' seen' : ''}" href="#${cellId(a.id, o.id)}">${esc(o.name)}</a>`,
    ).join('')}</div></section>`;
}
function renderOp(o: Op) {
  return `
    <h2 class="title"><span class="g${o.group}-text">${esc(o.name)}</span></h2>
    <p class="ask"><span class="ask-q">${esc(o.question)}</span></p>
    <section><h3>操作の型</h3>${opFacts(o)}</section>
    <section><h3>下位パターン <small>${o.subs.length}</small></h3>${opSubs(o)}</section>
    <section><h3>この操作を当てる様相</h3><div class="linkgrid">${ASPECTS.map(
      (a) => `<a class="g${o.group}${seen.has(cellId(a.id, o.id)) ? ' seen' : ''}" href="#${cellId(a.id, o.id)}">${esc(a.name)}</a>`,
    ).join('')}</div></section>`;
}

function openRoute(r: Route) {
  route = r;
  world.querySelectorAll('.selected').forEach((e) => e.classList.remove('selected'));
  document.body.classList.toggle('has-panel', r.kind !== 'none');
  if (r.kind === 'none') { panel.hidden = true; restCross(); document.title = '探索マトリクス'; return; }
  const a = r.a ? aspectById.get(r.a)! : null;
  const o = r.c ? opById.get(r.c)! : null;
  let crumbs = '', body = '', title = '';
  if (r.kind === 'cell' && a && o) {
    crumbs = aspectChip(a) + `<span class="x">×</span>` + groupChip(o);
    body = renderCell(a, o);
    title = `${a.name} × ${o.name}`;
    markSeen(cellId(a.id, o.id));
  } else if (r.kind === 'aspect' && a) {
    crumbs = `<span class="crumb kind">様相</span>` + aspectChip(a);
    body = renderAspect(a);
    title = `様相 ${a.name}`;
  } else if (o) {
    crumbs = `<span class="crumb kind">認知操作 ・ ${esc(GROUPS[o.group - 1].name)}</span>` + groupChip(o);
    body = renderOp(o);
    title = `認知操作 ${o.name}`;
  }
  $('#panel-crumbs').innerHTML = crumbs;
  const b = $('#panel-body');
  b.innerHTML = body;
  b.scrollTop = 0;
  panel.hidden = false;
  panel.classList.remove('enter');
  void panel.offsetWidth;
  panel.classList.add('enter');
  document.title = `${title} ・ 探索マトリクス`;
  // 地図上の位置を示す
  const sel = r.kind === 'cell' ? [cellEl(r.a!, r.c!)] : [...world.querySelectorAll<HTMLElement>(r.kind === 'aspect' ? `.rowhead[data-aspect="${r.a}"]` : `.colhead[data-op="${r.c}"]`)];
  sel.forEach((e) => e.classList.add('selected'));
  restCross();
  if (currentView === 'map' && r.kind === 'cell') requestAnimationFrame(() => reveal(sel[0]));
}
const closePanel = () => {
  history.pushState(null, '', location.pathname + location.search);
  openRoute({ kind: 'none' });
};
window.addEventListener('hashchange', () => openRoute(parseHash()));
window.addEventListener('popstate', () => openRoute(parseHash()));
$('#btn-close').addEventListener('click', closePanel);
$('#btn-copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(location.href); toast('リンクをコピーしました'); } catch { toast(location.href); }
});

let toastTimer = 0;
function toast(msg: string) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('show'), 1600);
}

// ---- ランダム ----------------------------------------------------------
function randomCell() {
  const all = ASPECTS.flatMap((a) => OPS.map((o) => cellId(a.id, o.id)));
  const unseen = all.filter((id) => !seen.has(id));
  const pool = unseen.length ? unseen : all;
  const id = pool[Math.floor(Math.random() * pool.length)];
  if (currentView !== 'map') setView('map');
  location.hash = id;
  if (!unseen.length) toast('192セルをすべて開きました');
}
$('#btn-random').addEventListener('click', randomCell);

// ---- 検索 --------------------------------------------------------------
type Hit = { href: string; kind: string; label: string; sub: string; score: number; a?: string; c?: string };
const norm = (s: string) => s.toLowerCase().normalize('NFKC');
const INDEX: Omit<Hit, 'score'>[] = [
  ...ASPECTS.map((a) => ({ href: `#${a.id}`, kind: '様相', label: `${a.id} ${a.name}`, sub: a.summary, a: a.id })),
  ...ASPECTS.flatMap((a) => a.subs.map((s) => ({ href: `#${a.id}`, kind: '中分類', label: `${s.id} ${s.name}`, sub: s.examples, a: a.id }))),
  ...OPS.map((o) => ({ href: `#${o.id}`, kind: '認知操作', label: `${o.id} ${o.name}`, sub: o.question, c: o.id })),
  ...OPS.flatMap((o) => o.subs.map((s) => ({ href: `#${o.id}`, kind: '下位パターン', label: `${s.id} ${s.name}`, sub: s.example, c: o.id }))),
];
const searchEl = $('#search');
const q = $<HTMLInputElement>('#q');
const results = $('#results');
let hits: Hit[] = [];
let active = 0;
function runSearch() {
  const terms = norm(q.value).split(/\s+/).filter(Boolean);
  world.classList.toggle('searching', terms.length > 0);
  world.querySelectorAll('.lit').forEach((e) => e.classList.remove('lit'));
  if (!terms.length) { hits = []; results.innerHTML = ''; $('#search-count').textContent = ''; return; }
  hits = INDEX.map((h) => {
    const L = norm(h.label), S = norm(h.sub);
    let score = 0;
    for (const t of terms) {
      if (L.includes(t)) score += L.startsWith(t) || L.includes(' ' + t) ? 4 : 3;
      else if (S.includes(t)) score += 1;
      else return { ...h, score: 0 };
    }
    return { ...h, score: score + (h.kind === '様相' || h.kind === '認知操作' ? 1 : 0) };
  })
    .filter((h) => h.score > 0)
    .sort((x, y) => y.score - x.score);
  active = 0;
  const as = new Set(hits.map((h) => h.a).filter(Boolean)), cs = new Set(hits.map((h) => h.c).filter(Boolean));
  world.querySelectorAll<HTMLElement>('[data-aspect],[data-op]').forEach((e) => {
    if ((e.dataset.aspect && as.has(e.dataset.aspect)) || (e.dataset.op && cs.has(e.dataset.op))) e.classList.add('lit');
  });
  $('#search-count').textContent = `${hits.length} 件`;
  const mark = (s: string) => {
    let out = esc(s);
    for (const t of terms) out = out.replace(new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (m) => `<mark>${m}</mark>`);
    return out;
  };
  results.innerHTML = hits
    .slice(0, 60)
    .map((h, i) => `<li role="option" data-i="${i}" class="${i === 0 ? 'active' : ''}"><span class="kind">${h.kind}</span><b>${mark(h.label)}</b><span class="sub">${mark(h.sub)}</span></li>`)
    .join('') || `<li class="empty">見つかりません</li>`;
}
function setActive(i: number) {
  const items = results.querySelectorAll('li[data-i]');
  if (!items.length) return;
  active = (i + items.length) % items.length;
  items.forEach((li, k) => li.classList.toggle('active', k === active));
  items[active].scrollIntoView({ block: 'nearest' });
}
function openSearch() {
  searchEl.hidden = false;
  q.select();
  q.focus();
  runSearch();
}
function closeSearch() {
  q.blur();
  searchEl.hidden = true;
  world.classList.remove('searching');
  world.querySelectorAll('.lit').forEach((e) => e.classList.remove('lit'));
}
function pick(i: number) {
  const h = hits[i];
  if (!h) return;
  closeSearch();
  location.hash = h.href.slice(1);
}
q.addEventListener('input', runSearch);
q.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
  else if (e.key === 'Enter') { e.preventDefault(); pick(active); }
  else if (e.key === 'Escape') { e.preventDefault(); closeSearch(); }
});
results.addEventListener('click', (e) => {
  const li = (e.target as HTMLElement).closest<HTMLElement>('li[data-i]');
  if (li) pick(Number(li.dataset.i));
});
searchEl.addEventListener('click', (e) => { if (e.target === searchEl) closeSearch(); });
$('#btn-search').addEventListener('click', openSearch);

// ---- 明暗 --------------------------------------------------------------
$('#btn-theme').addEventListener('click', () => {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = dark ? 'light' : 'dark';
  store.set('cem-theme', root.dataset.theme);
});

// ---- キーボード --------------------------------------------------------
function move(da: number, dc: number) {
  let a = ASPECTS.findIndex((x) => x.id === (route.a ?? hoverA));
  let c = OPS.findIndex((x) => x.id === (route.c ?? hoverC));
  if (a < 0) a = 0;
  if (c < 0) c = 0;
  if (route.kind === 'cell' || route.kind === 'aspect' || route.kind === 'op') { a += da; c += dc; }
  a = Math.min(ASPECTS.length - 1, Math.max(0, a));
  c = Math.min(OPS.length - 1, Math.max(0, c));
  if (currentView !== 'map') setView('map');
  location.hash = cellId(ASPECTS[a].id, OPS[c].id);
}
window.addEventListener('keydown', (e) => {
  if (!searchEl.hidden || e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = (e.target as HTMLElement).tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  const k = e.key;
  if (k === '/' || (k === 'k' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); openSearch(); }
  else if (k === 'Escape') { if (route.kind !== 'none') closePanel(); }
  else if (k === 'r' || k === 'R') randomCell();
  else if (k === 'm' || k === 'M') setView(currentView === 'map' ? 'memory' : 'map');
  else if ((k === 'h' || k === 'H') && currentView === 'memory') { hideBox.checked = !hideBox.checked; hideBox.dispatchEvent(new Event('change')); }
  else if (k === '0') fit(true);
  else if (k === '+' || k === '=') zoomAt(viewport.clientWidth / 2, viewport.clientHeight / 2, view.k * 1.25, true);
  else if (k === '-') zoomAt(viewport.clientWidth / 2, viewport.clientHeight / 2, view.k / 1.25, true);
  else if (k.startsWith('Arrow')) {
    e.preventDefault();
    move(k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0, k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0);
  }
});

// ---- 起動 --------------------------------------------------------------
buildMap();
buildMemory();
renderProgress();
const initial = parseHash();
setView(store.get('cem-view') === 'memory' && initial.kind !== 'cell' ? 'memory' : 'map');
fit();
openRoute(initial);
