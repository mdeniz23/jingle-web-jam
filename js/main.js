// Aurora-26: arayüz, oyun döngüsü ve etkileşimler.
import { SIM, BOTS, STOCK, MODULES, ROCKET, CREW, SCAN, RECHARGE, RATES } from './data.js';
import * as E from './engine.js';
import { MAP_W, MAP_H, findPath, createPlayer, stepPlayer } from './world.js';
import { powerPuzzle, pipePuzzle, calibPuzzle, newPipes, newCircuit, copyCells } from './puzzles.js';

const $ = (s, r = document) => r.querySelector(s);
const PATCHES = {
  fix_nose: { x: 940, y: 0 }, fix_fin: { x: 958, y: 186 }, fix_leak: { x: 818, y: 102 },
  fix_hatch: { x: 922, y: 189 }, fix_light: { x: 974, y: 168 },
};
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

let S, P, ui;
function newGame() {
  S = E.createState();
  P = createPlayer();
  ui = {
    started: ui?.started ?? false, paused: false, fast: false, modal: null, ff: 0, ffDone: null, ended: false,
    pendingOpen: null, plans: {}, cache: {
      power: { circuit: newCircuit(), installed: null }, // installed: istasyonda çalışan devre
      life: { tiles: newPipes() },
      nav: { calib: { pitch: 0, yaw: 0, roll: 0 } },
    },
    shown: new Set(), sig: {},
  };
  for (const k of Object.keys(MODULES)) ui.plans[k] = { bot: null, parts: {}, puzzleOk: false, lines: null };
  E.log(S, 'Aurora-26: güç, yaşam destek ve yönelim arızası. Otomatik kalkış izni kilitlendi.', 'crit');
  document.querySelectorAll('.patch').forEach((p) => p.classList.remove('on'));
  $('#end').hidden = true;
  closeModal();
  setBtn('#btn-pause', false); setBtn('#btn-fast', false);
  $('#pause-veil').hidden = true;
}

// ---------------- sahne kurulumu ----------------
const stage = $('#stage'), box = $('#stage-box');
let scale = 1;
function fit() {
  const w = box.parentElement.clientWidth;
  const maxH = Math.max(320, innerHeight - (innerWidth > 1100 ? 170 : 120));
  scale = Math.min(w / MAP_W, maxH / MAP_H);
  box.style.width = `${MAP_W * scale}px`;
  box.style.height = `${MAP_H * scale}px`;
  stage.style.transform = `scale(${scale})`;
}
new ResizeObserver(fit).observe(box.parentElement);
addEventListener('resize', fit);

$('#patches').innerHTML = Object.entries(PATCHES)
  .map(([k, p]) => `<img class="patch" id="${k}" src="assets/${k}.png" style="left:${p.x}px;top:${p.y}px" alt="">`).join('');

// bölgeler ve etiketler
const zoneHtml = Object.entries(MODULES).map(([k, m]) =>
  `<div class="zone" id="z-${k}" style="left:${m.zone.x}px;top:${m.zone.y}px;width:${m.zone.w}px;height:${m.zone.h}px"></div>
   <div class="tag" id="t-${k}" style="left:${m.label.x}px;top:${m.label.y}px"></div>`).join('');
const rz = ROCKET.zone;
$('#zones').innerHTML = zoneHtml +
  `<div class="zone round" id="z-rocket" style="left:${rz.cx - rz.r}px;top:${rz.cy - rz.r}px;width:${rz.r * 2}px;height:${rz.r * 2}px"></div>
   <div class="tag" id="t-rocket" style="left:${ROCKET.label.x}px;top:${ROCKET.label.y - 40}px"></div>`;

// Noel ışıkları (iletişim yerine ışık hattı seçilirse yanar)
{
  const cols = ['#ff4d5e', '#ffd257', '#3ee08f', '#5fd4ff'];
  const runs = [[48, 188, 300, 188], [770, 338, 1112, 338], [352, 252, 742, 252]];
  let html = '', n = 0;
  for (const [x1, y1, x2] of runs)
    for (let x = x1; x <= x2; x += 22, n++)
      html += `<i style="left:${x}px;top:${y1 + (n % 2) * 4}px;color:${cols[n % 4]};animation-delay:${(n % 3) * 0.4}s"></i>`;
  $('#lights').innerHTML = html;
}

$('#bots').innerHTML = Object.entries(BOTS)
  .map(([k, b]) => `<div class="bot" id="b-${k}" style="--c:${b.color};left:${b.dock.x}px;top:${b.dock.y}px"><div class="core"></div><b>${k}</b></div>`).join('');

