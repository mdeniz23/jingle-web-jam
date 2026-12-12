import { syncPets, follow } from './pets.js?v=38';
import { playLanding, loadLanding, newLander } from './landing.js?v=36';
import { soundtrack } from './audio.js?v=36';
import { createReplay } from './replay.js?v=34';
import { consolePanel, teamPanel } from './capsule.js?v=36';
import { createTree } from './tree.js?v=34';
// Aurora-26: arayüz, oyun döngüsü, çok oyunculu oturum.
//
// Oturum modları
//   solo   : tek bilgisayar. Pencere açıkken simülasyon durur.
//   host   : görev kontrolü (sunum bilgisayarı). Simülasyonu tek başına bu çalıştırır, durumu herkese yayınlar.
//   client : odaya katılan bilgisayar. Kendi astronotunu yürütür, kararlarını ev sahibine gönderir.
import { drawEpilogue, paintEarth, fatherThought, epilogueDuration } from './scenes.js?v=34';
import { SIM, STOCK, MODULES, ROCKET, CREW, ROLE_ORDER, SPAWN,
  MODES, OUTSIDE, HATCH, LOCK, SUIT, CLAMPS, SWITCHES, EVENTS, EVENT_SPOTS, SHELTER } from './data.js?v=36';
import { FIELD } from './field.js?v=35';
import * as E from './engine.js?v=36';
import { rackPuzzle } from './racks.js?v=36';
import { racks, rackAt, MAP_W, MAP_H, createPlayer, stepPlayer, passLock } from './world.js?v=36';
import { powerPuzzle, oxygenPuzzle, calibPuzzle, newCircuit, copyCells, powerFlow } from './puzzles.js?v=36';
import { newCode, cleanCode, hostRoom, joinRoom, useLocal, detect, info as netInfo } from './net.js?v=34';

const $ = (s, r = document) => r.querySelector(s);
const { updateAudio, footstep } = soundtrack($('#btn-sound'), $('#home-sound'));
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PATCHES = {
  fix_nose: { x: 940, y: 0 }, fix_fin: { x: 958, y: 186 }, fix_leak: { x: 818, y: 102 },
  fix_hatch: { x: 922, y: 189 }, fix_light: { x: 974, y: 168 },
};

// ================= oturum =================
const session = { mode: null, me: 'solo', role: 'ada', code: null, room: null, link: null, transport: '', name: '' };
const treeCanvas = $('#mission-tree');
const tree = createTree(treeCanvas, reduced);
const roster = new Map();              // (ev sahibi) bağlantı id → rol
const players = {};                    // id → astronot (konum, animasyon, DOM)
let S, ui, P;
let gameMode = 'long';                 // 'long' | 'short': ev sahibi (ya da tek oyuncu) seçer

function freshUi(prev) {
  return {
    started: prev?.started ?? false, paused: false, fast: false, modal: null, teamOpened: false, ended: false,
    drawer: prev?.drawer ?? false, sig: {}, family: new Set(), fails: {}, hits: {}, urgent: '',
    plans: Object.fromEntries(Object.keys(MODULES).map((k) => [k, { parts: {}, puzzleOk: false, lines: null }])),
    cache: { power: { circuit: newCircuit(), loaded: null }, life: E.newTanks(), nav: {}, searches: {} },
  };
}
let landing = null;
function newGame() {
  landing?.stop();
  landing = null;
  $('#landing').hidden = true;
  $('#landing-skip').onclick = null;
  replay.reset();
  tree.set(0, true);
  S = E.createState(gameMode, Object.keys(players).length);
  ui = freshUi(ui);
  E.log(S, 'Aurora-26: güç, yaşam destek ve yönelim arızası. Otomatik kalkış izni kilitlendi.', 'crit');
  document.querySelectorAll('.patch').forEach(p => {
    p.classList.remove('on', 'working');
    p.style.clipPath = '';
  });
  $('#landing-arc').style.clipPath = '';
  $('#end').hidden = true;
  $('#epilogue').hidden = true;
  $('#end-body').hidden = false;
  $('#end-sky').hidden = false;
  $('#film-skip').onclick = null;
  document.querySelectorAll('.spark').forEach(el => el.remove());
  cancelAnimationFrame(endAnim);
  closeModal();
  setBtn('#btn-pause', false); setBtn('#btn-fast', false);
  $('#pause-veil').hidden = true;
  if (P) showRoomAfterReset();
}

// ================= sahne =================
const stage = $('#stage'), box = $('#stage-box');
function fit() {
  const top = $('.top').getBoundingClientRect().height + 14 + 28 + 10;   // üst çubuk, girlanda, boşluk
  let scale = Math.min((innerWidth - 32) / MAP_W, (innerHeight - top) / MAP_H);
  scale = Math.max(0.3, scale);
  box.style.width = `${MAP_W * scale}px`;
  box.style.height = `${MAP_H * scale}px`;
  stage.style.transform = `scale(${scale})`;
}
addEventListener('resize', fit);
new ResizeObserver(fit).observe($('.top'));

$('#patches').innerHTML = Object.entries(PATCHES)
  .map(([k, p]) => `<img class="patch" id="${k}" src="assets/${k}.png" style="left:${p.x}px;top:${p.y}px" alt="">`).join('');
// Sarı iniş çemberinin borunun altında kalan iki çizgisi de yamayla açılır.
$('#fix_leak').insertAdjacentHTML('afterend', '<svg id="landing-arc" width="55" height="52" aria-hidden="true"><path d="M34 52 L40 44 M44 40 L52 33" stroke="#ffdb47" stroke-width="5.6"/></svg>');
const rz = ROCKET.zone;
$('#zones').innerHTML = Object.entries(MODULES).map(([k, m]) =>
  `<div class="zone" id="z-${k}" style="left:${m.zone.x}px;top:${m.zone.y}px;width:${m.zone.w}px;height:${m.zone.h}px"></div>
   <div class="tag" id="t-${k}" style="left:${m.label.x}px;top:${m.label.y}px"></div>`).join('') +
  `<div class="zone round" id="z-rocket" style="left:${rz.cx - rz.r}px;top:${rz.cy - rz.r}px;width:${rz.r * 2}px;height:${rz.r * 2}px"></div>
   <div class="tag" id="t-rocket" style="left:${rz.cx}px;top:${rz.cy + rz.r + 30}px"></div>
   <div id="z-shelter" style="left:${SHELTER.x}px;top:${SHELTER.y}px;width:${SHELTER.w}px;height:${SHELTER.h}px"></div>`
  + SWITCHES.map((w, i) => `<div class="lever" id="switches-${i}" style="left:${w.x}px;top:${w.y}px"><i></i><b></b></div>`).join('');
$('#outside-zones').innerHTML = Object.entries(OUTSIDE).map(([k, m]) =>
  `<div class="zone" id="o-${k}" style="left:${m.zone.x}px;top:${m.zone.y}px;width:${m.zone.w}px;height:${m.zone.h}px"></div>
   <div class="tag" id="ot-${k}" style="left:${m.label.x}px;top:${m.label.y}px">${m.name}</div>`).join('')
  + CLAMPS.map((w, i) => `<div class="lever" id="clamps-${i}" style="left:${w.x}px;top:${w.y}px"><i></i><b></b></div>`).join('');
{
  const cols = ['#ff4d5e', '#ffd257', '#3ee08f', '#5fd4ff'];
  const runs = [[48, 188, 300], [770, 338, 1112], [352, 252, 742]];
  let html = '', n = 0;
  for (const [x1, y1, x2] of runs)
    for (let x = x1; x <= x2; x += 22, n++)
      html += `<i style="left:${x}px;top:${y1 + (n % 2) * 4}px;color:${cols[n % 4]};animation-delay:${(n % 3) * 0.4}s"></i>`;
  $('#lights').innerHTML = html;
}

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
const cleanName = (n) => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 14);
const label = (p) => p.nick || '…';
function setNick(p, nick) {
  nick = cleanName(nick);
  if (!p || !nick || p.nick === nick) return;
  p.nick = nick;
  p.el.querySelector('.nm').textContent = nick;
  p.el.setAttribute('aria-label', nick);
  renderRoster();
}
function addPlayer(id, role, isMe, nick) {
  if (players[id]) { setNick(players[id], nick); return players[id]; }
  const c = CREW[role];
  const p = Object.assign(createPlayer(), { id, role, isMe, tx: null, ty: null, nick: '' });
  const el = document.createElement('div');
  el.className = `walker${isMe ? ' me' : ''}`;
  el.style.cssText = `--w:${CFG.w}px;--h:${CFG.h}px;--c:${c.color}`;
  el.innerHTML = `<div class="shadow"></div><div class="spr" style="background-image:url(assets/astronaut_walk.png);filter:hue-rotate(${c.hue}deg)"></div><i class="tool" aria-hidden="true"><em></em></i><span class="nm"></span>`;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', label(p));
  $('#players').appendChild(el);
  p.el = el;
  players[id] = p;
  if (ui.started && P?.room === 'station') beam(p.x, p.y);
  setNick(p, nick);
  renderRoster();
  return p;
}
function removePlayer(id) {
  if (players[id]) dropHose(players[id]);
  players[id]?.pet?.el.remove();
  players[id]?.el.remove();
  delete players[id];
  renderRoster();
}
function showRoomAfterReset() {
  for (const p of Object.values(players)) Object.assign(p, SPAWN, { room: 'station', moving: false, tx: null, ty: null });
  showRoom();
  beam(SPAWN.x, SPAWN.y);
}
// The initial image request can fail before the module has loaded.
const depotArt = $('#depot-art');
let depotAttempt = 0;
function retryDepot() {
  if (!depotArt.complete || depotArt.naturalWidth || depotAttempt >= 2) return;
  depotAttempt++;
  depotArt.src = depotAttempt === 1 ? 'assets/supply-room.jpg?retry=1' : 'assets/supply-room.png';
}
depotArt.addEventListener('error', retryDepot);
retryDepot();
// Keep the direction glyphs until the sprite is actually available.
const arrowArt = document.createElement('img');
arrowArt.onload = () => document.documentElement.classList.add('arrows-ready');
arrowArt.src = 'assets/event_arrow.png';

