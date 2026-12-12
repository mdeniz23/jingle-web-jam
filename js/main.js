// Aurora-26: arayüz, oyun döngüsü, çok oyunculu oturum.
//
// Oturum modları
//   solo   : tek bilgisayar. Pencere açıkken simülasyon durur.
//   host   : görev kontrolü (sunum bilgisayarı). Simülasyonu tek başına bu çalıştırır, durumu herkese yayınlar.
//   client : odaya katılan bilgisayar. Kendi astronotunu yürütür, kararlarını ev sahibine gönderir.
import { SIM, BOTS, STOCK, MODULES, ROCKET, CREW, ROLE_ORDER, SPAWN, SPAWN_OFFSETS, SCAN, RECHARGE, RATES } from './data.js?v=7';
import * as E from './engine.js?v=7';
import { MAP_W, MAP_H, findPath, createPlayer, stepPlayer } from './world.js?v=7';
import { powerPuzzle, pipePuzzle, calibPuzzle, newPipes, newCircuit, copyCells, powerFlow } from './puzzles.js?v=7';
import { newCode, cleanCode, hostRoom, joinRoom, useLocal, detect, info as netInfo } from './net.js?v=7';

const $ = (s, r = document) => r.querySelector(s);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PATCHES = {
  fix_nose: { x: 940, y: 0 }, fix_fin: { x: 958, y: 186 }, fix_leak: { x: 818, y: 102 },
  fix_hatch: { x: 922, y: 189 }, fix_light: { x: 974, y: 168 },
};

// ================= oturum =================
const session = { mode: null, me: 'solo', role: 'ada', code: null, room: null, link: null, transport: '' };
const roster = new Map();              // (ev sahibi) bağlantı id → rol
const players = {};                    // id → astronot (konum, animasyon, DOM)
let S, ui, P;

function freshUi(prev) {
  return {
    started: prev?.started ?? false, paused: false, fast: false, modal: null, ff: 0, ffDone: null, ended: false,
    drawer: prev?.drawer ?? false, pendingOpen: null, sig: {}, family: new Set(),
    plans: Object.fromEntries(Object.keys(MODULES).map((k) => [k, { bot: null, parts: {}, puzzleOk: false, lines: null }])),
    cache: { power: { circuit: newCircuit(), loaded: null }, life: { tiles: newPipes() }, nav: { calib: { pitch: 0, yaw: 0, roll: 0 } } },
  };
}
function newGame() {
  S = E.createState();
  ui = freshUi(ui);
  E.log(S, 'Aurora-26: güç, yaşam destek ve yönelim arızası. Otomatik kalkış izni kilitlendi.', 'crit');
  document.querySelectorAll('.patch').forEach((p) => p.classList.remove('on'));
  $('#end').hidden = true;
  cancelAnimationFrame(endAnim);
  closeModal();
  setBtn('#btn-pause', false); setBtn('#btn-fast', false);
  $('#pause-veil').hidden = true;
  if (P) respawn(P);
}

// ================= sahne =================
const stage = $('#stage'), box = $('#stage-box');
let scale = 1;
function fit() {
  const top = $('.top').getBoundingClientRect().height + 14 + 28 + 46;   // üst çubuk, girlanda, boşluk, yardım satırı
  scale = Math.min((innerWidth - 32) / MAP_W, (innerHeight - top) / MAP_H);
  scale = Math.max(0.3, scale);
  box.style.width = `${MAP_W * scale}px`;
  box.style.height = `${MAP_H * scale}px`;
  stage.style.transform = `scale(${scale})`;
}
addEventListener('resize', fit);
new ResizeObserver(fit).observe($('.top'));

$('#patches').innerHTML = Object.entries(PATCHES)
  .map(([k, p]) => `<img class="patch" id="${k}" src="assets/${k}.png" style="left:${p.x}px;top:${p.y}px" alt="">`).join('');
const rz = ROCKET.zone;
$('#zones').innerHTML = Object.entries(MODULES).map(([k, m]) =>
  `<div class="zone" id="z-${k}" style="left:${m.zone.x}px;top:${m.zone.y}px;width:${m.zone.w}px;height:${m.zone.h}px"></div>
   <div class="tag" id="t-${k}" style="left:${m.label.x}px;top:${m.label.y}px"></div>`).join('') +
  `<div class="zone round" id="z-rocket" style="left:${rz.cx - rz.r}px;top:${rz.cy - rz.r}px;width:${rz.r * 2}px;height:${rz.r * 2}px"></div>
   <div class="tag" id="t-rocket" style="left:${rz.cx}px;top:${rz.cy + rz.r + 30}px"></div>`;
{
  const cols = ['#ff4d5e', '#ffd257', '#3ee08f', '#5fd4ff'];
  const runs = [[48, 188, 300], [770, 338, 1112], [352, 252, 742]];
  let html = '', n = 0;
  for (const [x1, y1, x2] of runs)
    for (let x = x1; x <= x2; x += 22, n++)
      html += `<i style="left:${x}px;top:${y1 + (n % 2) * 4}px;color:${cols[n % 4]};animation-delay:${(n % 3) * 0.4}s"></i>`;
  $('#lights').innerHTML = html;
}
$('#bots').innerHTML = Object.entries(BOTS)
  .map(([k, b]) => `<div class="bot" id="b-${k}" style="--c:${b.color};left:${b.dock.x}px;top:${b.dock.y}px"><div class="core"></div><b>${k}</b></div>`).join('');

