{
const E = Engine, Y = Symbols, $ = id => document.getElementById(id);
const esc = s => s.replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const clone = v => JSON.parse(JSON.stringify(v));
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String.fromCharCode(a + i)).join('');

// ---- 文字の一覧 ----
const SETS = {
  hira: ['ひらがな', range(0x3041, 0x3096) + 'ゝゞ'],
  kata: ['カタカナ', range(0x30a1, 0x30fa) + 'ーヽヾ'],
  latin: ['英数字', range(0x30, 0x39) + range(0x41, 0x5a) + range(0x61, 0x7a) + range(0x21, 0x2f) + range(0x3a, 0x40) + range(0x5b, 0x60) + '{|}~¥'],
  sym: ['記号', Object.keys(Y.T).join('') + '々〆゛゜'],
  wide: ['全角英数', range(0xff10, 0xff19) + range(0xff21, 0xff3a) + range(0xff41, 0xff5a)],
  edu: ['教育漢字', Charsets.edu], joyo: ['ほかの常用漢字', Charsets.joyo], l1: ['第一水準のほか', Charsets.l1], l2: ['第二水準', Charsets.l2], mine: ['直した文字', '']
};
const RANGES = [['kana', 'かな・英数字・記号', ['hira','kata','latin','sym','wide']], ['edu', '+ 教育漢字', ['edu']], ['joyo', '+ 常用漢字', ['joyo']], ['l1', '+ 第一水準漢字', ['l1']], ['l2', '+ 第二水準漢字(すべて)', ['l2']]];
const known = new Set(Object.values(SETS).flatMap(s => [...s[1]]));
const PRE = [
  ['ゴシック', {}], ['細ゴシック', { weight: 38, ratio: .95 }], ['極太ゴシック', { weight: 132, ratio: .78, taper: .12 }],
  ['丸ゴシック', { weight: 82, ratio: .96, taper: 0, round: 1 }], ['明朝', { weight: 70, ratio: .24, taper: .95, uroko: 1, kana: 90 }],
  ['太明朝', { weight: 118, ratio: .2, taper: .92, uroko: 1, kana: 90 }], ['ペン字', { weight: 46, ratio: .9, taper: .5, round: .8, form: 0, kana: 90 }]
];
const pct = v => Math.round(v) + '%', p100 = v => Math.round(v * 100) + '%';
const SL = [ // キー, 名前, 最小, 最大, 刻み, 表示
  ['weight', '太さ', 12, 180, 1, v => v], ['ratio', '横線の太さ(縦線に対して)', .12, 1.1, .01, p100], ['taper', 'はらいの細り', 0, 1, .01, p100], ['uroko', 'うろこ', 0, 1.6, .05, p100],
  ['round', '角の丸み', 0, 1, .05, p100], ['thin', '画数の多い字を細く', 0, 2, .05, p100], ['kanji', '漢字の大きさ', 70, 110, 1, pct], ['kana', 'かなの大きさ', 70, 110, 1, pct],
  ['latin', '英数字の大きさ', 70, 120, 1, pct], ['wide', '平体・長体(横幅)', 60, 140, 1, pct], ['slant', '傾き', -15, 20, 1, v => v + '°'], ['track', '字間', -80, 200, 5, v => v]
];

// ---- 状態 ----
const fresh = () => ({ v: 1, name: 'わたしのフォント', ascii: 'MyFont', S: { ...E.DEFAULT }, pre: 'ゴシック', g: {}, text: '春の夜、風と文字をつくる。\nカタカナもABCも123も', vert: false, ps: 84, cur: '永', set: 'hira', page: 0, range: 'joyo', guide: false });
let P = fresh(), B = {}, B2 = null, cache = new Map(), skel = new Map(), clipb = null, msgT;
let tool = 'sel', kind = 's', sel = [], node = -1, draft = null;
const hist = {}; // 文字ごとの取り消し履歴

const store = (() => {
  const db = new Promise((ok, ng) => { try { const r = indexedDB.open('font-maker', 1); r.onupgradeneeded = () => r.result.createObjectStore('p'); r.onsuccess = () => ok(r.result); r.onerror = ng; } catch (e) { ng(e); } });
  db.catch(() => {});
  return { get: () => db.then(d => new Promise((ok, ng) => { const r = d.transaction('p').objectStore('p').get('project'); r.onsuccess = () => ok(r.result); r.onerror = ng; })), set: v => db.then(d => new Promise((ok, ng) => { const t = d.transaction('p', 'readwrite'); t.objectStore('p').put(v, 'project'); t.oncomplete = ok; t.onerror = t.onabort = ng; })) };
})();
let saveT, warned; const save = () => { clearTimeout(saveT); saveT = setTimeout(() => store.set(clone(P)).catch(() => { if (!warned) { warned = 1; say('このブラウザーには自動保存できません。「作業を保存」でファイルに残してください。'); } }), 400); window.claude?.hot?.snapshot?.(() => ({ P: clone(P) })); };
const say = t => { $('msg').textContent = t; };

async function load(f) { const r = await fetch(f); if (!r.ok) throw Error(f); return Object.fromEntries((await r.json()).map(([c, ...s]) => [c, s])); }
const need2 = async () => { if (!B2) { const d = await load('base2.json'); B2 = d; Object.assign(B, d); skel.clear(); cache.clear(); } };

