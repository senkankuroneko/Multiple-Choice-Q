// 漢字を縦線・横線・斜め線で組み立てる。実行：node kanji-gen.js <clipper.js の場所>
// 入力：parts-layout.json（パーツ名と外枠。git の対象外）、kaku-parts.js（パーツの型）、base1.json（型のないパーツの骨格）
// 出力：kaku-kanji.json。1字 = 線の並び [向き(0：横 1：縦), 中心, 始端, 終端, 太さの倍率] または斜め線 [2, x, y, x, y, 太さの倍率]、y は上向き
const path = require('path'), fs = require('fs');
global.ClipperLib = require(path.resolve(process.argv[2] || 'clipper-lib'));
const E = require('./engine.js'), ART = require('./kaku-parts.js'), K = require('./kaku.js'), V0 = 190, H0 = 95, LO = [40, 50], HI = [940, 950];
const LAY = JSON.parse(fs.readFileSync(path.join(__dirname, 'parts-layout.json'), 'utf8'));
const hyp = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// 1画 → 縦・横・斜めの折れ線（頂点の列）
const slope = (a, b) => { const x = Math.abs(a[0]-b[0]), y = Math.abs(a[1]-b[1]); return y > x*.42 && x > y*.3; };
function crossY(p, others) { // 斜めの線どうしの交点の高さ
  for (let i = 0; i < p.length-1; i++) for (const o of others) for (let j = 0; j < o.length-1; j++) {
    const a = p[i], b = p[i+1], c = o[j], d = o[j+1], D = (b[0]-a[0])*(d[1]-c[1]) - (b[1]-a[1])*(d[0]-c[0]); if (Math.abs(D) < 1) continue;
    const u = ((c[0]-a[0])*(d[1]-c[1]) - (c[1]-a[1])*(d[0]-c[0])) / D, v = ((c[0]-a[0])*(b[1]-a[1]) - (c[1]-a[1])*(b[0]-a[0])) / D;
    if (u >= 0 && u <= 1 && v >= 0 && v <= 1) return a[1] + (b[1]-a[1])*u; }
  return null;
}
function ortho(s, n, others) {
  const p = s.p, t = s.t || '', cs = [0]; p.forEach((v, i) => { if (i && i < p.length-1 && v[2]) cs.push(i); }); cs.push(p.length-1);
  let secs = []; for (let k = 0; k < cs.length-1; k++) secs.push(p.slice(cs[k], cs[k+1]+1));
  const len = q => hyp(q[0][0]-q.at(-1)[0], q[0][1]-q.at(-1)[1]), total = secs.reduce((a, q) => a + len(q), 0);
  if (secs.length > 1 && len(secs.at(-1)) < 170 && len(secs.at(-1)) < total*.3 && '㇆㇚㇖㇙㇟㇂㇈㇉㇁㇡'.includes(t) && t) { const q = secs.pop(); if (n <= 5 && '㇚㇁㇆'.includes(t)) { const e = secs.at(-1).at(-1); secs.push([e, [e[0]-Math.max(150, len(q)), e[1], 1]]); } }
  const out = [secs[0][0].slice(0, 2)], go = (x, y) => { const l = out.at(-1); if (Math.abs(l[0]-x) > 1 || Math.abs(l[1]-y) > 1) out.push([x, y]); };
  const run = (q, first, last, depth = 0) => {
    const [x0, y0] = out.at(-1), [x1, y1] = q.at(-1), dx = x1-x0, dy = y1-y0, ax = Math.abs(dx), ay = Math.abs(dy), L = hyp(dx, dy) || 1;
    if (q.length > 2 && depth < 2) { // 大きく曲がる線は曲がり角で分割
      let m = 0, k = 0; q.forEach((v, i) => { const d = Math.abs((v[0]-x0)*dy - (v[1]-y0)*dx) / L; if (d > m) { m = d; k = i; } });
      if (m > L*.2 && m > 60) { const c1 = [x0, y1], c2 = [x1, y0], M = q[k], c = hyp(c1[0]-M[0], c1[1]-M[1]) < hyp(c2[0]-M[0], c2[1]-M[1]) ? c1 : c2; if (Math.min(ax, ay) > 70) { if (ax < ay*.8 || ay < ax*.8) { go(M[0], M[1]); go(x1, y1); } else { go(...c); go(x1, y1); } return; } }
    }
    if (ay < ax*.42) { const y = first ? (s.a ? y0 : (y0+y1)/2) : y0; if (first) out[out.length-1] = [x0, y]; go(x1, y); return; }
    if (ax < ay*.3) { const x = first && last ? (s.a ? x0 : x0 + dx*.45) : first ? x1 : x0; if (first) out[out.length-1] = [x, y0]; go(x, y1); return; }
    go(x1, y1); // 斜めの線
  };
  secs.forEach((q, i) => run(q, !i, i === secs.length-1));
  return out;
}

