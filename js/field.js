// Uzun görevin kısa oyunları: hortum, dış onarımlar (kaynak, panel, anten) ve ani arızalar (yangın, yama, sigorta).
// Hepsi aynı arayüz: oyun(el, bitince) → temizleme işlevi.

const rnd = (n) => Math.floor(Math.random() * n);
const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

// ---------------- Hava kilidi: oksijen hortumunu kaska tak ----------------
export function hosePuzzle(el, done, hue = 0) {
  const W = 600, H = 340, PORT = { x: 388, y: 119 };      // kaskın ağzındaki giriş
  const plug = { x: 170, y: 290 }, keys = new Set(), events = new AbortController(), opts = { signal: events.signal };
  let on = false, air = 0, drag = false, frame, timer, last = performance.now();
  el.innerHTML = `<div class="suit"><svg viewBox="0 0 ${W} ${H}" tabindex="0" role="img" aria-label="Kask ve oksijen hortumu">
      <image href="assets/astronaut_float.png" x="0" y="0" width="222" height="320" transform="translate(556 10) scale(-1 1)" style="filter:hue-rotate(${hue}deg)"/>
            <circle class="port" cx="${PORT.x}" cy="${PORT.y}" r="24"/>
      <path class="tube back"/><path class="tube"/>
      <image href="assets/ui_tank.png" x="4" y="190" width="68" height="135"/>
      <g class="plug"><image href="assets/space_plug.png" x="-48" y="-23" width="96" height="46"/></g>
    </svg><progress max="1" value="0" aria-label="Oksijen"></progress><p class="field-note" role="status">Hortum boşta</p></div>`;
  const svg = el.querySelector('svg'), g = el.querySelector('.plug'), tubes = el.querySelectorAll('.tube');
  const note = el.querySelector('[role=status]'), meter = el.querySelector('progress');
  const move = (e) => {
    const r = svg.getBoundingClientRect();
    plug.x = (e.clientX - r.left) * W / r.width; plug.y = (e.clientY - r.top) * H / r.height;
  };
  g.addEventListener('pointerdown', (e) => { if (!on) { drag = true; svg.setPointerCapture(e.pointerId); move(e); } }, opts);
  svg.addEventListener('pointermove', (e) => { if (drag && !on) move(e); }, opts);
  for (const n of ['pointerup', 'pointercancel']) svg.addEventListener(n, () => { drag = false; }, opts);
  const dir = (k) => ({ arrowleft: 'l', a: 'l', arrowright: 'r', d: 'r', arrowup: 'u', w: 'u', arrowdown: 'd', s: 'd' })[k.toLowerCase()];
  addEventListener('keydown', (e) => { const k = dir(e.key); if (k && !e.metaKey && !e.ctrlKey) { e.preventDefault(); keys.add(k); } }, opts);
  addEventListener('keyup', (e) => keys.delete(dir(e.key)), opts);
  function draw(now) {
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    if (!on) {
      plug.x += ((keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0)) * 230 * dt;
      plug.y += ((keys.has('d') ? 1 : 0) - (keys.has('u') ? 1 : 0)) * 230 * dt;
      plug.x = Math.max(60, Math.min(W - 30, plug.x)); plug.y = Math.max(25, Math.min(H - 25, plug.y));
      if (Math.hypot(plug.x + 42 - PORT.x, plug.y - PORT.y) < 28) {
        on = true; plug.x = PORT.x - 38; plug.y = PORT.y;
        note.textContent = 'Takıldı, oksijen geliyor'; el.firstChild.classList.add('on');
      }
    } else if (air < 1) {
      air = Math.min(1, air + dt / 1.3); meter.value = air;
      if (air >= 1) { note.textContent = 'Kapak açılıyor'; timer = setTimeout(done, 450); }
    }
    const x = plug.x - 44, sag = Math.max(0, 70 - x * .12) + Math.sin(now / 500) * 5;
    const d = `M40 260C${40 + x * .35} ${260 + sag} ${x - 90} ${plug.y + sag} ${x} ${plug.y}`;
    tubes.forEach((t) => t.setAttribute('d', d));
    g.setAttribute('transform', `translate(${plug.x} ${plug.y})`);
    frame = requestAnimationFrame(draw);
  }
  draw(last);
  return () => { events.abort(); cancelAnimationFrame(frame); clearTimeout(timer); };
}