function showRoom(previousY) {
  if (P.room === 'depot' && depotArt.complete && !depotArt.naturalWidth) {
    depotAttempt = 0;
    retryDepot();
  }
  stage.classList.toggle('in-depot', P.room === 'depot');
  stage.classList.toggle('in-outside', P.room === 'outside');
  box.setAttribute('aria-label', { depot: 'Depo haritası', outside: 'Uzay yürüyüşü', station: 'İstasyon haritası' }[P.room]);
  $('#puffs').replaceChildren();
  stage.querySelectorAll('.beam').forEach(el => el.remove());
  if (!reduced && previousY != null && $('#players').animate) {
    $('#players').animate([{ transform: 'translateY(' + (previousY - P.y) + 'px)' },
      { transform: 'translateY(0)' }], { duration: 280, easing: 'ease-out' });
  }
  renderHUD();
}
const LANDING_ROOMS = ['fall', 'drop', 'run', 'home'];
function receivePosition(p, q) {
  const room = ['depot', 'outside', ...LANDING_ROOMS].includes(q.room) ? q.room : 'station';
  if (p.room !== room) Object.assign(p, { room, x: q.x, y: q.y });
  Object.assign(p, { tx: q.x, ty: q.y, face: q.face, working: !!q.working, moving: q.moving, dist: q.dist });
}
function beam(x, y) {
  if (reduced) return;
  const b = document.createElement('div');
  b.className = 'beam'; b.style.left = `${x}px`; b.style.top = `${y}px`;
  stage.appendChild(b);
  setTimeout(() => b.remove(), 1200);
}
// Oksijen hortumu: kapaktan kaska uzanan, ağırlıksız bir ip (verlet).
const HOSE_N = 18;
function drawHose(p, dt) {
  // kaskın ağzındaki giriş, astronotla birlikte döner
  const a = (p.angle ?? 0) * Math.PI / 180, mx = 15 * p.face, my = -13.5;
  const end = { x: p.x + mx * Math.cos(a) - my * Math.sin(a), y: p.y + (p.lift ?? 0) + mx * Math.sin(a) + my * Math.cos(a) };
  if (!p.hose) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    el.innerHTML = `<path class="hose-edge"/><path class="hose-in" style="stroke:${CREW[p.role].color}"/><circle r="5"/>`;
    $('#hoses').appendChild(el);
    p.hose = { el, pts: Array.from({ length: HOSE_N }, (_, i) => {
      const k = i / (HOSE_N - 1), x = HATCH.x + (end.x - HATCH.x) * k, y = HATCH.y + (end.y - HATCH.y) * k + Math.sin(k * 3.14) * 12;
      return { x, y, px: x, py: y };
    }) };
  }
  const { pts, el } = p.hose, n = HOSE_N - 1;
  const rest = Math.max(90, Math.hypot(end.x - HATCH.x, end.y - HATCH.y) * 1.1) / n;
  for (const q of pts) {
    const vx = (q.x - q.px) * .965, vy = (q.y - q.py) * .965;
    q.px = q.x; q.py = q.y; q.x += vx; q.y += vy + 5 * dt * dt;
  }
  for (let k = 0; k < 14; k++) {
    Object.assign(pts[0], HATCH); Object.assign(pts[n], end);
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = (d - rest) / d / 2;
      a.x += dx * f; a.y += dy * f; b.x -= dx * f; b.y -= dy * f;
    }
  }
  Object.assign(pts[0], HATCH); Object.assign(pts[n], end);
  let d = `M${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < n; i++) d += `Q${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)} ${((pts[i].x + pts[i + 1].x) / 2).toFixed(1)} ${((pts[i].y + pts[i + 1].y) / 2).toFixed(1)}`;
  d += `L${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
  el.children[0].setAttribute('d', d); el.children[1].setAttribute('d', d);
  el.children[2].setAttribute('cx', end.x); el.children[2].setAttribute('cy', end.y);
}
function dropHose(p) { p.hose?.el.remove(); p.hose = null; }
// Uzayda (x, y) gövdenin ortasıdır; astronot yürümez, gittiği yöne yatar ve süzülür.
function drawFloater(o, dt) {
  o.idleT = (o.idleT ?? Math.random() * BREATH_LEN) + (reduced ? 0 : dt);
  const vx = o.isMe ? o.vx : (o.x - (o.lx ?? o.x)) / Math.max(dt, .001);
  o.lx = o.x;
  o.tilt = (o.tilt ?? 0) + (Math.max(-26, Math.min(26, vx * .16)) - (o.tilt ?? 0)) * Math.min(1, dt * 5);
  const sway = reduced ? 0 : Math.sin(o.idleT * 1.3) * 4;
  o.angle = o.tilt + sway; o.lift = sway * .8;
  o.el.style.transform = `translate(${o.x - CFG.w / 2}px, ${o.y - CFG.h / 2 + o.lift}px)`;
  const spr = o.el.children[1];
  spr.style.transform = `rotate(${o.angle.toFixed(1)}deg) scaleX(${o.face * CFG.face})`;
  o.el.style.zIndex = Math.round(o.y) + (o.isMe ? 1 : 0);
  drawHose(o, dt);
}
function drawWalker(o, dt) {
  o.el.classList.toggle("busy", !!o.working);
  o.el.style.setProperty("--face", o.face);
  o.el.classList.toggle('float', o.room === 'outside');
  if (o.room === 'outside') return drawFloater(o, dt);
  o.idleT = o.moving ? 0 : (o.idleT ?? Math.random() * BREATH_LEN) + (reduced ? 0 : dt);
  const frame = o.moving ? Math.floor(o.dist / STEP_PX) % 4 : idleFrame(o.idleT);
  const bob = o.moving && frame % 2 === 1 ? -1 : 0;
  o.el.style.transform = `translate(${o.x - CFG.w / 2}px, ${o.y - CFG.h + bob}px)`;
  const spr = o.el.children[1];
  spr.style.backgroundPositionX = `${-frame * CFG.w}px`;
  spr.style.transform = `scaleX(${o.face * CFG.face})`;
  o.el.style.zIndex = Math.round(o.y) + (o.isMe ? 1 : 0);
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
  syncPets(list, $('#players'), CREW);
  $('#roster').innerHTML = session.mode === 'solo' ? '' : list.map((p) => `<span class="${p.isMe ? 'me' : ''}" style="--c:${CREW[p.role].color}">${esc(label(p))}</span>`).join('');
  $('#lobby-list').innerHTML = ROLE_ORDER.map((r) => {
    const p = list.find((q) => q.role === r);
    return p
      ? `<li class="on" style="--c:${CREW[r].color}"><span class="tick" aria-hidden="true">✓</span><span><b>${esc(label(p))}</b></span>${p.pet ? '<small class="pet-badge"><img alt="" src="'+p.pet.art.getAttribute('src')+'">'+p.pet.name+'</small>' : ''}</li>`
      : `<li><span class="tick" aria-hidden="true"></span><span><b>Bekleniyor…</b></span></li>`;
  }).join('');
  if (!ui.started && session.mode === 'host') $('#lobby-note').textContent = list.length > 1 ? `${list.length}/4 astronot hazır.` : 'Ekibin katılmasını bekleyebilir ya da tek başına başlatabilirsin.';
  if (session.code) $('#room-chip').innerHTML = `Oda <b>${session.code}</b> · ${list.length}/4`;
}

// ================= ağ =================
const posList = () => Object.values(players).map((p) => ({ id: p.id, role: p.role, nick: p.nick, room: p.room, x: Math.round(p.tx ?? p.x), y: Math.round(p.ty ?? p.y), face: p.face, working: !!p.working, moving: p.moving, dist: Math.round(p.dist) }));
const ctl = () => ({ paused: ui.paused, fast: ui.fast, started: ui.started });
const crewList = () => Object.values(players).map(({id,role})=>({id,role}));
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
      E.syncChecks(S,crewList());
      session.room.sendTo(id, { t: 'welcome', you: id, role, S, ctl: ctl(), players: posList() });
    },
    onLeave(id) {
      const role = roster.get(id);
      const leavingName = players[id]?.nick;
      E.releaseBag(S, id);
      roster.delete(id);
      removePlayer(id);
      E.syncChecks(S,crewList());
      if (role && leavingName) toastAll('Ekip', `${leavingName} ayrıldı.`);
    },
    onMsg(msg, from) {
      const p = players[from];
      if (p) p.seen = performance.now();
      if (msg.t === 'pos' && p) receivePosition(p, msg);
      if (p && msg.t === 'act') doAction(msg.kind, msg.a, from);
      if (msg.t === 'name' && p) { setNick(p, msg.name); if (ui.started) toastAll('Ekip', `${label(p)} istasyona katıldı.`); }
    },
  };
  for (let i = 0; i < 4; i++) {
    session.code = newCode();
    try { session.room = await hostRoom(session.code, handlers); break; }
    catch (e) { if (e.message !== 'code-taken') { $('#intro-msg').textContent = `${e.message} Tek oyunculu devam edebilirsiniz.`; session.mode = null; return; } }
  }
  session.transport = session.room.transport;
  $('#home').hidden = true;
  $('#room-chip').hidden = false;
  P = addPlayer('host', 'ada', true, session.name);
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
  if (session.mode === 'client') return;
  $('#join-error').hidden = true;
  code = cleanCode(code);
  if (code.length !== 4) { $('#intro-msg').textContent = 'Oda kodu 4 karakter olmalı.'; return; }
  $('#intro-msg').textContent = `${code} odasına bağlanılıyor…`;
  session.mode = 'client'; session.code = code;
  try {
    session.link = await joinRoom(code, {
      onMsg: clientMsg,
      onLeave() { toast('Bağlantı', 'Koptu. Sayfayı yenileyip tekrar katılın.', 'info'); },
    });
  } catch (e) {
    session.mode = null;
    $('#intro-msg').textContent = '';
    $('#join-error').textContent = e.message;
    $('#join-error').hidden = false;
    return;
  }
  session.transport = session.link.transport;
  session.link.send({ t: 'name', name: session.name });
  setInterval(() => P && session.link.send({ t: 'pos', room: P.room, x: Math.round(P.x), y: Math.round(P.y), face: P.face, working: !!P.working, moving: P.moving, dist: Math.round(P.dist) }), 66);
}
function clientMsg(msg) {
  if (msg.t === 'welcome') {
    session.me = msg.you; session.role = msg.role;
    S = msg.S; gameMode = S.mode; applyCtl(msg.ctl);
    $('#home').hidden = true;
    $('#room-chip').hidden = false;
    for (const q of msg.players) if (q.id !== msg.you) Object.assign(addPlayer(q.id, q.role, false, q.nick), q);
    P = addPlayer(msg.you, msg.role, true, session.name);
    if (!ui.started) openLobby();
    for (const b of ['#btn-pause', '#btn-fast', '#btn-reset']) $(b).hidden = true;
    renderAll(true);
  }
  if (msg.t === 'state') {
    S = msg.S; gameMode = S.mode; applyCtl(msg.ctl);
    if ((S.launched || S.failed) && !ui.ended) { closeModal(); showEnd(!!S.launched); }
  }
  if (msg.t === 'pos') {
    const seen = new Set();
    for (const q of msg.list) {
      seen.add(q.id);
      if (q.id === session.me) continue;
      const p = players[q.id] || addPlayer(q.id, q.role, false, q.nick);
      setNick(p, q.nick);
      receivePosition(p, q);
    }
    for (const id of Object.keys(players)) if (!seen.has(id) && id !== session.me) removePlayer(id);
  }
  if (msg.t === 'toast') toast(msg.title, msg.text, msg.kind);
  if (msg.t === 'reset') { newGame(); }
  if (msg.t === 'story') showStory(false);
}
function applyCtl(c) {
  ui.paused = c.paused; ui.fast = c.fast;
  if (c.started && !ui.started) {
    $('#left').textContent = E.missionClock(S).text;
    if (P) beam(SPAWN.x, SPAWN.y);
    hideStory();
    $('#lobby').hidden = true;
  }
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
  const who = players[from]?.nick;
  if (['solve', 'take', 'return'].includes(kind)) {
    const p = players[from];
    const at = from === session.me ? p : { x: p?.tx, y: p?.ty };
    r = p?.room === 'depot' && Object.hasOwn(racks, a.part) && inZone(at, racks[a.part].zone, 8)
      ? (kind === 'solve' ? E.solveRack(S, a.part, a.moves) : E.exchange(S, from, a.part, kind))
      : { ok: false, errors: ['Depoya yaklaş.'] };
  }
  if (['outside', 'event', 'pull'].includes(kind)) {
    const p = players[from];
    const at = from === session.me ? p : { x: p?.tx, y: p?.ty };
    const near = (q, d) => Math.hypot(at.x - q.x, at.y - q.y) <= d;
    r = { ok: false, errors: ['Göreve yaklaş.'] };
    if (kind === 'outside' && p?.room === 'outside' && OUTSIDE[a.key] && inZone(at, OUTSIDE[a.key].zone, 40)) r = E.finishOutside(S, a.key);
    if (kind === 'event' && p?.room === 'station') {
      const ev = S.events.find((e) => e.id === a.id);
      if (!ev || near(EVENT_SPOTS[ev.spot], EVENT_NEAR + 30)) r = E.solveEvent(S, a.id);
    }
    const lever = kind === 'pull' && { clamps: CLAMPS, switches: SWITCHES }[a.what]?.[a.i];
    if (lever && p?.room === (a.what === 'clamps' ? 'outside' : 'station') && near(lever, LEVER_NEAR + 30)) r = E.pull(S, a.what, a.i);
  }
  if (kind === 'repair') {
    // devrenin beslediği hatları ev sahibi hesaplar, gönderilen sonuca güvenmez
    const plan = a.mod === 'power' ? { ...a.plan, lines: powerFlow(a.plan.cells || []).lines } : a.plan;
    r = E.startRepair(S, a.mod, plan, from);
    if (r.ok && a.mod === 'power') S.circuit = copyCells(a.plan.cells);
  }
  if (kind === 'java') r = E.runConsole(S,a.source);
  if (kind === 'verify') r = E.verify(S,crewList());
  if (kind === 'step') r = E.checkStep(S,from,a.button);
  if (kind === 'lines') {
    const { lines } = powerFlow(a.cells || []);
    const errors = S.modules.power.status === 'fixed' ? E.checkLines(lines) : ['Güç modülü henüz onarılmadı.'];
    r = { ok: false, errors };
    if (!errors.length) {
      S.lines = lines;
      S.circuit = copyCells(a.cells);
      E.log(S, 'Güç hattı yapılandırması güncellendi.');
      r = { ok: true };
    }
  }
  if (kind === 'launch' && S.mode === 'short') r = { ok: E.launch(S), errors: ['Kalkış koşulları sağlanmadı.'] };
  if (kind === 'start' && from === session.me && !ui.started) {
    E.setMissionTime(S, Object.keys(players).length);
    ui.started = true;
    r = { ok: true };
  }
  if (r.ok && who && session.mode === 'host' && !['start', 'launch', 'step', 'pull'].includes(kind) && S.log[0]) S.log[0].text += ` · ${who}`;
  if (!r.ok && from !== session.me && session.mode === 'host')
    session.room.sendTo(from, { t: 'toast', title: 'İşlem reddedildi', text: (r.errors || []).join(' '), kind: 'info' });
  pushState();
  renderAll(false);
  if (kind === 'launch' && r.ok && !ui.ended) { closeModal(); showEnd(true); }
  return r;
}