// ---- 字形 ----
function base(c) {
  const k = c + P.S.form; if (skel.has(k)) return skel.get(k);
  let r = Y.get(c);
  if (!r && Y.BACK[c]) r = Y.get(Y.BACK[c]);
  if (!r && B[c]) r = E.skeleton(c, B[c], P.S.form);
  if (!r && Y.HALF[c]) { r = clone(base(Y.HALF[c])); r.forEach(e => e.p.forEach(v => { v[1] -= 20; })); }
  skel.set(k, r || []); return r || [];
}
const els = c => P.g[c]?.e || base(c);
function glyph(c) { let g = cache.get(c); if (!g) { const o = P.g[c] || {}; g = E.build(c, els(c), P.S, { w: o.w, adv: o.adv }); cache.set(c, g); } return g; }
const vmap = (c, g) => Y.V.r.includes(c) ? (x, y) => [1000 - y, x] : Y.V.m.includes(c) ? (x, y) => [x + 620, y - 620] : Y.V.s.includes(c) ? (x, y) => [x + 110, y - 110] : (x, y) => [x + (1000 - g.adv) / 2, y];
const gsvg = (c, v, extra = '') => { const g = glyph(c), w = v ? 1000 : g.adv; return `<svg viewBox="0 0 ${w} 1000" style="width:${w/1000}em" ${extra}><path d="${E.svg(g.c, v ? vmap(c, g) : undefined)}"/></svg>`; };

function drawProof() {
  const v = P.vert; $('proof').className = v ? 'v' : ''; $('proof').style.setProperty('--ps', P.ps + 'px');
  $('proof').innerHTML = P.text.split('\n').map(l => '<div class="ln">' + [...l].map(c => c === ' ' ? '<svg style="width:.3em" viewBox="0 0 300 1000"></svg>' : c === '　' ? '<svg style="width:1em" viewBox="0 0 1000 1000"></svg>' : gsvg(c, v, `data-c="${esc(c)}"${els(c).length ? '' : ' class="none"'}`)).join('') + '</div>').join('');
}
function drawPresets() {
  $('presets').innerHTML = PRE.map(([n, s], i) => { const S = { ...E.DEFAULT, ...s }, g = E.build('永', E.skeleton('永', B['永'], S.form), S); return `<button data-i="${i}" aria-pressed="${P.pre === n}"><svg viewBox="0 0 1000 1000"><path d="${E.svg(g.c)}"/></svg>${n}</button>`; }).join('');
}
function drawSliders() {
  $('sliders').innerHTML = SL.map(([k, n, a, b, s, f]) => `<label for="s-${k}">${n}<output id="o-${k}">${f(P.S[k])}</output><input type="range" id="s-${k}" data-k="${k}" min="${a}" max="${b}" step="${s}" value="${P.S[k]}"></label>`).join('') +
    `<label class="chk"><input type="checkbox" id="s-form" ${P.S.form ? 'checked' : ''}> 線を水平・垂直に整える</label><label class="chk"><input type="checkbox" id="s-prop" ${P.S.prop ? 'checked' : ''}> かなを字幅に合わせて詰める</label>`;
}
const PER = 120;
const setChars = () => P.set === 'mine' ? Object.keys(P.g) : [...SETS[P.set][1]];
function drawGrid() {
  $('sets').innerHTML = Object.entries(SETS).map(([k, s]) => `<button data-s="${k}" aria-pressed="${P.set === k}">${s[0]}</button>`).join('');
  const cs = setChars(), n = Math.max(1, Math.ceil(cs.length / PER)); P.page = Math.min(P.page, n - 1);
  if (P.set === 'l2' && !B2) { $('grid').innerHTML = ''; $('pager').textContent = '第二水準の骨格を読み込んでいます…'; need2().then(drawGrid, () => { $('pager').textContent = '読み込めませんでした。通信を確かめて、もう一度押してください。'; }); return; }
  $('grid').innerHTML = cs.slice(P.page * PER, (P.page + 1) * PER).map(tile).join('');
  $('pager').innerHTML = cs.length ? (n > 1 ? `<button data-d="-1" ${P.page ? '' : 'disabled'}>前へ</button><span>${P.page + 1} / ${n} ページ・${cs.length} 字</span><button data-d="1" ${P.page < n - 1 ? '' : 'disabled'}>次へ</button>` : cs.length + ' 字') : 'まだ直した文字はありません。上の画面で字を直すと、ここに並びます。';
}
const tile = c => { const g = glyph(c), w = Math.max(1000, g.adv), x = (g.adv - w) / 2; return `<button data-c="${esc(c)}" aria-label="${esc(c)}" class="${P.g[c] ? 'ed1' : ''} ${c === P.cur ? 'on' : ''}"><svg viewBox="${x} 0 ${w} 1000"><path d="${E.svg(g.c)}"/></svg></button>`; };
let gridT; const restyle = () => { cache.clear(); drawProof(); clearTimeout(gridT); gridT = setTimeout(() => { drawGrid(); drawEditor(); }, 160); save(); };
const refresh = () => { cache.delete(P.cur); drawEditor(); drawProof(); const t = [...$('grid').children].find(b => b.dataset.c === P.cur); if (t) t.outerHTML = tile(P.cur); if (P.set === 'mine') drawGrid(); save(); };

