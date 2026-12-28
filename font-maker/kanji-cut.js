// 851ゴチカクットの漢字を変形し、線の骨組みにする
// 実行：node kanji-cut.js <clipper.js> <opentype.js> <851Gkktt_005.ttf>（CPU の数だけ並列）
// 1字 = 線の並び。縦横：[向き(0：横 1：縦), 中心, 始端, 終端, 太さの倍率]、斜め：[2, x, y, x, y, 太さの倍率]、y は上向き
const path = require('path'), fs = require('fs'), [CL, OT, FONT] = process.argv.slice(2, 5);
const C = global.ClipperLib ||= require(path.resolve(CL)), K = require('./kaku.js'), V0 = 190, H0 = 95, LO = [40, 50], HI = [940, 950];
const hyp = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), TILT = Math.tan(5 * Math.PI/180);

// 未収録の字の代わり、「阝」の穴がつぶれた字の補修（「院」の「阝」を移植）
const ALT = { '塡': '填', '剝': '剥', '頰': '頬' }, MEND = '陳陛際随';
// ---- 輪郭の変形：傾きを直立に、平たい字面を正方形に、丸め誤差だけを水平・垂直に（元からの傾きは維持） ----
function outline(font, ch) {
  const P = shape(font, ALT[ch] || ch); if (!P || !MEND.includes(ch)) return P;
  const left = Q => { const b = c => [Math.min(...c.map(p => p[0])), Math.max(...c.map(p => p[0]))], M = Q.filter(c => b(c)[1] < 420 && Math.max(...c.map(p => p[1])) - Math.min(...c.map(p => p[1])) > 500), [x0, x1] = b(M[0]), L = Q.filter(c => b(c)[0] >= x0-1 && b(c)[1] <= x1+1 && c.some(p => p[1] < 700)); return { L: M.concat(L.filter(c => c !== M[0] && C.Clipper.Area(c.map(p => ({ X: p[0]*100, Y: p[1]*100 }))) * C.Clipper.Area(M[0].map(p => ({ X: p[0]*100, Y: p[1]*100 }))) < 0)), x0, x1 }; };
  const a = left(P), b = left(shape(font, '院')), k = (a.x1-a.x0)/(b.x1-b.x0); return P.filter(c => !a.L.includes(c)).concat(b.L.map(c => c.map(([x, y]) => [a.x0+(x-b.x0)*k, y])));
}
function shape(font, ch) {
  const g = font.charToGlyph(ch); if (!g.index) return null; const cs = []; let c; g.path.commands.forEach(m => { if (m.type === 'M') cs.push(c = [[m.x, m.y]]); else if (m.type !== 'Z') c.push([m.x, m.y]); });
  const I = cs.filter(c => c.length > 2).map(c => c.map(([x, y]) => ({ X: Math.round((x - y*TILT)*100), Y: Math.round(y*100) }))); if (!I.length) return null;
  const k = new C.Clipper(), r = new C.Paths(); k.AddPaths(I, 0, true); k.Execute(1, r, 1, 1); return C.Clipper.CleanPolygons(r, 60).filter(p => p.length > 2 && Math.abs(C.Clipper.Area(p)) > 4e5).map(p => p.map(v => [v.X/100, v.Y/100]));
}
function square(P, B) { // 字面：B = 書体の標準の枠
  const X = P.flat().map(v => v[0]), Y = P.flat().map(v => v[1]), b = [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)];
  const m = [0, 1].map(k => { let lo = Math.min(B[k], b[k]), hi = Math.max(B[k+2], b[k+2]); if (b[k+2]-b[k] > (B[k+2]-B[k])*.84) { lo = b[k]; hi = b[k+2]; } return [lo, 900/(hi-lo)]; });
  const V = P.map(c => c.map(p => [0, 1].map(k => ({ v: LO[k] + (p[k]-m[k][0])*m[k][1], n: 1 })))), root = v => { while (v.r) v = v.r; return v; }, join = (a, b, w) => { a = root(a); b = root(b); if (a === b) return; a.v = (a.v*a.n + b.v*b.n)/(a.n+b.n); a.n += b.n; b.r = a; };
  // 元の水平は誤差なし、垂直は傾き戻しの丸め分だけ補正
  const all = [[], []]; V.forEach(c => c.forEach((p, i) => { const q = c[(i+1) % c.length], dx = Math.abs(p[0].v-q[0].v), dy = Math.abs(p[1].v-q[1].v); p.k = dy < dx && dy < .9 ? 1 : dx < dy && dx <= (dy < 150 ? 1.4 : 2.4) ? 0 : -1; p.l = hyp(dx, dy); }));
  V.forEach(c => c.forEach((p, i) => { if (p.k >= 0) { const q = c[(i+1) % c.length]; p[p.k].n = q[p.k].n = Math.max(1, p.l/20); } })); V.forEach(c => c.forEach((p, i) => { if (p.k >= 0) { const q = c[(i+1) % c.length]; join(p[p.k], q[p.k]); all[p.k].push(p[p.k]); } }));
  all.forEach(L => { L = [...new Set(L.map(root))].sort((a, b) => a.v-b.v); for (let i = 1; i < L.length; i++) if (root(L[i]).v - root(L[i-1]).v < 9) join(L[i-1], L[i]); });
  return V.map(c => tidy(c.map(p => p.map(v => root(v).v)))).filter(c => c.length > 2);
}
function tidy(p) { let n; do { n = p.length; p = p.filter((v, i) => { const w = p[(i+1) % p.length]; return hyp(v[0]-w[0], v[1]-w[1]) > 2; }); p = p.filter((v, i) => { const a = p[(i-1+p.length) % p.length], b = p[(i+1) % p.length]; return Math.abs((v[0]-a[0])*(b[1]-v[1]) - (v[1]-a[1])*(b[0]-v[0])) > hyp(b[0]-a[0], b[1]-a[1]) * 2; }); } while (p.length < n && p.length > 3); return p; }