// ================= astronotlar =================
// Sprite sheet: 0-3 yürüme (mesafeye bağlı), 4-7 bekleme/nefes (zamana bağlı).
const CFG = { w: 65, h: 80, face: 1 };
const STEP_PX = 11;
const BREATH = [[4, 0.8], [5, 0.45], [6, 0.7], [7, 0.45]];
const BREATH_LEN = BREATH.reduce((a, [, d]) => a + d, 0);
function idleFrame(t) {
  let x = t % BREATH_LEN;
  for (const [f, d] of BREATH) { if (x < d) return f; x -= d; }
  return 4;
}
const spawnPoint = (role) => {
  const [dx, dy] = SPAWN_OFFSETS[Math.max(0, ROLE_ORDER.indexOf(role))];
  return { x: SPAWN.x + dx, y: SPAWN.y + dy };
};
function addPlayer(id, role, isMe) {
  if (players[id]) return players[id];
  const c = CREW[role];
  const p = Object.assign(createPlayer(), spawnPoint(role), { id, role, isMe, tx: null, ty: null });
  const el = document.createElement('div');
  el.className = `walker${isMe ? ' me' : ''}`;
  el.style.cssText = `--w:${CFG.w}px;--h:${CFG.h}px;--c:${c.color}`;
  el.innerHTML = `<div class="shadow"></div><div class="spr" style="background-image:url(assets/astronaut_walk.png);filter:hue-rotate(${c.hue}deg)"></div><span class="nm">${esc(c.name)}${isMe && session.mode !== 'solo' ? ' (sen)' : ''}</span>`;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', c.name);
  $('#players').appendChild(el);
  p.el = el;
  players[id] = p;
  beam(p.x, p.y);
  renderRoster();
  return p;
}
function removePlayer(id) {
  players[id]?.el.remove();
  delete players[id];
  renderRoster();
}
function respawn(p) { Object.assign(p, spawnPoint(p.role), { path: [], moving: false }); beam(p.x, p.y); }
function beam(x, y) {
  if (reduced) return;
  const b = document.createElement('div');
  b.className = 'beam'; b.style.left = `${x}px`; b.style.top = `${y}px`;
  stage.appendChild(b);
  setTimeout(() => b.remove(), 1200);
}
function drawWalker(o, dt) {
  o.idleT = o.moving ? 0 : (o.idleT ?? Math.random() * BREATH_LEN) + (reduced ? 0 : dt);
  const frame = o.moving ? Math.floor(o.dist / STEP_PX) % 4 : idleFrame(o.idleT);
  const bob = o.moving && frame % 2 === 1 ? -1 : 0;
  o.el.style.transform = `translate(${o.x - CFG.w / 2}px, ${o.y - CFG.h + bob}px)`;
  const spr = o.el.children[1];
  spr.style.backgroundPositionX = `${-frame * CFG.w}px`;
  spr.style.transform = `scaleX(${o.face * CFG.face})`;
  o.el.style.zIndex = Math.round(o.y);
  if (o.moving && frame !== o.lastFrame && frame % 2 === 0 && !reduced) puff(o.x + (frame ? -6 : 6) * o.face, o.y - 2);
  o.lastFrame = frame;
}
function puff(x, y) {
  const d = document.createElement('div');
  d.className = 'puff'; d.style.left = `${x}px`; d.style.top = `${y}px`;
  $('#puffs').appendChild(d);
  setTimeout(() => d.remove(), 520);
}
function renderRoster() {
  const list = Object.values(players).sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
  $('#roster').innerHTML = session.mode === 'solo' ? '' : list.map((p) => `<span class="${p.isMe ? 'me' : ''}" style="--c:${CREW[p.role].color}">${esc(CREW[p.role].name)}</span>`).join('');
  $('#lobby-list').innerHTML = list.map((p) => `<li style="--c:${CREW[p.role].color}"><i></i>${esc(CREW[p.role].name)}${p.isMe ? ' (bu bilgisayar)' : ''}</li>`).join('');
  if (session.code) $('#room-chip').innerHTML = `Oda <b>${session.code}</b> · ${list.length}/4`;
}

// ================= ağ =================
const posList = () => Object.values(players).map((p) => ({ id: p.id, role: p.role, x: Math.round(p.x), y: Math.round(p.y), face: p.face, moving: p.moving, dist: Math.round(p.dist) }));
const ctl = () => ({ paused: ui.paused, fast: ui.fast, started: ui.started });
function pushState() { if (session.mode === 'host') session.room.broadcast({ t: 'state', S, ctl: ctl() }); }

async function startHost() {
  session.mode = 'host'; session.me = 'host'; session.role = 'ada';
  $('#intro-msg').textContent = 'Oda açılıyor…';
  const handlers = {
    onJoin(id) {
      const used = new Set(roster.values()); used.add('ada');
      const role = ROLE_ORDER.find((r) => !used.has(r));
      if (!role) { session.room.sendTo(id, { t: 'full' }); return; }
      roster.set(id, role);
      addPlayer(id, role, false);
      session.room.sendTo(id, { t: 'welcome', you: id, role, S, ctl: ctl(), players: posList() });
      toastAll('Ekip', `${CREW[role].name} istasyona katıldı.`);
    },
    onLeave(id) {
      const role = roster.get(id);
      roster.delete(id);
      removePlayer(id);
      if (role) toastAll('Ekip', `${CREW[role].name} bağlantıdan düştü.`);
    },
    onMsg(msg, from) {
      const p = players[from];
      if (p) p.seen = performance.now();
      if (msg.t === 'pos' && p) Object.assign(p, { tx: msg.x, ty: msg.y, face: msg.face, moving: msg.moving, dist: msg.dist });
      if (msg.t === 'act') doAction(msg.kind, msg.a, from);
    },
  };
  for (let i = 0; i < 4; i++) {
    session.code = newCode();
    try { session.room = await hostRoom(session.code, handlers); break; }
    catch (e) { if (e.message !== 'code-taken') { $('#intro-msg').textContent = `${e.message} Tek oyunculu devam edebilirsiniz.`; session.mode = null; return; } }
  }
  session.transport = session.room.transport;
  $('#intro').hidden = true;
  $('#room-chip').hidden = false;
  P = addPlayer('host', 'ada', true);
  openLobby();
  setInterval(() => session.room.broadcast({ t: 'pos', list: posList() }), 66);
  setInterval(pushState, 250);
  // kapanan sekmeler her zaman "close" olayı göndermez: 6 sn ses vermeyen astronotu düşür
  setInterval(() => {
    for (const [id, role] of roster) {
      const p = players[id];
      if (p && p.seen && performance.now() - p.seen > 6000) handlers.onLeave(id);
    }
  }, 2000);
}

async function startClient(code) {
  code = cleanCode(code);
  if (code.length !== 4) { $('#intro-msg').textContent = 'Oda kodu 4 karakter olmalı.'; return; }
  $('#intro-msg').textContent = `${code} odasına bağlanılıyor…`;
  session.mode = 'client'; session.code = code;
  try {
    session.link = await joinRoom(code, {
      onMsg: clientMsg,
      onLeave() { toast('Bağlantı', 'Ev sahibiyle bağlantı koptu. Sayfayı yenileyip tekrar katılabilirsiniz.', 'info'); },
    });
  } catch (e) {
    session.mode = null;
    $('#intro-msg').textContent = e.message;
    return;
  }
  session.transport = session.link.transport;
  setInterval(() => P && session.link.send({ t: 'pos', x: Math.round(P.x), y: Math.round(P.y), face: P.face, moving: P.moving, dist: Math.round(P.dist) }), 66);
}
function clientMsg(msg) {
  if (msg.t === 'welcome') {
    session.me = msg.you; session.role = msg.role;
    S = msg.S; applyCtl(msg.ctl);
    $('#intro').hidden = true;
    $('#room-chip').hidden = false;
    for (const q of msg.players) if (q.id !== msg.you) Object.assign(addPlayer(q.id, q.role, false), q);
    P = addPlayer(msg.you, msg.role, true);
    for (const b of ['#btn-pause', '#btn-fast', '#btn-reset']) $(b).hidden = true;
    toast('Hoş geldin', `${CREW[msg.role].name} olarak istasyondasın. ${ui.started ? 'Görev sürüyor!' : 'Ev sahibi görevi başlatınca süre işlemeye başlar.'}`, 'info');
    renderAll(true);
  }
  if (msg.t === 'state') {
    S = msg.S; applyCtl(msg.ctl);
    if ((S.launched || S.failed) && !ui.ended) { closeModal(); showEnd(!!S.launched); }
  }
  if (msg.t === 'pos') {
    const seen = new Set();
    for (const q of msg.list) {
      seen.add(q.id);
      if (q.id === session.me) continue;
      const p = players[q.id] || addPlayer(q.id, q.role, false);
      Object.assign(p, { tx: q.x, ty: q.y, face: q.face, moving: q.moving, dist: q.dist });
    }
    for (const id of Object.keys(players)) if (!seen.has(id) && id !== session.me) removePlayer(id);
  }
  if (msg.t === 'toast') toast(msg.title, msg.text, msg.kind);
  if (msg.t === 'reset') { newGame(); toast('Görev kontrol', 'Görev sıfırlandı. Herkes ortada yeniden başlıyor.', 'info'); }
}
function applyCtl(c) {
  ui.paused = c.paused; ui.fast = c.fast;
  ui.started = c.started;
  $('#pause-veil').hidden = !ui.paused;
}

