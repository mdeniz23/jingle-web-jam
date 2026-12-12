import test from 'node:test';
import assert from 'node:assert/strict';

test('Wi-Fi daveti sunucu keşfini beklemeden aynı adrese bağlanır', async t => {
  globalThis.location = new URL('http://192.168.1.20:5176/?oda=ABCD&lan=1');
  t.after(() => { delete globalThis.location; });
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw new Error('Ağ gecikmesi'); });
  const { detect } = await import('../js/net.js?wifi');
  const info = await detect();
  assert.equal(info.transport, 'ws');
  assert.deepEqual(info.lan, [location.origin + '/']);
  assert.equal(fetch.mock.callCount(), 0);
});

test('aynı cihaz modu Wi-Fi davetinden önceliklidir', async t => {
  globalThis.location = new URL('http://localhost:5176/?yerel&lan=1');
  t.after(() => { delete globalThis.location; });
  const { detect } = await import('../js/net.js?local');
  assert.equal((await detect()).transport, 'yerel');
});
