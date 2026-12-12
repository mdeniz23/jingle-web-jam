// Üç onarım prosedürü (bulmaca). Her biri bir kapsayıcıya çizilir ve onChange(valid, data) çağırır.
import { POWER_LINES, POWER_CAP, CALIB_TARGET, CIRCUIT } from './data.js?v=7';
import { lineLoad, checkLines } from './engine.js?v=7';

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Bitler: N=1 E=2 S=4 W=8 (boru hattı ve devre kartı ortak kullanır)
const N = 1, E = 2, S = 4, W = 8;
const BIT = { N, E, S, W };
const DIRS = [[N, 0, -1, S], [E, 1, 0, W], [S, 0, 1, N], [W, -1, 0, E]];
const rot = (m) => ((m << 1) | (m >> 3)) & 15;
const mask = (ports) => [...ports].reduce((m, d) => m | BIT[d], 0);

// ---------------- Güç devresi ----------------
// Kart hücreleri: null (boş yuva) veya { k: parça türü, r: 0-3 çeyrek dönüş }
const C = CIRCUIT;
export const newCircuit = () => ({ cells: Array(C.cols * C.rows).fill(null), rot: { I: 0, L: 0, T: 0, X: 0 }, pick: 'I' });
export const copyCells = (cells) => cells.map((p) => p && { ...p });
export const piecesLeft = (cells, k) => C.pieces[k].qty - cells.filter((p) => p?.k === k).length;

function pieceMask(k, r) {
  let m = mask(C.pieces[k].ports);
  for (let i = 0; i < r; i++) m = rot(m);
  return m;
}
export function cellMask(cells, c, r) {
  const key = `${c},${r}`;
  if (C.fixed[key]) return mask(C.fixed[key]);
  const p = cells[r * C.cols + c];
  return p ? pieceMask(p.k, p.r) : 0;
}

// Kaynaktan başlayıp birbirine bakan uçları izler; enerjili hücreleri ve beslenen hatları döndürür.
export function powerFlow(cells) {
  const at = (key) => cellMask(cells, ...key.split(',').map(Number));
  const live = new Set();
  if (at(C.source.at) & BIT[C.source.side]) live.add(C.source.at);
  for (const key of live) { // Set'e gezerken eklenenler de sıraya girer
    const [c, r] = key.split(',').map(Number);
    for (const [bit, dx, dy, back] of DIRS) {
      const nc = c + dx, nr = r + dy;
      if (nc < 0 || nr < 0 || nc >= C.cols || nr >= C.rows) continue;
      if (at(key) & bit && cellMask(cells, nc, nr) & back) live.add(`${nc},${nr}`);
    }
  }
  const lines = {};
  for (const [id, o] of Object.entries(C.outputs)) lines[id] = live.has(o.at) && !!(at(o.at) & BIT[o.side]);
  return { live, lines };
}

function wireSvg(m, live) {
  const arm = { [N]: 'M30 30V0', [E]: 'M30 30H60', [S]: 'M30 30V60', [W]: 'M30 30H0' };
  const d = DIRS.filter(([b]) => m & b).map(([b]) => arm[b]).join(' ');
  return `<svg viewBox="0 0 60 60" aria-hidden="true"><path class="w0" d="${d}"/><path class="w1" d="${d}"/>${live ? `<path class="w2" d="${d}"/>` : ''}<rect class="pad" x="21" y="21" width="18" height="18" rx="3"/></svg>`;
}