// ---------------- giriş ----------------
const keys = { up: false, down: false, left: false, right: false };
const KEYMAP = { ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down', ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' };
addEventListener('keydown', (e) => {
  if (!ui.started) return;
  if (e.key === 'Escape') { closeModal(); return; }
  if (ui.modal || !$('#end').hidden) return;
  if (KEYMAP[e.key]) { keys[KEYMAP[e.key]] = true; e.preventDefault(); return; }
  const typing = /^(BUTTON|INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '');
  if (e.key === 'e' || e.key === 'E' || (!typing && (e.key === 'Enter' || e.key === ' '))) {
    const t = nearTarget();
    if (t) { e.preventDefault(); openTarget(t); }
  }
  if (e.key === 'p' || e.key === 'P') togglePause();
  if (e.key === 'f' || e.key === 'F') toggleFast();
});
addEventListener('keyup', (e) => { if (KEYMAP[e.key]) keys[KEYMAP[e.key]] = false; });
addEventListener('blur', () => Object.keys(keys).forEach((k) => (keys[k] = false)));

stage.addEventListener('click', (e) => {
  if (!ui.started || ui.modal) return;
  const r = stage.getBoundingClientRect();
  const pt = { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  const target = targetAt(pt);
  let dest = pt;
  if (target?.type === 'mod') { const z = MODULES[target.key].zone; dest = { x: z.x + z.w / 2, y: z.y + z.h - 12 }; }
  if (target?.type === 'rocket') dest = { x: rz.cx, y: rz.cy + rz.r - 14 };
  if (target?.type === 'crew') { const c = CREW[target.key].pos; dest = { x: c.x + 34, y: c.y }; }
  P.path = findPath(P, dest);
  ui.pendingOpen = target;
});

const setBtn = (sel, on) => $(sel).setAttribute('aria-pressed', String(on));
function togglePause() { ui.paused = !ui.paused; setBtn('#btn-pause', ui.paused); $('#pause-veil').hidden = !ui.paused; }
function toggleFast() { ui.fast = !ui.fast; setBtn('#btn-fast', ui.fast); }
$('#btn-pause').onclick = togglePause;
$('#btn-fast').onclick = toggleFast;
$('#btn-reset').onclick = () => { newGame(); renderAll(true); };
$('#btn-start').onclick = () => { ui.started = true; $('#intro').classList.remove('show'); $('#intro').hidden = true; stage.focus?.(); };
$('#dlg-close').onclick = closeModal;
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
$('#nova-go').onclick = () => { const n = E.nova(S); if (n.target) openTarget(n.target === 'rocket' ? { type: 'rocket' } : { type: 'mod', key: n.target }); };

// ---------------- hedefler ----------------
const inZone = (p, z, pad = 0) => p.x >= z.x - pad && p.x <= z.x + z.w + pad && p.y >= z.y - pad && p.y <= z.y + z.h + pad;
function targetAt(pt) {
  for (const [k, c] of Object.entries(CREW)) if (c.pos && Math.hypot(pt.x - c.pos.x, pt.y - (c.pos.y - 30)) < 34) return { type: 'crew', key: k };
  for (const [k, m] of Object.entries(MODULES)) if (inZone(pt, m.zone)) return { type: 'mod', key: k };
  if (Math.hypot(pt.x - rz.cx, pt.y - rz.cy) < rz.r) return { type: 'rocket' };
  return null;
}
function inRange(t) {
  if (t.type === 'crew') { const c = CREW[t.key].pos; return Math.hypot(P.x - c.x, P.y - c.y) < 56; }
  if (t.type === 'mod') return inZone(P, MODULES[t.key].zone, 18);
  return Math.hypot(P.x - rz.cx, P.y - rz.cy) < rz.r + 30;
}
function nearTarget() {
  const all = [...Object.keys(CREW).filter((k) => CREW[k].pos).map((key) => ({ type: 'crew', key })),
    ...Object.keys(MODULES).map((key) => ({ type: 'mod', key })), { type: 'rocket' }];
  return all.find(inRange) || null;
}
function openTarget(t) {
  P.path = []; ui.pendingOpen = null;
  if (t.type === 'mod') openModule(t.key);
  else if (t.type === 'crew') openCrew(t.key);
  else openRocket();
}

// ---------------- modal ----------------
function openModal(type, key) {
  ui.modal = { type, key };
  Object.keys(keys).forEach((k) => (keys[k] = false));
  $('#modal').hidden = false;
  renderModal();
  $('#dlg-close').focus();
}
function closeModal() {
  if (!ui?.modal) { $('#modal').hidden = true; return; }
  ui.modal = null;
  $('#modal').hidden = true;
}
function renderModal() {
  if (!ui.modal) return;
  const { type, key } = ui.modal;
  if (type === 'mod') renderModule(key);
  if (type === 'crew') renderCrew(key);
  if (type === 'rocket') renderRocket();
}
const body = $('#dlg-body');

function fastForward(min, done) { ui.ff = min; ui.ffDone = done; }

// ---------- modül penceresi ----------
function openModule(k) { openModal('mod', k); }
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
        : `<p class="note">Kayıtlardan kök nedeni kendiniz çıkarabilir ya da SCOUT ile tarayabilirsiniz.</p>
           <div class="actions"><button class="ghost-btn" id="do-scan" ${scanChk.ok ? '' : 'disabled'}>SCOUT ile tara · ${SCAN.minutes} dk · ${SCAN.battery} birim</button></div>
           ${scanChk.ok ? '' : `<ul class="errs">${scanChk.errors.map((x) => `<li>${x}</li>`).join('')}</ul>`}`}
    </div>`;

  let planHtml;
  if (st.status === 'repairing' && busyBot) {
    const t = busyBot[1].task;
    planHtml = `<div><h3>Onarım sürüyor</h3>
      <p>${busyBot[0]} çalışıyor: <b>${Math.ceil(t.left)} dk</b> kaldı (toplam ${t.total} dk).</p>
      <p class="note">Bekleme süresinde diğer modüllere geçebilir veya zamanı hızlandırabilirsiniz.</p></div>`;
  } else if (st.status === 'fixed') {
    planHtml = `<div><h3>Onarıldı</h3>
      <p>${k === 'power' ? 'Devreyi yeniden döşeyebilirsiniz (5 dk): örneğin iletişim yerine Noel ışıkları.' : 'Bu sistem nominal çalışıyor.'}</p>
      ${k === 'power' ? `<div id="pz"></div><div class="actions"><button class="primary" id="apply-lines">Yapılandırmayı uygula · 5 dk</button></div>` : ''}</div>`;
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
    ? `<div class="solo">${planHtml}</div>`
    : `<div class="cols">${diag}${planHtml}</div>`);

  $('#do-scan')?.addEventListener('click', () => {
    const r = E.scan(S, k);
    if (!r.ok) return;
    moveBot('SCOUT', zoneCenter(k));
    body.querySelector('#do-scan').textContent = 'SCOUT tarıyor…';
    body.querySelector('#do-scan').disabled = true;
    fastForward(SCAN.minutes, () => { renderModal(); });
  });

  // bulmaca
  const pz = $('#pz');
  if (pz) {
    const onChange = (ok, data) => { plan.puzzleOk = ok; if (data.lines) plan.lines = data.lines; updateSummary(k); const ap = $('#apply-lines'); if (ap) ap.disabled = !ok; };
    if (m.puzzle === 'power') {
      const pw = ui.cache.power;
      if (st.status === 'fixed') pw.circuit.cells = copyCells(pw.installed);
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
    if (E.checkLines(plan.lines).length) return;
    S.lines = { ...plan.lines };
    ui.cache.power.installed = copyCells(ui.cache.power.circuit.cells);
    E.log(S, 'Güç hattı yapılandırması güncellendi.');
    fastForward(5, () => renderModal());
  });
  updateSummary(k);
}

function updateSummary(k) {
  const el = $('#sum');
  if (!el) return;
  const m = MODULES[k], plan = ui.plans[k];
  const chk = E.checkRepair(S, k, { ...plan, lines: plan.lines || S.lines });
  const parts = Object.keys(plan.parts).filter((p) => plan.parts[p]).map((p) => STOCK[p].label).join(', ') || 'seçilmedi';
  const end = E.utc(S.t + m.minutes);
  const start = () => {
    const r = E.startRepair(S, k, { ...plan, lines: plan.lines || S.lines });
    if (!r.ok) return;
    if (k === 'power') ui.cache.power.installed = copyCells(ui.cache.power.circuit.cells);
    moveBot(plan.bot, zoneCenter(k));
    ui.plans[k] = { bot: null, parts: {}, puzzleOk: plan.puzzleOk, lines: plan.lines };
    closeModal();
    renderAll(true);
  };
  if (m.auto) {
    // bulmacanın kendi uyarısı kartın altında yazıyor; burada yalnızca diğer engeller gösterilir
    const other = chk.errors.filter((x) => !E.checkLines(plan.lines || S.lines).includes(x));
    el.innerHTML = `
      ${other.length ? `<ul class="errs">${other.map((x) => `<li>${x}</li>`).join('')}</ul>` : ''}
      <div class="actions"><button class="primary" id="go" ${chk.ok ? '' : 'disabled'}>Görevi başlat</button>
      <span class="note">${plan.bot} onarır · ${m.minutes} dk</span></div>`;
    $('#go').onclick = start;
    return;
  }
  el.innerHTML = `
    <div class="row"><span>Süre <b>${m.minutes} dk</b></span><span>Batarya <b>${m.battery} birim</b></span><span>Parçalar <b>${parts}</b></span><span>Bitiş <b>${end} UTC</b></span></div>
    ${chk.errors.length ? `<ul class="errs">${chk.errors.map((x) => `<li>${x}</li>`).join('')}</ul>` : ''}
    ${chk.warnings.length ? `<ul class="warns">${chk.warnings.map((x) => `<li>${x}</li>`).join('')}</ul>` : ''}
    <div class="actions"><button class="primary" id="go" ${chk.ok ? '' : 'disabled'}>Görevi başlat</button>
    <span class="note">${chk.ok ? 'Plan geçerli. Onay sizde.' : 'Plan henüz geçerli değil.'}</span></div>`;
  $('#go').onclick = start;
}

// ---------- mürettebat ----------
function openCrew(k) { openModal('crew', k); }
function renderCrew(k) {
  const c = CREW[k];
  const mk = Object.entries(MODULES).find(([, m]) => m.crew === k)[0];
  const fixed = S.modules[mk].status === 'fixed';
  const comms = S.modules.power.status === 'fixed' && S.lines.comms;
  let fam;
  if (comms && fixed) fam = `<div class="family"><b>Dünya'dan mesaj</b>${c.family}</div>`;
  else if (!comms) fam = `<p class="note">İletişim hattı kapalı: aile mesajları alınamıyor. Güç onarıldıktan sonra iletişim hattını açabilirsiniz.</p>`;
  else fam = `<p class="note">Bir mesaj bekleniyor… ${c.name}, ${MODULES[mk].short} onarılınca rahatlayıp okuyacak.</p>`;
  body.innerHTML = `<div class="crew"><h2 id="dlg-title">${c.name}</h2><p class="sub">${c.role}</p>
    <p>“${fixed ? 'Sistem toparlandı, sağ ol komutanım. Kapsülde görüşürüz!' : c.hint}”</p>${fam}</div>`;
}

