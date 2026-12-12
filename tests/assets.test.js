import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

test('Wi-Fi sunucusu için stil görselleri ve depo dosyaları doğrudan assets içinde', () => {
  const root = new URL('../', import.meta.url);
  const css = readFileSync(new URL('css/style.css', root), 'utf8');
  const assets = new Set(['assets/supply-room.jpg', 'assets/supply-room.png', 'assets/event_arrow.png']);
  for (const [, path] of css.matchAll(/url\(['"]?\.\.\/(assets\/[^)'"]+)/g)) assets.add(path);
  assert.ok(assets.has('assets/event_fuse.png'));
  for (const path of assets) {
    // server.js yalnızca tek düzeydeki görselleri sunar.
    assert.match(path, /^assets\/[\w.-]+\.(png|jpg|svg)$/);
    assert.ok(statSync(new URL(path, root)).size > 0, path);
  }
});
