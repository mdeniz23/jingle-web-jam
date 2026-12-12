// Uzun görev: dış alan, ani arızalar, güneş fırtınası, ortak kalkış
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { MODULES, OUTSIDE, EVENTS, EVENT_SPOTS, CLAMPS, SWITCHES, SHELTER, HATCH, LOCK } from '../js/data.js';
import { createPlayer, stepPlayer, passLock, walkable } from '../js/world.js';
import { newCrack, weldAt, waveMatch } from '../js/field.js';

const ready = (crew = 3) => {
  const s = E.createState('long', crew);
  s.nextEvent = 1e9;
  for (const k of Object.keys(MODULES)) s.modules[k].status = 'fixed';
  s.airlock = true;
  s.consoleDone = true;
  s.stormDone = true;
  return s;
};
const outsideDone = (s) => { for (const k of Object.keys(OUTSIDE)) assert.ok(E.finishOutside(s, k).ok); return s; };

test('kısa görevde dış görev, arıza ve fırtına yoktur', () => {
  const s = E.createState();
  E.advance(s, 300);
  assert.equal(s.events.length + s.missed, 0);
  assert.equal(s.stormDone, false);
  assert.equal(E.finishOutside(s, 'panel').ok, false);
  assert.equal(E.missionTasks(s).length, 7);
});

test('hava kilidi güç onarılınca açılır', () => {
  const s = E.createState('long');
  assert.equal(E.finishOutside(s, 'panel').ok, false);
  s.stock.sigorta = s.stock.kablo = 1;
  s.bags['p:solo'] = ['sigorta', 'kablo'];
  assert.ok(E.startRepair(s, 'power', { parts: { sigorta: 1, kablo: 1 }, lines: { ...s.lines, lab: false }, puzzleOk: true }).ok);
  E.advance(s, 1);
  assert.equal(s.airlock, true);
  assert.ok(E.finishOutside(s, 'panel').ok);
  assert.equal(E.finishOutside(s, 'panel').ok, false);
});

test('kenet kolları dış görevlerden sonra ve birlikte çekilince açılır', () => {
  const s = ready();
  assert.equal(E.pull(s, 'clamps', 0).ok, false);
  outsideDone(s);
  assert.equal(E.pull(s, 'clamps', 9).ok, false);
  E.pull(s, 'clamps', 0); E.pull(s, 'clamps', 1);
  E.advance(s, 5 * s.rate);                            // 5 sn: kollar geri döner
  E.pull(s, 'clamps', 2);
  assert.equal(s.clamped, false);
  assert.equal(E.checkVerify(s).ok, false);
  E.pull(s, 'clamps', 0); E.pull(s, 'clamps', 1);
  assert.equal(s.clamped, true);
  assert.equal(E.checkVerify(s).ok, true);
});

test('tek oyuncunun kollar arasında koşacak süresi vardır', () => {
  const s = outsideDone(ready(1));
  // en kısa tur (1 → 2 → 3) gerçek süzülmeyle ölçülür
  const p = createPlayer();
  Object.assign(p, CLAMPS[0], { room: 'outside' });
  let real = 0;
  for (const c of CLAMPS.slice(1)) while (Math.hypot(p.x - c.x, p.y - c.y) > 40 && real < 60) {
    stepPlayer(p, { left: p.x > c.x + 8, right: p.x < c.x - 8, up: p.y > c.y + 8, down: p.y < c.y - 8 }, .02);
    real += .02;
  }
  assert.ok(real < 7, String(real));
  const walk = real * s.rate;
  E.pull(s, 'clamps', 0); E.advance(s, walk / 2);
  E.pull(s, 'clamps', 1); E.advance(s, walk / 2);
  E.pull(s, 'clamps', 2);
  assert.equal(s.clamped, true);
});

test('kalkış iki şalter ve geri sayımla olur', () => {
  const s = outsideDone(ready());
  s.clamped = true;
  assert.equal(E.pull(s, 'switches', 0).ok, false);
  s.verified = true; s.capsule = 100;
  E.pull(s, 'switches', 0);
  assert.equal(s.countdown, null);
  E.pull(s, 'switches', 1);
  assert.ok(s.countdown > 0);
  E.advance(s, 7 * s.rate);
  assert.equal(s.launched, false);
  E.advance(s, 2 * s.rate);
  assert.equal(s.launched, true);
});

test('arıza çözülür ya da süresi dolunca zarar verir', () => {
  const s = ready();
  const e = E.spawnEvent(s, 'leak');
  assert.ok(E.solveEvent(s, e.id).ok);
  assert.equal(E.solveEvent(s, e.id).ok, false);
  const before = s.o2;
  const late = E.spawnEvent(s, 'leak');
  E.advance(s, late.total + 1);
  assert.equal(s.events.length, 0);
  assert.equal(s.missed, 1);
  assert.ok(before - s.o2 >= EVENTS.leak.loss.o2);
});

test('arızalar kendiliğinden çıkar, üçten az oyuncuda aynı anda yalnız biri olur', () => {
  for (const crew of [1, 2, 3]) {
    const s = E.createState('long');
    s.crew = crew;
    let most = 0;
    for (let i = 0; i < 600; i++) { E.advance(s, .25); most = Math.max(most, s.events.length); }
    assert.ok(s.eventSeq >= 2);
    assert.ok(most <= (crew >= 3 ? 2 : 1));
  }
});