// ---------------- Gövde: çatlağı kaynakla kapat ----------------
// Çatlak, sık aralıklı noktalardan oluşan kırık bir çizgidir; her nokta kaynakla dolar.
export function newCrack() {
  const line = (x, y, to, steps, rise) => {
    const pts = [[x, y]];
    for (let i = 1; i <= steps; i++) pts.push([x + (to - x) * i / steps, Math.max(45, Math.min(275, y + rise * i + (i % 2 ? -1 : 1) * (14 + rnd(26))))]);
    return pts;
  };
  const main = line(70, 110 + rnd(90), 530, 9, rnd(7) - 3), [bx, by] = main[3 + rnd(3)];
  const branch = line(bx, by, bx + 90, 3, by > 160 ? -28 : 28);
  const dots = [];
  for (const pts of [main, branch]) {
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [cx, cy] = pts[i], n = Math.ceil(Math.hypot(cx - ax, cy - ay) / 13);
      for (let k = 0; k < n; k++) dots.push({ x: ax + (cx - ax) * k / n, y: ay + (cy - ay) * k / n, weld: 0 });
    }
    const [x, y] = pts[pts.length - 1];
    dots.push({ x, y, weld: 0 });
  }
  return { lines: [main, branch], dots };
}
export function weldAt(dots, x, y, dt) {
  for (const d of dots) if (d.weld < 1 && Math.hypot(d.x - x, d.y - y) < 17) d.weld = Math.min(1, d.weld + dt * 7);
  return dots.every((d) => d.weld >= 1);
}
export function weldPuzzle(el, done) {
  const W = 600, H = 320, { lines, dots } = newCrack();
  const torch = { x: 300, y: 160, on: false }, keys = new Set(), events = new AbortController(), opts = { signal: events.signal };
  let frame, timer, last = performance.now(), sparks = [];
  const art = Object.fromEntries(['plate', 'torch'].map((n) => { const i = new Image(); i.src = `assets/space_${n}.png`; return [n, i]; }));
  el.innerHTML = `<div class="weld"><canvas width="${W}" height="${H}" tabindex="0" aria-label="Çatlak gövde"></canvas>
    <progress max="1" value="0" aria-label="Kaynak"></progress></div>`;
  const cv = el.querySelector('canvas'), c = cv.getContext('2d'), meter = el.querySelector('progress');
  const move = (e) => { const r = cv.getBoundingClientRect(); torch.x = (e.clientX - r.left) * W / r.width; torch.y = (e.clientY - r.top) * H / r.height; };
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); move(e); torch.on = true; }, opts);
  cv.addEventListener('pointermove', (e) => {
    const { x, y } = torch;
    move(e);
    // hızlı harekette aradaki yol da kaynaklanır, ama az ısı alır
    if (torch.on) for (let k = 1; k < 4; k++) weldAt(dots, x + (torch.x - x) * k / 4, y + (torch.y - y) * k / 4, .004);
  }, opts);
  for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, () => { torch.on = false; }, opts);
  const key = (k) => k === ' ' ? 'on' : ({ arrowleft: 'l', a: 'l', arrowright: 'r', d: 'r', arrowup: 'u', w: 'u', arrowdown: 'd', s: 'd' })[k.toLowerCase()];
  addEventListener('keydown', (e) => { const k = key(e.key); if (k && !e.metaKey && !e.ctrlKey) { e.preventDefault(); keys.add(k); } }, opts);
  addEventListener('keyup', (e) => keys.delete(key(e.key)), opts);
  function draw(now) {
    const dt = Math.min(.05, (now - last) / 1000), lit = !timer && (torch.on || keys.has('on'));
    last = now;
    torch.x = Math.max(5, Math.min(W - 5, torch.x + ((keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0)) * 190 * dt));
    torch.y = Math.max(5, Math.min(H - 5, torch.y + ((keys.has('d') ? 1 : 0) - (keys.has('u') ? 1 : 0)) * 190 * dt));
    if (lit && weldAt(dots, torch.x, torch.y, dt)) timer = setTimeout(done, 900);
    meter.value = dots.reduce((n, d) => n + d.weld, 0) / dots.length;
    c.fillStyle = '#080f34'; c.fillRect(0, 0, W, H);
    if (art.plate.complete) for (const x of [0, 300]) c.drawImage(art.plate, x, 0, 300, H);
    c.lineJoin = c.lineCap = 'round';
    for (const [w, color] of [[17, '#4d5b8e'], [9, '#05091e']]) for (const l of lines) {
      c.lineWidth = w; c.strokeStyle = color; c.beginPath(); l.forEach(([x, y]) => c.lineTo(x, y)); c.stroke();
    }
    dots.forEach((d, i) => {
      if (d.weld < 1 && (i * 7 + Math.floor(now / 90)) % 23 === 0) {      // kaçan hava
        c.fillStyle = '#ffffffbb'; c.fillRect(d.x - 3 + rnd(7), d.y - 12 - rnd(26), 6, 12);
      }
      if (!d.weld) return;
      c.fillStyle = d.weld < 1 ? '#ffb547' : '#e6ecff';
      c.beginPath(); c.arc(d.x, d.y, 4 + d.weld * 6, 0, 7); c.fill();
      if (d.weld === 1) { c.fillStyle = '#7f8fc2'; c.fillRect(d.x - 1, d.y - 6, 2, 12); }
    });
    if (lit) for (let i = 0; i < 3; i++) sparks.push({ x: torch.x, y: torch.y, vx: rnd(300) - 150, vy: rnd(300) - 190, t: .35 });
    sparks = sparks.filter((s) => (s.t -= dt) > 0);
    for (const s of sparks) { s.x += s.vx * dt; s.y += s.vy * dt; c.fillStyle = s.t > .2 ? '#fff3b8' : '#ff8a3d'; c.fillRect(s.x, s.y, 4, 4); }
    if (art.torch.complete) c.drawImage(art.torch, torch.x - 2, torch.y - 12, 106, 132);
    if (lit) { c.fillStyle = '#5fd4ff88'; c.beginPath(); c.arc(torch.x, torch.y, 17 + rnd(5), 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(torch.x, torch.y, 7, 0, 7); c.fill(); }
    frame = requestAnimationFrame(draw);
  }
  draw(last);
  return () => { events.abort(); cancelAnimationFrame(frame); clearTimeout(timer); };
}