// Bir karar: istemciden ev sahibine gider; ev sahibi/solo doğrudan uygular.
function act(kind, a = {}) {
  if (session.mode === 'client') { session.link.send({ t: 'act', kind, a }); return { ok: true, pending: true }; }
  return doAction(kind, a, session.me);
}
function doAction(kind, a, from) {
  let r = { ok: false, errors: ['Bilinmeyen işlem.'] };
  const who = CREW[from === session.me ? session.role : roster.get(from)]?.name;
  if (kind === 'repair') {
    // devrenin beslediği hatları ev sahibi hesaplar, gönderilen sonuca güvenmez
    const plan = a.mod === 'power' ? { ...a.plan, lines: powerFlow(a.plan.cells || []).lines } : a.plan;
    r = E.startRepair(S, a.mod, plan);
    if (r.ok && a.mod === 'power') S.circuit = copyCells(a.plan.cells);
  }
  if (kind === 'scan') {
    r = E.scan(S, a.mod);
    if (r.ok) { S.scanning = a.mod; fastForward(SCAN.minutes, () => { S.scanning = null; pushState(); renderModal(); }); }
  }
  if (kind === 'recharge') r = E.recharge(S, a.bot);
  if (kind === 'verify') r = E.verify(S);
  if (kind === 'lines') {
    const { lines } = powerFlow(a.cells || []);
    const errors = S.modules.power.status === 'fixed' ? E.checkLines(lines) : ['Güç modülü henüz onarılmadı.'];
    r = { ok: false, errors };
    if (!errors.length) {
      S.lines = lines;
      S.circuit = copyCells(a.cells);
      E.log(S, 'Güç hattı yapılandırması güncellendi.');
      fastForward(5, () => { pushState(); renderModal(); });
      r = { ok: true };
    }
  }
  if (kind === 'launch') r = { ok: E.launch(S), errors: ['Kalkış koşulları sağlanmadı.'] };
  if (kind === 'start' && from === session.me) { ui.started = true; r = { ok: true }; toastAll('Görev kontrol', 'Görev başladı! Süre işliyor.', 'info'); }
  if (r.ok && who && session.mode === 'host' && !['start', 'launch'].includes(kind) && S.log[0]) S.log[0].text += ` · ${who}`;
  if (!r.ok && from !== session.me && session.mode === 'host')
    session.room.sendTo(from, { t: 'toast', title: 'İşlem reddedildi', text: (r.errors || []).join(' '), kind: 'info' });
  pushState();
  renderAll(false);
  if (kind === 'launch' && r.ok) { closeModal(); showEnd(true); }
  return r;
}
function fastForward(min, done) { ui.ff = min; ui.ffDone = done; }

// ================= giriş ekranı ve lobi =================
const params = new URLSearchParams(location.search);
if (params.get('oda')) { $('#join-code').value = cleanCode(params.get('oda')); $('#intro-msg').textContent = 'Davet bağlantısıyla geldiniz: Katıl\'a basın.'; }
$('#btn-solo').onclick = () => {
  session.mode = 'solo'; session.me = 'solo';
  $('#intro').hidden = true;
  P = addPlayer('solo', 'ada', true);
  ui.started = true;
  renderAll(true);
};
$('#btn-host').onclick = () => startHost();
$('#join-form').addEventListener('submit', (e) => { e.preventDefault(); startClient($('#join-code').value); });
$('#join-code').addEventListener('input', (e) => { e.target.value = cleanCode(e.target.value); });

function joinUrl() {
  // yerel sunucuda ev sahibi "localhost" ile açtıysa, diğerleri için ağ adresini kullan
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const u = new URL(netInfo.transport === 'ws' && local && netInfo.lan[0] ? netInfo.lan[0] : location.href);
  u.search = ''; u.hash = '';
  u.searchParams.set('oda', session.code);
  if (netInfo.transport === 'internet' && netInfo.broker) u.searchParams.set('b', netInfo.broker);
  if (useLocal()) u.searchParams.set('yerel', '');
  return u.toString().replace('yerel=', 'yerel');
}
function openLobby() {
  $('#lobby').hidden = false;
  $('#lobby-title').textContent = session.mode === 'host' ? 'Ekibini çağır' : `Oda ${session.code}`;
  $('#lobby-code').textContent = session.code;
  $('#lobby-url').textContent = joinUrl();
  $('#btn-begin').hidden = session.mode !== 'host' || ui.started;
  $('#lobby-note').textContent = (session.mode === 'host'
    ? (ui.started ? 'Görev sürüyor. Geç katılanlar ortada belirir.' : 'Süre siz başlatınca işlemeye başlar. Geç katılanlar da ortada belirir.')
    : 'Görevi ev sahibi başlatır.') + ` Bağlantı: ${{ yerel: 'yerel (aynı tarayıcının sekmeleri)', ws: 'yerel sunucu (aynı Wi-Fi\'daki bilgisayarlar)', internet: 'internet (her ağdan bilgisayar ve telefon)' }[session.transport]}.`;
  try {
    const qr = window.qrcode(0, 'M');
    qr.addData(joinUrl()); qr.make();
    $('#lobby-qr').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 0, scalable: true });
  } catch { $('#lobby-qr').textContent = 'QR yüklenemedi'; }
  renderRoster();
}
$('#room-chip').onclick = openLobby;
$('#lobby-close').onclick = () => { $('#lobby').hidden = true; };
$('#btn-begin').onclick = () => { act('start'); $('#lobby').hidden = true; };
$('#copy-url').onclick = async () => {
  try { await navigator.clipboard.writeText(joinUrl()); $('#copy-url').textContent = 'Kopyalandı'; }
  catch { $('#copy-url').textContent = 'Kopyalanamadı, adresi elle seçin'; }
};

