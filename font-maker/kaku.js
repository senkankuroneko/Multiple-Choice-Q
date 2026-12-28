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
  D.forEach(b => { const [, x0, y0, x1, y1, w, flip] = b; let V = B.v*w*cap(P.v/B.v, w), H = B.h*w*cap(P.h/B.h, w); const steep = level(x1-x0, y1-y0, flip), q0 = diag(x0, y0, x1, y1, B.v*w, B.h*w, flip), ow = steep ? q0[1][0]-q0[0][0] : 0, ql = diag(x0, y0, x1, y1, V, H, flip), f = Math.min(1, most(b, steep) / (steep ? ql[1][0]-ql[0][0] : ql[1][1]-ql[0][1])), kw = P.cap ? 2 : 0; let nw = steep ? ow * cap(P.v/B.v, w) * f : 0; V *= f; H *= f;
    const X = x => node(1, x, nw/2 + (x-L-ow/2) / Math.max(1, Rt-L-ow) * (wide-nw)), Y = y => node(0, y, oy + warp((y-Bt)/(Tp-Bt), P.grav)*P.ht); const r = [0, 0, 0, 0, 2, V]; let e = [X(x0), Y(y0), X(x1), Y(y1)]; for (let n = 0; n < kw && steep; n++) { const p = diag(...e, V, H, level(e[2]-e[0], e[3]-e[1]) !== steep); nw = p[1][0]-p[0][0]; e = [X(x0), Y(y0), X(x1), Y(y1)]; } /* 実際の幅で位置決め */ r.q = diag(...e, V, H, level(e[2]-e[0], e[3]-e[1]) !== steep); // 端の切り方は元のまま
    if (!steep) { const m = [Math.max(...r.q.map(q => q[1])) - oy-P.ht, Math.min(...r.q.map(q => q[1])) - oy], s = y0 >= Bt && y1 >= Bt && y0 <= Tp && y1 <= Tp ? Math.max(0, m[0]) + Math.min(0, m[1]) : 0; r.q = r.q.map(q => [q[0], q[1]-s]); } // 枠からのはみ出しを戻す
    if (P.cap) { const xs = r.q.map(q => q[0]), s = x0 >= L && x1 >= L && x0 <= Rt && x1 <= Rt ? Math.max(0, Math.max(...xs)-wide-12) + Math.min(0, Math.min(...xs)+12) : 0; if (s) r.q = r.q.map(q => [q[0]-s, q[1]]); }
    R.push(r); });
  return R;
}
// 細い案の後始末：元の太さで他の線に隠れていた端を接点まで戻し、すき間埋めだけの線を外す
const inQ = (q, x, y) => { let s = 0; for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i+1) % 4], v = (b[0]-a[0])*(y-a[1]) - (b[1]-a[1])*(x-a[0]); if (Math.abs(v) < 1e-6) continue; if (s && Math.sign(v) !== s) return false; s = Math.sign(v); } return true; };
const axis = (b, q) => b[0] === 1 ? [[q[0], q[1]], [q[3], q[2]]] : b[0] === 0 ? [[q[0], q[3]], [q[1], q[2]]] : [[q[0], q[1]], [q[3], q[2]]]; // 始端・終端の2点ずつ
const NA = 28, hidC = new Map();
function hidden(all, B) { // 線ごとの [始端の隠れ具合, 終端の隠れ具合, 単独で見える割合]
  const key = all.join(';') + B.v + ',' + B.h, old = hidC.get(key); if (old) return old;
  const Qd = all.map(b => quadOf(b, B)), o = all.map((b, i) => { const [[a, c], [d, e]] = axis(b, Qd[i]), row = []; let own = 0; for (let n = 0; n < NA; n++) { const t = (n+.5)/NA; let all1 = true; for (let m = 0; m < 5; m++) { const u = .06 + .22*m, x = (a[0]*(1-u)+c[0]*u)*(1-t) + (d[0]*(1-u)+e[0]*u)*t, y = (a[1]*(1-u)+c[1]*u)*(1-t) + (d[1]*(1-u)+e[1]*u)*t; if (!Qd.some((q, j) => j !== i && inQ(q, x, y))) { own++; all1 = false; } } row.push(all1); } let s = 0, z = 0; while (s < NA && row[s]) s++; while (z < NA && row[NA-1-z]) z++; return [s/NA, z/NA, own/NA/5]; });
  if (hidC.size > 9000) hidC.clear(); hidC.set(key, o); return o;
}
const apart = (p, q, m) => [p, q].some(k => k.some((a, i) => { const b = k[(i+1) % 4], l = hyp(b[0]-a[0], b[1]-a[1]) || 1, n = [(b[1]-a[1])/l, (a[0]-b[0])/l], s = z => z.map(v => v[0]*n[0]+v[1]*n[1]), x = s(p), y = s(q); return Math.min(...x) > Math.max(...y)+m || Math.min(...y) > Math.max(...x)+m; })); // 四角形どうしが離れているか
// 元の太さでつながっていた線が離れたら、端を相手まで延長
function link(all, B, R, qs, drop) {
  const n = all.length, Q0 = all.map(b => quadOf(b, B)), T0 = all.map((_, i) => all.map((_, j) => i !== j && !apart(Q0[i], Q0[j], 2))), near = (i, j) => T0[i][j] || all.some((_, k) => drop[k] && T0[i][k] && T0[k][j]);
  for (let round = 0; round < 12; round++) { const g = all.map((_, i) => i), top = i => { while (g[i] !== i) i = g[i]; return i; }; for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) if (!drop[i] && !drop[j] && top(i) !== top(j) && !apart(qs[i], qs[j], 0)) g[top(i)] = top(j);
    let best = null; for (let i = 0; i < n; i++) { if (drop[i]) continue; for (let e = 0; e < 2; e++) { const A = axis(all[i], qs[i]), mid = p => [(p[0][0]+p[1][0])/2, (p[0][1]+p[1][1])/2], p = mid(A[e]), z = mid(A[1-e]), len = hyp(p[0]-z[0], p[1]-z[1]) || 1, u = [(p[0]-z[0])/len, (p[1]-z[1])/len];
      for (let j = 0; j < n; j++) { if (j === i || drop[j] || top(i) === top(j) || !near(i, j)) continue; const max = Math.min(best ? best.d : 1e9, all[j].at(all[j][0] === 2 ? 5 : 4) * (all[j][0] ? B.v : B.h) + 12); for (let d = 2; d < max; d += 3) if (inQ(qs[j], p[0]+u[0]*d, p[1]+u[1]*d)) { best = { d, i, e, u, t: Math.min(R[j][5]*.45, 40) }; break; } } } }
    if (!best) break; const { i, e, u } = best, d = best.d + best.t, k = (all[i][0] === 0 ? [[0, 3], [1, 2]] : [[0, 1], [3, 2]])[e]; qs[i] = qs[i].map((p, m) => k.includes(m) ? [p[0]+u[0]*d, p[1]+u[1]*d] : p.slice()); }
}
function neat(all, B, R) {
  const hid = hidden(all, B), qs = R.map(r => r.q || [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]]), drop = all.map(() => false), size = all.map((b, i) => { const [a, c] = axis(b, qs[i]); return [hyp(c[0][0]-a[0][0], c[0][1]-a[0][1]), R[i][5]]; });
  const Q0 = all.map(b => quadOf(b, B)), within = (i, j) => { const [a, c] = axis(all[i], Q0[i]); let n = 0; for (let k = 0; k < 12; k++) { const f = (k+.5)/12; if (inQ(Q0[j], ...[0, 1].map(z => (a[0][z]+a[1][z])/2*(1-f) + (c[0][z]+c[1][z])/2*f))) n++; } return n >= 10; }; // 元の太さで相手の内側にある線
  const area0 = i => C.Clipper.Area(toC(Q0[i]))/Q/Q;
  all.forEach((b, i) => { // 外す線：1本の平行な線にほぼ重なる短い線、どこにも触れない小さなすき間埋め
    const [a, c] = axis(b, qs[i]), [l, t] = size[i], ex = i => { const [a, c] = axis(all[i], qs[i]), l = size[i][0] || 1; return [(c[0][0]-a[0][0])/l, (c[0][1]-a[0][1])/l]; }, u = ex(i), own = hid[i][2] * l * b.at(b[0] === 2 ? 5 : 4) * (b[0] ? B.v : B.h);
    const pt = n => { const f = (n+.5)/12; return [(a[0][0]+a[1][0])/2*(1-f)+(c[0][0]+c[1][0])/2*f, (a[0][1]+a[1][1])/2*(1-f)+(c[0][1]+c[1][1])/2*f]; };
    const on = j => { let n = 0; for (let k = 0; k < 12; k++) if (inQ(qs[j], ...pt(k))) n++; return n; }; if (hid[i][2] < .5 && all.some((_, j) => { if (j === i || drop[j] || size[j][0] < l) return false; const v = ex(j); return Math.abs(u[0]*v[0]+u[1]*v[1]) > .97 && (on(j) >= 8 || hid[i][2] < .45 && within(i, j)); })) drop[i] = true;
    else if (b[0] === 2 && hid[i][2] < .12 && l < 330) drop[i] = true; // 斜めの補い線
    else if (area0(i) < 5200 && hid[i][2] < .9) drop[i] = true; // ごく小さい補い
    else if (hid[i][2] < .7 && own < 7000 && !all.some((_, j) => j !== i && clip(AND, [toC(qs[i])], [toC(qs[j])]).length)) drop[i] = true; });
  all.forEach((b, i) => { if (drop[i]) return; [0, 1].forEach(e => { const h = hid[i][e]; if (h < 2.5/NA || h > .97) return; const A = axis(b, qs[i]), mid = p => [(p[0][0]+p[1][0])/2, (p[0][1]+p[1][1])/2], p0 = mid(A[e]), p1 = mid(A[1-e]), len = hyp(p1[0]-p0[0], p1[1]-p0[1]), th = R[i][5]; let at = -1; const st = Math.max(1, len*h/60);
      for (let d = 0; d <= len*h + th*.6; d += st) { const x = p0[0] + (p1[0]-p0[0])*d/len, y = p0[1] + (p1[1]-p0[1])*d/len; if (qs.some((q, j) => j !== i && !drop[j] && inQ(q, x, y))) { at = d; break; } }
      if (at < th*.35 || at > len*.8) return; const f = at/len, k = b[0] === 1 ? [[0, 1], [3, 2]] : b[0] === 0 ? [[0, 3], [1, 2]] : [[0, 1], [3, 2]]; const q = qs[i].map(p => p.slice()); k[e].forEach((v, n) => { const w = k[1-e][n]; q[v] = [qs[i][v][0] + (qs[i][w][0]-qs[i][v][0])*f, qs[i][v][1] + (qs[i][w][1]-qs[i][v][1])*f]; }); qs[i] = q; }); });
  link(all, B, R, qs, drop);
  // 斜めの線の端：隠れていた端は、つながる相手の中心線で切る（とげ防止）
  all.forEach((b, i) => { if (drop[i] || b[0] !== 2) return; [0, 1].forEach(e => { if (hid[i][e] < 1.5/NA) return; const ks = [[0, 1], [3, 2]], q = qs[i], m = [0, 1].map(z => (q[ks[e][0]][z]+q[ks[e][1]][z])/2);
      for (let j = 0; j < all.length; j++) { if (j === i || drop[j] || !inQ(qs[j], ...m)) continue; const [s, t] = axis(all[j], qs[j]), c = [(s[0][0]+s[1][0])/2, (s[0][1]+s[1][1])/2], d = [(t[0][0]+t[1][0])/2-c[0], (t[0][1]+t[1][1])/2-c[1]]; const nq = q.map(p => p.slice()); let ok = true; ks[e].forEach((v, n) => { const w = ks[1-e][n], u = [q[w][0]-q[v][0], q[w][1]-q[v][1]], det = u[0]*d[1]-u[1]*d[0]; if (Math.abs(det) < hyp(...u)*hyp(...d)*.3) { ok = false; return; } const f = ((c[0]-q[v][0])*d[1]-(c[1]-q[v][1])*d[0])/det; if (f > .5 || f < -.5) { ok = false; return; } nq[v] = [q[v][0]+u[0]*f, q[v][1]+u[1]*f]; if (!inQ(qs[j], ...nq[v])) ok = false; }); if (ok) { qs[i] = nq; break; } } }); });
  return R.map((r, i) => { if (r.q) { r.q = qs[i]; return r; } const q = qs[i]; return [q[0][0], q[0][1], q[2][0], q[2][1], r[4], r[5]]; }).filter((_, i) => !drop[i]);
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
// 角の組：外側の角と、線の太さだけ内側にある角。両方を同じ形にして線の太さを保つ
const TERM = 1.7;
function joints(polys, P, V, H) {
  const vs = []; polys.forEach((c, k) => { const n = c.length, A = c.reduce((s, v, i) => s + v[0]*c[(i+1) % n][1] - v[1]*c[(i+1) % n][0], 0); c.forEach((v, i) => { const a = c[(i-1+n) % n], b = c[(i+1) % n], la = hyp(v[0]-a[0], v[1]-a[1]) || 1, lb = hyp(b[0]-v[0], b[1]-v[1]) || 1, u = [(v[0]-a[0])/la, (v[1]-a[1])/la], w = [(b[0]-v[0])/lb, (b[1]-v[1])/lb]; vs.push({ k, i, v, u, w, la, lb, hole: A < 0, conv: u[0]*w[1]-u[1]*w[0] > 0, ax: Math.min(Math.abs(u[0]), Math.abs(u[1])) < .02 && Math.min(Math.abs(w[0]), Math.abs(w[1])) < .02, turn: Math.atan2(Math.abs(u[0]*w[1]-u[1]*w[0]), u[0]*w[0]+u[1]*w[1]), a: 0, b: 0 }); }); });
  let s = 0; polys.forEach(c => { const n = c.length; for (let i = 0; i < n; i++) { const q = vs[s+i], r = vs[s+(i+1) % n]; q.nx = r; r.pr = q; } s += n; });
  const dot = (p, q) => p[0]*q[0]+p[1]*q[1], out = vs.filter(q => q.conv && q.turn > .35), inn = vs.filter(q => !q.conv && q.turn > .35);
  const cand = []; out.forEach(q => inn.forEach(r => { const d = [r.v[0]-q.v[0], r.v[1]-q.v[1]]; if (Math.abs(d[0]) > V*3 || Math.abs(d[1]) > V*3) return; if (!(dot(q.u, r.w) < -.985 && dot(q.w, r.u) < -.985)) return; const s0 = Math.sin(q.turn), tu = (q.u[0]*d[1]-q.u[1]*d[0]), tw = (q.w[0]*d[1]-q.w[1]*d[0]); if (tu < 3 || tw < 3 || q.la*s0 < tw*1.15 || q.lb*s0 < tu*1.15) return; /* 角の先にも線が続くこと */ const lim = e => (V*Math.abs(e[1]) + H*Math.abs(e[0]))*1.7; if (tu > lim(q.u) || tw > lim(q.w)) return; cand.push([tu+tw, q, r, tu, tw]); })); // tu：入る側の線の太さ、tw：出る側の線の太さ
  cand.sort((a, b) => a[0]-b[0]).forEach(([, q, r, tu, tw]) => { if (q.mate || r.mate) return; q.mate = r; r.mate = q; q.t = [tu, tw]; });
  // 線の端：組のない外側の角が短い辺で並ぶ所
  vs.forEach(q => { const r = q.nx, lim = Math.abs(q.w[0]) > Math.abs(q.w[1]) ? V : H; if (q.conv && r.conv && !q.mate && !r.mate && q.lb <= lim*TERM && Math.min(q.la, r.lb) > q.lb*.35) { q.term = r.term = true; q.end = true; } });
  const cs = P.cs, share = cs === 'round' ? .96 : .58;
  out.forEach(q => { q.st = q.ax ? cs : cs === 'round' ? 'round' : 'cut'; const f = q.ax ? 1 : Math.min(1, Math.tan(q.turn/2)); q.a = q.b = q.mate && cs !== 'square' ? P.cr*f : 0; });
  // 内側の角の上限：近くの線に触れない大きさ
  const pts = []; if (cs !== 'square' || P.fil) vs.forEach(q => { const n = Math.min(40, Math.ceil(q.lb/24)); for (let i = 0; i < n; i++) pts.push([q.v[0]+q.w[0]*q.lb*i/n, q.v[1]+q.w[1]*q.lb*i/n]); });
  const limit = (r, st, R) => { const e = [-r.u[0], -r.u[1]], f = r.w, det = e[0]*f[1]-e[1]*f[0]; r.lim = 1e9; pts.forEach(p => { const d = [p[0]-r.v[0], p[1]-r.v[1]]; if (Math.abs(d[0]) > R*2 || Math.abs(d[1]) > R*2) return; let x = (d[0]*f[1]-d[1]*f[0])/det, y = (e[0]*d[1]-e[1]*d[0])/det; if (x < .5 || y < .5) return; x = Math.max(0, x-22); y = Math.max(0, y-22); r.lim = Math.min(r.lim, st === 'round' ? x+y+Math.sqrt(2*x*y) : st === 'step' ? Math.min(Math.max(x, 2*y), Math.max(2*x, y)) : st === 'scoop' ? hyp(x, y) : x+y); }); };
  out.forEach(q => { if (q.mate && cs !== 'square') limit(q.mate, q.st, P.cr); });
  const inner = q => { const r = q.mate, h = Math.tan(q.turn/2), [tu, tw] = q.t, a = q.a, m = (tu+tw)/2; let x, y; // 入る側・出る側の切り取り
    if (q.st === 'round') { x = a - tw*h; y = a - tu*h; } else if (q.st === 'cut') x = y = a - .586*m*h; else if (q.st === 'step') x = y = a; else x = y = a - .3*m;
    const z = Math.min(1, r.lim / Math.max(x, y, 1)); x = Math.max(0, x*z); y = Math.max(0, y*z); [r.a, r.b] = [y, x]; r.st = q.st; };
  const slack = { round: 1.3, cut: .75, step: .3, scoop: .4 };
  if (cs !== 'square') for (let n = 0; n < 5; n++) { out.forEach(q => { if (q.mate) inner(q); }); vs.forEach(q => { q.f = 1; }); vs.forEach(q => { const r = q.nx, s = q.b + r.a, L = q.lb * (q.term || r.term ? .55 : share) * (q.b && r.a || cs !== 'round' ? 1 : .8); if (s > L) { const f = L/s; q.f = Math.min(q.f, f); r.f = Math.min(r.f, f); } }); vs.forEach(q => { q.a *= q.f; q.b *= q.f; });
    out.forEach(q => { if (!q.mate) return; const r = q.mate, h = Math.tan(q.turn/2), k = slack[q.st]*h, [x, y] = [r.b, r.a]; q.a = q.b = Math.min(q.a, q.b, x + k*q.t[1], y + k*q.t[0]); }); }
  out.forEach(q => { if (q.mate && cs !== 'square') { const r = q.mate, x = r.a, y = r.b; inner(q); r.a = Math.min(r.a, x); r.b = Math.min(r.b, y); } });
  if (P.fil) inn.forEach(q => { if (!q.mate) { q.st = 'round'; limit(q, 'round', P.fil); q.a = q.b = Math.min(P.fil, q.la*.4, q.lb*.4, q.lim); } });
  const o = polys.map(() => []); vs.forEach(q => { o[q.k][q.i] = [q.a, q.b, q.st || 'square']; o[q.k][q.i].end = q.end; }); return o;
}
function style(poly, P, V, H, J) { // J：角の組の計算結果 [入る側, 出る側, 形] // 直角の多角形の角と端に形をつける → 線分列
  const n = poly.length, pre = i => poly[(i-1+n) % n], nx = i => poly[(i+1) % n], sq = p => Math.abs(p[0]) + Math.abs(p[1]);
  const vec = (a, b) => [b[0]-a[0], b[1]-a[1]], conv = poly.map((v, i) => { const a = vec(pre(i), v), b = vec(v, nx(i)); return a[0]*b[1] - a[1]*b[0] > 0; });
  const ax = i => { const d = vec(poly[i], nx(i)); return Math.min(Math.abs(d[0]), Math.abs(d[1])) < 3; }, turn = i => { const a = vec(pre(i), poly[i]), b = vec(poly[i], nx(i)); return Math.abs(Math.atan2(a[0]*b[1]-a[1]*b[0], a[0]*b[0]+a[1]*b[1])) / (Math.PI/2); }, len = poly.map((v, i) => hyp(...vec(v, nx(i)))), hor = i => Math.abs(vec(poly[i], nx(i))[0]) > Math.abs(vec(poly[i], nx(i))[1]);
  const term = J ? J.map(q => !!q.end) : poly.map((_, i) => conv[i] && conv[(i+1) % n] && len[i] <= (hor(i) ? V : H) * (ax((i-1+n) % n) && ax((i+1) % n) ? 1.12 : 1.5) && Math.min(len[(i-1+n) % n], len[(i+1) % n]) > len[i]*.35);
  const cut = poly.map((v, i) => { // 各頂点の [x方向, y方向, 形]
    const e = term[i] ? i : term[(i-1+n) % n] ? (i-1+n) % n : -1;
    if (e >= 0) { const s = P.ts; if (s === 'square') return [0, 0, s]; if (s === 'slash') { const p = poly[e], q = nx(e), hi = hor(e) ? (p[0] > q[0] ? e : (e+1) % n) : (p[1] < q[1] ? e : (e+1) % n); if (hi !== i) return [0, 0, s]; const d = len[e]; return hor(e) ? [d*.999, d*P.tr*1.2, 'cut'] : [d*P.tr*1.2, d*.999, 'cut']; } const d = len[e] * Math.min(.5, P.tr); return [d, d, s]; }
    if (J) return J[i]; const r = P.cr; if (P.cs === 'square') return [0, 0, 'square'];
    if (!ax(i) || !ax((i-1+n) % n)) { const f = Math.min(1, turn(i)); if (f < .3) return [0, 0, 'square']; const k = conv[i] ? r*f : P.fil*f; return [k, k, P.cs === 'step' || !conv[i] && P.cs !== 'round' ? 'cut' : P.cs]; }
    if (conv[i]) return [r, r, P.cs];
    // 内角：外側に対応する角があれば曲がり角、なければ交差部
    const bend = poly.some((q, j) => conv[j] && !term[j] && !term[(j-1+n) % n] && Math.abs(Math.abs(q[0]-v[0]) - V) < V*.35 && Math.abs(Math.abs(q[1]-v[1]) - H) < H*.35);
    return bend ? [Math.max(0, r-V), Math.max(0, r-H), P.cs === 'scoop' ? 'square' : P.cs] : P.fil ? [P.fil, P.fil, 'round'] : [0, 0, 'square'];
  });
  // 穴の角も内側の丸みに合わせる
  const A = poly.reduce((s, v, i) => s + v[0]*nx(i)[1] - v[1]*nx(i)[0], 0);
  if (A < 0 && !J) for (let i = 0; i < n; i++) if (!conv[i] && P.cs !== 'square' && ax(i) && ax((i-1+n) % n)) cut[i] = [Math.max(0, P.cr-V), Math.max(0, P.cr-H), P.cs === 'scoop' ? 'square' : P.cs];
  const am = (i, e) => J && cut[i] === J[i] ? cut[i][e === i ? 1 : 0] : cut[i][hor(e) ? 0 : 1], k = cut.map(() => 1);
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

// 太い線の重なりに隠れていて、細くすると消える横線（「話」の口の上など）。細い案だけに追加
const impC = new Map();
function implied(bars, B) {
  const key = bars.join(';') + B.v + ',' + B.h, old = impC.get(key); if (old) return old;
  const Qd = bars.map(b => toC(quadOf(b, B))), ink = clip(OR, Qd), fat = off(ink, 5, true), area = r => r.reduce((s, p) => s + C.Clipper.Area(p), 0)/Q/Q, box = (z, a, b, lo, hi) => rc(z ? [lo, a, hi, b] : [a, lo, b, hi]), o = [];
  { const z = 0; // 向かい合う端が、ちょうど線1本分だけ重なる2本を探す
    const T = z ? B.v : B.h, S = bars.map((b, i) => { if (b[0] !== 2) return b[0] === z ? null : [i, b[2], b[3]]; const y = [b[2-z], b[4-z]].sort((a, b) => a-b); return y[1]-y[0] < Math.abs(b[3+z]-b[1+z])*.8 ? null : [i, ...y]; }).filter(Boolean);
    for (const [i, a0, hi] of S) for (const [j, lo, b1] of S) { if (i === j || hi-lo < T*(z ? .58 : .65) || hi-lo > T*(z ? 1.13 : 1.35) || b1 < hi+30 || a0 > lo-30) continue;
      const ext = k => { const v = clip(AND, [Qd[k]], [box(z, -300, 1500, lo, hi)]).flat().map(p => (z ? p.Y : p.X)/Q); return [Math.min(...v), Math.max(...v)]; }, m = ext(i), n = ext(j); if (Math.min(m[1], n[1]) - Math.max(m[0], n[0]) > Math.min(m[1]-m[0], n[1]-n[0])*.6) continue;
      const a = Math.min(m[0], n[0]), b = Math.max(m[1], n[1]); if (area(clip(SUB, [box(z, a+3, b-3, lo+2, hi-2)], ink)) > (b-a)*(hi-lo)*.08 || clip(AND, [box(z, a, b, lo+6, hi-6)], fat).filter(p => C.Clipper.Area(p)/Q/Q > 1500).length > 1) continue; /* 完全に離れた2本は対象外 */ o.push({ z, c: (lo+hi)/2, a, b, t: hi-lo }); } }
  for (let hit = true; hit;) { hit = false; for (let i = 0; i < o.length && !hit; i++) for (let j = 0; j < i && !hit; j++) { const p = o[i], r = o[j]; if (p.z === r.z && Math.abs(p.c-r.c) < 20 && Math.min(p.b, r.b) > Math.max(p.a, r.a)) { r.a = Math.min(p.a, r.a); r.b = Math.max(p.b, r.b); o.splice(i, 1); hit = true; } } }
  const has = r => { let n = 0; for (let k = 0; k < 20; k++) { const x = r.a + (r.b-r.a)*(k+.5)/20; if (bars.some(b => { if (b[0] === r.z) return Math.abs(b[1]-r.c) < (b[4]*(r.z ? B.v : B.h) + r.t)*.31 && b[2] <= x && b[3] >= x; if (b[0] !== 2) return false; const s = [b[1+r.z], b[3+r.z]], u = [b[2-r.z], b[4-r.z]]; if (Math.abs(s[1]-s[0]) < Math.abs(u[1]-u[0])*1.6) return false; const f = (x-s[0])/(s[1]-s[0]); return f >= -.05 && f <= 1.05 && Math.abs(u[0]+(u[1]-u[0])*f - r.c) < r.t*.75; })) n++; } return n >= 10; }; // すでに線がある所は除外
  const out = o.filter(r => !has(r)).map(r => [r.z, r.c, r.a, r.b, Math.min(1, r.t/(r.z ? B.v : B.h))]); if (impC.size > 9000) impC.clear(); impC.set(key, out); return out;
}
// 斜めの線が、つながる相手の反対側へ突き出した小さなとげを削る
function thorns(R, ink) {
  const Rc = R.map(rc), cnt = I => [I.filter(p => C.Clipper.Area(p) > 0).length, I.filter(p => C.Clipper.Area(p) < 0).length];
  R.forEach((r, i) => { if (!r.q) return; const D = clip(SUB, [Rc[i]], clip(OR, Rc.filter((_, j) => j !== i))).filter(p => C.Clipper.Area(p) > 0).sort((a, b) => C.Clipper.Area(b)-C.Clipper.Area(a)); const lim = Math.min(3000, r[5]*r[5]*.45)*Q*Q;
    D.slice(1).forEach(p => { if (C.Clipper.Area(p) > lim) return; const ends = [[0, 1], [3, 2]].flatMap(k => k.map(n => r.q[n])); if (!p.some(v => ends.some(e => hyp(v.X/Q-e[0], v.Y/Q-e[1]) < 2))) return; const N = clip(SUB, ink, off([p], .3, true)); if (cnt(N).join() === cnt(ink).join()) ink = N; }); });
  return ink;
}
function build(bars, B, P, opt = {}) {
  if (!bars || !bars.length) return { c: [], adv: Math.round(P.w * 10/9) + P.track, dx: 0 };
  if (opt.fit) P = { ...P, cap: 1 };
  const thin = P.cap && Math.min(P.v/B.v, P.h/B.h) < .8; if (thin) bars = bars.concat(implied(bars, B));
  let R = place(bars, B, P), ink; if (thin) { const N = neat([...bars.filter(b => b[0] < 2), ...bars.filter(b => b[0] === 2)], B, R.map(r => { const c = r.slice(); if (r.q) c.q = r.q; return c; })), parts = R => clip(OR, R.map(rc)).filter(p => C.Clipper.Area(p) > 0).length; if (parts(N) <= parts(R)) R = N; } // 線が途切れるなら元のまま
  if (P.fx === 'stencil') { const vs = R.filter(r => r[4] === 1), g = P.fa * .5; ink = clip(OR, clip(OR, vs.concat(R.filter(r => r.q)).map(rc)).concat(clip(SUB, clip(OR, R.filter(r => !r[4]).map(rc)), vs.map(r => rc([r[0]-g, r[1]-.01, r[2]+g, r[3]+.01]))))); }
  else ink = clip(OR, R.map(rc));
  if (opt.fit && P.fx !== 'stencil') { if (P.v !== B.v || P.h !== B.h) ink = thorns(R, ink); ink = off(off(ink, 4, true), -4, true); // 線の継ぎ目の細いすき間を閉じる
    if (P.v !== B.v || P.h !== B.h) ink = ink.filter(p => { const a = C.Clipper.Area(p)/Q/Q; return a > 0 || a < -1400 || p.every((v, i) => { const w = p[(i+1) % p.length]; return Math.min(Math.abs(v.X-w.X), Math.abs(v.Y-w.Y)) < 2*Q; }); }); } // 斜めの線の脇にできる、ごく小さい穴を埋める
  const mid = (k, z) => { const t = R.filter(r => r[4] === k).map(r => r[5]).sort((a, b) => a-b); return t.length ? t[t.length >> 1] : z; };
  // 漢字は線が細いので、角や加工の大きさも合わせて小さくする
  const V = opt.fit ? mid(1, P.v) : P.v, H = opt.fit ? mid(0, P.h) : P.h; if (opt.fit) { const q = Math.min(1, Math.max(V/P.v, H/P.h) * 1.1); P = { ...P, cr: P.cr*q, fil: P.fil*q }; if ('outline inline stencil shadow'.includes(P.fx)) P = { ...P, fa: P.fa*q, fb: P.fb*q }; }
  let c = ink.map(un).map(tidy).filter(p => p.length > 2); { const J = P.cs !== 'square' || P.fil || P.ts !== 'square' ? joints(c, P, V, H) : null; c = c.map((p, i) => style(p, P, V, H, J && J[i])).filter(p => p.s.length); }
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