// ================= ana ekran, lobi ve hikâye =================
const params = new URLSearchParams(location.search);
const savedName = (() => { try { return localStorage.getItem('aurora26-name') || ''; } catch { return ''; } })();
$('#name-create').value = $('#name-join').value = savedName;
function rememberName(n) {
  session.name = cleanName(n) || 'Astronot';
  try { localStorage.setItem('aurora26-name', session.name); } catch { /* gizli sekme */ }
}
const panels = ['#panel-create', '#panel-join', '#panel-howto', '#panel-solo'];
function showPanel(id) {
  panels.forEach((p) => { $(p).hidden = p !== id; });
  $('#intro-msg').textContent = '';
  $('#join-error').hidden = true;
  const first = id && $(id).querySelector('input:placeholder-shown, input, button.primary');
  first?.focus();
}
$('#btn-create').onclick = () => showPanel('#panel-create');
$('#btn-joinopen').onclick = () => showPanel('#panel-join');
$('#btn-howto').onclick = () => showPanel('#panel-howto');
document.querySelectorAll('.home-panel .back').forEach((b) => (b.onclick = () => showPanel(null)));
$('#panel-create').addEventListener('submit', (e) => { e.preventDefault(); rememberName($('#name-create').value); startHost(); });
$('#panel-join').addEventListener('submit', (e) => { e.preventDefault(); rememberName($('#name-join').value); startClient($('#join-code').value); });
$('#join-code').addEventListener('input', (e) => { e.target.value = cleanCode(e.target.value); });
if (params.get('oda')) { $('#join-code').value = cleanCode(params.get('oda')); showPanel('#panel-join'); }
$('#howto-solo').onclick = $('#btn-solo').onclick = () => showPanel('#panel-solo');
function setMode(mode) {
  gameMode = mode;
  newGame();
  renderAll(true);
}
const modeButtons = (id) => {
  $(id).innerHTML = Object.entries(MODES).map(([k, m]) => `<button type="button" data-mode="${k}"><b>${m.label}</b><small>${m.note}</small></button>`).join('');
  return [...$(id).querySelectorAll('[data-mode]')];
};
const soloModes = modeButtons('#solo-modes'), lobbyModes = modeButtons('#lobby-modes');
soloModes.forEach((b) => (b.onclick = () => { setMode(b.dataset.mode); startSolo(); }));
lobbyModes.forEach((b) => (b.onclick = () => {
  if (session.mode !== 'host' || ui.started) return;
  setMode(b.dataset.mode);
  pushState();
}));
function paintModes() {
  for (const b of lobbyModes) {
    b.setAttribute('aria-pressed', String(b.dataset.mode === gameMode));
    b.disabled = session.mode !== 'host' || ui.started;
  }
}
function startSolo() {
  rememberName($('#name-create').value || $('#name-join').value);
  session.mode = 'solo'; session.me = 'solo';
  $('#home').hidden = true;
  P = addPlayer('solo', 'ada', true, session.name);
  renderAll(true);
  showStory(true);
}

// Hikâye: odayı açan "Görevi başlat" deyince herkese gösterilir; bitince (ya da atlanınca) süre başlar.
const STORY = [
  "Aurora-26 istasyonu, Dünya'nın 400 km üzerinde. Dört astronot aylardır evden uzakta.",
  'Bu gece Noel arifesi. Dönüş kapsülü hazır, aileler pencerede bekliyor…',
  'Ama tam ayrılmadan önce güç dağıtımı, yaşam destek ve yönelim sistemi arızalandı. Kalkış izni kilitlendi.',
  "Noel sabahı 06:00'da evde olmak için 6 saatiniz var. Sistemleri onarın, kapsülü düzeltin, eve dönün.",
];
let storyTimer = 0;
function showStory(isLeader) {
  $('#lobby').hidden = true;
  $('#story').hidden = false;
  $('#story-skip').hidden = !isLeader;
  const el = $('#story-text');
  const full = STORY.join('\n\n');
  let i = 0;
  clearInterval(storyTimer);
  el.textContent = '';
  if (reduced) el.textContent = full;
  storyTimer = setInterval(() => {
    if (!reduced && i < full.length) { i += 1; el.textContent = full.slice(0, i); return; }
    clearInterval(storyTimer);
    if (isLeader) setTimeout(endStory, 2200);
  }, 32);
  if (isLeader) $('#story-skip').focus();
}
function hideStory() { clearInterval(storyTimer); $('#story').hidden = true; }
function endStory() {
  if ($('#story').hidden) return;
  hideStory();
  beam(SPAWN.x, SPAWN.y);
  if (session.mode === 'solo') ui.started = true;
  else act('start');
  renderAll(true);
}
$('#story-skip').onclick = endStory;

function joinUrl() {
  // yerel sunucuda ev sahibi "localhost" ile açtıysa, diğerleri için ağ adresini kullan
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const u = new URL(netInfo.transport === 'ws' && local && netInfo.lan[0] ? netInfo.lan[0] : location.href);
  u.search = ''; u.hash = '';
  u.searchParams.set('oda', session.code);
  if (netInfo.transport === 'ws' && u.protocol === 'http:') u.searchParams.set('lan', '1');
  if (netInfo.transport === 'internet' && netInfo.broker) u.searchParams.set('b', netInfo.broker);
  if (useLocal()) u.searchParams.set('yerel', '');
  return u.toString().replace('yerel=', 'yerel');
}
function openLobby() {
  paintModes();
  $('#lobby').hidden = false;
  $('#lobby-code').textContent = session.code;
  if (ui.started) $('#lobby-note').textContent = '';
  else if (session.mode === 'client') $('#lobby-note').textContent = 'Odayı kuran görevi başlatınca hikâye başlayacak.';
  const sameDevice = useLocal() || (netInfo.transport === 'ws' && !netInfo.lan.length &&
    /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname));
  $('#lobby-url').textContent = sameDevice ? 'Bu oda yalnızca bu cihazda açık. Diğer oyuncular için Wi-Fi adresinden oda kur.' : joinUrl();
  $('#copy-url').hidden = $('#lobby-qr').hidden = sameDevice;
  $('#copy-url').textContent = 'Bağlantıyı kopyala';
  $('#lobby-close').hidden = !ui.started;
  $('#btn-begin').hidden = session.mode !== 'host' || ui.started;
  try {
    const qr = window.qrcode(0, 'M');
    qr.addData(joinUrl()); qr.make();
    $('#lobby-qr').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 0, scalable: true });
  } catch { $('#lobby-qr').textContent = 'QR yüklenemedi'; }
  renderRoster();
}
$('#room-chip').onclick = openLobby;
$('#lobby-close').onclick = () => { if (ui.started) $('#lobby').hidden = true; };
$('#btn-begin').onclick = () => {
  if (session.mode !== 'host') return;
  session.room.broadcast({ t: 'story' });
  showStory(true);
};
$('#copy-url').onclick = async () => {
  try { await navigator.clipboard.writeText(joinUrl()); $('#copy-url').textContent = 'Kopyalandı'; }
  catch {
    const selection = window.getSelection();
    selection.selectAllChildren($('#lobby-url'));
    $('#copy-url').textContent = 'Adres seçildi · Ctrl+C ile kopyala';
  }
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
  for (const p of Object.values(players)) {
    if (!p.nick) continue;
    const k = p.role, c = CREW[k];
    const ok = c.mod === 'verify' ? S.verified : S.modules[c.mod].status === 'fixed';
    if (ok && !ui.family.has(k)) { ui.family.add(k); toast(p.nick, c.family); }
  }
}

// Olay kaydı ekranda yok: başarısız onarımın nedeni bildirimle gelir.
function checkFails() {
  for (const [k, m] of Object.entries(MODULES)) {
    const n = S.modules[k].failures, seen = ui.fails[k];
    ui.fails[k] = n;
    if (seen === undefined || n <= seen) continue;
    const why = S.log.find((l) => l.level === 'crit' && l.text.startsWith(m.short))?.text.match(/Eksik parça: [^.]*/)?.[0];
    toast(`${m.short} onarılamadı`, why || '');
  }
}