// ---------- kapsül ----------
function openRocket() { openModal('rocket'); }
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
      ${vchk.ok || S.verified ? '' : `<ul class="errs">${vchk.errors.map((x) => `<li>${x}</li>`).join('')}</ul>`}
      <h3>Kalkış</h3>
      <p>${ok ? `Şimdi kalkarsanız varış <b>${E.utc(S.t + SIM.TRAVEL_MIN)} UTC</b>.` : 'Tüm koşullar yeşil olunca kalkış izni açılır.'}</p>
      <div class="actions"><button class="primary go" id="do-launch" ${ok ? '' : 'disabled'}>Kalkış iznini ver</button></div>
    </div></div>`;
  $('#do-verify').onclick = () => {
    if (!E.verify(S).ok) return;
    moveBot('SCOUT', { x: rz.cx + 70, y: rz.cy + 60 });
    renderRocket();
  };
  $('#do-launch').onclick = () => { if (E.launch(S)) { closeModal(); showEnd(true); } };
}

// ---------------- botlar ----------------
const zoneCenter = (k) => { const z = MODULES[k].zone; return { x: z.x + z.w / 2, y: z.y + z.h / 2 }; };
function moveBot(k, p) { const el = $(`#b-${k}`); el.style.left = `${p.x}px`; el.style.top = `${p.y}px`; }
function syncBots() {
  for (const [k, b] of Object.entries(S.bots)) {
    const el = $(`#b-${k}`);
    const t = b.task;
    el.classList.toggle('work', !!t);
    if ((!t && !(ui.ff > 0 && k === 'SCOUT')) || t?.kind === 'recharge') { el.style.left = `${BOTS[k].dock.x}px`; el.style.top = `${BOTS[k].dock.y}px`; }
    else if (t && t.kind === 'repair') {
      const c = zoneCenter(t.target); const off = { SPARK: -26, PATCH: 0, SCOUT: 26 }[k];
      el.style.left = `${c.x + off}px`; el.style.top = `${c.y - 10}px`;
    }
  }
}

