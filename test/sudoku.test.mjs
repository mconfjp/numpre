import test from 'node:test';
import assert from 'node:assert/strict';
import { generate, grade, countSolutions, daily, dailyLevel, LEVELS, UNITS } from '../src/sudoku.js';

const validSolution = g => UNITS.every(u => new Set(u.map(i => g[i])).size === 9 && u.every(i => g[i] >= 1 && g[i] <= 9));

for (const level of LEVELS) {
  test(`${level}: 解が一つ・難易度どおり・採点の置き方が正しい`, () => {
    for (let k = 0; k < 6; k++) {
      const p = generate(level, `test-${level}-${k}`);
      assert.equal(countSolutions(p.givens, 2), 1);
      assert.ok(validSolution(p.solution));
      assert.ok(p.givens.every((v, i) => !v || v === p.solution[i]));
      assert.equal(p.level, level);
      const g = grade(p.givens);
      assert.ok(g.grid.every((v, i) => !v || v === p.solution[i]), '採点中に間違った数字を置いた');
    }
  });
}

test('今日の1問は日付で決まる', () => {
  assert.deepEqual(daily('2026-12-20').givens, daily('2026-12-20').givens);
  assert.notDeepEqual(daily('2026-12-20').givens, daily('2026-12-21').givens);
  assert.equal(dailyLevel('2026-12-21'), 'easy'); // 月曜
  assert.equal(dailyLevel('2026-12-20'), 'oni');  // 日曜
});

test('採点：シングルだけで解ける盤面は easy', () => {
  const p = generate('easy', 'easy-check');
  assert.deepEqual(grade(p.givens).techniques.filter(t => !t.endsWith('single')), []);
});

test('ヒント：次に決まる数字は正解と一致し、かんたんならシングルで決まる', async () => {
  const { nextHint } = await import('../src/sudoku.js');
  for (const level of LEVELS) {
    const p = generate(level, 'hint-' + level);
    const h = nextHint(p.givens);
    if (!h) continue; // 鬼の一部は上級手筋が要る
    assert.equal(h.place[1], p.solution[h.place[0]]);
    assert.equal(p.givens[h.place[0]], 0);
    if (level === 'easy') assert.ok(h.id.endsWith('single'));
  }
  // 解きかけの盤面からも出る
  const p = generate('hard', 'hint-mid');
  const v = p.givens.slice(); let n = 0;
  for (let i = 0; i < 81 && n < 10; i++) if (!v[i]) { v[i] = p.solution[i]; n++; }
  const h = nextHint(v);
  assert.ok(h && h.place[1] === p.solution[h.place[0]] && !v[h.place[0]]);
});