// ================= harita kontrolleri =================
const keys = { up: false, down: false, left: false, right: false };
const KEYMAP = { ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down', ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' };
const overlayOpen = () => !$('#home').hidden || !$('#lobby').hidden || !$('#story').hidden || !$('#end').hidden;
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeModal(); if (ui.started) $('#lobby').hidden = true; toggleDrawer(false); return; }
  if (!P || ui.modal || overlayOpen() || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
  if (KEYMAP[e.key]) { keys[KEYMAP[e.key]] = true; e.preventDefault(); return; }
  if (!e.repeat && (e.key === 'e' || e.key === 'E')) {
    const target = nearTarget();
    if (target) {
      e.preventDefault();
      if (target.type === 'pull') act('pull', { what: target.what, i: target.i });
      else if (target.type === 'lock' && P.room === 'outside') passThrough('station');   // hortum kapakta çıkar
      else openModal(target.type, target.key);
    }
  }
});
addEventListener('keyup', (e) => { if (KEYMAP[e.key]) keys[KEYMAP[e.key]] = false; });
addEventListener('blur', () => Object.keys(keys).forEach((k) => (keys[k] = false)));

const setBtn = (sel, on) => $(sel).setAttribute('aria-pressed', String(on));
function togglePause() { ui.paused = !ui.paused; setBtn('#btn-pause', ui.paused); $('#pause-veil').hidden = !ui.paused; pushState(); }
function toggleFast() { ui.fast = !ui.fast; setBtn('#btn-fast', ui.fast); pushState(); }
function toggleDrawer(force, page = 'board') {
  ui.drawer = force ?? (ui.drawer === page ? false : page);
  if (ui.drawer === true) ui.drawer = page;
  const inventoryOpen = ui.drawer === 'inventory';
  $('#drawer').hidden = !ui.drawer;
  $('#drawer').setAttribute('aria-label', inventoryOpen ? 'Envanter' : 'Görev panosu');
  $('.drawer-head h2').textContent = inventoryOpen ? 'Envanter' : 'Görev panosu';
  $('#drawer').querySelectorAll('.card').forEach(card => {
    card.hidden = (card.id === 'inventory') !== inventoryOpen;
  });
  for (const id of ['#btn-panel','#board-chip','#go-chip','#bag-chip']) {
    $(id).setAttribute('aria-expanded', String(ui.drawer === (id === '#bag-chip' ? 'inventory' : 'board')));
  }
  if (ui.drawer) renderAll(true);
}
$('#btn-pause').onclick = togglePause;
$('#btn-fast').onclick = toggleFast;
$('#btn-panel').onclick = () => toggleDrawer();
$('#board-chip').onclick = () => toggleDrawer();
$('#bag-chip').onclick = () => toggleDrawer(undefined, 'inventory');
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

// ================= hedefler =================
const inZone = (p, z, pad = 0) => p.x >= z.x - pad && p.x <= z.x + z.w + pad && p.y >= z.y - pad && p.y <= z.y + z.h + pad;
const EVENT_NEAR = 52, LEVER_NEAR = 46;
function inRange(t) {
  const near = (q, d) => Math.hypot(P.x - q.x, P.y - q.y) <= d;
  if (t.type === 'event') return P.room === 'station' && near(EVENT_SPOTS[S.events.find((e) => e.id === t.key).spot], EVENT_NEAR);
  if (t.type === 'pull') return P.room === (t.what === 'clamps' ? 'outside' : 'station') && near((t.what === 'clamps' ? CLAMPS : SWITCHES)[t.i], LEVER_NEAR);
  if (t.type === 'lock') return P.room === 'outside' ? near(HATCH, 60) : P.room === 'station' && S.airlock && near(LOCK, 52);
  if (t.type === 'outside') return P.room === 'outside' && inZone(P, OUTSIDE[t.key].zone, 14);
  if (P.room === 'outside') return false;
  if (t.type === 'mod') return inZone(P, MODULES[t.key].zone, 18);
  return Math.hypot(P.x - rz.cx, P.y - rz.cy) < rz.r + 30;
}
function nearTarget() {
  if (P.room === 'depot') {
    const key = rackAt(P);
    return key ? { type: 'depot', key } : null;
  }
  const levers = (what) => S[what].map((_, i) => ({ type: 'pull', what, i }));
  const all = [
    ...(E.switchesOpen(S) ? levers('switches') : []),
    ...(E.clampsOpen(S) ? levers('clamps') : []),
    ...S.events.map((e) => ({ type: 'event', key: e.id })),
    ...E.outsideLeft(S).map((key) => ({ type: 'outside', key })),
    { type: 'lock', key: 'suit' },
    ...Object.keys(MODULES).map((key) => ({ type: 'mod', key })), { type: 'rocket' }];
  return all.find(inRange) || null;
}