// ---------------- HUD ve yan panel ----------------
function setIfChanged(id, html) {
  if (ui.sig[id] === html) return;
  ui.sig[id] = html;
  $(id).innerHTML = html;
}
function meter(id, val, rate, label) {
  const el = $(id);
  el.querySelector('i').style.width = `${Math.max(0, Math.min(100, val))}%`;
  el.querySelector('b').textContent = `%${val.toFixed(val < 10 ? 1 : 0)}`;
  el.querySelector('small').textContent = label;
  el.classList.toggle('crit', val < 20);
  el.classList.toggle('warn', val >= 20 && val < 40);
}
function renderHUD() {
  $('#utc').textContent = E.utc(S.t);
  const left = E.remaining(S);
  $('#left').textContent = E.hm(left);
  $('#left').classList.toggle('warn', left < 60);
  const o2r = E.o2Rate(S), enr = E.energyRate(S);
  meter('#m-o2', S.o2, o2r, S.modules.life.status === 'fixed' ? `−${o2r.toFixed(2)}%/dk · stabil` : `−${o2r.toFixed(2)}%/dk · tükenme ~${E.utc(S.t + S.o2 / o2r)} UTC`);
  meter('#m-en', S.energy, enr, enr > 0 ? `yedek batarya · tükenme ~${E.utc(S.t + S.energy / enr)} UTC` : 'güneş panelleri şarj ediyor');
  const capNote = S.modules.power.status !== 'fixed' ? 'güç bekleniyor' : !S.lines.capsule ? 'kapsül hattı kapalı!' : S.capsule >= 100 ? 'dolu' : `+${RATES.capsuleCharge}%/dk`;
  meter('#m-cap', S.capsule, 0, capNote);
  $('#m-cap').classList.toggle('crit', S.capsule < 100 && S.modules.power.status === 'fixed' && !S.lines.capsule);

  const n = E.nova(S);
  $('#nova-text').textContent = n.text;
  $('#nova-go').hidden = !n.target;
  $('#nova-go').textContent = n.target === 'rocket' ? 'Kapsülü aç' : `${n.target ? MODULES[n.target].short : ''} modülünü aç`;

  setIfChanged('#mod-list', Object.entries(MODULES).map(([k, m]) => {
    const st = S.modules[k];
    const b = Object.entries(S.bots).find(([, x]) => x.task && x.task.target === k);
    const sub = st.status === 'repairing' && b ? `${b[0]} çalışıyor · ${Math.ceil(b[1].task.left)} dk` :
      st.status === 'fixed' ? 'nominal' : m.deps.some((d) => S.modules[d].status !== 'fixed') ? `${m.deps.map((d) => MODULES[d].short).join(', ')} onarımını bekliyor` : (m.auto ? 'onarım bekliyor' : st.scanned ? 'teşhis edildi' : 'teşhis bekliyor');
    return `<li><span>${m.name}</span><span class="pill ${st.status}">${E.statusText(st.status)}</span><small>${sub}</small></li>`;
  }).join(''));

  const botHtml = Object.entries(BOTS).map(([k, b]) => {
    const s = S.bots[k];
    const t = s.task;
    const what = !t ? 'boşta' : t.kind === 'recharge' ? `şarjda · ${Math.ceil(t.left)} dk` : t.kind === 'verify' ? `doğrulama · ${Math.ceil(t.left)} dk` : `${MODULES[t.target].short} · ${Math.ceil(t.left)} dk`;
    const rc = E.checkRecharge(S, k);
    return `<li style="--c:${b.color}"><span class="dot"></span><b>${k}</b><div class="bb"><i style="width:${(s.battery / b.max) * 100}%"></i></div>
      <button data-rc="${k}" ${rc.ok ? '' : 'disabled'} title="+${RECHARGE.battery} birim, −%${RECHARGE.energy} enerji, ${RECHARGE.minutes} dk">Şarj</button>
      <small>${Math.floor(s.battery)}/${b.max} · ${what}</small></li>`;
  }).join('');
  if (ui.sig.bots !== botHtml) {
    ui.sig.bots = botHtml;
    $('#bot-list').innerHTML = botHtml;
    $('#bot-list').querySelectorAll('[data-rc]').forEach((b) => (b.onclick = () => { E.recharge(S, b.dataset.rc); renderHUD(); }));
  }
  setIfChanged('#stock', Object.entries(STOCK).map(([k, p]) => `<span class="${S.stock[k] ? '' : 'zero'}">${p.label} × ${S.stock[k]}</span>`).join(''));
  setIfChanged('#checks', E.launchChecks(S).map((c) => `<li class="${c.ok ? 'ok' : ''}"><span>${c.label}</span><em>${c.detail}</em></li>`).join(''));
  setIfChanged('#log', S.log.slice(0, 30).map((l) => `<li class="${l.level}"><time>${E.utc(l.t)}</time>${l.text}</li>`).join(''));

  // harita: bölgeler, etiketler, kapsül katmanları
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
  if (ui.modal && ui.modal.type === 'rocket') {
    const sig = JSON.stringify(E.launchChecks(S).map((c) => c.ok)) + S.verifying + S.verified;
    if (ui.sig.rocket !== sig) { ui.sig.rocket = sig; renderRocket(); }
  }
}
function showPatch(id, on) {
  const el = $(`#${id}`);
  if (on && !el.classList.contains('on')) {
    el.classList.add('on');
    if (ui.started && !reduced) {
      const s = document.createElement('div');
      s.className = 'spark';
      s.style.left = `${el.offsetLeft + el.offsetWidth / 2}px`;
      s.style.top = `${el.offsetTop + el.offsetHeight / 2}px`;
      stage.appendChild(s);
      setTimeout(() => s.remove(), 1300);
    }
  } else if (!on) el.classList.remove('on');
}
function renderAll(force) { if (force) ui.sig = {}; renderHUD(); }

