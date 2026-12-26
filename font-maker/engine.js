// 骨格(線の中心)+スタイル設定 から文字の輪郭を作るエンジン。
// 座標は 1000×1000 の仮想ボディ、y は下向き。ベースラインは y=880。
(function (root) {
const C = root.ClipperLib || require('clipper-lib');
const Q = 16; // Clipper に渡す整数化の倍率
const BASE = 880;
const hyp = Math.hypot;
const isHira = c => /[\u3041-\u309f]/.test(c);
const isKata = c => /[\u30a0-\u30ff]/.test(c);
const isLatin = c => c.charCodeAt(0) < 0x250 && c !== '×' && c !== '÷';
const isKanji = c => /[\u3400-\u9fff々〆]/.test(c);
const SMALL = 'ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ';

const DEFAULT = { weight: 74, ratio: .88, taper: .1, uroko: 0, round: 0, thin: 1, form: 1,
  kanji: 100, kana: 100, latin: 100, wide: 100, slant: 0, track: 0, prop: 0 };

// ---- 曲線 ----
function bez(f) { // [x,y, c1x,c1y,c2x,c2y,x,y, ...] → 点列
  const o = [[f[0], f[1]]]; let x = f[0], y = f[1];
  for (let i = 2; i + 5 < f.length; i += 6) {
    const [a, b, c, d, e, g] = f.slice(i, i + 6);
    const n = Math.max(1, Math.ceil((hyp(a - x, b - y) + hyp(c - a, d - b) + hyp(e - c, g - d)) / 10));
    for (let k = 1; k <= n; k++) {
      const t = k / n, u = 1 - t;
      o.push([u*u*u*x + 3*u*u*t*a + 3*u*t*t*c + t*t*t*e, u*u*u*y + 3*u*u*t*b + 3*u*t*t*d + t*t*t*g]);
    }
    x = e; y = g;
  }
  return o;
}
function lens(p) { const l = [0]; for (let i = 1; i < p.length; i++) l.push(l[i-1] + hyp(p[i][0]-p[i-1][0], p[i][1]-p[i-1][1])); return l; }
function resample(p, step) {
  const l = lens(p), L = l[l.length-1], n = Math.max(1, Math.round(L / step)), o = [];
  for (let k = 0, i = 1; k <= n; k++) {
    const s = L * k / n; while (i < p.length - 1 && l[i] < s) i++;
    const t = l[i] > l[i-1] ? Math.min(1, (s - l[i-1]) / (l[i] - l[i-1])) : 0;
    o.push([p[i-1][0] + (p[i][0]-p[i-1][0])*t, p[i-1][1] + (p[i][1]-p[i-1][1])*t]);
  }
  return o;
}
const dir = (a, b) => { const d = hyp(b[0]-a[0], b[1]-a[1]) || 1; return [(b[0]-a[0])/d, (b[1]-a[1])/d]; };
const ang = (u, v) => Math.acos(Math.max(-1, Math.min(1, u[0]*v[0] + u[1]*v[1]))) * 180 / Math.PI;

// 点(スムーズ/角)から自動でハンドルを作る。a→b の制御点2つを返す
function tangent(p, i, closed) {
  const n = p.length, c = p[i];
  if (c[2]) return null;
  if (!closed && (i === 0 || i === n - 1)) return null;
  const a = p[(i - 1 + n) % n], b = p[(i + 1) % n];
  const l1 = hyp(c[0]-a[0], c[1]-a[1]) || 1, l2 = hyp(b[0]-c[0], b[1]-c[1]) || 1;
  const t = [(c[0]-a[0])/l1*l2 + (b[0]-c[0])/l2*l1, (c[1]-a[1])/l1*l2 + (b[1]-c[1])/l2*l1];
  const d = hyp(t[0], t[1]) || 1;
  return [t[0]/d, t[1]/d, l1, l2];
}
function ctrl(p, i, closed) {
  const n = p.length, j = (i + 1) % n, a = p[i], b = p[j], l = hyp(b[0]-a[0], b[1]-a[1]);
  const ta = tangent(p, i, closed), tb = tangent(p, j, closed);
  const ha = ta && Math.min(l, 2 * ta[2]) / 3, hb = tb && Math.min(l, 2 * tb[3]) / 3;
  const c1 = ta && [a[0] + ta[0]*ha, a[1] + ta[1]*ha], c2 = tb && [b[0] - tb[0]*hb, b[1] - tb[1]*hb];
  if (!c1 && !c2) return null;
  return [c1 || [a[0] + (c2[0]-a[0])/2, a[1] + (c2[1]-a[1])/2], c2 || [b[0] + (c1[0]-b[0])/2, b[1] + (c1[1]-b[1])/2]];
}
function flat(p, closed) { // 節点 → 点列(角の印つき)
  const n = p.length, o = [[p[0][0], p[0][1], p[0][2]]];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = p[i], b = p[(i+1) % n], c = ctrl(p, i, closed);
    if (c) { const s = bez([a[0], a[1], ...c[0], ...c[1], b[0], b[1]]); for (let k = 1; k < s.length - 1; k++) o.push(s[k]); }
    o.push([b[0], b[1], b[2]]);
  }
  if (closed) o.pop();
  return o;
}

// ---- 元データ → 整えた骨格 ----
function trim(p) { // 書き始めの小さな「入り」を落とす
  const l = lens(p), L = l[l.length-1]; if (L < 120) return p;
  const at = s => { let i = 0; while (i < p.length - 1 && l[i] < s) i++; return i; };
  const ref = dir(p[at(Math.min(60, L*.25))], p[at(Math.min(120, L*.5))]);
  let i = 0; while (i < p.length - 2 && l[i] < 55 && ang(dir(p[i], p[i+1]), ref) > 16) i++;
  return i ? p.slice(i) : p;
}
function corners(p, wide) {
  const turn = (i, w) => { const a = Math.max(0, i - w), b = Math.min(p.length - 1, i + w); return i - a < 2 || b - i < 2 ? 0 : ang(dir(p[a], p[i]), dir(p[i], p[b])); };
  const t = p.map((_, i) => Math.max(turn(i, 4), wide ? turn(i, 7) - 10 : 0));
  const o = [];
  for (let i = 1; i < p.length - 1; i++) if (t[i] > 48 && t[i] === Math.max(...t.slice(Math.max(0, i - 5), i + 6)) && (!o.length || i - o[o.length-1] > 4)) o.push(i);
  return o;
}
function meet(a, u, b, v) { const d = u[0]*v[1] - u[1]*v[0]; if (Math.abs(d) < .2) return null; const s = ((b[0]-a[0])*v[1] - (b[1]-a[1])*v[0]) / d; return [a[0]+u[0]*s, a[1]+u[1]*s]; }
function near(pt, line) { // 折れ線上の最近点
  let best = [1e9];
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], b = line[i+1], dx = b[0]-a[0], dy = b[1]-a[1], q = dx*dx + dy*dy || 1;
    const t = Math.max(0, Math.min(1, ((pt[0]-a[0])*dx + (pt[1]-a[1])*dy) / q)), x = a[0]+dx*t, y = a[1]+dy*t, d = hyp(pt[0]-x, pt[1]-y);
    if (d < best[0]) best = [d, x, y, i];
  }
  return best;
}
// 漢字の大きさと中心をそろえる
function fill(ps) {
  const a = [0, 1].map(k => { let lo = 1e9, hi = -1e9; ps.forEach(p => p.forEach(v => { lo = Math.min(lo, v[k]); hi = Math.max(hi, v[k]); })); return [lo, hi]; });
  // 国・図のような囲みは大きく見えるので少し控える
  const side = [a[0][0], a[0][1]].every(x => ps.some(p => { const q = p.filter(v => Math.abs(v[0]-x) < 45), y = q.map(v => v[1]); return q.length && Math.max(...y) - Math.min(...y) > (a[1][1]-a[1][0]) * .7; }));
  const full = side ? [810, 830] : [890, 870], f = a.map(([lo, hi], k) => {
    const w = hi - lo, g = w * 1.17, to = w < 120 ? w : g > 730 ? g + (full[k] - g) * .8 : g, c = (lo + hi) / 2;
    return [to / Math.max(w, 1), c, 500 + (c - 500) * (w < 120 ? 1 : g > 730 ? .1 : .45)];
  });
  return ps.map(p => p.map(v => [f[0][2] + (v[0]-f[0][1])*f[0][0], f[1][2] + (v[1]-f[1][1])*f[1][0]]));
}
function skeleton(ch, raw, form) {
  const kan = isKanji(ch), rigid = form && !isHira(ch), lat = isLatin(ch);
  let ps = raw.map(s => { let p = resample(bez(s.slice(1)), 10); return lat ? p : trim(p); });
  const types = raw.map(s => s[0]), wide = kan;
  if (kan && form) { // 右上がりをまとめて戻す
    const sl = [];
    ps.forEach((p, i) => { if ('㇐㇕㇆㇖㇇'.includes(types[i])) { const q = p.slice(0, (corners(p, wide)[0] || p.length) ), a = q[0], b = q[q.length-1], dx = b[0]-a[0]; if (dx > 120) sl.push([(b[1]-a[1])/dx, dx]); } });
    if (sl.length) { sl.sort((a, b) => a[0]-b[0]); const m = Math.max(-.16, Math.min(.05, sl[sl.length >> 1][0])); ps = ps.map(p => p.map(v => [v[0], v[1] - m*(v[0]-500)])); }
  }
  if (kan) ps = fill(ps);
  const out = ps.map((p, si) => {
    const t = types[si], cs = [0, ...corners(p, wide), p.length - 1], secs = [];
    for (let k = 0; k < cs.length - 1; k++) {
      // 角の丸みを避けて区間の本体だけを見る
      const n = cs[k+1] - cs[k], g = n > 12 ? 4 : n > 6 ? 2 : 0;
      const q = p.slice(cs[k] + (k ? g : 0), cs[k+1] + 1 - (k < cs.length - 2 ? g : 0));
      let a = q[0], b = q[q.length-1]; const L = hyp(b[0]-a[0], b[1]-a[1]), u = dir(a, b);
      const dev = Math.max(...q.map(v => Math.abs((v[0]-a[0])*u[1] - (v[1]-a[1])*u[0])));
      const s = { q, a, b, u, kind: 'c' };
      const slack = t === '㇁' && form === 1 && !k ? .2 : '㇐㇑'.includes(t) && t ? .09 : .045;
      if (rigid && L > lens(q).pop() * .9 && dev < Math.max(9, L * slack)) {
        const flatFoot = t === '㇏' && kan && L > 480 && Math.abs(u[1]) < .42; // しんにょうの底
        const free = '㇒㇏㇔㇀㇃㇓'.includes(t) && t && !flatFoot;
        s.kind = 's';
        if (!free && Math.abs(u[1]) < (flatFoot ? .42 : .21)) { const y = (a[1]+b[1])/2; s.a = [a[0], y]; s.b = [b[0], y]; s.u = [Math.sign(u[0]) || 1, 0]; s.kind = 'h'; }
        else if (!free && Math.abs(u[0]) < ('㇑㇁'.includes(t) && t ? .3 : '㇕㇆'.includes(t) && t && k === 1 ? (kan ? .42 : ch === 'ロ' ? .4 : 0) : .16) && L > 60) { const x = q.map(v => v[0]).sort((m, n) => m-n)[q.length >> 1]; s.a = [x, a[1]]; s.b = [x, b[1]]; s.u = [0, Math.sign(u[1]) || 1]; s.kind = 'v'; }
      }
      secs.push(s);
    }
    if (kan && form === 1 && secs.length > 1 && '㇆㇚㇁'.includes(t) && t) { // ゴシックのはねは短く左へ
      const z = secs[secs.length-1], y = secs[secs.length-2], L = hyp(z.b[0]-z.a[0], z.b[1]-z.a[1]);
      if (L < 230 && y.kind === 'v') { const b = y.b[1] - 8, x = y.b[0]; Object.assign(z, { kind: 'h', a: [x, b], b: [x - Math.max(70, Math.min(135, L)), b], u: [-1, 0] }); }
    }
    // 角は両側の線の交点に置く
    for (let k = 0; k < secs.length - 1; k++) {
      const A = secs[k], B = secs[k+1], o = p[cs[k+1]];
      const ua = A.kind === 'c' ? dir(A.q[Math.max(0, A.q.length-4)], A.q[A.q.length-1]) : A.u, ub = B.kind === 'c' ? dir(B.q[0], B.q[Math.min(3, B.q.length-1)]) : B.u;
      let m = meet(A.b, ua, B.a, ub); if (!m || hyp(m[0]-o[0], m[1]-o[1]) > 70) m = [A.kind === 'v' ? A.b[0] : B.kind === 'v' ? B.a[0] : o[0], A.kind === 'h' ? A.b[1] : B.kind === 'h' ? B.a[1] : o[1]];
      A.e = m; B.s = m;
    }
    const nodes = [];
    secs.forEach((s, k) => {
      const a = s.s || s.a, b = s.e || s.b;
      if (!k) nodes.push([Math.round(a[0]), Math.round(a[1]), 1]);
      if (s.kind === 'c') {
        const q = [a, ...(s.s ? s.q.slice(1) : s.q.slice(1)), ...(s.e ? [b] : [])];
        const L = lens(q).pop(), r = resample(q, Math.max(48, L / 9));
        for (let i = 1; i < r.length - 1; i++) nodes.push([Math.round(r[i][0]), Math.round(r[i][1]), 0]);
      }
      nodes.push([Math.round(b[0]), Math.round(b[1]), 1]);
    });
    if (!kan && hyp(p[0][0]-p[p.length-1][0], p[0][1]-p[p.length-1][1]) < 30 && lens(p).pop() > 100) { // 丸く閉じた線
      nodes[0][2] = 0; nodes[nodes.length-1] = nodes[0].slice(); return { k: 's', t, p: nodes, a: 3, b: 3, w: 1, s0: 'c', s1: 'c' };
    }
    return { k: 's', t, p: nodes, a: 0, b: 0, w: 1, s0: secs[0].kind, s1: secs[secs.length-1].kind };
  });
  // 線の端が別の線に触れていたら、整えたあとも触れさせる
  if (rigid || kan) {
    const before = out.map(s => s.p.map(v => v.slice()));
    const lim = kan ? 46 : 40;
    out.forEach((s, i) => s.a !== 3 && [0, 1].forEach(e => {
      const E = e ? ps[i][ps[i].length-1] : ps[i][0];
      let hit = null;
      ps.forEach((q, j) => { if (j === i) return; const d = near(E, q); if (d[0] < lim && (!hit || d[0] < hit[0])) hit = [d[0], j]; });
      if (!hit) return;
      const j = hit[1], idx = e ? s.p.length - 1 : 0, me = s.p[idx], kind = e ? s.s1 : s.s0;
      const n = near(before[i][idx], flat(before[j])); if (n[0] > 75) return;
      const J = before[j], tip = Math.min(hyp(n[1]-J[0][0], n[2]-J[0][1]), hyp(n[1]-J[J.length-1][0], n[2]-J[J.length-1][1]));
      if (kind === 'h') { const f = flat(J).map(v => [v[0], v[1]]); me[0] = Math.round(cross(f, me, 1) ?? n[1]); }
      else if (kind === 'v') { const f = flat(J).map(v => [v[0], v[1]]); me[1] = Math.round(cross(f, me, 0) ?? n[2]); }
      else { me[0] = Math.round(n[1]); me[1] = Math.round(n[2]); }
      s[e ? 'b' : 'a'] = tip < 50 ? 2 : 1;
    }));
  }
  out.forEach(s => { delete s.s0; delete s.s1; if (lat) s.p.forEach(v => { v[0] = Math.round(500 + (v[0]-500)*.88); v[1] += 28; }); });
  return out;
}
function cross(line, pt, horiz) { // pt を通る水平/垂直線と折れ線の、いちばん近い交点
  const m = horiz ? 1 : 0, o = 1 - m; let r = null;
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], b = line[i+1]; if ((a[m]-pt[m]) * (b[m]-pt[m]) > 0 || a[m] === b[m]) continue;
    const v = a[o] + (b[o]-a[o]) * (pt[m]-a[m]) / (b[m]-a[m]);
    if (Math.abs(v - pt[o]) < 90 && (r === null || Math.abs(v-pt[o]) < Math.abs(r-pt[o]))) r = v;
  }
  return r;
}