// ---------------- Güneş paneli: kırık hücreleri değiştir, kopuk kabloları bağla ----------------
export function panelPuzzle(el, done) {
  const N = 18, cells = Array(N).fill('ok'), events = new AbortController(), opts = { signal: events.signal };
  let timer;
  shuffle([...cells.keys()]).slice(0, 6).forEach((i) => { cells[i] = 'bad'; });
  const NAME = { ok: 'Sağlam hücre', bad: 'Kırık hücre, sök', gone: 'Boş yuva, yenisini tak', fresh: 'Yeni hücre' };
  function showCells() {
    el.innerHTML = `<div class="cells">${cells.map((c, i) => `<button data-c="${i}"></button>`).join('')}</div><p class="field-note" role="status">1/2 · Hücreler</p>`;
    el.querySelectorAll('[data-c]').forEach((b) => {
      const paint = () => { b.className = cells[b.dataset.c]; b.setAttribute('aria-label', NAME[b.className]); };
      paint();
      b.onclick = () => {
        const i = b.dataset.c;
        if (timer || !['bad', 'gone'].includes(cells[i])) return;
        cells[i] = cells[i] === 'bad' ? 'gone' : 'fresh';
        paint();
        if (!cells.some((c) => c === 'bad' || c === 'gone')) timer = setTimeout(() => { timer = null; showWires(); }, 600);
      };
    });
  }
  function showWires() {
    const W = 600, ROW = 72, COLORS = ['#ff4d5e', '#ffd257', '#3ee08f', '#5fd4ff', '#c49bff'], SIGN = ['●', '▲', '■', '◆', '★'];
    const left = shuffle([0, 1, 2, 3, 4]), right = shuffle([0, 1, 2, 3, 4]), joined = new Set();
    const H = ROW * 5, y = (r) => ROW * (r + .5);
    let held = null;
    const hintEl = el.parentElement?.querySelector('.task-hint');
    if (hintEl) hintEl.lastChild.textContent = ' Aynı renkli uçları birleştir: sürükle ya da sırayla bas.';
    el.innerHTML = `<div class="jbox"><div class="wires"><svg viewBox="0 0 ${W} ${H}" aria-hidden="true"></svg>
      ${[['l', left], ['r', right]].map(([s, a]) => a.map((c, r) => `<button data-s="${s}" data-k="${c}" aria-label="${s === 'l' ? 'Sol' : 'Sağ'} uç ${SIGN[c]}" style="--c:${COLORS[c]};${s === 'l' ? 'left' : 'right'}:0;top:${r * 20 + 3}%"><span>${SIGN[c]}</span></button>`).join('')).join('')}</div></div>
      <p class="field-note" role="status">2/2 · Kablolar</p>`;
    const board = el.querySelector('.wires'), svg = el.querySelector('svg');
    const cable = (a, b, c) => `<path d="M${a[0]} ${a[1]}C${(a[0] + b[0]) / 2} ${a[1] + 18} ${(a[0] + b[0]) / 2} ${b[1] + 18} ${b[0]} ${b[1]}" stroke="#080f34" stroke-width="17"/><path d="M${a[0]} ${a[1]}C${(a[0] + b[0]) / 2} ${a[1] + 18} ${(a[0] + b[0]) / 2} ${b[1] + 18} ${b[0]} ${b[1]}" stroke="${COLORS[c]}" stroke-width="10"/>`;
    const paint = (at) => {
      svg.innerHTML = COLORS.map((_, c) => {
        const a = [86, y(left.indexOf(c))], b = [W - 86, y(right.indexOf(c))];
        if (joined.has(c)) return cable(a, b, c);
        const loose = held === c && at ? at : [a[0] + 70, a[1] + 8];
        return cable(a, loose, c) + cable(b, [b[0] - 70, b[1] + 8], c);
      }).join('');
      board.querySelectorAll('button').forEach((b) => {
        b.classList.toggle('held', held === +b.dataset.k && b.dataset.s === 'l');
        b.disabled = joined.has(+b.dataset.k);
      });
    };
    const join = (k) => {
      if (held == null) return;
      if (k === held) joined.add(k);
      else { board.classList.remove('zap'); void board.offsetWidth; board.classList.add('zap'); }
      held = null;
      paint();
      if (joined.size === 5) timer = setTimeout(done, 800);
    };
    board.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || timer) return;
      if (b.dataset.s === 'l') { held = +b.dataset.k; paint(); } else join(+b.dataset.k);
    }, opts);
    let start = null;
    board.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('button[data-s=l]');
      if (b && !timer) { held = +b.dataset.k; start = [e.clientX, e.clientY]; paint(); }
    }, opts);
    addEventListener('pointermove', (e) => {
      if (!start) return;
      const r = board.getBoundingClientRect();
      paint([(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]);
    }, opts);
    addEventListener('pointerup', (e) => {
      if (!start) return;
      const moved = Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 12;
      start = null;
      const b = moved && document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.wires button[data-s=r]');
      if (b) join(+b.dataset.k);
      else { if (moved) held = null; paint(); }
    }, opts);
    paint();
  }
  showCells();
  return () => { events.abort(); clearTimeout(timer); };
}

