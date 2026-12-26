// 漢字の骨格（KanjiVG 由来）を縦線・横線だけに組み直す。実行：node kanji-gen.js <clipper.js の場所>
// 出力：kaku-kanji.json。1字 = 線の並び [向き(0：横 1：縦), 中心, 始端, 終端, 太さの倍率]、y は上向き
const path = require('path'), fs = require('fs');
global.ClipperLib = require(path.resolve(process.argv[2] || 'clipper-lib'));
const E = require('./engine.js'), V0 = 190, H0 = 95, LO = [40, 50], HI = [940, 950];
const hyp = Math.hypot;

// 1画 → 縦横だけの折れ線（頂点の列）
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
      if (m > L*.2 && m > 60) { const c1 = [x0, y1], c2 = [x1, y0], M = q[k], c = hyp(c1[0]-M[0], c1[1]-M[1]) < hyp(c2[0]-M[0], c2[1]-M[1]) ? c1 : c2; if (Math.min(ax, ay) > 70) { go(...c); go(x1, y1); return; } }
    }
    const dot = secs.length === 1 && total < 235;
    if (dot) { if (ay >= ax*.8) { const x = (x0+x1)/2; out[out.length-1] = [x, y0]; go(x, y1); } else { const y = (y0+y1)/2; out[out.length-1] = [x0, y]; go(x1, y); } return; }
    if (ay < ax*.42) { const y = first ? (s.a ? y0 : (y0+y1)/2) : y0; if (first) out[out.length-1] = [x0, y]; go(x1, y); return; }
    if (ax < ay*.36) { const x = first && last ? (s.a ? x0 : x0 + dx*.45) : first ? x1 : x0; if (first) out[out.length-1] = [x, y0]; go(x, y1); return; }
    const yc = dy > 0 ? crossY(q, others) : null;
    if (yc !== null && yc > y0 + 70 && yc < y1 - 70) { go(x0, yc); go(x1, yc); go(x1, y1); return; }
    if (first && s.a) { const y = y0 + dy*.3; if (dy > 0) { out[out.length-1] = [x0, y]; go(x1, y); go(x1, y1); } else { go(x0, y1); go(x1, y1); } return; } // 他の線から出る足
    if (dy < 0) { go(x0, y1); go(x1, y1); return; }
    const y = y0 + dy*(t === '㇏' ? .45 : .5); go(x0, y); go(x1, y); go(x1, y1);
  };
  secs.forEach((q, i) => run(q, !i, i === secs.length-1));
  return out;
}