// ================= pencereler =================
const body = $('#dlg-body');
const replay = createReplay(body, $('#replay'));
let disposePuzzle;
function openModal(type, key) {
  P.moving = false;
  P.working = true;
  const portrait = P.el.cloneNode(true);
  portrait.className = 'walker busy portrait';
  portrait.style.transform = '';
  portrait.style.setProperty('--face', 1);
  portrait.querySelector('.spr').style.transform = 'scaleX(1)';
  portrait.setAttribute('aria-hidden','true');
  $('#dlg-close').after(portrait);
  ui.modal = { type, key };
  if (key === 'power') ui.cache.power.loaded = null;
  Object.keys(keys).forEach((k) => (keys[k] = false));
  $('#modal').hidden = false;
  ui.sig.modal = null;
  renderModal();
  ($('#field [tabindex]', body) || $('#dlg-close')).focus();   // boşluk tuşu oyunda kullanılır, pencereyi kapatmasın
}
function closeModal() {
  replay.end();
  disposePuzzle?.();
  disposePuzzle = null;
  $('#modal .portrait')?.remove();
  if (P) P.working = false;
  if (ui) ui.modal = null;
  $('#modal').hidden = true;
}
function passThrough(room) {
  passLock(P, room);
  showRoom();
}
// Hortum takma, dış onarım ya da ani arıza penceresi
function renderField() {
  const { type, key } = ui.modal;
  if (type === 'lock') {
    body.innerHTML = `<h2 id="dlg-title">${SUIT.name}</h2>${hint(SUIT.hint)}<div class="solo-task" id="field"></div>`;
    disposePuzzle = FIELD.suit($('#field'), () => { closeModal(); passThrough('outside'); }, CREW[P.role].hue);
    return;
  }
  const ev = type === 'event' && S.events.find((e) => e.id === key);
  if (type === 'event' ? !ev : S.outside[key]) { closeModal(); return; }
  const kind = ev ? ev.kind : key, info = ev ? EVENTS[kind] : OUTSIDE[kind];
  body.innerHTML = `<h2 id="dlg-title">${info.name}</h2>${hint(info.hint)}<div class="solo-task" id="field"></div>`;
  disposePuzzle = FIELD[kind]($('#field'), () => {
    act(type, ev ? { id: key } : { key });
    closeModal();
    renderAll(true);
  });
}
function renderModal() {
  disposePuzzle?.();
  disposePuzzle = null;
  if (!ui.modal) return;
  const {type,key} = ui.modal;
  const field = ['outside','event','lock'].includes(type);
  const title = type === 'lock' ? SUIT.name : type === 'outside' ? OUTSIDE[key].name : type === 'event' ? EVENTS[S.events.find(e=>e.id===key)?.kind]?.name : type === 'depot' ? STOCK[key].label : type === 'mod' ? MODULES[key].short :
    S.verifying ? 'Son kontrol' : E.allFixed(S) && !S.consoleDone ? 'Java konsolu' : 'Kapsül';
  const changed = title !== ui.modal.clip;
  if (changed) replay.end();
  if (field) renderField();
  else if (type === 'depot') renderDepot();
  else if (type === 'mod') renderModule(key);
  else renderRocket();
  if (ui.modal && changed && !body.querySelector('.missing')) {
    ui.modal.clip = title;
    replay.begin(title);
  }
}
const list = (arr, cls) => (arr.length ? `<ul class="${cls}">${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');

const hint = text => '<p class="task-hint"><b>İpucu</b> ' + text + '</p>';
function partIcon(key) {
  const art = {
    sigorta: '<g transform="rotate(35 24 24)"><rect x="16" y="5" width="16" height="38" rx="3" fill="#badfff"/><path d="M18 9H30M18 39H30" stroke="#5578bd" stroke-width="6"/><path d="M26 14L20 25H27L21 34" stroke="#dc6a00"/></g>',
    kablo: '<path stroke="#ff9944" stroke-width="6" d="M6 7V27A13 13 0 1 0 32 27V19A7 7 0 0 0 18 19V26A12 12 0 0 0 42 26V8"/><path d="M6 5V12M42 5V12" stroke-width="8" stroke="#ffe47b"/>',
    conta: '<circle cx="24" cy="24" r="15" stroke="#48d6ff" stroke-width="10"/><path d="M10 20Q14 8 27 10" stroke="white"/>',
    valf: '<path d="M4 28H44V39H4ZM20 16H28V28H20Z" fill="#b8c6e8"/><path d="M8 11H40M8 24V43M40 24V43" stroke="#ff6780" stroke-width="7"/>',
    jiroskop: '<circle cx="24" cy="24" r="19" stroke="#d7a2ff"/><ellipse cx="24" cy="24" rx="9" ry="19" transform="rotate(40 24 24)" stroke="#966bff"/><circle cx="24" cy="24" r="6" fill="#ffe178"/>',
  };
  return '<svg viewBox="0 0 48 48" fill="none" stroke="#d8f5ff" stroke-width="3" aria-hidden="true">' + art[key] + '</svg>';
}

const myBag = () => E.bagOf(S, session.me);
const glyph = paths => '<svg viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round">' + paths + '</svg>';
const crateIcon = glyph('<path d="M3 9L16 3L29 9V24L16 30L3 24ZM3 9L16 15L29 9M16 15V30M10 6L23 12V18"/>');
const bagIcon = glyph('<rect x="5" y="7" width="22" height="22" rx="5"/><path d="M11 7V3H21V7M9 25V17H23V25ZM11 12H21"/>');
const moduleIcons = {
  power: glyph('<path fill="#ffcb58" stroke="#ffcb58" d="M18 3L6 18H15L13 29L26 13H17Z"/>'),
  life: glyph('<path stroke="#68e8ff" d="M10 3H22V8H10ZM8 9H24V29H8Z"/><text x="9" y="23" fill="#68e8ff" stroke="none" font-size="11">O₂</text>'),
  nav: glyph('<g stroke="#c396ff"><circle cx="16" cy="16" r="13"/><path d="M16 5L24 24L16 20L8 24Z"/></g>'),
};
function partStatus(k) {
  const owner = Object.values(players).find(p => E.bagOf(S, p.id).includes(k));
  if (owner && owner.id !== session.me && E.available(S,k) === 0) {
    return '<small>' + esc(label(owner)) + ' taşıyor</small>';
  }
  return '';
}
function supplyBoard() {
  const bag = myBag();
  return `<div class="supply-title">${crateIcon} Depodan gerekenler</div>
    <div class="supply-list">${Object.entries(MODULES).map(([key,m]) =>
      `<div class="supply-row"><strong>${moduleIcons[key]}${m.short}</strong>
      ${S.modules[key].status !== 'broken' ? '<span>✓ ' + E.statusText(S.modules[key].status) + '</span>' :
        S.modules[key].hit ? '<span>Parça gerekmez</span>' : Object.keys(m.needs).map(k => `<span class="${bag.includes(k) ? 'packed' : ''}">${partIcon(k)}${bag.includes(k) ? '✓ ' : ''}<i>${STOCK[k].label}</i></span>`).join('')}
      </div>`).join('')}</div>`;
}
function inventory() {
  const bag = myBag();
  const group = (title, keys, empty) => `<div class="inv-group"><h3>${title}</h3>${keys.map(k =>
    `<div>${partIcon(k)}${STOCK[k].label}${partStatus(k)}</div>`
  ).join('') || '<small>' + empty + '</small>'}</div>`;
  const stock = Object.keys(STOCK).filter(k => !bag.includes(k));
  const ready = stock.filter(k => E.available(S,k) > 0);
  const locked = stock.filter(k => !S.depot.found.includes(k));
  const gone = stock.filter(k => S.depot.found.includes(k) && !S.stock[k]);
  const carried = stock.filter(k => S.stock[k] && !E.available(S,k));
  return group('Çantam · ' + bag.length + '/2', bag, 'Çantan boş.') +
    group('Depoda hazır', ready, 'Şu anda hazır parça yok.') +
    (locked.length ? group('Raf görevleri', locked) : '') +
    (carried.length ? group('Ekipte', carried) : '') +
    (gone.length ? group('Kullanıldı', gone) : '') +
    '<small>Parçaları kendi rafından alıp bırakabilirsin.</small>';
}
function depotSignature() {
  const key = ui.modal.key;
  return S.depot.found.includes(key) ? JSON.stringify([S.stock[key], S.bags]) : 'locked';
}

// İki kat eşya. Bir kutu kaydığında altında kalan iki nesne erişilebilir olur.
const clutter = [
  ['Telsiz', '<path d="M29 26V5" stroke-width="6"/><rect x="22" y="22" width="56" height="70" rx="8" fill="#43567b"/><path d="M33 33H67V51H33Z" fill="#7ffac2"/><path d="M34 62H66M34 72H66M34 82H55"/>'],
  ['Defter', '<rect x="18" y="12" width="64" height="76" rx="6" fill="#af5265"/><path d="M30 12V88M40 32H71V49H40Z" fill="#ffedc4"/><path d="M11 30H24M11 50H24M11 70H24" stroke="#badbff"/>'],
  ['Pil', '<path d="M38 16V7H62V16" fill="#afc7ed"/><rect x="24" y="16" width="52" height="76" rx="6" fill="#277982"/><path d="M24 37H76V22H24Z" fill="#a6f6df"/><path d="M54 44L37 65H49L46 81L63 58H51Z" stroke="none" fill="#ffdc6b"/>'],
  ['Konserve', '<rect x="20" y="12" width="60" height="76" rx="9" fill="#aec0d8"/><path d="M20 26H80V73H20Z" fill="#ca6249"/><circle cx="50" cy="50" r="15" fill="#ffdd84"/><path d="M26 18H74M26 81H74"/>'],
  ['Disket', '<path d="M12 10H74L88 24V89H12Z" fill="#675cbd"/><path d="M29 10H69V40H29ZM24 88V53H76V88" fill="#dbe6ff"/><path d="M56 16V34M33 64H67M33 75H57"/>'],
  ['Saat', '<path d="M34 4H66V96H34Z" fill="#986347"/><circle cx="50" cy="50" r="33" fill="#b7d5f1"/><circle cx="50" cy="50" r="26" fill="#253459"/><path d="M50 30V50L63 56" stroke="#a9efec"/>'],
  ['Paket', '<path d="M10 17H90V84H10Z" fill="#ba814f"/><path d="M41 17H59V84H41Z" fill="#f7d483"/><path d="M18 26H35V42H18Z" fill="white"/>'],
  ['Kamera', '<path d="M8 25H32L39 16H61L68 25H92V82H8Z" fill="#536180"/><circle cx="50" cy="54" r="25" fill="#a3c7e8"/><circle cx="50" cy="54" r="17" fill="#234282"/><path d="M40 51L48 44M73 35H83" stroke="#84efff"/>']
];
function junkIcon(id) {
  if (id < 8) return '<svg viewBox="0 0 100 100" fill="none" stroke="#101730" stroke-width="4" stroke-linejoin="round">' + clutter[id][1] + '</svg>';
  return `<svg viewBox="0 0 204 100" stroke="#10182e" stroke-width="4" stroke-linejoin="round">
    <path d="M5 14L15 4H189L199 14V86L189 96H15L5 86Z" fill="#475881"/>
    <path d="M12 18L20 11H184L192 18V77H12Z" fill="#7586ad"/>
    <path d="M16 24H188V67H16Z" fill="#273757"/>
    <path d="M22 35H182M22 46H182M22 57H182" stroke="#495c81" stroke-width="6"/>
    <path d="M31 5H51V95H31ZM153 5H173V95H153Z" fill="${['#efb455','#50babb','#ad85db','#df805b'][id-8]}"/>
    <path d="M26 37H56V62H26ZM148 37H178V62H148Z" fill="#a3b7cc"/>
    <path d="M77 30H127V62H77Z" fill="#d3dbe3"/><path d="M84 40H120M84 50H104"/>
  </svg>`;
}
function renderSearch(part) {
  const moves = ui.cache.searches[part] ??= [];
  const target = S.depot.hidden[part];
  const label = STOCK[part].label;
  body.innerHTML = `<div class="solo-task rummage">
    <h2 id="dlg-title">${partIcon(part)} ${label}</h2>
    ${hint('Kutuları ve altlarındaki eşyaları sürükleyerek it. Aradığın parçayı görünce üzerine bas.')}
    <div class="tray-floor"></div>
    <div class="actions"><button class="ghost-btn" id="back-to-stock">Depoya dön</button>
      <span id="search-note" role="status"></span></div></div>`;
  const tray = $('.tray-floor');
  $('#back-to-stock').onclick = closeModal;
  const piece = document.createElement('button');
  piece.className = 'uncovered';
  piece.style.gridArea = (1 + Math.floor(target / 4)) + ' / ' + (1 + target % 4);
  piece.innerHTML = partIcon(part);
  piece.setAttribute('aria-label', label + ' bul');
  piece.onclick = () => act('solve', { part, moves: [...moves] });
  tray.appendChild(piece);
  const objects = [];
  function reveal() {
    const cleared = E.clearedSlots(moves);
    piece.hidden = !cleared.has(target);
    $('#search-note').textContent = piece.hidden ? 'Aranan parça · ' + label : 'Buldun! Parçaya bas.';
    objects.forEach((b,i) => {
      b.hidden = cleared.has(i) || (i < 8 && !cleared.has(8 + Math.floor(i/2)));
    });
  }
  for (let i = 0; i < 12; i++) {
    const b = document.createElement('button');
    const slot = i < 8 ? i : (i-8)*2;
    b.className = 'junk';
    b.style.gridRow = 1 + Math.floor(slot/4);
    b.style.gridColumn = (1 + slot%4) + ' / span ' + (i < 8 ? 1 : 2);
    b.setAttribute('aria-label', (i < 8 ? clutter[i][0] : 'Kutu') + ' it');
    b.innerHTML = junkIcon(i);
    tray.appendChild(b);
    objects.push(b);
    let drag;
    function shove(x,y) {
      if (b.hidden) return;
      moves.push(i);
      const ghost = b.cloneNode(true);
      ghost.disabled = true;
      ghost.setAttribute('aria-hidden','true');
      tray.appendChild(ghost);
      reveal();
      const length = Math.hypot(x,y);
      if (!reduced && ghost.animate) {
        const end = 'translate(' + x/length*tray.clientWidth + 'px,' + y/length*tray.clientWidth + 'px) rotate(18deg)';
        ghost.animate([{transform: b.style.transform || 'none'}, {transform:end}], {duration:310,easing:'ease-out'}).onfinish = () => ghost.remove();
      } else ghost.remove();
      if (!piece.hidden) piece.focus({preventScroll:true});
    }
    b.onpointerdown = e => {
      if (drag || e.button !== 0) return;
      b.setPointerCapture(e.pointerId);
      drag = { x:e.clientX, y:e.clientY, id:e.pointerId };
    };
    b.onpointermove = e => {
      if (drag?.id !== e.pointerId) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      b.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      if (Math.hypot(dx,dy) >= Math.max(18,tray.clientWidth*.085)) {
        drag = null;
        shove(dx,dy);
      }
    };
    b.onlostpointercapture = b.onpointercancel = b.onpointerup = () => { drag = null; b.style.transform = ''; };
    b.onkeydown = e => {
      const dir = { ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1] }[e.key];
      if (dir && !e.repeat) { e.preventDefault(); shove(...dir); }
    };
  }
  reveal();
}

const rackHints = {
  sigorta: 'Üç kart çiftini eşleştir.',
  conta: 'Contayı sabitlemek için cıvataları 1’den 6’ya çapraz sırayla sık.',
  valf: 'Giriş ve tahliye düğmeleriyle basıncı tam 17 bara getir.',
  jiroskop: 'Üç ışığı tepeye getir. Her halka bir içteki halkayı ters çevirir.',
};

function renderDepot() {
  const part = ui.modal.key;
  ui.sig.modal = depotSignature();
  const title = '<h2 id="dlg-title">' + partIcon(part) + STOCK[part].label + '</h2>';
  if (!S.depot.found.includes(part)) {
    if (part === 'kablo') return renderSearch(part);
    body.innerHTML = '<div class="solo-task rummage bench">' + title + hint(rackHints[part]) +
      '<div class="mechanism"></div><output aria-live="polite"></output></div>';
    disposePuzzle = rackPuzzle(body, part, S.depot, partIcon, moves => act('solve', { part, moves }));
    return;
  }
  const held = myBag().includes(part), full = myBag().length >= 2;
  const ready = E.available(S, part) > 0;
  const status = held ? 'Çantanda' : !S.stock[part] ? 'Kullanıldı' : !ready ? partStatus(part) || 'Ekipte'
    : full ? 'Çantan dolu. Bir parçayı kendi rafına bırak.' : 'Kilit açıldı';
  body.innerHTML = `<div class="solo-task rummage bench">${title}
    <div class="pickup">${partIcon(part)}<strong>${status}</strong></div>
    <div class="rack-controls"><button id="leave-depot">Kapat</button>
    ${held || (ready && !full) ? '<button class="primary" data-part-id="'+part+'">'+(held ? 'Bırak' : 'Al')+'</button>' : ''}</div></div>`;
  $('#leave-depot').onclick = closeModal;
  const button = body.querySelector('[data-part-id]');
  if (button) button.onclick = () => act(held ? 'return' : 'take', { part });
}

function paintRacks() {
  for (const [key,rack] of Object.entries(racks)) {
    const el = $('#rack-' + key);
    const state = !S.depot.found.includes(key) ? '' : !S.stock[key] ? '✓' :
      myBag().includes(key) ? 'Çantanda' : E.available(S,key) ? 'Al' : 'Ekipte';
    el.classList.toggle('near', P?.room === 'depot' && rackAt(P) === key);
    el.querySelector('b').textContent = state || STOCK[key].label;
  }
}

for (const [key, {x,y}] of Object.entries(racks)) {
  $('#depot-map').insertAdjacentHTML('beforeend',
    `<div class="rack" id="rack-${key}" style="left:${x}px;top:${y}px" aria-label="${STOCK[key].label}">${partIcon(key)}<b></b></div>`);
}


function renderModule(k) {
  const m = MODULES[k], st = S.modules[k], plan = ui.plans[k];
  if (st.status === 'broken') plan.parts = { ...m.needs };
  const title = k === 'life' && st.status === 'broken'
    ? '<h2 id="dlg-title">O₂</h2>'
    : `
    <h2 id="dlg-title">${m.name}</h2>
    <p class="sub"><span class="pill ${st.status}">${E.statusText(st.status)}</span></p>`;
  const head = title + (st.status === 'broken' || (k === 'power' && st.status === 'fixed')
    ? hint(st.status === 'fixed' ? 'Hatları düzenle ve Uygula’ya bas.' : m.hint) : '');
  const missing = E.missingParts(S, k, session.me);
  const extra = E.extraParts(S, k, session.me);
  if (st.status === 'broken' && (missing.length || extra.length)) {
    body.innerHTML = head + '<div class="solo-task missing">' +
      (extra.length ? '<h3>Depoya bırak</h3>' + extra.map(id => '<span>' + partIcon(id) + STOCK[id].label + '</span>').join('') : '') +
      (missing.length ? '<h3>Depodan al</h3>' : '') +
      missing.map(id => '<span>' + partIcon(id) + STOCK[id].label + '</span>').join('') +
      '<p>Yeşil yoldan aşağı yürü. İlgili rafı E ile aç.</p></div>';
    return;
  }
  let planHtml;
  if (st.status === 'fixed') {
    planHtml = k === 'power' ? '<div id="pz"></div><div class="actions"><button class="primary" id="apply-lines">Uygula</button></div>' : '';
  } else {
    planHtml = '<div id="pz"></div><div id="sum"></div>';
  }
  body.innerHTML = head + '<div class="solo-task">' + planHtml + '</div>';
  const pz = $('#pz');
  if (pz) {
    const onChange = (ok, data) => { plan.puzzleOk = ok; if (data.lines) plan.lines = data.lines; updateSummary(k); const ap = $('#apply-lines'); if (ap) ap.disabled = !ok; };
    if (m.puzzle === 'power') {
      const pw = ui.cache.power;
      // İstasyondaki devre ortaktır (S.circuit). Yalnızca değiştiğinde yüklenir ki yarım kalan düzenleme silinmesin.
      const sig = JSON.stringify(S.circuit);
      if (st.status === 'fixed' && S.circuit && pw.loaded !== sig) { pw.circuit.cells = copyCells(S.circuit); pw.loaded = sig; }
      disposePuzzle = powerPuzzle(pz, pw, onChange, st.status === 'broken');
    }
    if (m.puzzle === 'oxygen') disposePuzzle = oxygenPuzzle(pz, ui.cache.life, onChange);
    if (m.puzzle === 'calib') disposePuzzle = calibPuzzle(pz, ui.cache.nav, onChange);
  }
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
  if (k === 'life') full.tanks = ui.cache.life;
  if (k === 'power') full.cells = copyCells(ui.cache.power.circuit.cells);
  const chk = E.checkRepair(S, k, full, session.me);
  const start = () => {
    const r = act('repair', { mod: k, plan: full });
    if (!r.ok) return;
    ui.plans[k] = { parts: {}, puzzleOk: plan.puzzleOk, lines: plan.lines };
    closeModal();
    renderAll(true);
  };
  if (k === 'power' && !plan.puzzleOk) { el.replaceChildren(); return; }
  if ((k === 'life' && !E.oxygenReady(full.tanks)) || (k === 'nav' && !plan.puzzleOk)) { el.replaceChildren(); return; }
  const errors = k === 'power' ? chk.errors.filter(x => !E.checkLines(full.lines).includes(x)) : chk.errors;
  el.innerHTML = `
    ${list(errors.slice(0, 1), 'errs')}
    <div class="actions">
      <button class="primary" id="go" ${chk.ok ? '' : 'disabled'}>${k === 'life' ? '<span aria-hidden="true">✓</span><span class="sr">Onar</span>' : 'Onar'}</button>
    </div>`;
  $('#go').onclick = start;
}

function renderRocket() {
  ui.sig.modal = rocketSignature();
  if (S.verifying) {
    teamPanel(body,S,session.me,p => esc(label(players[p.id] || p)),act);
    return;
  }
  if (E.allFixed(S) && !S.consoleDone) {
    consolePanel(body,ui.cache,act);
    return;
  }
  const ok = E.canLaunch(S);
  const long = S.mode === 'long';
  const tip = long && !S.clamped ? 'Dış onarımları bitir ve kapsül kilitlerini aç.' :
    long && S.verified ? 'Güç ve Yönelim odalarındaki şalterleri çekin.' : !S.consoleDone ? 'Üç modülü onararak Java konsolunu aç.' :
    S.verified ? (ok ? 'Ekip hazır. Kalkışa geç!' : 'Kalkış koşullarını kontrol et.') :
    'Son kontrolü başlat. Her oyuncu kendi panelini tamamlasın.';
  body.innerHTML = `<h2 id="dlg-title">Dönüş kapsülü</h2>
    ${hint(tip)}
    ${S.consoleDone ? '<p class="java-success">✓ Java &gt; Hello World</p>' : ''}
    <ul class="checks slim">${E.launchChecks(S).map(c => `<li class="${c.ok ? 'ok' : ''}"><span>${c.label}</span><em>${c.detail}</em></li>`).join('')}</ul>
    <div class="actions">${S.verified ? '' : `<button class="primary" id="do-verify" ${E.checkVerify(S).ok ? '' : 'disabled'}>Son kontrol</button>`}
    ${long ? '' : `<button class="primary go" id="do-launch" ${ok ? '' : 'disabled'}>Kalkış</button>`}</div>`;
  $('#do-verify')?.addEventListener('click', () => act('verify'));
  $('#do-launch')?.addEventListener('click', () => act('launch'));
}
function rocketSignature() {
  return JSON.stringify([S.consoleDone,S.verified,S.verifying,S.checks,
    S.checks.map(p=>players[p.id]?.nick),E.launchChecks(S).map(c=>c.ok)]);
}
function openTeam() {
  if (!P || !S.verifying || ui.ended || ui.modal?.type==='rocket') return;
  closeModal();
  $('#lobby').hidden = true;
  toggleDrawer(false);
  openModal('rocket');
}
$('#team-chip').onclick = openTeam;

// ================= HUD ve görev paneli =================
function setIfChanged(id, html) {
  if (ui.sig[id] === html) return;
  ui.sig[id] = html;
  $(id).innerHTML = html;
}
function renderProgress(clock) {
  const tasks = E.missionTasks(S);
  const pending = tasks.filter(t => !t.done);
  const done = tasks.length - pending.length;
  updateAudio(S, ui, P, done, clock);
  if (!ui.ended) tree.set(S.launched ? 7 : Math.min(6, Math.ceil(done * 6 / (tasks.length - 1))));
  const count = done + '/' + tasks.length;
  for (const id of ['#hud-progress', '#panel-progress']) {
    const bar = $(id);
    if (bar.max !== tasks.length) bar.max = tasks.length;
    if (bar.value !== done) bar.value = done;
  }
  setIfChanged('#go-count', count);
  setIfChanged('#board-chip', crateIcon + ' Pano');
  setIfChanged('#bag-chip', bagIcon + ' Envanter ' + myBag().length + '/2');
  if (!ui.drawer) return;
  if (ui.drawer === 'inventory') { setIfChanged('#inventory', inventory()); return; }
  setIfChanged('#supply-board', supplyBoard());
  setIfChanged('#progress-count', count);
  setIfChanged('#remaining-tasks', pending.map(t =>
    `<li class="${t.active ? 'active' : ''}">${esc(t.label)}${t.active ? '<small>Sürüyor</small>' : ''}</li>`
  ).join('') || '<li>Tamamlandı</li>');
}
// Uzun görev: kapı, dış görevler, kollar, arızalar, fırtına ve geri sayım
function renderLong() {
  const long = S.mode === 'long';
  paintModes();
  stage.classList.toggle('long', long);
  stage.classList.toggle('airlock-open', S.airlock);
  stage.classList.toggle('clamped', S.clamped);
  setIfChanged('#t-airlock', S.airlock ? 'Uzaya çık' : 'Uzay · önce güç');
  for (const k of Object.keys(OUTSIDE)) {
    stage.classList.toggle(`ok-${k}`, S.outside[k]);
    $(`#o-${k}`).className = `zone ${S.outside[k] ? 'fixed' : 'broken'}`;
    $(`#ot-${k}`).className = `tag ${S.outside[k] ? 'fixed' : 'broken'}`;
  }
  for (const [what, spots, open, done] of [['clamps', CLAMPS, E.clampsOpen(S), S.clamped], ['switches', SWITCHES, E.switchesOpen(S), S.countdown != null]]) {
    spots.forEach((w, i) => {
      const on = done || S[what][i] > S.t;
      const el = $(`#${what}-${i}`);
      const cls = `lever ${open || done ? 'open' : ''} ${on ? 'on' : ''}`;
      if (el.className !== cls) el.className = cls;
      const left = !done && on ? Math.ceil((S[what][i] - S.t) / S.rate) : '';
      const text = String(left || w.label || (what === 'clamps' ? i + 1 : ''));
      if (el.lastChild.textContent !== text) el.lastChild.textContent = text;
    });
  }
  setIfChanged('#events', S.events.map((e) => {
    const at = EVENT_SPOTS[e.spot];
    return `<div class="event hazard-${e.kind}" style="left:${at.x}px;top:${at.y}px"><i class="hazard-art" aria-hidden="true"></i>
      <div class="tag">${EVENTS[e.kind].name}<span class="pb"><i></i></span></div></div>`;
  }).join(''));
  // Keep animations running while the event timers change.
  document.querySelectorAll('#events .pb i').forEach((bar,i) => {
    const e = S.events[i];
    bar.style.width = (100 * e.left / e.total) + '%';
  });
  const storm = S.storm;
  box.classList.toggle('storm-warn', storm?.phase === 'warn');
  box.classList.toggle('storm-hit', storm?.phase === 'hit');
  const sec = (n) => Math.ceil(n / S.rate);
  let alert = '';
  if (S.countdown != null) loadLanding();
  if (S.countdown != null) alert = `<b class="count">${sec(S.countdown)}</b>`;
  else if (storm?.phase === 'warn') alert = `<b>Güneş fırtınası</b> O₂ odasına! <b>${sec(storm.left)}</b>`;
  else if (storm) alert = '<b>Güneş fırtınası</b>';
  else if (S.events.length && P?.room !== 'station') alert = `<b>${S.events.map((e) => EVENTS[e.kind].name).join(' · ')}</b> İstasyonda!`;
  setIfChanged('#alert', alert);
  $('#alert').hidden = !alert || !ui.started || ui.ended;

  // Fırtına uyarısı ya da geri sayım açık pencereyi kapatır; herkes koşabilsin.
  const urgent = storm?.phase === 'warn' ? 'storm' : S.countdown != null ? 'count' : '';
  if (urgent && ui.urgent !== urgent) { closeModal(); toggleDrawer(false); }
  ui.urgent = urgent;
  // Fırtınanın bozduğu modülün bulmacası baştan çözülür.
  for (const k of Object.keys(MODULES)) {
    const hit = !!S.modules[k].hit;
    if (hit && !ui.hits[k]) {
      ui.plans[k] = { parts: {}, puzzleOk: false, lines: null };
      if (k === 'life') ui.cache.life = E.newTanks();
      if (k === 'nav') ui.cache.nav = {};
      if (k === 'power') { ui.cache.power = { circuit: newCircuit(), loaded: null }; if (S.circuit) ui.cache.power.circuit.cells = copyCells(S.circuit); }
      toast(MODULES[k].short, 'Fırtınada yeniden bozuldu.');
    }
    ui.hits[k] = hit;
  }
  if (ui.modal?.type === 'event' && !S.events.some((e) => e.id === ui.modal.key)) closeModal();
  if (ui.modal?.type === 'outside' && S.outside[ui.modal.key]) closeModal();
}
// Sığınağa yetişemeyenleri yalnız ev sahibi / tek oyuncu sayar.
function checkStorm() {
  if (!E.stormDue(S)) return;
  const late = Object.values(players).filter((p) => p.room !== 'station' || !inZone(p.isMe ? p : { x: p.tx ?? p.x, y: p.ty ?? p.y }, SHELTER, 6));
  E.resolveStorm(S, late.length);
  if (late.length) toastAll('Sığınağa yetişemedi', late.map(label).join(', '), '');
  else toastAll('Ekip', 'Fırtına atlatıldı.');
  pushState();
}
function renderHUD() {
  if (!S) return;
  renderLong();
  const clock = E.missionClock(S);
  const fraction = Math.max(0, E.remaining(S) / SIM.TOTAL_MIN);
  const hue = 60 * Math.min(1, Math.max(0,(fraction - .17) / .33)) + 80 * Math.max(0,2*fraction - 1);
  const timer = $('#left'), mini = $('#dlg-clock');
  if (timer.textContent !== clock.text) timer.textContent = clock.text;
  timer.style.color = 'hsl(' + hue + ' 96% 68%)';
  timer.parentElement.classList.toggle('urgent',clock.urgent && !ui.paused && !(session.mode==='solo' && ui.modal));
  mini.hidden = !clock.urgent || session.mode==='solo' || !ui.modal;
  if (!mini.hidden && mini.textContent !== clock.text) mini.textContent = clock.text;
  renderProgress(clock);
  if (P?.room === 'depot') paintRacks();
  const depot = $('#t-depot');
  depot.textContent = 'Depo · ' + S.depot.found.length + '/' + Object.keys(STOCK).length;
  depot.className = 'tag ' + (E.depotComplete(S) ? 'fixed' : 'repairing');
  const n = E.nova(S, session.me);
  $('#nova-text').textContent = P?.room === 'depot'
    ? (myBag().length && n.target !== 'depot' ? 'İstasyona dönmek için yukarı yürü.' : 'Simgeli rafa yaklaş, E ile görevi aç.')
    : P?.room === 'outside' && !['outside', 'shelter'].includes(n.target) ? 'İçerisi seni bekliyor. Kapağa dön.'
    : P?.room === 'outside' && n.target === 'outside' && E.outsideLeft(S).length ? 'Kırmızı işaretli arızaları onar.'
    : n.text;

  for (const [k, m] of Object.entries(MODULES)) {
    const st = S.modules[k].status;
    $(`#z-${k}`).className = `zone ${st}`;
    setIfChanged(`#t-${k}`, `${m.short}<span class="sr"> · ${E.statusText(st)}</span>`);
    $(`#t-${k}`).className = `tag ${st}`;
    for (const p of m.fix) showPatch(p, st === 'fixed');
  }
  const rs = S.verified ? 'fixed' : E.allFixed(S) ? 'repairing' : 'broken';
  $('#z-rocket').className = `zone round ${rs}`;
  $('#t-rocket').className = `tag ${rs}`;
  setIfChanged('#t-rocket', `Kapsül<span class="sr"> · ${E.canLaunch(S) ? 'kalkışa hazır' : 'kalkış kilitli'}</span>`);
  showPatch('fix_light', S.verified);
  $('#lights').classList.toggle('on', S.modules.power.status === 'fixed' && S.lines.lights);
  checkFamily();
  checkFails();

  $('#team-chip').hidden = !S.verifying;
  if (S.verifying && !ui.teamOpened && P && !ui.ended) {
    ui.teamOpened = true;
    openTeam();
  }
  if (ui.modal && !['outside', 'event', 'lock'].includes(ui.modal.type)) {
    const sig = ui.modal.type === 'depot' ? depotSignature() :
      ui.modal.type === 'rocket' ? rocketSignature() : JSON.stringify([S.modules,S.circuit,myBag()]);
    if (ui.sig.modal !== sig) { const first = ui.sig.modal == null; ui.sig.modal = sig; if (!first) renderModal(); }
  }
}
function showPatch(id, on) {
  const el = $('#'+id);
  if (on && !el.classList.contains('on')) {
    el.classList.add('on');
    if (!reduced && el.animate) {
      const sweep = [{clipPath:'inset(100% 0 0)'},{clipPath:'inset(0% 0 0)'}];
      el.animate(sweep,850);
      if (id==='fix_leak') $('#landing-arc').animate(sweep,850);
    }
    if (!reduced) {
      const s = document.createElement('div');
      s.className = 'spark';
      s.style.left = `${el.offsetLeft + el.offsetWidth / 2}px`;
      s.style.top = `${el.offsetTop + el.offsetHeight / 2}px`;
      $('#station-map').appendChild(s);
      setTimeout(() => s.remove(), 1300);
    }
  } else if (!on) el.classList.remove('on');
}
function renderAll(force) { if (force && ui) ui.sig = {}; renderHUD(); }

