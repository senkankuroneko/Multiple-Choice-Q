{
const K = Kaku, $ = id => document.getElementById(id), clone = v => JSON.parse(JSON.stringify(v));
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
let mT; const say = t => { $('msg').textContent = t; clearTimeout(mT); mT = setTimeout(() => { $('msg').textContent = ''; }, 9000); };

// ---- 設定項目 ----
const GROUPS = [
  ['weight', '太さ', [['v', '縦線', 20, 340, 5], ['h', '横線', 20, 300, 5]]],
  ['corner', '角', [['cs', '', { square: '直角', round: '丸', cut: '斜め', step: '階段', scoop: 'えぐり' }], ['cr', '角の大きさ', 0, 400, 5], ['fil', '交差部の丸み', 0, 120, 5]]],
  ['end', '線の端', [['ts', '', { square: '直角', round: '丸', cut: 'とがり', slash: '斜め切り', step: '階段' }], ['tr', '端の深さ', .1, 1, .05]]],
  ['frame', '形', [['w', '横幅', 400, 1500, 20], ['ht', '高さ', 500, 1000, 20], ['grav', '重心（下⇔上）', -1, 1, .05], ['slant', '傾き', -20, 25, 1], ['track', '字間', -100, 200, 5], ['prop', '字幅に合わせて詰める', 'chk']]],
  ['fx', '加工', [['fx', '', { none: 'なし', outline: '袋文字', inline: '中抜き', stencil: 'ステンシル', stripe: '横縞', dot: 'ドット', pixel: 'タイル', shadow: '影' }], ['fa', '加工の大きさ', 15, 160, 1], ['fb', '加工のすき間', 5, 120, 1]]]
];
const KEYS = Object.fromEntries(GROUPS.map(g => [g[0], g[2].map(k => k[0])]));
const show = (k, v) => k === 'tr' ? Math.round(v*100) + '%' : k === 'grav' ? (v > 0 ? '+' : '') + Math.round(v*100) : k === 'slant' ? v + '°' : v;

const KSET = { none: ['入れない', ''], edu: ['教育漢字まで', Charsets.edu], joyo: ['常用漢字まで', Charsets.joyo], l1: ['第一水準まで', Charsets.l1] };
const kanjiFor = k => { let o = ''; if (k !== 'none') for (const q of ['edu', 'joyo', 'l1']) { o += KSET[q][1]; if (q === k) break; } return [...o]; };
const KINDS = { kana: 'かな・英数字', edu: '教育漢字', joyo: 'ほかの常用漢字', l1: '第一水準のほか', mine: '直した字' }, PER = 180;

// ---- 状態 ----
let KJ = null, B = null, S = null, cache = new Map(), ideas = [], back = [], tool = 'sel', sel = -1, hist = {}, drag = null, builtin = false;
const orig = () => ({ ...K.DEF, v: B.v, h: B.h, w: B.box[2]-B.box[0], ht: B.box[3]-B.box[1] });
const fresh = () => ({ v: 3, base: null, edits: {}, D: null, shelf: [], n: 1, text: 'カクカクの漢字を\nたくさん量産 ABC', vert: false, ps: innerWidth < 600 ? 42 : 96, lock: {}, mode: 'wild', kset: 'joyo', kind: 'kana', page: 0, cur: 'あ' });
const idb = new Promise((ok, ng) => { try { const r = indexedDB.open('font-maker', 1); r.onupgradeneeded = () => r.result.createObjectStore('p'); r.onsuccess = () => ok(r.result); r.onerror = ng; } catch (e) { ng(e); } }); idb.catch(() => {});
const rd = () => idb.then(d => new Promise((ok, ng) => { const r = d.transaction('p').objectStore('p').get('kaku'); r.onsuccess = () => ok(r.result); r.onerror = ng; }));
const wr = v => idb.then(d => new Promise((ok, ng) => { const t = d.transaction('p', 'readwrite'); t.objectStore('p').put(v, 'kaku'); t.oncomplete = ok; t.onerror = t.onabort = ng; }));
let sT, warned; const save = () => { clearTimeout(sT); sT = setTimeout(() => wr(clone(S)).catch(() => { if (!warned) { warned = 1; say('自動保存 不可。「作業を保存」でファイルに保存'); } }), 400); window.claude?.hot?.snapshot?.(() => ({ S: clone(S) })); };

// ---- 字の線 ----
const extra = c => { const [L, D, R, T] = B.box, w = R-L, h = T-D, X = u => L+w*u, Y = u => D+h*u, v = B.v/2, k = B.h/2; return { '「': [[1, X(.68), Y(.33), T, 1], [0, T-k, X(.68)-v, R, 1]], '」': [[1, X(.32), D, Y(.67), 1], [0, D+k, L, X(.32)+v, 1]], '・': [[1, X(.5), Y(.5)-v, Y(.5)+v, 1]], '…': [.12, .5, .88].map(u => [1, X(u), Y(.5)-v*.7, Y(.5)+v*.7, .7]) }[c]; };
const kj = c => { const b = KJ?.[c]; if (!b) return null; const [L, D, R, T] = B.box, x = v => L + (v-40)/900*(R-L), y = v => D + (v-50)/900*(T-D); return b.map(([d, m, a, z, w, u, f]) => d === 2 ? [2, x(m), y(a), x(z), y(w), u, ...(f ? [1] : [])] : d ? [1, x(m), y(a), y(z), w] : [0, y(m), x(a), x(z), w]); };
const own = c => S.edits[c] || B.g[c] || kj(c);
const isK = c => !!KJ?.[c] && !B.g[c], bopt = (c, v) => ({ mono: v, fit: isK(c) });
function bars(c) { if (own(c)) return own(c); const x = extra(c); if (x) return x; for (const d of [c.normalize('NFKC'), c.toUpperCase(), c.normalize('NFKC').toUpperCase(), { '－': '-', '’': "'", '”': '"', '“': '"' }[c]]) if (d && d !== c && [...d].length === 1 && own(d)) return own(d); return null; }
const ROT = 'ー－―（）「」()…＝：；', MOV = '、。，．', SML = 'ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ';
function vbars(c) { const b = bars(c); if (!b) return b; const [L, D, R, T] = B.box, cx = (L+R)/2, cy = (D+T)/2; if (ROT.includes(c)) return b.map(([d, m, a, z, w, u, f]) => d === 2 ? [2, cx+(a-cy), cy-(m-cx), cx+(w-cy), cy-(z-cx), u, ...(f ? [1] : [])] : d ? [0, cy-(m-cx), cx+(a-cy), cx+(z-cy), w] : [1, cx+(m-cy), cy-(z-cx), cy-(a-cx), w]); if (MOV.includes(c)) { const dx = (R-L)*.3, dy = (T-D)*.72; return b.map(([d, m, a, z, w, u, f]) => d === 2 ? [2, m+dx, a+dy, z+dx, w+dy, u, ...(f ? [1] : [])] : d ? [1, m+dx, a+dy, z+dy, w] : [0, m+dy, a+dx, z+dx, w]); } if (SML.includes(c)) { const dy = (T-D)*.14; return b.map(([d, m, a, z, w, u, f]) => d === 2 ? [2, m, a+dy, z, w+dy, u, ...(f ? [1] : [])] : d ? [1, m, a+dy, z+dy, w] : [0, m+dy, a, z, w]); } return b; }
function glyph(c, D = S.D, v = false) { const hot = D === S.D, k = c + (v ? '|' : ''); if (hot && cache.has(k)) return cache.get(k); const g = K.build(v ? vbars(c) : bars(c), B, D, bopt(c, v)); if (hot) cache.set(k, g); return g; }
const allChars = () => [...new Set([...Object.keys(B.g), ...Object.keys(S.edits).filter(c => !isK(c)), ...'「」・…'])].sort((a, b) => a.codePointAt(0) - b.codePointAt(0));
const space = c => c === ' ' ? .5 : c === '　' ? 1 : 0;
function strip(t, D) { let x = 0, d = ''; for (const c of t) { if (space(c)) { x += D.w * space(c); continue; } if (!bars(c)) continue; const g = K.build(bars(c), B, D, bopt(c)); d += `<path transform="translate(${x})" d="${K.svg(g.c)}"/>`; x += g.adv; } return `<svg viewBox="0 0 ${Math.max(1, x)} 1000" aria-hidden="true">${d}</svg>`; }

// ---- 表示 ----
function drawProof() {
  const v = S.vert; $('proof').className = v ? 'v' : ''; $('proof').style.setProperty('--ps', S.ps + 'px');
  $('proof').innerHTML = S.text.split('\n').map(l => '<div class="ln">' + [...l].map(c => { if (space(c)) return `<svg style="width:${space(c)*S.D.w/1000}em" viewBox="0 0 500 1000"></svg>`; const g = glyph(c, S.D, v); return `<svg data-c="${esc(c)}" class="${bars(c) ? '' : 'none'}" viewBox="0 0 ${g.adv} 1000" style="width:${g.adv/1000}em"><path d="${K.svg(g.c)}"/></svg>`; }).join('') + '</div>').join('');
  $('back').disabled = !back.length;
}
function drawSets() {
  $('sets').innerHTML = GROUPS.map(([g, n, ks]) => `<div class="grp"><h3>${n}</h3>` + ks.map(([k, l, a, b, s]) => typeof a === 'object' ? `<div class="seg" role="group" aria-label="${n}">` + Object.entries(a).map(([v, t]) => `<button data-k="${k}" data-v="${v}" aria-pressed="${S.D[k] === v}">${t}</button>`).join('') + '</div>' : a === 'chk' ? `<label class="chk"><input type="checkbox" id="p-${k}" data-k="${k}" ${S.D[k] ? 'checked' : ''}> ${l}</label>` : `<label for="p-${k}">${l}<output id="o-${k}">${show(k, S.D[k])}</output><input type="range" id="p-${k}" data-k="${k}" min="${a}" max="${b}" step="${s}" value="${S.D[k]}"></label>`).join('') + '</div>').join('');
}
const word = () => { const t = [...new Set(S.text.replace(/\s/g, ''))].filter(c => bars(c)), k = t.filter(isK).slice(0, 3), n = t.filter(c => !isK(c)).slice(0, 5-k.length), w = t.filter(c => k.includes(c) || n.includes(c)); return (w.length >= 4 ? w : [...'かくカク']).join(''); };
function drawIdeas() { const w = word(); $('ideas').innerHTML = ideas.map((D, i) => `<div class="card"><button class="pic" data-i="${i}" aria-label="案${i+1}を使う">${strip(w, D)}</button><div class="foot"><span>${label(D)}</span><button data-k="${i}">棚へ</button></div></div>`).join(''); }
const label = D => [D.cs !== 'square' && D.cr ? { round: '丸角', cut: '斜め角', step: '階段角', scoop: 'えぐり角' }[D.cs] : '直角', D.v < 85 ? '細' : D.v > 235 ? '極太' : '', D.w < 720 ? '縦長' : D.w > 1080 ? '横長' : '', D.fx !== 'none' ? GROUPS[4][2][0][2][D.fx] : '', D.slant ? '傾き' : ''].filter(Boolean).join('・');
function drawShelf() { const w = word(); $('shelf').innerHTML = S.shelf.length ? S.shelf.map((s, i) => `<div class="card"><button class="pic" data-i="${i}" aria-label="${esc(s.name)}を使う">${strip(w, s.D)}</button><div class="foot"><input id="sn-${s.id}" data-n="${i}" value="${esc(s.name)}" maxlength="30" aria-label="フォント名"><button data-e="${i}">OTF</button><button data-x="${i}" aria-label="棚から消す">消す</button></div></div>`).join('') : '<p>棚は空。気に入った案の「棚へ」で追加</p>'; $('zip').disabled = !S.shelf.length; }
function drawGrid() {
  $('kinds').innerHTML = Object.entries(KINDS).map(([k, n]) => `<button data-k="${k}" aria-pressed="${S.kind === k}">${n}</button>`).join('');
  const L = S.kind === 'kana' ? allChars() : S.kind === 'mine' ? Object.keys(S.edits) : [...KSET[S.kind][1]].filter(c => bars(c)), n = S.kind === 'kana' ? 1 : Math.max(1, Math.ceil(L.length/PER)); S.page = Math.max(0, Math.min(S.page, n-1));
  $('grid').innerHTML = (n > 1 ? L.slice(S.page*PER, (S.page+1)*PER) : L).map(tile).join('');
  $('pager').innerHTML = !L.length ? (S.kind === 'mine' ? '直した字 なし' : '漢字データ 読み込み中…') : (n > 1 ? `<button data-d="-1" ${S.page ? '' : 'disabled'}>前へ</button><span>${S.page+1} / ${n}ページ</span><button data-d="1" ${S.page < n-1 ? '' : 'disabled'}>次へ</button>` : '') + `<span>${L.length}字</span>`;
}
const lic = () => { $('lic').innerHTML = S.kset === 'none' ? '' : '漢字の土台：<a href="https://pm85122.onamae.jp/851Gkktt.html">851ゴチカクット</a>（8:51:22 pm 作）を変形。<a href="https://pm85122.onamae.jp/851fontTerm.html">利用規約</a>：改造・再配布・商用利用は自由。漢字入りフォントの販売：作者への事前問い合わせが必要'; };
const tile = c => { const g = glyph(c), w = Math.max(1000, g.adv); return `<button data-c="${esc(c)}" aria-label="${esc(c)}" class="${S.edits[c] ? 'e' : ''} ${c === S.cur ? 'on' : ''}"><svg viewBox="${(g.adv-w)/2} 0 ${w} 1000"><path d="${K.svg(g.c)}"/></svg></button>`; };
function drawAll() { $('text').value = S.text; $('text').rows = Math.min(4, S.text.split('\n').length); $('vert').checked = S.vert; $('ps').value = S.ps; $('mode').value = S.mode; $('kset').innerHTML = Object.entries(KSET).map(([k, q]) => `<option value="${k}">${q[0]}</option>`).join(''); $('kset').value = S.kset; lic(); $('locks').innerHTML = '<span>固定</span>' + GROUPS.map(g => `<label class="chk"><input type="checkbox" id="l-${g[0]}" data-l="${g[0]}" ${S.lock[g[0]] ? 'checked' : ''}> ${g[1]}</label>`).join(''); drawProof(); drawSets(); if (!ideas.length) ideas = make12(); drawIdeas(); drawShelf(); drawEditor(); drawGrid(); }
let gT; const restyle = () => { cache.clear(); drawProof(); clearTimeout(gT); gT = setTimeout(() => { drawGrid(); drawEditor(); }, 180); save(); };
function use(D) { back.push(clone(S.D)); if (back.length > 60) back.shift(); S.D = { ...orig(), ...clone(D) }; drawSets(); restyle(); }

// ---- 案づくり ----
const R = Math.random, rnd = (a, b, s = 5) => Math.round((a + R()*(b-a)) / s) * s, pick = o => { let t = Object.values(o).reduce((a, b) => a+b, 0) * R(); for (const k in o) if ((t -= o[k]) <= 0) return k; return Object.keys(o)[0]; };
const GEN = {
  weight: () => ({ std: () => ({ v: rnd(150, 220), h: rnd(75, 120) }), thin: () => { const t = rnd(30, 75); return { v: t, h: t }; }, even: () => { const t = rnd(95, 155); return { v: t, h: t }; }, fat: () => ({ v: rnd(240, 320), h: rnd(60, 180) }), slab: () => ({ v: rnd(50, 110), h: rnd(140, 220) }), hair: () => ({ v: rnd(200, 290), h: rnd(20, 45) }) })[pick({ std: 3, thin: 2, even: 3, fat: 2, slab: 1.6, hair: 1.2 })](),
  corner: D => { const cs = pick({ square: 3, round: 4, cut: 2.6, step: 1.1, scoop: .9 }), m = Math.max(D.v, D.h); return { cs, cr: cs === 'square' ? 0 : cs === 'round' ? rnd(Math.max(60, m*.6), Math.max(200, Math.min(400, m*2.4))) : rnd(50, Math.max(110, Math.min(240, m*1.2))), fil: cs === 'round' && R() < .25 ? rnd(20, 60) : 0 }; },
  end: D => { const ts = D.cs === 'round' ? pick({ square: 2, round: 4, slash: .7 }) : D.cs === 'cut' ? pick({ square: 3, cut: 2, slash: 2 }) : D.cs === 'step' ? pick({ square: 2, step: 1 }) : D.cs === 'scoop' ? 'square' : pick({ square: 5, slash: 2, round: .8, cut: .8 }); return { ts, tr: ts === 'round' ? .5 : rnd(.25, .8, .05) }; },
  frame: () => ({ w: +pick({ [rnd(860, 960, 20)]: 5, [rnd(520, 740, 20)]: 2.4, [rnd(1080, 1400, 20)]: 2.4 }), ht: R() < .8 ? 900 : rnd(640, 820, 20), grav: R() < .6 ? 0 : rnd(-.8, .8, .05), slant: R() < .84 ? 0 : rnd(6, 16, 1) }),
  fx: D => { const fx = pick({ none: 8, outline: 1, inline: 1, stencil: .7, stripe: .8, dot: .6, pixel: .5, shadow: .9 }), t = Math.min(D.v, D.h); return { fx, ...{ none: {}, outline: { fa: rnd(24, 55, 1) }, inline: { fa: rnd(35, 60, 1), fb: rnd(25, 45, 1) }, stencil: { fa: rnd(30, 60, 1) }, stripe: { fa: rnd(28, 60, 1), fb: rnd(12, 26, 1) }, dot: { fa: rnd(44, 72, 1), fb: rnd(5, 30, 1) }, pixel: { fa: rnd(44, 80, 1), fb: rnd(8, 30, 1) }, shadow: { fa: rnd(40, 90, 1), fb: rnd(24, 60, 1) } }[fx] }; }
};
function fit(D) { // 加工に合う太さへ寄せる（太さ固定中は変更なし）
  if (S.lock.weight) return D; if (D.fx === 'outline' || D.fx === 'stripe') { D.v = Math.max(D.v, 170); D.h = Math.max(D.h, 130); } if (D.fx === 'inline') { D.v = Math.max(D.v, 200); D.h = Math.max(D.h, 150); } if (D.fx === 'dot' || D.fx === 'pixel') { D.v = Math.max(D.v, D.fa*2); D.h = Math.max(D.h, D.fa*1.6); D.cs = S.lock.corner ? D.cs : 'square'; } if (D.fx === 'shadow') { D.v = Math.min(D.v, 160); D.h = Math.min(D.h, 105); } if (D.fx === 'stencil') { D.v = Math.max(D.v, 120); D.h = Math.max(D.h, 80); } D.v = Math.round(D.v/5)*5; D.h = Math.round(D.h/5)*5; if (D.w < 760 && !S.lock.corner) D.cr = Math.round(D.cr * D.w / 900 / 5) * 5; if (D.w < 760) D.v = Math.min(D.v, Math.round(D.w*.26/5)*5); return D;
}
function idea() {
  const D = clone(S.D), near = S.mode === 'near';
  for (const g in GEN) { if (S.lock[g]) continue; if (!near || R() < .18) Object.assign(D, GEN[g](D)); else for (const [k, , a, b, s] of GROUPS.find(q => q[0] === g)[2]) if (typeof a === 'number' && !['track', 'slant', 'grav'].includes(k) && D[k]) D[k] = Math.max(a, Math.min(b, +(Math.round(D[k] * (.8 + R()*.4) / s) * s).toFixed(2))); }
  return near ? D : fit(D);
}
const make12 = () => Array.from({ length: 12 }, idea);
const shelve = D => { const id = S.n++; S.shelf.push({ id, name: 'カクカク' + String(id).padStart(3, '0'), D: clone(D) }); drawShelf(); save(); say(`「${S.shelf.at(-1).name}」を棚に追加`); };

$('more').onclick = () => { ideas = make12(); drawIdeas(); };
$('mode').onchange = () => { S.mode = $('mode').value; ideas = make12(); drawIdeas(); save(); };
$('kset').onchange = () => { S.kset = $('kset').value; lic(); save(); };
$('kinds').onclick = ev => { const k = ev.target.dataset.k; if (k) { S.kind = k; S.page = 0; drawGrid(); save(); } }; $('pager').onclick = ev => { const d = +ev.target.dataset.d; if (d) { S.page += d; drawGrid(); save(); } };
$('locks').onchange = ev => { S.lock[ev.target.dataset.l] = ev.target.checked; save(); };
$('ideas').onclick = ev => { const b = ev.target.closest('button'); if (!b) return; if (b.dataset.k) { shelve(ideas[b.dataset.k]); b.textContent = '追加済み'; b.disabled = true; } else { use(ideas[b.dataset.i]); $('proofBand').scrollIntoView({ block: 'start' }); } };
$('keep').onclick = () => { shelve(S.D); const b = $('keep'); b.textContent = '棚に追加済み'; setTimeout(() => { b.textContent = 'この形を棚に入れる'; }, 1500); };
$('back').onclick = () => { if (back.length) { S.D = back.pop(); drawSets(); restyle(); } }; $('orig').onclick = () => use(orig());
$('shelf').addEventListener('click', ev => { const b = ev.target.closest('button'); if (!b) return; const d = b.dataset; if (d.i) { use(S.shelf[d.i].D); $('proofBand').scrollIntoView({ block: 'start' }); } if (d.x) { const [s] = S.shelf.splice(+d.x, 1); drawShelf(); save(); say(`「${s.name}」を棚から削除　`); const u = document.createElement('button'); u.textContent = '取り消す'; u.onclick = () => { S.shelf.splice(+d.x, 0, s); drawShelf(); save(); say(''); }; $('msg').append(u); } if (d.e) exportOne(S.shelf[d.e]); });
$('shelf').addEventListener('input', ev => { const n = ev.target.dataset.n; if (n) { S.shelf[n].name = ev.target.value; save(); } });
let live = null;
$('sets').addEventListener('input', ev => { const k = ev.target.dataset.k; if (!k) return; if (live !== k) { back.push(clone(S.D)); live = k; } S.D[k] = ev.target.type === 'checkbox' ? +ev.target.checked : +ev.target.value; if ($('o-' + k)) $('o-' + k).textContent = show(k, S.D[k]); restyle(); });
$('sets').addEventListener('change', () => { live = null; });
$('sets').addEventListener('click', ev => { const { k, v } = ev.target.dataset; if (!v) return; back.push(clone(S.D)); S.D[k] = v; if (k === 'cs' && v !== 'square' && S.D.cr < 20) S.D.cr = v === 'round' ? 220 : 120; if (k === 'fx') { const q = { outline: [40, 30], inline: [45, 35], stencil: [40, 30], stripe: [40, 18], dot: [55, 15], pixel: [55, 20], shadow: [70, 40] }[v]; if (q) [S.D.fa, S.D.fb] = q; } drawSets(); $('sets').querySelector(`[data-k="${k}"][data-v="${v}"]`)?.focus(); restyle(); });
$('text').oninput = () => { S.text = $('text').value; drawProof(); save(); }; $('text').onchange = () => { drawIdeas(); drawShelf(); };
$('vert').onchange = () => { S.vert = $('vert').checked; drawProof(); save(); }; $('ps').oninput = () => { S.ps = +$('ps').value; $('proof').style.setProperty('--ps', S.ps + 'px'); save(); };
$('proof').onclick = ev => { const s = ev.target.closest('svg'); if (s?.dataset.c) { open(s.dataset.c); $('editBand').scrollIntoView({ block: 'start' }); } };

// ---- 一字の編集 ----
const HINT = { sel: 'クリック：線の選択\nドラッグ：移動、四角いつまみで伸縮\nDelete：削除', h: 'ドラッグ：横線の追加', v: 'ドラッグ：縦線の追加', d: 'ドラッグ：斜め線の追加' };
const wi = b => b[0] === 2 ? 5 : 4, poly = b => K.diag(b[1], b[2], b[3], b[4], B.v*b[5], B.h*b[5], b[6]), tips = b => b[0] === 2 ? [[b[1], b[2]], [b[3], b[4]]] : b[0] ? [[b[1], b[2]], [b[1], b[3]]] : [[b[2], b[1]], [b[3], b[1]]]; // 斜めの線：[2, x, y, x, y, 太さ, 端の切り方]
const cur = () => bars(S.cur) || [], H = () => hist[S.cur] ||= { u: [], r: [] }, snap = () => JSON.stringify(S.edits[S.cur] || null);
function begin() { H().u.push(snap()); if (H().u.length > 80) H().u.shift(); H().r = []; return S.edits[S.cur] = clone(cur()); }
function restore(s) { const v = JSON.parse(s); if (v) S.edits[S.cur] = v; else delete S.edits[S.cur]; sel = -1; changed(); }
function open(c) { if (!c) return; const o = S.cur; S.cur = c; sel = -1; drawEditor(); [o, c].forEach(retile); save(); }
const retile = c => { const t = [...$('grid').children].find(b => b.dataset.c === c); if (t) t.outerHTML = tile(c); };
const changed = () => { cache.clear(); drawEditor(); drawProof(); if ([...$('grid').children].some(b => b.dataset.c === S.cur)) retile(S.cur); else drawGrid(); save(); clearTimeout(gT); gT = setTimeout(() => { drawIdeas(); drawShelf(); }, 500); };
const rect = b => { const t = b[4] * (b[0] ? B.v : B.h) / 2; return b[0] ? [b[1]-t, b[2], b[1]+t, b[3]] : [b[2], b[1]-t, b[3], b[1]+t]; };
function drawEditor() {
  const L = cur(), [a, d, r, t] = B.box; let s = '<g stroke="var(--line)" stroke-width="1.5">'; for (let x = 0; x <= 10; x++) s += `<path d="M${a+(r-a)*x/10} ${1000-t}V${1000-d}M${a} ${1000-d-(t-d)*x/10}H${r}"/>`; s += '</g>';
  const pg = (b, at) => `<polygon ${at} points="${poly(b).map(p => p[0].toFixed(1) + ',' + (1000-p[1]).toFixed(1)).join(' ')}"/>`;
  L.forEach((b, i) => { const look = `fill="${i === sel ? 'var(--acc)' : 'var(--ink)'}" fill-opacity=".72" stroke="var(--bg)" stroke-width="3"`; if (b[0] === 2) { s += pg(b, `data-e="${i}" ${look}`); return; } const q = rect(b); s += `<rect data-e="${i}" x="${q[0]}" y="${1000-q[3]}" width="${q[2]-q[0]}" height="${q[3]-q[1]}" ${look}/>`; });
  if (L[sel]) { tips(L[sel]).forEach(([x, y], j) => { const e = j+2; s += `<rect data-h="${e}" x="${x-24}" y="${1000-y-24}" width="48" height="48" fill="var(--bg)" stroke="var(--acc)" stroke-width="7"/>`; }); }
  if (drag?.n?.[0] === 2) s += pg(drag.n, 'fill="var(--acc)" fill-opacity=".6"'); else if (drag?.n) { const q = rect(drag.n); s += `<rect x="${q[0]}" y="${1000-q[3]}" width="${q[2]-q[0]}" height="${q[3]-q[1]}" fill="var(--acc)" fill-opacity=".6"/>`; }
  $('cv').innerHTML = s; $('cv').style.cursor = tool === 'sel' ? 'default' : 'crosshair';
  $('tools').innerHTML = [['sel', '選ぶ'], ['h', '横線を引く'], ['v', '縦線を引く'], ['d', '斜め線を引く']].map(q => `<button data-t="${q[0]}" aria-pressed="${tool === q[0]}">${q[1]}</button>`).join(''); $('hint').textContent = HINT[tool];
  $('curCh').textContent = S.cur; $('curState').textContent = (S.edits[S.cur] ? '修正済み' : L.length ? '元の線' : '線なし') + `・${L.length}本`;
  const g = glyph(S.cur); $('mini').setAttribute('viewBox', `0 0 ${g.adv} 1000`); $('mini').innerHTML = `<path d="${K.svg(g.c)}"/>`;
  $('undo').disabled = !H().u.length; $('redo').disabled = !H().r.length; $('reset').disabled = !S.edits[S.cur]; $('del').disabled = $('bw').disabled = !L[sel]; const w = Math.round((L[sel]?.[wi(L[sel])] || 1) * 100); $('bw').value = w; $('bwo').textContent = w + '%';
}
const at = ev => { const m = $('cv').getScreenCTM(); return [(ev.clientX-m.e)/m.a, 1000 - (ev.clientY-m.f)/m.d]; }, g5 = v => Math.round(v/5)*5;
function stick(v, dir, skip) { // 他の線の外側・中心に吸着
  let r = g5(v), m = 14; cur().forEach((b, i) => { if (i === skip || b[0] === 2) return; const q = rect(b), c = dir ? [q[0], q[2]] : [q[1], q[3]]; for (const x of c) if (Math.abs(x-v) < m) { m = Math.abs(x-v); r = x; } }); for (const x of dir ? [B.box[0], B.box[2]] : [B.box[1], B.box[3]]) if (Math.abs(x-v) < m) { m = Math.abs(x-v); r = x; } return r; }
$('cv').addEventListener('pointerdown', ev => { if (ev.button) return; ev.preventDefault(); $('cv').focus({ preventScroll: true }); try { $('cv').setPointerCapture(ev.pointerId); } catch {} const p = at(ev), d = ev.target.dataset;
  if (tool !== 'sel') { const v = tool === 'd' ? 2 : tool === 'v' ? 1 : 0; drag = { m: 'new', v, p, n: null }; return; }
  if (d.h) { drag = { m: 'end', e: +d.h, o: clone(cur()[sel]) }; return; }
  sel = d.e === undefined ? -1 : +d.e; drag = sel < 0 ? null : { m: 'mv', p, o: clone(cur()[sel]) }; drawEditor(); });
$('cv').addEventListener('pointermove', ev => { if (!drag) return; const p = at(ev), D = drag;
  if (D.m === 'new' && D.v === 2) { D.n = Math.hypot(p[0]-D.p[0], p[1]-D.p[1]) < 30 ? null : [2, ...D.p.map(g5), ...p.map(g5), 1]; return drawEditor(); }
  if (D.m === 'new') { const v = D.v, a = stick(D.p[v], !v), z = stick(p[v], !v); D.n = Math.abs(a-z) < 20 ? null : [v, g5(D.p[1-v]), Math.min(a, z), Math.max(a, z), 1]; return drawEditor(); }
  if (!D.on) { if (D.m === 'mv' && Math.hypot(p[0]-D.p[0], p[1]-D.p[1]) < 6) return; D.on = 1; begin(); }
  const b = S.edits[S.cur][sel], v = b[0];
  if (v === 2) { const k = D.m === 'end' ? D.e*2-3 : 0; if (k) { const q = p.map(g5), o = k === 1 ? 3 : 1; if (Math.hypot(q[0]-b[o], q[1]-b[o+1]) >= 30) [b[k], b[k+1]] = q; } else [1, 2, 3, 4].forEach(i => { b[i] = D.o[i] + g5(p[(i+1) % 2] - D.p[(i+1) % 2]); }); }
  else if (D.m === 'end') { const z = stick(p[v], !v, sel); b[D.e] = D.e === 2 ? Math.min(z, b[3]-20) : Math.max(z, b[2]+20); }
  else { const c = D.o[1] + p[1-v]-D.p[1-v], t = b[4]*(v ? B.v : B.h)/2, lo = stick(c-t, v, sel); b[1] = lo + t; const l = D.o[3]-D.o[2], s = stick(D.o[2] + p[v]-D.p[v], !v, sel); b[2] = s; b[3] = s + l; }
  cache.clear(); drawEditor(); });
const up = () => { const D = drag; drag = null; if (!D) return; if (D.m === 'new') { if (D.n) { const L = begin(); L.push(D.n); sel = L.length-1; tool = 'sel'; return changed(); } return drawEditor(); } if (D.on) changed(); };
$('cv').addEventListener('pointerup', up); $('cv').addEventListener('pointercancel', up);
const del = () => { if (sel < 0) return; begin().splice(sel, 1); sel = -1; changed(); }, undo = () => { const h = H(); if (h.u.length) { h.r.push(snap()); restore(h.u.pop()); } }, redo = () => { const h = H(); if (h.r.length) { h.u.push(snap()); restore(h.r.pop()); } };
$('cv').addEventListener('keydown', ev => { const k = ev.key, m = ev.ctrlKey || ev.metaKey, a = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, -1], ArrowUp: [0, 1] }[k]; let hit = true; if (m && k.toLowerCase() === 'z') ev.shiftKey ? redo() : undo(); else if (m && k === 'y') redo(); else if (k === 'Delete' || k === 'Backspace') del(); else if (a && sel >= 0) { const b = begin()[sel], s = ev.shiftKey ? 25 : 5, v = b[0]; if (v === 2) [1, 2, 3, 4].forEach(i => { b[i] += a[(i+1) % 2]*s; }); else { b[1] += a[1-v]*s; b[2] += a[v]*s; b[3] += a[v]*s; } changed(); } else hit = false; if (hit) ev.preventDefault(); });
$('tools').onclick = ev => { const t = ev.target.dataset.t; if (t) { tool = t; sel = -1; drawEditor(); } }; $('undo').onclick = undo; $('redo').onclick = redo; $('del').onclick = del;
$('reset').onclick = () => { H().u.push(snap()); H().r = []; restore('null'); };
let bl = false; $('bw').addEventListener('input', () => { if (sel < 0) return; if (!bl) { begin(); bl = true; } const b = S.edits[S.cur][sel]; b[wi(b)] = $('bw').value / 100; changed(); }); $('bw').addEventListener('change', () => { bl = false; });
$('borrow').onclick = () => { const c = [...$('from').value.trim()][0], b = c && bars(c); if (!b) { $('hint').textContent = c ? `「${c}」の線 なし` : '文字を入力'; return; } const q = clone(b); begin().push(...q); changed(); };
$('find').onsubmit = ev => { ev.preventDefault(); open([...$('ch').value.trim()][0]); }; $('grid').onclick = ev => { const b = ev.target.closest('button'); if (b) { open(b.dataset.c); $('editBand').scrollIntoView({ block: 'start' }); } };

