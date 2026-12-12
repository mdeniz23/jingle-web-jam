// Eve dönüş: paraşütle iniş, arkada yanarak düşen roket ve eve giden kısa parkur.
// Üstteki adım işlevleri yalın hesaptır (testler bunları kullanır), alttaki playLanding çizer.
export const W = 960, H = 540;

// ---------------- Paraşüt ----------------
export const FALL = 2300;                    // iniş yüksekliği
const SINK = 100, MARGIN = 70;
// Roketten kopan yanan parçalar: hangi yükseklikte, nereye
export const DEBRIS = [[430, .3], [700, .62], [930, .44], [1150, .78], [1340, .2], [1520, .52], [1700, .7], [1860, .36]]
  .map(([at, x]) => ({ at, x: x * W }));
const DEBRIS_V = 300, WARN = .8;

// ---------------- Parkur ----------------
const G = 452;                               // kar zemini
const ground = (a, b) => ({ kind: 'ground', x: a, y: G, w: b - a, h: 200 });
const box = (kind, x, y, w, h) => ({ kind, x, y, w, h });
export const SOLIDS = [
  ground(-300, 900), ground(1030, 1560), ground(2060, 3900),
  box('log', 470, G - 38, 112, 38),
  box('rock', 700, G - 56, 74, 56),
  box('log', 1180, G - 38, 112, 38),
  box('rock', 1400, G - 56, 74, 56),
  box('plank', 1630, G - 36, 120, 22), box('plank', 1815, G - 92, 120, 22),
  box('rock', 2260, G - 56, 74, 56),
  box('plank', 2420, G - 92, 140, 22), box('plank', 2630, G - 140, 120, 22),
  box('log', 2860, G - 38, 112, 38),
];
export const GIFTS = [[526, G - 120], [965, G - 130], [1437, G - 135], [1875, G - 150], [2690, G - 200], [2916, G - 120]].map(([x, y]) => ({ x, y }));
export const START = 150, DOOR = 3290;
const RUN = 225, JUMP = 640, GRAVITY = 1750, HALF = 15, TALL = 62;

export function newLander(i = 0, n = 1) {
  return { room: 'fall', lane: START + i * 75, x: W / 2 + (i - (n - 1) / 2) * 150, y: i * -26, vx: 0, vy: 0, face: 1, moving: false, dist: 0, hurt: 0, t: 0,
    debris: DEBRIS.map((d) => ({ ...d, y: null })), gifts: GIFTS.map(() => false), ground: false, coyote: 0, jump: 0, safe: START + 60 };
}

