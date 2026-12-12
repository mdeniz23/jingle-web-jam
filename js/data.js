// Aurora-26 senaryo verisi. Tüm sayılar tek yerde: dengeyi buradan ayarlayın.

export const SIM = {
  TOTAL_MIN: 360,          // onarım + ayrılış penceresi (22:00 → 04:00 UTC)
  START_UTC: 22 * 60,      // 24 Aralık 22:00 UTC
  TRAVEL_MIN: 120,         // dönüş yolculuğu
  RATE: 1,                 // gerçek 1 saniye = 1 simülasyon dakikası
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

export const BOTS = {
  SPARK: { name: 'SPARK', skill: 'power', skillLabel: 'Elektronik ve güç', battery: 60, max: 60, color: '#ffb547', dock: { x: 520, y: 612 } },
  PATCH: { name: 'PATCH', skill: 'mech', skillLabel: 'Mekanik ve yaşam destek', battery: 60, max: 60, color: '#5fd4ff', dock: { x: 580, y: 612 } },
  SCOUT: { name: 'SCOUT', skill: 'scan', skillLabel: 'Tarama, kalibrasyon, doğrulama', battery: 50, max: 50, color: '#c49bff', dock: { x: 640, y: 612 } },
};

export const RECHARGE = { battery: 25, energy: 8, minutes: 15 };
export const SCAN = { minutes: 10, battery: 5 };

export const STOCK = {
  sigorta: { label: 'Sigorta', qty: 2 },
  kablo: { label: 'Kablo demeti', qty: 2 },
  conta: { label: 'O₂ contası', qty: 1 },
  valf: { label: 'Valf', qty: 2 },
  jiroskop: { label: 'Jiroskop modülü', qty: 1 },
};

export const MODULES = {
  power: {
    name: 'Güç Dağıtım Modülü', short: 'Güç', skill: 'power',
    minutes: 40, battery: 25, needs: { sigorta: 1, kablo: 1 }, deps: [],
    zone: { x: 85, y: 375, w: 210, h: 120 }, label: { x: 190, y: 370 },
    auto: true, // robot ve parçalar hazır gelir, oyuncu yalnızca devreyi çözer
    puzzle: 'power', crew: 'deniz', fix: ['fix_hatch'],
    sensors: [
      ['Ana bara (Bus-A) gerilimi', '118 V', 'ok'],
      ['Bus-B gerilimi', '0 V', 'crit'],
      ['Yedek batarya', 'devrede', 'warn'],
      ['Lab hattı izolasyon direnci', '0,2 MΩ', 'crit'],
    ],
    logs: [
      '22:01 Bus-B akım sıçraması: 340 A',
      '22:01 F-2 sigortası attı, Bus-B enerjisiz',
      '22:02 Laboratuvar hattında izolasyon hatası şüphesi',
      '22:03 Yedek batarya devrede, kapasite 12 kW',
    ],
    cause: 'Laboratuvar hattındaki hasarlı kablo kısa devre yaptı ve F-2 sigortasını attırdı. Gerekenler: 1 sigorta, 1 kablo demeti. Laboratuvar hattı kapalı kalmalı.',
  },
  life: {
    name: 'Yaşam Destek (O₂)', short: 'Yaşam destek', skill: 'mech',
    minutes: 45, battery: 30, needs: { conta: 1, valf: 1 }, deps: [],
    zone: { x: 545, y: 140, w: 190, h: 95 }, label: { x: 640, y: 135 },
    puzzle: 'pipes', crew: 'elif', fix: ['fix_leak'],
    sensors: [
      ['Kabin O₂ basıncı', '19,1 kPa ↓', 'crit'],
      ['Hat basıncı düşüşü', '2,4 kPa / 10 dk', 'crit'],
      ['V-3 valf konumu', 'AÇIK (komut: KAPALI)', 'warn'],
      ['CO₂ yıkayıcı', 'normal', 'ok'],
    ],
    logs: [
      '22:00 O₂ hattında basınç düşüşü başladı',
      '22:02 V-3 valfi komuta yanıt vermiyor',
      '22:04 Akustik sensör: 4. bölmede ıslık sesi',
      '22:05 Tahmini sızıntı: conta bölgesi',
    ],
    cause: 'V-3 valfi açık kaldı ve 4. bölmedeki conta çatladı. Gerekenler: 1 valf, 1 O₂ contası. Ardından O₂ hattı yeniden döşenmeli.',
  },
  nav: {
    name: 'Yönelim ve Navigasyon', short: 'Yönelim', skill: 'scan',
    minutes: 35, battery: 20, needs: { jiroskop: 1 }, deps: ['power'],
    zone: { x: 800, y: 440, w: 280, h: 110 }, label: { x: 940, y: 432 },
    puzzle: 'calib', crew: 'mert', fix: ['fix_nose', 'fix_fin'],
    sensors: [
      ['Yıldız izleyici', 'referans kaybı', 'crit'],
      ['Jiroskop-2 sapması', '0,8°/dk (limit 0,05)', 'crit'],
      ['IMU sıcaklığı', '71 °C', 'warn'],
      ['İtici yakıtı', '%84', 'ok'],
    ],
    logs: [
      '22:02 Jiroskop-2 sapma limitini aştı',
      '22:03 Yıldız izleyici kilidi kaybetti',
      '22:03 Otomatik kalkış izni kilitlendi',
      '22:04 Yönelim konsolu enerji bekliyor (Bus-B)',
    ],
    cause: 'Jiroskop-2 aşırı ısınıp sapıyor. Gereken: 1 jiroskop modülü. Ardından yıldız izleyici yeniden kalibre edilmeli. Konsol Bus-B ile beslendiği için önce güç onarılmalı.',
  },
};

export const ROCKET = {
  zone: { cx: 940, cy: 200, r: 108 }, label: { x: 940, y: 84 },
  verify: { minutes: 15, battery: 10 },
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
    lights: { at: '2,2', side: 'S' },
    lab: { at: '3,2', side: 'S' },
  },
  fixed: { '0,1': 'WE', '3,0': 'WE', '3,1': 'WE', '3,2': 'WES' }, // lehimli; 3,2 tuzak: kapsüle kısa yol ama labı da besler
  closed: ['0,0', '1,0', '0,2', '1,2'], // yuva yok
  pieces: {                        // tepsideki parçalar
    I: { label: 'Düz', ports: 'WE', qty: 3 },
    L: { label: 'Köşe', ports: 'NE', qty: 2 },
    T: { label: 'Üçlü', ports: 'WES', qty: 3 },
    X: { label: 'Dörtlü', ports: 'NESW', qty: 1 },
  },
};