// ================= bildirimler =================
function toast(title, text, kind = '') {
  const d = document.createElement('div');
  d.className = `toast ${kind}`;
  d.innerHTML = `<b>${esc(title)}</b>${esc(text)}`;
  $('#toasts').prepend(d);
  setTimeout(() => d.remove(), 7200);
}
function toastAll(title, text, kind = 'info') {
  toast(title, text, kind);
  if (session.mode === 'host') session.room.broadcast({ t: 'toast', title, text, kind });
}
// Aile mesajları: iletişim hattı açık ve ilgili sistem onarıldıysa Dünya'dan gelir (herkeste aynı anda).
function checkFamily() {
  const comms = S.modules.power.status === 'fixed' && S.lines.comms;
  if (!comms) return;
  for (const [k, c] of Object.entries(CREW)) {
    const ok = c.mod === 'verify' ? S.verified : S.modules[c.mod].status === 'fixed';
    if (ok && !ui.family.has(k)) { ui.family.add(k); toast(`Dünya'dan mesaj · ${c.name}`, c.family); }
  }
}

// ================= klavye ve fare =================
const keys = { up: false, down: false, left: false, right: false };
const KEYMAP = { ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down', ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' };
const overlayOpen = () => !$('#intro').hidden || !$('#lobby').hidden || !$('#end').hidden;
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeModal(); $('#lobby').hidden = true; toggleDrawer(false); return; }
  if (!P || ui.modal || overlayOpen() || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
  if (KEYMAP[e.key]) { keys[KEYMAP[e.key]] = true; e.preventDefault(); return; }
  const onButton = document.activeElement?.tagName === 'BUTTON';
  if (e.key === 'e' || e.key === 'E' || (!onButton && (e.key === 'Enter' || e.key === ' '))) {
    const t = nearTarget();
    if (t) { e.preventDefault(); openTarget(t); }
  }
  if ((e.key === 'p' || e.key === 'P') && session.mode !== 'client') togglePause();
  if ((e.key === 'f' || e.key === 'F') && session.mode !== 'client') toggleFast();
  if (e.key === 'g' || e.key === 'G') toggleDrawer();
});
addEventListener('keyup', (e) => { if (KEYMAP[e.key]) keys[KEYMAP[e.key]] = false; });
addEventListener('blur', () => Object.keys(keys).forEach((k) => (keys[k] = false)));

