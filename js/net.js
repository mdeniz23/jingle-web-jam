// Çok oyunculu bağlantı katmanı.
// Ev sahibi (sunum bilgisayarı) simülasyonu çalıştırır; diğer bilgisayarlar oda koduyla katılır.
//
// Üç taşıyıcı var, sayfa açılınca kendiliğinden seçilir:
//   • ws     : oyun `npm start` ile yerel sunucudan açıldıysa. Aynı Wi-Fi'daki bilgisayarlar sunucu üzerinden bağlanır.
//              İnternet ve WebRTC gerekmez; sunumda en sağlam yol budur.
//   • webrtc : oyun GitHub Pages gibi statik bir yerden açıldıysa. PeerJS'in ücretsiz sinyal sunucusuyla eşleşir.
//   • yerel  : aynı tarayıcıda birden çok sekme (internetsiz test). URL'ye ?yerel ekleyin.
//
// Arayüz:
//   const room = await hostRoom(code, { onMsg(msg, from), onJoin(id), onLeave(id) })
//     room.broadcast(msg) · room.sendTo(id, msg) · room.close()
//   const link = await joinRoom(code, { onMsg(msg), onLeave() })
//     link.send(msg) · link.close()

const PREFIX = 'aurora26-';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // karışan karakterler (0/O, 1/I/L) yok

export const newCode = () => Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
export const cleanCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
export const info = { transport: null, lan: [] };
export async function detect() {
  if (info.transport) return info;
  if (new URLSearchParams(location.search).has('yerel')) return Object.assign(info, { transport: 'yerel' });
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 1500);
    const r = await fetch('__aurora', { cache: 'no-store', signal: ctl.signal });
    clearTimeout(timer);
    if (r.ok) { const j = await r.json(); if (j.relay) return Object.assign(info, { transport: 'ws', lan: j.lan || [] }); }
  } catch { /* statik barındırma: sunucu yok */ }
  return Object.assign(info, { transport: window.Peer ? 'webrtc' : 'yerel' });
}
export const useLocal = () => info.transport === 'yerel';
const rid = () => Math.random().toString(36).slice(2, 10);

// ---------------- BroadcastChannel (aynı tarayıcı) ----------------
function localHost(code, h) {
  const ch = new BroadcastChannel(PREFIX + code);
  const peers = new Set();
  ch.onmessage = ({ data: { from, to, msg } }) => {
    if (to !== 'host') return;
    if (msg.t === '_hello') { peers.add(from); h.onJoin(from); return; }
    if (msg.t === '_bye') { peers.delete(from); h.onLeave(from); return; }
    if (peers.has(from)) h.onMsg(msg, from);
  };
  const post = (to, msg) => ch.postMessage({ from: 'host', to, msg });
  return Promise.resolve({
    transport: 'yerel',
    broadcast: (msg) => peers.size && post('*', msg),
    sendTo: (id, msg) => post(id, msg),
    close: () => { post('*', { t: '_closed' }); ch.close(); },
  });
}
function localJoin(code, h) {
  const ch = new BroadcastChannel(PREFIX + code);
  const me = rid();
  let alive = false;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { ch.close(); reject(new Error('Oda bulunamadı. Kod doğru mu, ev sahibi sekmesi açık mı?')); }, 2500);
    ch.onmessage = ({ data: { from, to, msg } }) => {
      if (from !== 'host' || (to !== '*' && to !== me)) return;
      if (msg.t === '_closed') { h.onLeave(); return; }
      if (!alive && msg.t === 'welcome') { alive = true; clearTimeout(timer); resolve(link); }
      if (alive || msg.t === 'full') h.onMsg(msg);
      if (msg.t === 'full') { clearTimeout(timer); reject(new Error('Oda dolu (en fazla 4 astronot).')); }
    };
    const send = (msg) => ch.postMessage({ from: me, to: 'host', msg });
    const link = { transport: 'yerel', send, close: () => { send({ t: '_bye' }); ch.close(); } };
    addEventListener('beforeunload', () => send({ t: '_bye' }));
    send({ t: '_hello' });
  });
}