export function stepFall(p, keys, dt) {
  p.t += dt;
  p.hurt = Math.max(0, p.hurt - dt);
  const ix = p.hurt > .5 ? 0 : (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  p.vx = (p.vx + ix * 900 * dt) * Math.exp(-2.4 * dt);
  p.x += p.vx * dt;
  if (p.x < MARGIN || p.x > W - MARGIN) { p.x = Math.max(MARGIN, Math.min(W - MARGIN, p.x)); p.vx *= -.3; }
  if (ix) p.face = ix;
  p.y += SINK * (keys.down ? 1.7 : keys.up ? .75 : 1) * dt;
  for (const d of p.debris) {
    if (d.y == null) { if (p.y >= d.at) d.y = -DEBRIS_V * WARN; continue; }      // önce uyarı, sonra parça
    d.y += DEBRIS_V * dt;
    if (!d.hit && Math.abs(d.x - p.x) < 48 && Math.abs(d.y - 250) < 62) {
      d.hit = true; p.hurt = 1.1; p.vx = (p.x < d.x ? -1 : 1) * 330;
    }
  }
  if (p.y >= FALL) Object.assign(p, { room: 'run', x: p.lane, y: 130, vx: 0, vy: 130, hurt: 0, t: 0, dist: 0, moving: false, face: 1, chute: true });
}

const hit = (x, y, s) => x + HALF > s.x && x - HALF < s.x + s.w && y > s.y && y - TALL < s.y + s.h;
export function stepRun(p, keys, dt) {
  p.t += dt;
  p.hurt = Math.max(0, p.hurt - dt);
  if (p.chute) {                                      // son metreler: paraşütle kara iniş
    p.y += p.vy * dt;
    p.vy = Math.max(70, p.vy - 20 * dt);
    if (p.y >= G) Object.assign(p, { y: G, vy: 0, chute: false, ground: true });
    return;
  }
  const ix = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  p.vx += (ix * RUN - p.vx) * Math.min(1, dt * (p.ground ? 14 : 7));
  if (ix) p.face = ix;
  p.coyote = p.ground ? .1 : p.coyote - dt;
  p.jump = keys.jump ? .12 : p.jump - dt;
  keys.jump = false;
  if (p.jump > 0 && p.coyote > 0) { p.vy = -JUMP; p.jump = p.coyote = 0; }
  p.vy = Math.min(820, p.vy + GRAVITY * (p.vy < 0 && !keys.up ? 1.7 : 1) * dt);   // kısa basış, kısa zıplayış

  const ox = p.x;
  p.x = Math.max(40, p.x + p.vx * dt);
  for (const s of SOLIDS) if (hit(p.x, p.y, s)) { p.x = ox < s.x + s.w / 2 ? s.x - HALF : s.x + s.w + HALF; p.vx = 0; }
  p.ground = false;
  const oy = p.y;
  p.y += p.vy * dt;
  for (const s of SOLIDS) {
    if (!hit(p.x, p.y, s)) continue;
    if (p.vy >= 0 && oy <= s.y + 1) { p.y = s.y; p.ground = true; if (s.kind === 'ground' && p.x > s.x + 40 && p.x < s.x + s.w - 40) p.safe = p.x; }
    else if (p.vy < 0) p.y = s.y + s.h + TALL;
    p.vy = 0;
  }
  p.dist += Math.abs(p.x - ox);
  p.moving = Math.abs(p.vx) > 20;
  if (p.y > H + 120) Object.assign(p, { x: p.safe - 40, y: G - 120, vx: 0, vy: 0, hurt: 1 });   // boşluğa düştü
  GIFTS.forEach((g, i) => { if (!p.gifts[i] && Math.hypot(g.x - p.x, g.y - (p.y - TALL / 2)) < 46) p.gifts[i] = true; });
  if (p.x >= DOOR) Object.assign(p, { room: 'home', x: DOOR, y: G, moving: false, t: 0 });
}

// ---------------- Çizim ----------------
const ART = {};
export function loadLanding() {
  for (const [k, f] of Object.entries({ sky: 'land_sky.jpg', forest: 'land_forest.jpg', chute: 'land_chute.png', rocket: 'land_rocket.png', debris: 'land_debris.png',
    log: 'land_log.png', rock: 'land_rock.png', plank: 'land_plank.png', house: 'land_house.png', ground: 'land_ground.png', gift: 'land_gift.png',
    snowman: 'land_snowman.png', down: 'land_chute_down.png', crew: 'astronaut_walk.png' })) {
    if (!ART[k]) { ART[k] = new Image(); ART[k].src = 'assets/' + f; }
  }
}
const tints = new Map();
function tint(k, hue) {                               // her astronotun rengi bir kez boyanır
  const img = ART[k];
  if (!img.naturalWidth || !hue) return img;
  const id = k + hue;
  if (!tints.has(id)) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const x = c.getContext('2d');
    x.filter = `hue-rotate(${hue}deg)`;
    x.drawImage(img, 0, 0);
    tints.set(id, c);
  }
  return tints.get(id);
}

// Roket iniş boyunca arkamızdan, sağ üstten sol alta düşer ve dağların ardına çakılır.
const ROCKET_IN = 2.5, ROCKET_OUT = 15.5;
const CRASH = { x: W * .3, y: 985 };                   // gökyüzü görselinde dağların arası
function rocketAt(t, off) {
  const k = Math.min(1, (t - ROCKET_IN) / (ROCKET_OUT - ROCKET_IN)), u = Math.max(0, k) ** 1.2;
  return { k, x: W * .9 + (CRASH.x - W * .9) * k, y: -190 + (CRASH.y - off + 190) * u, s: 1.15 - .85 * k };
}