export function powerPuzzle(el, ctx, onChange) {
  const st = ctx.circuit;
  const cells = st.cells;
  const line = (id) => POWER_LINES.find((l) => l.id === id);
  let drag = null; // { k, r, from }

  const put = (i, k, r) => { if (cells[i] || piecesLeft(cells, k) < 1) return; cells[i] = { k, r }; st.rot[k] = r; };
  const turn = (i) => { cells[i].r = (cells[i].r + 1) % 4; st.rot[cells[i].k] = cells[i].r; };

  const draw = (focus) => {
    const { live, lines } = powerFlow(cells);
    const errors = checkLines(lines);
    const load = lineLoad(lines);
    const cellHtml = cells.map((p, i) => {
      const c = i % C.cols, r = Math.floor(i / C.cols), key = `${c},${r}`;
      const pos = `grid-column:${c + 2};grid-row:${r + 2}`;
      const on = live.has(key);
      if (C.closed.includes(key)) return '';
      if (C.fixed[key]) return `<div class="sock fixed ${on ? 'live' : ''}" style="${pos}" role="img" aria-label="Lehimli hat${on ? ', enerjili' : ''}">${wireSvg(mask(C.fixed[key]), on)}</div>`;
      const what = p ? `${C.pieces[p.k].label}, ${p.r * 90} derece${on ? ', enerjili' : ''}` : 'boş';
      return `<button class="sock ${p ? 'has' : ''} ${on ? 'live' : ''}" style="${pos}" data-i="${i}" data-f="c${i}" draggable="${!!p}" aria-label="Yuva ${c + 1}-${r + 1}: ${what}">${p ? wireSvg(pieceMask(p.k, p.r), on) : ''}</button>`;
    }).join('');
    const outHtml = Object.entries(C.outputs).map(([id, o]) => {
      const [c, r] = o.at.split(',').map(Number), l = line(id);
      const pos = { E: [C.cols + 2, r + 2], N: [c + 2, 1], S: [c + 2, C.rows + 2] }[o.side];
      const state = !lines[id] ? '' : l.faulty ? 'short' : 'live';
      return `<div class="term ${state} ${l.faulty ? 'faulty' : ''} ${{ N: 'up', S: 'down' }[o.side] || ''}" style="grid-column:${pos[0]};grid-row:${pos[1]}"><b>${esc(l.short || l.label)}</b><span>${l.faulty ? 'arızalı' : l.critical ? 'gerekli' : 'isteğe bağlı'}</span></div>`;
    }).join('');
    el.innerHTML = `
      <p class="pz-intro">Enerjiyi bataryadan sağdaki <b>üç çıkışa</b> ulaştırın. <b class="bad">Lab'a enerji vermeyin.</b></p>
      <div class="board" style="--cols:${C.cols}">
        <div class="term src live" style="grid-column:1;grid-row:${+C.source.at.split(',')[1] + 2}"><b>Batarya</b><span>${load} / ${POWER_CAP} kW</span></div>
        ${cellHtml}${outHtml}
      </div>
      <div class="tray" role="group" aria-label="Devre parçaları">
        ${Object.entries(C.pieces).map(([k, p]) => {
          const n = piecesLeft(cells, k);
          return `<button data-k="${k}" data-f="t${k}" aria-pressed="${st.pick === k}" draggable="${n > 0}" ${n ? '' : 'disabled'}>${wireSvg(pieceMask(k, st.rot[k]), false)}<span>${p.label}<b>× ${n}</b></span></button>`;
        }).join('')}
        <button data-k="del" data-f="tdel" aria-pressed="${st.pick === 'del'}"><i aria-hidden="true">✂</i><span>Sök</span></button>
      </div>
      <p class="note">Parça seçin, boş yuvaya tıklayın. Takılı parçaya tıklayınca döner.</p>
      <p class="pz-status ${errors.length ? 'bad' : 'good'}" aria-live="polite">${errors[0] || 'Devre tamam!'}</p>`;

    el.querySelectorAll('[data-k]').forEach((b) => {
      const k = b.dataset.k;
      b.onclick = () => { st.pick = k; draw(b.dataset.f); };
      b.ondragstart = (e) => { drag = { k, r: st.rot[k], from: null }; e.dataTransfer.setData('text/plain', k); };
    });
    el.querySelectorAll('button.sock').forEach((b) => {
      const i = +b.dataset.i;
      const remove = () => { cells[i] = null; draw(b.dataset.f); };
      b.onclick = () => {
        if (st.pick === 'del') cells[i] = null;
        else if (cells[i]) turn(i);
        else put(i, st.pick, st.rot[st.pick]);
        draw(b.dataset.f);
      };
      b.oncontextmenu = (e) => { e.preventDefault(); remove(); };
      b.onkeydown = (e) => { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); } };
      b.ondragstart = (e) => { drag = { ...cells[i], from: i }; e.dataTransfer.setData('text/plain', drag.k); };
      b.ondragover = (e) => { if (drag && !cells[i]) e.preventDefault(); };
      b.ondrop = (e) => {
        e.preventDefault();
        if (!drag || cells[i]) return;
        if (drag.from !== null) cells[drag.from] = null;
        put(i, drag.k, drag.r);
        drag = null;
        draw(b.dataset.f);
      };
    });
    const tray = el.querySelector('.tray');
    tray.ondragover = (e) => { if (drag && drag.from !== null) e.preventDefault(); };
    tray.ondrop = (e) => { e.preventDefault(); if (drag && drag.from !== null) { cells[drag.from] = null; drag = null; draw(); } };
    if (focus) el.querySelector(`[data-f="${focus}"]`)?.focus();
    onChange(!errors.length, { lines });
  };
  el.ondragend = () => { drag = null; };
  draw();
}

// ---------------- O₂ boru hattı ----------------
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
  while (q.length) {
    const [c, r] = q.shift();
    for (const [bit, dx, dy, back] of DIRS) {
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
