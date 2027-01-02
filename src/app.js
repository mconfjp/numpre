// 盤面のUI。ページの #game の data 属性で動きを変える:
//   data-level   : 新しく作る問題の難易度
//   data-puzzle  : 決まった問題（今日の1問）。81文字、0は空き
//   data-key     : 途中経過を保存するキー
import { generate, solve, grade, nextHint, PEERS, TECHNIQUES, LEVEL_NAMES, fromStr } from './sudoku.js';

const $ = id => document.getElementById(id);
const root = $('game');
const cfg = root.dataset;
const KEY = 'numpre:' + (cfg.key || 'free');
const fmt = t => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
const rc = i => [Math.floor(i / 9), i % 9];
let S = null;
let H = null; // 進行中のヒント（保存しない）

// first=true のときは、ページに埋め込んだ問題を使う（読み込み時に問題を作らないので速い）
function fresh(first) {
  let p;
  const fixed = cfg.puzzle || (first && cfg.first);
  if (fixed) {
    const giv = fromStr(fixed);
    p = { givens: giv, solution: solve(giv), level: cfg.lv || cfg.level, techniques: (cfg.tech || '').split(',').filter(Boolean) };
  } else p = generate(cfg.level || 'mid');
  return { level: p.level, sol: p.solution, giv: p.givens, tech: p.techniques, val: p.givens.slice(),
    notes: Array.from({ length: 81 }, () => []), sel: p.givens.indexOf(0), memo: false, miss: 0, hints: 0, t: 0, hist: [], done: false };
}
function newGame() { S = fresh(); H = null; say(''); $('win').hidden = true; render(); save(); }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.sol && s.val && (!cfg.puzzle || s.giv.join('') === cfg.puzzle)) return s;
  } catch (e) {}
  return null;
}

