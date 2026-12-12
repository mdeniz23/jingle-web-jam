// Simülasyon motoru: arayüzden bağımsız, saf durum + kurallar.
import { SIM, START, RATES, STOCK, MODULES, POWER_LINES, POWER_CAP, ROCKET, LAUNCH_RULES,
  MODES, OUTSIDE, CLAMPS, SWITCHES, HOLD, COUNTDOWN, EVENTS, EVENT_SPOTS, STORM } from './data.js?v=26';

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
  const parts = Object.keys(STOCK).filter(k => !STOCK[k].search);
  const hidden = {};
  for (const key of Object.keys(STOCK)) {
    if (STOCK[key].search) hidden[key] = Math.floor(Math.random() * 8);
  }
  const cards = [...parts, ...parts];
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return { cards, hidden, found: [] };
}

export function collectPair(s, first, second) {
  const { cards } = s.depot;
  if (s.failed || s.launched || first === second ||
      ![first, second].every(i => Number.isInteger(i) && i >= 0 && i < cards.length) ||
      cards[first] !== cards[second]) return { ok: false, errors: ['Kartlar eşleşmedi.'] };
  return unlock(s, cards[first]);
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

export function searchDepot(s, key, moves) {
  const removed = clearedSlots(moves);
  if (!Object.hasOwn(s.depot.hidden, key) || !removed?.has(s.depot.hidden[key]))
    return { ok: false, errors: ['Önce parçanın üstündeki eşyaları it.'] };
  return unlock(s,key);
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

export function createState(mode = 'short') {
  const stock = {};
  for (const k of Object.keys(STOCK)) stock[k] = 0;
  const modules = {};
  for (const k of Object.keys(MODULES)) modules[k] = { status: 'broken', failures: 0 };
  return {
    t: 0, o2: START.o2, energy: START.energy, capsule: START.capsule,
    jobs: {}, stock, bags: {}, modules, depot: newDepot(),
    lines: { life: true, nav: true, capsule: true, lab: true, comms: false, lights: false },
    circuit: null, // güç kartına takılı parçalar (herkes aynı devreyi görür)
    verified: false, verifying: false, launched: false, failed: null,
    wrong: 0, log: [],
    mode, rate: MODES[mode].rate, crew: 1,
    airlock: false, outside: Object.fromEntries(Object.keys(OUTSIDE).map(k => [k, false])),
    clamps: CLAMPS.map(() => 0), clamped: false, switches: SWITCHES.map(() => 0), countdown: null,
    events: [], nextEvent: 25, eventSeq: 0, solved: 0, missed: 0,
    storm: null, stormDone: false,
  };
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
      s.capsule = Math.min(100, s.capsule + RATES.capsuleCharge * dt);
    for (const [target, task] of Object.entries(s.jobs)) {
      task.left -= dt;
      if (task.left <= 0) finishTask(s, target);
    }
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

function finishTask(s, target) {
  const task = s.jobs[target];
  delete s.jobs[target];
  if (task.kind === 'verify') {
    s.verifying = false;
    s.verified = true;
    log(s, 'Son kontrol tamamlandı. Kalkış izni açılabilir.', 'ok');
    return;
  }
  // onarım
  const mod = MODULES[task.target];
  const st = s.modules[task.target];
  st.status = 'fixed';
  delete st.hit;
  if (task.target === 'power') {
    s.lines = { ...task.lines };
    if (s.mode === 'long') s.airlock = true;
  }
  log(s, `${mod.name} onarıldı.`, 'ok');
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

export const repairMinutes = (s, key) => s.modules[key].hit ? 8 : Math.round(MODULES[key].minutes * MODES[s.mode].repair);
export const verifyMinutes = s => Math.round(ROCKET.verify.minutes * MODES[s.mode].repair);

export function checkRepair(s, modKey, plan, player) {
  const mod = MODULES[modKey];
  const st = s.modules[modKey];
  const errors = [];
  const warnings = [];
  if (st.status === 'fixed') errors.push('Bu modül zaten onarıldı.');
  if (st.status === 'repairing') errors.push('Bu modülde zaten bir onarım sürüyor.');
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
  const mins = repairMinutes(s, modKey);
  if (s.t + mins > SIM.TOTAL_MIN) errors.push('Bu onarım kalkış penceresinden sonra biter.');
  return { ok: errors.length === 0, errors, warnings, minutes: mins };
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
  s.jobs[modKey] = { kind: 'repair', target: modKey, left: chk.minutes, total: chk.minutes, lines: plan.lines ? { ...plan.lines } : null };
  s.modules[modKey].status = 'repairing';
  log(s, `${mod.short}: onarım başladı (${chk.minutes} dk).`, 'info');
  return chk;
}

export const allFixed = (s) => Object.values(s.modules).every((m) => m.status === 'fixed');

export function checkVerify(s) {
  const errors = [];
  if (!allFixed(s)) errors.push('Önce üç modül de onarılmalı.');
  if (s.mode === 'long' && !s.clamped) errors.push('Önce dış onarımları bitir.');
  if (s.verified || s.verifying) errors.push('Doğrulama zaten yapıldı / sürüyor.');
  return { ok: !errors.length, errors };
}
export function verify(s) {
  const chk = checkVerify(s);
  if (!chk.ok) return chk;
  s.jobs.rocket = { kind: 'verify', target: 'rocket', left: verifyMinutes(s), total: verifyMinutes(s) };
  s.verifying = true;
  log(s, `Kapsül son kontrolü başladı (${verifyMinutes(s)} dk).`);
  return chk;
}

// İlerleme yalnızca tamamlanabilen işleri sayar. Kaynak sınırları kalkış koşuludur.
export function missionTasks(s) {
  return [
    { label: 'Depodaki parçaları bul', done: depotComplete(s), active: !depotComplete(s) && s.depot.found.length > 0 },
    ...Object.entries(MODULES).map(([key, m]) => ({
      label: m.short, done: s.modules[key].status === 'fixed',
      active: s.modules[key].status === 'repairing',
    })),
    ...(s.mode === 'long' ? [
      ...Object.entries(OUTSIDE).map(([key, o]) => ({ label: 'Dışarı · ' + o.name, done: s.outside[key], active: false })),
      { label: 'Dışarı · Kapsül kilitleri', done: s.clamped, active: clampsOpen(s) },
    ] : []),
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
    { label: 'Son kontrol', ok: s.verified, detail: s.verified ? 'tamam' : s.verifying ? 'sürüyor' : 'bekliyor' },
    { label: `Kapsül şarjı %${LAUNCH_RULES.minCapsule}`, ok: s.capsule >= LAUNCH_RULES.minCapsule, detail: `%${Math.floor(s.capsule)}` },
    { label: `O₂ ≥ %${LAUNCH_RULES.minO2}`, ok: s.o2 >= LAUNCH_RULES.minO2, detail: `%${s.o2.toFixed(1)}` },
    { label: 'Süre', ok: s.t < SIM.TOTAL_MIN, detail: hm(remaining(s)) },
  ];
}
export const canLaunch = (s) => launchChecks(s).every((c) => c.ok);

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
  if (!allFixed(s)) return { target: null, text: 'Onarım sürüyor.' };
  if (!s.lines.capsule) return { target: 'power', text: 'Kapsül hattını aç.' };
  if (!s.verified) return { target: s.verifying ? null : 'rocket', text: s.verifying ? 'Son kontrol sürüyor.' : 'Son kontrolü başlat.' };
  if (!canLaunch(s)) return { target: null, text: 'Kapsül şarj oluyor.' };
  if (long) return { target: 'switch', text: s.crew > 1 ? 'Güç ve Yönelim şalterlerini birlikte çekin.' : 'Güç ve Yönelim şalterlerini hızla çek.' };
  return { target: 'rocket', text: 'Kalkışa hazır!' };
}
