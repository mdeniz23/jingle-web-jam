// Aurora-26 senaryo verisi. Tüm sayılar tek yerde: dengeyi buradan ayarlayın.

export const SIM = {
  TOTAL_MIN: 360,          // onarım + ayrılış penceresi (22:00 → 04:00 UTC)
  START_UTC: 22 * 60,      // 24 Aralık 22:00 UTC
  TRAVEL_MIN: 120,         // dönüş yolculuğu
  FAST: 4,                 // hızlandırma çarpanı
};

export const START = { o2: 68, energy: 45, capsule: 40 };

// dakika başına değişim (%)
export const RATES = {
  o2Leak: 0.20,       // yaşam destek arızalıyken
  o2Normal: 0.04,     // onarıldıktan sonra
  energyBackup: 0.12, // güç dağıtımı arızalıyken yedek batarya tükenir
  energySolar: -0.06, // onarıldıktan sonra güneş panelleri şarj eder (negatif = artış)
  capsuleCharge: 1.0, // güç onarıldı + kapsül hattı açıksa
};

export const LAUNCH_RULES = { minO2: 20, minCapsule: 100 };

export const STOCK = {
  sigorta: { label: 'Sigorta' },
  kablo: { label: 'Kablo demeti', search: true },
  conta: { label: 'O₂ contası' },
  valf: { label: 'Valf', search: true },
  jiroskop: { label: 'Jiroskop modülü' },
};

export const MODULES = {
  power: {
    hint: 'Üç çıkışı besle, laboratuvarı boş bırak. Devre kapanınca E’ye art arda bas.',
    name: 'Güç Dağıtım Modülü', short: 'Güç',
    minutes: 40, needs: { sigorta: 1, kablo: 1 }, deps: [],
    zone: { x: 85, y: 375, w: 210, h: 120 }, label: { x: 190, y: 370 },
    puzzle: 'power', crew: 'deniz', fix: ['fix_hatch'],
  },
  life: {
    hint: 'Buzları basılı tutarak erit. Hortumu bağla, basınç yeşile gelince vanayı bırak.',
    name: 'Yaşam Destek (O₂)', short: 'Yaşam destek',
    minutes: 45, needs: { conta: 1, valf: 1 }, deps: [],
    zone: { x: 545, y: 140, w: 190, h: 95 }, label: { x: 640, y: 135 },
    puzzle: 'oxygen', crew: 'elif', fix: ['fix_leak'],
  },
  nav: {
    hint: 'Fareyle Dünya’yı bul. A/D veya ← → ile gemiyi 4 saniye dengede tut.',
    name: 'Yönelim ve Navigasyon', short: 'Yönelim',
    minutes: 35, needs: { jiroskop: 1 }, deps: [],
    zone: { x: 800, y: 440, w: 280, h: 110 }, label: { x: 940, y: 432 },
    puzzle: 'calib', crew: 'mert', fix: ['fix_nose', 'fix_fin'],
  },
};

export const ROCKET = {
  zone: { cx: 940, cy: 200, r: 108 }, label: { x: 940, y: 84 },
  verify: { minutes: 15 },
};

// Güç yönlendirme bulmacası: yedek kapasite 12 kW
export const POWER_LINES = [
  { id: 'life', label: 'Yaşam destek', kw: 4, critical: true },
  { id: 'nav', label: 'Yönelim konsolu', short: 'Yönelim', kw: 3, critical: true },
  { id: 'capsule', label: 'Kapsül şarjı', kw: 3, critical: true },
  { id: 'lab', label: 'Laboratuvar', short: 'Lab', kw: 5, faulty: true }, // izolasyon hatası: enerji verilirse kısa devre
  { id: 'comms', label: 'İletişim (aile mesajları)', short: 'İletişim', kw: 2 },
  { id: 'lights', label: 'Noel ışıkları', short: 'Işıklar', kw: 1 },
];
export const POWER_CAP = 12;

// Devre kartı: oyuncu kaynaktan çıkışlara hat döşer. Yönler: N üst, E sağ, S alt, W sol.
export const CIRCUIT = {
  cols: 5, rows: 3,
  source: { at: '0,1', side: 'W' },
  outputs: {                       // hangi hücrenin hangi kenarı hangi hattı besler
    life: { at: '4,0', side: 'E' },
    nav: { at: '4,1', side: 'E' },
    capsule: { at: '4,2', side: 'E' },
    comms: { at: '2,0', side: 'N' },
    lights: { at: '4,2', side: 'S' },
    lab: { at: '3,2', side: 'S' },
  },
  fixed: { '0,1': 'WE', '3,0': 'WE', '3,1': 'WE', '3,2': 'ES' }, // Kapsül yuvasının batı ucu arızalı laboratuvara gider.
  closed: ['0,0', '1,0', '0,2', '1,2', '2,2'], // yuva yok
  pieces: {                        // tepsideki parçalar
    I: { label: 'Düz', ports: 'WE', qty: 2 },
    L: { label: 'Köşe', ports: 'NE', qty: 1 },
    T: { label: 'Üçlü', ports: 'WES', qty: 3 },
  },
};

