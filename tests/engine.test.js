// Simülasyon kurallarının testleri: `npm test`
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { newCircuit, powerFlow, piecesLeft } from '../js/puzzles.js';
import { CIRCUIT } from '../js/data.js';

const filledTanks = [72, 80, 65].map(pressure => ({ ice: [0, 0, 0], pressure }));
const goodPower = { parts: { sigorta: true, kablo: true }, puzzleOk: true,
  lines: { life: true, nav: true, capsule: true, lab: false, comms: true, lights: false } };

test('aynı modül için ikinci onarım başlatılamaz', () => {
  const s = stockedState();
  assert.ok(E.startRepair(s, 'power', goodPower).ok);
  assert.match(E.checkRepair(s, 'power', goodPower).errors.join(' '), /onarım sürüyor/);
  assert.equal(Object.keys(s.jobs).length, 1);
});

test('aşırı yük reddedilir', () => {
  const s = stockedState();
  const r = E.checkRepair(s, 'power', { ...goodPower, lines: { ...goodPower.lines, lab: true } });
  assert.match(r.errors.join(' '), /Aşırı yük/);
});

test('yönelim, güç arızalıyken başlayıp tamamlanır', () => {
  const s = stockedState(['jiroskop']);
  const r = E.startRepair(s, 'nav', { parts: { jiroskop: true }, puzzleOk: true });
  assert.ok(r.ok);
  E.advance(s, 35);
  assert.equal(s.modules.nav.status, 'fixed');
  assert.equal(s.modules.power.status, 'broken');
});

test('devre doğru olsa bile E aşaması tamamlanmadan güç onarımı başlamaz', () => {
  const s = stockedState();
  assert.equal(E.startRepair(s, 'power', { ...goodPower, puzzleOk: false }).ok, false);
  assert.equal(s.jobs.power, undefined);
  assert.equal(s.stock.sigorta, 1);
});

test('doğru plan süre sonunda modülü onarır, parçalar tüketilir', () => {
  const s = stockedState();
  assert.ok(E.startRepair(s, 'power', goodPower).ok);
  assert.equal(s.stock.sigorta, 0);
  assert.deepEqual(E.bagOf(s), []);
  for (const part of ['sigorta', 'kablo']) assert.equal(E.exchange(s, 'other', part, 'take').ok, false);
  assert.equal(s.jobs.power.left, 40);
  E.advance(s, 40);
  assert.equal(s.modules.power.status, 'fixed');
  assert.equal(s.jobs.power, undefined);
});

test('yanlış parçayı iade etmeden onarım başlamaz', () => {
  const s = stockedState([]);
  assert.ok(E.exchange(s, 'solo', 'jiroskop', 'take').ok);
  assert.ok(E.exchange(s, 'solo', 'conta', 'take').ok);
  const plan = { parts: { jiroskop: true }, puzzleOk: true };
  assert.equal(E.startRepair(s, 'nav', plan).ok, false);
  assert.equal(E.exchange(s, 'solo', 'valf', 'take').ok, false);
  assert.ok(E.exchange(s, 'solo', 'conta', 'return').ok);
  assert.ok(E.startRepair(s, 'nav', plan).ok);
  assert.equal(E.available(s,'conta'), 1);
  assert.deepEqual(E.bagOf(s), []);
});

test('iki oyuncu aynı parçayı taşıyamaz, başkasının çantasını kullanamaz', () => {
  const s = stockedState([]);
  const plan = { parts: { jiroskop: true }, puzzleOk: true };
  assert.ok(E.exchange(s, 'a', 'jiroskop', 'take').ok);
  assert.equal(E.exchange(s, 'b', 'jiroskop', 'take').ok, false);
  assert.equal(E.exchange(s, 'b', 'jiroskop', 'return').ok, false);
  assert.equal(E.startRepair(s,'nav',plan,'b').ok, false);
  E.releaseBag(s, 'a');
  assert.ok(E.exchange(s,'b','jiroskop','take').ok);
  assert.ok(E.startRepair(s,'nav',plan,'b').ok);
});

test('eksik veya fazladan parça bildirmek çantayı değiştirmez', () => {
  const s = stockedState();
  for (const parts of [{sigorta:true}, {...goodPower.parts, conta:true}])
    assert.equal(E.startRepair(s,'power',{...goodPower,parts}).ok,false);
  assert.deepEqual(E.bagOf(s), ['sigorta','kablo']);
  assert.equal(s.stock.sigorta, 1);
});

test('yaşam destek onarılmazsa O₂ pencere bitmeden tükenir', () => {
  const s = stockedState();
  E.advance(s, 360);
  assert.equal(s.failed, 'o2');
});

test('tam görev: tüm koşullar sağlanınca kalkış olur', () => {
  const s = stockedState();
  E.startRepair(s, 'power', goodPower);
  for (const part of ['conta','valf']) assert.ok(E.exchange(s,'solo',part,'take').ok);
  E.startRepair(s, 'life', { parts: { conta: true, valf: true }, tanks: filledTanks });
  E.advance(s, 45);
  assert.ok(E.exchange(s,'solo','jiroskop','take').ok);
  E.startRepair(s, 'nav', { parts: { jiroskop: true }, puzzleOk: true });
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
  const s = stockedState();
  const r = E.startRepair(s, 'power', { ...goodPower, lines: build({}) });
  assert.equal(r.ok, false);
  assert.match(r.errors.join(' '), /Enerji bekliyor/);
  assert.equal(s.modules.power.status, 'broken');
  assert.equal(s.stock.sigorta, 1);
});