// ---- 型 → 線。at = 直交する線への接続、u = 型の中での位置(0〜1) ----
const artCache = {};
function art(key) {
  if (artCache[key]) return artCache[key];
  const [grid, ...dg] = ART[key].split(' '), g = grid.split('/').map(r => [...r]), H = g.length, W = Math.max(...g.map(r => r.length)), on = (r, c) => g[r]?.[c] === '#', L = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { if (on(r, c) && !on(r, c-1) && on(r, c+1)) { let z = c; while (on(r, z+1)) z++; L.push({ d: 0, c: r, e: [c, z] }); } if (on(r, c) && !on(r-1, c) && on(r+1, c)) { let z = r; while (on(z+1, c)) z++; L.push({ d: 1, c, e: [r, z] }); } const k = g[r][c]; if ('|()'.includes(k) && g[r-1]?.[c] !== k) { let z = r; while (g[z+1]?.[c] === k) z++; L.push({ d: 1, c, e: [r, z], dot: 1, lean: { '|': 0, '(': -1, ')': 1 }[k] }); } if ('-^_'.includes(k) && g[r][c-1] !== k) { let z = c; while (g[r][z+1] === k) z++; L.push({ d: 0, c: r, e: [c, z], dot: 1, lean: { '-': 0, '^': 1, _: -1 }[k] }); } }
  L.forEach(b => { b.at = b.dot ? [-1, -1] : b.e.map(z => L.findIndex(o => !o.dot && o.d !== b.d && o.c === z && o.e[0] <= b.c && o.e[1] >= b.c)); });
  const D = dg.map(t => { const m = t.match(/^([-.\d]+),([-.\d]+)([-~])([-.\d]+),([-.\d]+)$/).map(Number); return { p: [[m[1], m[2]], [m[4], m[5]]], flat: t.includes('~') }; });
  return artCache[key] = { L, W, H, D };
}
const isDot = l => ['、', 'ノ', '㇀', '´'].includes(l);

// 字 → パーツ [{key, box, strokes}]
function split(ch) {
  const P = LAY[ch], out = [];
  for (let i = 0; i < P.length;) { let n = 1; for (let k = Math.min(9, P.length-i); k > 1; k--) { const key = P.slice(i, i+k).map(p => p[0]).join(' '); if (ART[key]) { n = k; break; } }
    const q = P.slice(i, i+n), box = [Math.min(...q.map(p => p[1])), Math.min(...q.map(p => p[2])), Math.max(...q.map(p => p[3])), Math.max(...q.map(p => p[4]))], key = q.map(p => p[0]).join(' ');
    out.push({ key, box, src: q }); i += n; }
  return out;
}