stage.addEventListener('click', (e) => {
  if (!P || ui.modal) return;
  const r = stage.getBoundingClientRect();
  const pt = { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  const target = targetAt(pt);
  let dest = pt;
  if (target?.type === 'mod') { const z = MODULES[target.key].zone; dest = { x: z.x + z.w / 2, y: z.y + z.h - 12 }; }
  if (target?.type === 'rocket') dest = { x: rz.cx, y: rz.cy + rz.r - 14 };
  P.path = findPath(P, dest);
  ui.pendingOpen = target;
});

const setBtn = (sel, on) => $(sel).setAttribute('aria-pressed', String(on));
function togglePause() { ui.paused = !ui.paused; setBtn('#btn-pause', ui.paused); $('#pause-veil').hidden = !ui.paused; pushState(); }
function toggleFast() { ui.fast = !ui.fast; setBtn('#btn-fast', ui.fast); pushState(); }
function toggleDrawer(force) {
  ui.drawer = force ?? !ui.drawer;
  $('#drawer').hidden = !ui.drawer;
  $('#btn-panel').setAttribute('aria-expanded', String(ui.drawer));
  if (ui.drawer) renderAll(true);
}
$('#btn-pause').onclick = togglePause;
$('#btn-fast').onclick = toggleFast;
$('#btn-panel').onclick = () => toggleDrawer();
$('#go-chip').onclick = () => toggleDrawer(true);
$('#drawer-close').onclick = () => toggleDrawer(false);
$('#btn-reset').onclick = () => {
  newGame();
  if (session.mode === 'host') { ui.started = true; session.room.broadcast({ t: 'reset' }); pushState(); }
  if (session.mode === 'solo') ui.started = true;
  renderAll(true);
};
$('#dlg-close').onclick = closeModal;
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
$('#nova-go').onclick = () => { const n = E.nova(S); if (n.target) openTarget(n.target === 'rocket' ? { type: 'rocket' } : { type: 'mod', key: n.target }); };

// ================= hedefler =================
const inZone = (p, z, pad = 0) => p.x >= z.x - pad && p.x <= z.x + z.w + pad && p.y >= z.y - pad && p.y <= z.y + z.h + pad;
function targetAt(pt) {
  for (const [k, m] of Object.entries(MODULES)) if (inZone(pt, m.zone)) return { type: 'mod', key: k };
  if (Math.hypot(pt.x - rz.cx, pt.y - rz.cy) < rz.r) return { type: 'rocket' };
  return null;
}
function inRange(t) {
  if (t.type === 'mod') return inZone(P, MODULES[t.key].zone, 18);
  return Math.hypot(P.x - rz.cx, P.y - rz.cy) < rz.r + 30;
}
function nearTarget() {
  const all = [...Object.keys(MODULES).map((key) => ({ type: 'mod', key })), { type: 'rocket' }];
  return all.find(inRange) || null;
}
function openTarget(t) {
  P.path = []; ui.pendingOpen = null;
  if (t.type === 'mod') openModal('mod', t.key);
  else openModal('rocket');
}

// ================= pencereler =================
const body = $('#dlg-body');
function openModal(type, key) {
  ui.modal = { type, key };
  if (key === 'power') ui.cache.power.loaded = null;
  Object.keys(keys).forEach((k) => (keys[k] = false));
  $('#modal').hidden = false;
  ui.sig.modal = null;
  renderModal();
  $('#dlg-close').focus();
}
function closeModal() {
  if (ui) ui.modal = null;
  $('#modal').hidden = true;
}
function renderModal() {
  if (!ui.modal) return;
  if (ui.modal.type === 'mod') renderModule(ui.modal.key);
  else renderRocket();
}
const list = (arr, cls) => (arr.length ? `<ul class="${cls}">${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');

function renderModule(k) {
  const m = MODULES[k], st = S.modules[k], plan = ui.plans[k];
  const busyBot = Object.entries(S.bots).find(([, b]) => b.task && b.task.target === k);
  const scanChk = E.checkScan(S, k);
  if (m.auto && st.status === 'broken') {
    plan.bot = Object.keys(BOTS).find((b) => BOTS[b].skill === m.skill);
    plan.parts = { ...m.needs };
  }
  const head = `
    <h2 id="dlg-title">${m.name}</h2>
    <p class="sub">Durum: <span class="pill ${st.status}">${E.statusText(st.status)}</span>
      ${m.deps.length ? ` · Bağımlılık: ${m.deps.map((d) => MODULES[d].short).join(', ')}` : ''}
      ${st.failures ? ` · Başarısız deneme: ${st.failures}` : ''}</p>`;
  const diag = `
    <div>
      <h3>Sensörler</h3>
      <table class="sens"><tbody>${m.sensors.map(([n, v, c]) => `<tr><td>${n}</td><td class="${c}">${v}</td></tr>`).join('')}</tbody></table>
      <h3>Kayıtlar</h3>
      <ul class="logs">${m.logs.map((l) => `<li>${l}</li>`).join('')}</ul>
      <h3>Teşhis</h3>
      ${st.scanned
        ? `<p class="cause"><b>SCOUT raporu:</b> ${m.cause}</p>`
        : S.scanning === k ? '<p class="note">SCOUT tarıyor…</p>'
        : `<p class="note">Kayıtlardan kök nedeni kendiniz çıkarabilir ya da SCOUT ile tarayabilirsiniz.</p>
           <div class="actions"><button class="ghost-btn" id="do-scan" ${scanChk.ok ? '' : 'disabled'}>SCOUT ile tara · ${SCAN.minutes} dk · ${SCAN.battery} birim</button></div>
           ${scanChk.ok ? '' : list(scanChk.errors, 'errs')}`}
    </div>`;
  let planHtml;
  if (st.status === 'repairing' && busyBot) {
    const t = busyBot[1].task;
    planHtml = `<div><h3>Onarım sürüyor</h3><p>${busyBot[0]} çalışıyor: <b>${Math.ceil(t.left)} dk</b> kaldı (toplam ${t.total} dk).</p>
      <p class="note">Bu sürede diğer modüllere geçebilirsiniz.</p></div>`;
  } else if (st.status === 'fixed') {
    planHtml = `<div><h3>Onarıldı</h3>
      <p>${k === 'power' ? 'Devreyi yeniden döşeyebilirsiniz (5 dk): örneğin iletişim yerine Noel ışıkları.' : 'Bu sistem nominal çalışıyor.'}</p>
      ${k === 'power' ? '<div id="pz"></div><div class="actions"><button class="primary" id="apply-lines">Yapılandırmayı uygula · 5 dk</button></div>' : ''}</div>`;
  } else if (m.auto) {
    planHtml = '<div><div id="pz"></div><div id="sum"></div></div>';
  } else {
    planHtml = `<div>
      <h3>1 · Robot</h3>
      <div class="botpick">${Object.entries(BOTS).map(([bk, b]) => {
        const bs = S.bots[bk];
        return `<button data-bot="${bk}" style="--c:${b.color}" aria-pressed="${plan.bot === bk}">
          <b>${bk}</b>${b.skillLabel}<br>${Math.floor(bs.battery)}/${b.max} birim${bs.task ? ' · görevde' : ''}</button>`;
      }).join('')}</div>
      <h3>2 · Yedek parçalar</h3>
      <div class="parts">${Object.entries(STOCK).map(([pk, p]) => `
        <label class="${S.stock[pk] ? '' : 'zero'}"><input type="checkbox" data-part="${pk}" ${plan.parts[pk] ? 'checked' : ''} ${S.stock[pk] ? '' : 'disabled'}>
        ${p.label} <small>(${S.stock[pk]})</small></label>`).join('')}</div>
      <h3>3 · Onarım prosedürü</h3>
      <div id="pz"></div>
      <div class="summary" id="sum"></div>
    </div>`;
  }
  body.innerHTML = head + (m.auto
    ? `<div class="solo-task">${planHtml}</div>`
    : `<div class="cols">${diag}${planHtml}</div>`);

  $('#do-scan')?.addEventListener('click', () => {
    $('#do-scan').disabled = true; $('#do-scan').textContent = 'SCOUT tarıyor…';
    act('scan', { mod: k });
  });
  const pz = $('#pz');
  if (pz) {
    const onChange = (ok, data) => { plan.puzzleOk = ok; if (data.lines) plan.lines = data.lines; updateSummary(k); const ap = $('#apply-lines'); if (ap) ap.disabled = !ok; };
    if (m.puzzle === 'power') {
      const pw = ui.cache.power;
      // İstasyondaki devre ortaktır (S.circuit). Yalnızca değiştiğinde yüklenir ki yarım kalan düzenleme silinmesin.
      const sig = JSON.stringify(S.circuit);
      if (st.status === 'fixed' && S.circuit && pw.loaded !== sig) { pw.circuit.cells = copyCells(S.circuit); pw.loaded = sig; }
      powerPuzzle(pz, { circuit: pw.circuit }, onChange);
    }
    if (m.puzzle === 'pipes') pipePuzzle(pz, { tiles: ui.cache.life.tiles }, onChange);
    if (m.puzzle === 'calib') calibPuzzle(pz, { calib: ui.cache.nav.calib }, onChange);
  }
  body.querySelectorAll('[data-bot]').forEach((b) => b.addEventListener('click', () => {
    plan.bot = plan.bot === b.dataset.bot ? null : b.dataset.bot;
    body.querySelectorAll('[data-bot]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.bot === plan.bot)));
    updateSummary(k);
  }));
  body.querySelectorAll('[data-part]').forEach((c) => c.addEventListener('change', () => { plan.parts[c.dataset.part] = c.checked; updateSummary(k); }));
  $('#apply-lines')?.addEventListener('click', () => {
    if (!E.checkLines(plan.lines).length) act('lines', { cells: copyCells(ui.cache.power.circuit.cells) });
  });
  updateSummary(k);
}
function updateSummary(k) {
  const el = $('#sum');
  if (!el) return;
  const m = MODULES[k], plan = ui.plans[k];
  const full = { ...plan, lines: plan.lines || S.lines };
  if (k === 'power') full.cells = copyCells(ui.cache.power.circuit.cells);
  const chk = E.checkRepair(S, k, full);
  const parts = Object.keys(plan.parts).filter((p) => plan.parts[p]).map((p) => STOCK[p].label).join(', ') || 'seçilmedi';
  const start = () => {
    const r = act('repair', { mod: k, plan: full });
    if (!r.ok) return;
    ui.plans[k] = { bot: null, parts: {}, puzzleOk: plan.puzzleOk, lines: plan.lines };
    closeModal();
    renderAll(true);
  };
  if (m.auto) {
    // bulmacanın kendi uyarısı kartın altında yazıyor; burada yalnızca diğer engeller gösterilir
    const other = chk.errors.filter((x) => !E.checkLines(full.lines).includes(x));
    el.innerHTML = `
      ${list(other, 'errs')}
      <div class="actions"><button class="primary" id="go" ${chk.ok ? '' : 'disabled'}>Görevi başlat</button>
      <span class="note">${plan.bot} onarır · ${m.minutes} dk</span></div>`;
    $('#go').onclick = start;
    return;
  }
  el.innerHTML = `
    <div class="row"><span>Süre <b>${m.minutes} dk</b></span><span>Batarya <b>${m.battery} birim</b></span><span>Parçalar <b>${parts}</b></span><span>Bitiş <b>${E.utc(S.t + m.minutes)} UTC</b></span></div>
    ${list(chk.errors, 'errs')}${list(chk.warnings, 'warns')}
    <div class="actions"><button class="primary" id="go" ${chk.ok ? '' : 'disabled'}>Görevi başlat</button>
    <span class="note">${chk.ok ? 'Plan geçerli. Onay sizde.' : 'Plan henüz geçerli değil.'}</span></div>`;
  $('#go').onclick = start;
}
function renderRocket() {
  const checks = E.launchChecks(S);
  const vchk = E.checkVerify(S);
  const ok = E.canLaunch(S);
  body.innerHTML = `<h2 id="dlg-title">Dönüş kapsülü · kalkış izni</h2>
    <p class="sub">Kalkış en geç 04:00 UTC'de olmalı. Varış = kalkış + ${SIM.TRAVEL_MIN} dk.</p>
    <div class="cols"><div>
      <h3>Kalkış koşulları</h3>
      <ul class="checks">${checks.map((c) => `<li class="${c.ok ? 'ok' : ''}"><span>${c.label}</span><em>${c.detail}</em></li>`).join('')}</ul>
    </div><div>
      <h3>SCOUT son doğrulama</h3>
      <p class="note">${ROCKET.verify.minutes} dk · ${ROCKET.verify.battery} birim. Üç modül de onarıldıktan sonra yapılabilir.</p>
      <div class="actions"><button class="ghost-btn" id="do-verify" ${vchk.ok ? '' : 'disabled'}>Doğrulamayı başlat</button></div>
      ${vchk.ok || S.verified ? '' : list(vchk.errors, 'errs')}
      <h3>Kalkış</h3>
      <p>${ok ? `Şimdi kalkarsanız varış <b>${E.utc(S.t + SIM.TRAVEL_MIN)} UTC</b>.` : 'Tüm koşullar yeşil olunca kalkış izni açılır.'}</p>
      <div class="actions"><button class="primary go" id="do-launch" ${ok ? '' : 'disabled'}>Kalkış iznini ver</button></div>
    </div></div>`;
  $('#do-verify').onclick = () => act('verify');
  $('#do-launch').onclick = () => act('launch');
}

// ================= botlar =================
const zoneCenter = (k) => { const z = MODULES[k].zone; return { x: z.x + z.w / 2, y: z.y + z.h / 2 }; };
function syncBots() {
  for (const [k, b] of Object.entries(S.bots)) {
    const el = $(`#b-${k}`);
    const t = b.task;
    let p = BOTS[k].dock;
    if (t?.kind === 'repair') { const c = zoneCenter(t.target); p = { x: c.x + { SPARK: -26, PATCH: 0, SCOUT: 26 }[k], y: c.y - 10 }; }
    if (t?.kind === 'verify') p = { x: rz.cx + 70, y: rz.cy + 60 };
    if (k === 'SCOUT' && S.scanning) { const c = zoneCenter(S.scanning); p = { x: c.x + 26, y: c.y - 10 }; }
    el.classList.toggle('work', !!t || (k === 'SCOUT' && !!S.scanning));
    el.style.left = `${p.x}px`; el.style.top = `${p.y}px`;
  }
}