// ---- 輪郭 → 線 ----
const N = 100, G = 10, STEP = 5;
const inside = (P, x, y) => { let w = 0; for (const c of P) for (let i = 0; i < c.length; i++) { const a = c[i], b = c[(i+1) % c.length]; if ((a[1] <= y) !== (b[1] <= y) && a[0] + (y-a[1])/(b[1]-a[1])*(b[0]-a[0]) > x) w += b[1] > a[1] ? 1 : -1; } return w !== 0; };
const quad = b => b[0] === 2 ? K.diag(b[1], b[2], b[3], b[4], V0*b[5], H0*b[5], b[6]) : b[0] ? [[b[1]-V0*b[4]/2, b[2]], [b[1]+V0*b[4]/2, b[2]], [b[1]+V0*b[4]/2, b[3]], [b[1]-V0*b[4]/2, b[3]]] : [[b[2], b[1]-H0*b[4]/2], [b[3], b[1]-H0*b[4]/2], [b[3], b[1]+H0*b[4]/2], [b[2], b[1]+H0*b[4]/2]];
function cells(P) { const o = []; for (let j = 0; j < N; j++) { const y = (j+.5)*G, xs = []; for (const c of P) for (let i = 0; i < c.length; i++) { const a = c[i], b = c[(i+1) % c.length]; if ((a[1] <= y) !== (b[1] <= y)) xs.push([a[0] + (y-a[1])/(b[1]-a[1])*(b[0]-a[0]), b[1] > a[1] ? 1 : -1]); } xs.sort((a, b) => a[0]-b[0]); let w = 0; xs.forEach(([x, d], i) => { w += d; if (w && xs[i+1]) for (let k = Math.max(0, Math.ceil(x/G-.5)); k < N && (k+.5)*G < xs[i+1][0]; k++) o.push(j*N+k); }); } return o; }
function strokes(P) {
  const E = []; P.forEach(c => c.forEach((a, i) => { const b = c[(i+1) % c.length], dx = b[0]-a[0], dy = b[1]-a[1]; if (hyp(dx, dy) < 12) return; const mx = (a[0]+b[0])/2, my = (a[1]+b[1])/2, l = hyp(dx, dy); // s：線の内側が座標の大きい側
      const base = Math.abs(dy) >= Math.abs(dx)*.62 ? 1 : 0; (Math.min(Math.abs(dx), Math.abs(dy)) > Math.max(Math.abs(dx), Math.abs(dy))*.36 ? [base, 1-base] : [base]).forEach(st => { const p = st ? [mx+2, my] : [mx, my+2], s = inside(P, ...p) ? 1 : -1; E.push({ st, k: st ? dx/dy : dy/dx, c: st ? mx - dx/dy*my : my - dy/dx*mx, r: st ? [Math.min(a[1], b[1]), Math.max(a[1], b[1])] : [Math.min(a[0], b[0]), Math.max(a[0], b[0])], s, l, flip: st !== base ? 1 : 0 }); }); }));
  const span = (st, t) => { const o = []; for (const c of P) for (let j = 0; j < c.length; j++) { const a = c[j], b = c[(j+1) % c.length]; if ((a[st] <= t) !== (b[st] <= t)) o.push([a[1-st] + (t-a[st])/(b[st]-a[st])*(b[1-st]-a[1-st]), b[st] > a[st] ? 1 : -1]); } o.sort((x, y) => x[0]-y[0]); let w = 0; const r = []; o.forEach(([x, d]) => { if (w === 0) r.push([x, x]); w += d; r.at(-1)[1] = x; }); return r; };
  // 走査線ごとの内側の区間
  const rows = [0, 1].map(st => Array.from({ length: 1000/STEP }, (_, i) => span(st, (i+.5)*STEP)));
  const ks = [0, 1].map(st => [...new Set(P.flat().map(p => p[st]))].sort((a, b) => a-b)), seen = new Set(), cand = [], fill = cells(P), ink = new Uint8Array(N*N); fill.forEach(i => { ink[i] = 1; });
  const wide = ink.slice(); [[3, 0], [-3, 0], [0, 3], [0, -3]].forEach(([x, y]) => cells(P.map(c => c.map(p => [p[0]+x, p[1]+y]))).forEach(i => { wide[i] = 1; })); // 辺の真上の点を内側とみなす
  // 片側の辺しか見えない斜め線：もう片側を標準の太さで補う
  const ghost = a => !a.k ? [] : [.95, .8, .65, .5, .38].map(q => { const c2 = 1/(1+a.k*a.k), up = a.st ? c2 : 1-c2, t = (V0*up + H0*(1-up))*q*hyp(1, a.k); return { ...a, s: -1, c: a.c+t, gh: q }; });
  E.slice().forEach(e => { if (e.s < 0 && e.k) ghost(e).forEach(q => E.push({ ...q, s: 1, c: 2*e.c-q.c })); });
  // 候補：まず輪郭どおりの線、次に少しずれを許す線（欠けの穴埋め用）
  for (const loose of [false, true]) E.forEach(a => { if (a.s < 0) return; [...E, ...ghost(a)].forEach(b => { if (b.s > 0 || a.st !== b.st || (a.gh && b.gh) || Math.abs(a.k-b.k) > .2*(1+a.k*a.k)) return; if ((!a.k) !== (!b.k) && Math.abs(a.k-b.k) > (loose ? .12 : .04)) return;
    let k = !a.k || !b.k ? (a.l > b.l*.8 && !a.k || b.l > a.l*.8 && !b.k ? 0 : (a.k*a.l+b.k*b.l)/(a.l+b.l)) : (a.k*a.l+b.k*b.l)/(a.l+b.l); const at = (e, t) => e.c + e.k*t, lo = Math.max(a.r[0], b.r[0]), hi = Math.min(a.r[1], b.r[1]), m = (lo+hi)/2; if (lo-hi > 420) return;
    const pa = at(a, clamp(m, ...a.r)) + k*(m-clamp(m, ...a.r)), pb = at(b, clamp(m, ...b.r)) + k*(m-clamp(m, ...b.r)), w = pb-pa, th = w/hyp(1, k); if (th < 22 || th > (a.st !== a.flip ? 300 : 210)) return; const cc = (pa+pb)/2 - k*m;
    // 線の幅がすべて内側に入る範囲
    let run = null; const runs = [], eps = Math.min(w*.16, 5, 3 + Math.abs(a.k-b.k)*Math.max(a.l, b.l)*.45 + (k && (Math.abs(a.k-k) > .01 || Math.abs(b.k-k) > .01) ? 3 : 0)) + (loose ? w*.1 : 0); for (let i = 0; i <= rows[a.st].length; i++) { const t = (i+.5)*STEP, c = cc+k*t, ok = i < rows[a.st].length && rows[a.st][i].some(r => r[0] <= c-w/2+eps && r[1] >= c+w/2-eps); if (ok) { if (!run) runs.push(run = [i*STEP, 0]); run[1] = (i+1)*STEP; } else run = null; }
    runs.forEach(r => { if (r[1] < Math.min(a.r[0], b.r[0])+4 || r[0] > Math.max(a.r[1], b.r[1])-4) return; const fit = (t, tol) => { const c = cc+k*t; return span(a.st, t).some(s => s[0] <= c-w/2+tol && s[1] >= c+w/2-tol); }, e = r.map((v, z) => { // 端：近い頂点の高さへ。斜めの辺から飛び出す分は戻す
      const s = z ? -1 : 1; let q = v, d = 9; ks[a.st].forEach(p => { if (Math.abs(p-v) < d) { d = Math.abs(p-v); q = p; } }); q = clamp(q, LO[a.st], HI[a.st]); for (let n = 0; n < 30 && !fit(q+s*.6, eps); n++) q += s; return q; }), L = (e[1]-e[0])*hyp(1, k); if (L < th*.42 || L < 26) return;
      const X = t => cc+k*t; if (k && e.some(t => X(t) < LO[1-a.st]+8 || X(t) > HI[1-a.st]-8)) return; // 中心が枠の外
      const W = a.st ? V0 : H0, f = k ? (() => { const s2 = 1/(1+k*k), t = a.st ? H0*(1-s2) + V0*s2 : V0*(1-s2) + H0*s2; return th/t; })() : w/W;
      const da = Math.abs(Math.round(e[1])-Math.round(e[0])), dc = Math.abs(Math.round(X(e[1]))-Math.round(X(e[0]))), flip = (a.st ? da >= dc*.62 : dc >= da*.62) === !!a.st ? 0 : 1, bar = k ? (a.st ? [2, X(e[0]), e[0], X(e[1]), e[1], f, flip] : [2, e[0], X(e[0]), e[1], X(e[1]), f, flip]) : a.st ? [1, cc, e[0], e[1], f] : [0, cc, e[0], e[1], f], key = bar.map(v => Math.round(v/4*(Math.abs(v) < 5 ? 40 : 1))).join(); if (seen.has(key)) return; seen.add(key);
      if (k && quad(bar).some(p => p[0] < LO[0]-14 || p[0] > HI[0]+14 || p[1] < LO[1]-14 || p[1] > HI[1]+14)) return; // 枠からはみ出す線
      const c = cells([quad(bar)]); let out = 0; c.forEach(i => { if (!wide[i]) out++; }); if (out > c.length*.14 + 2) return; cand.push({ bar, c, loose: out > c.length*.03 + 2 || loose, out, L, th, k, g: a.gh || b.gh ? .7 : 1 }); }); }); });
  // うかんむりの点など：横線の上に乗る短い塊は縦線として扱う
  cand.forEach(q => { const [d, m, lo, hi, w] = q.bar; if (d !== 0 || hi-lo > 250) return; const t = w*H0/2; if (cand.some(({ bar: v }) => v[0] === 1 && Math.abs(v[1]-V0*v[4]/2-lo) < 14 && Math.abs(v[1]+V0*v[4]/2-hi) < 14 && v[2] < m-t+12 && v[3] > m+t-12 && v[3]-v[2] > t*2 + (w > 1.25 ? -30 : 30))) q.g *= .2; });
  // 重ね貼り：長い線を優先、覆われていない面がなくなるまで
  const done = new Uint8Array(N*N), take = []; let left = fill.length;
  for (const loose of [false, true]) for (;;) { let best = null, bs = 0; for (const q of cand) { if (q.loose && !loose) continue; let a = 0; for (const i of q.c) if (ink[i] && !done[i]) a++; if (a < 6 || a < q.c.length*.04) continue; const thin = Math.min(1, q.L/q.th/1.3), s = (a - q.out*(loose ? 3 : 8)) * (a/q.c.length + .25) * (q.L+60) / 400 * thin * q.g; if (s > bs) { bs = s; best = q; } } if (!best) break; best.c.forEach(i => { if (ink[i] && !done[i]) { done[i] = 1; left--; } }); take.push(best); }
  // 残った欠け：囲む長方形で埋める
  const seenC = new Uint8Array(N*N); for (let i = 0; i < N*N; i++) { if (!ink[i] || done[i] || seenC[i]) continue; const st = [i], m = []; seenC[i] = 1; while (st.length) { const c = st.pop(), x = c % N, y = (c-x)/N; m.push([x, y]); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([p, q]) => { const X = x+p, Y = y+q, n = Y*N+X; if (X >= 0 && X < N && Y >= 0 && Y < N && ink[n] && !done[n] && !seenC[n]) { seenC[n] = 1; st.push(n); } }); }
    if (m.length < 5) continue; const x = m.map(v => v[0]), y = m.map(v => v[1]), near = (k, v) => { let q = v, d = 11; ks[k].forEach(z => { if (Math.abs(z-v) < d) { d = Math.abs(z-v); q = z; } }); return q; }, x0 = near(0, Math.min(...x)*G), x1 = near(0, (Math.max(...x)+1)*G), y0 = near(1, Math.min(...y)*G), y1 = near(1, (Math.max(...y)+1)*G); if (Math.min(x1-x0, y1-y0) < 18) continue;
    const up = y1-y0 >= x1-x0, bar = up ? [1, (x0+x1)/2, y0, y1, (x1-x0)/V0] : [0, (y0+y1)/2, x0, x1, (y1-y0)/H0], c = cells([quad(bar)]); if (c.filter(i => !ink[i]).length <= c.length*.12) { take.push({ bar, c }); c.forEach(i => { done[i] = 1; }); } }
  for (let k = take.length-1; k >= 0; k--) { const o = new Uint8Array(N*N); take.forEach((r, i) => { if (i !== k) r.c.forEach(c => { o[c] = 1; }); }); const lone = take[k].c.filter(c => ink[c] && !o[c]).length; if (lone < 5) take.splice(k, 1); }
  const fine = refine(P, take.map(q => q.bar)); take.length = 0; fine.forEach(bar => take.push({ bar, c: cells([quad(bar)]) }));
  const u = new Uint8Array(N*N); take.forEach(q => q.c.forEach(i => { u[i] = 1; })); let and = 0, or = 0; for (let i = 0; i < N*N; i++) { and += u[i] & ink[i]; or += u[i] | ink[i]; }
  return { bars: take.map(({ bar: b }) => b[0] === 2 ? [2, ...b.slice(1, 5).map(Math.round), +b[5].toFixed(2), ...(b[6] ? [1] : [])] : [b[0], ...b.slice(1, 4).map(Math.round), +b[4].toFixed(2)]), iou: and/or };
}
// ---- 仕上げ：元の輪郭との差が減る方向へ、線の端と両側の辺を寄せる ----
const TI = p => { const q = p.map(v => ({ X: Math.round(v[0]*32), Y: Math.round(v[1]*32) })); return q; }, sum = r => r.reduce((s, p) => s + C.Clipper.Area(p), 0)/1024;
const cut = (t, A, B) => { const c = new C.Clipper(), r = new C.Paths(); c.AddPaths(A, 0, true); if (B) c.AddPaths(B, 1, true); c.Execute(t, r, 1, 1); return r; };
const slim = (P, d) => { const o = new C.ClipperOffset(4, 8), r = new C.Paths(); o.AddPaths(P, C.JoinType.jtMiter, C.EndType.etClosedPolygon); o.Execute(r, d*32); return r; };
const fixed = b => b[0] === 2 ? [2, ...b.slice(1, 5).map(Math.round), +b[5].toFixed(2), b[6] || 0] : [b[0], ...b.slice(1, 4).map(Math.round), +b[4].toFixed(2)];
function refine(P, bars) {
  const A = cut(1, P.map(TI)), qd = b => { const p = TI(quad(b)); return C.Clipper.Area(p) < 0 ? p.reverse() : p; }, ks = [0, 1].map(k => [...new Set(P.flat().map(p => p[k]))]);
  const gap = L => { const B = cut(1, L.map(qd)); return [cut(2, B, A), cut(2, A, B)]; }, cost = L => { const [x, y] = gap(L); return sum(x) + sum(y); };
  let L = bars.map(b => b.slice()), best = cost(L);
  // 欠けを含み、輪郭の内側にちょうど収まる縦横の線を足す
  const fill = last => { for (let n = 0; n < 6; n++) { let top = null, tc = best - 60;
    slim(cut(2, A, cut(1, L.map(qd))), -1.5).filter(p => C.Clipper.Area(p)/1024 > 40).forEach(p => { const x = p.map(v => v.X/32), y = p.map(v => v.Y/32), c = [Math.min(...x)+1, Math.min(...y)+1, Math.max(...x)-1, Math.max(...y)-1], ok = r => Math.abs(sum(cut(2, [TI([[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]])], A))) < 12 + (r[2]-r[0])*(r[3]-r[1])*.004; if (!ok(c)) return;
      [[0, 2, 1, 3], [1, 3, 0, 2]].forEach(od => { const r = c.slice(); od.forEach(e => { const k = e % 2, s = e < 2 ? -1 : 1; ks[k].filter(z => s*(z-r[e]) > 0).sort((a, b) => s*(a-b)).every(z => { const t = r.slice(); t[e] = z; if (!ok(t)) return false; r[e] = z; return true; }); });
        const rs = [r]; L.forEach(o => { if (o[0] === 2) return; const k = 1-o[0], t = (o[0] ? V0 : H0)*o[4]/2, u = r.slice(); u[k] = Math.min(o[1]-t, c[k]-1); u[k+2] = Math.max(o[1]+t, c[k+2]+1); if (u[k+2]-u[k] < t*2+36 && u[k] >= r[k]-1 && u[k+2] <= r[k+2]+1 && o[2] < r[1-k]+20 && o[3] > r[3-k]-20) rs.push(u); }); // 隣の線を欠けの分だけ広げた形も試す
        rs.forEach(r => { const w = r[2]-r[0], h = r[3]-r[1]; [1, 0].forEach(d => { const t = d ? w : h, l = d ? h : w; if (l < 30 || t < (d ? 60 : 30) || t > (d ? 240 : 135) || l < t*.45) return; const b = fixed([d, d ? (r[0]+r[2])/2 : (r[1]+r[3])/2, r[d], r[d+2], t/(d ? V0 : H0)]), qb = [qd(b)], v = cost([...L, b]) - Math.min(l, 400)/20, par = L.filter(o => o[0] === d || o[0] === 2 && (Math.abs(o[4]-o[2]) > Math.abs(o[3]-o[1])) === !!d).map(o => [o[0], sum(cut(0, qb, [qd(o)])), (o[0] === 2 ? o[5] : o[4])*(d ? V0 : H0)*(b[3]-b[2])]); if ((!last || C.Clipper.Area(p)/1024 < 200 || sum(slim([p], -1.5)) < 60) && (par.some(o => o[0] === 2 && o[1] > sum(qb)*.55) || par.filter(o => o[1] > o[2]*.7).length > 1)) return; /* 細くしたとき二重線になる */ if (r !== rs[0] && !L.some(o => o[0] === d && Math.abs(o[1]-b[1]) < 20 && o[2] < b[2]+20 && o[3] > b[3]-20)) return; if (Math.min(c[2]-c[0], c[3]-c[1]) < 6 && L.some(o => o[0] === d && Math.abs(o[1]-b[1]) < 16 && o[2] < b[2]+12 && o[3] > b[3]-12)) return; if (v < tc) { tc = v; top = b; } }); }); }); });
    if (!top) return; L.push(top); best = cost(L); } };
  // 片側だけ傾きが消えた点：傾いた短い線に置き換え、重なる縦線は点の根元まで縮める
  const spanY = t => { const xs = []; A.forEach(c => c.forEach((a, i) => { const b = c[(i+1) % c.length]; if ((a.Y <= t*32) !== (b.Y <= t*32)) xs.push((a.X + (t*32-a.Y)/(b.Y-a.Y)*(b.X-a.X))/32); })); xs.sort((a, b) => a-b); return xs.reduce((o, x, i) => { if (i % 2) o.push([xs[i-1], x]); return o; }, []); };
  const dots = () => gap(L).flatMap(r => slim(r, -1.2)).filter(p => Math.abs(C.Clipper.Area(p))/1024 > 40).forEach(p => { const x = p.map(v => v.X/32), m = (Math.min(...x)+Math.max(...x))/2, y = p.map(v => v.Y/32), near = v => ks[1].reduce((a, z) => Math.abs(z-v) < Math.abs(a-v) ? z : a), lo = near(Math.min(...y)), hi = near(Math.max(...y)); if (hi-lo < 25 || hi-lo > 170) return;
    const at = t => spanY(t).filter(s => s[0]-22 < m && s[1]+22 > m).sort((a, b) => (b[1]-b[0])-(a[1]-a[0]))[0], a = at(lo+2), b = at(hi-2); if (!a || !b || Math.abs((a[1]-a[0])-(b[1]-b[0])) > 40 || b[1]-b[0] > 240 || b[1]-b[0] < 50) return; const ca = (a[0]+a[1])/2, cb = (b[0]+b[1])/2, k = (cb-ca)/(hi-lo-4); if (Math.abs(k) < .03 || Math.abs(k) > 1.2) return;
    const up = spanY(hi+4).some(s => s[0] < cb && s[1] > cb), dn = spanY(lo-4).some(s => s[0] < ca && s[1] > ca), y0 = lo-(dn ? 24 : 0), y1 = hi+(up ? 24 : 0), s2 = 1/(1+k*k), wd = (a[1]-a[0]+b[1]-b[0])/2*Math.sqrt(s2)/(H0*(1-s2)+V0*s2), bar = fixed([2, ca+k*(y0-lo-2), y0, ca+k*(y1-lo-2), y1, wd, 0]); if (Math.abs(bar[4]-bar[2]) < Math.abs(bar[3]-bar[1])*.7) return;
    let T = [...L, bar]; T.forEach((q, i) => { if (q === bar) return; if (q[0] === 1 && Math.abs(q[1]-(ca+cb)/2) < 60) [[3, hi, lo], [2, lo, hi]].forEach(([e, from, to]) => { if (Math.abs(T[i][e]-from) < 6 && (e === 3 ? to-T[i][2] : T[i][3]-to) > 20) { const c = T[i].slice(); c[e] = to; T[i] = c; } }); });
    T = T.filter(q => q === bar || !(q[0] && Math.max(q[0] === 2 ? Math.abs(q[4]-q[2]) : 0, q[0] === 1 ? q[3]-q[2] : 0) < hi-lo+30 && Math.abs((q[0] === 1 ? q[2]+q[3] : q[2]+q[4])/2-(lo+hi)/2) < 25 && Math.abs((q[0] === 1 ? q[1] : (q[1]+q[3])/2)-(ca+cb)/2) < 40)); const c = cost(T); if (c < best - 60) { L = T; best = c; } });
  const tune = (gain, area) => { for (let pass = 0; pass < 4; pass++) {
    const spots = gap(L).flatMap(r => slim(r, -1.2)).filter(p => Math.abs(C.Clipper.Area(p))/1024 > area).map(p => { const x = p.map(v => v.X/32), y = p.map(v => v.Y/32); return [Math.min(...x)-14, Math.min(...y)-14, Math.max(...x)+14, Math.max(...y)+14]; }); if (!spots.length) break; const was = best;
    L.forEach((_, i) => { const p = quad(L[i]), bx = [Math.min(...p.map(v => v[0])), Math.min(...p.map(v => v[1])), Math.max(...p.map(v => v[0])), Math.max(...p.map(v => v[1]))]; if (!spots.some(s => s[0] < bx[2] && s[2] > bx[0] && s[1] < bx[3] && s[3] > bx[1])) return;
      const go = b => { const f = fixed(b); if (f[0] === 2 ? f[5] < .2 || hyp(f[3]-f[1], f[4]-f[2]) < 20 || quad(f).some(p => p[0] < LO[0]-12 || p[0] > HI[0]+12 || p[1] < LO[1]-12 || p[1] > HI[1]+12) : f[4] < .15 || f[3]-f[2] < 20) return false; const T = L.slice(); T[i] = f; const c = cost(T); if (c < best - gain) { best = c; L = T; return true; } return false; };
      if (L[i][0] !== 2) { const d = L[i][0], W = d ? V0 : H0, near = (k, v) => ks[k].filter(z => Math.abs(z-v) > .6 && Math.abs(z-v) < 45); // 縦横：4辺を輪郭の座標へ
        [2, 3].forEach(e => near(d, L[i][e]).forEach(z => { const b = L[i].slice(); b[e] = z; go(b); }));
        [-1, 1].forEach(s => near(1-d, L[i][1] + s*W*L[i][4]/2).forEach(z => { const b = L[i].slice(), o = b[1] - s*W*b[4]/2; if (s*(z-o) < 20) return; b[1] = (z+o)/2; b[4] = Math.abs(z-o)/W; go(b); })); return; }
      for (const st of [16, 8, 4, 2, 1]) for (let n = 0, hit = true; hit && n < 6; n++) { hit = false; const [, x0, y0, x1, y1] = L[i], l = hyp(x1-x0, y1-y0), u = [(x1-x0)/l*st, (y1-y0)/l*st], flat = Math.abs(x1-x0) > Math.abs(y1-y0), o = flat ? [0, st] : [st, 0];
        [[1, u], [3, u], [1, o], [3, o], [0, o]].forEach(([e, v]) => [1, -1].forEach(s => { const b = L[i].slice(); (e ? [e] : [1, 3]).forEach(j => { b[j] += v[0]*s; b[j+1] += v[1]*s; }); if (go(b)) hit = true; }));
        [1, -1].forEach(s => { const b = L[i].slice(); b[5] += s*st/150; if (go(b)) hit = true; [1, -1].forEach(t => { const c = b.slice(); [1, 3].forEach(j => { c[j] += o[0]*t/2; c[j+1] += o[1]*t/2; }); if (go(c)) hit = true; }); }); } });
    if (was - best < 20) break; } };
  dots(); fill(); tune(8, 12); dots(); fill(); tune(8, 12);
  dots(); fill(true);
  // 差が残る字：近くの線を1本ずつ外して合わせ直し、良くなれば採用
  const rest = () => gap(L).flatMap(r => slim(r, -1.2)).filter(p => Math.abs(C.Clipper.Area(p))/1024 > 45).map(p => { const x = p.map(v => v.X/32), y = p.map(v => v.Y/32); return [Math.min(...x)-6, Math.min(...y)-6, Math.max(...x)+6, Math.max(...y)+6]; });
  if (rest().length) { tune(1.5, 6); for (const s of rest().slice(0, 4)) for (let i = L.length-1; i >= 0; i--) { const p = quad(L[i]); if (Math.min(...p.map(v => v[0])) > s[2] || Math.max(...p.map(v => v[0])) < s[0] || Math.min(...p.map(v => v[1])) > s[3] || Math.max(...p.map(v => v[1])) < s[1]) continue; const L0 = L, b0 = best; L = L.filter((_, k) => k !== i); best = cost(L); if (best > b0 + 9000) { L = L0; best = b0; continue; } tune(1.5, 6); fill(); if (best > b0 - 25) { L = L0; best = b0; } } }
  // 先端がわずかに届いていない斜め線を、隣の線の中まで延ばす
  if (rest().length) L.forEach((b, i) => { if (b[0] !== 2) return; [1, 3].forEach(e => [30, 45, 60].forEach(d => { const b = L[i], o = 4-e, l = hyp(b[e]-b[o], b[e+1]-b[o+1]), c = fixed(b.map((v, j) => j === e || j === e+1 ? v + (v-b[j-e+o])/l*d : v)), T = L.map((q, k) => k === i ? c : q), v = cost(T); if (v < best - 15) { best = v; L = T; } })); });
  for (let i = L.length-1; i >= 0; i--) { const T = L.filter((_, k) => k !== i), c = cost(T); if (c <= best + 6) { L = T; best = c; } } // なくても形が変わらない線を外す
  return L;
}
// 個別の補正：[元の線（追加だけなら null）, 新しい線（削除だけなら null）]
const TOUCH = {
  舞: [[null, [1, 802, 470, 908, .83]]], 審: [[null, [1, 485, 400, 764, 1.01]]], 籾: [[[2, 132, 153, 224, 495, .95], [2, 129, 153, 235, 553, .91]]],
  祈: [[[2, 128, 274, 352, 833, .92], [2, 128, 274, 354, 838, .92]]], 狼: [[[2, 237, 580, 183, 950, .89], [2, 234, 600, 183, 950, .89]]],
  狩: [[[2, 264, 547, 208, 950, .9], [2, 258, 590, 208, 950, .9]]],
  // 二重の線を1本に統合（細い案での崩れ防止）
  阻: [[[2, 364, 164, 256, 947, .38]], [[2, 267, 280, 360, 947, .38]], [[2, 285, 164, 228, 583, .38]], [[2, 267, 561, 321, 947, .79]], [[2, 316, 230, 297, 362, .79]], [null, [2, 325, 164, 261, 625, .79]], [null, [2, 265, 548, 321, 947, .79]]],
  陵: [[[2, 256, 164, 340, 950, .38]], [[2, 340, 164, 263, 950, .38]], [[2, 268, 164, 228, 585, .38]], [[2, 228, 560, 269, 950, .38]], [null, [2, 302, 164, 263, 600, .76]], [null, [2, 263, 600, 304, 950, .76]]],
  堕: [[[2, 279, 426, 381, 938, .38]], [[2, 389, 426, 270, 938, .38]], [[2, 291, 680, 339, 938, .8]], [[2, 319, 426, 252, 680, .38]], [null, [2, 332, 509, 293, 675, .78]], [null, [2, 289, 669, 338, 930, .8]]],
  健: [[[2, 291, 50, 447, 929, .39]], [[2, 372, 50, 470, 617, .38]], [[2, 297, 527, 371, 929, .38]], [[2, 304, 50, 401, 617, .5]], [[1, 374, 527, 929, .58]], [null, [2, 331, 50, 430, 617, .8]], [null, [2, 338, 527, 408, 929, .8]]],
  建: [[[2, 99, 50, 247, 929, .54]], [[2, 95, 527, 168, 921, .45]], [[2, 176, 50, 274, 617, .5]], [null, [2, 136, 50, 232, 617, .93]], [null, [2, 140, 527, 213, 929, .92]]],
  契: [[[2, 168, 50, 493, 398, 1.09]], [[2, 820, 50, 487, 410, 1.2]], [[2, 120, 50, 511, 469, .8]], [[2, 278, 91, 603, 439, .4, 1]], [[1, 427, 255, 469, .5]], [null, [2, 160, 50, 496, 410, 1.2]], [null, [2, 820, 50, 485, 412, 1.2]], [null, [1, 491, 365, 469, 1.18]]],
  猛: [[[1, 692, 464, 944, .51]], [[2, 530, 465, 878, 947, .38]], [[2, 557, 612, 684, 789, 1.1, 1]], [[1, 755, 810, 863, .16]], [[2, 645, 728, 698, 802, 1.15]], [[0, 516, 557, 740, 1.09]], [null, [2, 621, 693, 802, 947, 1.16]], [null, [1, 648, 464, 740, .97]], [null, [0, 518, 492, 740, .57]]],
  矛: [[[2, 185, 137, 737, 950, .52]], [[2, 88, 137, 449, 663, .5]], [[2, 523, 497, 278, 805, 1.03]], [[2, 489, 497, 792, 950, 1.12]], [null, [2, 137, 137, 514, 686, 1.01]], [null, [2, 593, 652, 792, 950, 1.12]], [null, [2, 486, 544, 278, 805, 1.03]]],
  茅: [[[2, 469, 374, 791, 740, 1.09]], [[2, 497, 374, 263, 620, 1]], [null, [2, 590, 511, 791, 740, 1.09]], [null, [2, 427, 448, 263, 620, 1]]],
  呑: [[[2, 127, 414, 596, 839, 1.13, 1]], [[2, 430, 791, 837, 433, 1.03, 1]], [[2, 79, 440, 631, 940, .38]], [[2, 901, 440, 361, 933, .38]], [null, [2, 156, 440, 504, 756, 1.13]], [null, [2, 834, 440, 466, 764, 1.08]]],
  麗: [[[1, 669, 50, 651, .59]], [[1, 408, 62, 651, .63]], [[1, 465, 320, 675, .44]], [[1, 591, 320, 675, .23]], [[1, 728, 50, 399, .43]], [null, [1, 427, 360, 651, .84]], [null, [1, 691, 50, 399, .82]], [null, [1, 647, 360, 651, .82]]],
  裳: [[[2, 837, 50, 508, 422, 1.01]], [[2, 97, 176, 648, 562, .5]], [[1, 176, 472, 950, .35]], [[1, 264, 472, 728, .57]], [[2, 210, 219, 583, 482, .95, 1]], [[2, 271, 788, 245, 950, .5]], [[2, 396, 477, 737, 92, .38, 1]], [[2, 186, 788, 161, 950, .38]], [[0, 193, 160, 210, .36]], [null, [2, 837, 50, 491, 440, 1.01]], [null, [2, 148, 176, 477, 408, .96]], [null, [1, 230, 562, 728, .92]], [null, [2, 228, 836, 208, 950, .88]]],
  込: [[[2, 401, 278, 630, 746, .95]], [[2, 877, 278, 552, 950, .65]], [[1, 626, 544, 950, 1.01]], [[2, 799, 278, 566, 728, .38]], [null, [2, 401, 278, 631, 748, .95]], [null, [2, 849, 278, 626, 737, .95]], [null, [1, 626, 542, 872, 1.01]]],
  懐: [[[1, 690, 270, 950, .41]], [[2, 856, 50, 636, 455, .87]], [[1, 588, 344, 950, .33]], [[2, 416, 212, 599, 434, .89]], [[2, 761, 160, 891, 382, .54]], [[2, 401, 164, 759, 600, .65, 1]], [[0, 664, 729, 759, .28]], [null, [1, 690, 389, 767, .41]], [null, [1, 588, 389, 767, .33]], [null, [2, 856, 50, 676, 381, .87]], [null, [2, 413, 212, 574, 407, .86]], [null, [2, 797, 226, 874, 359, .57]], [null, [1, 744, 572, 677, .16]]],
  壊: [[[1, 686, 280, 950, .45]], [[2, 846, 50, 651, 434, .88]], [[1, 581, 344, 950, .34]], [[2, 750, 167, 892, 375, .54]], [[2, 394, 183, 756, 577, .65, 1]], [[2, 413, 230, 603, 434, .88]], [null, [1, 686, 389, 767, .45]], [null, [1, 581, 389, 767, .34]], [null, [1, 648, 344, 527, .76]], [null, [2, 846, 50, 660, 417, .88]], [null, [2, 413, 230, 561, 389, .88]], [null, [2, 756, 174, 897, 382, .53]]],
  憂: [[[1, 273, 485, 950, .14]], [[1, 243, 551, 585, .17]], [[1, 250, 651, 681, .1]], [null, [1, 194, 485, 849, .97]]],
  鹿: [[[1, 408, 65, 914, .71]], [[1, 674, 50, 914, .61]], [[1, 592, 464, 950, .25]], [[1, 468, 464, 950, .38]], [null, [1, 422, 464, 914, .86]], [null, [1, 650, 464, 914, .86]]],
  響: [[[2, 820, 560, 880, 950, .38]], [[2, 553, 418, 519, 644, .38]], [[0, 402, 175, 362, 1.82]], [[0, 402, 616, 804, 1.82]], [[2, 812, 736, 844, 950, .46]], [[2, 860, 560, 826, 764, .6]], [[2, 581, 522, 562, 644, .38]], [null, [2, 855, 587, 821, 798, .6]], [null, [2, 835, 798, 859, 950, .61]], [null, [1, 268, 351, 453, .99]], [null, [1, 710, 351, 453, .99]], [null, [2, 560, 522, 540, 644, .61]]],
  脚: [[[2, 442, 107, 478, 950, .5]], [[1, 493, 500, 950, .91]], [[2, 389, 90, 410, 590, .38]], [null, [1, 493, 520, 950, .91]], [null, [2, 422, 120, 440, 540, .72]]],
  纂: [[[2, 150, 320, 358, 551, 1.04]], [[2, 529, 827, 561, 950, .38]], [[2, 193, 277, 445, 551, .18]], [[2, 82, 827, 114, 950, .38]], [[2, 314, 277, 405, 377, .46]], [[2, 174, 827, 206, 950, .5]], [[2, 631, 827, 665, 950, .38]], [null, [2, 148, 320, 361, 551, 1.03]], [null, [2, 135, 872, 155, 950, .81]], [null, [2, 576, 827, 609, 950, .88]]],
  戴: [[[1, 163, 50, 686, .39]], [[2, 119, 50, 259, 454, .5]], [[1, 130, 376, 686, .74]], [[2, 200, 50, 258, 218, .38]], [[1, 267, 134, 686, .16]], [[1, 233, 218, 260, .34]], [[1, 168, 376, 454, .44]], [null, [1, 130, 376, 614, .74]], [null, [2, 153, 50, 212, 214, .87]], [null, [1, 204, 166, 454, .82]]],
};
const touch = (ch, L) => { (TOUCH[ch] || []).forEach(([a, b]) => { const i = a ? L.findIndex(q => q.join() === a.join()) : L.length; if (i < 0) return console.error('補正の対象なし', ch); L.splice(i, a ? 1 : 0, ...(b ? [b] : [])); }); return L; };
const load = () => require(path.resolve(OT)).loadSync(FONT);
function frame(font, L) { const q = [[], [], [], []]; L.forEach(c => { const P = outline(font, c); if (!P) return; const X = P.flat().map(v => v[0]), Y = P.flat().map(v => v[1]); [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)].forEach((v, i) => q[i].push(v)); }); return q.map(v => v.sort((a, b) => a-b)[v.length >> 1]); }
module.exports = { outline, square, strokes, load, frame, quad };