test('fırtına sığınakta atlatılır, geç kalan olursa bir modül parçasız yeniden onarılır', () => {
  for (const late of [0, 1]) {
    const s = ready();
    s.stormDone = false;
    E.finishOutside(s, 'panel'); E.finishOutside(s, 'hull');
    E.advance(s, .25);
    assert.equal(s.storm.phase, 'warn');
    assert.equal(E.resolveStorm(s, late), null);
    E.advance(s, 20 * s.rate + .001);
    assert.ok(E.stormDue(s));
    const { key } = E.resolveStorm(s, late);
    E.advance(s, 5 * s.rate);
    assert.equal(s.storm, null);
    assert.equal(E.allFixed(s), !late);
    if (!late) continue;
    assert.deepEqual(E.missingParts(s, key, 'solo'), []);
    const lines = { life: true, nav: true, capsule: true, lab: false, comms: true, lights: false };
    const tanks = [72, 80, 65].map(pressure => ({ ice: [0, 0, 0], pressure }));
    assert.ok(E.startRepair(s, key, { parts: { ...MODULES[key].needs }, puzzleOk: true, lines, tanks }).ok);
    E.advance(s, 8);
    assert.ok(E.allFixed(s));
  }
});

test('uzayda süzülür: tuş bırakılınca hemen durmaz, sınırdan çıkmaz, kapaktan döner', () => {
  const p = createPlayer();
  passLock(p, 'outside');
  assert.deepEqual([p.room, p.x, p.y], ['outside', HATCH.x, HATCH.y]);
  for (let i = 0; i < 20; i++) stepPlayer(p, { right: true }, .03);
  const x = p.x;
  assert.ok(x > HATCH.x);
  stepPlayer(p, {}, .03);
  assert.ok(p.x > x);
  for (let i = 0; i < 200; i++) stepPlayer(p, {}, .03);
  assert.equal(p.moving, false);
  for (let i = 0; i < 400; i++) { stepPlayer(p, { left: true, up: true }, .05); assert.ok(walkable(p)); }
  passLock(p, 'station');
  assert.equal(p.room, 'station');
  assert.ok(walkable(p));
});

test('bütün görev noktalarına yürünebilir', () => {
  for (const w of CLAMPS) assert.ok(walkable({ ...w, room: 'outside' }));
  for (const w of [...SWITCHES, ...EVENT_SPOTS]) assert.ok(walkable({ ...w, room: 'station' }), JSON.stringify(w));
  for (const { zone: z } of Object.values(OUTSIDE)) assert.ok(walkable({ x: z.x + z.w / 2, y: z.y + z.h / 2, room: 'outside' }));
  assert.ok(walkable({ ...LOCK, room: 'station' }));
  assert.ok(walkable({ x: SHELTER.x + SHELTER.w / 2, y: SHELTER.y + SHELTER.h / 2, room: 'station' }));
});

test('çatlak kaynakla tamamen kapanır, dalga dar aralıkta eşleşir', () => {
  for (let n = 0; n < 40; n++) {
    const { dots } = newCrack();
    for (const d of dots) assert.ok(d.x > 10 && d.x < 590 && d.y > 10 && d.y < 310);
    assert.equal(weldAt(dots, 5, 5, 1), false);
    let closed = false;
    for (const d of dots) closed = weldAt(dots, d.x, d.y, .2);
    assert.ok(closed);
  }
  assert.ok(waveMatch({ f: 50, a: 50 }, { f: 52, a: 47 }));
  assert.equal(waveMatch({ f: 50, a: 50 }, { f: 55, a: 50 }), false);
});

test('uzun görevde dış kilitler, Java ve kişisel panel kalkıştan önce tamamlanır', () => {
  const s = outsideDone(ready(1));
  s.consoleDone = false;
  s.capsule = 100;
  s.depot.found = Object.keys(s.stock);
  const crew = [{ id: 'solo', role: 'ada' }];
  assert.equal(E.verify(s, crew).ok, false);
  CLAMPS.forEach((_, i) => assert.ok(E.pull(s, 'clamps', i).ok));
  assert.equal(E.verify(s, crew).ok, false);
  assert.ok(E.runConsole(s, 'System.out.println("Hello World");').ok);
  assert.ok(E.verify(s, crew).ok);
  assert.equal(E.switchesOpen(s), false);
  for (const digit of s.pin) assert.ok(E.checkStep(s, 'solo', Number(digit)).ok);
  assert.ok(E.switchesOpen(s));
  SWITCHES.forEach((_, i) => assert.ok(E.pull(s, 'switches', i).ok));
  E.advance(s, s.countdown + 0.1);
  assert.ok(s.launched);
  assert.equal(E.missionTasks(s).filter(t => t.done).length, 11);
});

test('sayaç iki modda son 60 saniyeyi ve sıfırı doğru gösterir', () => {
  for (const mode of ['short','long']) {
    const s = E.createState(mode);
    assert.equal(E.missionClock(s).text, '09:00');
    const duration = E.remaining(s);
    s.t = duration - 60.01 * s.rate;
    assert.equal(E.missionClock(s).urgent, false);
    s.t = duration - 60 * s.rate;
    assert.deepEqual(E.missionClock(s), { seconds: 60, text: '01:00', urgent: true });
    s.t = duration - 9.2 * s.rate;
    assert.equal(E.missionClock(s).text, '00:10');
    s.t = duration + .001;
    assert.equal(E.missionClock(s).text, '00:00');
  }
});

test('iki modda da başlangıç ekibi süreyi belirler, ayrılma süreyi değiştirmez', () => {
  for (const mode of ['short', 'long']) {
    for (const [i, minutes] of [9, 7, 6, 5].entries()) {
      const s = E.createState(mode, i + 1);
      assert.equal(E.missionClock(s).seconds, minutes * 60);
      s.crew = 1;
      E.advance(s, s.rate * 10);
      assert.equal(E.missionClock(s).seconds, minutes * 60 - 10);
    }
  }
});