// Mürettebat = oyuncular. Katılma sırasına göre rol alırlar; ev sahibi her zaman Komutan Ada'dır.
// hue: kask camının rengi (CSS hue-rotate), mod: aile mesajının açıldığı modül.
export const CREW = {
  ada: { name: 'Komutan Ada', role: 'Görev komutanı', hue: 0, color: '#5fd4ff', mod: 'verify',
    family: 'Annecim, kurabiyeleri pencereye dizdik. Sen gelince fırına gireceklerdi ama çoktan bitti! — Mira (6)' },
  deniz: { name: 'Deniz', role: 'Elektrik mühendisi', hue: 150, color: '#ffb547', mod: 'power',
    family: 'Babacığım, ağaç süsledik ama tepe yıldızını sana sakladık. Sen takacaksın! — Ela (7)' },
  elif: { name: 'Dr. Elif', role: 'Yaşam destek uzmanı', hue: 260, color: '#ff7ab8', mod: 'life',
    family: 'Annem kurabiyeleri yaptı, senin payını kimse yemeyecek. Söz! — Kerem' },
  mert: { name: 'Pilot Mert', role: 'Navigasyon', hue: 95, color: '#7dff9b', mod: 'nav',
    family: 'Yolunu gözlüyoruz. Pencereden bakıp her parlayan yıldızı sen sanıyoruz. — Annen' },
};
export const ROLE_ORDER = ['ada', 'deniz', 'elif', 'mert'];
export const SPAWN = { x: 580, y: 372 };

// ---------------- Uzun görev ----------------
// rate: gerçek 1 saniyede geçen simülasyon dakikası · repair: onarım süresi çarpanı
export const MODES = {
  long: { label: 'Uzun', note: 'Uzay yürüyüşü, ani arızalar ve güneş fırtınası', rate: 0.5, repair: 0.5 },
  short: { label: 'Kısa', note: 'Yalnız üç onarım ve kalkış', rate: 1, repair: 1 },
};

// Uzay yürüyüşü: güç onarılınca hava kilidi açılır. Oksijen hortumu takılır, istasyonun dış gövdesi onarılır.
// Üç onarım aynı anda, farklı kişilerce yapılabilir.
export const HATCH = { x: 557, y: 330 };         // istasyonun dışındaki kapak; hortumlar buradan çıkar
export const LOCK = { x: 200, y: 625 };          // istasyonun içindeki hava kilidi
export const SUIT = { name: 'Oksijen hortumu', hint: 'Hortumu sürükleyip kaskın ağzına tak (ya da ok tuşları).' };
export const OUTSIDE = {
  hull: { name: 'Gövde çatlağı', hint: 'Basılı tut, kaynağı çatlağın üstünde gezdir (ya da oklar + boşluk).',
    zone: { x: 298, y: 262, w: 155, h: 132 }, label: { x: 375, y: 236 } },
  panel: { name: 'Güneş paneli', hint: 'Kırık hücrelere bas: önce sök, sonra yenisini tak.',
    zone: { x: 38, y: 90, w: 192, h: 190 }, label: { x: 134, y: 86 } },
  antenna: { name: 'Anten', hint: 'Kaydırıcılarla sarı dalgayı mavi dalganın üstüne getir.',
    zone: { x: 690, y: 120, w: 155, h: 140 }, label: { x: 765, y: 112 } },
};
// Kapsülü tutan üç kenet kolu kısa süre içinde birlikte çekilmeli.
export const CLAMPS = [{ x: 944, y: 222 }, { x: 944, y: 440 }, { x: 1094, y: 320 }];
// Kalkış şalterleri: farklı iki odada, birlikte çekilir.
export const SWITCHES = [{ x: 252, y: 430, label: 'Güç' }, { x: 812, y: 474, label: 'Yönelim' }];
// Kollar ve şalterler kaç saniye çekili kalır (oyuncu sayısına göre).
export const HOLD = { clamps: [9, 6, 4], switches: [9, 4, 4] };
export const COUNTDOWN = 8;

export const EVENTS = {
  fire: { name: 'Yangın', hint: 'Alevlere bas, hepsini söndür. Beklersen yayılır.', loss: { energy: 6 } },
  leak: { name: 'Gövde deliği', hint: 'Deliğe uyan yamayı seç.', loss: { o2: 5 } },
  fuse: { name: 'Sigorta attı', hint: 'Okları sırayla bas (ok tuşları ya da düğmeler).', loss: { capsule: 12 } },
};
export const EVENT_SPOTS = [{ x: 660, y: 610 }, { x: 430, y: 520 }, { x: 690, y: 400 }, { x: 380, y: 340 }, { x: 1085, y: 300 }];

// Güneş fırtınasında herkes O₂ odasında olmalı.
export const STORM = { warn: 20, hit: 4 };
export const SHELTER = { x: 365, y: 145, w: 365, h: 95 };