// ---------------- Anten: dalgayı eşle ----------------
export const waveMatch = (a, b) => Math.abs(a.f - b.f) <= 2 && Math.abs(a.a - b.a) <= 3;
export function wavePuzzle(el, done) {
  const CHANNELS = 3, HOLD = 1.2;
  const target = () => ({ f: 12 + rnd(76), a: 25 + rnd(70) });
  let goal = target(), mine = { f: 50, a: 50 }, channel = 0, held = 0, frame, last = performance.now(), ended = false, timer;
  while (Math.abs(goal.f - 50) < 15) goal = target();
  el.innerHTML = `<div class="wave"><div class="console"><canvas width="600" height="300" role="img" aria-label="Hedef dalga ve anten dalgası"></canvas></div>
    <progress max="${HOLD}" value="0" aria-label="Sinyal kilidi"></progress>
    <label>Frekans <input type="range" min="0" max="100" value="50" data-w="f"></label>
    <label>Güç <input type="range" min="0" max="100" value="50" data-w="a"></label>
    <p class="field-note" role="status"></p></div>`;
  const cv = el.querySelector('canvas'), c = cv.getContext('2d'), meter = el.querySelector('progress');
  const note = el.querySelector('[role=status]');
  const inputs = [...el.querySelectorAll('input')];
  inputs.forEach((i) => (i.oninput = () => { mine[i.dataset.w] = +i.value; }));
  const say = () => { note.textContent = ended ? 'Dünya hatta!' : `Kanal ${channel + 1}/${CHANNELS}`; };
  function line(w, color, width, t) {
    c.strokeStyle = color; c.lineWidth = width; c.beginPath();
    for (let x = 0; x <= 600; x += 3) c.lineTo(x, 150 + Math.sin(x * (.012 + w.f * .0006) + t) * w.a * 1.3);
    c.stroke();
  }
  function draw(now) {
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    const ok = waveMatch(mine, goal);
    if (!ended) held = ok ? held + dt : 0;
    meter.value = held;
    c.fillStyle = '#05091e'; c.fillRect(0, 0, 600, 300);
    c.fillStyle = '#1b2a62';
    for (let x = 0; x < 600; x += 40) c.fillRect(x, 0, 1, 300);
    c.fillRect(0, 150, 600, 1);
    line(goal, '#5fd4ff', 9, now / 500);
    line(mine, ok ? '#3ee08f' : '#ffd257', 3, now / 500);
    if (held >= HOLD && !ended) {
      held = 0;
      if (++channel >= CHANNELS) { ended = true; say(); timer = setTimeout(done, 700); }
      else { const old = goal; do goal = target(); while (Math.abs(goal.f - old.f) < 18); say(); }
    }
    frame = requestAnimationFrame(draw);
  }
  say();
  draw(last);
  return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
}