// ================= HUD ve görev paneli =================
function setIfChanged(id, html) {
  if (ui.sig[id] === html) return;
  ui.sig[id] = html;
  $(id).innerHTML = html;
}
function meter(id, val, label) {
  const el = $(id);
  el.querySelector('i').style.width = `${Math.max(0, Math.min(100, val))}%`;
  el.querySelector('b').textContent = `%${val.toFixed(val < 10 ? 1 : 0)}`;
  el.querySelector('small').textContent = label;
  el.classList.toggle('crit', val < 20);
  el.classList.toggle('warn', val >= 20 && val < 40);
}
function renderHUD() {
  if (!S) return;
  $('#utc').textContent = E.utc(S.t);
  const left = E.remaining(S);
  $('#left').textContent = E.hm(left);
  $('#left').classList.toggle('warn', left < 60);
  const o2r = E.o2Rate(S), enr = E.energyRate(S);
  meter('#m-o2', S.o2, S.modules.life.status === 'fixed' ? 'stabil' : `tükenme ~${E.utc(S.t + S.o2 / o2r)}`);
  meter('#m-en', S.energy, enr > 0 ? `tükenme ~${E.utc(S.t + S.energy / enr)}` : 'güneş şarj ediyor');
  meter('#m-cap', S.capsule, S.modules.power.status !== 'fixed' ? 'güç bekleniyor' : !S.lines.capsule ? 'hat kapalı!' : S.capsule >= 100 ? 'dolu' : `+${RATES.capsuleCharge}%/dk`);
  const n = E.nova(S);
  $('#nova-text').textContent = n.text;
  $('#nova-go').hidden = !n.target;
  $('#nova-go').textContent = n.target === 'rocket' ? 'Kapsül' : n.target ? MODULES[n.target].short : '';
  const checks = E.launchChecks(S);
  $('#go-count').textContent = `${checks.filter((c) => c.ok).length}/${checks.length}`;

  if (ui.drawer) {
    setIfChanged('#checks', checks.map((c) => `<li class="${c.ok ? 'ok' : ''}"><span>${c.label}</span><em>${c.detail}</em></li>`).join(''));
    setIfChanged('#mod-list', Object.entries(MODULES).map(([k, m]) => {
      const st = S.modules[k];
      const b = Object.entries(S.bots).find(([, x]) => x.task && x.task.target === k);
      const sub = st.status === 'repairing' && b ? `${b[0]} çalışıyor · ${Math.ceil(b[1].task.left)} dk` :
        st.status === 'fixed' ? 'nominal' : m.deps.some((d) => S.modules[d].status !== 'fixed') ? `${m.deps.map((d) => MODULES[d].short).join(', ')} onarımını bekliyor` : (m.auto ? 'onarım bekliyor' : st.scanned ? 'teşhis edildi' : 'teşhis bekliyor');
      return `<li><span>${m.name}</span><span class="pill ${st.status}">${E.statusText(st.status)}</span><small>${sub}</small></li>`;
    }).join(''));
    const botHtml = Object.entries(BOTS).map(([k, b]) => {
      const s = S.bots[k], t = s.task;
      const what = !t ? 'boşta' : t.kind === 'recharge' ? `şarjda · ${Math.ceil(t.left)} dk` : t.kind === 'verify' ? `doğrulama · ${Math.ceil(t.left)} dk` : `${MODULES[t.target].short} · ${Math.ceil(t.left)} dk`;
      const rc = E.checkRecharge(S, k);
      return `<li style="--c:${b.color}"><span class="dot"></span><b>${k}</b><div class="bb"><i style="width:${(s.battery / b.max) * 100}%"></i></div>
        <button data-rc="${k}" ${rc.ok ? '' : 'disabled'} title="+${RECHARGE.battery} birim, −%${RECHARGE.energy} enerji, ${RECHARGE.minutes} dk">Şarj</button>
        <small>${Math.floor(s.battery)}/${b.max} · ${what}</small></li>`;
    }).join('');
    if (ui.sig.bots !== botHtml) {
      ui.sig.bots = botHtml;
      $('#bot-list').innerHTML = botHtml;
      $('#bot-list').querySelectorAll('[data-rc]').forEach((b) => (b.onclick = () => act('recharge', { bot: b.dataset.rc })));
    }
    setIfChanged('#stock', Object.entries(STOCK).map(([k, p]) => `<span class="${S.stock[k] ? '' : 'zero'}">${p.label} × ${S.stock[k]}</span>`).join(''));
    setIfChanged('#log', S.log.slice(0, 40).map((l) => `<li class="${l.level}"><time>${E.utc(l.t)}</time>${esc(l.text)}</li>`).join(''));
  }

  for (const [k, m] of Object.entries(MODULES)) {
    const st = S.modules[k].status;
    $(`#z-${k}`).className = `zone ${st}`;
    const b = Object.entries(S.bots).find(([, x]) => x.task && x.task.target === k);
    const pct = b ? (1 - b[1].task.left / b[1].task.total) * 100 : 0;
    setIfChanged(`#t-${k}`, `${m.short} · ${E.statusText(st)}${b ? `<span class="pb"><i style="width:${pct.toFixed(0)}%"></i></span>` : ''}`);
    $(`#t-${k}`).className = `tag ${st}`;
    for (const p of m.fix) showPatch(p, st === 'fixed');
  }
  const rs = S.verified ? 'fixed' : E.allFixed(S) ? 'repairing' : 'broken';
  $('#z-rocket').className = `zone round ${rs}`;
  $('#t-rocket').className = `tag ${rs}`;
  setIfChanged('#t-rocket', S.verified ? (E.canLaunch(S) ? 'Kapsül · kalkışa hazır' : `Kapsül · şarj %${Math.floor(S.capsule)}`) : 'Kapsül · kalkış kilitli');
  showPatch('fix_light', S.verified);
  $('#lights').classList.toggle('on', S.modules.power.status === 'fixed' && S.lines.lights);
  syncBots();
  checkFamily();

  // açık pencere: durum değişince yeniden çiz (bulmaca ilerlemesi ve seçimler korunur)
  if (ui.modal) {
    const sig = JSON.stringify([S.modules, S.circuit, S.stock, S.scanning, S.verified, S.verifying, Object.values(S.bots).map((b) => [Math.floor(b.battery), !!b.task]),
      ui.modal.type === 'rocket' ? E.launchChecks(S).map((c) => c.ok) : 0]);
    if (ui.sig.modal !== sig) { const first = ui.sig.modal == null; ui.sig.modal = sig; if (!first) renderModal(); }
  }
}
function showPatch(id, on) {
  const el = $(`#${id}`);
  if (on && !el.classList.contains('on')) {
    el.classList.add('on');
    if (!reduced) {
      const s = document.createElement('div');
      s.className = 'spark';
      s.style.left = `${el.offsetLeft + el.offsetWidth / 2}px`;
      s.style.top = `${el.offsetTop + el.offsetHeight / 2}px`;
      stage.appendChild(s);
      setTimeout(() => s.remove(), 1300);
    }
  } else if (!on) el.classList.remove('on');
}
function renderAll(force) { if (force && ui) ui.sig = {}; renderHUD(); }