test('doğru devreler eldeki parçalarla kurulabilir (iletişimli ve ışıklı)', () => {
  assert.equal(Object.values(CIRCUIT.pieces).reduce((n, p) => n + p.qty, 0), 6);
  const a = build(COMMS), b = build(LIGHTS);
  assert.equal(E.checkLines(a).length, 0);
  assert.ok(a.comms && !a.lights);
  assert.equal(E.checkLines(b).length, 0);
  assert.ok(b.lights && !b.comms);
  assert.ok(E.startRepair(stockedState(), 'power', { ...goodPower, lines: a }).ok);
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
  const s = stockedState();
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

function stockedState(parts = ['sigorta','kablo']) {
  const s = E.createState();
  const cards = s.depot.cards;
  for (const part of new Set(cards)) {
    assert.ok(E.collectPair(s, cards.indexOf(part), cards.lastIndexOf(part)).ok);
  }
  findHidden(s);
  for (const part of parts) assert.ok(E.exchange(s,'solo',part,'take').ok);
  return s;
}

test('depo yanlış, tek veya tekrar alınan kartları reddeder', () => {
  const s = E.createState();
  assert.equal(E.missionTasks(s).length, 6);
  assert.ok(Object.values(s.stock).every(n => n === 0));
  assert.equal(E.startRepair(s, 'power', goodPower).ok, false);
  const cards = s.depot.cards;
  assert.equal(cards.length, 6);
  assert.equal(E.collectPair(s, 0, 0).ok, false);
  assert.equal(E.collectPair(s, 0, cards.findIndex(v => v !== cards[0])).ok, false);
  assert.equal(E.collectPair(s, 0, -1).ok, false);
  for (const part of new Set(cards)) {
    const a = cards.indexOf(part), b = cards.lastIndexOf(part);
    assert.equal(E.collectPair(s, a, b).ok, true);
    const qty = s.stock[part];
    assert.equal(E.collectPair(s, b, a).ok, false);
    assert.equal(s.stock[part], qty);
  }
  assert.equal(E.depotComplete(s), false);
  findHidden(s);
  assert.ok(E.depotComplete(s));
  assert.ok(E.missionTasks(s)[0].done);
});

test('yalnızca jiroskop alındığında yönelim açılır', () => {
  const s = E.createState(), cards = s.depot.cards;
  E.collectPair(s, cards.indexOf('jiroskop'), cards.lastIndexOf('jiroskop'));
  assert.ok(E.exchange(s,'solo','jiroskop','take').ok);
  assert.deepEqual(E.missingParts(s, 'nav'), []);
  assert.equal(E.missingParts(s, 'power').length, 2);
  assert.ok(E.startRepair(s, 'nav', { parts: { jiroskop: true }, puzzleOk: true }).ok);
  E.advance(s, 35);
  assert.equal(s.modules.nav.status, 'fixed');
  assert.equal(E.depotComplete(s), false);
});

function findHidden(s) {
  for (const [part, slot] of Object.entries(s.depot.hidden)) {
    const lid = 8 + Math.floor(slot / 2);
    assert.ok(E.searchDepot(s, part, [lid, slot]).ok);
  }
}

test('çekmece kapalıyken, yanlış gözde ve kullanım sonrasında parça bulunamaz', () => {
  for (let slot = 0; slot < 8; slot++) {
    const s = E.createState();
    s.depot.hidden.kablo = slot;
    const lid = 8 + Math.floor(slot / 2);
    for (const moves of [[], [slot], [slot,lid], [lid,slot^1], [lid,lid,slot], [lid,-1]]) {
      assert.equal(E.searchDepot(s,'kablo',moves).ok,false);
    }
    assert.equal(E.searchDepot(s,'sigorta',[lid,slot]).ok,false);
    assert.ok(E.searchDepot(s,'kablo',[lid,slot]).ok);
    assert.equal(E.searchDepot(s,'kablo',[lid,slot]).ok,false);
  }
});

test('her parçanın tek sahibi vardır ve çanta en fazla iki farklı parça taşır', () => {
  const s = stockedState([]);
  for (const key of Object.keys(s.stock)) {
    assert.equal(s.stock[key],1);
    assert.ok(E.exchange(s,'a',key,'take').ok);
    assert.equal(E.exchange(s,'a',key,'take').ok,false);
    assert.equal(E.exchange(s,'b',key,'take').ok,false);
    assert.ok(E.exchange(s,'a',key,'return').ok);
    assert.ok(E.exchange(s,'b',key,'take').ok);
    E.releaseBag(s,'b');
  }
  E.exchange(s,'a','sigorta','take');
  E.exchange(s,'a','kablo','take');
  assert.equal(E.exchange(s,'a','valf','take').ok,false);
  assert.deepEqual(E.bagOf(s,'a'),['sigorta','kablo']);
});