if (require.main === module) {
  self = globalThis; require('vm').runInThisContext(fs.readFileSync(path.join(__dirname, 'charsets.js'), 'utf8')); const { edu, joyo, l1 } = globalThis.Charsets, src = [...new Set('々' + edu + joyo + l1)], part = process.argv[5];
  if (part) { const [i, n] = part.split('/').map(Number), font = load(), F = frame(font, src.filter((_, k) => k % 20 === 0)); process.stdout.write(src.filter((_, k) => k % n === i).map(c => { const P = outline(font, c); return P ? JSON.stringify([c, ...touch(c, strokes(square(P, F)).bars)]) : ''; }).join('\n')); }
  else { const n = Math.min(8, require('os').cpus().length), run = i => new Promise((ok, ng) => require('child_process').execFile(process.execPath, [__filename, CL, OT, FONT, i + '/' + n], { maxBuffer: 1e8 }, (e, o, w) => { if (w) console.error(w.trim()); e ? ng(e) : ok(o.split('\n')); }));
    Promise.all([...Array(n).keys()].map(run)).then(r => { const L = src.map((c, k) => r[k % n][Math.floor(k/n)]), no = src.filter((_, k) => !L[k]); fs.writeFileSync(path.join(__dirname, 'kaku-kanji.json'), '[\n' + L.filter(Boolean).join(',\n') + '\n]\n'); console.log(L.length-no.length, '字', no.length ? '未収録：' + no.join('') : ''); }); }
}