// ---- 編集 ----
const TOOLS = [['sel', '選ぶ'], ['pen', 'ペン'], ['free', '手描き'], ['rect', '四角'], ['oval', '円'], ['dot', '点']], KINDS = [['s', '線'], ['f', '面'], ['h', '抜き']];
const TYPES = [['', 'そのまま'], ['㇐', '横画'], ['㇑', '縦画'], ['㇒', '左はらい'], ['㇏', '右はらい'], ['㇔', '点'], ['㇀', '右上はらい'], ['㇆', 'はね']];
const HINT = { sel: '線をクリックで選択、ドラッグで移動。丸い節を動かすと形が変わります。節をダブルクリックで角と曲線を切り替え、線をダブルクリックで節を追加。', pen: 'クリックした場所に節を置き、最後の節をもう一度クリックするか Enter で終わります。ドラッグしながら置くと曲線になります。', free: '画面にそのまま描くと、なめらかな線に直します。', rect: 'ドラッグした範囲に四角を作ります。', oval: 'ドラッグした範囲に円を作ります。', dot: 'クリックした場所に、線の太さに合った点を置きます。' };
const h = () => hist[P.cur] ||= { u: [], r: [] };
const snap = () => JSON.stringify(P.g[P.cur] || null);
function begin() { h().u.push(snap()); if (h().u.length > 80) h().u.shift(); h().r = []; own(); }
function own() { const g = P.g[P.cur] ||= {}; g.e ||= clone(base(P.cur)); return g.e; }
function setSnap(s) { const v = JSON.parse(s); if (v) P.g[P.cur] = v; else delete P.g[P.cur]; sel = []; node = -1; refresh(); }
function open(c) { if (!c) return; P.cur = c; sel = []; node = -1; draft = null; if (!known.has(c) && !B[c] && !B2) need2().then(() => { drawProof(); drawEditor(); }, () => {}); drawEditor(); drawGrid(); save(); }

