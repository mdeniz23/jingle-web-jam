// Üç onarım prosedürü (bulmaca). Her biri bir kapsayıcıya çizilir ve onChange(valid, data) çağırır.
import { POWER_LINES, POWER_CAP, CALIB_TARGET } from './data.js?v=6';
import { lineLoad } from './engine.js?v=6';

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------------- Güç yönlendirme ----------------
export function powerPuzzle(el, ctx, onChange) {
  const lines = ctx.lines;
  const draw = () => {
    const load = lineLoad(lines);
    const pct = Math.min(100, (load / POWER_CAP) * 100);
    const over = load > POWER_CAP;
    el.innerHTML = `
      <p class="pz-intro">Yedek batarya en fazla <b>${POWER_CAP} kW</b> taşır. Hangi hatlar açık kalsın?</p>
      <div class="loadbar ${over ? 'over' : ''}" role="meter" aria-valuemin="0" aria-valuemax="${POWER_CAP}" aria-valuenow="${load}" aria-label="Toplam yük">
        <span style="width:${pct}%"></span><b>${load} / ${POWER_CAP} kW</b>
      </div>
      <div class="lines">
        ${POWER_LINES.map((l) => {
          const locked = l.id === 'lab' && ctx.labLocked;
          return `<button class="line ${lines[l.id] ? 'on' : ''}" role="switch" aria-checked="${!!lines[l.id]}" data-id="${l.id}" ${locked ? 'disabled' : ''}>
            <span class="sw" aria-hidden="true"></span>
            <span class="ln">${esc(l.label)}${l.critical ? ' <em>kritik</em>' : ''}${locked ? ' <em class="bad">kilitli</em>' : ''}</span>
            <span class="kw">${l.kw} kW</span>
          </button>`;
        }).join('')}
      </div>
      <p class="pz-status ${over ? 'bad' : 'good'}" aria-live="polite">${over ? `Aşırı yük: ${load - POWER_CAP} kW fazla.` : 'Yük kapasite içinde.'}</p>`;
    el.querySelectorAll('.line').forEach((b) =>
      b.addEventListener('click', () => { lines[b.dataset.id] = !lines[b.dataset.id]; draw(); }));
    onChange(!over, { lines: { ...lines } });
  };
  draw();
}

// ---------------- O₂ boru hattı ----------------
// Bitler: N=1 E=2 S=4 W=8
const N = 1, E = 2, S = 4, W = 8;
const rot = (m) => ((m << 1) | (m >> 3)) & 15;
export const COLS = 6, ROWS = 4;
export const SOLUTION = { '0,1': W | E, '1,1': W | N, '1,0': S | E, '2,0': W | E, '3,0': W | S, '3,1': N | S, '3,2': N | E, '4,2': W | S, '4,3': N | E, '5,3': W | N, '5,2': S | E };
const SRC = [0, 1], SINK = [5, 2];

export function newPipes() {
  const decoys = [N | S, W | E, N | E, E | S, S | W, W | N, N | E | S];
  const tiles = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      let m = SOLUTION[`${c},${r}`] ?? decoys[Math.floor(Math.random() * decoys.length)];
      const turns = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < turns; i++) m = rot(m);
      tiles.push(m);
    }
  return tiles;
}

export function flow(tiles) {
  const at = (c, r) => tiles[r * COLS + c];
  const filled = new Set();
  if (!(at(...SRC) & W)) return { filled, done: false };
  const q = [SRC];
  filled.add(SRC.join());
  const dirs = [[N, 0, -1, S], [E, 1, 0, W], [S, 0, 1, N], [W, -1, 0, E]];
  while (q.length) {
    const [c, r] = q.shift();
    for (const [bit, dx, dy, back] of dirs) {
      const nc = c + dx, nr = r + dy;
      if (!(at(c, r) & bit) || nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
      if (!(at(nc, nr) & back) || filled.has(`${nc},${nr}`)) continue;
      filled.add(`${nc},${nr}`);
      q.push([nc, nr]);
    }
  }
  const done = filled.has(SINK.join()) && !!(at(...SINK) & E);
  return { filled, done };
}

function pipeSvg(m, wet) {
  const col = wet ? '#5fd4ff' : '#8a93b8';
  const arm = { [N]: 'M30 30V0', [E]: 'M30 30H60', [S]: 'M30 30V60', [W]: 'M30 30H0' };
  const d = [N, E, S, W].filter((b) => m & b).map((b) => arm[b]).join(' ');
  return `<svg viewBox="0 0 60 60" aria-hidden="true"><path d="${d}" stroke="#1a2147" stroke-width="18" stroke-linecap="square" fill="none"/><path d="${d}" stroke="${col}" stroke-width="10" stroke-linecap="square" fill="none"/><circle cx="30" cy="30" r="7" fill="${col}"/></svg>`;
}

export function pipePuzzle(el, ctx, onChange) {
  const tiles = ctx.tiles;
  const draw = (focusIdx) => {
    const { filled, done } = flow(tiles);
    el.innerHTML = `
      <p class="pz-intro">Borulara tıklayıp döndürün. O₂ tankından kabin manifolduna kesintisiz hat kurun.</p>
      <div class="pipes" style="--cols:${COLS}">
        <div class="pend src" style="grid-row:${SRC[1] + 1}">O₂</div>
        ${tiles.map((m, i) => {
          const c = i % COLS, r = Math.floor(i / COLS);
          const wet = filled.has(`${c},${r}`);
          return `<button class="tile ${wet ? 'wet' : ''}" data-i="${i}" style="grid-column:${c + 2};grid-row:${r + 1}" aria-label="Boru ${c + 1}-${r + 1}${wet ? ', akış var' : ''}">${pipeSvg(m, wet)}</button>`;
        }).join('')}
        <div class="pend sink ${done ? 'wet' : ''}" style="grid-row:${SINK[1] + 1};grid-column:${COLS + 2}">Kabin</div>
      </div>
      <p class="pz-status ${done ? 'good' : ''}" aria-live="polite">${done ? 'Basınç testi geçti: hat kesintisiz.' : `Akış ${filled.size} boruya ulaştı.`}</p>`;
    el.querySelectorAll('.tile').forEach((b) =>
      b.addEventListener('click', () => { const i = +b.dataset.i; tiles[i] = rot(tiles[i]); draw(i); }));
    if (focusIdx !== undefined) el.querySelector(`.tile[data-i="${focusIdx}"]`)?.focus();
    onChange(done, {});
  };
  draw();
}

// ---------------- Yıldız izleyici kalibrasyonu ----------------
const STARS = [[0, 0, 4.5, 'Polaris'], [-38, 22, 2.5], [-70, 30, 2], [-92, 52, 2.6], [-60, 66, 2], [-30, 58, 2.2], [40, -40, 2], [70, -10, 1.6], [-20, -60, 1.8], [90, 50, 1.4], [20, 80, 1.6]];
const LINKS = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 2]];