// ---------------- yürüyen astronotlar ----------------
// Yürüme kareleri 0-3 (adım A, geçiş, adım B, geçiş): her ~11 px yürüyüşte bir kare ilerler.
// Bekleme kareleri 4-7 (nefes ver, nefes alıyor, nefes dolu, nefes veriyor): zamana bağlı, ~2,4 sn'lik döngü.
const STEP_PX = 11;
const BREATH = [[4, 0.8], [5, 0.45], [6, 0.7], [7, 0.45]];
const BREATH_LEN = BREATH.reduce((a, [, d]) => a + d, 0);
function idleFrame(t) {
  let x = t % BREATH_LEN;
  for (const [f, d] of BREATH) { if (x < d) return f; x -= d; }
  return 4;
}
const pEl = $('#player'), prompt = $('#prompt');
pEl.querySelector('.spr').style.backgroundImage = 'url(assets/astronaut_walk.png)';
const PLAYER_CFG = { w: 65, h: 80, face: 1 };

function drawWalker(el, o, cfg, dt = 0) {
  o.idleT = o.moving ? 0 : (o.idleT ?? Math.random() * BREATH_LEN) + (reduced ? 0 : dt);
  const frame = o.moving ? Math.floor(o.dist / STEP_PX) % 4 : idleFrame(o.idleT);
  const bob = o.moving && frame % 2 === 1 ? -1 : 0;
  el.style.transform = `translate(${o.x - cfg.w / 2}px, ${o.y - cfg.h + bob}px)`;
  const spr = el.firstElementChild.nextElementSibling;
  spr.style.backgroundPositionX = `${-frame * cfg.w}px`;
  spr.style.transform = `scaleX(${o.face * cfg.face})`;
  el.style.zIndex = Math.round(o.y);
  // adım tozu: ayak yere bastığı karelerde
  if (o.moving && frame !== o.lastFrame && frame % 2 === 0 && !reduced) puff(o.x + (frame ? -6 : 6) * o.face, o.y - 2);
  o.lastFrame = frame;
}
function puff(x, y) {
  const d = document.createElement('div');
  d.className = 'puff';
  d.style.left = `${x}px`; d.style.top = `${y}px`;
  $('#puffs').appendChild(d);
  setTimeout(() => d.remove(), 520);
}
function drawPlayer(dt) { drawWalker(pEl, P, PLAYER_CFG, dt); }

