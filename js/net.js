// Çok oyunculu bağlantı katmanı.
// Ev sahibi (sunum bilgisayarı) simülasyonu çalıştırır; diğer bilgisayarlar oda koduyla katılır.
//
// Üç taşıyıcı var, sayfa açılınca kendiliğinden seçilir:
//   • ws      : oyun `npm start` ile yerel sunucudan açıldıysa. Aynı Wi-Fi'daki bilgisayarlar sunucu üzerinden bağlanır.
//               İnternet gerekmez.
//   • internet: oyun GitHub Pages gibi statik bir yerden açıldıysa. Ücretsiz, hesap gerektirmeyen herkese açık bir
//               MQTT aracısı (WebSocket, 443/8884) mesajları taşır. Ağlar arası, NAT/WebRTC sorunu yok.
//   • yerel   : aynı tarayıcıda birden çok sekme (internetsiz test). URL'ye ?yerel ekleyin.
//
// Arayüz:
//   const room = await hostRoom(code, { onMsg(msg, from), onJoin(id), onLeave(id) })
//     room.broadcast(msg) · room.sendTo(id, msg) · room.close()
//   const link = await joinRoom(code, { onMsg(msg), onLeave() })
//     link.send(msg) · link.close()

const PREFIX = 'aurora26-';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // karışan karakterler (0/O, 1/I/L) yok

// Herkese açık MQTT aracıları (sırayla denenir). Oda kodu konu adının parçasıdır.
const BROKERS = [
  { url: 'wss://broker.hivemq.com:8884/mqtt' },
  { url: 'wss://public.cloud.shiftr.io', username: 'public', password: 'public' },
  { url: 'wss://broker.emqx.io:8084/mqtt' },
];

export const newCode = () => Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
export const cleanCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
const rid = () => Math.random().toString(36).slice(2, 10);

export const info = { transport: null, lan: [], broker: 0 };
export async function detect() {
  if (info.transport) return info;
  const q = new URLSearchParams(location.search);
  if (q.has('yerel')) return Object.assign(info, { transport: 'yerel' });
  // Wi-Fi daveti bu sunucuya aittir. Yavaş ağda farklı bir oda ağına geçme.
  if (q.get('lan') === '1' && location.protocol === 'http:') {
    return Object.assign(info, { transport: 'ws', lan: [location.origin + '/'] });
  }
  if (q.has('b')) info.broker = Math.min(BROKERS.length - 1, Math.max(0, Number(q.get('b')) || 0));
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 1500);
    const r = await fetch('__aurora', { cache: 'no-store', signal: ctl.signal });
    clearTimeout(timer);
    if (r.ok) { const j = await r.json(); if (j.relay) return Object.assign(info, { transport: 'ws', lan: j.lan || [] }); }
  } catch { /* statik barındırma: yerel sunucu yok */ }
  return Object.assign(info, { transport: window.mqtt ? 'internet' : 'yerel' });
}
export const useLocal = () => info.transport === 'yerel';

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
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error('Wi-Fi sunucusu yanıt vermedi. Davet adresini kontrol edin.'));
    }, 8000);
    ws.onopen = () => { clearTimeout(timer); resolve(ws); };
    ws.onerror = () => { clearTimeout(timer); reject(new Error('Wi-Fi sunucusuna bağlanılamadı.')); };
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

// ---------------- MQTT (internet, farklı ağlar) ----------------
// Konular:  aurora26/v1/<KOD>/host      ev sahibi varlığı (retained; ev sahibi düşünce boşalır)
//           aurora26/v1/<KOD>/up/<id>   katılımcı → ev sahibi
//           aurora26/v1/<KOD>/down/all  ev sahibi → herkes
//           aurora26/v1/<KOD>/down/<id> ev sahibi → tek kişi
const topic = (code, ...p) => ['aurora26/v1', code, ...p].join('/');
const enc = (o) => JSON.stringify(o);
const dec = (b) => { try { return JSON.parse(typeof b === 'string' ? b : new TextDecoder().decode(b)); } catch { return null; } };