const flatS = () => ({ ...P.S, kanji: 100, kana: 100, latin: 100, wide: 100, slant: 0, track: 0 });
const bbox = list => { const a = [1e9, 1e9, -1e9, -1e9]; list.forEach(e => E.flat(e.p, e.k === 'f' || e.k === 'h').forEach(v => { a[0] = Math.min(a[0], v[0]); a[1] = Math.min(a[1], v[1]); a[2] = Math.max(a[2], v[0]); a[3] = Math.max(a[3], v[1]); })); return a; };
const line = (e) => { const closed = e.k === 'f' || e.k === 'h', p = e.p; let d = `M${p[0][0]} ${p[0][1]}`; for (let i = 0; i < (closed ? p.length : p.length - 1); i++) { const b = p[(i+1) % p.length], c = E.ctrl(p, i, closed); d += c ? `C${c[0].join(' ')} ${c[1].join(' ')} ${b[0]} ${b[1]}` : `L${b[0]} ${b[1]}`; } return d + (closed ? 'Z' : ''); };
function drawEditor() {
  const c = P.cur, L = els(c), g = E.build(c, L, flatS(), { w: P.g[c]?.w }), r = 11;
  let s = `<g fill="none" stroke="var(--line)" stroke-width="2"><path d="M0 0H1000V1000H0ZM500 0V1000M0 500H1000" /><path d="M50 50H950V950H50Z" stroke-dasharray="8 8"/><path d="M-60 ${E.BASE}H1060" stroke="var(--acc)" opacity=".5"/></g>`;
  if (P.guide) s += `<text x="500" y="${E.BASE}" font-size="1000" text-anchor="middle" fill="var(--acc)" opacity=".22" style="font-family:'Zen Kaku Gothic New','Hiragino Sans',sans-serif">${esc(c)}</text>`;
  s += `<path d="${E.svg(g.c, (x, y) => [x - g.dx, y])}" fill="var(--ink)" opacity="${P.guide ? .55 : .8}"/>`;
  L.forEach((e, i) => {
    const on = sel.includes(i);
    if (e.k === 'd') s += `<circle cx="${e.p[0][0]}" cy="${e.p[0][1]}" r="16" data-e="${i}" fill="${on ? 'var(--acc)' : 'var(--bg)'}" stroke="var(--acc)" stroke-width="5"/>`;
    else s += `<path d="${line(e)}" fill="none" stroke="${e.k === 'h' ? 'var(--acc)' : 'var(--bg)'}" stroke-width="3" opacity=".7"/>` + (on ? `<path d="${line(e)}" fill="none" stroke="var(--acc)" stroke-width="6"/>` : '') + `<path d="${line(e)}" fill="none" stroke="transparent" stroke-width="44" pointer-events="stroke" data-e="${i}"/>`;
  });
  if (sel.length && tool === 'sel') {
    const b = bbox(sel.map(i => L[i]));
    if (sel.length > 1 || L[sel[0]].k !== 'd') {
      const q = [b[0]-34, b[1]-34, b[2]+34, b[3]+34], mx = (q[0]+q[2])/2, my = (q[1]+q[3])/2;
      s += `<path d="M${q[0]} ${q[1]}H${q[2]}V${q[3]}H${q[0]}Z" fill="none" stroke="var(--acc)" stroke-width="2" stroke-dasharray="10 7"/>` + [[0,0],[1,0],[2,0],[0,1],[2,1],[0,2],[1,2],[2,2]].map(([x, y]) => `<rect data-h="${x},${y}" x="${[q[0],mx,q[2]][x]-13}" y="${[q[1],my,q[3]][y]-13}" width="26" height="26" fill="var(--bg)" stroke="var(--acc)" stroke-width="4"/>`).join('');
    }
    if (sel.length === 1) L[sel[0]].p.forEach((v, i) => { const e = L[sel[0]]; if (e.a === 3 && i === e.p.length - 1 || e.k === 'd') return; const at = `data-n="${i}" fill="${i === node ? 'var(--acc)' : 'var(--bg)'}" stroke="var(--acc)" stroke-width="5"`; s += `<circle cx="${v[0]}" cy="${v[1]}" r="28" fill="transparent" data-n="${i}"/>` + (v[2] ? `<rect x="${v[0]-r}" y="${v[1]-r}" width="${2*r}" height="${2*r}" ${at}/>` : `<circle cx="${v[0]}" cy="${v[1]}" r="${r+2}" ${at}/>`); });
  }
  if (draft) s += draft.box ? `<path d="M${draft.box[0]} ${draft.box[1]}H${draft.box[2]}V${draft.box[3]}H${draft.box[0]}Z" fill="none" stroke="var(--acc)" stroke-width="4"/>` : (draft.p.length > 1 ? `<path d="${line({ k: 's', p: draft.p })}" fill="none" stroke="var(--acc)" stroke-width="8"/>` : '') + (tool === 'pen' ? draft.p.map(v => `<circle cx="${v[0]}" cy="${v[1]}" r="13" fill="var(--bg)" stroke="var(--acc)" stroke-width="5"/>`).join('') : '');
  $('cv').innerHTML = s; $('cv').style.cursor = tool === 'sel' ? 'default' : 'crosshair';
  // パネル
  $('tools').innerHTML = TOOLS.map(t => `<button data-t="${t[0]}" aria-pressed="${tool === t[0]}">${t[1]}</button>`).join('') + '<span class="gap"></span>' + KINDS.map(t => `<button data-k="${t[0]}" aria-pressed="${kind === t[0]}" title="新しく作る部品の種類">${t[1]}</button>`).join('');
  $('hint').textContent = HINT[tool];
  $('curCh').textContent = c; $('curState').textContent = (P.g[c] ? '直した字' : L.length ? '元の骨格のまま' : 'まだ形がありません') + `・字幅 ${glyph(c).adv}`;
  $('undo').disabled = !h().u.length; $('redo').disabled = !h().r.length; $('reset').disabled = !P.g[c];
  const e = sel.length && L[sel[0]]; $('selBox').disabled = !e;
  $('selType').disabled = !e || e.k !== 's'; $('selW').disabled = !e || !'sd'.includes(e.k);
  const ty = e ? e.t || '' : ''; $('selType').innerHTML = TYPES.map(t => `<option value="${t[0]}">${t[1]}</option>`).join('') + (TYPES.some(t => t[0] === ty) ? '' : `<option value="${ty}">折れ(${ty})</option>`); $('selType').value = ty;
  $('selW').value = e ? (e.w || 1) * 100 : 100; $('selWo').textContent = $('selW').value + '%';
  $('nodeAdd').disabled = sel.length !== 1 || e.k === 'd'; $('nodeTog').disabled = $('nodeDel').disabled = node < 0; $('elPaste').disabled = !clipb;
  const gw = Math.round((P.g[c]?.w || 1) * 100); $('gw').value = gw; $('gwo').textContent = gw + '%'; if (document.activeElement !== $('gadv')) $('gadv').value = P.g[c]?.adv || '';
}
const pt = ev => { const m = $('cv').getScreenCTM(), x = (ev.clientX - m.e) / m.a, y = (ev.clientY - m.f) / m.d; return [Math.round(x), Math.round(y)]; };
const sync = (e, i) => { if (e.a === 3) { const n = e.p.length - 1; if (i === 0) e.p[n] = e.p[0].slice(); if (i === n) e.p[0] = e.p[n].slice(); } };
function add(e) { begin(); own().push({ t: '', a: 0, b: 0, w: 1, ...e }); sel = [own().length - 1]; node = -1; }
function endPen() { const d = draft; draft = null; if (d && d.p && d.p.length > (kind === 's' ? 1 : 2)) { add({ k: kind, p: d.p }); refresh(); } else drawEditor(); }
let drag = null, raf = 0;
const lazy = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; cache.delete(P.cur); drawEditor(); }); };
$('cv').addEventListener('pointerdown', ev => {
  if (ev.button) return; ev.preventDefault(); $('cv').focus({ preventScroll: true }); try { $('cv').setPointerCapture(ev.pointerId); } catch {}
  const a = pt(ev), d = ev.target.dataset;
  if (tool === 'pen') {
    const l = draft?.p.at(-1); if (l && Math.hypot(l[0]-a[0], l[1]-a[1]) < 24) return endPen();
    if (draft && kind !== 's' && Math.hypot(draft.p[0][0]-a[0], draft.p[0][1]-a[1]) < 24) return endPen();
    (draft ||= { p: [] }).p.push([...a, 1]); drag = { m: 'pen', a }; return drawEditor();
  }
  if (tool === 'free') { draft = { p: [[...a, 1]] }; drag = { m: 'free' }; return; }
  if (tool === 'rect' || tool === 'oval') { draft = { box: [...a, ...a], p: [] }; drag = { m: 'box', a }; return; }
  if (tool === 'dot') { add({ k: 'd', p: [[...a, 1]] }); return refresh(); }
  const o = clone(els(P.cur));
  if (d.h) { drag = { m: 'scale', a, o, h: d.h.split(',').map(Number), b: bbox(sel.map(i => o[i])) }; return; }
  if (d.n !== undefined) { node = +d.n; drag = { m: 'node', a, o }; return drawEditor(); }
  if (d.e !== undefined) { const i = +d.e; if (ev.shiftKey) sel = sel.includes(i) ? sel.filter(v => v !== i) : [...sel, i]; else if (!sel.includes(i)) { sel = [i]; } node = -1; drag = { m: 'move', a, o }; return drawEditor(); }
  if (!ev.shiftKey) sel = []; node = -1; draft = { box: [...a, ...a], p: [] }; drag = { m: 'mark', a }; drawEditor();
});
$('cv').addEventListener('pointermove', ev => {
  if (!drag) return; const p = pt(ev), D = drag;
  if (D.m === 'pen') { if (Math.hypot(p[0]-D.a[0], p[1]-D.a[1]) > 25) draft.p.at(-1)[2] = 0; return lazy(); }
  if (D.m === 'free') { for (const e of ev.getCoalescedEvents?.() || [ev]) { const q = pt(e), l = draft.p.at(-1); if (Math.hypot(q[0]-l[0], q[1]-l[1]) > 6) draft.p.push([...q, 1]); } return lazy(); }
  if (D.m === 'box' || D.m === 'mark') { draft.box = [Math.min(D.a[0], p[0]), Math.min(D.a[1], p[1]), Math.max(D.a[0], p[0]), Math.max(D.a[1], p[1])]; return lazy(); }
  let dx = p[0]-D.a[0], dy = p[1]-D.a[1]; if (!D.on) { if (Math.hypot(dx, dy) < 5) return; D.on = 1; begin(); }
  const L = own();
  if (D.m === 'node') { const e = L[sel[0]], o = D.o[sel[0]].p; if (ev.shiftKey) Math.abs(dx) > Math.abs(dy) ? dy = 0 : dx = 0; let x = o[node][0]+dx, y = o[node][1]+dy; for (const q of [o[node-1], o[node+1]]) if (q) { if (Math.abs(q[0]-x) < 7) x = q[0]; if (Math.abs(q[1]-y) < 7) y = q[1]; } e.p[node][0] = x; e.p[node][1] = y; sync(e, node); }
  if (D.m === 'move') sel.forEach(i => L[i].p.forEach((v, k) => { v[0] = D.o[i].p[k][0]+dx; v[1] = D.o[i].p[k][1]+dy; }));
  if (D.m === 'scale') { const [hx, hy] = D.h, b = D.b, w = Math.max(1, b[2]-b[0]), ht = Math.max(1, b[3]-b[1]), ox = hx === 0 ? b[2] : b[0], oy = hy === 0 ? b[3] : b[1]; let sx = hx === 1 ? 1 : 1 + dx*(hx-1)/w, sy = hy === 1 ? 1 : 1 + dy*(hy-1)/ht; if (w < 3) sx = 1; if (ht < 3) sy = 1; if (hx !== 1 && hy !== 1 && ev.shiftKey) sx = sy = Math.max(sx, sy); sx = Math.max(.05, sx); sy = Math.max(.05, sy); sel.forEach(i => L[i].p.forEach((v, k) => { v[0] = Math.round(ox + (D.o[i].p[k][0]-ox)*sx); v[1] = Math.round(oy + (D.o[i].p[k][1]-oy)*sy); })); }
  lazy();
});
const up = ev => {
  const D = drag; drag = null; if (!D) return;
  if (D.m === 'pen') return drawEditor();
  if (D.m === 'free') { const q = draft.p; draft = null; if (q.length > 2) { let p = E.fit(q); if (kind !== 's' && p.length > 3 && Math.hypot(p[0][0]-p.at(-1)[0], p[0][1]-p.at(-1)[1]) < 60) p = p.slice(0, -1); if (kind === 's' || p.length > 2) { add({ k: kind, p }); return refresh(); } } return drawEditor(); }
  if (D.m === 'mark') { const b = draft.box; draft = null; els(P.cur).forEach((e, i) => { const q = bbox([e]); if (q[0] >= b[0] && q[1] >= b[1] && q[2] <= b[2] && q[3] <= b[3] && !sel.includes(i)) sel.push(i); }); return drawEditor(); }
  if (D.m === 'box') {
    const [x0, y0, x1, y1] = draft.box; draft = null; if (x1-x0 < 10 || y1-y0 < 10) return drawEditor();
    let p = tool === 'rect' ? [[x0,y0,1],[x1,y0,1],[x1,y1,1],[x0,y1,1]] : Array.from({ length: 8 }, (_, i) => [Math.round((x0+x1)/2 + (x1-x0)/2*Math.sin(i*Math.PI/4)), Math.round((y0+y1)/2 - (y1-y0)/2*Math.cos(i*Math.PI/4)), 0]);
    add(kind === 's' ? { k: 's', p: [...p, p[0].slice()], a: 3, b: 3 } : { k: kind, p }); tool = 'sel'; return refresh();
  }
  if (D.on) refresh(); else drawEditor();
};
$('cv').addEventListener('pointerup', up); $('cv').addEventListener('pointercancel', up);
function insertAt(q) { const e = els(P.cur)[sel[0]], closed = e.k === 'f' || e.k === 'h', n = e.p.length; let best = [1e9]; for (let i = 0; i < (closed ? n : n-1); i++) { const a = e.p[i], b = e.p[(i+1) % n], c = E.ctrl(e.p, i, closed), f = c ? E.flat([[...a.slice(0, 2), 1], [...b.slice(0, 2), 1]]) : [a, b]; const curve = c ? Array.from({ length: 17 }, (_, k) => { const t = k/16, u = 1-t; return [0, 1].map(m => u*u*u*a[m] + 3*u*u*t*c[0][m] + 3*u*t*t*c[1][m] + t*t*t*b[m]); }) : f; const d = E.near(q, curve); if (d[0] < best[0]) best = [d[0], d[1], d[2], i, c]; } begin(); own()[sel[0]].p.splice(best[3]+1, 0, [Math.round(best[1]), Math.round(best[2]), best[4] ? 0 : 1]); node = best[3]+1; refresh(); }
const togNode = () => { if (node < 0) return; begin(); const e = own()[sel[0]]; e.p[node][2] = e.p[node][2] ? 0 : 1; sync(e, node); refresh(); };
$('cv').addEventListener('dblclick', ev => { if (tool !== 'sel') return; const d = ev.target.dataset; if (d.n !== undefined) { node = +d.n; togNode(); } else if (d.e !== undefined && els(P.cur)[+d.e].k !== 'd') { sel = [+d.e]; insertAt(pt(ev)); } });
const delNode = () => { const e = els(P.cur)[sel[0]]; if (node < 0 || !e) return; const min = e.k === 's' ? (e.a === 3 ? 4 : 2) : 3; if (e.p.length <= min) return delEl(); begin(); const q = own()[sel[0]]; q.p.splice(node, 1); if (q.a === 3 && node === 0) q.p[q.p.length-1] = q.p[0].slice(); node = -1; refresh(); };
const delEl = () => { if (!sel.length) return; begin(); P.g[P.cur].e = own().filter((_, i) => !sel.includes(i)); sel = []; node = -1; refresh(); };
const copy = () => { if (sel.length) { clipb = clone(sel.map(i => els(P.cur)[i])); drawEditor(); } };
const paste = list => { if (!list?.length) return; begin(); const e = own(), n = e.length; e.push(...clone(list)); sel = list.map((_, i) => n + i); node = -1; tool = 'sel'; refresh(); };
const undo = () => { const q = h(); if (q.u.length) { q.r.push(snap()); setSnap(q.u.pop()); } }, redo = () => { const q = h(); if (q.r.length) { q.u.push(snap()); setSnap(q.r.pop()); } };
$('cv').addEventListener('keydown', ev => {
  const k = ev.key, m = ev.ctrlKey || ev.metaKey, ar = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k]; let hit = true;
  if (m && k.toLowerCase() === 'z') ev.shiftKey ? redo() : undo(); else if (m && k === 'y') redo(); else if (m && k === 'c') copy(); else if (m && k === 'v') paste(clipb);
  else if (m && k === 'a') { sel = els(P.cur).map((_, i) => i); node = -1; drawEditor(); } else if (m) hit = false;
  else if (k === 'Enter' && draft) endPen(); else if (k === 'Escape') { draft = null; sel = []; node = -1; drawEditor(); }
  else if (k === 'Delete' || k === 'Backspace') node >= 0 ? delNode() : delEl();
  else if (ar && sel.length) { const s = ev.shiftKey ? 10 : 1; begin(); const L = own(); if (node >= 0) { const v = L[sel[0]].p[node]; v[0] += ar[0]*s; v[1] += ar[1]*s; sync(L[sel[0]], node); } else sel.forEach(i => L[i].p.forEach(v => { v[0] += ar[0]*s; v[1] += ar[1]*s; })); refresh(); }
  else hit = false;
  if (hit) ev.preventDefault();
});
$('tools').onclick = ev => { const d = ev.target.dataset; if (d.t) { tool = d.t; draft = null; if (tool !== 'sel') { sel = []; node = -1; } } if (d.k) { kind = d.k; if (tool === 'sel') tool = 'pen', sel = [], node = -1; } if (d.t || d.k) drawEditor(); };
$('undo').onclick = undo; $('redo').onclick = redo; $('nodeTog').onclick = togNode; $('nodeDel').onclick = delNode; $('elDel').onclick = delEl; $('elCopy').onclick = copy; $('elPaste').onclick = () => paste(clipb);
$('nodeAdd').onclick = () => { const p = els(P.cur)[sel[0]].p, i = node >= 0 && node < p.length - 1 ? node : 0; insertAt([(p[i][0]+p[i+1][0])/2, (p[i][1]+p[i+1][1])/2]); };
$('reset').onclick = () => { h().u.push(snap()); h().r = []; setSnap('null'); };
$('borrowBtn').onclick = async () => { const c = [...$('borrow').value.trim()][0]; if (!c) return $('borrow').focus(); if (!els(c).length && !B2) await need2().catch(() => {}); if (els(c).length) paste(els(c)); else $('hint').textContent = `「${c}」の形はありません。`; };
$('outline').onclick = () => { const g = E.build(P.cur, els(P.cur), flatS(), { w: P.g[P.cur]?.w }); if (!g.c.length) return; begin(); P.g[P.cur].e = g.c.map(q => ({ q, a: E.area(q) })).sort((x, y) => Math.abs(y.a) - Math.abs(x.a)).map(({ q, a }) => ({ k: a > 0 ? 'f' : 'h', t: '', a: 0, b: 0, w: 1, p: q.map(v => [Math.round(v[0] - g.dx), Math.round(v[1]), v[2]]) })); sel = []; node = -1; refresh(); };
// スライダーはひと動かしで取り消し1回分にまとめる
let live = null; const slide = (id, f) => { $(id).addEventListener('input', () => { if (live !== id) { begin(); live = id; } f($(id).value); refresh(); }); $(id).addEventListener('change', () => { live = null; }); };
slide('selW', v => sel.forEach(i => { own()[i].w = v / 100; })); slide('gw', v => { P.g[P.cur].w = v / 100; });
slide('gadv', v => { if (+v >= 50) P.g[P.cur].adv = Math.min(3000, +v); else delete P.g[P.cur].adv; });
$('selType').onchange = () => { begin(); sel.forEach(i => { if (own()[i].k === 's') own()[i].t = $('selType').value; }); refresh(); };
$('guide').onchange = ev => { P.guide = ev.target.checked; drawEditor(); save(); };
$('find').onsubmit = ev => { ev.preventDefault(); open([...$('findCh').value.trim()][0]); };
$('grid').onclick = ev => { const b = ev.target.closest('button'); if (!b) return; open(b.dataset.c); $('editBand').scrollIntoView({ block: 'start' }); };
$('sets').onclick = ev => { const s = ev.target.dataset.s; if (s) { P.set = s; P.page = 0; drawGrid(); save(); } };
$('pager').onclick = ev => { const d = +ev.target.dataset.d; if (d) { P.page += d; drawGrid(); save(); } };
$('proof').onclick = ev => { const s = ev.target.closest('svg'); if (s?.dataset.c) { open(s.dataset.c); $('editBand').scrollIntoView({ block: 'start' }); } };
$('text').oninput = () => { P.text = $('text').value; drawProof(); save(); if (!B2 && [...P.text].some(c => E.isKanji(c) && !B[c])) need2().then(drawProof, () => {}); };
$('vert').onchange = ev => { P.vert = ev.target.checked; drawProof(); save(); };
$('psize').oninput = ev => { P.ps = +ev.target.value; $('proof').style.setProperty('--ps', P.ps + 'px'); save(); };
$('presets').onclick = ev => { const b = ev.target.closest('button'); if (!b) return; const [n, s] = PRE[b.dataset.i]; P.pre = n; P.S = { ...E.DEFAULT, ...s }; drawPresets(); drawSliders(); restyle(); };
$('sliders').oninput = ev => { const t = ev.target, k = t.dataset.k; if (k) { P.S[k] = +t.value; $('o-' + k).textContent = SL.find(s => s[0] === k)[5](P.S[k]); } else P.S[t.id.slice(2)] = t.checked ? 1 : 0; restyle(); };
$('fname').oninput = () => { P.name = $('fname').value; save(); }; $('aname').oninput = () => { P.ascii = $('aname').value; save(); }; $('range').onchange = () => { P.range = $('range').value; save(); };
$('toExport').onclick = () => $('exportBand').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });

