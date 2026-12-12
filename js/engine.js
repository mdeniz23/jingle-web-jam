// Simülasyon motoru: arayüzden bağımsız, saf durum + kurallar.
import { SIM, START, RATES, STOCK, MODULES, POWER_LINES, POWER_CAP, LAUNCH_RULES,
  MISSION_MINUTES, OUTSIDE, CLAMPS, SWITCHES, HOLD, COUNTDOWN, EVENTS, EVENT_SPOTS, STORM } from './data.js?v=36';

// Buz çözme ve dolum. Yalnızca tüplerin durumu onarım planıyla paylaşılır.
export const bands = [[60, 84], [69, 90], [56, 74]];
export const newTanks = () => bands.map(() => ({ ice: [1, 1, 1], pressure: 0 }));
export const inBand = (p, i) => Number.isFinite(p) && p >= bands[i][0] && p <= bands[i][1];
export const thawed = t => Array.isArray(t?.ice) && t.ice.length === 3 &&
  t.ice[0] === 0 && t.ice[1] === 0 && t.ice[2] === 0;
export function oxygenReady(tanks) {
  return Array.isArray(tanks) && tanks.length === bands.length &&
    bands.every((_, i) => thawed(tanks[i]) && inBand(tanks[i].pressure, i));
}

export function melt(tanks, i, row, seconds) {
  const ice = tanks[i].ice;
  ice[row] = Math.max(0, ice[row] - seconds / 0.48);
}

export function seal(tanks, i, pressure) {
  if (!tanks.every(thawed) || tanks[i].pressure || !inBand(pressure, i)) return false;
  tanks[i].pressure = pressure;
  return true;
}

function newDepot() {
  const parts = ['sigorta', 'conta', 'jiroskop'];
  const hidden = { kablo: Math.floor(Math.random() * 8) };
  const cards = [...parts, ...parts];
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  const rings = Array.from({ length: 3 }, () => 1 + Math.floor(Math.random() * 5));
  return { cards, hidden, rings, found: [] };
}

export const boltOrder = [0, 3, 1, 4, 2, 5];
export const turnRing = (angles, i) => angles.map((v,j) =>
  (v + (j === i ? 1 : j === i + 1 ? 5 : 0)) % 6);
export const valveSteps = [7, -3];
export const valveStart = 5, valveGoal = 17;
export function solveRack(s, key, moves) {
  const bad = { ok: false, errors: ['Raf kilidi henüz açılmadı.'] };
  if (!Array.isArray(moves) || moves.length > 128 || !moves.every(Number.isInteger)) return bad;
  const { cards, hidden, rings } = s.depot;
  if (key === 'sigorta') {
    if (moves.length !== cards.length || new Set(moves).size !== cards.length ||
        moves.some((n,i) => !cards[n] || cards[n] !== cards[moves[i ^ 1]])) return bad;
  } else if (key === 'kablo') {
    if (!clearedSlots(moves)?.has(hidden.kablo)) return bad;
  } else if (key === 'conta') {
    if (moves.join() !== boltOrder.join()) return bad;
  } else if (key === 'valf') {
    let pressure = valveStart;
    for (const i of moves) {
      pressure += valveSteps[i];
      if (!(pressure >= 0 && pressure <= 24)) return bad;
    }
    if (pressure !== valveGoal) return bad;
  } else if (key === 'jiroskop') {
    if (moves.some(i => i < 0 || i > 2) || moves.reduce(turnRing, rings).some(Boolean)) return bad;
  } else return bad;
  return unlock(s, key);
}

// Her çekmecede sekiz göz var. Üstteki dört kutu ikişer gözü kapatır.
export function clearedSlots(moves) {
  const removed = new Set();
  if (!Array.isArray(moves) || moves.length > 12) return null;
  for (const id of moves) {
    if (!Number.isInteger(id) || id < 0 || id > 11 || removed.has(id)) return null;
    if (id < 8 && !removed.has(8 + Math.floor(id / 2))) return null;
    removed.add(id);
  }
  return removed;
}

