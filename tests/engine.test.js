// Simülasyon kurallarının testleri: `npm test`
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { SOLUTION, COLS, ROWS, flow } from '../js/puzzles.js';

const goodPower = { bot: 'SPARK', parts: { sigorta: true, kablo: true }, puzzleOk: true,
  lines: { life: true, nav: true, capsule: true, lab: false, comms: true, lights: false } };

test('yanlış robot reddedilir ve nedeni açıklanır', () => {
  const s = E.createState();
  const r = E.checkRepair(s, 'power', { ...goodPower, bot: 'PATCH' });
  assert.equal(r.ok, false);
  assert.match(r.errors.join(' '), /PATCH bu işi yapamaz/);
});

test('aşırı yük reddedilir', () => {
  const s = E.createState();
  const r = E.checkRepair(s, 'power', { ...goodPower, lines: { ...goodPower.lines, lab: true } });
  assert.match(r.errors.join(' '), /Aşırı yük/);
});

test('yönelim, güç onarılmadan başlatılamaz (bağımlılık)', () => {
  const s = E.createState();
  const r = E.checkRepair(s, 'nav', { bot: 'SCOUT', parts: { jiroskop: true }, puzzleOk: true });
  assert.match(r.errors.join(' '), /Bağımlılık/);
});

test('doğru plan süre sonunda modülü onarır, parça ve batarya düşer', () => {
  const s = E.createState();
  assert.ok(E.startRepair(s, 'power', goodPower).ok);
  assert.equal(s.stock.sigorta, 1);
  assert.equal(s.bots.SPARK.battery, 35);
  E.advance(s, 40);
  assert.equal(s.modules.power.status, 'fixed');
  assert.equal(s.bots.SPARK.task, null);
});

test('eksik parça ile onarım başarısız olur, parçalar harcanır', () => {
  const s = E.createState();
  E.startRepair(s, 'life', { bot: 'PATCH', parts: { valf: true }, puzzleOk: true });
  E.advance(s, 45);
  assert.equal(s.modules.life.status, 'broken');
  assert.equal(s.stock.valf, 1);
  assert.equal(s.wrong, 1);
});

test('tek conta başarısız onarımda harcanınca geri kazanılır, görev kilitlenmez', () => {
  const s = E.createState();
  E.startRepair(s, 'life', { bot: 'PATCH', parts: { conta: true }, puzzleOk: true });
  assert.equal(s.stock.conta, 0);
  E.advance(s, 45);
  assert.equal(s.modules.life.status, 'broken');
  assert.equal(s.wrong, 1);
  assert.equal(s.stock.conta, 1);
  assert.ok(E.startRepair(s, 'life', { bot: 'PATCH', parts: { conta: true, valf: true }, puzzleOk: true }).ok);
  E.advance(s, 45);
  assert.equal(s.modules.life.status, 'fixed');
  assert.equal(s.stock.conta, 0, 'doğru kullanılan parça geri gelmez');
});

test('başka modülde fazladan kullanılan kritik parça geri kazanılır', () => {
  const s = E.createState();
  E.startRepair(s, 'power', { ...goodPower, parts: { ...goodPower.parts, conta: true, jiroskop: true } });
  E.advance(s, 40);
  assert.equal(s.modules.power.status, 'fixed');
  assert.equal(s.stock.conta, 1);
  assert.equal(s.stock.jiroskop, 1);
  assert.equal(s.stock.sigorta, 1);
});

test('yaşam destek onarılmazsa O₂ pencere bitmeden tükenir', () => {
  const s = E.createState();
  E.advance(s, 360);
  assert.equal(s.failed, 'o2');
});

test('tam görev: tüm koşullar sağlanınca kalkış olur', () => {
  const s = E.createState();
  E.startRepair(s, 'power', goodPower);
  E.startRepair(s, 'life', { bot: 'PATCH', parts: { conta: true, valf: true }, puzzleOk: true });
  E.advance(s, 45);
  E.startRepair(s, 'nav', { bot: 'SCOUT', parts: { jiroskop: true }, puzzleOk: true });
  E.advance(s, 35);
  assert.ok(E.allFixed(s));
  assert.ok(E.verify(s).ok);
  E.advance(s, 15);
  assert.equal(E.canLaunch(s), false, 'kapsül henüz dolmadı');
  E.advance(s, 30);
  assert.ok(E.canLaunch(s), JSON.stringify(E.launchChecks(s)));
  assert.ok(E.launch(s));
});

test('boru bulmacasının çözümü kaynağı kabine bağlar', () => {
  const tiles = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) tiles.push(SOLUTION[`${c},${r}`] ?? 0);
  assert.equal(flow(tiles).done, true);
});