// team(): [{me, room, x, y, face, moving, dist, hue, color, name}]
export function playLanding({ canvas, me, team, onDone, reduced, footstep }) {
  loadLanding();
  const c = canvas.getContext('2d');
  const keys = { left: false, right: false, up: false, down: false, jump: false };
  const stop = new AbortController(), opts = { signal: stop.signal };
  const NAMES = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right', ArrowUp: 'up', w: 'up', W: 'up', ' ': 'up', ArrowDown: 'down', s: 'down', S: 'down' };
  addEventListener('keydown', (e) => {
    const k = NAMES[e.key];
    if (!k || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    keys[k] = true;
    if (k === 'up' && !e.repeat) keys.jump = true;
  }, opts);
  addEventListener('keyup', (e) => { if (NAMES[e.key]) keys[NAMES[e.key]] = false; }, opts);
  addEventListener('blur', () => Object.keys(keys).forEach((k) => (keys[k] = false)), opts);
  document.activeElement?.blur?.();

  const flakes = Array.from({ length: 70 }, () => [Math.random() * W, Math.random() * H, 1 + Math.random() * 3]);
  let frame, last = performance.now(), time = 0, cam = 0, fade = 1, waited = 0, crash = 0, boom = false, finished = false;
  const ready = (i) => i && (i.naturalWidth || i.width);
  const put = (img, x, y, w, h) => { if (ready(img)) c.drawImage(img, Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  // genişliğe göre, en-boy oranı bozulmadan; (x, y) alt orta nokta
  const stand = (img, x, y, w) => { if (ready(img)) { const h = w * img.naturalHeight / img.naturalWidth; put(img, x - w / 2, y - h, w, h); } };
  const text = (t, x, y, size = 15, color = '#fff') => {
    c.font = `700 ${size}px "Pixelify Sans", system-ui`; c.textAlign = 'center';
    c.lineWidth = 5; c.strokeStyle = '#070c24'; c.lineJoin = 'round'; c.strokeText(t, x, y); c.fillStyle = color; c.fillText(t, x, y);
  };

  function smoke(x, y, r, a, hot) {
    c.globalAlpha = a; c.fillStyle = hot ? '#ff9a3d' : '#59608a';
    const q = Math.max(4, Math.round(r / 3));                       // kare kare, piksel duman
    c.fillRect(x - r, y - r + q, r * 2, (r - q) * 2); c.fillRect(x - r + q, y - r, (r - q) * 2, r * 2);
    c.globalAlpha = 1;
  }
  function companion(p, x, y) {
    if (!p.pet?.naturalWidth) return;
    const side = x < 55 ? 1 : x > W-55 && p.room === 'fall' ? -1 : -p.face;
    c.save();
    c.translate(x + side * 48, y + (reduced ? 0 : 3*Math.sin(time*4 + p.hue)));
    c.scale(-side, 1);
    put(p.pet, -17, -19, 34, 38);
    c.restore();
  }
  function chute(p, x, y, t) {
    const img = tint('chute', p.hue), w = 150, h = ready(ART.chute) ? w * ART.chute.naturalHeight / ART.chute.naturalWidth : 200;
    c.save();
    c.translate(x, y - h * .35);
    c.rotate((p.vx ?? 0) / 900 + Math.sin(t * 1.6 + (p.hue ?? 0)) * .05 + (p.hurt > 0 && !reduced ? Math.sin(p.hurt * 22) * .3 * p.hurt : 0));
    put(img, -w / 2, -h * .4, w, h);
    c.restore();
    companion(p, x, y + 8);
    text(p.name, x, y - h * .77, 14, p.color);
  }
  function walker(p, x, y) {
    const img = tint('crew', p.hue);
    if (!ready(img)) return;
    const fw = img.width / 8, f = p.moving ? Math.floor(p.dist / 13) % 4 : 4 + Math.floor(time * 2.2) % 4;
    c.save();
    c.translate(Math.round(x), Math.round(y));
    if (p.hurt > 0 && Math.floor(p.hurt * 12) % 2) c.globalAlpha = .4;
    c.scale(p.face < 0 ? -1 : 1, 1);
    c.drawImage(img, fw * f, 0, fw, img.height, -32, -77, 65, 80);
    c.restore();
    companion(p, x, y - 32);
    text(p.name, x, y - 86, 14, p.color);
  }

  function drawFall(list) {
    const k = Math.min(1, me.y / FALL);
    const off = (W * 1.5 - H) * Math.max(0, k), rt = me.y / SINK;
    put(ART.sky, 0, -off, W, W * 1.5);
    const r = rocketAt(rt, off);
    if (r.k > 0 && r.k < 1) {
      for (let i = 26; i > 0; i--) {
        const q = rocketAt(rt - i * .11, off);
        if (q.k > 0) smoke(q.x + Math.sin(i * 2.1) * 9 * q.s, q.y - 60 * q.s - i * 3, (12 + i * 1.5) * q.s, .5 * (1 - i / 27), i < 11);
      }
      if (ready(ART.rocket)) {
        const h = 330 * r.s, w = h * ART.rocket.naturalWidth / ART.rocket.naturalHeight;
        c.save(); c.translate(r.x, r.y); c.rotate(.42 + (reduced ? 0 : Math.sin(time * 9) * .035));
        put(ART.rocket, -w / 2, -h * .62, w, h); c.restore();
      }
    } else if (r.k >= 1) {
      const a = rt - ROCKET_OUT, q = r;
      const g = c.createRadialGradient(q.x, q.y, 0, q.x, q.y, 260);
      g.addColorStop(0, '#ffd257'); g.addColorStop(.3, '#ff7a3d99'); g.addColorStop(1, '#ff5a3c00');
      c.globalAlpha = Math.max(.22, 1 - a * .9); c.fillStyle = g; c.fillRect(0, 0, W, H); c.globalAlpha = 1;
      for (let i = 0; i < 9; i++) { const u = (a * .35 + i / 9) % 1; if (a > u) smoke(q.x + Math.sin(i * 2 + a) * 10 - u * 24, q.y - u * 150, 8 + u * 20, .45 * (1 - u), u < .16); }
    }
    for (const p of list) if (p.room === 'fall') chute(p, p.x, 250 + p.y - me.y, time);
    for (const d of me.debris) {
      if (d.y == null || d.y > H + 80) continue;
      if (d.y < -40) {
        if (Math.floor(time * 8) % 2) { c.fillStyle = '#ff4d5e'; c.beginPath(); c.moveTo(d.x - 17, 14); c.lineTo(d.x + 17, 14); c.lineTo(d.x, 40); c.fill(); }
        continue;
      }
      c.save(); c.translate(d.x, d.y); c.rotate(Math.sin(d.y / 60) * .25); put(ART.debris, -42, -60, 84, 84 * (ready(ART.debris) ? ART.debris.naturalHeight / ART.debris.naturalWidth : 1)); c.restore();
    }
    if (time < 5) text('← →  kaç', W / 2, H - 34, 22, '#ffd257');
  }

  function drawRun(list, dt) {
    const goal = Math.max(0, Math.min(DOOR + 330 - W, me.x - W * .36));
    cam += (goal - cam) * Math.min(1, dt * 6);
    if (ready(ART.forest)) {
      const w = H * 1.16 * ART.forest.naturalWidth / ART.forest.naturalHeight, off = (cam * .35) % w;
      for (let i = 0; i * w - off < W; i++) c.drawImage(ART.forest, Math.round(i * w - off), -40, Math.ceil(w) + 1, H * 1.16);
    }
    // çakılan roketin uzaktaki dumanı
    const rx = 620 - cam * .35;
    for (let i = 0; i < 10; i++) { const u = (time * .2 + i / 10) % 1; smoke(rx + Math.sin(i * 3 + time) * 8 + u * 50, 330 - u * 210, 7 + u * 24, .4 * (1 - u), u < .14); }
    c.save(); c.translate(-Math.round(cam), 0);
    const land = SOLIDS.filter((s) => s.kind === 'ground');
    land.slice(1).forEach((s, i) => {                               // buzlu dere
      const x = land[i].x + land[i].w, w = s.x - x, top = G + 22;
      c.fillStyle = '#080f34'; c.fillRect(x, top - 4, w, H);
      c.fillStyle = '#1c49c4'; c.fillRect(x, top, w, H);
      c.fillStyle = '#123192'; c.fillRect(x, top + 22, w, H);
      c.fillStyle = '#0b1f66'; c.fillRect(x, top + 46, w, H);
      for (let k = 0; k < w / 13; k++) {
        const u = (k * 47 + time * 14 * (1 + k % 3)) % (w - 26), y = top + 5 + (k * 29) % 60;
        c.fillStyle = k % 3 ? '#4f8dff' : '#c9ecff'; c.fillRect(Math.round(x + u), y, 10 + k % 4 * 4, 3);
      }
    });
    stand(ART.house, DOOR, G + 10, 430);
    stand(ART.snowman, 3055, G + 4, 78);
    stand(ART.snowman, 1110, G + 4, 70);
    if (!me.chute) stand(ART.down, START - 30, G + 6, 150);
    for (const s of SOLIDS) {
      if (s.x > cam + W || s.x + s.w < cam) continue;
      if (s.kind === 'ground') {
        c.fillStyle = '#34406f'; c.fillRect(s.x, s.y + 4, s.w, s.h);
        const t = 104;
        for (let x = s.x; x < s.x + s.w; x += t) {
          if (x > cam + W || x + t < cam) continue;
          const w = Math.min(t, s.x + s.w - x), im = ART.ground;
          if (ready(im)) c.drawImage(im, 0, 0, im.naturalWidth * w / t, im.naturalHeight, x, s.y - 6, w + 1, t * im.naturalHeight / im.naturalWidth);
        }
        c.fillStyle = '#080f34'; c.fillRect(s.x - 3, s.y - 2, 4, H); c.fillRect(s.x + s.w - 1, s.y - 2, 4, H);
      } else if (s.kind === 'plank') put(ART.plank, s.x - 6, s.y - 12, s.w + 12, ready(ART.plank) ? (s.w + 12) * ART.plank.naturalHeight / ART.plank.naturalWidth : 40);
      else put(ART[s.kind], s.x - 8, s.y - 8, s.w + 16, s.h + 14);
    }
    GIFTS.forEach((g, i) => { if (!me.gifts[i]) stand(ART.gift, g.x, g.y + 20 + Math.sin(time * 3 + i) * 5, 42); });
    for (const p of list) {
      if (p.room === 'drop') chute(p, p.x, p.y - 30, time);
      else if (p.room === 'run') walker(p, p.x, p.y);
    }
    c.restore();
    stand(ART.gift, 40, 50, 30);
    c.textAlign = 'left'; text(`${me.gifts.filter(Boolean).length}/${GIFTS.length}`, 84, 43, 20);
    if (me.room === 'run' && me.t < 7) text('← →  koş     ↑  zıpla', W / 2, 60, 22, '#ffd257');
  }

  function finish() {
    if (finished) return;
    finished = true;
    halt();
    me.room = 'home';
    onDone();
  }
  function halt() { cancelAnimationFrame(frame); stop.abort(); }
  function draw(now) {
    const dt = Math.min(.034, (now - last) / 1000);
    last = now; time += dt;
    const was = me.room;
    if (me.room === 'fall') stepFall(me, keys, dt);
    else if (me.room === 'run') {
      const stride = Math.floor(me.dist / 52);
      stepRun(me, keys, dt);
      if (me.ground && Math.floor(me.dist / 52) > stride) footstep?.('snow');
    }
    if (was !== me.room) { fade = me.room === 'run' ? 1 : fade; keys.jump = false; }
    if (me.room === 'fall' && me.y >= ROCKET_OUT * SINK && !boom) { boom = true; crash = .7; }
    crash = Math.max(0, crash - dt);
    fade = Math.max(0, fade - dt * 1.8);

    const list = team();
    c.imageSmoothingEnabled = false;
    c.fillStyle = '#060b22'; c.fillRect(0, 0, W, H);
    c.save();
    if (crash && !reduced) c.translate(Math.sin(time * 70) * crash * 9, Math.cos(time * 57) * crash * 7);
    if (me.room === 'fall') drawFall(list); else drawRun(list, dt);
    c.restore();
    c.fillStyle = '#eef6ff';
    for (const f of flakes) {
      f[1] += (me.room === 'fall' ? -90 : 55) * f[2] * .6 * dt; f[0] += Math.sin(time + f[2] * 9) * 12 * dt;
      if (f[1] > H) f[1] = 0; if (f[1] < 0) f[1] = H;
      c.globalAlpha = .75; c.fillRect(f[0] | 0, f[1] | 0, f[2], f[2]);
    }
    c.globalAlpha = 1;
    if (me.room === 'home') {
      // kapıdan giren, ekibin kalanını bekler; kimse sonsuza dek beklemez
      waited += dt;
      const home = list.filter((p) => p.room === 'home').length;
      if (home < list.length && waited < 45) { text(`Evde ${home}/${list.length}`, W / 2, 60, 24, '#ffd257'); waited = Math.max(waited, 0); }
      else { c.fillStyle = '#fff3cf'; me.out = (me.out ?? 0) + dt; c.globalAlpha = Math.min(1, me.out / .8); c.fillRect(0, 0, W, H); c.globalAlpha = 1; if (me.out > .95) { finish(); return; } }
    }
    if (fade) { c.globalAlpha = fade; c.fillStyle = '#030617'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
    frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(draw);
  return { stop: halt, skip: finish };
}