export function calibPuzzle(el, ctx, onChange) {
  const v = ctx.calib;
  const T = CALIB_TARGET;
  const ax = [['pitch', 'Yunuslama (pitch)'], ['yaw', 'Sapma (yaw)'], ['roll', 'Yalpa (roll)']];
  el.innerHTML = `
    <p class="pz-intro">Kaydırıcılarla Polaris'i nişangâhın merkezine getirin ve takımyıldızını hizalayın.</p>
    <div class="calib">
      <svg class="sky" viewBox="-130 -100 260 200" role="img" aria-label="Yıldız izleyici görüntüsü">
        <rect x="-130" y="-100" width="260" height="200" fill="#050a22"/>
        <g class="cons"></g>
        <g stroke="#ffd257" stroke-width="1.2" fill="none" opacity=".9">
          <circle r="14"/><circle r="40" stroke-dasharray="4 6"/>
          <path d="M-60 0H-20M20 0H60M0 -60V-20M0 20V60"/>
        </g>
        <g class="ghost" stroke="#3ee08f" stroke-width=".8" fill="none" opacity=".35" stroke-dasharray="2 3"></g>
      </svg>
      <div class="sliders">
        ${ax.map(([k, l]) => `<label>${l} <output id="o-${k}">${v[k]}°</output>
          <input type="range" min="-30" max="30" step="1" value="${v[k]}" data-k="${k}"></label>`).join('')}
        <p class="pz-status" aria-live="polite"></p>
      </div>
    </div>`;
  const cons = el.querySelector('.cons');
  const ghost = el.querySelector('.ghost');
  ghost.innerHTML = LINKS.map(([a, b]) => `<line x1="${STARS[a][0]}" y1="${STARS[a][1]}" x2="${STARS[b][0]}" y2="${STARS[b][1]}"/>`).join('');
  const status = el.querySelector('.pz-status');
  const draw = () => {
    const dx = (v.yaw - T.yaw) * 4, dy = (T.pitch - v.pitch) * 4, rr = v.roll - T.roll;
    cons.setAttribute('transform', `translate(${dx} ${dy}) rotate(${rr})`);
    cons.innerHTML =
      LINKS.map(([a, b]) => `<line x1="${STARS[a][0]}" y1="${STARS[a][1]}" x2="${STARS[b][0]}" y2="${STARS[b][1]}" stroke="#7ea0ff" stroke-width=".8" opacity=".7"/>`).join('') +
      STARS.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${r > 4 ? '#fff6c8' : '#dfe8ff'}"/>`).join('');
    const err = Math.hypot(v.pitch - T.pitch, v.yaw - T.yaw, v.roll - T.roll);
    const ok = ['pitch', 'yaw', 'roll'].every((k) => Math.abs(v[k] - T[k]) <= T.tol);
    status.className = `pz-status ${ok ? 'good' : ''}`;
    status.textContent = ok ? 'Kilitlendi: yıldız izleyici referansı alındı.' : `Hizalama hatası: ${err.toFixed(1)}°`;
    onChange(ok, {});
  };
  el.querySelectorAll('input[type=range]').forEach((inp) =>
    inp.addEventListener('input', () => {
      v[inp.dataset.k] = +inp.value;
      el.querySelector(`#o-${inp.dataset.k}`).textContent = `${inp.value}°`;
      draw();
    }));
  draw();
}