// ---------------- Yangın: alevleri söndür ----------------
export function firePuzzle(el, done) {
  const N = 15;
  const hp = Array(N).fill(0);
  shuffle([...hp.keys()]).slice(0, 7).forEach((i) => { hp[i] = 2; });
  el.innerHTML = `<div class="fire">${hp.map((_, i) => `<button data-f="${i}"></button>`).join('')}</div>`;
  const cells = [...el.querySelectorAll('button')];
  let spread, timer;
  function paint(i) {
    cells[i].innerHTML = hp[i] ? `<img src="assets/fx_flame${hp[i] === 1 ? '_low' : ''}.png" alt="">` : '';
    cells[i].className = hp[i] === 1 ? 'low' : hp[i] ? 'lit' : '';
    cells[i].setAttribute('aria-label', hp[i] ? 'Alev' : 'Sönük');
  }
  cells.forEach((b, i) => {
    paint(i);
    b.onclick = () => {
      if (!hp[i]) return;
      hp[i]--;
      paint(i);
      if (hp.every((n) => !n)) { clearInterval(spread); timer = setTimeout(done, 400); }
    };
  });
  spread = setInterval(() => {
    const near = [];
    hp.forEach((n, i) => {
      if (!n) return;
      for (const [j, ok] of [[i - 1, i % 5 > 0], [i + 1, i % 5 < 4], [i - 5, i > 4], [i + 5, i < 10]]) if (ok && !hp[j]) near.push(j);
    });
    if (near.length) { const j = near[rnd(near.length)]; hp[j] = 2; paint(j); }
  }, 2000);
  return () => { clearInterval(spread); clearTimeout(timer); };
}