// ---- 骨格 → 面 ----
function strokePolys(s, st) {
  const { V, H, S, kana } = st, out = [];
  const ring = s.a === 3, pts = ring ? flat(s.p.slice(0, -1), true) : flat(s.p);
  if (ring) pts.push(pts[0].slice());
  if (pts.length < 2) return out;
  const runs = [[pts[0]]];
  for (let i = 1; i < pts.length; i++) { runs[runs.length-1].push(pts[i]); if (pts[i][2] && i < pts.length - 1) runs.push([pts[i]]); }
  const wd = u => hyp(H*u[0], V*u[1]) * (s.w || 1);
  const T = S.taper, t = s.t, last = runs.length - 1;
  const total = runs.map(r => lens(r).pop()), sum = total.reduce((a, b) => a + b, 0); let done = 0;
  const hook = last > 0 && total[last] < 190 && '㇆㇚㇖㇙㇟㇂㇈㇉㇃㇁㇅㇡'.includes(t) && t;
  const ends = [];
  runs.forEach((r, k) => {
    const c0 = r[0][2];
    r = resample(r, 14).length > r.length && total[k] > 20 ? resample(r, 14) : r;
    const l = lens(r), n = r.length - 1, L = l[n]; if (L < 1) return;
    const us = r.map((_, i) => ring && !c0 && runs.length === 1 && (i === 0 || i === n) ? dir(r[n-1], r[1]) : dir(r[Math.max(0, i-1)], r[Math.min(n, i+1)]));
    const mul = i => {
      const g = (done + l[i]) / sum, e = l[i] / L; let m = 1;
      if (t === '㇒' || t === '㇓' || (t === '㇇' && k === last)) m = 1 - T * .93 * Math.pow(t === '㇇' ? e : g, 1.5);
      else if (t === '㇏') m = g < .84 ? 1 - T * .72 * (1 - g/.84) + T * .28 * g : (1 + T*.25) * (1 - T * .85 * (g-.84)/.16);
      else if (t === '㇔' || t === '㇃') m = 1 - T * .78 * (1 - Math.min(1, g*1.1)) + T*.2*g;
      else if (t === '㇀') m = 1 + T*.1 - T * .9 * g;
      else if (hook && k === last) m = 1 - T * .88 * e;
      else if (kana && !s.b && g > .6) m = 1 - T * .62 * Math.pow((g-.6)/.4, 1.4);
      if (kana && !s.a && g < .16) m *= 1 - T * .3 * (1 - g/.16);
      return Math.max(.05, m);
    };
    const ws = r.map((_, i) => wd(us[i]) * mul(i) / 2);
    const R = r.map(v => v.slice());
    const ext = (i, sg, amt) => { R[i][0] += us[i][0]*sg*amt; R[i][1] += us[i][1]*sg*amt; };
    const half = u => hyp(V*u[0], H*u[1]) / 2 * .98;
    if (k === 0 && s.a === 2 && Math.min(Math.abs(us[0][0]), Math.abs(us[0][1])) < .2) ext(0, -1, half(us[0]));
    if (k === last && s.b === 2 && Math.min(Math.abs(us[n][0]), Math.abs(us[n][1])) < .2 && !(t === '㇒' || t === '㇏')) ext(n, 1, half(us[n]));
    const A = [], B = [];
    for (let i = 0; i <= n; i++) { const w = ws[i], u = us[i]; A.push([R[i][0]+u[1]*w, R[i][1]-u[0]*w]); B.push([R[i][0]-u[1]*w, R[i][1]+u[0]*w]); }
    out.push(A.concat(B.reverse()));
    ends.push({ a: r[0], b: r[n], ua: us[0], ub: us[n], wa: ws[0], wb: ws[n] });
    // 明朝の飾り
    const U = S.uroko * Math.max(V*.95, 30);
    if (U > 0 && !kana) {
      const h = Math.abs(us[n][1]) < .14 && us[n][0] > 0;
      if (h && L > 60 && ((k === last && !s.b && (t === '㇐' || !t)) || (k < last && L > 80))) {
        const [x, y] = r[n], hh = H/2, x1 = k < last ? x + V*.5 : x + U*.12;
        out.push([[x1 - U*1.55, y - hh*.5], [x1 - U*.55, y - hh - U*.68], [x1 - U*.22, y - hh - U*.6], [x1, y + (k < last ? hh + U*.5 : hh*.2)], [x1 - U*.12, y + hh]]);
      }
      if (k === 0 && s.a === 0 && us[0][1] > .97 && L > 90 && !t.match(/[㇒㇔㇏]/)) {
        const [x, y] = r[0], w = ws[0]; out.push([[x - w - U*.3, y - U*.18], [x + w*.4, y - U*.02], [x + w, y + U*.3], [x - w, y + U*.62]]);
      }
    }
    done += L;
  });
  if (ends.length) { // 斜めの線どうしが端で出会うところ(A, V, W など)
    const f = ends[0], g = ends[ends.length-1], di = u => Math.min(Math.abs(u[0]), Math.abs(u[1])) > .2;
    if (s.a === 2 && di(f.ua)) out.push(circle(f.a[0], f.a[1], f.wa));
    if (s.b === 2 && di(g.ub) && !kana && t === '') out.push(circle(g.b[0], g.b[1], g.wb));
  }
  const joins = ends.length - (ring && ends.length > 1 ? 0 : 1);
  for (let k = 0; k < joins; k++) { // 角をつなぐ
    const A = ends[k], B = ends[(k+1) % ends.length], c = A.b, sg = Math.sign(A.ub[0]*B.ua[1] - A.ub[1]*B.ua[0]) || 1;
    const p1 = [c[0] + A.ub[1]*A.wb*sg, c[1] - A.ub[0]*A.wb*sg], p2 = [c[0] + B.ua[1]*B.wa*sg, c[1] - B.ua[0]*B.wa*sg];
    const m = meet(p1, A.ub, p2, B.ua), lim = (hook ? 1.6 : t === '' ? 2.6 : 3) * Math.max(A.wb, B.wa);
    out.push(m && hyp(m[0]-c[0], m[1]-c[1]) < lim ? [c, p1, m, p2] : [c, p1, p2]);
  }
  return out;
}
function gaps(els) {
  const seg = [[], []]; let g = [1e9, 1e9];
  for (const e of els) if (e.k === 's') for (let i = 0; i < e.p.length - 1; i++) {
    const a = e.p[i], b = e.p[i+1], dx = Math.abs(a[0]-b[0]), dy = Math.abs(a[1]-b[1]);
    if (dy < dx*.08 && dx > 60) seg[0].push([(a[1]+b[1])/2, Math.min(a[0], b[0]), Math.max(a[0], b[0])]);
    if (dx < dy*.08 && dy > 60) seg[1].push([(a[0]+b[0])/2, Math.min(a[1], b[1]), Math.max(a[1], b[1])]);
  }
  seg.forEach((l, k) => { for (const a of l) for (const b of l) { const d = b[0]-a[0]; if (d > 25 && d < g[k] && Math.min(a[2], b[2]) - Math.max(a[1], b[1]) > 40) g[k] = d; } });
  return g;
}
const area = p => { let a = 0; for (let i = 0, j = p.length-1; i < p.length; j = i++) a += p[j][0]*p[i][1] - p[i][0]*p[j][1]; return a / 2; };
const toC = p => { const q = p.map(v => ({ X: Math.round(v[0]*Q), Y: Math.round(v[1]*Q) })); return C.Clipper.Area(q) < 0 ? q.reverse() : q; };
function clip(op, A, B) { const c = new C.Clipper(), r = new C.Paths(); if (A.length) c.AddPaths(A, C.PolyType.ptSubject, true); if (B && B.length) c.AddPaths(B, C.PolyType.ptClip, true); c.Execute(op, r, 1, 1); return r; }
function offset(P, d) { const o = new C.ClipperOffset(2, .6*Q), r = new C.Paths(); o.AddPaths(P, C.JoinType.jtRound, C.EndType.etClosedPolygon); o.Execute(r, d*Q); return r; }

