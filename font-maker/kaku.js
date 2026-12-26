// 縦線・横線だけの書体を「線の骨組み」に分解し、設定を変えて組み立て直すエンジン
// 座標：y は上向き。骨組みの単位 bar = [向き(0：横 1：縦), 中心, 始端, 終端, 太さの倍率]
(function (root) {
const C = root.ClipperLib || require('clipper-lib'), Q = 32, hyp = Math.hypot;
const DEF = { v: 190, h: 95, w: 900, ht: 900, grav: 0, cs: 'square', cr: 0, fil: 0, ts: 'square', tr: .5, fx: 'none', fa: 40, fb: 30, slant: 0, track: 0, prop: 0 };

// ---- 分解 ----
function cluster(v) { v = [...new Set(v)].sort((a, b) => a-b); const o = []; let g = [v[0]]; for (const x of v.slice(1)) { if (x - g[g.length-1] <= 3) g.push(x); else { o.push(g); g = [x]; } } o.push(g); return o.map(g => [g[g.length >> 1], g[0], g[g.length-1]]); }
function rects(cs) { // 輪郭 → 内側に取れる極大の長方形
  const X = cluster(cs.flatMap(c => c.map(p => p[0]))), Y = cluster(cs.flatMap(c => c.map(p => p[1]))), nx = X.length-1, ny = Y.length-1;
  const In = (x, y) => { let w = 0; for (const c of cs) for (let i = 0; i < c.length; i++) { const a = c[i], b = c[(i+1) % c.length]; if ((a[1] <= y) !== (b[1] <= y)) { const t = a[0] + (y-a[1])/(b[1]-a[1])*(b[0]-a[0]); if (t > x) w += b[1] > a[1] ? 1 : -1; } } return w !== 0; };
  const G = Array.from({ length: ny }, (_, j) => Array.from({ length: nx }, (_, i) => In((X[i][2]+X[i+1][1])/2, (Y[j][2]+Y[j+1][1])/2)));
  const full = (i0, i1, j) => { if (j < 0 || j >= ny) return false; for (let i = i0; i <= i1; i++) if (!G[j][i]) return false; return true; };
  const R = [];
  for (let a = 0; a < ny; a++) { let col = Array(nx).fill(true); for (let b = a; b < ny; b++) { col = col.map((v, i) => v && G[b][i]); if (!col.some(Boolean)) break; for (let i = 0; i < nx; i++) if (col[i]) { let k = i; while (k+1 < nx && col[k+1]) k++; if (!full(i, k, a-1) && !full(i, k, b+1)) R.push({ i0: i, i1: k, j0: a, j1: b, x0: X[i][0], x1: X[k+1][0], y0: Y[a][0], y1: Y[b+1][0] }); i = k; } } }
  let cells = 0; G.forEach(r => r.forEach(v => cells += v));
  return { R, X, Y, cells };
}
const orth = cs => { let bad = 0, all = 0; cs.forEach(c => c.forEach((a, i) => { const b = c[(i+1) % c.length], dx = Math.abs(a[0]-b[0]), dy = Math.abs(a[1]-b[1]), l = dx + dy; all += l; if (Math.min(dx, dy) > Math.max(3, l*.02)) bad += l; })); return all ? bad / all : 0; };
function stems(list) { // 書体全体の縦線・横線の標準の太さ
  const h = [{}, {}]; list.forEach(cs => rects(cs).R.forEach(r => { const w = r.x1-r.x0, t = r.y1-r.y0; if (t > 2.2*w) h[0][Math.round(w/5)*5] = (h[0][Math.round(w/5)*5] || 0) + t; if (w > 2.2*t) h[1][Math.round(t/5)*5] = (h[1][Math.round(t/5)*5] || 0) + w; }));
  return h.map((m, i) => +(Object.entries(m).sort((a, b) => b[1]-a[1])[0]?.[0] || [190, 95][i]));
}
function analyze(cs, V, H) {
  const { R, cells } = rects(cs), done = new Set(), out = [];
  R.forEach(r => { const w = r.x1-r.x0, t = r.y1-r.y0; r.d = t <= H*1.45 && w >= t*1.15 ? 0 : w <= V*1.4 ? 1 : t <= H*1.45 ? 0 : w > t ? 0 : 1; r.th = r.d ? w : t; r.fit = r.d ? Math.abs(Math.log(w/V)) : Math.abs(Math.log(t/H)); r.c = []; for (let j = r.j0; j <= r.j1; j++) for (let i = r.i0; i <= r.i1; i++) r.c.push([j*1000+i]); });
  const take = [];
  while (done.size < cells) {
    let best = null, bs = -1;
    for (const r of R) { let a = 0; for (const [c] of r.c) if (!done.has(c)) a++; if (!a) continue; const len = r.d ? r.y1-r.y0 : r.x1-r.x0, s = (a / r.c.length + .2) * (len + 60) / (1 + 2.5*r.fit); if (s > bs) { bs = s; best = r; } }
    if (!best) break; best.c.forEach(([c]) => done.add(c)); take.push(best);
  }
  // 他の線で完全に覆われる線は捨てる
  for (let k = take.length-1; k >= 0; k--) { const o = new Set(); take.forEach((r, i) => i !== k && r.c.forEach(([c]) => o.add(c))); if (take[k].c.every(([c]) => o.has(c))) take.splice(k, 1); }
  take.forEach(r => out.push(r.d ? [1, (r.x0+r.x1)/2, r.y0, r.y1, +((r.x1-r.x0)/V).toFixed(3)] : [0, (r.y0+r.y1)/2, r.x0, r.x1, +((r.y1-r.y0)/H).toFixed(3)]));
  return out;
}

// ---- 組み立て ----
const warp = (u, g) => u <= 0 || u >= 1 || !g ? u : Math.pow(u, Math.pow(2, -g));
// 斜めの線 [2, x0, y0, x1, y1, 太さ倍率, 切り方] → 四角形。切り方 0：急な線は端が水平、ゆるい線は端が垂直 1：その逆
const level = (dx, dy, flip) => (Math.abs(dy) >= Math.abs(dx)*.62) !== !!flip; // 端が水平か
function diag(x0, y0, x1, y1, V, H, flip) {
  const dx = x1-x0, dy = y1-y0, l = hyp(dx, dy) || 1, s = Math.abs(dx)/l, c = Math.abs(dy)/l, t = V*c*c + H*s*s;
  if (level(dx, dy, flip)) { const w = t/c/2; return [[x0-w, y0], [x0+w, y0], [x1+w, y1], [x1-w, y1]]; }
  const w = t/s/2; return [[x0, y0-w], [x0, y0+w], [x1, y1+w], [x1, y1-w]];
}
// 漢字の太さの変化率。太い案：上限でつぶれ防止、細い案：かなの太さに近づけて細りすぎ防止
const rate = (P, r, w) => !P.cap ? r : r >= 1 ? Math.min(r, 1.2 + Math.max(0, w-.5)) : w > 0 && w < 1 ? r * Math.pow(w, r-1) : r;
// 斜めの線まわりの空き：[太さ, 隣の線までの最小の空き]（縦線・急な線は左右、横線・ゆるい線は上下）
const roomC = new WeakMap(), quadOf = (b, B) => { if (b[0] === 2) return diag(b[1], b[2], b[3], b[4], B.v*b[5], B.h*b[5], b[6]); const t = b[4] * (b[0] ? B.v : B.h) / 2; return b[0] ? [[b[1]-t, b[2]], [b[1]+t, b[2]], [b[1]+t, b[3]], [b[1]-t, b[3]]] : [[b[2], b[1]-t], [b[3], b[1]-t], [b[3], b[1]+t], [b[2], b[1]+t]]; };
function room(all, B) {
  const key = all.join(), old = roomC.get(all); if (old?.key === key) return old.o; const Qd = all.map(b => quadOf(b, B)), cut = (q, k, t) => { let a = 1e9, z = -1e9; for (let i = 0; i < 4; i++) { const p = q[i], r = q[(i+1) % 4]; if ((p[k] <= t) !== (r[k] <= t)) { const v = p[1-k] + (t-p[k])/(r[k]-p[k])*(r[1-k]-p[1-k]); a = Math.min(a, v); z = Math.max(z, v); } } return a > z ? null : [a, z]; };
  const o = all.map((b, i) => { const k = b[0] === 2 ? (level(b[3]-b[1], b[4]-b[2], b[6]) ? 1 : 0) : b[0], s = Qd[i].map(p => p[k]), lo = Math.min(...s), hi = Math.max(...s); let g = 1e9, w = 0; for (let n = 0; n < 16; n++) { const t = lo + (hi-lo)*(n+.5)/16, c = cut(Qd[i], k, t); if (!c) continue; w = Math.max(w, c[1]-c[0]); const near = [1e9, 1e9], hit = [0, 0]; all.forEach((q, j) => { if (j === i || (b[0] < 2 && q[0] < 2)) return; const e = cut(Qd[j], k, t); if (!e) return; if (e[0] > c[1]) near[1] = Math.min(near[1], e[0]-c[1]); else if (e[1] < c[0]) near[0] = Math.min(near[0], c[0]-e[1]); else { if (e[1] > c[1]) hit[1] = 1; if (e[0] < c[0]) hit[0] = 1; } }); near.forEach((v, z) => { if (!hit[z] && v > 6) g = Math.min(g, v); }); } return [w, g]; });
  roomC.set(all, { key, o }); return o;
}
function place(all, B, P, wide = P.w) {
  const bars = all.filter(b => b[0] < 2), D = all.filter(b => b[0] === 2); if (!D.length) return placeBars(bars, B, P, wide);
  const rm = P.cap ? room(all, B) : null, kx = Math.min(1, wide / (B.box[2]-B.box[0])), ky = Math.min(1, P.ht / (B.box[3]-B.box[1])), most = (b, hz) => { if (!rm) return 1e9; const [w, g] = rm[all.indexOf(b)], k = hz ? kx : ky; return w*k + Math.max(0, g*k-38); }, R = placeBars(bars, B, P, wide, bars.map(b => most(b, b[0])));
  const [L, Bt, Rt, Tp] = B.box, oy = (Bt+Tp)/2 - P.ht/2, cap = (r, w) => rate(P, r, w);
  const node = (k, old, v) => { let n = 0, s = 0; bars.forEach((b, i) => { if (b[0] === k && Math.abs(b[1]-old) < 14) { s += k ? (R[i][0]+R[i][2])/2 : (R[i][1]+R[i][3])/2; n++; } }); return n ? s/n : v; };
  D.forEach(b => { const [, x0, y0, x1, y1, w, flip] = b; let V = B.v*w*cap(P.v/B.v, w), H = B.h*w*cap(P.h/B.h, w); const steep = level(x1-x0, y1-y0, flip), q0 = diag(x0, y0, x1, y1, B.v*w, B.h*w, flip), ow = steep ? q0[1][0]-q0[0][0] : 0, ql = diag(x0, y0, x1, y1, V, H, flip), f = Math.min(1, most(b, steep) / (steep ? ql[1][0]-ql[0][0] : ql[1][1]-ql[0][1])), nw = steep ? ow * cap(P.v/B.v, w) * f : 0; V *= f; H *= f;
    const X = x => node(1, x, nw/2 + (x-L-ow/2) / Math.max(1, Rt-L-ow) * (wide-nw)), Y = y => node(0, y, oy + warp((y-Bt)/(Tp-Bt), P.grav)*P.ht); const r = [0, 0, 0, 0, 2, V]; const e = [X(x0), Y(y0), X(x1), Y(y1)]; r.q = diag(...e, V, H, level(e[2]-e[0], e[3]-e[1]) !== steep); // 端の切り方は元のまま
    if (!steep) { const m = [Math.max(...r.q.map(q => q[1])) - oy-P.ht, Math.min(...r.q.map(q => q[1])) - oy], s = y0 >= Bt && y1 >= Bt && y0 <= Tp && y1 <= Tp ? Math.max(0, m[0]) + Math.min(0, m[1]) : 0; r.q = r.q.map(q => [q[0], q[1]-s]); } // 枠からのはみ出しを戻す
    if (P.cap) { const xs = r.q.map(q => q[0]), s = x0 >= L && x1 >= L && x0 <= Rt && x1 <= Rt ? Math.max(0, Math.max(...xs)-wide-12) + Math.min(0, Math.min(...xs)+12) : 0; if (s) r.q = r.q.map(q => [q[0]-s, q[1]]); }
    R.push(r); });
  return R;
}
function placeBars(bars, B, P, wide = P.w, most = []) { // 骨組み → 長方形
  const L = B.box[0], D = B.box[1], W = B.box[2]-L, T = B.box[3]-D, nw = wide, nh = P.ht, ox = 0, oy = (B.box[1] + B.box[3])/2 - nh/2;
  const old = bars.map(b => b[4] * (b[0] ? B.v : B.h)), th = bars.map(b => { const o = b[4] * (b[0] ? B.v : B.h); const t = b[4] * (b[0] ? P.v : P.h) || o; return P.cap ? o * rate(P, (b[0] ? P.v/B.v : P.h/B.h) || 1, b[4]) : t; }).map((t, i) => Math.min(t, most[i] ?? 1e9));
  const cen = i => { const b = bars[i]; if (b[0]) { const u = (b[1]-L-old[i]/2) / Math.max(1, W-old[i]); return ox + th[i]/2 + u*(nw-th[i]); } const u = (b[1]-D-old[i]/2) / Math.max(1, T-old[i]); return oy + th[i]/2 + warp(u, P.grav)*(nh-th[i]); };
  // 平行な線どうしのすき間を守る
  for (let k = 0; k < 6; k++) { let hit = false; const c = bars.map((_, i) => cen(i));
    for (let i = 0; i < bars.length; i++) for (let j = 0; j < bars.length; j++) { const a = bars[i], b = bars[j]; if (a[0] !== b[0] || a[1] >= b[1]) continue; if (Math.min(a[3], b[3]) - Math.max(a[2], b[2]) < 1) continue; const g0 = b[1]-a[1]-(old[i]+old[j])/2; if (g0 < 4) continue;
      const min = Math.min(g0, a[0] ? 46 : 40), g = c[j]-c[i]-(th[i]+th[j])/2; if (g < min - .5) { const s = Math.max(.12, 1 - (min-g) / (th[i]+th[j]) * 1.02); th[i] *= s; th[j] *= s; hit = true; } }
    if (!hit) break; }
  const c = bars.map((_, i) => cen(i));
  const end = (i, e) => { const b = bars[i], z = b[2+e]; // 端：直交する線の外側にそろうなら、その線に追従
    let best = null; for (let j = 0; j < bars.length; j++) { const q = bars[j]; if (q[0] === b[0]) continue; if (q[2] - 4 > b[1] + old[i]/2 || q[3] + 4 < b[1] - old[i]/2) continue; for (const s of [-1, 1]) if (Math.abs(q[1] + s*old[j]/2 - z) <= 6 && (best === null || s === (e ? 1 : -1))) best = c[j] + s*th[j]/2; }
    if (best !== null) return best;
    return b[0] ? oy + warp((z-D)/T, P.grav)*nh : ox + (z-L)/W*nw; };
  return bars.map((b, i) => { let a = end(i, 0), z = end(i, 1); const l0 = b[3]-b[2]; if (z - a < Math.min(l0*.5, 30)) { const m = (a+z)/2; a = m - 15; z = m + 15; } return b[0] ? [c[i]-th[i]/2, a, c[i]+th[i]/2, z, 1, th[i]] : [a, c[i]-th[i]/2, z, c[i]+th[i]/2, 0, th[i]]; });
}
const toC = p => { const q = p.map(v => ({ X: Math.round(v[0]*Q), Y: Math.round(v[1]*Q) })); return C.Clipper.Area(q) < 0 ? q.reverse() : q; };
const un = p => p.map(v => [v.X/Q, v.Y/Q]);
const rc = r => toC(r.q || [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]]);
function clip(op, A, B) { const c = new C.Clipper(), r = new C.Paths(); if (A.length) c.AddPaths(A, 0, true); if (B && B.length) c.AddPaths(B, 1, true); c.Execute(op, r, 1, 1); return r; }
const [AND, OR, SUB] = [C.ClipType.ctIntersection, C.ClipType.ctUnion, C.ClipType.ctDifference];
function off(P, d, sharp) { const o = new C.ClipperOffset(8, .25*Q), r = new C.Paths(); o.AddPaths(P, sharp ? C.JoinType.jtMiter : C.JoinType.jtRound, C.EndType.etClosedPolygon); o.Execute(r, d*Q); return r; }
function tidy(p) { let q = p.filter((v, i) => { const w = p[(i+1) % p.length]; return hyp(v[0]-w[0], v[1]-w[1]) > 2.5; }), n; do { n = q.length; q = q.filter((v, i) => { const a = q[(i-1+q.length) % q.length], b = q[(i+1) % q.length]; return Math.abs((v[0]-a[0])*(b[1]-v[1]) - (v[1]-a[1])*(b[0]-v[0])) > hyp(b[0]-a[0], b[1]-a[1]) * .9; }); } while (q.length < n && q.length > 3); return q; }

const KAP = .5523;
function style(poly, P, V, H) { // 直角の多角形の角と端に形をつける → 線分列
  const n = poly.length, pre = i => poly[(i-1+n) % n], nx = i => poly[(i+1) % n], sq = p => Math.abs(p[0]) + Math.abs(p[1]);
  const vec = (a, b) => [b[0]-a[0], b[1]-a[1]], conv = poly.map((v, i) => { const a = vec(pre(i), v), b = vec(v, nx(i)); return a[0]*b[1] - a[1]*b[0] > 0; });
  const ax = i => { const d = vec(poly[i], nx(i)); return Math.min(Math.abs(d[0]), Math.abs(d[1])) < 3; }, turn = i => { const a = vec(pre(i), poly[i]), b = vec(poly[i], nx(i)); return Math.abs(Math.atan2(a[0]*b[1]-a[1]*b[0], a[0]*b[0]+a[1]*b[1])) / (Math.PI/2); }, len = poly.map((v, i) => hyp(...vec(v, nx(i)))), hor = i => Math.abs(vec(poly[i], nx(i))[0]) > Math.abs(vec(poly[i], nx(i))[1]);
  const term = poly.map((_, i) => conv[i] && conv[(i+1) % n] && len[i] <= (hor(i) ? V : H) * (ax((i-1+n) % n) && ax((i+1) % n) ? 1.12 : 1.5) && Math.min(len[(i-1+n) % n], len[(i+1) % n]) > len[i]*.35);
  const cut = poly.map((v, i) => { // 各頂点の [x方向, y方向, 形]
    const e = term[i] ? i : term[(i-1+n) % n] ? (i-1+n) % n : -1;
    if (e >= 0) { const s = P.ts; if (s === 'square') return [0, 0, s]; if (s === 'slash') { const p = poly[e], q = nx(e), hi = hor(e) ? (p[0] > q[0] ? e : (e+1) % n) : (p[1] < q[1] ? e : (e+1) % n); if (hi !== i) return [0, 0, s]; const d = len[e]; return hor(e) ? [d*.999, d*P.tr*1.2, 'cut'] : [d*P.tr*1.2, d*.999, 'cut']; } const d = len[e] * Math.min(.5, P.tr); return [d, d, s]; }
    const r = P.cr; if (P.cs === 'square') return [0, 0, 'square'];
    if (!ax(i) || !ax((i-1+n) % n)) { const f = Math.min(1, turn(i)); if (f < .3) return [0, 0, 'square']; const k = conv[i] ? r*f : P.fil*f; return [k, k, P.cs === 'step' || !conv[i] && P.cs !== 'round' ? 'cut' : P.cs]; }
    if (conv[i]) return [r, r, P.cs];
    // 内角：外側に対応する角があれば曲がり角、なければ交差部
    const bend = poly.some((q, j) => conv[j] && !term[j] && !term[(j-1+n) % n] && Math.abs(Math.abs(q[0]-v[0]) - V) < V*.35 && Math.abs(Math.abs(q[1]-v[1]) - H) < H*.35);
    return bend ? [Math.max(0, r-V), Math.max(0, r-H), P.cs === 'scoop' ? 'square' : P.cs] : P.fil ? [P.fil, P.fil, 'round'] : [0, 0, 'square'];
  });
  // 穴の角も内側の丸みに合わせる
  const A = poly.reduce((s, v, i) => s + v[0]*nx(i)[1] - v[1]*nx(i)[0], 0);
  if (A < 0) for (let i = 0; i < n; i++) if (!conv[i] && P.cs !== 'square' && ax(i) && ax((i-1+n) % n)) cut[i] = [Math.max(0, P.cr-V), Math.max(0, P.cr-H), P.cs === 'scoop' ? 'square' : P.cs];
  const am = (i, e) => cut[i][hor(e) ? 0 : 1], k = cut.map(() => 1);
  for (let e = 0; e < n; e++) { const j = (e+1) % n, s = am(e, e) + am(j, e); if (s > len[e]) { const f = len[e] / s * .999; k[e] = Math.min(k[e], f); k[j] = Math.min(k[j], f); } }
  const S = []; let first = null, cur = null; const L = p => { if (!first) { first = cur = p; return; } if (hyp(p[0]-cur[0], p[1]-cur[1]) > .4) { S.push([p]); cur = p; } }, Cc = (a, b, p) => { S.push([a, b, p]); cur = p; };
  for (let i = 0; i < n; i++) {
    const v = poly[i], e0 = (i-1+n) % n, f = P.ts === 'slash' && (term[i] || term[e0]) ? Math.min(1, k[i]*1.001) : k[i], a = am(i, e0)*f, b = am(i, i)*f, st = cut[i][2];
    if (a < .5 && b < .5) { L(v); continue; }
    const u = vec(v, pre(i)), w = vec(v, nx(i)), lu = hyp(...u) || 1, lw = hyp(...w) || 1, p = [v[0]+u[0]/lu*a, v[1]+u[1]/lu*a], q = [v[0]+w[0]/lw*b, v[1]+w[1]/lw*b], o = [p[0]+q[0]-v[0], p[1]+q[1]-v[1]], mix = (s, t, m) => [s[0]+(t[0]-s[0])*m, s[1]+(t[1]-s[1])*m];
    L(p);
    if (st === 'round') Cc(mix(p, v, KAP), mix(q, v, KAP), q);
    else if (st === 'scoop') Cc(mix(p, o, KAP), mix(q, o, KAP), q);
    else if (st === 'step') { const m = mix(p, q, .5), s = [(v[0]+o[0])/2, (v[1]+o[1])/2]; const h0 = hor(e0); L(h0 ? [p[0], s[1]] : [s[0], p[1]]); L(s); L(h0 ? [s[0], q[1]] : [q[0], s[1]]); L(q); }
    else L(q);
  }
  return { p: first, s: S };
}
const flat = c => { const o = [c.p]; let q = c.p; for (const s of c.s) { if (s.length === 1) o.push(s[0]); else for (let i = 1; i <= 14; i++) { const t = i/14, u = 1-t; o.push([0, 1].map(m => u*u*u*q[m] + 3*u*u*t*s[0][m] + 3*u*t*t*s[1][m] + t*t*t*s[2][m])); } q = s[s.length-1]; } return o; };
const lines = P => P.map(un).map(p => ({ p: p[0], s: p.slice(1).map(v => [v]) }));

function build(bars, B, P, opt = {}) {
  if (!bars || !bars.length) return { c: [], adv: Math.round(P.w * 10/9) + P.track, dx: 0 };
  if (opt.fit) P = { ...P, cap: 1 };
  const R = place(bars, B, P); let ink;
  if (P.fx === 'stencil') { const vs = R.filter(r => r[4] === 1), g = P.fa * .5; ink = clip(OR, clip(OR, vs.concat(R.filter(r => r.q)).map(rc)).concat(clip(SUB, clip(OR, R.filter(r => !r[4]).map(rc)), vs.map(r => rc([r[0]-g, r[1]-.01, r[2]+g, r[3]+.01]))))); }
  else ink = clip(OR, R.map(rc));
  if (opt.fit && P.fx !== 'stencil') ink = off(off(ink, 4, true), -4, true); // 線の継ぎ目の細いすき間を閉じる
  const mid = (k, z) => { const t = R.filter(r => r[4] === k).map(r => r[5]).sort((a, b) => a-b); return t.length ? t[t.length >> 1] : z; };
  // 漢字は線が細いので、角や加工の大きさも合わせて小さくする
  const V = opt.fit ? mid(1, P.v) : P.v, H = opt.fit ? mid(0, P.h) : P.h; if (opt.fit) { const q = Math.min(1, Math.max(V/P.v, H/P.h) * 1.1); P = { ...P, cr: P.cr*q, fil: P.fil*q }; if ('outline inline stencil shadow'.includes(P.fx)) P = { ...P, fa: P.fa*q, fb: P.fb*q }; }
  let c = ink.map(un).map(tidy).filter(p => p.length > 2).map(p => style(p, P, V, H)).filter(p => p.s.length);
  let x0 = 1e9, x1 = -1e9; c.forEach(k => flat(k).forEach(v => { x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); }));
  if (P.fx !== 'none' && P.fx !== 'stencil') {
    let S = clip(OR, c.map(k => { const p = flat(k).map(v => ({ X: Math.round(v[0]*Q), Y: Math.round(v[1]*Q) })); return p; })); const sharp = P.cs !== 'round' && P.ts !== 'round';
    if (P.fx === 'outline') S = clip(SUB, S, off(S, -Math.max(8, P.fa*.55), sharp));
    if (P.fx === 'inline') { const a = Math.max(8, P.fa*.45), b = Math.max(8, P.fb*.5); S = clip(SUB, S, clip(SUB, off(S, -a, sharp), off(S, -a-b, sharp))); }
    if (P.fx === 'stripe') { const per = P.fa + P.fb, cuts = []; for (let y = -100; y < 1200; y += per) cuts.push(rc([-900, y, 3000, y + P.fb])); S = clip(SUB, S, cuts); }
    if (P.fx === 'dot' || P.fx === 'pixel') { const s = Math.max(24, P.fa), o = [], y0 = (B.box[1]+B.box[3])/2 - P.ht/2, rr = s * (P.fx === 'dot' ? .5 : .5) * (1 - Math.min(.6, P.fb/160)); const nx = Math.max(1, Math.round(P.w/s)), ny = Math.max(1, Math.round(P.ht/s)), sx = P.w/nx, sy = P.ht/ny;
      for (let i = Math.floor((x0)/sx)-1; i*sx < x1+sx; i++) for (let j = -1; j <= ny; j++) { const x = (i+.5)*sx, y = y0 + (j+.5)*sy, pt = { X: Math.round(x*Q), Y: Math.round(y*Q) }; let w = 0; for (const p of S) if (C.Clipper.PointInPolygon(pt, p)) w += C.Clipper.Area(p) > 0 ? 1 : -1; if (w > 0) o.push(P.fx === 'dot' ? circ(x, y, rr) : boxc(x, y, sx/2*(1-Math.min(.6, P.fb/160)), sy/2*(1-Math.min(.6, P.fb/160)))); }
      const k = o; return fin(k); }
    if (P.fx === 'shadow') { const d = P.fa, qs = []; S.forEach(p => p.forEach((a, i) => { const b = p[(i+1) % p.length], D = d*Q; let q = [a, b, { X: b.X+D, Y: b.Y-D }, { X: a.X+D, Y: a.Y-D }].map(v => ({ X: Math.round(v.X), Y: Math.round(v.Y) })); if (Math.abs(C.Clipper.Area(q)) < 1) return; if (C.Clipper.Area(q) < 0) q.reverse(); qs.push(q); })); const mv = S.map(p => p.map(v => ({ X: v.X + d*Q, Y: v.Y - d*Q }))); S = clip(OR, S.concat(clip(SUB, clip(OR, qs.concat(mv)), off(S, Math.max(6, P.fb*.5), sharp)))); x1 += d; }
    c = lines(C.Clipper.CleanPolygons(S, 6).filter(p => p.length > 2 && Math.abs(C.Clipper.Area(p)) > 60*Q*Q));
  }
  return fin(c);
  function fin(c) {
    const m = P.w / 18, t = Math.tan(P.slant * Math.PI/180); let dx = m, adv = P.w + 2*m;
    if (P.prop && !opt.mono) { dx = m - x0; adv = x1 - x0 + 2*m; }
    dx += P.track/2; adv += P.track; const f = v => [v[0] + dx + t*(v[1]-500), v[1]];
    return { c: c.map(k => ({ p: f(k.p), s: k.s.map(s => s.map(f)) })), adv: Math.round(adv), dx };
  }
}
function circ(x, y, r) { const k = r*KAP; return { p: [x+r, y], s: [[[x+r, y+k], [x+k, y+r], [x, y+r]], [[x-k, y+r], [x-r, y+k], [x-r, y]], [[x-r, y-k], [x-k, y-r], [x, y-r]], [[x+k, y-r], [x+r, y-k], [x+r, y]]] }; }
const boxc = (x, y, a, b) => ({ p: [x-a, y-b], s: [[[x+a, y-b]], [[x+a, y+b]], [[x-a, y+b]]] });
const f1 = v => Math.round(v*10)/10, pt = v => f1(v[0]) + ' ' + f1(1000 - v[1]);
const svg = c => c.map(k => 'M' + pt(k.p) + k.s.map(s => s.length > 1 ? 'C' + s.map(pt).join(' ') : 'L' + pt(s[0])).join('') + 'Z').join('');
root.Kaku = { DEF, analyze, stems, orth, build, place, diag, svg, rects };
if (typeof module !== 'undefined') module.exports = root.Kaku;
})(typeof self !== 'undefined' ? self : globalThis);
