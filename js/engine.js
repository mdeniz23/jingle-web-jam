// Simülasyon motoru: arayüzden bağımsız, saf durum + kurallar.
import { SIM, START, RATES, BOTS, STOCK, MODULES, POWER_LINES, POWER_CAP, RECHARGE, SCAN, ROCKET, LAUNCH_RULES } from './data.js?v=7';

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

// süre: 293 → "4 sa 53 dk"
export const dur = (min) => {
  const m = Math.max(0, Math.round(min));
  return m >= 60 ? `${Math.floor(m / 60)} sa ${m % 60} dk` : `${m} dk`;
};

export function log(s, text, level = 'info') {
  s.log.unshift({ t: s.t, text, level });
  if (s.log.length > 60) s.log.pop();
}

export const o2Rate = (s) => (s.modules.life.status === 'fixed' ? RATES.o2Normal : RATES.o2Leak);
export const energyRate = (s) => (s.modules.power.status === 'fixed' ? RATES.energySolar : RATES.energyBackup);
export const lineLoad = (lines) => POWER_LINES.reduce((a, l) => a + (lines[l.id] ? l.kw : 0), 0);
export const remaining = (s) => SIM.TOTAL_MIN - s.t;

// Bir kaynağın bu hızla ne zaman biteceği (sim dakikası olarak), bitmiyorsa null
export function depletion(value, rate) {
  return rate > 0 ? value / rate : null;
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
  const errors = [];
  const dead = POWER_LINES.filter((l) => l.critical && !lines[l.id]);
  if (dead.length) errors.push(`Enerji bekliyor: ${dead.map((l) => l.short || l.label).join(', ')}.`);
  for (const l of POWER_LINES)
    if (l.faulty && lines[l.id]) errors.push(`Kısa devre! ${l.label} hattı arızalı, enerjisini kesin.`);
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
      errors.push(`Bağımlılık: önce ${MODULES[d].name} onarılmalı (konsol enerjisiz).`);
  if (!plan.bot) errors.push('Bir robot seçin.');
  else {
    const bot = BOTS[plan.bot];
    if (bot.skill !== mod.skill)
      errors.push(`${plan.bot} bu işi yapamaz: uzmanlığı "${bot.skillLabel}".`);
    if (!botFree(s, plan.bot)) errors.push(`${plan.bot} şu an başka bir görevde.`);
    if (s.bots[plan.bot].battery < mod.battery)
      errors.push(`${plan.bot} bataryası yetersiz: ${Math.floor(s.bots[plan.bot].battery)} / ${mod.battery} gerekli. Şarj edin.`);
  }
  const chosen = Object.keys(plan.parts).filter((p) => plan.parts[p]);
  if (!chosen.length) errors.push('Onarım için en az bir yedek parça seçin.');
  for (const p of chosen) if (s.stock[p] < 1) errors.push(`Stokta ${STOCK[p].label} kalmadı.`);
  if (modKey === 'power') errors.push(...checkLines(plan.lines));
  else if (!plan.puzzleOk) errors.push(PUZZLE_MSG[mod.puzzle]);
  for (const p of chosen)
    if (!mod.needs[p]) warnings.push(`${STOCK[p].label} bu arıza için gerekmeyebilir; boşa harcanabilir.`);
  const mins = mod.minutes;
  if (s.t + mins > SIM.TOTAL_MIN) errors.push('Bu onarım kalkış penceresinden sonra biter.');
  return { ok: errors.length === 0, errors, warnings, minutes: mins, battery: mod.battery };
}