// mürettebat: odalarında devriye gezer, siz yaklaşınca durup size döner
const npcs = {};
for (const [k, c] of Object.entries(CREW)) {
  if (!c.walk) continue;
  const el = document.createElement('div');
  el.className = 'walker';
  el.style.setProperty('--w', `${c.walk.w}px`);
  el.style.setProperty('--h', `${c.walk.h}px`);
  el.innerHTML = `<div class="shadow"></div><div class="spr"></div>${c.walk.note ? '<span class="note" aria-hidden="true">♪</span>' : ''}`;
  el.querySelector('.spr').style.backgroundImage = `url(${c.walk.sheet})`;
  $('#crew').appendChild(el);
  const [x, y] = c.walk.route[0];
  npcs[k] = { el, cfg: c.walk, x, y, face: c.walk.face, moving: false, dist: 0, i: 0, wait: 1 + Math.random() * 2 };
}
function stepCrew(dt, frozen) {
  for (const [k, n] of Object.entries(npcs)) {
    const talking = ui.modal?.type === 'crew' && ui.modal.key === k;
    const near = Math.hypot(P.x - n.x, P.y - n.y) < 70;
    if (frozen || talking || near) {
      n.moving = false;
      if (near || talking) n.face = P.x >= n.x ? 1 : -1;
    } else if (n.wait > 0) {
      n.wait -= dt; n.moving = false;
    } else {
      const [tx, ty] = n.cfg.route[(n.i + 1) % n.cfg.route.length];
      const dx = tx - n.x, dy = ty - n.y, d = Math.hypot(dx, dy);
      if (d < 2) { n.i = (n.i + 1) % n.cfg.route.length; n.wait = 1.2 + Math.random() * 2.5; n.moving = false; }
      else {
        const sp = Math.min(d, 48 * dt);
        n.x += (dx / d) * sp; n.y += (dy / d) * sp; n.dist += sp; n.moving = true;
        if (Math.abs(dx) > 1) n.face = dx > 0 ? 1 : -1;
      }
    }
    CREW[k].pos.x = n.x; CREW[k].pos.y = n.y;
    drawWalker(n.el, n, n.cfg, dt);
  }
}
function updatePrompt() {
  const t = ui.modal || !ui.started ? null : nearTarget();
  if (ui.pendingOpen && !P.path.length && !ui.modal) {
    const pend = ui.pendingOpen;
    ui.pendingOpen = null;
    if (inRange(pend)) { openTarget(pend); return; }
  }
  if (!t) { prompt.hidden = true; return; }
  const label = t.type === 'mod' ? `${MODULES[t.key].short} modülünü aç` : t.type === 'crew' ? `${CREW[t.key].name} ile konuş` : 'Kapsülü incele';
  prompt.hidden = false;
  prompt.textContent = `E · ${label}`;
  prompt.style.left = `${P.x}px`;
  prompt.style.top = `${P.y - 86}px`;
}