export const CREW = {
  ada: { name: 'Komutan Ada', role: 'Görev komutanı (siz yönetiyorsunuz)' },
  deniz: { name: 'Deniz', role: 'Elektrik mühendisi', pos: { x: 228, y: 455 },
    walk: { sheet: 'assets/deniz_walk.png', w: 67, h: 72, face: -1, route: [[228, 456], [150, 412], [262, 414], [205, 470]] },
    hint: 'Bus-B tamamen gitti. Lab hattının izolasyonu çok düşük, orayı tekrar açarsak sigorta yine atar.',
    family: 'Babacığım, ağaç süsledik ama tepe yıldızını sana sakladık. Sen takacaksın! — Ela (7)' },
  elif: { name: 'Dr. Elif', role: 'Yaşam destek uzmanı', pos: { x: 552, y: 217 },
    walk: { sheet: 'assets/elif_walk.png', w: 59, h: 68, face: 1, route: [[552, 217], [470, 224], [630, 222], [560, 226]], note: true },
    hint: 'Islık sesi 4. bölmeden geliyor. Conta da valf de lazım, stokta tek conta var, dikkat.',
    family: 'Annem kurabiyeleri yaptı, senin payını kimse yemeyecek. Söz! — Kerem' },
  mert: { name: 'Pilot Mert', role: 'Navigasyon', pos: { x: 985, y: 530 },
    hint: 'Konsol Bus-B’den besleniyor; güç gelmeden kalibrasyon yapamayız. Polaris referansıyla hizalayacağız.',
    family: 'Yolunu gözlüyoruz. Pencereden bakıp her parlayan yıldızı sen sanıyoruz. — Annen' },
};

// Yönelim kalibrasyonu hedefi (derece)
export const CALIB_TARGET = { pitch: 12, yaw: -7, roll: 18, tol: 2 };
