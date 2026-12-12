import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bands, melt, newTanks, oxygenReady, seal, advance, createState, collectPair, searchDepot, exchange, startRepair } from '../js/engine.js';

function thaw() {
  const tanks = newTanks();
  tanks.forEach((t, i) => t.ice.forEach((_, j) => melt(tanks, i, j, 1)));
  return tanks;
}

test('yarım kalan buz erir, bütün tüpler çözülmeden dolum açılamaz', () => {
  const tanks = newTanks();
  melt(tanks, 0, 0, 0.24);
  assert.equal(tanks[0].ice[0], 0.5);
  for (let j = 0; j < 3; j++) melt(tanks, 0, j, 1);
  assert.deepEqual(tanks[0].ice, [0, 0, 0]);
  assert.equal(seal(tanks, 0, 70), false);
  assert.equal(tanks[0].pressure, 0);
  assert.deepEqual(newTanks()[0].ice, [1, 1, 1]);
});

test('alt ve üst sınır geçerli, eksik ve fazla basınç diğer tüpleri etkilemez', () => {
  const tanks = thaw();
  for (const [i, [lo, hi]] of bands.entries()) {
    assert.equal(seal(tanks, i, lo - 1), false);
    assert.equal(seal(tanks, i, hi + 1), false);
    assert.equal(oxygenReady(tanks), false);
    assert.equal(seal(tanks, i, i % 2 ? lo : hi), true);
    assert.equal(seal(tanks, i, lo), false);
  }
  assert.equal(oxygenReady(tanks), true);
});

test('ev sahibi eksik veya geçersiz tüpleri reddeder, geçerli onarım tamamlanır', () => {
  const state = createState();
  const { cards } = state.depot;
  collectPair(state, cards.indexOf('conta'), cards.lastIndexOf('conta'));
  const slot = state.depot.hidden.valf;
  searchDepot(state,'valf',[8 + Math.floor(slot / 2),slot]);
  for (const part of ['conta','valf']) exchange(state,'solo',part,'take');
  const plan = { parts: { valf: true, conta: true }, puzzleOk: true };
  const tanks = thaw();
  for (let i = 0; i < 3; i++) seal(tanks, i, 70);
  for (const bad of [undefined, [], tanks.slice(1), [null, ...tanks.slice(1)],
    [{ ice: [0, 0, 1], pressure: 70 }, ...tanks.slice(1)],
    [{ ice: [0, 0, 0], pressure: 100 }, ...tanks.slice(1)]]) {
    assert.equal(startRepair(state, 'life', { ...plan, tanks: bad }).ok, false);
    assert.equal(state.stock.conta, 1);
    assert.equal(state.jobs.life, undefined);
  }
  assert.ok(startRepair(state, 'life', JSON.parse(JSON.stringify({ ...plan, tanks }))).ok);
  assert.equal(state.stock.conta, 0);
  assert.equal(state.jobs.life.left, 45);
  advance(state, 45);
  assert.equal(state.modules.life.status, 'fixed');
});