// ---- 書き出し ----
async function give(filename, data) {
  if (window.claude?.use) { const d = await window.claude.use('downloads'); if (!d) throw Error('この画面では保存不可'); try { await d.save({ filename, data }); return true; } catch (e) { if (e.code === 'declined') return false; throw Error('保存失敗（' + (e.code || e.message) + '）。少し待って再試行'); } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data])); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3e4); return true;
}
const safe = s => s.replace(/[\\/:*?"<>|\x00-\x1f]/g, '').trim() || 'font';
function path(c) { const p = new opentype.Path(), r = v => v.map(Math.round); for (const k of c) { p.moveTo(...r(k.p)); k.s.forEach(s => s.length > 1 ? p.curveTo(...r(s[0]), ...r(s[1]), ...r(s[2])) : p.lineTo(...r(s[0]))); p.close(); } return p; }
const outChars = () => { const a = new Set(allChars()); for (let i = 0x21; i < 0x7f; i++) { const c = String.fromCharCode(i), w = String.fromCharCode(i + 0xfee0); if (bars(c)) a.add(c); if (bars(w)) a.add(w); } kanjiFor(S.kset).forEach(c => a.add(c)); Object.keys(S.edits).forEach(c => a.add(c)); return [...a].filter(c => bars(c)?.length).sort((x, y) => x.codePointAt(0) - y.codePointAt(0)); };
async function makeFont(it, tick) {
  const D = it.D, G = opentype.Glyph, E = () => new opentype.Path(), adv = Math.round(D.w * 10/9 + D.track), box = path(K.build([[0, 97, 40, 940, 1], [0, 902, 40, 940, 1], [1, 88, 50, 950, .5], [1, 892, 50, 950, .5]], { v: 190, h: 95, box: [40, 50, 940, 950] }, { ...K.DEF, w: D.w }).c);
  const gl = [new G({ name: '.notdef', advanceWidth: adv, path: box }), new G({ name: 'space', unicode: 32, advanceWidth: Math.round(adv/2), path: E() }), new G({ name: 'uni3000', unicode: 0x3000, advanceWidth: adv, path: E() })]; gl[0].unicodes = [];
  if (S.kset !== 'none' && !await kjReady) throw Error('漢字データの読み込み不可。ページの再読み込みが必要');
  const cs = outChars(), sub = []; let t = performance.now();
  for (let i = 0; i < cs.length; i++) { const c = cs[i], u = c.codePointAt(0), g = K.build(bars(c), B, D, bopt(c)); gl.push(new G({ name: 'uni' + u.toString(16).toUpperCase().padStart(4, '0'), unicode: u, advanceWidth: g.adv, path: path(g.c) })); if ((ROT.replace('()', '') + MOV + SML).includes(c)) sub.push([gl.length-1, c]); if (performance.now() - t > 40) { tick(i / cs.length); await new Promise(r => setTimeout(r)); t = performance.now(); } }
  const pairs = sub.map(([i, c]) => { const g = K.build(vbars(c), B, D, { mono: true }), q = new G({ name: gl[i].name + '.vert', advanceWidth: g.adv, path: path(g.c) }); q.unicodes = []; gl.push(q); return { sub: i, by: gl.length-1 }; });
  const name = it.name.trim() || 'カクカク', asc = /^[\x20-\x7e]+$/.test(name) ? name : 'Kakukaku ' + String(it.id).padStart(3, '0'), wt = D.v < 60 ? 200 : D.v < 100 ? 300 : D.v < 200 ? 400 : D.v < 250 ? 700 : 900;
  const f = new opentype.Font({ familyName: asc, styleName: 'Regular', unitsPerEm: 1000, ascender: 1000, descender: -1, glyphs: gl, version: 'Version 1.000', ...(cs.some(isK) ? { copyright: 'Kanji modified from 851Gkktt (c) 8:51:22 pm', license: 'Modification, redistribution and commercial use permitted. Ask the author of 851Gkktt before selling this font.', licenseURL: 'https://pm85122.onamae.jp/851fontTerm.html' } : {}) });
  f.descender = 0; f.names.fontFamily.ja = name; f.names.fullName = { en: asc, ja: name }; f.names.postScriptName = { en: asc.replace(/[^A-Za-z0-9]/g, '') + '-Regular' };
  Object.assign(f.tables.os2 ||= {}, { usWeightClass: wt, ulCodePageRange1: 1 | 1 << 17 }); for (const s of ['DFLT', 'hani', 'kana']) pairs.forEach(q => f.substitution.addSingle('vert', q, s)); tick(1); await new Promise(r => setTimeout(r));
  return { buf: f.toArrayBuffer(), n: cs.length };
}
const bar = r => { $('prog').hidden = r === null; if (r !== null) $('prog').firstChild.style.width = r*100 + '%'; };
let busy = false; async function job(f) { if (busy) return; busy = true; try { await f(); } catch (e) { say('書き出し失敗：' + e.message); } bar(null); busy = false; }
const exportOne = it => job(async () => { say('作成中…'); const f = await makeFont(it, bar); say(await give(safe(it.name) + '.otf', f.buf) ? `「${it.name}」の書き出し 完了（${f.n}字）` : '保存の中止'); });
const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function zip(files) { const te = new TextEncoder(), parts = [], dir = []; let at = 0; for (const [n, buf] of files) { const nm = te.encode(n), d = new Uint8Array(buf); let c = ~0; for (const x of d) c = crcT[(c ^ x) & 255] ^ (c >>> 8); c = ~c >>> 0; const h = new DataView(new ArrayBuffer(30)); [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x800, 2], [12, 0x5a21, 2], [14, c, 4], [18, d.length, 4], [22, d.length, 4], [26, nm.length, 2]].forEach(([o, v, s]) => s === 4 ? h.setUint32(o, v, true) : h.setUint16(o, v, true)); const e = new DataView(new ArrayBuffer(46)); [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x800, 2], [14, 0x5a21, 2], [16, c, 4], [20, d.length, 4], [24, d.length, 4], [28, nm.length, 2], [42, at, 4]].forEach(([o, v, s]) => s === 4 ? e.setUint32(o, v, true) : e.setUint16(o, v, true)); parts.push(h, nm, d); dir.push(e, nm); at += 30 + nm.length + d.length; } const dl = dir.reduce((a, b) => a + b.byteLength, 0), z = new DataView(new ArrayBuffer(22)); z.setUint32(0, 0x06054b50, true); z.setUint16(8, files.length, true); z.setUint16(10, files.length, true); z.setUint32(12, dl, true); z.setUint32(16, at, true); return new Blob([...parts, ...dir, z]); }
$('zip').onclick = () => job(async () => { const L = S.shelf.slice(), out = [], used = new Set(); for (let i = 0; i < L.length; i++) { say(`作成中… ${i+1} / ${L.length}`); const f = await makeFont(L[i], r => bar((i+r)/L.length)); let n = safe(L[i].name); while (used.has(n)) n += '_' + L[i].id; used.add(n); out.push([n + '.otf', f.buf]); } say(await give('カクカクフォント集.zip', zip(out)) ? `${L.length}書体の書き出し 完了` : '保存の中止'); });