const PUZZLE_MSG = {
  pipes: 'O₂ hattını tanktan kabine kesintisiz bağlayın.',
  calib: 'Yıldız izleyiciyi Polaris referansına hizalayın (±2°).',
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

export function launchChecks(s) {
  return [
    { label: 'Güç dağıtımı', ok: s.modules.power.status === 'fixed', detail: statusText(s.modules.power.status) },
    { label: 'Yaşam destek', ok: s.modules.life.status === 'fixed', detail: statusText(s.modules.life.status) },
    { label: 'Yönelim sistemi', ok: s.modules.nav.status === 'fixed', detail: statusText(s.modules.nav.status) },
    { label: 'SCOUT son doğrulama', ok: s.verified, detail: s.verified ? 'tamam' : s.verifying ? 'sürüyor' : 'bekliyor' },
    { label: `Kapsül şarjı %${LAUNCH_RULES.minCapsule}`, ok: s.capsule >= LAUNCH_RULES.minCapsule, detail: `%${Math.floor(s.capsule)}` },
    { label: `O₂ rezervi ≥ %${LAUNCH_RULES.minO2}`, ok: s.o2 >= LAUNCH_RULES.minO2, detail: `%${s.o2.toFixed(1)}` },
    { label: 'Kalkış penceresi açık', ok: s.t < SIM.TOTAL_MIN, detail: `${hm(remaining(s))} kaldı` },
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
  if (s.failed) return { text: 'Görev başarısız oldu. Sıfırlayıp farklı bir öncelik sırası deneyin.', target: null };
  if (s.launched) return { text: 'Kapsül yolda. Mutlu Noeller!', target: null };
  const o2Left = depletion(s.o2, o2Rate(s));
  const enLeft = depletion(s.energy, energyRate(s));
  const rem = remaining(s);
  const m = s.modules;
  const busy = (k) => Object.entries(s.bots).find(([, b]) => b.task && b.task.target === k);

  if (m.power.status === 'broken' && !busy('power')) {
    return {
      target: 'power',
      text: `Önerim: önce güç. Yedek batarya bu hızla ${dur(enLeft)} sonra biter. Yönelim konsolu ve kapsül şarjı Bus-B'ye bağlı. SPARK uygun (${Math.floor(s.bots.SPARK.battery)} birim). Lab hattındaki düşük izolasyon direncine dikkat.`,
    };
  }
  if (m.life.status === 'broken' && !busy('life')) {
    const urgent = o2Left !== null && o2Left < rem;
    return {
      target: 'life',
      text: `${urgent ? 'Acil: ' : ''}O₂ bu hızla ${dur(o2Left)} sonra biter${urgent ? ', kalkış penceresinden önce' : ''}. PATCH'i yaşam destek modülüne gönderin. Stokta tek conta var, parçaları kayıtlara göre seçin.`,
    };
  }
  if (m.nav.status === 'broken' && !busy('nav')) {
    if (m.power.status !== 'fixed')
      return { target: 'nav', text: 'Yönelim konsolu enerji bekliyor. Güç onarımı bitince SCOUT ile jiroskopu değiştirip kalibre edin.' };
    return { target: 'nav', text: `Güç geldi. SCOUT'u yönelim modülüne gönderin: jiroskop değişimi + Polaris kalibrasyonu (${MODULES.nav.minutes} dk).` };
  }
  if (!allFixed(s)) {
    const running = Object.entries(s.bots).filter(([, b]) => b.task).map(([k, b]) => `${k} ${Math.ceil(b.task.left)} dk`);
    return { target: null, text: `Onarımlar sürüyor (${running.join(', ')}). Beklerken ekipten mesajları okuyabilir veya ⏩ ile zamanı hızlandırabilirsiniz.` };
  }
  if (!s.lines.capsule) return { target: 'power', text: 'Kapsül şarj hattı kapalı! Güç modülünden hattı açmadan kapsül şarj olmaz.' };
  if (!s.verified) return { target: 'rocket', text: s.verifying ? 'SCOUT kapsülü doğruluyor…' : 'Tüm modüller onarıldı. Kapsülün yanına gidip SCOUT ile son doğrulamayı başlatın.' };
  if (s.capsule < 100) return { target: 'rocket', text: `Kapsül şarjı %${Math.floor(s.capsule)}. Yaklaşık ${Math.ceil((100 - s.capsule) / RATES.capsuleCharge)} dk sonra tam dolacak.` };
  return { target: 'rocket', text: 'Tüm koşullar sağlandı. Kapsüle gidin ve kalkış iznini verin!' };
}
