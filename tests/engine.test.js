// Simülasyon kurallarının testleri: `npm test`
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { SOLUTION, COLS, ROWS, flow, newCircuit, powerFlow, piecesLeft } from '../js/puzzles.js';
import { CIRCUIT } from '../js/data.js';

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
  assert.match(r.errors.join(' '), /Önce Güç onarılmalı/);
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

// Devre kartı: 'sütun,satır' → [parça, çeyrek dönüş]
const BASE = { '1,1': ['I', 0], '2,1': ['T', 2], '2,0': ['L', 1], '4,0': ['I', 0], '4,1': ['T', 0], '4,2': ['L', 0] };
const COMMS = { ...BASE, '2,0': ['T', 3] };
const LIGHTS = { ...BASE, '2,1': ['X', 0], '2,2': ['I', 1] };
function build(layout) {
  const { cells } = newCircuit();
  for (const [key, [k, r]] of Object.entries(layout)) {
    const [c, row] = key.split(',').map(Number);
    cells[row * CIRCUIT.cols + c] = { k, r };
  }
  for (const k of Object.keys(CIRCUIT.pieces)) assert.ok(piecesLeft(cells, k) >= 0, `${k} parçası yetmiyor`);
  return powerFlow(cells).lines;
}

test('boş devre kartı onarımı başlatmaz', () => {
  const s = E.createState();
  const r = E.startRepair(s, 'power', { ...goodPower, lines: build({}) });
  assert.equal(r.ok, false);
  assert.match(r.errors.join(' '), /Enerji bekliyor/);
  assert.equal(s.modules.power.status, 'broken');
  assert.equal(s.stock.sigorta, 2);
});

test('doğru devreler eldeki parçalarla kurulabilir (iletişimli ve ışıklı)', () => {
  assert.equal(E.checkLines(build(BASE)).length, 0);
  const a = build(COMMS), b = build(LIGHTS);
  assert.equal(E.checkLines(a).length, 0);
  assert.ok(a.comms && !a.lights);
  assert.equal(E.checkLines(b).length, 0);
  assert.ok(b.lights && !b.comms);
  assert.ok(E.startRepair(E.createState(), 'power', { ...goodPower, lines: a }).ok);
});

test('iletişim ve ışıklar birlikte sığmaz: aşırı yük', () => {
  assert.match(E.checkLines(build({ ...COMMS, ...LIGHTS, '2,0': COMMS['2,0'] })).join(' '), /Aşırı yük/);
});

test('ters dönmüş tek parça hattı keser', () => {
  assert.match(E.checkLines(build({ ...BASE, '4,0': ['I', 1] })).join(' '), /Yaşam destek/);
});

test('kapsüle kısa yol laboratuvarı da besler: kısa devre', () => {
  const lines = build({ ...BASE, '2,1': ['X', 0], '2,2': ['L', 0], '4,2': ['I', 0] });
  assert.ok(lines.capsule && lines.lab);
  assert.match(E.checkLines(lines).join(' '), /Kısa devre/);
});

test('boru bulmacasının çözümü kaynağı kabine bağlar', () => {
  const tiles = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) tiles.push(SOLUTION[`${c},${r}`] ?? 0);
  assert.equal(flow(tiles).done, true);
});