// ---------------- Gövde deliği: uyan yamayı seç ----------------
export const PATCH_SHAPES = [
  '50,8 92,84 8,84', '30,8 60,8 60,55 92,55 92,90 30,90', '36,6 64,6 64,36 94,36 94,64 64,64 64,94 36,94 36,64 6,64 6,36 36,36',
  '58,4 16,56 44,56 34,96 86,38 56,38', '28,10 72,10 94,50 72,90 28,90 6,50', '50,4 62,38 96,38 68,58 80,94 50,72 20,94 32,58 4,38 38,38',
  '10,22 90,22 72,80 28,80', '50,6 94,50 50,94 6,50',
];
export function patchPuzzle(el, done) {
  const ROUNDS = 3;
  let round = 0, timer;
  const poly = (i, r, cls) => `<svg viewBox="0 0 100 100" aria-hidden="true"><defs><pattern id="metal" patternUnits="userSpaceOnUse" width="100" height="100"><image href="assets/space_plate.png" x="-35" y="-35" width="170" height="168"/></pattern></defs><polygon class="${cls}" points="${PATCH_SHAPES[i]}" transform="rotate(${r} 50 50) translate(10 10) scale(.8)"/></svg>`;
  function show() {
    const options = shuffle([...PATCH_SHAPES.keys()]).slice(0, 4), right = options[rnd(4)];
    el.innerHTML = `<div class="hull"><div class="hole">${poly(right, rnd(8) * 45, 'gap')}</div>
      <div class="patches">${options.map((i, n) => `<button data-p="${i}" aria-label="Yama ${n + 1}">${poly(i, 0, 'plate')}</button>`).join('')}</div>
      <p class="field-note" role="status">Delik ${round + 1}/${ROUNDS}</p></div>`;
    el.querySelectorAll('button').forEach((b) => (b.onclick = () => {
      if (timer) return;
      const ok = +b.dataset.p === right;
      b.classList.add(ok ? 'ok' : 'bad');
      if (ok) el.querySelector('.hole').classList.add('sealed');
      timer = setTimeout(() => {
        timer = null;
        if (ok && ++round >= ROUNDS) done(); else show();
      }, ok ? 450 : 800);
    }));
  }
  show();
  return () => clearTimeout(timer);
}

// ---------------- Sigorta: ok dizisini gir ----------------
export function fusePuzzle(el, done) {
  const ROUNDS = 2, LEN = 6, DIRS = { left: 180, up: -90, down: 90, right: 0 };
  const arrow = (k) => `<img src="assets/ui_arrow.png" alt="" style="transform:rotate(${DIRS[k]}deg)">`;
  const MAP = { arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right', arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down' };
  let round = 0, at = 0, seq = [], timer;
  const events = new AbortController();
  const fresh = () => { seq = Array.from({ length: LEN }, () => Object.keys(DIRS)[rnd(4)]); at = 0; };
  el.innerHTML = `<div class="fuse"><div class="fuse-seq" aria-live="polite"></div>
    <div class="fuse-pad">${Object.keys(DIRS).map((k) => `<button data-d="${k}" aria-label="${{ left: 'Sol', up: 'Yukarı', down: 'Aşağı', right: 'Sağ' }[k]}">${arrow(k)}</button>`).join('')}</div>
    <p class="field-note" role="status"></p></div>`;
  const row = el.querySelector('.fuse-seq'), note = el.querySelector('[role=status]');
  function paint(bad) {
    row.innerHTML = seq.map((k, i) => `<span class="${i < at ? 'ok' : i === at ? 'now' : ''}">${arrow(k)}</span>`).join('');
    row.classList.toggle('bad', !!bad);
    note.textContent = `Sigorta ${Math.min(round + 1, ROUNDS)}/${ROUNDS}`;
  }
  function press(k) {
    if (timer) return;
    if (k !== seq[at]) { at = 0; paint(true); return; }
    at++;
    paint();
    if (at < LEN) return;
    timer = setTimeout(() => {
      timer = null;
      if (++round >= ROUNDS) return done();
      fresh(); paint();
    }, 350);
  }
  addEventListener('keydown', (e) => {
    const k = MAP[e.key.toLowerCase()];
    if (!k || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    press(k);
  }, { signal: events.signal });
  el.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => press(b.dataset.d)));
  fresh(); paint();
  return () => { events.abort(); clearTimeout(timer); };
}

export const FIELD = {
  suit: hosePuzzle, hull: weldPuzzle, panel: panelPuzzle, antenna: wavePuzzle,
  fire: firePuzzle, leak: patchPuzzle, fuse: fusePuzzle,
};
