// ナンプレの中核ロジック。ブラウザ（/sudoku.js）とビルド・テスト（Node）の両方から読む。
// 盤面は長さ81の配列、0は空き。

export const UNITS = (() => {
  const u = [];
  for (let r = 0; r < 9; r++) u.push([...Array(9)].map((_, c) => r * 9 + c));
  for (let c = 0; c < 9; c++) u.push([...Array(9)].map((_, r) => r * 9 + c));
  for (let b = 0; b < 9; b++) {
    const r0 = Math.floor(b / 3) * 3, c0 = (b % 3) * 3;
    u.push([...Array(9)].map((_, k) => (r0 + Math.floor(k / 3)) * 9 + c0 + (k % 3)));
  }
  return u;
})();
export const PEERS = [...Array(81)].map((_, i) => {
  const s = new Set();
  for (const u of UNITS) if (u.includes(i)) u.forEach(p => s.add(p));
  s.delete(i);
  return [...s];
});
const ALL = 0x3fe; // ビット1〜9
const bit = v => 1 << v;
const pop = m => { let n = 0; while (m) { m &= m - 1; n++; } return n; };
const digits = m => { const d = []; for (let v = 1; v < 10; v++) if (m & bit(v)) d.push(v); return d; };

// ---- 乱数（日付などから同じ問題を再現できるようにシード付き） ----
export function hash(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return h >>> 0;
}
export function rng(seed) {
  let a = typeof seed === 'string' ? hash(seed) : seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---- 解の数え上げ（候補が最少のマスから探す） ----
function candMask(g, i) { let m = ALL; for (const p of PEERS[i]) if (g[p]) m &= ~bit(g[p]); return m; }
export function countSolutions(g, limit = 2, out = null) {
  g = g.slice();
  let n = 0;
  (function go() {
    let best = -1, bm = 0, bc = 10;
    for (let i = 0; i < 81; i++) if (!g[i]) {
      const m = candMask(g, i), c = pop(m);
      if (!c) return;
      if (c < bc) { best = i; bm = m; bc = c; if (c === 1) break; }
    }
    if (best < 0) { n++; if (out && !out.length) out.push(...g); return; }
    for (const v of digits(bm)) { g[best] = v; go(); if (n >= limit) break; }
    g[best] = 0;
  })();
  return n;
}
export function solve(g) { const out = []; return countSolutions(g, 1, out) === 1 ? out : null; }

// ---- 人間の解き方で採点する ----
// 簡単なテクニックから順に試し、使った中で一番難しいものが難易度になる。
export const TECHNIQUES = {
  'hidden-single': { name: '隠れシングル', level: 'easy', page: 'kihon' },
  'naked-single': { name: '裸のシングル', level: 'easy', page: 'kihon' },
  'locked': { name: 'ロックされた候補', level: 'mid', page: 'locked-candidates' },
  'naked-pair': { name: '予約（ネイキッドペア）', level: 'hard', page: 'pairs' },
  'hidden-pair': { name: '隠れペア', level: 'hard', page: 'pairs' },
  'naked-triple': { name: '三つ組（ネイキッドトリプル）', level: 'hard', page: 'pairs' },
  'x-wing': { name: 'Xウィング', level: 'oni', page: 'x-wing' },
  'advanced': { name: 'さらに上級の手筋', level: 'oni', page: null },
};
export const LEVELS = ['easy', 'mid', 'hard', 'oni'];
export const LEVEL_NAMES = { easy: 'かんたん', mid: 'ふつう', hard: 'むずい', oni: '鬼' };

export function grade(givens) {
  const g = givens.slice(), c = new Array(81).fill(0), used = new Set();
  for (let i = 0; i < 81; i++) if (!g[i]) c[i] = candMask(g, i);
  const place = (i, v) => { g[i] = v; c[i] = 0; for (const p of PEERS[i]) c[p] &= ~bit(v); };
  const elim = (cells, mask) => { let ch = false; for (const i of cells) if (c[i] & mask) { c[i] &= ~mask; ch = true; } return ch; };

  const steps = [
    ['hidden-single', () => {
      for (const u of UNITS) for (let v = 1; v < 10; v++) {
        const cs = u.filter(i => c[i] & bit(v));
        if (cs.length === 1) { place(cs[0], v); return true; }
      }
    }],
    ['naked-single', () => {
      for (let i = 0; i < 81; i++) if (!g[i] && pop(c[i]) === 1) { place(i, digits(c[i])[0]); return true; }
    }],
    ['locked', () => {
      for (const u of UNITS) for (let v = 1; v < 10; v++) {
        const cs = u.filter(i => c[i] & bit(v));
        if (cs.length < 2) continue;
        for (const w of UNITS) if (w !== u && cs.every(i => w.includes(i)) && elim(w.filter(i => !cs.includes(i)), bit(v))) return true;
      }
    }],
    ['naked-pair', () => {
      for (const u of UNITS) {
        const cs = u.filter(i => pop(c[i]) === 2);
        for (let a = 0; a < cs.length; a++) for (let b = a + 1; b < cs.length; b++)
          if (c[cs[a]] === c[cs[b]] && elim(u.filter(i => i !== cs[a] && i !== cs[b]), c[cs[a]])) return true;
      }
    }],
    ['hidden-pair', () => {
      for (const u of UNITS) for (let v = 1; v < 10; v++) for (let w = v + 1; w < 10; w++) {
        const a = u.filter(i => c[i] & bit(v)), b = u.filter(i => c[i] & bit(w));
        if (a.length === 2 && b.length === 2 && a[0] === b[0] && a[1] === b[1]) {
          const m = bit(v) | bit(w);
          if (c[a[0]] !== m || c[a[1]] !== m) { c[a[0]] = m; c[a[1]] = m; return true; }
        }
      }
    }],
    ['naked-triple', () => {
      for (const u of UNITS) {
        const cs = u.filter(i => c[i] && pop(c[i]) <= 3);
        for (let a = 0; a < cs.length; a++) for (let b = a + 1; b < cs.length; b++) for (let d = b + 1; d < cs.length; d++) {
          const m = c[cs[a]] | c[cs[b]] | c[cs[d]], t = [cs[a], cs[b], cs[d]];
          if (pop(m) === 3 && elim(u.filter(i => !t.includes(i)), m)) return true;
        }
      }
    }],
    ['x-wing', () => {
      for (let v = 1; v < 10; v++) for (const [lines, cross] of [[UNITS.slice(0, 9), i => i % 9], [UNITS.slice(9, 18), i => Math.floor(i / 9)]]) {
        const two = lines.map(u => u.filter(i => c[i] & bit(v))).filter(cs => cs.length === 2);
        for (let a = 0; a < two.length; a++) for (let b = a + 1; b < two.length; b++) {
          const [p, q] = two[a].map(cross);
          if (two[b].map(cross).join() !== [p, q].join()) continue;
          const keep = [...two[a], ...two[b]];
          // 行で見つけたら列から、列で見つけたら行から消す
          const crossUnits = lines[0][1] - lines[0][0] === 1 ? [UNITS[9 + p], UNITS[9 + q]] : [UNITS[p], UNITS[q]];
          if (elim(crossUnits.flat().filter(i => !keep.includes(i)), bit(v))) return true;
        }
      }
    }],
  ];

  for (;;) {
    if (g.every(Boolean)) break;
    if (c.some((m, i) => !g[i] && !m)) break; // 矛盾（一意解の問題では起きない）
    let progressed = false;
    for (const [id, fn] of steps) if (fn()) { used.add(id); progressed = true; break; }
    if (!progressed) break;
  }
  const solved = g.every(Boolean);
  if (!solved) used.add('advanced');
  const order = Object.keys(TECHNIQUES);
  const techniques = order.filter(t => used.has(t));
  const level = techniques.reduce((lv, t) => LEVELS.indexOf(TECHNIQUES[t].level) > LEVELS.indexOf(lv) ? TECHNIQUES[t].level : lv, 'easy');
  return { solved, techniques, level, grid: g };
}

// ---- 問題を作る ----
const MIN_GIVENS = { easy: 34, mid: 28, hard: 24, oni: 22 };
function fullGrid(r) {
  const g = new Array(81).fill(0);
  (function fill(i) {
    if (i === 81) return true;
    for (const v of shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], r)) {
      if (PEERS[i].every(p => g[p] !== v)) { g[i] = v; if (fill(i + 1)) return true; }
    }
    g[i] = 0; return false;
  })(0);
  return g;
}
// 目標の難易度を超えない範囲で、解が一つのまま穴を開けていく。
export function generate(level = 'mid', seed = Date.now() ^ Math.floor(Math.random() * 1e9), maxTries = 80) {
  const r = rng(seed), cap = LEVELS.indexOf(level);
  let fallback = null;
  for (let t = 0; t < maxTries; t++) {
    const solution = fullGrid(r), givens = solution.slice();
    let left = 81;
    for (const i of shuffle([...Array(81).keys()], r)) {
      if (left <= MIN_GIVENS[level]) break;
      const v = givens[i]; givens[i] = 0;
      if (countSolutions(givens, 2) !== 1 || LEVELS.indexOf(grade(givens).level) > cap) givens[i] = v; else left--;
    }
    const gr = grade(givens);
    const result = { givens, solution, level: gr.level, techniques: gr.techniques, seed };
    if (gr.level === level) return result;
    if (!fallback || LEVELS.indexOf(gr.level) > LEVELS.indexOf(fallback.level)) fallback = result;
  }
  return fallback;
}

// 今日の1問：曜日で難易度を変える（月火=かんたん、水木=ふつう、金土=むずい、日=鬼）
export function dailyLevel(date) {
  const d = new Date(date + 'T00:00:00Z').getUTCDay();
  return ['oni', 'easy', 'easy', 'mid', 'mid', 'hard', 'hard'][d];
}
export function daily(date) { return generate(dailyLevel(date), 'numpre-daily-' + date); }

export const toStr = g => g.join('');
export const fromStr = s => [...s].map(Number);