function rdp(p, a, b, tol, keep) {
  let m = 0, k = -1; const A = p[a], B = p[b % p.length], dx = B[0]-A[0], dy = B[1]-A[1], L = hyp(dx, dy);
  for (let i = a+1; i < b; i++) { const v = p[i], d = L < 1e-6 ? hyp(v[0]-A[0], v[1]-A[1]) : Math.abs((v[0]-A[0])*dy - (v[1]-A[1])*dx) / L; if (d > m) { m = d; k = i; } }
  if (m > tol) { keep[k] = 1; rdp(p, a, k, tol, keep); rdp(p, k, b, tol, keep); }
}
function nodesOf(path, tol = .9) { // 多角形 → 節点(スムーズ/角)
  const p = path.map(v => [v.X/Q, v.Y/Q]), n = p.length; if (n < 3) return null;
  let far = 0, fd = -1, s = 0; for (let i = 1; i < n; i++) if (p[i][0]+p[i][1] < p[s][0]+p[s][1]) s = i;
  const q = p.slice(s).concat(p.slice(0, s)); for (let i = 1; i < n; i++) { const d = hyp(q[i][0]-q[0][0], q[i][1]-q[0][1]); if (d > fd) { fd = d; far = i; } }
  const keep = { 0: 1, [far]: 1 }; rdp(q, 0, far, tol, keep); rdp(q, far, n, tol, keep);
  let r = Object.keys(keep).map(Number).sort((a, b) => a-b).map(i => q[i]);
  r = r.filter((v, i) => { const w = r[(i+1) % r.length]; return hyp(v[0]-w[0], v[1]-w[1]) > 1.2; });
  if (r.length < 3 || Math.abs(area(r)) < 40) return null;
  return r.map((v, i) => { const a = r[(i-1+r.length) % r.length], b = r[(i+1) % r.length]; return [Math.round(v[0]*10)/10, Math.round(v[1]*10)/10, ang(dir(a, v), dir(v, b)) > 31 ? 1 : 0]; });
}

