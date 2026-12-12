// Aurora-26 yerel sunucu: oyunu yayınlar ve aynı ağdaki bilgisayarları birbirine bağlar.
// İnternet ve WebRTC gerekmez; tüm cihazların aynı Wi-Fi'da (ya da aynı telefon hotspot'unda) olması yeterli.
//
//   npm install      (ilk sefer)
//   npm start        → ekranda diğer bilgisayarların açacağı adres yazar
//
// Sunucu yalnız mesaj taşır; simülasyonu yine ev sahibinin tarayıcısı çalıştırır.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const localOnly = process.env.AURORA_LOCAL_ONLY === '1';
const bindAddress = localOnly ? '127.0.0.1' : process.env.AURORA_LAN_IP || '0.0.0.0';
const PORT = Number(process.env.PORT) || 5173;
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json', '.md': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml' };

const lanUrls = () => localOnly ? [] : Object.values(os.networkInterfaces()).flat()
  .filter((i) => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.') &&
    (bindAddress === '0.0.0.0' || i.address === bindAddress))
  .map((i) => `http://${i.address}:${PORT}/`);

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/__aurora') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ relay: true, lan: lanUrls() }));
    return;
  }
  const resource = url.pathname === '/' ? '/index.html' : url.pathname;
  if (!/^\/(?:index\.html|css\/style\.css|js\/(?:vendor\/)?[\w.-]+\.js|assets\/[\w.-]+\.(?:png|jpg|svg|json))$/.test(resource)) {
    res.writeHead(404); res.end(); return;
  }
  const file = path.join(ROOT, resource);
  if (!file.startsWith(ROOT) || file.includes(`${path.sep}node_modules${path.sep}`) || file.includes(`${path.sep}.git`)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('Bulunamadı'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(data);
  });
});

// ---- oda aktarıcı ----
const rooms = new Map();          // kod → { host: ws, clients: Map<id, ws> }
let nextId = 1;
const send = (ws, obj) => ws.readyState === 1 && ws.send(JSON.stringify(obj));
const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (ws) => {
  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m.t === '_host') {
      if (rooms.has(m.code)) { send(ws, { t: '_err', text: 'code-taken' }); return; }
      rooms.set(m.code, { host: ws, clients: new Map() });
      ws.room = m.code; ws.isHost = true;
      send(ws, { t: '_ok' });
      console.log(`Oda açıldı: ${m.code}`);
    } else if (m.t === '_join') {
      const room = rooms.get(m.code);
      if (!room) { send(ws, { t: '_err', text: 'Oda bulunamadı. Kodu kontrol edin.' }); return; }
      ws.id = `c${nextId++}`; ws.room = m.code;
      room.clients.set(ws.id, ws);
      send(room.host, { t: '_joined', id: ws.id });
    } else if (ws.isHost) {
      const room = rooms.get(ws.room);
      if (!room) return;
      if (m.t === '_bcast') room.clients.forEach((c) => send(c, { t: '_msg', msg: m.msg }));
      if (m.t === '_to') { const c = room.clients.get(m.id); if (c) send(c, { t: '_msg', msg: m.msg }); }
    } else if (ws.id && m.t === '_to_host') {
      const room = rooms.get(ws.room);
      if (room) send(room.host, { t: '_from', id: ws.id, msg: m.msg });
    }
  });
  ws.on('close', () => {
    const room = rooms.get(ws.room);
    if (!room) return;
    if (ws.isHost) {
      room.clients.forEach((c) => send(c, { t: '_closed' }));
      rooms.delete(ws.room);
      console.log(`Oda kapandı: ${ws.room}`);
    } else if (ws.id) {
      room.clients.delete(ws.id);
      send(room.host, { t: '_left', id: ws.id });
    }
  });
});

server.listen(PORT, bindAddress, () => {
  console.log('\nAurora-26 sunucusu çalışıyor.\n');
  console.log(`  Bu bilgisayar:          http://${bindAddress === '0.0.0.0' ? 'localhost' : bindAddress}:${PORT}/`);
  if (localOnly) return;
  const lan = lanUrls();
  if (lan.length) lan.forEach((u) => console.log(`  Diğer bilgisayarlar:    ${u}`));
  else console.log('  Ağ adresi bulunamadı: Wi-Fi\'a ya da hotspot\'a bağlı mısınız?');
  console.log('\nHerkes aynı Wi-Fi\'da (veya aynı telefon hotspot\'unda) olmalı. Kapatmak için Ctrl+C.\n');
});