// 自動変換では読みにくい字は手で設計（y は上向き）
const LEG = (h, b = 50) => [[0, h, 40, 940], [1, 135, b, h+48], [1, 845, b, h+48]];
const FIX = {
  '人': [[1, 490, 500, 950], ...LEG(547)], '入': [[0, 902, 100, 585], [1, 490, 420, 950], ...LEG(467)],
  '八': [[1, 235, 50, 760], [0, 97, 40, 330], [0, 902, 520, 795], [1, 700, 50, 950], [0, 97, 605, 940]],
  '大': [[0, 720, 40, 940], [1, 490, 420, 950], ...LEG(467)], '犬': [[0, 680, 40, 940], [1, 490, 400, 950], [1, 845, 800, 950], ...LEG(437)], '太': [[0, 720, 40, 940], [1, 490, 420, 950], ...LEG(467), [1, 490, 50, 270]],
  '天': [[0, 902, 100, 880], [0, 690, 40, 940], [1, 490, 420, 950], ...LEG(467)], '夫': [[0, 800, 100, 880], [0, 620, 40, 940], [1, 490, 380, 950], ...LEG(430)],
  '火': [[1, 490, 440, 950], [1, 135, 640, 860], [1, 845, 640, 860], ...LEG(487)], '小': [[1, 490, 50, 950], [0, 97, 300, 585], [1, 135, 230, 680], [1, 845, 230, 680]],
  '女': [[0, 660, 40, 940], [1, 320, 260, 950], [0, 307, 225, 940], [1, 845, 50, 355], [1, 600, 50, 708], [0, 97, 40, 695]],
  '文': [[0, 760, 40, 940], [1, 490, 712, 950], [1, 265, 370, 808], [1, 715, 370, 808], ...LEG(417)],
  '冬': [[1, 255, 690, 950, .9], [0, 830, 170, 750], [1, 664, 555, 877, .9], [0, 555, 40, 940], [1, 135, 370, 602], [1, 845, 370, 602], [0, 330, 330, 650], [0, 110, 230, 750]],
  '夜': [[0, 815, 40, 940, .8], [1, 490, 815, 950, .8], [1, 230, 50, 720, .6], [0, 610, 40, 230, .8], [1, 90, 440, 648, .5], [1, 480, 400, 720, .6], [0, 610, 480, 940, .8], [1, 883, 290, 648, .6], [0, 445, 610, 760, .8], [0, 290, 423, 940, .8], [1, 680, 88, 290, .6], [0, 88, 380, 737, .8]],
  '東': [[0, 815, 40, 940, .75], [1, 490, 50, 950, .9], [1, 220, 379, 721, .8], [1, 760, 379, 721, .8], [0, 685, 144, 836, .75], [0, 550, 144, 836, .75], [0, 415, 144, 836, .75], [0, 270, 40, 940, .75], [1, 125, 50, 306, .9], [1, 855, 50, 306, .9]],
  '愛': [[0, 915, 100, 880, .75], [1, 190, 775, 840, .6], [1, 490, 775, 840, .6], [1, 790, 775, 840, .6], [0, 700, 40, 940, .75], [1, 90, 570, 735, .5], [1, 890, 570, 735, .5], [1, 240, 440, 560, .5], [1, 420, 440, 620, .5], [0, 473, 372, 640, .7], [1, 745, 480, 600, .5], [0, 350, 243, 782, .7], [1, 300, 83, 383, .6], [0, 215, 300, 782, .7], [1, 725, 83, 383, .6], [0, 83, 40, 357, .7], [0, 83, 668, 940, .7]],
  '失': [[1, 235, 712, 950, .8], [0, 760, 159, 880], [1, 490, 370, 950], [0, 580, 40, 940], ...LEG(400)],
  '矢': [[1, 235, 780, 950, .9], [0, 800, 150, 880], [1, 490, 390, 800], [0, 600, 40, 940], ...LEG(420)],
  '欠': [[1, 235, 640, 950, .9], [0, 810, 235, 940], [1, 845, 640, 857], [1, 490, 380, 700], ...LEG(400)]
};
function make(ch, raw) {
  if (FIX[ch]) return FIX[ch].map(b => b.length < 5 ? [...b, 1] : b);
  const sk = E.skeleton(ch, raw, 1), n = sk.length, bars = [], diag = [];
  sk.forEach(s => { let k = 0; s.p.forEach((v, i) => { if (i && (v[2] || i === s.p.length-1)) { const q = s.p.slice(k, i+1); if (slope(q[0], v) && hyp(q[0][0]-v[0], q[0][1]-v[1]) > 200) diag.push({ s, q }); k = i; } }); });
  // 折れ線 → 線。bar = {d, c, e:[始, 終], at:[接続先, 接続先]}
  sk.forEach(s => { const q = ortho(s, n, diag.filter(d => d.s !== s).map(d => d.q)), leg = '㇒㇏㇇'.includes(s.t) && s.t; let prev = null; for (let i = 0; i < q.length-1; i++) { const a = q[i], b = q[i+1], d = Math.abs(a[0]-b[0]) < Math.abs(a[1]-b[1]) ? 1 : 0, k = d ? 1 : 0; const u = { d, c: a[1-k], e: [a[k], b[k]], at: [null, null], leg: leg && !d && i > 0 || leg && !d && q.length > 2 }; if (prev && prev.d !== d) { u.at[0] = prev; prev.at[1] = u; } if (u.e[0] > u.e[1]) { u.e.reverse(); u.at.reverse(); u.rev = 1; } if (prev && prev.rev && prev.d !== d) { /* 反転済みの接続を直す */ if (prev.at[1] === u) { prev.at[1] = prev.keep || null; prev.at[0] = u; } } u.keep = u.rev ? u.at[1] : u.at[0]; if (u.rev) { u.keep = null; } bars.push(u); prev = u; } });
  bars.forEach(b => { // 接続先を位置から付け直す
    [0, 1].forEach(k => { if (b.at[k] && Math.abs(b.at[k].c - b.e[k]) > 2) b.at[k] = null; if (b.at[k]) return; let best = 62; bars.forEach(o => { if (o.d === b.d || o.e[0] - 45 > b.c || o.e[1] + 45 < b.c) return; const g = Math.abs(o.c - b.e[k]); if (g < best) { best = g; b.at[k] = o; } }); }); });
  const ov = (a, b, pad = 0) => Math.min(a.e[1], b.e[1]) - Math.max(a.e[0], b.e[0]) + pad;
  // 高さ・位置のほぼ同じ線をそろえる
  const par = new Map(bars.map(b => [b, b])), find = b => { while (par.get(b) !== b) b = par.get(b); return b; };
  const pairs = []; bars.forEach((a, i) => bars.forEach((b, j) => { if (j <= i || a.d !== b.d) return; const g = Math.abs(a.c-b.c), o = ov(a, b), s = Math.min(a.e[1]-a.e[0], b.e[1]-b.e[0]); if (g < 30 || (g < 85 && o < s*.3 && o > -260) || (a.leg && b.leg && g < 150 && o < 60 && o > -120)) pairs.push([g, a, b]); }));
  pairs.sort((a, b) => a[0]-b[0]).forEach(([, a, b]) => { const x = find(a), y = find(b); if (x === y) return; const X = bars.filter(q => find(q) === x), Y = bars.filter(q => find(q) === y); if (X.some(p => Y.some(q => Math.abs(p.c-q.c) > (p.leg && q.leg ? 150 : 95) || (Math.abs(p.c-q.c) > 30 && ov(p, q) > 20)))) return; par.set(x, y); });
  // 変数：軸ごとに [線の中心の組] と [どこにも付かない端]
  const vs = [[], []], id = new Map();
  bars.forEach(b => { const r = find(b); if (!id.has(r)) { const m = bars.filter(q => find(q) === r), o = { ax: b.d ? 0 : 1, m, x: m.reduce((s, q) => s + q.c, 0) / m.length }; id.set(r, o); vs[o.ax].push(o); } b.v = id.get(r); });
  bars.forEach(b => { b.f = [0, 1].map(k => { if (b.at[k]) return null; const o = { ax: b.d ? 1 : 0, end: k, b, x: b.e[k] }; vs[o.ax].push(o); return o; }); });
  // 太さ：重なって並ぶ線のいちばん長い列から決定
  const T = [0, 1].map(ax => { const L = vs[ax].filter(v => v.m).sort((a, b) => a.x-b.x), dp = L.map(() => 1); L.forEach((b, j) => L.slice(0, j).forEach((a, i) => { if (a.m.some(p => b.m.some(q => ov(p, q, 10) > 0))) dp[j] = Math.max(dp[j], dp[i]+1); })); const m = Math.max(1, ...dp); return ax ? Math.min(H0, 900 / (m + (m-1)*.85)) : Math.min(V0, 900 / (m + (m-1)*.62)); });
  const gap = [T[0]*.5, T[1]*.7];
  const box = [0, 1].map(ax => { const all = vs[ax].map(v => v.x); return [Math.min(...all), Math.max(...all)]; });
  [0, 1].forEach(ax => {
    const L = vs[ax], t = T[ax], lo = LO[ax], hi = HI[ax], size = v => v.m ? t/2 : 0;
    // 字面を枠に合わせる。もともと小さい字は控えめに
    const [a, b] = box[ax], w = b-a, one = w < 60, full = w > 520 ? 1 : .55 + w/520*.45, W = (hi-lo)*Math.min(1, full), c0 = 490 + (ax ? 10 : 0), mid = full < 1 ? c0 + ((a+b)/2 - 500)*.6 : c0;
    L.forEach(v => { if (ax) v.y0 = v.x; v.x = one ? v.x - 5 : (v.x-a)/w*(W-2*size(v)) + mid - W/2 + size(v); });
    const spans = v => v.m ? v.m.map(q => q.e) : [[v.b.c - (v.b.d ? 1 : 1)*T[v.b.d ? 0 : 1]/2, v.b.c + T[v.b.d ? 0 : 1]/2]];
    const cons = []; L.forEach((p, i) => L.forEach((q, j) => { if (i === j || p.x > q.x || (p.x === q.x && i > j)) return;
      const touch = spans(p).some(a => spans(q).some(b => Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > (p.m && q.m ? -12 : -5))); if (!touch) return;
      if (p.m && q.m) cons.push([p, q, t + gap[ax]]);
      else if (p.m && q.end === 0 && !p.m.some(m => m.at.includes(q.b))) cons.push([p, q, t/2 + gap[ax]*.8]);
      else if (q.m && p.end === 1) cons.push([p, q, t/2 + gap[ax]*.8]);
      else if (!p.m && !q.m && p.end === 1 && q.end === 0) cons.push([p, q, gap[ax]*.9]);
    }));
    bars.forEach(b => { const k = b.d ? 1 : 0; if (k !== ax) return; const P = [0, 1].map(e => b.f[e] || b.at[e].v); if (P[0] !== P[1]) cons.push([P[0], P[1], b.f[0] || b.f[1] ? t*1.1 : t*1.3]); });
    // 突き抜けの長さを残す
    L.forEach(v => { if (v.m || v.end === undefined) return; bars.forEach(o => { if (o.d === v.b.d || o.v.ax !== ax) return; if (o.e[0] > v.b.c + 40 || o.e[1] < v.b.c - 40) return; const inside = v.end ? o.c < v.b.e[1] - 30 && o.c > v.b.e[0] - 5 : o.c > v.b.e[0] + 30 && o.c < v.b.e[1] + 5; if (inside) cons.push(v.end ? [o.v, v, t/2 + gap[ax]*.75] : [v, o.v, t/2 + gap[ax]*.75]); }); });
    for (let it = 0; it < 500; it++) { let mv = 0; for (const [p, q, d] of cons) { const g = q.x - p.x - d; if (g < 0) { p.x += g/2; q.x -= g/2; mv = Math.max(mv, -g); } } L.forEach(v => { const s = size(v), n = Math.max(lo+s, Math.min(hi-s, v.x)); mv = Math.max(mv, Math.abs(n-v.x)); v.x = n; }); if (mv < .4) break; }
  });
  const res = bars.map(b => { const ax = b.d ? 1 : 0, t = T[ax]; const e = [0, 1].map(k => b.f[k] ? b.f[k].x : b.at[k].v.x + (k ? t/2 : -t/2)); return [b.d, b.v.x, Math.min(...e), Math.max(...e), T[1-ax]]; });
  // y を上向きへ、丸め、完全に重なる線の整理
  const R = Math.round, o = res.map(([d, c, a, b, t]) => d ? [1, R(c), R(1000-b), R(1000-a), +(t/V0).toFixed(2)] : [0, R(1000-c), R(a), R(b), +(t/H0).toFixed(2)]).filter(b => b[3]-b[2] > 12);
  return o.filter((b, i) => !o.some((q, j) => j !== i && q[0] === b[0] && Math.abs(q[1]-b[1]) < 3 && q[2] <= b[2] && q[3] >= b[3] && (q[2] < b[2] || q[3] > b[3] || j < i)));
}
module.exports = { make };
if (require.main === module) {
  const src = JSON.parse(fs.readFileSync(path.join(__dirname, 'base1.json'), 'utf8')), L = [];
  for (const [c, ...raw] of src) if (/[\u4e00-\u9fff々]/.test(c)) L.push(JSON.stringify([c, ...make(c, raw)]));
  fs.writeFileSync(path.join(__dirname, 'kaku-kanji.json'), '[\n' + L.join(',\n') + '\n]\n'); console.log(L.length, '字');
}