// ================= etkileşim ipucu =================
const promptEl = $('#prompt');
function updatePrompt() {
  const t = !P || ui.modal || overlayOpen() ? null : nearTarget();
  if (P && ui.pendingOpen && !P.path.length && !ui.modal) {
    const pend = ui.pendingOpen;
    ui.pendingOpen = null;
    if (inRange(pend)) { openTarget(pend); return; }
  }
  if (!t) { promptEl.hidden = true; return; }
  promptEl.hidden = false;
  promptEl.textContent = `E · ${t.type === 'mod' ? `${MODULES[t.key].short} modülünü aç` : 'Kapsülü incele'}`;
  promptEl.style.left = `${P.x}px`;
  promptEl.style.top = `${P.y - 112}px`;
}

// ================= kar =================
const snowCtx = $('#snow').getContext('2d');
const flakes = Array.from({ length: 70 }, () => ({ x: Math.random() * MAP_W, y: Math.random() * MAP_H, r: 0.6 + Math.random() * 1.6, v: 8 + Math.random() * 18, w: Math.random() * 6 }));
function snow(dt) {
  if (reduced) return;
  snowCtx.clearRect(0, 0, MAP_W, MAP_H);
  snowCtx.fillStyle = '#ffffffaa';
  for (const f of flakes) {
    f.y += f.v * dt; f.w += dt; f.x += Math.sin(f.w) * 0.3;
    if (f.y > MAP_H) { f.y = -4; f.x = Math.random() * MAP_W; }
    snowCtx.beginPath(); snowCtx.arc(f.x, f.y, f.r, 0, 6.283); snowCtx.fill();
  }
}