// 文字を組み立てる。els：部品の配列 → { c: 輪郭[], adv }
function build(ch, els, S, opt = {}) {
  const lat = isLatin(ch), kana = isHira(ch) || isKata(ch), kan = isKanji(ch);
  const size = (lat ? S.latin : kana ? S.kana : kan ? S.kanji : 100) / 100, sx = size * S.wide / 100, cy = lat ? BASE : 500;
  const X = x => 500 + (x-500)*sx, Y = y => cy + (y-cy)*size;
  const strokes = els.filter(e => e.k === 's').length;
  const n = Math.max(0, strokes - 4), thin = kan ? 1 / (1 + S.thin * .024 * n) : 1;
  let V = S.weight * thin * (opt.w || 1), H = V * S.ratio;
  if (SMALL.includes(ch)) { V *= .92; H *= .92; }
  if (kana) H += (V - H) * .22;
  if (lat) H += (V - H) * .12;
  H = Math.max(H, 9); V = Math.max(V, 9);
  if (kan) { // 線と線のすき間がつぶれないように太さを抑える
    const g = gaps(els); H = Math.min(H, Math.max(12, g[0] * size * .7, H * .6)); V = Math.min(V, Math.max(14, g[1] * sx * .76, V * .6));
  }
  if (kana) { V *= S.uroko ? .84 : .93; H *= .94; }
  let ink = [], batch = [];
  const flush = () => { if (batch.length) { ink = clip(C.ClipType.ctUnion, ink.concat(batch)); batch = []; } };
  for (const e of els) {
    const p = e.p.map(v => [X(v[0]), Y(v[1]), v[2]]);
    if (e.k === 's') strokePolys({ ...e, p }, { V, H, S: kan || S.uroko === 0 ? S : { ...S, uroko: 0 }, kana: isHira(ch) }).forEach(q => batch.push(toC(q)));
    else if (e.k === 'd') { const r = V * .62 * (e.w || 1), [x, y] = p[0]; batch.push(toC(S.uroko ? circle(x, y, r) : [[x-r, y-r], [x+r, y-r], [x+r, y+r], [x-r, y+r]])); }
    else if (p.length > 2) { flush(); const q = C.Clipper.SimplifyPolygon(toC(flat(p, true)), 1); if (e.k === 'h') ink = clip(C.ClipType.ctDifference, ink, q); else batch.push(...q); }
  }
  flush();
  if (S.round > 0 && ink.length) { const r = Math.min(H, V) / 2 * .97 * S.round * Math.min(1, ...els.map(e => e.k === 's' ? e.w || 1 : 1)), a = offset(ink, -r); ink = offset(a, r); }
  ink = C.Clipper.CleanPolygons(ink, 1.5);
  const tan = Math.tan(S.slant * Math.PI / 180);
  let c = ink.map(q => nodesOf(q)).filter(Boolean);
  let x0 = 1e9, x1 = -1e9; c.forEach(q => q.forEach(v => { x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); }));
  let dx = 500 * S.wide / 100 - 500, adv = 1000 * S.wide / 100;
  if (opt.adv) { adv = opt.adv; dx = opt.adv/2 - 500; }
  else if ((lat || (kana && S.prop)) && c.length) { const sb = lat ? 34 + (100 - Math.min(100, S.weight)) * .22 : 42; dx = sb - x0; adv = x1 - x0 + sb*2; }
  dx += S.track / 2; adv += S.track;
  c = c.map(q => q.map(v => [v[0] + dx + (tan ? tan * (500 - v[1]) : 0), v[1], v[2]]));
  return { c, adv: Math.round(adv), dx };
}
function fit(pts) { // 手描きの点列 → 節点
  let p = resample(pts, 10); if (p.length < 3) return [[...pts[0], 1], [...pts[pts.length-1], 1]].map(v => [Math.round(v[0]), Math.round(v[1]), 1]);
  for (let k = 0; k < 2; k++) p = p.map((v, i) => i && i < p.length-1 ? [(p[i-1][0]+2*v[0]+p[i+1][0])/4, (p[i-1][1]+2*v[1]+p[i+1][1])/4] : v);
  const cs = [0, ...corners(p, false), p.length-1], o = [];
  for (let k = 0; k < cs.length-1; k++) {
    const q = p.slice(cs[k], cs[k+1]+1), a = q[0], b = q[q.length-1], u = dir(a, b), L = hyp(b[0]-a[0], b[1]-a[1]);
    const dev = Math.max(...q.map(v => Math.abs((v[0]-a[0])*u[1] - (v[1]-a[1])*u[0]))), len = lens(q).pop();
    if (!k) o.push([a[0], a[1], 1]);
    if (!(L > len*.9 && dev < Math.max(8, L*.03))) resample(q, Math.max(60, len/8)).slice(1, -1).forEach(v => o.push([v[0], v[1], 0]));
    o.push([b[0], b[1], 1]);
  }
  return o.map(v => [Math.round(v[0]), Math.round(v[1]), v[2]]);
}
function circle(x, y, r) { const o = []; for (let i = 0; i < 40; i++) o.push([x + r*Math.cos(i*Math.PI/20), y + r*Math.sin(i*Math.PI/20)]); return o; }
const f1 = v => Math.round(v*10)/10;
function svg(c, map = (x, y) => [x, y]) {
  let d = '';
  const P = (x, y) => map(x, y).map(f1).join(' ');
  for (const p of c) { d += 'M' + P(p[0][0], p[0][1]); for (let i = 0; i < p.length; i++) { const b = p[(i+1) % p.length], h = ctrl(p, i, true); d += h ? 'C' + P(...h[0]) + ' ' + P(...h[1]) + ' ' + P(b[0], b[1]) : 'L' + P(b[0], b[1]); } d += 'Z'; }
  return d;
}
root.Engine = { DEFAULT, fit, area, gaps, BASE, SMALL, skeleton, build, svg, flat, ctrl, near, circle, resample, lens, isHira, isKata, isLatin, isKanji };
if (typeof module !== 'undefined') module.exports = root.Engine;
})(typeof self !== 'undefined' ? self : globalThis);