// ---------------- kar ----------------
const snowCtx = $('#snow').getContext('2d');
const flakes = Array.from({ length: 70 }, () => ({ x: Math.random() * MAP_W, y: Math.random() * MAP_H, r: 0.6 + Math.random() * 1.6, v: 8 + Math.random() * 18, w: Math.random() * 6 }));
function snow(dt) {
  if (reduced) return;
  snowCtx.clearRect(0, 0, MAP_W, MAP_H);
  snowCtx.fillStyle = '#ffffffaa';
  for (const f of flakes) {
    f.y += f.v * dt; f.w += dt;
    f.x += Math.sin(f.w) * 0.3;
    if (f.y > MAP_H) { f.y = -4; f.x = Math.random() * MAP_W; }
    snowCtx.beginPath(); snowCtx.arc(f.x, f.y, f.r, 0, 6.283); snowCtx.fill();
  }
}

// ---------------- final ----------------
let endAnim = 0;
function showEnd(win) {
  ui.ended = true;
  const sc = E.score(S);
  const arrive = E.utc(S.t + SIM.TRAVEL_MIN);
  const reason = { o2: 'O₂ rezervi tükendi.', energy: 'İstasyon enerjisi tükendi.', time: 'Kalkış penceresi 04:00 UTC\'de kapandı.' }[S.failed];
  $('#end-body').innerHTML = win ? `
    <p class="date">Kalkış ${E.utc(S.t)} UTC · varış ${arrive} UTC</p>
    <h2>Mürettebat Noel sabahı evde!</h2>
    <p>Aurora-26 dönüş kapsülü dört astronotla güvenle ayrıldı. Kapı zili çaldığında ağaçların altındaki hediyeler hâlâ açılmamıştı.</p>
    <div class="stats"><div><b>${E.hm(sc.timeLeft)}</b><span>pencerede kalan</span></div><div><b>%${S.o2.toFixed(0)}</b><span>O₂ rezervi</span></div>
    <div><b>${sc.used}</b><span>harcanan batarya</span></div><div><b>${sc.pts}</b><span>görev puanı</span></div></div>
    <div class="msgs">${Object.values(CREW).filter((c) => c.family).map((c) => `<p><b>${c.name}:</b> ${c.family}</p>`).join('')}</div>
    <div class="actions"><button class="primary" id="again">Yeniden oyna</button><span class="note">Hatalı onarım: ${S.wrong}</span></div>` : `
    <p class="date">${E.utc(S.t)} UTC</p>
    <h2>Görev başarısız</h2>
    <p>${reason} ${S.log[0]?.text || ''}</p>
    <div class="stats"><div><b>${Object.values(S.modules).filter((m) => m.status === 'fixed').length}/3</b><span>onarılan modül</span></div>
    <div><b>%${S.o2.toFixed(0)}</b><span>O₂</span></div><div><b>%${S.energy.toFixed(0)}</b><span>enerji</span></div><div><b>${S.wrong}</b><span>hatalı onarım</span></div></div>
    <p class="note">İpucu: NOVA'nın öncelik sırasına bakın; botları paralel çalıştırmak zaman kazandırır.</p>
    <div class="actions"><button class="primary" id="again">Yeniden dene</button></div>`;
  $('#end').hidden = false;
  $('#again').onclick = () => { cancelAnimationFrame(endAnim); newGame(); renderAll(true); };
  $('#again').focus();
  runSky(win);
}
function runSky(win) {
  const cv = $('#end-sky'), ctx = cv.getContext('2d');
  const stars = Array.from({ length: 160 }, () => [Math.random(), Math.random(), Math.random() * 1.4 + 0.3]);
  const sn = Array.from({ length: 90 }, () => [Math.random(), Math.random(), 0.5 + Math.random() * 2]);
  let t0 = performance.now();
  const loop = (now) => {
    const W = (cv.width = cv.clientWidth), H = (cv.height = cv.clientHeight);
    const t = (now - t0) / 1000;
    ctx.fillStyle = '#030617'; ctx.fillRect(0, 0, W, H);
    for (const [x, y, r] of stars) { ctx.fillStyle = `rgba(255,255,255,${0.4 + 0.4 * Math.sin(t * 2 + x * 40)})`; ctx.fillRect(x * W, y * H, r, r); }
    // Dünya
    const ex = W * 0.5, ey = H + H * 0.55, er = H * 0.85;
    const g = ctx.createRadialGradient(ex - er * 0.3, ey - er * 0.4, er * 0.1, ex, ey, er);
    g.addColorStop(0, '#5fb6ff'); g.addColorStop(0.6, '#1d5bbf'); g.addColorStop(1, '#0b2366');
    ctx.fillStyle = '#5fd4ff22'; ctx.beginPath(); ctx.arc(ex, ey, er + 18, 0, 6.283); ctx.fill();
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(ex, ey, er, 0, 6.283); ctx.fill();
    if (win) {
      // kapsül: sağ üstten Dünya'ya süzülür, ardında alev izi
      const p = (t / 7) % 1.15;
      const q = Math.min(1, p);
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

// ---------------- döngü ----------------
let last = performance.now(), hudT = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (ui.started && !S.failed && !S.launched) {
    if (ui.ff > 0) {
      const d = Math.min(ui.ff, dt * 18);
      ui.ff -= d;
      E.advance(S, d);
      if (ui.ff <= 0) { ui.ff = 0; const cb = ui.ffDone; ui.ffDone = null; cb?.(); }
    } else if (!ui.paused && !ui.modal) {
      E.advance(S, dt * SIM.RATE * (ui.fast ? SIM.FAST : 1));
    }
    if (!ui.modal && !ui.paused) stepPlayer(P, keys, dt);
  }
  drawPlayer(dt);
  stepCrew(dt, !ui.started || ui.paused || !!ui.modal && ui.modal.type !== 'crew' || S.failed || S.launched);
  updatePrompt();
  snow(dt);
  hudT += dt;
  if (hudT > 0.12) { hudT = 0; renderHUD(); }
  if (S.failed && !ui.ended) { closeModal(); showEnd(false); }
  requestAnimationFrame(frame);
}

newGame();
fit();
renderAll(true);
requestAnimationFrame(frame);

// geliştirici kancası: konsolda __aurora() ile durumu inceleyin
window.__aurora = () => ({ S, P, ui });
