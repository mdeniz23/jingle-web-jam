import test from 'node:test';
import assert from 'node:assert/strict';
import { stepGyro } from '../js/puzzles.js';

const state = angle => ({ angle, speed: 0, time: 0, stable: 0 });

test('Kumanda olmadan jiroskop kendiliğinden kilitlenmez', () => {
  for (const start of [-24, 24]) {
    const v = state(start);
    for (let i = 0; i < 900; i++) stepGyro(v, 0, 1/60);
    assert.ok(!v.done);
    assert.ok(Math.abs(v.angle) <= 55);
  }
});

test('Ters itki açıyı düzeltir, sınır dışındaki süre ilerlemeyi azaltır', () => {
  const v = state(24);
  v.stable = 2;
  stepGyro(v, -1, .05);
  assert.ok(v.speed < 0 && v.angle < 24);
  assert.ok(v.stable < 2);
});

test('İki yönden de farklı kare hızlarında dört saniye dengede kalınabilir', () => {
  for (const fps of [30, 60, 120]) {
    for (const initial of [-24, 24]) {
      const v = state(initial);
      for (let i = 0; i < fps * 12 && !v.done; i++) {
        const offset = v.angle + v.speed * .32;
        stepGyro(v, Math.abs(offset) > 1 ? -Math.sign(offset) : 0, 1/fps);
      }
      assert.equal(v.done, true);
      assert.ok(v.time >= 4);
      assert.equal(v.stable, 4);
      assert.equal(v.angle, 0);
    }
  }
});