// ---------------- WebSocket (yerel sunucu, aynı ağ) ----------------
function wsOpen() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.onopen = () => resolve(ws);
    ws.onerror = () => reject(new Error('Yerel sunucuya bağlanılamadı. Sunucu açık mı?'));
  });
}
async function wsHost(code, h) {
  const ws = await wsOpen();
  const out = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
  return new Promise((resolve, reject) => {
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.t === '_ok') resolve({ transport: 'ws', broadcast: (msg) => out({ t: '_bcast', msg }), sendTo: (id, msg) => out({ t: '_to', id, msg }), close: () => ws.close() });
      if (m.t === '_err') { ws.close(); reject(new Error(m.text)); }
      if (m.t === '_joined') h.onJoin(m.id);
      if (m.t === '_left') h.onLeave(m.id);
      if (m.t === '_from') h.onMsg(m.msg, m.id);
    };
    ws.onclose = () => h.onLeave?.('_server');
    out({ t: '_host', code });
  });
}
async function wsJoin(code, h) {
  const ws = await wsOpen();
  const out = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
  return new Promise((resolve, reject) => {
    let alive = false;
    const timer = setTimeout(() => { ws.close(); reject(new Error('Ev sahibinden yanıt gelmedi.')); }, 8000);
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.t === '_err') { clearTimeout(timer); ws.close(); reject(new Error(m.text)); return; }
      if (m.t === '_closed') { h.onLeave(); return; }
      if (m.t !== '_msg') return;
      if (!alive && m.msg.t === 'welcome') { alive = true; clearTimeout(timer); resolve({ transport: 'ws', send: (msg) => out({ t: '_to_host', msg }), close: () => ws.close() }); }
      if (m.msg.t === 'full') { clearTimeout(timer); reject(new Error('Oda dolu (en fazla 4 astronot).')); }
      h.onMsg(m.msg);
    };
    ws.onclose = () => alive && h.onLeave();
    out({ t: '_join', code });
  });
}

// ---------------- PeerJS (farklı bilgisayarlar) ----------------
function peerHost(code, h) {
  return new Promise((resolve, reject) => {
    const peer = new window.Peer(PREFIX + code, { debug: 1 });
    const conns = new Map();
    peer.on('open', () => resolve({
      transport: 'webrtc',
      broadcast: (msg) => conns.forEach((c) => c.open && c.send(msg)),
      sendTo: (id, msg) => conns.get(id)?.open && conns.get(id).send(msg),
      close: () => peer.destroy(),
    }));
    peer.on('connection', (conn) => {
      conn.on('open', () => { conns.set(conn.peer, conn); h.onJoin(conn.peer); });
      conn.on('data', (msg) => h.onMsg(msg, conn.peer));
      conn.on('close', () => { conns.delete(conn.peer); h.onLeave(conn.peer); });
      conn.on('error', () => { conns.delete(conn.peer); h.onLeave(conn.peer); });
    });
    peer.on('error', (e) => reject(new Error(e.type === 'unavailable-id' ? 'code-taken'
      : `Oda açılamadı (${e.type}): PeerJS sunucusuna ulaşılamıyor. İnternet yoksa veya ağ engelliyorsa oyunu "npm start" ile yerel sunucudan açın.`)));
  });
}
function peerJoin(code, h) {
  return new Promise((resolve, reject) => {
    const peer = new window.Peer({ debug: 1 });
    const timer = setTimeout(() => { peer.destroy(); reject(new Error('Ev sahibine ulaşılamadı. Ağ WebRTC\'yi engelliyor olabilir; telefon hotspot\'u deneyin.')); }, 12000);
    peer.on('open', () => {
      const conn = peer.connect(PREFIX + code, { reliable: true });
      let alive = false;
      conn.on('open', () => conn.send({ t: '_hello' }));
      conn.on('data', (msg) => {
        if (!alive && msg.t === 'welcome') {
          alive = true; clearTimeout(timer);
          resolve({ transport: 'webrtc', send: (m) => conn.open && conn.send(m), close: () => peer.destroy() });
        }
        if (msg.t === 'full') { clearTimeout(timer); reject(new Error('Oda dolu (en fazla 4 astronot).')); }
        h.onMsg(msg);
      });
      conn.on('close', () => h.onLeave());
    });
    peer.on('error', (e) => {
      clearTimeout(timer);
      reject(new Error(e.type === 'peer-unavailable' ? 'Oda bulunamadı. Kodu kontrol edin.' : `Bağlantı kurulamadı (${e.type}).`));
    });
  });
}

export async function hostRoom(code, h) {
  await detect();
  if (info.transport === 'ws') return wsHost(code, h);
  if (useLocal()) return localHost(code, h);
  const wrap = { ...h, onMsg: (msg, from) => (msg.t === '_hello' ? null : h.onMsg(msg, from)) };
  return peerHost(code, wrap);
}
export async function joinRoom(code, h) {
  await detect();
  if (info.transport === 'ws') return wsJoin(code, h);
  return useLocal() ? localJoin(code, h) : peerJoin(code, h);
}