// ================= final =================
let endAnim = 0;
function showEnd(win) {
  ui.ended = true;
  const sc = E.score(S);
  const reason = { o2: 'O₂ rezervi tükendi.', energy: 'İstasyon enerjisi tükendi.', time: 'Kalkış penceresi 04:00 UTC\'de kapandı.' }[S.failed];
  const crew = Object.values(players).map((p) => CREW[p.role].name).join(', ');
  const again = session.mode === 'client' ? '<span class="note">Yeni görevi ev sahibi başlatır.</span>' : `<button class="primary" id="again">${win ? 'Yeniden oyna' : 'Yeniden dene'}</button>`;
  $('#end-body').innerHTML = win ? `
    <p class="date">Kalkış ${E.utc(S.t)} UTC · varış ${E.utc(S.t + SIM.TRAVEL_MIN)} UTC</p>
    <h2>Mürettebat Noel sabahı evde!</h2>
    <p>Aurora-26 dönüş kapsülü güvenle ayrıldı${session.mode === 'solo' ? '' : `; görev ekibi: ${esc(crew)}`}. Kapı zili çaldığında ağaçların altındaki hediyeler hâlâ açılmamıştı.</p>
    <div class="stats"><div><b>${E.hm(sc.timeLeft)}</b><span>pencerede kalan</span></div><div><b>%${S.o2.toFixed(0)}</b><span>O₂ rezervi</span></div>
    <div><b>${sc.used}</b><span>harcanan batarya</span></div><div><b>${sc.pts}</b><span>görev puanı</span></div></div>
    <div class="msgs">${Object.values(CREW).map((c) => `<p><b>${c.name}:</b> ${c.family}</p>`).join('')}</div>
    <div class="actions">${again}<span class="note">Hatalı onarım: ${S.wrong}</span></div>` : `
    <p class="date">${E.utc(S.t)} UTC</p>
    <h2>Görev başarısız</h2>
    <p>${reason} ${esc(S.log[0]?.text || '')}</p>
    <div class="stats"><div><b>${Object.values(S.modules).filter((m) => m.status === 'fixed').length}/3</b><span>onarılan modül</span></div>
    <div><b>%${S.o2.toFixed(0)}</b><span>O₂</span></div><div><b>%${S.energy.toFixed(0)}</b><span>enerji</span></div><div><b>${S.wrong}</b><span>hatalı onarım</span></div></div>
    <p class="note">İpucu: NOVA'nın öncelik sırasına bakın; botları paralel çalıştırmak zaman kazandırır.</p>
    <div class="actions">${again}</div>`;
  $('#end').hidden = false;
  const btn = $('#again');
  if (btn) { btn.onclick = () => $('#btn-reset').click(); btn.focus(); }
  runSky(win);
}
function runSky(win) {
  const cv = $('#end-sky'), ctx = cv.getContext('2d');
  const stars = Array.from({ length: 160 }, () => [Math.random(), Math.random(), Math.random() * 1.4 + 0.3]);
  const sn = Array.from({ length: 90 }, () => [Math.random(), Math.random(), 0.5 + Math.random() * 2]);
  const t0 = performance.now();
  const loop = (now) => {
    const W = (cv.width = cv.clientWidth), H = (cv.height = cv.clientHeight);
    const t = (now - t0) / 1000;
    ctx.fillStyle = '#030617'; ctx.fillRect(0, 0, W, H);
    for (const [x, y, r] of stars) { ctx.fillStyle = `rgba(255,255,255,${0.4 + 0.4 * Math.sin(t * 2 + x * 40)})`; ctx.fillRect(x * W, y * H, r, r); }
    const ex = W * 0.5, ey = H + H * 0.55, er = H * 0.85;
    const g = ctx.createRadialGradient(ex - er * 0.3, ey - er * 0.4, er * 0.1, ex, ey, er);
    g.addColorStop(0, '#5fb6ff'); g.addColorStop(0.6, '#1d5bbf'); g.addColorStop(1, '#0b2366');
    ctx.fillStyle = '#5fd4ff22'; ctx.beginPath(); ctx.arc(ex, ey, er + 18, 0, 6.283); ctx.fill();
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(ex, ey, er, 0, 6.283); ctx.fill();
    if (win) {
      const q = Math.min(1, (t / 7) % 1.15);
      const x = W * (0.97 - 0.12 * q), y = H * (0.04 + 0.62 * q * q);
      const ang = Math.atan2(H * 1.24 * q + 1, -W * 0.12);
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang - Math.PI / 2); ctx.scale(1.8, 1.8);
      ctx.fillStyle = '#ffb54766'; ctx.beginPath(); ctx.ellipse(0, -26, 6, 22 + Math.sin(t * 25) * 4, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#ffd257'; ctx.beginPath(); ctx.ellipse(0, -14, 4, 9, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#eef2ff'; ctx.beginPath(); ctx.moveTo(-9, -6); ctx.lineTo(9, -6); ctx.lineTo(5, 14); ctx.lineTo(-5, 14); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ff7a3d'; ctx.beginPath(); ctx.moveTo(-5, 14); ctx.lineTo(5, 14); ctx.lineTo(0, 24); ctx.fill();
      ctx.fillStyle = '#5fd4ff'; ctx.beginPath(); ctx.arc(0, 4, 3, 0, 6.283); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#ffffffcc';
      for (const s of sn) { s[1] += s[2] * 0.0015; if (s[1] > 1) s[1] = 0; ctx.beginPath(); ctx.arc(s[0] * W + Math.sin(t + s[2] * 5) * 8, s[1] * H, s[2], 0, 6.283); ctx.fill(); }
    }
    if (!reduced) endAnim = requestAnimationFrame(loop);
  };
  endAnim = requestAnimationFrame(loop);
}

// ================= döngü =================
let last = performance.now(), hudT = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  // simülasyon saati yalnız solo ve ev sahibinde ilerler
  if (session.mode && session.mode !== 'client' && ui.started && !S.failed && !S.launched) {
    if (ui.ff > 0) {
      const d = Math.min(ui.ff, dt * 18);
      ui.ff -= d;
      E.advance(S, d);
      if (ui.ff <= 0) { ui.ff = 0; const cb = ui.ffDone; ui.ffDone = null; cb?.(); }
    } else if (!ui.paused && !(session.mode === 'solo' && ui.modal)) {
      E.advance(S, dt * SIM.RATE * (ui.fast ? SIM.FAST : 1));
    }
  }
  if (P && !ui.modal && !ui.paused && !overlayOpen()) stepPlayer(P, keys, dt);
  for (const p of Object.values(players)) {
    if (!p.isMe && p.tx != null) {
      const k = Math.min(1, dt * 12);
      p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k;
    }
    drawWalker(p, dt);
  }
  updatePrompt();
  snow(dt);
  hudT += dt;
  if (hudT > 0.12) { hudT = 0; renderHUD(); }
  if (S.failed && !ui.ended && session.mode !== 'client') { closeModal(); showEnd(false); pushState(); }
  requestAnimationFrame(frame);
}

detect().then((i) => {
  const t = { ws: 'Yerel sunucu bulundu: aynı Wi-Fi\'daki bilgisayarlar bağlanabilir.', internet: 'İnternet üzerinden bağlanılır: farklı ağlardaki bilgisayarlar ve telefonlar katılabilir.', yerel: 'Test modu: yalnız bu tarayıcının sekmeleri bağlanır.' }[i.transport];
  if (!$('#intro-msg').textContent) $('#intro-msg').textContent = t;
});
newGame();
fit();
renderAll(true);
requestAnimationFrame(frame);

// geliştirici kancası: konsolda __aurora() ile durumu inceleyin
window.__aurora = () => ({ S, P, ui, session, players });