function unlock(s, key) {
  if (s.failed || s.launched || s.depot.found.includes(key))
    return { ok: false, errors: ['Bu parça zaten açıldı.'] };
  s.depot.found.push(key);
  s.stock[key] = 1;
  log(s, STOCK[key].label + ' depoda açıldı.', 'ok');
  return { ok: true };
}
export const bagOf = (s, player = 'solo') => s.bags['p:' + player] ?? [];
export const available = (s, part) => s.stock[part] -
  Object.values(s.bags).filter(bag => bag.includes(part)).length;

export function exchange(s, player, part, action) {
  const bag = bagOf(s, player);
  const reject = text => ({ ok: false, errors: [text] });
  if (s.failed || s.launched || !s.depot.found.includes(part)) return reject('Önce parçayı bul.');
  if (action === 'take') {
    if (bag.includes(part)) return reject('Bu parça zaten çantanda.');
    if (bag.length >= 2) return reject('Çantan dolu. Fazla parçayı bırak.');
    if (available(s, part) !== 1) return reject('Parça şu anda depoda yok.');
    bag.push(part);
  } else if (action === 'return' && bag.includes(part)) {
    bag.splice(bag.indexOf(part), 1);
  } else return reject('Bu parça çantanda yok.');
  s.bags['p:' + player] = bag;
  log(s, STOCK[part].label + (action === 'take' ? ' alındı.' : ' depoya bırakıldı.'));
  return { ok: true };
}
export function releaseBag(s, player) { delete s.bags['p:' + player]; }

// Fırtınanın bozduğu modül (hit) yeni parça istemez.
export const missingParts = (s, key, player) => s.modules[key].hit ? [] : Object.keys(MODULES[key].needs)
  .filter(part => !bagOf(s, player).includes(part));
export const extraParts = (s, key, player) => s.modules[key].hit ? [] : bagOf(s, player)
  .filter(part => !MODULES[key].needs[part]);
export const depotComplete = s => s.depot.found.length === Object.keys(STOCK).length;

// Kilitlenen hız korunur. Sonraki katılımlar yalnızca canlı ekip sayısını değiştirir.
export function setMissionTime(s, crew) {
  s.crew = Math.max(1, Math.min(MISSION_MINUTES.length, crew));
  s.rate = SIM.TOTAL_MIN / (60 * MISSION_MINUTES[s.crew - 1]);
}

export function createState(mode = 'short', crew = 1) {
  const stock = {};
  for (const k of Object.keys(STOCK)) stock[k] = 0;
  const modules = {};
  for (const k of Object.keys(MODULES)) modules[k] = { status: 'broken', failures: 0 };
  const state = {
    t: 0, o2: START.o2, energy: START.energy, capsule: START.capsule,
    consoleDone: false, checks: [], stock, bags: {}, modules, depot: newDepot(),
    lines: { life: true, nav: true, capsule: true, lab: true, comms: false, lights: false },
    circuit: null, // güç kartına takılı parçalar (herkes aynı devreyi görür)
    verified: false, verifying: false, launched: false, failed: null,
    wrong: 0, log: [],
    mode,
    airlock: false, outside: Object.fromEntries(Object.keys(OUTSIDE).map(k => [k, false])),
    clamps: CLAMPS.map(() => 0), clamped: false, switches: SWITCHES.map(() => 0), countdown: null,
    events: [], nextEvent: 25, eventSeq: 0, solved: 0, missed: 0,
    storm: null, stormDone: false,
  };
  setMissionTime(state, crew);
  return state;
}