// ---- 保存・書き出し ----
async function give(filename, data) {
  if (window.claude?.use) {
    const d = await window.claude.use('downloads'); if (!d) throw Error('この画面ではファイルを保存できません。');
    try { await d.save({ filename, data }); return true; } catch (e) { if (e.code === 'declined') return false; throw Error('保存できませんでした(' + (e.code || e.message) + ')。少し待ってもう一度試してください。'); }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data])); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3e4); return true;
}
const safe = s => s.replace(/[\\/:*?"<>|\x00-\x1f]/g, '').trim() || 'font';
$('saveBtn').onclick = async () => { try { if (await give(safe(P.name) + '.json', JSON.stringify(P))) say('作業を保存しました。「開く」で続きから作れます。'); } catch (e) { say(e.message); } };
$('openBtn').onclick = () => $('openFile').click();
const okEl = e => e && 'sdfh'.includes(e.k) && e.k && Array.isArray(e.p) && e.p.length && e.p.every(v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)) && /^[\u31c0-\u31ef]?$/.test(e.t || '') && Number.isFinite(e.w ?? 1);
function tidy(q) { // 読み込んだ内容から正しい値だけを取り出す
  const f = fresh(), num = (v, d) => Number.isFinite(v) ? v : d; if (!q || q.v !== 1 || typeof q.g !== 'object' || !q.g) return null;
  for (const k of ['name', 'ascii', 'text', 'cur', 'pre']) if (typeof q[k] === 'string') f[k] = q[k]; for (const k of ['vert', 'guide']) f[k] = !!q[k];
  for (const k in f.S) f.S[k] = num(q.S?.[k], f.S[k]); f.ps = num(q.ps, f.ps); f.page = num(q.page, 0); if (SETS[q.set]) f.set = q.set; if (RANGES.some(r => r[0] === q.range)) f.range = q.range;
  f.cur = [...f.cur][0] || '永';
  for (const c in q.g) { const g = q.g[c]; if ([...c].length === 1 && g && Array.isArray(g.e) && g.e.every(okEl)) { f.g[c] = { e: g.e }; if (Number.isFinite(g.w)) f.g[c].w = g.w; if (Number.isFinite(g.adv)) f.g[c].adv = g.adv; } }
  return f;
}
$('openFile').onchange = async ev => { const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; try { const q = tidy(JSON.parse(await f.text())); if (!q) throw 0; P = q; for (const k in hist) delete hist[k]; skel.clear(); cache.clear(); sel = []; node = -1; drawAll(); save(); say(`「${P.name}」を開きました。`); } catch { say('このファイルは開けませんでした。フォント工房で保存した .json を選んでください。'); $('exportBand').scrollIntoView(); } };

function toPath(c, map = (x, y) => [x, y]) { // y を上向きにし、外側の輪郭を反時計回りにする
  const p = new opentype.Path(), T = (x, y) => { const v = map(x, y); return [Math.round(v[0]), Math.round(E.BASE - v[1])]; };
  for (const q0 of c) { const q = q0.slice().reverse(); p.moveTo(...T(q[0][0], q[0][1])); q.forEach((_, i) => { const b = q[(i+1) % q.length], k = E.ctrl(q, i, true); if (k) p.curveTo(...T(...k[0]), ...T(...k[1]), ...T(b[0], b[1])); else if (i < q.length - 1) p.lineTo(...T(b[0], b[1])); }); p.close(); }
  return p;
}
const charsFor = r => { let o = []; for (const [k, , s] of RANGES) { s.forEach(n => o.push(...SETS[n][1])); if (k === r) break; } return [...new Set([...o, ...Object.keys(P.g)])]; };
async function makeFont(tick) {
  const G = opentype.Glyph, box = new opentype.Path(); box.extend([{ type: 'M', x: 100, y: 0 }, { type: 'L', x: 900, y: 0 }, { type: 'L', x: 900, y: 800 }, { type: 'L', x: 100, y: 800 }, { type: 'Z' }, { type: 'M', x: 160, y: 60 }, { type: 'L', x: 160, y: 740 }, { type: 'L', x: 840, y: 740 }, { type: 'L', x: 840, y: 60 }, { type: 'Z' }]);
  const gl = [new G({ name: '.notdef', unicode: 0, advanceWidth: 1000, path: box }), new G({ name: 'space', unicode: 32, advanceWidth: 300 + P.S.track, path: new opentype.Path() }), new G({ name: 'uni3000', unicode: 0x3000, advanceWidth: Math.round(1000 * P.S.wide / 100 + P.S.track), path: new opentype.Path() })];
  gl[0].unicode = undefined; gl[0].unicodes = [];
  const cs = charsFor(P.range).filter(c => els(c).length && c !== ' ' && c !== '　').sort((a, b) => a.codePointAt(0) - b.codePointAt(0)), sub = [];
  let t = performance.now();
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i], u = c.codePointAt(0), g = glyph(c); gl.push(new G({ name: (u > 0xffff ? 'u' : 'uni') + u.toString(16).toUpperCase().padStart(4, '0'), unicode: u, advanceWidth: g.adv, path: toPath(g.c) }));
    if ((Y.V.r + Y.V.m + Y.V.s).includes(c)) sub.push([gl.length - 1, c, g]);
    if (performance.now() - t > 40) { tick(i / cs.length); await new Promise(r => setTimeout(r)); t = performance.now(); }
  }
  const pairs = sub.map(([i, c, g]) => { const q = new G({ name: gl[i].name + '.vert', advanceWidth: 1000, path: toPath(g.c, vmap(c, g)) }); q.unicodes = []; gl.push(q); return { sub: i, by: gl.length - 1 }; });
  const ascii = P.ascii.replace(/[^A-Za-z0-9 ]/g, '').trim() || 'MyFont', wt = P.S.weight < 30 ? 200 : P.S.weight < 55 ? 300 : P.S.weight < 100 ? 400 : P.S.weight < 125 ? 700 : 900;
  const font = new opentype.Font({ familyName: ascii, styleName: 'Regular', unitsPerEm: 1000, ascender: E.BASE, descender: E.BASE - 1000, glyphs: gl, version: 'Version 1.000', copyright: 'Glyph skeletons derived from KanjiVG (c) Ulrich Apel, CC BY-SA 3.0', license: 'Creative Commons Attribution-Share Alike 3.0', licenseURL: 'https://creativecommons.org/licenses/by-sa/3.0/', weightClass: wt });
  const ja = P.name.trim() || ascii; font.names.fontFamily.ja = ja; font.names.fullName = { en: ascii + ' Regular', ja }; font.names.postScriptName = { en: ascii.replace(/ /g, '') + '-Regular' };
  Object.assign(font.tables.os2 ||= {}, { usWeightClass: wt, ulCodePageRange1: (1 | 1 << 17) });
  for (const s of ['DFLT', 'hani', 'kana']) pairs.forEach(q => font.substitution.addSingle('vert', q, s));
  tick(1); await new Promise(r => setTimeout(r, 30));
  return { buf: font.toArrayBuffer(), n: cs.length, ascii };
}
$('export').onclick = async () => {
  const b = $('export'); b.disabled = true; $('bar').hidden = false; const bar = $('bar').firstChild;
  try {
    if (P.range === 'l2' && !B2) { say('第二水準の骨格を読み込んでいます…'); await need2(); }
    const f = await makeFont(r => { bar.style.width = r * 92 + '%'; say(r < 1 ? `字形を作っています… ${Math.round(r * 100)}%` : 'フォントファイルにまとめています…'); });
    bar.style.width = '100%'; const mb = (f.buf.byteLength / 1048576).toFixed(1);
    say(await give(f.ascii.replace(/ /g, '') + '-Regular.otf', f.buf) ? `${f.n} 字のフォントを書き出しました(${mb} MB)。ファイルを開いてインストールすると使えます。` : '保存を取りやめました。');
  } catch (e) { say('書き出せませんでした。' + e.message); }
  $('bar').hidden = true; b.disabled = false;
};

function drawAll() {
  $('text').value = P.text; $('text').rows = Math.min(4, P.text.split('\n').length); $('vert').checked = P.vert; $('psize').value = P.ps; $('guide').checked = P.guide; $('fname').value = P.name; $('aname').value = P.ascii;
  $('range').innerHTML = RANGES.map(r => `<option value="${r[0]}">${r[1]}(${charsFor(r[0]).length}字)</option>`).join(''); $('range').value = P.range;
  drawProof(); drawPresets(); drawSliders(); drawEditor(); drawGrid();
}
async function start(d) {
  try { B = await load('base1.json'); } catch { $('wait').textContent = '文字の骨格を読み込めませんでした。通信を確かめて、ページを開き直してください。'; return; }
  let q = d?.P; if (!q) { try { q = await store.get(); } catch {} if (innerWidth < 600 && !q) P.ps = 46; }
  P = tidy(q) || P; if ([...Object.keys(P.g), ...P.text, P.cur].some(c => E.isKanji(c) && !B[c])) await need2().catch(() => {});
  drawAll();
}
if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data);
self.FontMaker = { makeFont, get P() { return P; } };
}
