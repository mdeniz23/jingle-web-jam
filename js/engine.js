// Simülasyon motoru: arayüzden bağımsız, saf durum + kurallar.
import { SIM, START, RATES, BOTS, STOCK, MODULES, POWER_LINES, POWER_CAP, RECHARGE, SCAN, ROCKET, LAUNCH_RULES } from './data.js?v=11';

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

export function createState() {
  const bots = {};
  for (const [k, b] of Object.entries(BOTS)) bots[k] = { battery: b.battery, task: null, used: 0 };
  const stock = {};
  for (const [k, p] of Object.entries(STOCK)) stock[k] = p.qty;
  const modules = {};
  for (const k of Object.keys(MODULES)) modules[k] = { status: 'broken', scanned: false, failures: 0 };
  return {
    t: 0, o2: START.o2, energy: START.energy, capsule: START.capsule,
    bots, stock, modules,
    lines: { life: true, nav: true, capsule: true, lab: true, comms: false, lights: false },
    circuit: null, // güç kartına takılı parçalar (herkes aynı devreyi görür)
    verified: false, verifying: false, launched: false, failed: null,
    wrong: 0, log: [],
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
    for (const [k, b] of Object.entries(s.bots)) {
      if (!b.task) continue;
      b.task.left -= dt;
      if (b.task.left <= 0) finishTask(s, k);
    }
    if (s.o2 <= 0) fail(s, 'o2');
    else if (s.energy <= 0) fail(s, 'energy');
    else if (s.t >= SIM.TOTAL_MIN) fail(s, 'time');
  }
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

// Onarılmamış bir modülün ihtiyaç duyduğu parçanın sonuncusu harcandıysa stoka geri koyar.
// Böylece yanlış parça seçimi süre, batarya ve puan kaybettirir ama görevi imkânsız hale getirmez.
function salvage(s, parts) {
  const saved = Object.keys(parts).filter((p) =>
    s.stock[p] < 1 && Object.entries(MODULES).some(([k, m]) => m.needs[p] && s.modules[k].status !== 'fixed'));
  for (const p of saved) s.stock[p]++;
  return saved.length ? ` Son ${saved.map((p) => STOCK[p].label).join(', ')} sağlam kurtarıldı, stoka döndü.` : '';
}

function finishTask(s, botKey) {
  const b = s.bots[botKey];
  const task = b.task;
  b.task = null;
  if (task.kind === 'recharge') {
    b.battery = Math.min(BOTS[botKey].max, b.battery + RECHARGE.battery);
    log(s, `${botKey} şarj oldu (+${RECHARGE.battery} birim).`, 'ok');
    return;
  }
  if (task.kind === 'verify') {
    s.verifying = false;
    s.verified = true;
    log(s, 'SCOUT son doğrulamayı tamamladı: tüm sistemler nominal. Kalkış izni açılabilir.', 'ok');
    return;
  }
  // onarım
  const mod = MODULES[task.target];
  const st = s.modules[task.target];
  const missing = Object.keys(mod.needs).filter((p) => !(task.parts[p] > 0));
  if (missing.length) {
    st.status = 'broken';
    st.failures++;
    s.wrong++;
    const why = `Eksik parça: ${missing.map((p) => STOCK[p].label).join(', ')}.`;
    const saved = salvage(s, task.parts);
    log(s, `${mod.short} onarımı başarısız. ${why}${saved || ' Kullanılan parçalar harcandı.'}`, 'crit');
    return;
  }
  st.status = 'fixed';
  if (task.target === 'power') s.lines = { ...task.lines };
  log(s, `${mod.name} onarıldı (${botKey}).${salvage(s, task.parts)}`, 'ok');
}

// ---------- kurallar / doğrulama ----------
export function botFree(s, key) { return !s.bots[key].task; }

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

export function checkRepair(s, modKey, plan) {
  const mod = MODULES[modKey];
  const st = s.modules[modKey];
  const errors = [];
  const warnings = [];
  if (st.status === 'fixed') errors.push('Bu modül zaten onarıldı.');
  if (st.status === 'repairing') errors.push('Bu modülde zaten bir onarım sürüyor.');
  for (const d of mod.deps)
    if (s.modules[d].status !== 'fixed')
      errors.push(`Önce ${MODULES[d].short} onarılmalı.`);
  if (!plan.bot) errors.push('Robot seçin.');
  else {
    const bot = BOTS[plan.bot];
    if (bot.skill !== mod.skill)
      errors.push(`${plan.bot} bu işi yapamaz.`);
    if (!botFree(s, plan.bot)) errors.push(`${plan.bot} şu an başka bir görevde.`);
    if (s.bots[plan.bot].battery < mod.battery)
      errors.push(`${plan.bot} bataryası yetersiz, şarj edin.`);
  }
  const chosen = Object.keys(plan.parts).filter((p) => plan.parts[p]);
  if (!chosen.length) errors.push('Parça seçin.');
  for (const p of chosen) if (s.stock[p] < 1) errors.push(`Stokta ${STOCK[p].label} kalmadı.`);
  if (modKey === 'power') errors.push(...checkLines(plan.lines));
  else if (modKey === 'life') {
    if (!oxygenReady(plan.tanks)) errors.push('Üç tüpün buzunu çözün ve tüpleri hedef basınçta doldurun.');
  } else if (!plan.puzzleOk) errors.push(PUZZLE_MSG[mod.puzzle]);
  for (const p of chosen)
    if (!mod.needs[p]) warnings.push(`${STOCK[p].label} bu arıza için gerekmeyebilir; boşa harcanabilir.`);
  const mins = mod.minutes;
  if (s.t + mins > SIM.TOTAL_MIN) errors.push('Bu onarım kalkış penceresinden sonra biter.');
  return { ok: errors.length === 0, errors, warnings, minutes: mins, battery: mod.battery };
}

const PUZZLE_MSG = {
  calib: 'Yıldızı merkeze hizalayın.',
};

export function startRepair(s, modKey, plan) {
  const chk = checkRepair(s, modKey, plan);
  if (!chk.ok) return chk;
  const mod = MODULES[modKey];
  const parts = {};
  for (const p of Object.keys(plan.parts)) if (plan.parts[p]) { parts[p] = 1; s.stock[p]--; }
  const bot = s.bots[plan.bot];
  bot.battery -= mod.battery;
  bot.used += mod.battery;
  bot.task = { kind: 'repair', target: modKey, left: mod.minutes, total: mod.minutes, parts, lines: plan.lines ? { ...plan.lines } : null };
  s.modules[modKey].status = 'repairing';
  log(s, `${plan.bot} → ${mod.short}: onarım başladı (${mod.minutes} dk).`, 'info');
  return chk;
}

export function checkScan(s, modKey) {
  const errors = [];
  if (s.modules[modKey].scanned) errors.push('Bu modül zaten tarandı.');
  if (!botFree(s, 'SCOUT')) errors.push('SCOUT şu an görevde.');
  if (s.bots.SCOUT.battery < SCAN.battery) errors.push('SCOUT bataryası yetersiz.');
  return { ok: !errors.length, errors };
}
export function scan(s, modKey) {
  const chk = checkScan(s, modKey);
  if (!chk.ok) return chk;
  s.bots.SCOUT.battery -= SCAN.battery;
  s.bots.SCOUT.used += SCAN.battery;
  s.modules[modKey].scanned = true;
  log(s, `SCOUT taraması (${MODULES[modKey].short}): ${MODULES[modKey].cause}`, 'info');
  return chk;
}

export function checkRecharge(s, key) {
  const errors = [];
  if (!botFree(s, key)) errors.push(`${key} görevde, şarj edilemez.`);
  if (s.bots[key].battery >= BOTS[key].max) errors.push(`${key} zaten dolu.`);
  if (s.energy < RECHARGE.energy + 2) errors.push('İstasyon enerjisi şarj için yetersiz.');
  return { ok: !errors.length, errors };
}
export function recharge(s, key) {
  const chk = checkRecharge(s, key);
  if (!chk.ok) return chk;
  s.energy -= RECHARGE.energy;
  s.bots[key].task = { kind: 'recharge', target: 'dock', left: RECHARGE.minutes, total: RECHARGE.minutes };
  log(s, `${key} şarja alındı (−%${RECHARGE.energy} istasyon enerjisi, ${RECHARGE.minutes} dk).`);
  return chk;
}

export const allFixed = (s) => Object.values(s.modules).every((m) => m.status === 'fixed');

export function checkVerify(s) {
  const errors = [];
  if (!allFixed(s)) errors.push('Önce üç modül de onarılmalı.');
  if (s.verified || s.verifying) errors.push('Doğrulama zaten yapıldı / sürüyor.');
  if (!botFree(s, 'SCOUT')) errors.push('SCOUT şu an görevde.');
  if (s.bots.SCOUT.battery < ROCKET.verify.battery) errors.push(`SCOUT bataryası yetersiz (${ROCKET.verify.battery} gerekli).`);
  return { ok: !errors.length, errors };
}
export function verify(s) {
  const chk = checkVerify(s);
  if (!chk.ok) return chk;
  s.bots.SCOUT.battery -= ROCKET.verify.battery;
  s.bots.SCOUT.used += ROCKET.verify.battery;
  s.bots.SCOUT.task = { kind: 'verify', target: 'rocket', left: ROCKET.verify.minutes, total: ROCKET.verify.minutes };
  s.verifying = true;
  log(s, 'SCOUT kapsül son doğrulamasına başladı (15 dk).');
  return chk;
}

// İlerleme yalnızca tamamlanabilen işleri sayar. Kaynak sınırları kalkış koşuludur.
export function missionTasks(s) {
  return [
    ...Object.entries(MODULES).map(([key, m]) => ({
      label: m.short, done: s.modules[key].status === 'fixed',
      active: s.modules[key].status === 'repairing',
    })),
    { label: 'Son kontrol', done: s.verified, active: s.verifying },
    { label: 'Kalkış', done: s.launched, active: false },
  ];
}

export function launchChecks(s) {
  return [
    { label: 'Güç', ok: s.modules.power.status === 'fixed', detail: statusText(s.modules.power.status) },
    { label: 'Yaşam destek', ok: s.modules.life.status === 'fixed', detail: statusText(s.modules.life.status) },
    { label: 'Yönelim', ok: s.modules.nav.status === 'fixed', detail: statusText(s.modules.nav.status) },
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
  const used = Object.values(s.bots).reduce((a, b) => a + b.used, 0);
  const pts = Math.round(timeLeft * 3 + s.o2 * 5 + s.energy * 2 - used - s.wrong * 60);
  return { timeLeft, used, pts: Math.max(0, pts) };
}

// ---------- NOVA: açıklanabilir öneri ----------
export function nova(s) {
  if (s.failed || s.launched) return { text: '', target: null };
  const m = s.modules;
  if (m.power.status === 'broken') return { target: 'power', text: 'Önce gücü onar.' };
  if (m.life.status === 'broken') return { target: 'life', text: 'O₂ sızıyor, yaşam desteği onar.' };
  if (m.nav.status === 'broken')
    return m.power.status === 'fixed' ? { target: 'nav', text: 'Yönelimi onar.' } : { target: null, text: 'Yönelim için güç bekleniyor.' };
  if (!allFixed(s)) return { target: null, text: 'Onarım sürüyor.' };
  if (!s.lines.capsule) return { target: 'power', text: 'Kapsül hattını aç.' };
  if (!s.verified) return { target: s.verifying ? null : 'rocket', text: s.verifying ? 'Son kontrol sürüyor.' : 'Son kontrolü başlat.' };
  if (!canLaunch(s)) return { target: null, text: 'Kapsül şarj oluyor.' };
  return { target: 'rocket', text: 'Kalkışa hazır!' };
}
