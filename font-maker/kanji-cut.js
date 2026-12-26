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
  const u = new Uint8Array(N*N); take.forEach(q => q.c.forEach(i => { u[i] = 1; })); let and = 0, or = 0; for (let i = 0; i < N*N; i++) { and += u[i] & ink[i]; or += u[i] | ink[i]; }
  return { bars: take.map(({ bar: b }) => b[0] === 2 ? [2, ...b.slice(1, 5).map(Math.round), +b[5].toFixed(2), ...(b[6] ? [1] : [])] : [b[0], ...b.slice(1, 4).map(Math.round), +b[4].toFixed(2)]), iou: and/or };
}
const load = () => require(path.resolve(OT)).loadSync(FONT);
function frame(font, L) { const q = [[], [], [], []]; L.forEach(c => { const P = outline(font, c); if (!P) return; const X = P.flat().map(v => v[0]), Y = P.flat().map(v => v[1]); [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)].forEach((v, i) => q[i].push(v)); }); return q.map(v => v.sort((a, b) => a-b)[v.length >> 1]); }
module.exports = { outline, square, strokes, load, frame, quad };

if (require.main === module) {
  self = globalThis; require('vm').runInThisContext(fs.readFileSync(path.join(__dirname, 'charsets.js'), 'utf8')); const { edu, joyo, l1 } = globalThis.Charsets, src = [...new Set('々' + edu + joyo + l1)], part = process.argv[5];
  if (part) { const [i, n] = part.split('/').map(Number), font = load(), F = frame(font, src.filter((_, k) => k % 20 === 0)); process.stdout.write(src.filter((_, k) => k % n === i).map(c => { const P = outline(font, c); return P ? JSON.stringify([c, ...strokes(square(P, F)).bars]) : ''; }).join('\n')); }
  else { const n = Math.min(8, require('os').cpus().length), run = i => new Promise((ok, ng) => require('child_process').execFile(process.execPath, [__filename, CL, OT, FONT, i + '/' + n], { maxBuffer: 1e8 }, (e, o) => e ? ng(e) : ok(o.split('\n'))));
    Promise.all([...Array(n).keys()].map(run)).then(r => { const L = src.map((c, k) => r[k % n][Math.floor(k/n)]), no = src.filter((_, k) => !L[k]); fs.writeFileSync(path.join(__dirname, 'kaku-kanji.json'), '[\n' + L.filter(Boolean).join(',\n') + '\n]\n'); console.log(L.length-no.length, '字', no.length ? '未収録：' + no.join('') : ''); }); }
}
