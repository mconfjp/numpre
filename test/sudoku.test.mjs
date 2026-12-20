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