// ================= etkileşim ipucu =================
const promptEl = $('#prompt');
function updatePrompt() {
  const t = !P || ui.modal || overlayOpen() ? null : nearTarget();
  if (!t) { promptEl.hidden = true; return; }
  promptEl.hidden = false;
  promptEl.textContent = t.type === 'depot' ? 'E · ' + STOCK[t.key].label : 'E';
  promptEl.style.left = `${P.x}px`;
  const offset = P.room === 'depot' && P.y < 205 ? 48 : P.room === 'outside' ? -70 : -112;
  promptEl.style.top = `${P.y + offset}px`;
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

// Yalnızca istasyon resmindeki dumanı, çıkış noktası sabit kalacak şekilde dalgalandır.
// Bayrak, istasyon ve final planında aynı konumda görünür.
const flagCanvas = $('#ted-flag');
const flagLogo = document.createElement('img');
let waveFlag;
flagLogo.onload = () => {
  const c = flagCanvas.getContext('2d');
  c.scale(2,2);
  const rect = (x,y,w,h,color) => { c.fillStyle = color; c.fillRect(x,y,w,h); };
  const ink = '#0b1236';
  // Metal ayak ve karo üzerine düşen gölge.
  c.fillStyle = '#0d174b88';
  c.beginPath(); c.ellipse(21,100,18,5,0,0,Math.PI*2); c.fill();
  rect(4,94,24,8,ink);
  rect(6,95,20,5,'#55669c');
  rect(7,95,18,2,'#b8caff');
  rect(10,90,12,6,ink);
  rect(12,91,8,4,'#8397cb');
  rect(13,6,6,86,ink);
  rect(14,6,3,86,'#7c92c4');
  rect(14,6,1,86,'#dfedff');
  rect(12,3,8,7,ink);
  rect(13,4,6,5,'#df852f');
  rect(14,4,4,3,'#ffe68b');

  // Küçük ölçekte okunabilmesi için logonun yuvarlak amblemini kullan.
  const cloth = document.createElement('canvas');
  cloth.width = 136; cloth.height = 86;
  const fabric = cloth.getContext('2d');
  fabric.fillStyle = '#292e6f';
  fabric.fillRect(0,0,136,86);
  fabric.drawImage(flagLogo,0,0,flagLogo.naturalHeight,flagLogo.naturalHeight,36,11,64,64);
  // Dalga direğe bağlı kenardan serbest uca ilerler.
  let lastFrame = -1;
  waveFlag = t => {
    const frame = Math.floor(t * 30);
    if (frame === lastFrame) return;
    lastFrame = frame;
    c.clearRect(19, 10, 71, 70);
    const wind = 3.4*t + 0.35*Math.sin(t*1.6);
    for (let x=0; x<68; x++) {
      const u = x/67;
      const phase = x*.105 - wind;
      const ripple = 4.6*Math.sin(phase) + 1.1*u*Math.sin(phase*2.2 + .7);
      const y = 16 + Math.round(2*u*(2.5 + ripple))/2;
      rect(19+x,y-1,1,46,ink);
      c.drawImage(cloth,x*2,0,2,86,19+x,y,1,43);
      const light = Math.cos(phase);
      c.globalAlpha = Math.abs(light)*(.1+.15*u);
      rect(19+x,y,1,43,light>0 ? '#9ccaff' : '#020520');
      c.globalAlpha = 1;
      rect(19+x,y,1,1,'#92aff5');
      rect(19+x,y+42,1,1,'#141945');
    }
    for (const y of [17,55]) rect(13,y,7,2,'#ffca69');
  };
  waveFlag(0);
};
flagLogo.src = 'assets/tedu.svg';
const station = $('#stage .bg');
const vapor = $('#vapor').getContext('2d');
let shipTime = 0;
function animateVapor(t) {
  if (!station.naturalWidth) return;
  vapor.clearRect(0, 0, 200, 168);
  vapor.imageSmoothingEnabled = false;
  // Burun dumanı yukarı, boru kaçağı sola ilerler. Onarım katmanları bu tuvalin üstünde.
  if (S.modules.nav.status !== 'fixed') {
    for (let y = 16; y < 84; y++) {
      const x = y < 46 ? 970 : y < 63 ? 962 : 954;
      const width = (y < 46 ? 1001 : y < 63 ? 993 : 989) - x;
      // Yıldızın ışığını ve roketin kenarını örnekleme.
      const sway = Math.min(1, (84 - y) / 42);
      const dx = Math.round(sway * (3 * Math.sin(y * .14 + t * 4) - 1));
      vapor.drawImage(station, x - dx, y, width + Math.min(0, dx), 1, x - 810, y, width + Math.min(0, dx), 1);
    }
  }
  if (S.modules.life.status !== 'fixed') {
    for (let x = 820; x < 873; x++) {
      const h = x < 849 ? 44 : x < 856 ? 45 : x < 865 ? 42 : 43;
      const dy = Math.round(4 * (873 - x) / 53 * Math.sin(x * .18 + t * 6));
      vapor.drawImage(station, x, 106 - dy, 1, h, x - 810, 106, 1, h);
    }
  }
}
function shipEffects(dt) {
  if (!ui.paused) shipTime += dt;
  waveFlag?.(shipTime);
  animateVapor(shipTime);
}

// ================= final =================
let endAnim = 0;
function showEnd(win) {
  ui.ended = true;
  const tasks = E.missionTasks(S);
  const done = tasks.filter(task => task.done).length;
  const watch = replay.hasClips() ? '<button id="watch-again" class="ghost-btn">Tekrarı izle</button>' : '';
  const again = session.mode === 'client' ? '' : `<button class="primary" id="again">${win ? 'Yeniden oyna' : 'Yeniden dene'}</button>`;
  $('#end-body').classList.toggle('lost', !win);
  $('#end-body').innerHTML = win ? `
    <h2>Mürettebat Noel sabahı evde!</h2>
    <div class="stats"><b>${E.missionClock(S).text}</b><span>Kalan süre</span></div>
    <div class="actions">${again}${watch}</div>` : `
    <h2>Görev başarısız</h2>
    <label class="lost-progress">Görev ilerlemesi <b>${done}/${tasks.length}</b>
      <progress value="${done}" max="${tasks.length}"></progress>
    </label>
    <div class="actions">${again}${watch}</div>`;
  $('#end').hidden = false;
  const result = () => {
    cancelAnimationFrame(endAnim);
    $('#epilogue').hidden = true;
    $('#film-skip').onclick = null;
    $('#end-body').hidden = false;
    $('#end-sky').hidden = false;
    const btn = $('#again');
    if (btn) { btn.onclick = () => $('#btn-reset').click(); btn.focus(); }
    runSky(win);
  };
  function watchReplay() {
    cancelAnimationFrame(endAnim);
    $('#epilogue').hidden = $('#end-body').hidden = $('#end-sky').hidden = true;
    $('#film-skip').onclick = null;
    replay.start(session.name, result);
  }
  $('#watch-again')?.addEventListener('click',watchReplay);
  playEpilogue(watchReplay, win);
}
// Kapsül Dünya'ya varır: herkes paraşütle iner, sonra eve koşar. Konumlar öbür bilgisayarlarla paylaşılır.
function playReturn(result) {
  $('#end-body').hidden = $('#end-sky').hidden = true;
  $('#landing').hidden = false;
  const crew = Object.values(players).sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
  const me = newLander(Math.max(0, crew.indexOf(P)), crew.length || 1);
  const share = () => Object.assign(P, { room: me.chute ? 'drop' : me.room, x: me.x, y: me.y, face: me.face, moving: me.moving, dist: me.dist });
  share();
  landing = playLanding({
    canvas: $('#landing-view'), me, reduced, footstep, onDone: () => {
      share();
      landing = null;
      $('#landing').hidden = true;
      $('#landing-skip').onclick = null;
      result();
    },
    team() {
      share();
      return Object.values(players).map((p) => ({ me: p.isMe, room: p.room, x: p.x, y: p.y, face: p.face, moving: p.moving, dist: p.dist,
        vx: p.isMe ? me.vx : 0, hurt: p.isMe ? me.hurt : 0, hue: CREW[p.role].hue, color: CREW[p.role].color, name: label(p), pet: p.pet?.art }))
        .sort((a, b) => a.me - b.me);
    },
  });
  $('#landing-skip').onclick = landing.skip;
}
const filmArt = {
  flag: flagCanvas,
  station, vapor: $('#vapor'), patches: document.querySelectorAll('.patch'),
  crew: document.createElement('img'), family: document.createElement('img'),
  reunion: document.createElement('img'), hues: [],
};
filmArt.crew.src = 'assets/astronaut_walk.png';
filmArt.family.src = 'assets/family.png';
filmArt.reunion.src = 'assets/reunion.png';
function playEpilogue(result, win) {
  $('#epilogue').setAttribute('aria-label', win ? 'Noel sabahı' : 'Yılbaşı gecesi');
  filmArt.hues = ROLE_ORDER.filter(role => Object.values(players).some(p => p.role === role))
    .map(role => CREW[role].hue);
  $('#end-body').hidden = $('#end-sky').hidden = true;
  $('#epilogue').hidden = false;
  const skip = $('#film-skip'), film = $('#film');
  const ctx = film.getContext('2d');
  let start = performance.now();
  let landed = false;
  function descend() {
    cancelAnimationFrame(endAnim);
    skip.onclick = null;
    $('#epilogue').hidden = true;
    playReturn(() => {
      landed = true;
      start = performance.now() - (treeDuration + 4.5) * 1000;
      $('#epilogue').hidden = false;
      skip.onclick = result;
      skip.focus();
      endAnim = requestAnimationFrame(frame);
    });
  }
  if (win) loadLanding();
  skip.onclick = win ? descend : result;
  skip.focus();
  const shots = win ? [
    ['24 Aralık 2026 · Aurora-26', 'Mürettebat onarılan kapsüle doğru yürüyor.', '“Aurora-26, kalkış izni verildi. İyi yolculuklar!”'],
    ['25 Aralık 2026 · Dünya', 'Mira ve babası eve dönen astronota sarılıyor.', '“Anne! Tam zamanında geldin!”'],
    ['25 Aralık 2026 · Ev', 'Aile Noel ağacının yanında kucaklaşırken pencerede havai fişekler parlıyor.', '“Sana da kurabiye sakladık. Mutlu Noeller!”'],
  ] : [
    ['31 Aralık 2026 · Aurora-26', 'Mürettebat istasyonda kalan kapsülün yanında.', 'Kapsül kalkamadı. Mürettebat yılbaşını aileleriyle geçiremedi.'],
    ['1 Ocak 2027 · Dünya', 'Babası, ağlayan Mira’yı boş sandalyenin yanında teselli ediyor.', 'Saat gece yarısını vurdu. Mira, annesinin sandalyesine baktı.'],
    ['1 Ocak 2027 · Dünya', 'Mira oyuncak astronotuna sarılırken dışarıda havai fişekler patlıyor.', '“Anne, kurabiyelerini sakladım. Keşke burada olsaydın.”'],
  ];
  // Kalkış son görevdir. Depoda olan ekip üyeleri de yıldızın yerleşmesini görür.
  const treeDuration = win ? 2.6 : 0;
  if (win) {
    tree.set(6, true);
    tree.set(7);
    $('#film-place').textContent = shots[0][0];
    $('#film-caption').textContent = 'Tüm görevler tamamlandı. Yıldız da yerini buldu!';
    film.setAttribute('aria-label','İstasyondaki yılbaşı ağacının tepesinde altın bir yıldız parlıyor.');
  }
  let lastShot = -1, lastDraw = -100, previous = 0;
  function frame(now) {
    const elapsed = (now - start) / 1000;
    const t = elapsed - treeDuration;
    if (t < 0) {
      tree.tick(elapsed - previous);
      previous = elapsed;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#060b22';
      ctx.fillRect(0,0,800,450);
      if (station.naturalWidth) ctx.drawImage(station,0,0,320,180,0,0,800,450);
      ctx.drawImage(treeCanvas,95,0,400,450);
      ctx.globalAlpha = Math.max(0,1-elapsed*5,1+t*3);
      ctx.fillRect(0,0,800,450);
      ctx.restore();
      endAnim = requestAnimationFrame(frame);
      return;
    }
    if (win && !landed && t >= 4.5) { descend(); return; }
    if (t >= epilogueDuration(win)) { result(); return; }
    const shot = t < 4.5 ? 0 : t < 8 ? 1 : 2;
    if (shot !== lastShot) {
      const [place, alt, text] = shots[shot];
      $('#film-place').textContent = place;
      film.setAttribute('aria-label', win && shot === 2 ? alt + ' Masada Noel kurabiyeleri var. Baba içinden “' + fatherThought + '” diye geçiriyor.' : alt);
      $('#film-caption').textContent = text;
    }
    if (shot !== lastShot || (!reduced && now - lastDraw >= 40)) {
      if (t < 4.5 && !reduced) {
        waveFlag?.(shipTime + t);
        if (!win) animateVapor(shipTime + t);
      }
      drawEpilogue(ctx, reduced ? [2, 6.2, 8.8][shot] : t, filmArt, win);
      lastDraw = now;
    }
    lastShot = shot;
    endAnim = requestAnimationFrame(frame);
  }
  endAnim = requestAnimationFrame(frame);
}
function runSky(win) {
  const cv = $('#end-sky'), ctx = cv.getContext('2d');
  const stars = Array.from({ length: 160 }, () => [Math.random(), Math.random(), Math.random() * 1.4 + 0.3]);
  const sn = Array.from({ length: 90 }, () => [Math.random(), Math.random(), 0.5 + Math.random() * 2]);
  const earth = document.createElement('canvas');
  if (!win) {
    earth.width = earth.height = 256;
    paintEarth(earth.getContext('2d'));
  }
  const village = new Image();
  if (win) village.src = 'assets/land_sky.jpg';
  const t0 = performance.now();
  const loop = (now) => {
    const W = (cv.width = cv.clientWidth), H = (cv.height = cv.clientHeight);
    const t = (now - t0) / 1000;
    ctx.fillStyle = '#030617'; ctx.fillRect(0, 0, W, H);
    for (const [x, y, r] of stars) { ctx.fillStyle = `rgba(255,255,255,${0.4 + 0.4 * Math.sin(t * 2 + x * 40)})`; ctx.fillRect(x * W, y * H, r, r); }
    if (!win) {
      const wide = W >= 760;
      const size = wide ? Math.min(W * .52, H * .94) : Math.min(W * .88, H * .53);
      const x = W * (wide ? .26 : .5), y = H * (wide ? .5 : .28);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(earth, Math.round(x-size/2), Math.round(y-size/2), size, size);
    } else {
      // köyün üstüne yağan kar
      const iw = village.naturalWidth, ih = village.naturalHeight, k = Math.max(W / iw, H / ih);
      ctx.imageSmoothingEnabled = false;
      if (iw) ctx.drawImage(village, (W - iw * k) / 2, H - ih * k, iw * k, ih * k);
      ctx.fillStyle = '#ffffffcc';
      for (const s of sn) { s[1] += s[2] * 0.0015; if (s[1] > 1) s[1] = 0; ctx.beginPath(); ctx.arc(s[0] * W + Math.sin(t + s[2] * 5) * 8, s[1] * H, s[2], 0, 6.283); ctx.fill(); }
    }
    if (!reduced || (win && !village.complete)) endAnim = requestAnimationFrame(loop);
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
    S.crew = Object.keys(players).length;
    if (!ui.paused && !(session.mode === 'solo' && ui.modal)) {
      E.advance(S, dt * S.rate * (ui.fast ? SIM.FAST : 1));
    }
    checkStorm();
  }
  if (P && !ui.modal && !ui.paused && !overlayOpen()) {
    const { room, y } = P;
    const stride = Math.floor(P.dist / (4 * STEP_PX));
    stepPlayer(P, keys, dt);
    if (room !== "outside" && room === P.room && Math.floor(P.dist / (4 * STEP_PX)) > stride) footstep(room);
    if (room !== P.room) showRoom(y);
  }
  const crew = Object.values(players);
  for (const p of crew) {
    if (!p.isMe && p.tx != null) {
      const k = Math.min(1, dt * 12);
      p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k;
    }
    p.el.hidden = p.room !== P?.room || LANDING_ROOMS.includes(p.room);
    if (p.hose && (p.el.hidden || p.room !== 'outside')) dropHose(p);
    if (!p.el.hidden) drawWalker(p, dt);
    follow(p, crew, dt, now, reduced);
  }
  updatePrompt();
  if (ui.modal && !ui.ended) replay.sample(now);
  // Depoda veya bir bulmacadayken tamamlanan işler dönüşte görünür.
  if (ui.started && !ui.ended && !ui.paused && !ui.modal && !overlayOpen() && P?.room === 'station') {
    tree.tick(dt);
  }
  if (P && P.room !== 'station') snowCtx.clearRect(0, 0, MAP_W, MAP_H);
  else snow(dt);
  if (ui.started && !ui.ended && !reduced && P?.room === 'station') shipEffects(dt);
  hudT += dt;
  if (hudT > 0.12) { hudT = 0; renderHUD(); }
  if ((S.failed || S.launched) && !ui.ended && session.mode !== 'client') { closeModal(); showEnd(!!S.launched); pushState(); }
  requestAnimationFrame(frame);
}

detect();
newGame();
fit();
renderAll(true);
requestAnimationFrame(frame);

// geliştirici kancası: konsolda __aurora() ile durumu inceleyin
window.__aurora = () => ({ S, P, ui, session, players });