export const utc = (t) => {
  const m = Math.floor(SIM.START_UTC + t) % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
export const hm = (min) => {
  const m = Math.max(0, Math.ceil(min));
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

export function log(s, text, level = 'info') {
  s.log.unshift({ t: s.t, text, level });
  if (s.log.length > 60) s.log.pop();
}

export const o2Rate = (s) => (s.modules.life.status === 'fixed' ? RATES.o2Normal : RATES.o2Leak);
export const energyRate = (s) => (s.modules.power.status === 'fixed' ? RATES.energySolar : RATES.energyBackup);
export const lineLoad = (lines) => POWER_LINES.reduce((a, l) => a + (lines[l.id] ? l.kw : 0), 0);
export const remaining = (s) => SIM.TOTAL_MIN - s.t;
// Normal-speed seconds. Fast-forward advances the same clock four times faster.
export function missionClock(s) {
  const seconds = Math.max(0, Math.ceil(remaining(s) / s.rate - 1e-8));
  const digits = n => String(n).padStart(2, "0");
  const text = digits(Math.floor(seconds / 60)) + ":" + digits(seconds % 60);
  return { seconds, text, urgent: seconds > 0 && seconds <= 60 };
}

// ---------- zaman ilerletme ----------
export function advance(s, minutes) {
  if (s.failed || s.launched) return;
  let left = minutes;
  while (left > 0 && !s.failed) {
    const dt = Math.min(0.25, left);
    left -= dt;
    s.t += dt;
    s.o2 = Math.max(0, s.o2 - o2Rate(s) * dt);
    s.energy = Math.min(100, Math.max(0, s.energy - energyRate(s) * dt));
    if (s.modules.power.status === 'fixed' && s.lines.capsule)
      s.capsule = Math.min(100, s.capsule + dt);
    if (s.mode === 'long') advanceLong(s, dt);
    if (s.launched) return;
    if (s.o2 <= 0) fail(s, 'o2');
    else if (s.energy <= 0) fail(s, 'energy');
    else if (s.t >= SIM.TOTAL_MIN) fail(s, 'time');
  }
}

// ---------- uzun görev: dış alan, ani arızalar, fırtına, ortak kalkış ----------
const secs = (s, n) => n * s.rate;              // gerçek saniye → simülasyon dakikası
const hold = (s, kind) => secs(s, HOLD[kind][Math.min(3, Math.max(1, s.crew)) - 1]);
export const outsideLeft = s => Object.keys(OUTSIDE).filter(k => !s.outside[k]);
export const eventGap = s => s.crew > 1 ? 30 + Math.random() * 12 : 42 + Math.random() * 15;

function advanceLong(s, dt) {
  if (s.countdown != null) {
    s.countdown -= dt;
    if (s.countdown <= 0) { s.countdown = null; launch(s); }
    return;
  }
  if (s.storm) {
    // Arızalar fırtına boyunca bekler. Sığınak kontrolünü konumları bilen taraf yapar (resolveStorm).
    if (s.storm.left > 0) s.storm.left = Math.max(0, s.storm.left - dt);
    if (s.storm.phase === 'hit' && s.storm.left <= 0) s.storm = null;
    return;
  }
  for (const e of [...s.events]) {
    e.left -= dt;
    if (e.left > 0) continue;
    s.events.splice(s.events.indexOf(e), 1);
    s.missed++;
    for (const [k, n] of Object.entries(EVENTS[e.kind].loss)) s[k] = Math.max(0, s[k] - n);
    log(s, `${EVENTS[e.kind].name}: yetişilemedi.`, 'crit');
  }
  if (s.verified || s.verifying) return;
  if (s.airlock && !s.stormDone && (outsideLeft(s).length <= 1 || s.t >= 170)) {
    s.stormDone = true;
    s.storm = { phase: 'warn', left: secs(s, STORM.warn), total: secs(s, STORM.warn) };
    log(s, 'Güneş fırtınası yaklaşıyor.', 'crit');
    return;
  }
  if (s.t >= s.nextEvent) {
    s.nextEvent = s.t + eventGap(s);
    if (s.events.length < (s.crew >= 3 ? 2 : 1)) spawnEvent(s);
  }
}

export function spawnEvent(s, kind) {
  const kinds = Object.keys(EVENTS).filter(k => k !== s.lastEvent);
  const spots = EVENT_SPOTS.map((_, i) => i).filter(i => !s.events.some(e => e.spot === i));
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const total = secs(s, s.crew > 1 ? 45 : 60);
  const e = { id: ++s.eventSeq, kind: kind || pick(kinds), spot: pick(spots), left: total, total };
  s.lastEvent = e.kind;
  s.events.push(e);
  log(s, EVENTS[e.kind].name + '!', 'crit');
  return e;
}
export function solveEvent(s, id) {
  const i = s.events.findIndex(e => e.id === id);
  if (i < 0) return { ok: false, errors: ['Bu arıza zaten kapandı.'] };
  const [e] = s.events.splice(i, 1);
  s.solved++;
  log(s, `${EVENTS[e.kind].name}: giderildi.`, 'ok');
  return { ok: true };
}

export const stormDue = s => s.storm?.phase === 'warn' && s.storm.left <= 0;
// late: sığınağa yetişemeyen oyuncu sayısı
export function resolveStorm(s, late) {
  if (!stormDue(s)) return null;
  s.storm = { phase: 'hit', left: secs(s, STORM.hit), total: secs(s, STORM.hit) };
  if (!late) { log(s, 'Fırtına atlatıldı.', 'ok'); return { late: 0 }; }
  const fixed = Object.keys(MODULES).filter(k => s.modules[k].status === 'fixed');
  const key = fixed[Math.floor(Math.random() * fixed.length)];
  if (key) {
    s.modules[key].status = 'broken';
    s.modules[key].hit = true;
  }
  else s.energy = Math.max(1, s.energy - 8);
  log(s, key ? `Fırtına ${MODULES[key].short} modülünü bozdu.` : 'Fırtına bataryayı zayıflattı.', 'crit');
  return { late, key };
}

export function finishOutside(s, key) {
  const reject = text => ({ ok: false, errors: [text] });
  if (s.mode !== 'long' || s.failed || s.launched || !Object.hasOwn(OUTSIDE, key)) return reject('Bu görev yok.');
  if (!s.airlock) return reject('Önce gücü onar.');
  if (s.outside[key]) return reject('Bu görev zaten bitti.');
  s.outside[key] = true;
  log(s, `${OUTSIDE[key].name} tamam.`, 'ok');
  return { ok: true };
}

export const clampsOpen = s => s.mode === 'long' && s.airlock && !s.clamped && !outsideLeft(s).length;
export const switchesOpen = s => s.mode === 'long' && !s.failed && !s.launched && s.countdown == null && canLaunch(s);
// Çekilen kol kısa süre sonra geri döner; hepsi aynı anda çekili olunca iş tamamlanır.
export function pull(s, kind, i) {
  const open = kind === 'clamps' ? clampsOpen(s) : kind === 'switches' && switchesOpen(s);
  if (!open || s.failed || !Number.isInteger(i) || i < 0 || i >= s[kind].length)
    return { ok: false, errors: ['Bu kol şu anda kilitli.'] };
  s[kind][i] = s.t + hold(s, kind);
  if (s[kind].every(until => until > s.t)) {
    if (kind === 'clamps') { s.clamped = true; log(s, 'Kapsül kilitleri açıldı.', 'ok'); }
    else { s.countdown = secs(s, COUNTDOWN); log(s, 'Geri sayım başladı.', 'ok'); }
  }
  return { ok: true };
}

function fail(s, why) {
  s.failed = why;
  const msg = {
    o2: 'O₂ rezervi tükendi. Mürettebat kapsüle zorunlu tahliye edildi, görev başarısız.',
    energy: 'Yedek batarya tükendi, yaşam destek durdu. Görev başarısız.',
    time: 'Saat 04:00 UTC: kalkış penceresi kapandı. Noel sabahına yetişilemiyor.',
  }[why];
  log(s, msg, 'crit');
}

// ---------- kurallar / doğrulama ----------

// Devre kartının beslediği hatlar geçerli mi? Boş dizi = devre doğru.
export function checkLines(lines) {
  if (lines.invalid) return ['Geçersiz devre yerleşimi.'];
  const errors = [];
  const dead = POWER_LINES.filter((l) => l.critical && !lines[l.id]);
  if (dead.length) errors.push(`Enerji bekliyor: ${dead.map((l) => l.short || l.label).join(', ')}.`);
  for (const l of POWER_LINES)
    if (l.faulty && lines[l.id]) errors.push(`Kısa devre! ${l.label} hattı arızalı, enerjisini kesin.`);
  if (lines.loose) errors.push('Açık uç var. İşaretli bağlantıyı düzelt.');
  const load = lineLoad(lines);
  if (load > POWER_CAP) errors.push(`Aşırı yük: ${load} / ${POWER_CAP} kW. İletişim ya da ışıklardan birini ayırın.`);
  return errors;
}


export function checkRepair(s, modKey, plan, player) {
  const mod = MODULES[modKey];
  const st = s.modules[modKey];
  const errors = [];
  const warnings = [];
  if (st.status === 'fixed') errors.push('Bu modül zaten onarıldı.');
  if (s.failed || s.launched) errors.push('Görev sona erdi.');
  for (const d of mod.deps)
    if (s.modules[d].status !== 'fixed')
      errors.push(`Önce ${MODULES[d].short} onarılmalı.`);
  const chosen = Object.keys(plan.parts).filter((p) => plan.parts[p]);
  if (extraParts(s, modKey, player).length) errors.push('Yanlış parçayı depoya bırak.');
  if (missingParts(s, modKey, player).length) errors.push('Gerekli parçaları depodan al.');
  if (chosen.length !== Object.keys(mod.needs).length || chosen.some(p => !Object.hasOwn(mod.needs, p)))
    errors.push('Onarım parçaları görevle eşleşmiyor.');
  if (modKey === 'power') {
    errors.push(...checkLines(plan.lines));
    if (!plan.puzzleOk) errors.push('E tuşuna art arda basarak devreye güç ver.');
  }
  else if (modKey === 'life') {
    if (!oxygenReady(plan.tanks)) errors.push('Üç tüpün buzunu çözün ve tüpleri hedef basınçta doldurun.');
  } else if (!plan.puzzleOk) errors.push(PUZZLE_MSG[mod.puzzle]);
  return { ok: errors.length === 0, errors, warnings };
}

const PUZZLE_MSG = {
  calib: 'Dünya’yı bulun ve gemiyi dengeleyin.',
};

export function startRepair(s, modKey, plan, player = 'solo') {
  const chk = checkRepair(s, modKey, plan, player);
  if (!chk.ok) return chk;
  const mod = MODULES[modKey];
  if (!s.modules[modKey].hit) {
    releaseBag(s, player);
    for (const p of Object.keys(mod.needs)) s.stock[p] = 0;
  }
  s.modules[modKey].status = 'fixed';
  delete s.modules[modKey].hit;
  if (modKey === 'power') {
    s.lines = { ...plan.lines };
    s.capsule = 100;
    if (s.mode === 'long') s.airlock = true;
  }
  log(s, mod.short + ' onarıldı.', 'ok');
  return chk;
}

export const allFixed = (s) => Object.values(s.modules).every((m) => m.status === 'fixed');

// Konsol sadece istenen Java deyimini doğrular. Kullanıcı kodu çalıştırılmaz.
export function javaCheck(source) {
  if (typeof source !== 'string' || source.length > 180) return false;
  return /^\s*System\s*\.\s*out\s*\.\s*print(?:ln)?\s*\(\s*"Hel{1,2}o,? [Ww]orld!?"\s*\)\s*;\s*$/.test(source);
}
const reject = text => ({ ok:false, errors:[text] });
export function runConsole(s, source) {
  if (s.failed || s.launched || !allFixed(s) || s.consoleDone) return reject('Konsol şu anda kapalı.');
  if (!javaCheck(source)) return reject('Çıktıyı ve Java yazımını kontrol et.');
  s.consoleDone = true;
  log(s,'Java konsolu çevrimiçi.','ok');
  return {ok:true};
}

export function checkVerify(s) {
  const errors = [];
  if (!allFixed(s)) errors.push('Önce üç modülü onar.');
  if (!s.consoleDone) errors.push('Java konsolunu aç.');
  if (s.failed || s.launched || s.verified || s.verifying) errors.push('Kontrol başlatılamıyor.');
  if (s.mode === 'long' && !s.clamped) errors.push('Önce dış onarımları bitir ve kapsül kilitlerini aç.');
  return { ok: !errors.length, errors };
}

// Her kart tek bir bağlantıya aittir. Katılım ve ayrılma sırasında diğer kartlar korunur.
export function syncChecks(s, crew) {
  if (!s.verifying || s.failed || s.launched) return;
  s.checks = crew.map(({id,role}) => s.checks.find(p => p.id===id && p.role===role) ||
    {id,role,value:role==='elif' ? 8 : role==='mert' ? 6 : 0, done:false});
  if (s.checks.length && s.checks.every(p => p.done)) {
    s.verifying=false;
    s.verified=true;
    log(s,'Ekip son kontrolü tamamladı.','ok');
  }
}
export function verify(s, crew) {
  const chk = checkVerify(s);
  if (!chk.ok) return chk;
  if (!crew?.length) return reject('Mürettebat bulunamadı.');
  s.verifying = true;
  s.pin = Array.from({length:5},()=>1+Math.floor(Math.random()*6)).join('');
  syncChecks(s,crew);
  log(s,'Ekip son kontrolü başladı.');
  return chk;
}
export function checkStep(s, id, button) {
  const p = s.checks.find(entry=>entry.id===id);
  if (!p || p.done || !s.verifying || s.failed || s.launched || !Number.isInteger(button))
    return reject('Bu kontrol etkin değil.');
  if (p.role==='ada' && button>=1 && button<=6) {
    p.value = Number(s.pin[p.value])===button ? p.value+1 : 0;
    p.done = p.value===s.pin.length;
  } else if (p.role==='deniz' && [1,2,4,8].includes(button)) {
    p.value ^= button;
    p.done = p.value===13;
  } else if (p.role==='elif' && [-3,5].includes(button) && p.value+button>=0 && p.value+button<=24) {
    p.value += button;
    p.done = p.value===17;
  } else if (p.role==='mert' && pilotMoves(p.value).includes(button)) {
    p.value += button;
    p.done = p.value===2;
  } else return reject('Geçersiz hareket.');
  syncChecks(s,s.checks);
  return {ok:true};
}
export function pilotMoves(cell) {
  return [-3,-1,1,3].filter(d => {
    const n=cell+d;
    return n>=0 && n<9 && n!==4 && n!==3 && (Math.abs(d)===3 || Math.floor(n/3)===Math.floor(cell/3));
  });
}

// İlerleme yalnızca tamamlanabilen işleri sayar. Kaynak sınırları kalkış koşuludur.
export function missionTasks(s) {
  return [
    { label: 'Depodaki parçaları bul', done: depotComplete(s), active: !depotComplete(s) && s.depot.found.length > 0 },
    ...Object.entries(MODULES).map(([key, m]) => ({
      label: m.short, done: s.modules[key].status === 'fixed',
      active: false,
    })),
    ...(s.mode === 'long' ? [
      ...Object.entries(OUTSIDE).map(([key, o]) => ({ label: 'Dışarı · ' + o.name, done: s.outside[key], active: false })),
      { label: 'Dışarı · Kapsül kilitleri', done: s.clamped, active: clampsOpen(s) },
    ] : []),
    { label: 'Java konsolu', done: s.consoleDone, active: false },
    { label: 'Son kontrol', done: s.verified, active: s.verifying },
    { label: 'Kalkış', done: s.launched, active: false },
  ];
}

export function launchChecks(s) {
  return [
    { label: 'Güç', ok: s.modules.power.status === 'fixed', detail: statusText(s.modules.power.status) },
    { label: 'Yaşam destek', ok: s.modules.life.status === 'fixed', detail: statusText(s.modules.life.status) },
    { label: 'Yönelim', ok: s.modules.nav.status === 'fixed', detail: statusText(s.modules.nav.status) },
    ...(s.mode === 'long' ? [{ label: 'Dış onarımlar', ok: s.clamped, detail: s.clamped ? 'tamam' : 'bekliyor' }] : []),
    { label: 'Java konsolu', ok: s.consoleDone, detail: s.consoleDone ? 'çevrimiçi' : 'bekliyor' },
    { label: 'Son kontrol', ok: s.verified, detail: s.verified ? 'tamam' : s.verifying ? 'sürüyor' : 'bekliyor' },
    { label: `Kapsül şarjı %${LAUNCH_RULES.minCapsule}`, ok: s.capsule >= LAUNCH_RULES.minCapsule, detail: `%${Math.floor(s.capsule)}` },
    { label: `O₂ ≥ %${LAUNCH_RULES.minO2}`, ok: s.o2 >= LAUNCH_RULES.minO2, detail: `%${s.o2.toFixed(1)}` },
    { label: 'Süre', ok: s.t < SIM.TOTAL_MIN, detail: missionClock(s).text },
  ];
}
export const canLaunch = (s) => !s.failed && !s.launched && launchChecks(s).every((c) => c.ok);

export function launch(s) {
  if (!canLaunch(s)) return false;
  s.launched = true;
  log(s, `Kalkış! ${utc(s.t)} UTC'de ayrıldı, varış ${utc(s.t + SIM.TRAVEL_MIN)} UTC.`, 'ok');
  return true;
}

export function statusText(st) {
  return { broken: 'arızalı', repairing: 'onarılıyor', fixed: 'onarıldı' }[st];
}

export function score(s) {
  const timeLeft = Math.max(0, remaining(s));
  const pts = Math.round(timeLeft * 3 + s.o2 * 5 + s.energy * 2 - s.wrong * 60 + s.solved * 30 - s.missed * 30);
  return { timeLeft, pts: Math.max(0, pts) };
}

// ---------- NOVA: açıklanabilir öneri ----------
export function nova(s, player) {
  if (s.failed || s.launched) return { text: '', target: null };
  const m = s.modules;
  const broken = Object.keys(MODULES).filter(k => m[k].status === 'broken');
  const long = s.mode === 'long';
  if (s.countdown != null) return { target: 'rocket', text: 'Kalkış başlıyor!' };
  if (s.storm) return { target: 'shelter', text: s.storm.phase === 'warn' ? 'Herkes O₂ odasına!' : 'Yerinde kal.' };
  if (s.events.length) return { target: 'event', text: EVENTS[s.events[0].kind].name + '! Haritadaki işarete git.' };
  const hit = broken.find(k => m[k].hit);
  if (hit) return { target: hit, text: MODULES[hit].short + ' yeniden bozuldu, onar.' };
  // Ekipte eli boş olan, içeridekileri beklemeden dışarı çıkabilir.
  const goOut = long && s.airlock && outsideLeft(s).length > 0;
  if (goOut && (!broken.length || (s.crew > 1 && !bagOf(s, player).length)))
    return { target: 'outside', text: 'Uzaya çık: sol alttaki kapıda hortumunu tak.' };
  if (broken.length) {
    const ready = broken.find(k => !missingParts(s,k,player).length && !extraParts(s,k,player).length);
    if (ready) return { target: ready, text: MODULES[ready].short + ' parçaları hazır.' };
    return { target: 'depot', text: 'Parça panosuna bak. Depo aşağıda ↓' };
  }
  if (clampsOpen(s)) return { target: 'outside', text: s.crew > 1 ? 'Dışarıda kapsülün üç kilidini birlikte açın.' : 'Dışarıda kapsülün üç kilidini hızla aç.' };
  if (!s.consoleDone) return { target: 'rocket', text: 'Kapsülde Java konsolunu aç.' };
  if (!s.lines.capsule) return { target: 'power', text: 'Kapsül hattını aç.' };
  if (!s.verified) return { target: s.verifying ? null : 'rocket', text: s.verifying ? 'Son kontrol sürüyor.' : 'Son kontrolü başlat.' };
  if (!canLaunch(s)) return { target: null, text: 'Kalkış koşullarını kontrol et.' };
  if (long) return { target: 'switch', text: s.crew > 1 ? 'Güç ve Yönelim şalterlerini birlikte çekin.' : 'Güç ve Yönelim şalterlerini hızla çek.' };
  return { target: 'rocket', text: 'Kalkışa hazır!' };
}
