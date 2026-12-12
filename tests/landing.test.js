// Paraşütle iniş ve eve giden parkur
import test from 'node:test';
import assert from 'node:assert/strict';
import { W, FALL, DEBRIS, SOLIDS, GIFTS, START, DOOR, newLander, stepFall, stepRun } from '../js/landing.js';

const DT = 1 / 60;
test('paraşüt kendiliğinden iner ve parkurla devam eder', () => {
  const p = newLander();
  let t = 0;
  while (p.room === 'fall' && t < 60) { stepFall(p, {}, DT); t += DT; }
  assert.equal(p.room, 'run');
  assert.ok(t > 18 && t < 28, `iniş ${t.toFixed(1)} sn`);
  while (p.chute && t < 60) { stepRun(p, {}, DT); t += DT; }
  assert.equal(p.ground, true);
  assert.equal(p.x, START);
});

test('yanan parça çarpınca savurur ama oyunu bitirmez', () => {
  const p = newLander();
  p.x = DEBRIS[0].x;
  let hurt = false;
  while (p.room === 'fall') { if (!hurt) p.x = DEBRIS[0].x; stepFall(p, {}, DT); hurt ||= p.hurt > 0; }
  assert.ok(hurt);
  assert.ok(p.x > 0 && p.x < W);
});

// Engeli ya da boşluğu görünce zıplayan basit oyuncu
function runHome(dt) {
  const p = newLander();
  p.y = FALL; stepFall(p, {}, dt);
  let t = 0;
  while (p.room === 'run' && t < 60) {
    const wall = SOLIDS.some((s) => s.kind !== 'plank' && s.kind !== 'ground' && s.x > p.x && s.x - p.x < 70 && p.y > s.y);
    const gap = p.ground && !SOLIDS.some((s) => p.x + 26 >= s.x && p.x + 26 <= s.x + s.w && s.y >= p.y - 4);
    stepRun(p, { right: true, up: true, jump: p.ground && (wall || gap) }, dt);
    t += dt;
  }
  return { p, t };
}
test('parkur baştan sona geçilebilir ve kısadır', () => {
  for (const dt of [1 / 60, 1 / 30, 1 / 120]) {
    const { p, t } = runHome(dt);
    assert.equal(p.room, 'home');
    assert.equal(p.x, DOOR);
    assert.ok(t > 10 && t < 35, `parkur ${t.toFixed(1)} sn`);
  }
});

test('boşluğa düşen son sağlam yere döner', () => {
  const p = newLander();
  Object.assign(p, { room: 'run', x: 960, y: 600, safe: 850 });
  for (let i = 0; i < 60 && p.y > 500; i++) stepRun(p, {}, DT);
  assert.ok(p.x < 900 && p.y < 460);
});

test('hediyeler zıplayarak toplanır', () => {
  const p = newLander();
  Object.assign(p, { room: 'run', x: GIFTS[0].x, y: GIFTS[0].y + 31 });
  stepRun(p, {}, DT);
  assert.equal(p.gifts[0], true);
});