function make(ch, raw) {
  const sk = E.skeleton(ch, raw, 1), parts = ART['字:' + ch] ? [{ key: '字:' + ch, box: [0, 0, 1000, 1000], src: [] }] : LAY[ch] ? split(ch) : [{ key: '*', box: [0, 0, 1000, 1000], src: [] }];
  // 全体の外枠を 0〜1000 にそろえ、近い端どうしを同じ位置へ
  const all = [0, 1, 2, 3].map(k => Math[k < 2 ? 'min' : 'max'](...parts.map(p => p.box[k]))), W0 = all[2]-all[0], H0_ = all[3]-all[1];
  parts.forEach(p => { p.box = p.box.map((v, k) => (v - all[k % 2]) / (k % 2 ? Math.max(1, H0_) : Math.max(1, W0)) * 1000); });
  [0, 1].forEach(ax => { const E = []; parts.forEach(p => [0, 2].forEach(k => { if (!isDot(p.key)) E.push({ p, k: k+ax, v: p.box[k+ax] }); })); E.sort((a, b) => a.v-b.v); let g = []; const flush = () => { if (!g.length) return; const m = g[0].v < 75 ? 0 : g.at(-1).v > 925 ? 1000 : g.reduce((s, q) => s + q.v, 0) / g.length; g.forEach(q => { q.p.box[q.k] = m; }); }; for (const q of E) { if (g.length && q.v - g[0].v > 55) { flush(); g = []; } g.push(q); } flush(); });
  // 人の屋根：浅くして、中身を上へ詰める
  parts.forEach(r => { if (r.key !== '人') return; const [a, t, b, z] = r.box, w = b-a, h = z-t; if (h > 640 || w < h*1.2) return; const roof = w*.3, In = parts.filter(p => p !== r && p.box[1] > t+60 && p.box[0] > a-40 && p.box[2] < b+40); r.key = '人:平'; r.box[3] = t + Math.min(h, roof);
    if (!In.length) return; const m = Math.min(...In.map(p => p.box[1])), M = Math.max(...In.map(p => p.box[3])), wide = Math.max(...In.filter(p => p.box[1] < m+60).map(p => p.box[2]-p.box[0])), to = t + Math.min(h, roof)*(wide > w*.8 ? 1 : .8) + 60; if (m > to) In.forEach(p => [1, 3].forEach(k => { p.box[k] = to + (p.box[k]-m)/Math.max(1, M-m)*(M-to); })); });
  const slants = [];
  // 斜めの線：両端の近くに見えない線を置き、ほかの線とのすき間を確保
  function slant(p, a, b, flat, own, ux, uy) {
    const k = flat ? 0 : 1, S = { p, q: [a, b], flat, v: [null, null] };
    [a, b].forEach((z, i) => { const o = i ? a : b, near = own.some(l => l.d === k && !l.dot && Math.abs(l.c-z[1-k]) < .62*(k ? ux : uy) && l.e[0] <= z[k]+5 && l.e[1] >= z[k]-5); if (near) return; const m = z[k] + (o[k]-z[k])*.4, e = [Math.min(m, z[k]), Math.max(m, z[k])]; const B = { d: k, c: z[1-k], e, at: [null, null], virt: 1, out: m > z[k] ? 0 : 1, p, rise: flat ? (o[1]-z[1])*.5 : 0 }; if (!flat) { const on = own.find(l => l.d === 0 && !l.dot && Math.abs(l.c-z[1]) < 3 && l.e[0] <= z[0]+5 && l.e[1] >= z[0]-5); if (on) B.at[B.out] = on; } bars.push(B); S.v[i] = B; }); // 横線に接する端は、その線に結び付ける
    slants.push(S);
  }
  const bars = [], use = parts.some(p => !ART[p.key] && !isDot(p.key));
  // 型のないパーツ用：骨格の画をパーツへ割り当て
  if (use) { const xs = sk.flatMap(s => s.p.map(q => q[0])), ys = sk.flatMap(s => s.p.map(q => q[1])), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys);
    sk.forEach(s => { s.q = s.p.map(q => [(q[0]-a)/Math.max(1, b-a)*1000, (q[1]-c)/Math.max(1, d-c)*1000, q[2]]); const X = s.q.map(q => q[0]), Y = s.q.map(q => q[1]), bb = [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; let best = 1e9; parts.forEach(p => { for (const m of p.src.length ? p.src : [['*', 0, 0, 0, 0]]) { const B = m[0] === '*' ? p.box : [(m[1]-all[0])/W0*1000, (m[2]-all[1])/H0_*1000, (m[3]-all[0])/W0*1000, (m[4]-all[1])/H0_*1000]; const out = Math.max(0, B[0]-bb[0]) + Math.max(0, B[1]-bb[1]) + Math.max(0, bb[2]-B[2]) + Math.max(0, bb[3]-B[3]), far = hyp(B[0]+B[2]-bb[0]-bb[2], B[1]+B[3]-bb[1]-bb[3]) / 2, ar = (B[2]-B[0])*(B[3]-B[1]); const f = out*3 + far*.35 + ar/9000; if (f < best) { best = f; s.part = p; } } }); }); }
  parts.forEach(p => {
    const [x0, y0, x1, y1] = p.box, w = x1-x0, h = y1-y0, push = o => { o.p = p; bars.push(o); return o; };
    let key = p.key; if (key === '雨－、、、、 、 、 、 、' && h < 600) { const A = '#########/....#..../#########/#...#...#/#.-.#.-.#'; ART['雨（上）'] = A; key = '雨（上）'; }
    if (isDot(key)) { const v = h > w*.75, lean = key === '、' ? 1 : -1; push(v ? { d: 1, c: x0+w/2, e: [y0, y1], at: [null, null], dot: 1, lean, len: w } : { d: 0, c: y0+h/2, e: [x0, x1], at: [null, null], dot: 1, lean, len: h }); return; }
    if (ART[key + ':細'] && w < (/木|禾|金|糸/.test(key) ? x0 < 150 ? 620 : 0 : 480)) key += ':細';
    if (ART[key + ':平'] && (/^[目頁]/.test(key) ? h < 700 : h < (key === '女' ? 480 : 330) && w > h*1.6)) key += ':平';
    if (ART[key]) { const A = art(key), n = A.L.map(b => { const N = b.d ? A.W : A.H, M = b.d ? A.H : A.W, f = (z, N) => N > 1 ? z/(N-1) : .5, u = f(b.c, N), s = b.d ? [x0, w, y0, h] : [y0, h, x0, w]; return push({ d: b.d, u, c: s[0] + u*s[1], ue: b.dot ? [b.e[0]/M, (b.e[1]+1)/M] : [b.e[0]/(M-1 || 1), b.e[1]/(M-1 || 1)], e: b.dot ? [s[2] + s[3]*b.e[0]/M, s[2] + s[3]*(b.e[1]+1)/M] : b.e.map(z => s[2] + s[3]*z/(M-1 || 1)), dot: b.dot, lean: b.lean, len: 90, at: [null, null] }); }); A.L.forEach((b, i) => { n[i].at = b.at.map(k => k < 0 ? null : n[k]); });
      const U = q => [x0 + w*(A.W > 1 ? q[0]/(A.W-1) : .5), y0 + h*(A.H > 1 ? q[1]/(A.H-1) : .5)]; A.D.forEach(D => slant(p, U(D.p[0]), U(D.p[1]), D.flat, n, w/(A.W-1 || 1), h/(A.H-1 || 1))); return; }
    // 型のないパーツ：骨格から作る
    const S = sk.filter(s => s.part === p); if (!S.length) return;
    const X = S.flatMap(s => s.q.map(q => q[0])), Y = S.flatMap(s => s.q.map(q => q[1])), a = Math.min(...X), b = Math.max(...X), c = Math.min(...Y), d = Math.max(...Y), mine = [], diag = [];
    const T = S.map(s => ({ ...s, p: s.q.map(q => [b-a < 40 ? x0+w/2 : x0 + (q[0]-a)/(b-a)*w, d-c < 40 ? y0+h/2 : y0 + (q[1]-c)/(d-c)*h, q[2]]) }));
    T.forEach(s => { let k = 0; s.p.forEach((v, i) => { if (i && (v[2] || i === s.p.length-1)) { const q = s.p.slice(k, i+1); if (slope(q[0], v) && hyp(q[0][0]-v[0], q[0][1]-v[1]) > 200) diag.push({ s, q }); k = i; } }); });
    T.forEach(s => { const q = ortho(s, sk.length, diag.filter(d => d.s !== s).map(d => d.q)), leg = '㇒㇏㇇'.includes(s.t) && s.t; for (let i = 0; i < q.length-1; i++) { const A = q[i], B = q[i+1], d = Math.abs(A[0]-B[0]) < Math.abs(A[1]-B[1]) ? 1 : 0, k = d ? 1 : 0; if (slope(A, B) && hyp(A[0]-B[0], A[1]-B[1]) > 60) { slants.push({ p, q: [A, B], flat: Math.abs(A[1]-B[1]) < Math.abs(A[0]-B[0])*.62, v: [null, null] }); continue; } mine.push(push({ d, c: A[1-k], e: [A[k], B[k]].sort((a, b) => a-b), at: [null, null], leg: leg && !d && (i > 0 || q.length > 2), auto: 1 })); } });
    mine.forEach(b => [0, 1].forEach(k => { let best = 62; mine.forEach(o => { if (o.d === b.d || o.e[0]-45 > b.c || o.e[1]+45 < b.c) return; const g = Math.abs(o.c-b.e[k]); if (g < best) { best = g; b.at[k] = o; } }); }));
  });
  const ov = (a, b, pad = 0) => Math.min(a.e[1], b.e[1]) - Math.max(a.e[0], b.e[0]) + pad;
  // 骨格由来の線：ほぼ同じ位置の線をそろえる
  const par = new Map(bars.map(b => [b, b])), find = b => { while (par.get(b) !== b) b = par.get(b); return b; }, pairs = [];
  bars.forEach((a, i) => bars.forEach((b, j) => { if (j <= i || a.d !== b.d || a.p !== b.p) return; const g = Math.abs(a.c-b.c), o = ov(a, b), s = Math.min(a.e[1]-a.e[0], b.e[1]-b.e[0]); if (!a.auto) { if (g < .5) pairs.push([g, a, b]); return; } if (g < 30 || (g < 85 && o < s*.3 && o > -260) || (a.leg && b.leg && g < 150 && o < 60 && o > -120)) pairs.push([g, a, b]); }));
  // 隣り合うパーツの高さが同じ点・端の線もそろえる
  pairs.sort((a, b) => a[0]-b[0]).forEach(([, a, b]) => { const x = find(a), y = find(b); if (x === y) return; const X = bars.filter(q => find(q) === x), Y = bars.filter(q => find(q) === y); if (X.some(p => Y.some(q => Math.abs(p.c-q.c) > (p.leg && q.leg ? 150 : 95) || (Math.abs(p.c-q.c) > 30 && ov(p, q) > 20)))) return; par.set(x, y); });
  const vs = [[], []], id = new Map();
  bars.forEach(b => { const r = find(b); if (!id.has(r)) { const m = bars.filter(q => find(q) === r), o = { ax: b.d ? 0 : 1, m, x: m.reduce((s, q) => s + q.c, 0) / m.length }; id.set(r, o); vs[o.ax].push(o); } b.v = id.get(r); });
  bars.forEach(b => { b.f = [0, 1].map(k => { if (b.at[k]) return null; const o = { ax: b.d ? 1 : 0, end: k, b, x: b.e[k] }; vs[o.ax].push(o); return o; }); });
  // 2周：1周目の結果を使い、実際に重なる線どうしだけを離す
  const all2 = [...vs[0], ...vs[1]]; all2.forEach(v => { v.x0 = v.x; }); bars.forEach(b => { b.c0 = b.c; b.e0 = b.e; });
  let T; const sc = [1, 1]; for (let pass = 0; pass < 3; pass++) { if (pass) { const now = bars.map(b => { const t = T[b.d ? 1 : 0]; return [b.v.x, [0, 1].map(k => b.f[k] ? b.f[k].x : b.at[k].v.x + (k ? t/2 : -t/2))]; }); bars.forEach((b, i) => { b.sc = now[i][0]; b.se = now[i][1]; }); all2.forEach(v => { v.x = v.x0; }); } layout(pass); }
  function layout(pass) {
  const E_ = b => pass ? b.se : b.e, C_ = b => pass ? b.sc : b.c, ov = (a, b, pad = 0) => Math.min(E_(a)[1], E_(b)[1]) - Math.max(E_(a)[0], E_(b)[0]) + pad;
  // 太さ：重なって並ぶ線のいちばん長い列から決定
  T = [0, 1].map(ax => { const soft = v => v.m.every(b => b.virt), r = ax ? .72 : .5, one = L => { const dp = L.map(v => soft(v) ? .8 : 1);
      L.forEach((b, j) => L.slice(0, j).forEach((a, i) => { if (b.x-a.x > 1 && a.m.some(p => b.m.some(q => ov(p, q, 10) > 0))) dp[j] = Math.max(dp[j], dp[i] + (soft(b) ? .8 : 1) + (soft(a) || soft(b) ? r*.6 : r)); })); return Math.max(1, ...dp); };
    const L = vs[ax].filter(v => v.m).sort((a, b) => a.x-b.x); let t = 900 / one(L); if (!ax) parts.forEach(p => { const w = p.box[2]-p.box[0]; if (w > 250 && w < 900) t = Math.min(t, Math.max(w*.9*1.08 / one(L.filter(v => v.m.some(b => b.p === p))), t*.8)); });
    return clamp(t, ax ? 46 : 96, ax ? H0 : V0); });
  const T0 = T.slice(); [0, 1].forEach(ax => { const X0 = vs[ax].map(v => v.x); for (let n = 0; ; n++) { T[ax] = T0[ax] * sc[ax]; vs[ax].forEach((v, i) => { v.x = X0[i]; }); if (axis(ax) < .45 || sc[ax] < .8) break; sc[ax] *= .93; } });
  function axis(ax) { // 戻り値：足りないすき間の割合
    const gap = [T[0]*.42, T[1]*.6], L = vs[ax], t = T[ax], lo = LO[ax], hi = HI[ax], size = v => v.m ? t/2 : 0;
    const w = ax ? H0_ : W0, one = w < 90, full = w > 560 ? 1 : .6 + w/560*.4, S = (hi-lo)*Math.min(1, full), base = (lo+hi)/2 - S/2, map = v => base + v/1000*S;
    L.forEach(v => { // パーツの枠の内側に線の太さごと納める
      const bs = v.m || [v.b], xs = bs.map(b => { const k = ax, a = map(b.p.box[k]), z = map(b.p.box[k+2]); if (z-a < t*1.02 && v.m) return (a+z)/2; const u = clamp((v.x-b.p.box[k]) / Math.max(1, b.p.box[k+2]-b.p.box[k]), 0, 1);
        if (v.m) return a + t/2 + u*(z-a-t); if (b.dot || b.auto || u < .001 || u > .999) return a + u*(z-a); return a + t/2 + u*(z-a-t) + (v.end ? t/2 : -t/2); });
      v.x = one ? (lo+hi)/2 : xs.reduce((a, b) => a+b, 0) / xs.length; });
    if (one) L.forEach(v => { if (!v.m) v.x += v.end ? 60 : -60; });
    const spans = v => v.m ? v.m.map(q => E_(q)) : [[C_(v.b) - T[1-ax]/2, C_(v.b) + T[1-ax]/2]];
    const cons = []; L.forEach((p, i) => L.forEach((q, j) => { if (i === j || p.x > q.x || (p.x === q.x && i > j)) return;
      if (!spans(p).some(a => spans(q).some(b => Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > (p.m && q.m ? -12 : -5)))) return;
      if ((p.b?.virt && p.end !== p.b.out) || (q.b?.virt && q.end !== q.b.out)) return;
      const soft = v => (v.m || [v.b]).every(b => b.virt), rise = p.m && q.m ? Math.min(45, Math.max(0, p.m[0].rise || 0, -(q.m[0].rise || 0))) : 0; if (p.m && q.m) cons.push([p, q, rise + (soft(p) !== soft(q) && p.m[0].p === q.m[0].p && !rise ? t*.95 + gap[ax]*.35 : t + gap[ax]), rise]);
      else if (p.m && q.end === 0 && !p.m.some(m => m.at.includes(q.b))) cons.push([p, q, t/2 + gap[ax]*.8]);
      else if (q.m && p.end === 1) cons.push([p, q, t/2 + gap[ax]*.8]);
      else if (!p.m && !q.m && p.end === 1 && q.end === 0) cons.push([p, q, gap[ax]*.9]);
    }));
    const n0 = cons.length;
    // 短い斜め線：最低限の長さを確保
    slants.forEach(S => { const [a, b] = S.v; if (S.flat || !a || !b || a === b || ax !== 1) return; const p = a.f[a.out] || a.at[a.out].v, q = b.f[b.out] || b.at[b.out].v; if (p !== q) cons.push(S.q[0][1] < S.q[1][1] ? [p, q, t*1.5] : [q, p, t*1.5]); });
    bars.forEach(b => { const k = b.d ? 1 : 0; if (k !== ax) return; const P = [0, 1].map(e => b.f[e] || b.at[e].v); if (P[0] !== P[1]) cons.push([P[0], P[1], b.f[0] || b.f[1] ? t*(ax ? 1.5 : 1.1) : t*1.3]); });
    L.forEach(v => { if (v.m) return; bars.forEach(o => { if (o.d === v.b.d || o.v.ax !== ax || o.p !== v.b.p) return; if (o.e[0] > v.b.c + 40 || o.e[1] < v.b.c - 40) return; const inside = v.end ? o.c < v.b.e[1] - 30 && o.c > v.b.e[0] - 5 : o.c > v.b.e[0] + 30 && o.c < v.b.e[1] + 5; if (inside) cons.push(v.end ? [o.v, v, t/2 + gap[ax]*.6] : [v, o.v, t/2 + gap[ax]*.6]); }); });
    const solve = n => { for (let it = 0; it < n; it++) { let mv = 0; for (const [p, q, d] of cons) { const g = q.x - p.x - d; if (g < 0) { p.x += g/2; q.x -= g/2; mv = Math.max(mv, -g); } } L.forEach(v => { const s = size(v), n = clamp(v.x, lo+s, hi-s); mv = Math.max(mv, Math.abs(n-v.x)); v.x = n; }); if (mv < .4) break; } };
    solve(400);
    // 両側に線がある線を、すき間が均等になる向きへ寄せる
    for (let k = 0; k < 40; k++) { L.forEach(v => { if (!v.m) return; let a = 1e9, b = 1e9; for (let i = 0; i < n0; i++) { const [p, q, , r = 0] = cons[i]; if (q === v && p.m) a = Math.min(a, q.x-p.x-t+r*.6); if (p === v && q.m) b = Math.min(b, q.x-p.x-t+r*.6); } if (a < 1e8 && b < 1e8) v.x += (b-a)*.12; }); solve(12); }
    solve(300); return Math.max(0, ...cons.map(([p, q, d]) => (d - (q.x-p.x)) / gap[ax]));
  }
  }
  // 斜めの線の端：同じパーツの線の動きに合わせて移動
  const ends = b => { const t = T[b.d ? 1 : 0]; return [0, 1].map(k => b.f[k] ? b.f[k].x : b.at[k].v.x + (k ? t/2 : -t/2)); };
  const nodes = (p, ax) => { const N = []; bars.forEach(b => { if (b.p !== p) return; const c = b.d ? 0 : 1; if (c === ax) N.push([b.c0, b.v.x]); else { const e = ends(b); [0, 1].forEach(k => { if (b.f[k] && !(b.virt && (k !== b.out || !b.d))) N.push([b.e0[k], e[k]]); }); } }); const S = HI[ax]-LO[ax]; [0, 2].forEach(k => N.push([p.box[k+ax], LO[ax] + p.box[k+ax]/1000*S, 1])); return N.sort((a, b) => a[0]-b[0]); };
  const at = (N, z) => { const hit = N.filter(n => !n[2] && Math.abs(n[0]-z) < 4); if (hit.length) return hit.reduce((s, n) => s+n[1], 0)/hit.length; let a = null, b = null; for (const n of N) { if (n[0] <= z) a = n; else { b = n; break; } } if (!a) return b[1]; if (!b) return a[1]; return a[1] + (z-a[0])/(b[0]-a[0])*(b[1]-a[1]); };
  const wv = T[0]/V0, wh = T[1]/H0, out2 = [], putD = (a, b, flat, thin = 1) => { const w = (flat ? wh : wv*.8 + wh*.2) * thin, Q = K.diag(a[0], a[1], b[0], b[1], V0*w, H0*w), xs = Q.map(q => q[0]), ys = Q.map(q => q[1]), sx = Math.max(0, LO[0]-Math.min(...xs)) - Math.max(0, Math.max(...xs)-HI[0]), sy = Math.max(0, LO[1]-Math.min(...ys)) - Math.max(0, Math.max(...ys)-HI[1]), f = (z, o) => [z[0] + (Math.abs(z[0]-490) > Math.abs(o[0]-490) ? sx : 0), z[1] + (Math.abs(z[1]-500) > Math.abs(o[1]-500) ? sy : 0)]; const A = f(a, b), B = f(b, a), R = K.diag(A[0], A[1], B[0], B[1], V0*w, H0*w); [0, 1].forEach(k => { const v = R.map(q => q[k]), s = Math.max(0, LO[k]-Math.min(...v)) - Math.max(0, Math.max(...v)-HI[k]); A[k] += s; B[k] += s; }); out2.push([2, A[0], 1000-A[1], B[0], 1000-B[1], w].map((v, i) => i === 5 ? +v.toFixed(2) : Math.round(v))); };
  const got = slants.map(S => { const X = nodes(S.p, 0), Y = nodes(S.p, 1), P = S.q.map((z, i) => { const b = S.v[i]; if (!b) return [at(X, z[0]), at(Y, z[1])]; const e = b.f[b.out] ? b.f[b.out].x : b.at[b.out].v.x; return b.d ? [b.v.x, e] : [at(X, z[0]), b.v.x]; }); return P; });
  // 屋根の頂点：左右の線の端を1点に
  slants.forEach((S, i) => slants.forEach((R, j) => { if (j <= i || !S.flat || !R.flat || S.p !== R.p) return; [0, 1].forEach(a => [0, 1].forEach(b => { if (hyp(S.q[a][0]-R.q[b][0], S.q[a][1]-R.q[b][1]) < 2) { const m = [0, 1].map(k => (got[i][a][k]+got[j][b][k])/2); got[i][a] = m; got[j][b] = m.slice(); } })); }));
  slants.forEach((S, i) => { const P = got[i];
    if (S.flat) { const m = Math.abs(P[1][0]-P[0][0])*.56, dy = P[1][1]-P[0][1]; if (Math.abs(dy) > m) P[1][1] = P[0][1] + Math.sign(dy)*m; }
    // 短い点は寝かせず、縦の傾きに保つ
    if (!S.flat) { const dx = P[1][0]-P[0][0], dy = P[1][1]-P[0][1], m = Math.abs(dy)*(Math.abs(dy) < 210 && Math.abs(S.q[1][0]-S.q[0][0]) < Math.abs(S.q[1][1]-S.q[0][1])*1.2 ? .45 : 9); if (Math.abs(dx) > m) P[1][0] = P[0][0] + Math.sign(dx)*m; }
    putD(P[0], P[1], S.flat, !S.flat && S.p.box[2]-S.p.box[0] < 700 ? .86 : 1); });
  bars.filter(b => b.lean).forEach(b => { const e = ends(b), L = e[1]-e[0], o = Math.min(L*.2, Math.max(28, b.len*.3), 75) * b.lean; if (b.d) putD([b.v.x-o, e[0]], [b.v.x+o, e[1]], false); else { const o2 = Math.min(L*.14, 45)*b.lean; putD([e[0], b.v.x-o2], [e[1], b.v.x+o2], true); } });
  const res = bars.filter(b => !b.virt && !b.lean).map(b => { const ax = b.d ? 1 : 0, t = T[ax], e = [0, 1].map(k => b.f[k] ? b.f[k].x : b.at[k].v.x + (k ? t/2 : -t/2)); return [b.d, b.v.x, Math.min(...e), Math.max(...e), T[1-ax]]; });
  const R = Math.round, o = res.map(([d, c, a, b, t]) => d ? [1, R(c), R(1000-b), R(1000-a), +(t/V0).toFixed(2)] : [0, R(1000-c), R(a), R(b), +(t/H0).toFixed(2)]).filter(b => b[3]-b[2] > 12);
  return out2.concat(o.filter((b, i) => !o.some((q, j) => j !== i && q[0] === b[0] && Math.abs(q[1]-b[1]) < 3 && q[2] <= b[2] && q[3] >= b[3] && (q[2] < b[2] || q[3] > b[3] || j < i))));
}
// 一覧にない字：常用漢字の画とパーツの対応を学び、同じ形の画の並びを探す
let learned = null; const typ = s => ({ '㇔': '丶', '㇚': '㇑', '㇆': '㇕', '㇖': '㇐', '㇇': '㇕' }[(s.t || '?')[0]] || (s.t || '?')[0]);
const bbOf = S => { const X = S.flatMap(s => s.p.map(q => q[0])), Y = S.flatMap(s => s.p.map(q => q[1])); return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; };
const sig = S => { const b = bbOf(S), w = Math.max(60, b[2]-b[0]), h = Math.max(60, b[3]-b[1]); return S.map(s => [s.p[0], s.p[s.p.length >> 1], s.p.at(-1)].flatMap(q => [(q[0]-b[0])/w, (q[1]-b[1])/h])); };
function learn(src) {
  learned = []; const seen = {};
  for (const c in LAY) { if (!src[c]) continue; const sk = E.skeleton(c, src[c], 1), P = LAY[c], A = bbOf(sk), B = [0, 1, 2, 3].map(k => Math[k < 2 ? 'min' : 'max'](...P.map(p => p[k+1]))), nz = (b, R) => b.map((v, k) => (v-R[k%2]) / Math.max(1, R[k%2+2]-R[k%2]) * 1000), G = P.map(() => []);
    sk.forEach((s, i) => { const b = nz(bbOf([s]), A); let best = 1e9, k = 0; P.forEach((p, j) => { const q = nz(p.slice(1), B), out = Math.max(0, q[0]-b[0]) + Math.max(0, q[1]-b[1]) + Math.max(0, b[2]-q[2]) + Math.max(0, b[3]-q[3]), f = out*3 + hyp(q[0]+q[2]-b[0]-b[2], q[1]+q[3]-b[1]-b[3])/2*.35 + (q[2]-q[0])*(q[3]-q[1])/9000; if (f < best) { best = f; k = j; } }); G[k].push(i); });
    P.forEach((p, j) => { const g = G[j]; if (g.length < 2 || g.at(-1)-g[0] !== g.length-1 || !(ART[p[0]] || ART[p[0]+' ノ 、'])) return; const S = g.map(i => sk[i]), n = p[0] + S.length, ty = S.map(typ).join(); seen[n+ty] = (seen[n+ty] || 0) + 1; if (seen[n+ty] > 6) return; learned.push({ l: p[0], n: S.length, ty, z: sig(S), key: n+ty }); }); }
  const top = {}; for (const e of learned) if (!(seen[top[e.l]] >= seen[e.key])) top[e.l] = e.key; // パーツごとに多数派の画数・画の種類だけを採用
  learned = learned.filter(e => seen[e.key] > 1 || e.n > 3).filter(e => seen[e.key] >= seen[top[e.l]] * .4).sort((a, b) => b.n - a.n);
}
function guess(ch, raw) {
  const sk = E.skeleton(ch, raw, 1), used = sk.map(() => 0), out = [], byN = {}; learned.forEach(e => (byN[e.n] ||= []).push(e));
  for (const n of Object.keys(byN).map(Number).sort((a, b) => b-a)) for (let i = 0; i + n <= sk.length; i++) { if (used.slice(i, i+n).some(Boolean)) continue; const S = sk.slice(i, i+n), z = sig(S); const ty = S.map(typ).join(); let best = n < 4 ? .085 : .11, e = null; for (const c of byN[n]) { if (c.ty !== ty) continue; let d = 0; c.z.forEach((a, k) => a.forEach((v, m) => { d += Math.abs(v - z[k][m]); })); d /= n*6; if (d < best) { best = d; e = c; } } if (e) { out.push([i, e.l, ...bbOf(S)]); used.fill(1, i, i+n); } }
  let run = []; const flush = () => { if (run.length) out.push([run[0], '残り', ...bbOf(run.map(i => sk[i]))]); run = []; };
  sk.forEach((s, i) => { if (used[i]) return flush(); const b = bbOf([s]), w = b[2]-b[0], h = b[3]-b[1]; if (w < 25 && h > 60) { flush(); out.push([i, '丨', ...b]); } else if (h < 60 && w > 180) { flush(); out.push([i, '一', ...b]); } else if (hyp(w, h) < 260) { flush(); out.push([i, 'ノ', ...b]); const o = out.at(-1); o[1] = s.p[0][0] > s.p.at(-1)[0] ? 'ノ' : s.p[0][1] > s.p.at(-1)[1] ? '㇀' : '、'; } else run.push(i); }); flush();
  return out.sort((a, b) => a[0]-b[0]).map(o => o.slice(1));
}
function makeAny(ch, raw, src) { if (!LAY[ch] && !ART['字:' + ch]) { if (!learned) learn(src); LAY[ch] = guess(ch, raw); } return make(ch, raw); }
module.exports = { make, makeAny, LAY };
if (require.main === module) {
  const src = JSON.parse(fs.readFileSync(path.join(__dirname, 'base1.json'), 'utf8')), L = [], all = Object.fromEntries(src.map(([c, ...s]) => [c, s]));
  for (const [c, ...raw] of src) if (/[\u4e00-\u9fff々]/.test(c)) L.push(JSON.stringify([c, ...makeAny(c, raw, all)]));
  fs.writeFileSync(path.join(__dirname, 'kaku-kanji.json'), '[\n' + L.join(',\n') + '\n]\n'); console.log(L.length, '字');
}
