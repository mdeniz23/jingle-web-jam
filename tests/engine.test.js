// Simülasyon kurallarının testleri: `npm test`
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { newCircuit, powerFlow, piecesLeft } from '../js/puzzles.js';
import { CIRCUIT } from '../js/data.js';

const filledTanks = [72, 80, 65].map(pressure => ({ ice: [0, 0, 0], pressure }));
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
  E.startRepair(s, 'life', { bot: 'PATCH', parts: { valf: true }, tanks: filledTanks });
  E.advance(s, 45);
  assert.equal(s.modules.life.status, 'broken');
  assert.equal(s.stock.valf, 1);
  assert.equal(s.wrong, 1);
});

test('tek conta başarısız onarımda harcanınca geri kazanılır, görev kilitlenmez', () => {
  const s = E.createState();
  E.startRepair(s, 'life', { bot: 'PATCH', parts: { conta: true }, tanks: filledTanks });
  assert.equal(s.stock.conta, 0);
  E.advance(s, 45);
  assert.equal(s.modules.life.status, 'broken');
  assert.equal(s.wrong, 1);
  assert.equal(s.stock.conta, 1);
  assert.ok(E.startRepair(s, 'life', { bot: 'PATCH', parts: { conta: true, valf: true }, tanks: filledTanks }).ok);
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
  E.startRepair(s, 'life', { bot: 'PATCH', parts: { conta: true, valf: true }, tanks: filledTanks });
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
const LIGHTS = { ...BASE, '4,2': ['T', 3] };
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
  assert.equal(Object.values(CIRCUIT.pieces).reduce((n, p) => n + p.qty, 0), 6);
  const a = build(COMMS), b = build(LIGHTS);
  assert.equal(E.checkLines(a).length, 0);
  assert.ok(a.comms && !a.lights);
  assert.equal(E.checkLines(b).length, 0);
  assert.ok(b.lights && !b.comms);
  assert.ok(E.startRepair(E.createState(), 'power', { ...goodPower, lines: a }).ok);
});

test('iletişim ve ışıklar birlikte sığmaz: aşırı yük', () => {
  assert.match(E.checkLines({ ...build(COMMS), lights: true }).join(' '), /Aşırı yük/);
});

test('ters dönmüş tek parça hattı keser', () => {
  assert.match(E.checkLines(build({ ...COMMS, '4,0': ['I', 1] })).join(' '), /Yaşam destek/);
});

test('kapsüldeki yanlış üçlü laboratuvarı da besler: kısa devre', () => {
  const lines = build({ ...LIGHTS, '4,2': ['T', 2] });
  assert.ok(lines.capsule && lines.lab);
  assert.match(E.checkLines(lines).join(' '), /Kısa devre/);
});

test('üç ana çıkış açık olsa bile açıkta kalan uç kabul edilmez', () => {
  const lines = build({ ...COMMS, '2,0': ['T', 0] });
  assert.ok(lines.life && lines.nav && lines.capsule);
  assert.match(E.checkLines(lines).join(' '), /Açık uç/);
});

test('fazla parça, kapalı yuva ve eski dörtlü bağlantı kabul edilmez', () => {
  for (const [spots, k] of [[[6, 7, 9], 'I'], [[12], 'I'], [[6], 'X']]) {
    const { cells } = newCircuit();
    for (const i of spots) cells[i] = { k, r: 0 };
    assert.match(E.checkLines(powerFlow(cells).lines).join(' '), /Geçersiz/);
  }
});

test('ilerleme yalnızca biten görevleri sayar ve kalkışla tamamlanır', () => {
  const s = E.createState();
  const remaining = () => E.missionTasks(s).filter(t => !t.done);
  assert.equal(remaining().length, 5);
  E.startRepair(s, 'power', goodPower);
  assert.equal(remaining().length, 5);
  assert.equal(remaining()[0].active, true);
  E.advance(s, 40);
  assert.equal(remaining().length, 4);
  s.modules.life.status = s.modules.nav.status = 'fixed';
  s.verified = true;
  s.capsule = 100;
  assert.deepEqual(remaining().map(t => t.label), ['Kalkış']);
  assert.ok(E.launch(s));
  assert.equal(remaining().length, 0);
});