// ---- 読み込み・保存 ----
$('loadFont').onclick = () => $('fontFile').click(); $('openBtn').onclick = () => $('openFile').click();
$('saveBtn').onclick = async () => { if (!S) return; try { if (await give('フォント工房の作業.json', JSON.stringify({ ...S, base: S.base || B }))) say('作業の保存 完了'); } catch (e) { say(e.message); } };
function fromFont(buf) {
  const f = opentype.parse(buf), k = 1000 / f.unitsPerEm, g = {}; let ng = 0;
  for (let i = 0; i < f.glyphs.length; i++) { const q = f.glyphs.get(i), us = (q.unicodes || []).filter(u => u > 32 && u !== 0x3000 && u !== 0xa0); if (!us.length) continue; const cs = []; let c; for (const m of q.path.commands) { if (m.type === 'M') cs.push(c = [[m.x*k, m.y*k]]); else if (m.type !== 'Z') { if (m.x1 !== undefined) c.push([m.x1*k, m.y1*k]); c.push([m.x*k, m.y*k]); } } const p = cs.map(c => c.filter((a, i) => { const b = c[(i+1) % c.length]; return a[0] !== b[0] || a[1] !== b[1]; })).filter(c => c.length > 2); if (!p.length) continue; if (K.orth(p) > .02) { ng++; continue; } us.forEach(u => { g[String.fromCodePoint(u)] = p; }); }
  const n = Object.keys(g).length; if (!n || ng > n) throw Error('対象外のフォント。対応：縦線と横線だけの字形');
  const list = [...new Set(Object.values(g))], [v, h] = K.stems(list), bb = {}; list.forEach(p => { const x = p.flat().map(a => a[0]), y = p.flat().map(a => a[1]), s = [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)].map(a => Math.round(a/5)*5).join(); bb[s] = (bb[s] || 0) + 1; });
  const box = Object.entries(bb).sort((a, b) => b[1]-a[1])[0][0].split(',').map(Number), m = new Map(list.map(p => [p, K.analyze(p, v, h)])), r = { v, h, box, g: {} }; for (const c in g) r.g[c] = m.get(g[c]); return { r, n, ng };
}
$('fontFile').onchange = async ev => { const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; try { const { r, n, ng } = fromFont(await f.arrayBuffer()); const keep = S?.shelf || [], no = S?.n || 1; S = { ...fresh(), shelf: keep, n: no, base: r }; B = r; S.D = orig(); S.cur = Object.keys(r.g)[0]; ideas = []; back = []; hist = {}; cache.clear(); drawAll(); save(); say(`${f.name}：${n}字の読み込み 完了` + (ng ? `、対象外 ${ng}字` : '')); } catch (e) { S ? say('読み込み失敗：' + e.message) : $('proof').textContent = '読み込み失敗：' + e.message; } };
const okBars = b => Array.isArray(b) && b.every(q => Array.isArray(q) && (q[0] === 2 ? q.length === 6 || q.length === 7 : q.length === 5) && q.every(Number.isFinite));
const okG = g => g && typeof g === 'object' && Object.entries(g).every(([c, b]) => [...c].length === 1 && okBars(b));
const okBase = b => b && b.v > 0 && b.h > 0 && Array.isArray(b.box) && b.box.length === 4 && b.box.every(Number.isFinite) && okG(b.g);
function cleanD(d) { const o = orig(); for (const [, , ks] of GROUPS) for (const [k, , a] of ks) if (d && (typeof a === 'object' ? Object.hasOwn(a, d[k]) : Number.isFinite(d[k]))) o[k] = d[k]; return o; }
function accept(q) { if (!q || q.v !== 3 || !okG(q.edits || {}) || (q.base && !okBase(q.base))) return false; const f = fresh(); if (q.base) B = f.base = q.base; if (!B) return false; f.edits = q.edits || {}; for (const k of ['text', 'cur', 'mode']) if (typeof q[k] === 'string') f[k] = q[k]; f.cur = [...f.cur][0] || 'あ'; f.vert = !!q.vert; if (Object.hasOwn(KSET, q.kset)) f.kset = q.kset; if (Object.hasOwn(KINDS, q.kind)) f.kind = q.kind; if (Number.isInteger(q.page)) f.page = q.page; if (Number.isFinite(q.ps)) f.ps = q.ps; GROUPS.forEach(g => { f.lock[g[0]] = !!q.lock?.[g[0]]; }); f.D = cleanD(q.D); f.shelf = (Array.isArray(q.shelf) ? q.shelf : []).map((s, i) => ({ id: Number.isInteger(s.id) ? s.id : i+1, name: String(s.name || '').slice(0, 30), D: cleanD(s.D) })); f.n = Math.max(1, ...f.shelf.map(s => s.id+1), Number.isInteger(q.n) ? q.n : 1); S = f; return true; }
$('openFile').onchange = async ev => { const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; const old = [B, S]; try { if (!accept(JSON.parse(await f.text()))) throw 0; ideas = []; back = []; hist = {}; cache.clear(); drawAll(); save(); say('作業の読み込み 完了'); } catch { [B, S] = old; say('読み込み失敗。対応ファイル：フォント工房の .json'); } };
const kjReady = fetch('kaku-kanji.json').then(r => { if (!r.ok) throw 0; return r.json(); }).then(a => { const o = {}; for (const [c, ...b] of a) if (okBars(b)) o[c] = b; KJ = o; cache.clear(); if (S) { drawProof(); drawIdeas(); drawShelf(); drawEditor(); drawGrid(); } return true; }).catch(() => false);
async function start(d) {
  try { const r = await fetch('kaku-base.json'); if (r.ok) { const b = await r.json(); if (okBase(b)) B = b; } } catch {}
  let q = d?.S; if (!q) { try { q = await rd(); } catch {} }
  if (!accept(q)) { if (!B) { $('wait').textContent = '「自作フォントを読み込む」から開始（対応：縦線と横線だけの .ttf / .otf）'; document.body.classList.add('empty'); return; } S = fresh(); S.D = orig(); }
  drawAll();
}
document.querySelectorAll('section').forEach(s => { s.addEventListener('click', ev => { if (!S) { ev.stopImmediatePropagation(); ev.preventDefault(); } }, true); s.addEventListener('input', ev => { if (!S) ev.stopImmediatePropagation(); }, true); s.addEventListener('change', ev => { if (!S) ev.stopImmediatePropagation(); }, true); });
if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data);
}
