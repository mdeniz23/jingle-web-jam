import { rackAt } from '../js/world.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer, stepPlayer, walkable } from '../js/world.js';

test('güney geçidi oyuncuyu depo kapısına taşır, dönüşte yatay konum korunur', () => {
  for (const x of [538, 580, 622]) {
    const p = { ...createPlayer(), x, y: 650 };
    stepPlayer(p, { down: true }, .03);
    assert.equal(p.room, 'depot');
    assert.ok(p.y < 120 && walkable(p));
    stepPlayer(p, {}, .03);
    assert.equal(p.room, 'depot');
    for (let i = 0; i < 18; i++) stepPlayer(p, { up: true }, .03);
    assert.equal(p.room, 'station');
    assert.equal(p.x, x);
    assert.ok(p.y > 600 && walkable(p));
    assert.ok(p.dist < 100);
  }
});

test('duvarlardan geçilmez, depodaki raf ve sandıklar yürüyüşü sınırlar', () => {
  assert.equal(walkable({ x: 760, y: 20, room: 'station' }), false);
  assert.equal(walkable({ x: 600, y: 640, room: 'depot' }), false);
  assert.equal(walkable({ x: 580, y: 520, room: 'depot' }), false);
  assert.equal(walkable({ x: 150, y: 440, room: 'depot' }), false);
  assert.equal(walkable({ x: 580, y: 250, room: 'depot' }), true);
});

test('raf etkileşimleri rafın dibinde ve sandığın iki yanında çalışır', () => {
  for (const [x,y,key] of [[230,185,'sigorta'],[230,600,'kablo'],[930,185,'conta'],
    [930,600,'valf'],[420,600,'jiroskop'],[738,600,'jiroskop'],[580,450.99,'jiroskop'],
    [580,104,undefined]]) assert.equal(rackAt({x,y}),key);
});