function push() { S.hist.push({ val: S.val.slice(), notes: S.notes.map(n => n.slice()) }); if (S.hist.length > 200) S.hist.shift(); }
function input(v) {
  const i = S.sel; if (S.done || i < 0 || S.giv[i]) return;
  if (S.memo) {
    if (S.val[i]) return; push();
    const n = S.notes[i], k = n.indexOf(v); k < 0 ? n.push(v) : n.splice(k, 1); n.sort();
  } else {
    if (S.val[i] === v) return; push(); clearHint(); S.val[i] = v; S.notes[i] = [];
    if (v !== S.sol[i]) S.miss++;
    else PEERS[i].forEach(p => { const k = S.notes[p].indexOf(v); if (k >= 0) S.notes[p].splice(k, 1); });
  }
  render(i); check(); save();
}
function erase() { const i = S.sel; if (S.done || i < 0 || S.giv[i] || (!S.val[i] && !S.notes[i].length)) return; push(); clearHint(); S.val[i] = 0; S.notes[i] = []; render(); save(); }
function undo() { const h = S.hist.pop(); if (!h || S.done) return; clearHint(); S.val = h.val; S.notes = h.notes; render(); save(); }
// ---- 記録（端末の中だけ） ----
const STATS = 'numpre:stats';
const loadStats = () => { try { return JSON.parse(localStorage.getItem(STATS)) || {}; } catch (e) { return {}; } };
const saveStats = st => { try { localStorage.setItem(STATS, JSON.stringify(st)); } catch (e) {} };
const localDate = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const dailyDate = () => (cfg.key || '').startsWith('daily-') ? cfg.key.slice(6) : null;
function streakOf(days) {
  // 今日（まだなら昨日）から遡って、続けてクリアした日数
  const d = new Date(); if (!days[localDate(d)]) d.setDate(d.getDate() - 1);
  let n = 0; while (days[localDate(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function record() {
  const st = loadStats();
  st.levels ||= {}; const L = st.levels[S.level] ||= { solved: 0, best: null };
  L.solved++;
  const newBest = L.best == null || S.t < L.best; if (newBest) L.best = S.t;
  let streak = 0; const dd = dailyDate();
  if (dd) { st.daily ||= {}; st.daily[dd] = { t: S.t, miss: S.miss, hints: S.hints || 0 }; streak = streakOf(st.daily); }
  saveStats(st);
  return { L, newBest, streak };
}
function shareText(streak) {
  const dd = dailyDate(), lv = LEVEL_NAMES[S.level] || '', res = `${fmt(S.t)}・ミス${S.miss}・ヒント${S.hints || 0}`;
  return dd
    ? `ナンプレ 今日の1問 ${dd.replace(/-/g, '/')}（${lv}）\n${res}${streak > 1 ? `\n${streak}日連続` : ''}\n${location.origin}/daily/${dd}/`
    : `ナンプレ ${lv}をクリア\n${res}\n${location.origin}/${S.level}/`;
}
async function copy(text, btn) {
  try { await navigator.clipboard.writeText(text); }
  catch (e) { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); try { document.execCommand('copy'); } catch (e2) {} t.remove(); }
  btn.textContent = 'コピーしました';
  setTimeout(() => { btn.textContent = '結果をコピー'; }, 2000);
}

// ヒントは3段階：①テクニック名と見る範囲 → ②マス → ③答え
function clearHint() { H = null; say(''); }
function say(text, link) {
  const box = $('hintbox'); box.textContent = text;
  if (link) { box.append(' '); const a = document.createElement('a'); a.href = link.href; a.textContent = link.text; box.append(a); }
}
function reveal(i) {
  push(); H = null; S.val[i] = S.sol[i]; S.notes[i] = []; S.sel = i; S.hints++;
  render(i); say(`ここは ${S.sol[i]} です。`); check(); save();
}
function hint() {
  if (S.done) return;
  const wrong = S.val.map((v, i) => v && v !== S.sol[i] ? i : -1).filter(i => i >= 0);
  if (wrong.length) { H = { cells: { tgt: wrong } }; S.sel = wrong[0]; render(); say('赤いマスが間違っています。先に直しましょう。'); return; }
  if (!H || !H.info) {
    const info = nextHint(S.val);
    if (!info) { // 上級の手筋が要る局面
      const e = [...Array(81).keys()].filter(k => !S.val[k]);
      if (e.length) reveal(e[Math.floor(Math.random() * e.length)]);
      return;
    }
    const cells = info.pattern ? { key: info.pattern.keys, elim: info.pattern.elim } : { area: info.unit };
    H = { info, stage: 1, cells };
    render();
    const link = info.page ? { href: `/how-to-solve/${info.page}/`, text: '解き方を見る' } : null;
    say(info.pattern
      ? `次の一手は「${info.name}」。青いマスの形から、斜線のマスにある ${info.pattern.digits.join('・')} の候補を消せます。すると次の数字が決まります。`
      : `次の一手は「${info.name}」。青い範囲を見てみましょう。`, link);
    return;
  }
  if (H.stage === 1) {
    H.stage = 2; H.cells.tgt = [H.info.place[0]]; S.sel = H.info.place[0];
    render(); say('このマスに入る数字を考えてみましょう。もう一度押すと答えを表示します。');
    return;
  }
  const i = H.info.place[0]; H = null; reveal(i);
}
function check() {
  if (!S.val.every((v, i) => v === S.sol[i])) return;
  S.done = true; save();
  $('wmsg').textContent = `タイム ${fmt(S.t)}・ミス ${S.miss}回・ヒント ${S.hints || 0}回`;
  const r = record();
  const rec = [`${LEVEL_NAMES[S.level]}のベスト ${fmt(r.L.best)}${r.newBest && r.L.solved > 1 ? '（更新！）' : ''}`, `クリア ${r.L.solved}回`];
  if (r.streak) rec.push(`今日の1問 ${r.streak}日連続`);
  $('wrec').replaceChildren(...rec.map(x => { const sp = document.createElement('span'); sp.textContent = x; return sp; }));
  $('share').onclick = () => copy(shareText(r.streak), $('share'));
  const t = (S.tech || []).map(id => TECHNIQUES[id]).filter(Boolean);
  const box = $('wtech'); box.textContent = '';
  if (t.length) {
    const p = document.createElement('p'); p.textContent = 'この問題で要るテクニック'; box.append(p);
    const ul = document.createElement('ul');
    for (const x of t) {
      const li = document.createElement('li');
      if (x.page) { const a = document.createElement('a'); a.href = `/how-to-solve/${x.page}/`; a.textContent = x.name; li.append(a); }
      else li.textContent = x.name;
      ul.append(li);
    }
    box.append(ul);
  }
  setTimeout(() => { $('win').hidden = false; $('again').focus(); }, 400);
}

function render(pop) {
  const sel = S.sel, sv = sel >= 0 ? S.val[sel] : 0, pr = new Set(sel >= 0 ? PEERS[sel] : []);
  $('board').innerHTML = S.val.map((v, i) => {
    const cl = ['c'];
    if (!S.giv[i] && v) cl.push('u');
    if (v && v !== S.sol[i]) cl.push('bad');
    if (i === sel) cl.push('sel'); else if (!H && sv && v === sv) cl.push('same'); else if (!H && pr.has(i)) cl.push('peer');
    if (i === pop) cl.push('pop');
    if (H && H.cells) for (const k of ['area', 'key', 'elim', 'tgt']) if (H.cells[k]?.includes(i)) cl.push(k);
    const [r, c] = rc(i);
    const inner = v ? v : S.notes[i].length ? `<span class="n">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => `<i>${S.notes[i].includes(k) ? k : ''}</i>`).join('')}</span>` : '';
    return `<button class="${cl.join(' ')}" data-i="${i}" aria-label="${r + 1}行${c + 1}列 ${v || '空き'}">${inner}</button>`;
  }).join('');
  const cnt = Array(10).fill(0); S.val.forEach((v, i) => { if (v && v === S.sol[i]) cnt[v]++; });
  $('pad').innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => `<button data-v="${k}" ${cnt[k] >= 9 ? 'disabled' : ''}>${k}<small>${9 - cnt[k]}</small></button>`).join('');
  $('pad').classList.toggle('memo', S.memo);
  $('memo').setAttribute('aria-pressed', S.memo);
  $('miss').textContent = S.miss;
  $('time').textContent = fmt(S.t);
  $('lvname').textContent = LEVEL_NAMES[S.level] || '';
}

$('board').addEventListener('click', e => { const c = e.target.closest('.c'); if (!c) return; S.sel = +c.dataset.i; render(); });
$('pad').addEventListener('click', e => { const p = e.target.closest('button'); if (p && !p.disabled) input(+p.dataset.v); });
$('undo').onclick = undo; $('erase').onclick = erase; $('hint').onclick = hint;
$('memo').onclick = () => { S.memo = !S.memo; render(); save(); };
const nb = $('new');
if (cfg.puzzle) nb.hidden = true; else nb.onclick = newGame;
$('again').onclick = () => { if (cfg.puzzle) $('win').hidden = true; else newGame(); };
addEventListener('keydown', e => {
  if (!S || e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input,textarea')) return;
  const k = e.key;
  if (/^[1-9]$/.test(k)) { input(+k); e.preventDefault(); }
  else if (k === '0' || k === 'Backspace' || k === 'Delete') { erase(); e.preventDefault(); }
  else if (k === 'm' || k === 'M') { S.memo = !S.memo; render(); }
  else if (k.startsWith('Arrow') && !e.target.closest('a')) {
    const i = S.sel < 0 ? 0 : S.sel, [r, c] = rc(i);
    const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k];
    S.sel = ((r + d[0] + 9) % 9) * 9 + ((c + d[1] + 9) % 9); render(); e.preventDefault();
  }
});
setInterval(() => { if (S && !S.done && !document.hidden) { S.t++; $('time').textContent = fmt(S.t); if (S.t % 5 === 0) save(); } }, 1000);

S = load() || fresh(true);
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