function mqttConnect(index, will) {
  const b = BROKERS[index];
  return new Promise((resolve, reject) => {
    const c = window.mqtt.connect(b.url, {
      clientId: `aurora_${rid()}`, username: b.username, password: b.password,
      connectTimeout: 6000, reconnectPeriod: 2000, keepalive: 20, clean: true, will,
    });
    const timer = setTimeout(() => { c.end(true); reject(new Error('timeout')); }, 7000);
    c.once('connect', () => { clearTimeout(timer); resolve(c); });
    c.once('error', () => { clearTimeout(timer); c.end(true); reject(new Error('error')); });
  });
}
async function mqttAny(will) {
  const order = [info.broker, ...BROKERS.keys()].filter((v, i, a) => a.indexOf(v) === i);
  for (const i of order) {
    try { const c = await mqttConnect(i, will); info.broker = i; return c; } catch { /* sıradakini dene */ }
  }
  throw new Error('İnternet bağlantı sunucularına ulaşılamadı. Ağ engelliyor olabilir: telefon hotspot\'u deneyin ya da oyunu "npm start" ile yerel sunucudan açın.');
}
// Bir konudaki retained mesajı kısa süre bekle (oda var mı?)
function peekRetained(c, t, ms = 1500) {
  return new Promise((resolve) => {
    let got = null;
    const onMsg = (tp, payload) => { if (tp === t && payload.length) got = dec(payload); };
    c.on('message', onMsg);
    c.subscribe(t, () => setTimeout(() => { c.removeListener('message', onMsg); c.unsubscribe(t); resolve(got); }, ms));
  });
}

async function mqttHost(code, h) {
  const hostTopic = topic(code, 'host');
  const c = await mqttAny({ topic: hostTopic, payload: '', retain: true, qos: 1 });
  const existing = await peekRetained(c, hostTopic, 1200);
  if (existing && existing.alive) { c.end(true); throw new Error('code-taken'); }
  const peers = new Set();
  c.on('message', (t, payload) => {
    const parts = t.split('/');
    if (parts[3] !== 'up') return;
    const id = parts[4], msg = dec(payload);
    if (!msg) return;
    if (msg.t === '_hello') { if (!peers.has(id)) { peers.add(id); h.onJoin(id); } return; }
    if (msg.t === '_bye') { if (peers.delete(id)) h.onLeave(id); return; }
    if (peers.has(id)) h.onMsg(msg, id);
  });
  c.subscribe(topic(code, 'up', '+'));
  c.publish(hostTopic, enc({ alive: true, at: Date.now() }), { retain: true, qos: 1 });
  addEventListener('beforeunload', () => c.publish(hostTopic, '', { retain: true }));
  return {
    transport: 'internet',
    broadcast: (msg) => peers.size && c.publish(topic(code, 'down', 'all'), enc(msg)),
    sendTo: (id, msg) => c.publish(topic(code, 'down', id), enc(msg)),
    close: () => { c.publish(hostTopic, '', { retain: true }); c.end(); },
  };
}
async function mqttJoin(code, h) {
  const me = rid();
  const up = topic(code, 'up', me);
  const c = await mqttAny({ topic: up, payload: enc({ t: '_bye' }), qos: 0, retain: false });
  const host = await peekRetained(c, topic(code, 'host'), 1500);
  if (!host || !host.alive) { c.end(true); throw new Error('Oda bulunamadı. Kodu ve ev sahibinin oda açtığını kontrol edin.'); }
  return new Promise((resolve, reject) => {
    let alive = false;
    const timer = setTimeout(() => { c.end(true); reject(new Error('Ev sahibinden yanıt gelmedi.')); }, 10000);
    c.on('message', (t, payload) => {
      if (t === topic(code, 'host')) { if (!payload.length && alive) h.onLeave(); return; }
      const msg = dec(payload);
      if (!msg) return;
      if (!alive && msg.t === 'welcome') {
        alive = true; clearTimeout(timer);
        resolve({ transport: 'internet', send: (m) => c.publish(up, enc(m)), close: () => { c.publish(up, enc({ t: '_bye' })); c.end(); } });
      }
      if (msg.t === 'full') { clearTimeout(timer); c.end(true); reject(new Error('Oda dolu (en fazla 4 astronot).')); return; }
      if (alive || msg.t === 'welcome') h.onMsg(msg);
    });
    c.subscribe([topic(code, 'down', 'all'), topic(code, 'down', me), topic(code, 'host')], () => {
      c.publish(up, enc({ t: '_hello' }));
    });
    addEventListener('beforeunload', () => c.publish(up, enc({ t: '_bye' })));
  });
}

export async function hostRoom(code, h) {
  await detect();
  if (info.transport === 'ws') return wsHost(code, h);
  if (info.transport === 'internet') return mqttHost(code, h);
  return localHost(code, h);
}
export async function joinRoom(code, h) {
  await detect();
  if (info.transport === 'ws') return wsJoin(code, h);
  if (info.transport === 'internet') return mqttJoin(code, h);
  return localJoin(code, h);
}
