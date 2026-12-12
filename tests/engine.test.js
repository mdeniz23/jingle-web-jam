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
  assert.match(E.checkRepair(s, 'power', goodPower).errors.join(' '), /zaten onarıldı/);
  assert.equal(s.modules.power.status,'fixed');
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
  assert.equal(s.modules.power.status,'broken');
  assert.equal(s.stock.sigorta, 1);
});

test('doğru plan anında modülü onarır, parçalar tüketilir', () => {
  const s = stockedState();
  assert.ok(E.startRepair(s, 'power', goodPower).ok);
  assert.equal(s.stock.sigorta, 0);
  assert.deepEqual(E.bagOf(s), []);
  for (const part of ['sigorta', 'kablo']) assert.equal(E.exchange(s, 'other', part, 'take').ok, false);
  assert.equal(s.t,0);
  assert.equal(s.modules.power.status, 'fixed');
  assert.equal(s.capsule,100);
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
  assert.ok(E.runConsole(s,'System.out.println("Hello World");').ok);
  assert.ok(E.verify(s,[{id:'solo',role:'ada'}]).ok);
  assert.equal(E.canLaunch(s),false);
  for (const n of s.pin) assert.ok(E.checkStep(s,'solo',Number(n)).ok);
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
  assert.equal(remaining().length, 6);
  E.startRepair(s, 'power', goodPower);
  assert.equal(remaining().length, 5);
  assert.equal(remaining()[0].label,'Yaşam destek');
  s.consoleDone = true;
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
  assert.ok(E.solveRack(s,'sigorta',pairs(s.depot.cards)).ok);
  findHidden(s);
  for (const part of parts) assert.ok(E.exchange(s,'solo',part,'take').ok);
  return s;
}

test('depo yanlış, tek veya tekrar alınan kartları reddeder', () => {
  const s = E.createState();
  assert.equal(E.missionTasks(s).length, 7);
  assert.ok(Object.values(s.stock).every(n => n === 0));
  assert.equal(E.startRepair(s, 'power', goodPower).ok, false);
  const cards = s.depot.cards;
  assert.equal(cards.length, 6);
  const solution = pairs(cards);
  for (const moves of [[0,0], [0,-1], solution.slice(2), [0,0,1,1,2,2],
    [solution[0],solution[2],solution[1],...solution.slice(3)]]) {
    assert.equal(E.solveRack(s,'sigorta',moves).ok, false);
  }
  assert.ok(E.solveRack(s,'sigorta',solution).ok);
  assert.equal(E.solveRack(s,'sigorta',solution).ok,false);
  assert.equal(s.stock.sigorta,1);
  assert.equal(s.stock.conta,0);
  assert.equal(E.depotComplete(s), false);
  findHidden(s);
  assert.ok(E.depotComplete(s));
  assert.ok(E.missionTasks(s)[0].done);
});

test('yalnızca jiroskop alındığında yönelim açılır', () => {
  const s = E.createState();
  assert.ok(E.solveRack(s,'jiroskop',align(s.depot.rings)).ok);
  assert.ok(E.exchange(s,'solo','jiroskop','take').ok);
  assert.deepEqual(E.missingParts(s, 'nav'), []);
  assert.equal(E.missingParts(s, 'power').length, 2);
  assert.ok(E.startRepair(s, 'nav', { parts: { jiroskop: true }, puzzleOk: true }).ok);
  E.advance(s, 35);
  assert.equal(s.modules.nav.status, 'fixed');
  assert.equal(E.depotComplete(s), false);
});

function pairs(cards) {
  return [...new Set(cards)].flatMap(k => [cards.indexOf(k), cards.lastIndexOf(k)]);
}

function align([a,b,c]) {
  const steps = [6-a, (12-a-b)%6, (18-a-b-c)%6];
  return steps.flatMap((n,i) => Array(n).fill(i));
}

test('raf kilitleri hatalı sıra, basınç ve hizalamayı reddeder', () => {
  const s = E.createState();
  for (const [key,moves] of [['conta',[0,1,2,3,4,5]],['valf',[0,0,0,1,1,1]],
    ['valf',[0]],['jiroskop',[]],['jiroskop',[3]],['bilinmeyen',[]]]) {
    assert.equal(E.solveRack(s,key,moves).ok,false);
  }
  assert.deepEqual(s.depot.found,[]);
});

function findHidden(s) {
  assert.ok(E.solveRack(s,'jiroskop',align(s.depot.rings)).ok);
  assert.ok(E.solveRack(s,'conta',[0,3,1,4,2,5]).ok);
  assert.ok(E.solveRack(s,'valf',[0,1,0,1,0,1]).ok);
  for (const [part, slot] of Object.entries(s.depot.hidden)) {
    const lid = 8 + Math.floor(slot / 2);
    assert.ok(E.solveRack(s, part, [lid, slot]).ok);
  }
}

test('çekmece kapalıyken, yanlış gözde ve kullanım sonrasında parça bulunamaz', () => {
  for (let slot = 0; slot < 8; slot++) {
    const s = E.createState();
    s.depot.hidden.kablo = slot;
    const lid = 8 + Math.floor(slot / 2);
    for (const moves of [[], [slot], [slot,lid], [lid,slot^1], [lid,lid,slot], [lid,-1]]) {
      assert.equal(E.solveRack(s,'kablo',moves).ok,false);
    }
    assert.equal(E.solveRack(s,'sigorta',[lid,slot]).ok,false);
    assert.ok(E.solveRack(s,'kablo',[lid,slot]).ok);
    assert.equal(E.solveRack(s,'kablo',[lid,slot]).ok,false);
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

const crew = ['ada','deniz','elif','mert'].map((role,i)=>({role,id:'p'+i}));
function capsuleState() {
  const s = stockedState([]);
  for (const mod of Object.values(s.modules)) mod.status='fixed';
  s.capsule=100;
  return s;
}
test('konsol tek yazdırma komutunu kabul eder, diğer kodları reddeder', () => {
  const s=capsuleState();
  assert.equal(E.verify(s,crew).ok,false);
  for(const code of ['Hello World','System.out.println("Hello World")','System.out.println("Hello World"); extra();','System.out.print("World");'])
    assert.equal(E.runConsole(s,code).ok,false);
  assert.ok(E.runConsole(s,'System.out.println( "Hello World" );').ok);
  assert.equal(E.canLaunch(s),false);
});
test('son kontrol tüm katılımcılar kendi kartını tamamlayınca açılır', () => {
  const s=capsuleState();
  s.consoleDone=true;
  assert.ok(E.verify(s,crew).ok);
  assert.equal(E.checkStep(s,'yabancı',1).ok,false);
  assert.equal(E.checkStep(s,'p3',-3).ok,false);
  for(const [i,moves] of [[0,[...s.pin].map(Number)],[1,[1,4,8]],[2,[5,-3,5,-3,5]],[3,[1,1,-3,-3]]]) {
    assert.equal(E.canLaunch(s),false);
    for(const move of moves) assert.ok(E.checkStep(s,'p'+i,move).ok);
    assert.ok(s.checks[i].done);
  }
  assert.ok(E.canLaunch(s));
  assert.equal(s.t,0);
});
test('ekibe katılma ve ayrılma diğerlerinin ilerlemesini silmez', () => {
  const s=capsuleState();
  s.consoleDone=true;
  E.verify(s,crew.slice(0,2));
  for(const n of s.pin) E.checkStep(s,'p0',Number(n));
  E.syncChecks(s,crew);
  assert.ok(s.checks[0].done);
  assert.equal(s.checks.length,4);
  E.syncChecks(s,crew.slice(0,1));
  assert.equal(s.verified,true);
});

test('NOVA depodan konsola ve son kontrole yönlendirir', () => {
  assert.equal(E.nova(E.createState(),'solo').target,'depot');
  const s=capsuleState();
  assert.match(E.nova(s,'solo').text,/Java/);
  E.runConsole(s,'System.out.println("Hello World");');
  assert.match(E.nova(s,'solo').text,/Son kontrol/);
});
