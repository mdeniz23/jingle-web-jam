// Güç, yaşam destek ve yönelim bulmacaları. Her biri bir kapsayıcıya çizilir ve onChange(valid, data) çağırır.
import { POWER_LINES, POWER_CAP, CIRCUIT } from './data.js?v=22';
import { lineLoad, checkLines, bands, inBand, thawed, oxygenReady, melt, seal } from './engine.js?v=22';

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Bitler: N=1 E=2 S=4 W=8
const N = 1, E = 2, S = 4, W = 8;
const BIT = { N, E, S, W };
const DIRS = [[N, 0, -1, S], [E, 1, 0, W], [S, 0, 1, N], [W, -1, 0, E]];
const rot = (m) => ((m << 1) | (m >> 3)) & 15;
const mask = (ports) => [...ports].reduce((m, d) => m | BIT[d], 0);

// ---------------- Güç devresi ----------------
// Kart hücreleri: null (boş yuva) veya { k: parça türü, r: 0-3 çeyrek dönüş }
const C = CIRCUIT;
export const newCircuit = () => ({ cells: Array(C.cols * C.rows).fill(null), rot: { I: 0, L: 0, T: 0 }, pick: 'I' });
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
  const live = new Set(), loose = new Set();
  const remaining = Object.fromEntries(Object.entries(C.pieces).map(([k, p]) => [k, p.qty]));
  // İstemciden gelen yerleşim de aynı stok ve yuva kurallarına uymalı.
  if (!Array.isArray(cells) || cells.length !== C.cols * C.rows || cells.some((p, i) => {
    if (p == null) return false;
    const key = [i % C.cols, Math.floor(i / C.cols)].join();
    return C.fixed[key] || C.closed.includes(key) || !Object.hasOwn(C.pieces, p.k) ||
      --remaining[p.k] < 0 || !Number.isInteger(p.r) || p.r < 0 || p.r > 3;
  })) return { live, loose, lines: { invalid: true } };
  if (at(C.source.at) & BIT[C.source.side]) live.add(C.source.at);
  for (const key of live) { // Set'e gezerken eklenenler de sıraya girer
    const [c, r] = key.split(',').map(Number);
    for (const [bit, dx, dy, back] of DIRS) {
      const nc = c + dx, nr = r + dy;
      if (!(at(key) & bit)) continue;
      if (nc < 0 || nr < 0 || nc >= C.cols || nr >= C.rows) {
        if (![C.source, ...Object.values(C.outputs)].some(o => o.at === key && BIT[o.side] === bit)) loose.add(key);
      } else if (cellMask(cells, nc, nr) & back) live.add([nc, nr].join());
      else loose.add(key);
    }
  }
  const lines = {};
  for (const [id, o] of Object.entries(C.outputs)) lines[id] = live.has(o.at) && !!(at(o.at) & BIT[o.side]);
  if (loose.size) lines.loose = true;
  return { live, lines, loose };
}

function wireSvg(m, live) {
  const arm = { [N]: 'M30 30V0', [E]: 'M30 30H60', [S]: 'M30 30V60', [W]: 'M30 30H0' };
  const d = DIRS.filter(([b]) => m & b).map(([b]) => arm[b]).join(' ');
  return `<svg viewBox="0 0 60 60" aria-hidden="true"><path class="w0" d="${d}"/><path class="w1" d="${d}"/>${live ? `<path class="w2" d="${d}"/>` : ''}<rect class="pad" x="21" y="21" width="18" height="18" rx="3"/></svg>`;
}

// Şalter yayı bırakılınca geri döner. Süre kare hızından bağımsızdır.
function chargeSwitch(el, ctx, onReady) {
  const state = ctx.charge ??= { level: 0, last: performance.now() };
  el.innerHTML = `<section class="breaker">
    <div class="breaker-dial"><kbd>E</kbd></div>
    <strong role="status"></strong>
    <progress max="100" aria-label="Şalter gücü"></progress>
  </section>`;
  const box = el.querySelector('.breaker'), meter = box.querySelector('progress');
  const status = box.querySelector('strong');
  let frame;
  function paint() {
    meter.value = state.level;
    box.style.setProperty('--fill', state.level * 3.6 + 'deg');
  }
  function drain(now) {
    if (state.level >= 100) return;
    state.level = Math.max(0, state.level - Math.max(0, now - state.last) * .016);
    state.last = now;
  }
  function animate() {
    drain(performance.now());
    paint();
    if (state.level > 0 && state.level < 100) frame = requestAnimationFrame(animate);
  }
  function complete() {
    box.classList.add('charged');
    status.textContent = 'Şalter devrede';
    window.removeEventListener('keydown', press);
    onReady(true);
  }
  function press(e) {
    if (e.key.toLowerCase() !== 'e' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    drain(performance.now());
    state.level = Math.min(100, state.level + 12);
    box.classList.remove('hit');
    void box.offsetWidth;
    box.classList.add('hit');
    cancelAnimationFrame(frame);
    animate();
    if (state.level >= 100) complete();
  }
  status.textContent = 'E tuşuna art arda bas';
  animate();
  if (state.level >= 100) complete();
  else {
    onReady(false);
    window.addEventListener('keydown', press);
  }
  return () => {
    window.removeEventListener('keydown', press);
    cancelAnimationFrame(frame);
  };
}

export function powerPuzzle(el, ctx, onChange, needsCharge = false) {
  let dispose;
  const st = ctx.circuit;
  const cells = st.cells;
  const line = (id) => POWER_LINES.find((l) => l.id === id);
  let drag = null; // { k, r, from }

  const put = (i, k, r) => { if (cells[i] || piecesLeft(cells, k) < 1) return; cells[i] = { k, r }; st.rot[k] = r; };
  const turn = (i) => { cells[i].r = (cells[i].r + 1) % 4; st.rot[cells[i].k] = cells[i].r; };

  const draw = (focus) => {
    const { live, lines, loose } = powerFlow(cells);
    const errors = checkLines(lines);
    if (needsCharge && !errors.length) {
      dispose = chargeSwitch(el, ctx, ready => onChange(ready, { lines }));
      return;
    }
    ctx.charge = null;
    const load = lineLoad(lines);
    const cellHtml = cells.map((p, i) => {
      const c = i % C.cols, r = Math.floor(i / C.cols), key = `${c},${r}`;
      const pos = `grid-column:${c + 2};grid-row:${r + 2}`;
      const on = live.has(key);
      const state = loose.has(key) ? 'live loose' : on ? 'live' : '';
      if (C.closed.includes(key)) return '';
      if (C.fixed[key]) return `<div class="sock fixed ${state}" style="${pos}" role="img" aria-label="Lehimli hat${on ? ', enerjili' : ''}">${wireSvg(mask(C.fixed[key]), on)}</div>`;
      const what = p ? `${C.pieces[p.k].label}, ${p.r * 90} derece${on ? ', enerjili' : ''}` : 'boş';
      return `<button class="sock ${p ? 'has' : ''} ${state}" style="${pos}" data-i="${i}" data-f="c${i}" draggable="${!!p}" aria-label="Yuva ${c + 1}-${r + 1}: ${what}">${p ? wireSvg(pieceMask(p.k, p.r), on) : ''}</button>`;
    }).join('');
    const outHtml = Object.entries(C.outputs).map(([id, o]) => {
      const [c, r] = o.at.split(',').map(Number), l = line(id);
      const pos = { E: [C.cols + 2, r + 2], N: [c + 2, 1], S: [c + 2, C.rows + 2] }[o.side];
      const state = !lines[id] ? '' : l.faulty ? 'short' : 'live';
      return `<div class="term ${state} ${l.faulty ? 'faulty' : l.critical ? 'need' : ''} ${{ N: 'up', S: 'down' }[o.side] || ''}" style="grid-column:${pos[0]};grid-row:${pos[1]}"><b>${esc(l.short || l.label)}</b><i class="sr">${l.faulty ? 'arızalı, enerji vermeyin' : l.critical ? 'gerekli' : 'isteğe bağlı'}</i></div>`;
    }).join('');
    el.innerHTML = `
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
  return () => dispose?.();
}

// ---------------- O₂ dolumu ----------------
// Piksel çizimleri: gövde, seviye camı, bağlantı ağzı ve kırağı.
function cylinder(i) {
  return `<div class="ox-tank">
    <div class="ox-label" aria-hidden="true"><i></i><b></b></div>
    <div class="ox-shell">
      <svg viewBox="0 0 100 170" shape-rendering="crispEdges" aria-hidden="true">
        <path fill="#030a20" d="M30 0H70V8H78V14H86V22H92V142H86V150H72V156H28V150H14V142H8V22H14V14H22V8H30Z"/>
        <path fill="#50638c" d="M34 4H66V12H76V18H82V26H88V138H82V146H68V152H32V146H18V138H12V26H18V18H24V12H34Z"/>
        <path fill="#b6d3ec" d="M34 4H66V12H76V18H82V26H88V34H12V26H18V18H24V12H34ZM12 128H88V136H12Z"/>
        <path fill="#7389b0" d="M12 34H88V128H12Z"/>
        <path fill="#dbeefd" d="M18 26H24V136H18ZM28 14H44V20H28Z"/>
        <path fill="#364779" d="M76 30H88V128H76ZM12 34H88V38H12ZM12 120H88V126H12Z"/>
        <rect x="26" y="28" width="48" height="104" fill="#091630"/>
        <rect x="30" y="32" width="40" height="96" fill="#102b49"/>
        <rect class="ox-liquid" x="30" y="32" width="40" height="96" fill="#00acd8"/>
        <g class="ox-bubbles" fill="#b3fcff"><rect x="42" y="105" width="4" height="4"/><rect x="54" y="87" width="5" height="5"/><rect x="47" y="117" width="3" height="3"/></g>
        <path stroke="#a7eeff" stroke-width="2" d="M30 44h9m-9 12h5m-5 12h9m-9 12h5m-5 12h9m-9 12h5m-5 12h9"/>
        <path fill="#fff" opacity=".17" d="M60 32H66V128H60Z"/>
        <text x="51" y="86" text-anchor="middle" fill="white" font-family="monospace" font-weight="bold" font-size="17">O₂</text>
        <path fill="#071129" d="M36 142H64V170H36Z"/><path fill="#8a9abb" d="M40 146H60V166H40Z"/>
        <path class="ox-port" d="M44 150H56V162H44Z"/>
      </svg>
      <div class="ox-ice">${['üst', 'orta', 'alt'].map((part, r) => `
        <button type="button" data-ice="${i * 3 + r}" aria-label="Tüp ${i + 1}, ${part} buzu erit">
          <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
            <path fill="#59bdeb" d="M0 8H6V3H30V0H72V4H96V9H100V32H90V38H79V34H65V40H32V35H10V31H0Z"/>
            <path fill="#a4efff" d="M3 10H9V5H32V2H70V6H93V12H97V26H82V32H66V28H45V34H23V27H3Z"/>
            <path fill="#e8fdff" d="M10 7H30L9 24H4V14ZM40 5H51L25 27H15ZM78 8H91L73 25H60Z"/>
            <path fill="none" stroke="#509ed9" stroke-width="2" d="M58 0L49 12 60 16 44 32M54 22L68 24 71 32"/>
          </svg>
        </button>`).join('')}</div>
      <button type="button" class="ox-connect" data-tank="${i}" aria-label="Hortumu ${i + 1}. tüpe bağla"></button>
    </div>
  </div>`;
}

export function oxygenPuzzle(el, tanks, onChange) {
  el.innerHTML = `<section class="ox" aria-label="Oksijen dolum istasyonu">
    <div class="ox-head sr"><strong></strong><span></span></div>
    <div class="ox-rack">
      ${tanks.map((_, i) => cylinder(i)).join('')}
      <svg class="ox-hold" viewBox="0 0 44 48" aria-hidden="true">
        <circle cx="15" cy="11" r="9" fill="#ffd25766" stroke="#ffd257" stroke-width="2"/>
        <path fill="#fff" stroke="#071129" stroke-width="2.5" stroke-linejoin="round" d="M12 28V11a3 3 0 0 1 6 0v11-3a3 3 0 0 1 6 0v3a3 3 0 0 1 6 0v2a3 3 0 0 1 6 0v9l-4 11H15L5 30q-2-5 3-5Z"/>
      </svg>
      <svg class="ox-hose" aria-hidden="true"><path/><path/><path/></svg>
      <button class="ox-plug" type="button" aria-label="Dolum hortumu" title="Bir tüpe sürükle">⬆</button>
    </div>
    <div class="ox-panel">
      <div class="ox-gauge"><div class="ox-band"></div><i></i></div>
      <div class="ox-readout sr"><span></span><b></b></div>
      <button class="ox-valve" type="button" aria-label="Vanayı basılı tut, yeşilde bırak">
        <svg viewBox="0 0 80 32" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true">
          <circle cx="40" cy="16" r="13"/><circle cx="40" cy="16" r="4"/>
          <path d="M40 3v9m-11 10 8-4m14 4-8-4M8 7l8 9-8 9M72 7l-8 9 8 9"/>
        </svg>
      </button>
    </div>
    <p class="ox-tip sr" role="status"></p>
  </section>`;
  const $ = s => el.querySelector(s);
  const root = $('.ox'), rack = $('.ox-rack'), valve = $('.ox-valve'), plug = $('.ox-plug');
  const blocks = [...el.querySelectorAll('[data-ice]')];
  const shells = [...el.querySelectorAll('.ox-tank')];
  const tip = $('.ox-tip');
  const events = new AbortController();
  const listen = (target, name, fn) => target.addEventListener(name, fn, { signal: events.signal });
  let selected = -1, pressure = 0, heat = 0, action = null, frame, last;
  let complete = oxygenReady(tanks);
  const frozen = () => !tanks.every(thawed);
  const label = i => 'T–0' + (i + 1);
  const tell = msg => { if (tip.textContent !== msg) tip.textContent = msg; };

  function hose(x, y) {
    const r = rack.getBoundingClientRect();
    const sx = r.width / 2, sy = r.height + 4;
    if (x == null && selected >= 0) {
      const b = shells[selected].querySelector('.ox-shell').getBoundingClientRect();
      x = b.left + b.width / 2 - r.left;
      y = b.bottom - r.top - 7;
    }
    x ??= sx; y ??= sy - 30;
    const d = `M${sx} ${sy} C${sx} ${sy - 25} ${x} ${Math.min(sy, y + 72)} ${x} ${y}`;
    for (const path of el.querySelectorAll('.ox-hose path')) path.setAttribute('d', d);
    plug.style.left = x + 'px';
    plug.style.top = y + 'px';
  }

  function gauge() {
    const cold = frozen();
    const p = Math.round(cold ? heat : pressure);
    const [low, high] = bands[selected] || [0, 0];
    $('.ox-band').style.cssText = `left:${low}%;width:${high-low}%`;
    $('.ox-gauge i').style.left = p + '%';
    $('.ox-readout b').textContent = '%' + p;
    $('.ox-readout span').textContent = cold ? 'Isıtıcı sıcaklığı' :
      selected < 0 ? 'Vana kapalı' : `${label(selected)} · Hedef %${low}–${high}`;
    root.classList.toggle('in-band', selected >= 0 && inBand(p, selected));
    if (selected >= 0) shells[selected].style.setProperty('--level', Math.min(1, p / high));
  }

  function paint() {
    const cold = frozen();
    complete = oxygenReady(tanks);
    root.classList.toggle('frozen', cold);
    root.classList.toggle('ready', complete);
    $('.ox-head strong').textContent = cold ? '01 / Buz çözme' : complete ? 'O₂ hazır' : '02 / Tüp dolumu';
    const count = tanks.filter(t => cold ? thawed(t) : t.pressure).length;
    $('.ox-head span').textContent = count + ' / 3 tüp';
    shells.forEach((s, i) => {
      const t = tanks[i];
      s.classList.toggle('connected', selected === i);
      s.classList.toggle('sealed', !!t.pressure);
      s.style.setProperty('--level', t.pressure ? 1 : 0);
      s.querySelector('b').textContent = t.pressure ? '✓' : '';
      s.querySelector('.ox-connect').hidden = cold || !!t.pressure;
      s.querySelector('.ox-connect').setAttribute('aria-pressed', selected === i);
      t.ice.forEach((v, j) => {
        const b = blocks[i * 3 + j];
        b.disabled = !v;
        b.style.opacity = v ? 0.25 + 0.75 * v : 0;
      });
    });
    const firstIce = blocks.find(b => !b.disabled);
    if (firstIce) firstIce.append($('.ox-hold'));
    valve.disabled = selected < 0;
    if (!cold && !complete) hose();
    gauge();
    tell(cold ? 'Buzları basılı tutarak erit. Isıtıcıyı bir parçadan diğerine kaydır.' :
      complete ? 'Üç tüp de doldu. Onarım planını başlatabilirsin.' :
      selected < 0 ? 'Hortumu boş bir tüpe sürükle veya tüpe dokun.' :
      'Vanayı basılı tut. İbre yeşil aralığa girince bırak.');
  }

  function connect(i) {
    if (action || frozen() || !tanks[i] || tanks[i].pressure) return;
    selected = i;
    root.classList.remove('miss');
    paint();
  }

  function stop(commit = false) {
    if (!action) return;
    const { kind } = action;
    action = null;
    cancelAnimationFrame(frame);
    root.classList.remove('pumping', 'dragging');
    $('.heating')?.classList.remove('heating');
    const value = Math.round(pressure);
    const ok = kind === 'fill' && commit && seal(tanks, selected, value);
    pressure = heat = 0;
    if (ok) selected = -1;
    paint();
    if (kind === 'fill' && commit && !ok) {
      root.classList.add('miss');
      tell(value < bands[selected][0] ? 'Basınç düşük. Vanayı biraz daha uzun tut.' : 'Fazla basınç tahliye edildi. Bu tüpü tekrar doldur.');
    }
    if (ok && complete) onChange(true, { tanks });
  }

  function tick(now) {
    const dt = Math.min(0.08, (now - last) / 1000);
    last = now;
    if (action.kind === 'heat') {
      const n = action.n;
      if (n >= 0) {
        const i = Math.floor(n / 3), j = n % 3;
        const ice = tanks[i].ice;
        heat = Math.min(100, heat + dt * 95);
        if (ice[j]) {
          melt(tanks, i, j, dt);
          blocks[n].style.opacity = 0.25 + 0.75 * ice[j];
          if (!ice[j]) {
            // Tuşla oynarken bir sonraki buz parçasına geç.
            const keyboard = action.id === 'key';
            if (!frozen() || keyboard) {
              stop();
              if (keyboard) (blocks.find(b => !b.disabled) || $('.ox-connect'))?.focus();
              return;
            }
            paint();
            tell('Parça çözüldü. Isıtıcıyı kaydır veya bırak.');
          }
        }
        if (heat >= 100) {
          stop();
          root.classList.add('miss');
          tell('Isıtıcı fazla ısındı ve kapandı. Diğer buz parçasına geç.');
          return;
        }
      }
    } else {
      pressure += dt * 37;
      if (Math.round(pressure) > bands[selected][1]) return stop(true);
      if (inBand(Math.round(pressure), selected)) tell('Şimdi bırak!');
    }
    gauge();
    frame = requestAnimationFrame(tick);
  }

  function start(target, id) {
    if (action || complete || !target) return;
    root.classList.remove('miss');
    if (target === valve && selected >= 0) {
      action = { kind: 'fill', id };
      root.classList.add('pumping');
    } else if (target === plug && !frozen()) {
      action = { kind: 'drag', id };
      root.classList.add('dragging');
      return;
    } else if (target.hasAttribute('data-ice') && !target.disabled) {
      action = { kind: 'heat', id, n: Number(target.dataset.ice) };
      target.classList.add('heating');
    } else return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }
  function hit(e, items) {
    return items.findIndex(b => {
      const r = b.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    });
  }
  shells.forEach((s, i) => listen(s.querySelector('.ox-connect'), 'click', () => connect(i)));
  listen(root, 'pointerdown', e => {
    if (e.button !== 0 || action) return;
    start(e.target.closest('button'), e.pointerId);
    if (action) root.setPointerCapture(e.pointerId);
  });
  listen(root, 'pointermove', e => {
    if (action?.id !== e.pointerId) return;
    if (action.kind === 'drag') {
      const r = rack.getBoundingClientRect();
      hose(Math.max(0, Math.min(r.width, e.clientX - r.left)), Math.max(0, Math.min(r.height, e.clientY - r.top)));
    } else if (action.kind === 'heat') {
      const next = hit(e, blocks);
      if (next === action.n) return;
      blocks[action.n]?.classList.remove('heating');
      action.n = next;
      heat = 0;
      if (next >= 0 && !blocks[next].disabled) blocks[next].classList.add('heating');
    }
  });
  listen(root, 'pointerup', e => {
    if (action?.id !== e.pointerId) return;
    const drag = action.kind === 'drag';
    stop(true);
    if (drag) connect(hit(e, shells));
  });
  for (const name of ['lostpointercapture', 'pointercancel']) {
    listen(root, name, e => { if (action?.id === e.pointerId) stop(); });
  }
  listen(root, 'keydown', e => {
    if (![' ', 'Enter'].includes(e.key) || !e.target.matches('[data-ice], .ox-valve')) return;
    e.preventDefault();
    if (!e.repeat) start(e.target, 'key');
  });
  listen(root, 'keyup', e => {
    if (action?.id === 'key' && [' ', 'Enter'].includes(e.key)) stop(true);
  });
  listen(root, 'focusout', () => { if (action?.id === 'key') stop(); });
  listen(window, 'blur', () => stop());
  listen(window, 'resize', () => { if (!frozen() && !complete) hose(); });
  paint();
  onChange(complete, { tanks });
  return () => { cancelAnimationFrame(frame); events.abort(); };
}

// Dünya araması ve jiroskop
const LIMIT = 6, HOLD = 4;
export function stepGyro(v, input, dt) {
  v.time += dt;
  const drift = 25 * Math.sin(v.time * 2.4) + 12 * Math.cos(v.time * 4.1) + v.angle * .65;
  v.speed += (input * 99 + drift - 2.4 * v.speed) * dt;
  v.angle = Math.max(-55, Math.min(55, v.angle + v.speed * dt));
  if (Math.abs(v.angle) === 55) v.speed = 0;
  v.stable = Math.max(0, v.stable + (Math.abs(v.angle) <= LIMIT ? dt : -dt * 1.5));
  if (v.stable >= HOLD - 1e-8) Object.assign(v, { done: true, angle: 0, speed: 0, stable: HOLD });
}

function globe(c, x, y, r) {
  c.save();
  c.translate(x, y);
  c.scale(r / 40, r / 40);
  c.shadowColor = '#51cfff'; c.shadowBlur = 18;
  c.fillStyle = '#91faff'; c.beginPath(); c.arc(0, 0, 40, 0, 2 * Math.PI); c.fill();
  c.shadowBlur = 0;
  c.beginPath(); c.arc(0, 0, 38, 0, 2 * Math.PI); c.clip();
  c.fillStyle = '#197ddd'; c.fillRect(-40, -40, 80, 80);
  c.fillStyle = '#56db98';
  for (const [a,b,w,h] of [[-36,-24,26,10],[-32,-15,16,13],[-23,-3,9,7],[-16,3,20,11],[-12,14,10,12],[-10,26,5,5],[9,-24,30,12],[1,-13,19,7],[4,-3,22,13],[11,10,9,13],[26,20,10,6]]) c.fillRect(a,b,w,h);
  c.fillStyle = '#e2fcff';
  for (const [a,b,w] of [[-20,-36,40],[-32,-19,14],[-16,-22,12],[6,-4,26],[-29,9,15],[-17,6,9],[-7,31,20]]) c.fillRect(a,b,w,3);
  c.fillStyle = '#08135e77'; c.beginPath(); c.arc(-15,-12,46,0,Math.PI*2); c.rect(-40,-40,80,80); c.fill('evenodd');
  c.restore();
}

export function calibPuzzle(el, v, onChange) {
  if (!v.target) Object.assign(v, {
    target: [62 + Math.random() * 476, 55 + Math.random() * 190],
    angle: Math.random() < .5 ? -24 : 24, speed: 0, time: 0, stable: 0
  });
  el.innerHTML = `<div class="gyro">
    <canvas width="600" height="300" aria-label="Yönelim ekranı"></canvas>
    <progress max="4" aria-label="Dengede kalma süresi"></progress>
    <div class="gyro-info"><span role="status"></span><output aria-live="off"></output></div>
  </div>`;
  const cv = el.querySelector('canvas'), c = cv.getContext('2d');
  const meter = el.querySelector('progress'), readout = el.querySelector('output');
  const events = new AbortController(), opts = { signal: events.signal }, held = new Set();
  let last = performance.now(), frame, pointer = null;
  function phase() {
    cv.style.cursor = v.found ? 'default' : 'crosshair';
    meter.hidden = !v.found;
    el.querySelector('[role=status]').textContent = v.done ? 'Yönelim sabitlendi' :
      v.found ? 'A / D  veya  ← / →  ile 4 sn yeşil aralıkta kal' : 'Işığı fareyle gezdir ve Dünya’yı bul';
  }
  function search(e) {
    if (v.found) return;
    const r = cv.getBoundingClientRect();
    const x = (e.clientX - r.left) * 600 / r.width, y = (e.clientY - r.top) * 300 / r.height;
    pointer = [x, y];
    if (Math.hypot(x - v.target[0], y - v.target[1]) <= 35) {
      v.found = true;
      phase();
    }
  }
  cv.addEventListener('pointermove', search, opts);
  cv.addEventListener('pointerdown', search, opts);
  cv.addEventListener('pointerleave', () => { pointer = null; }, opts);
  for (const type of ['keydown','keyup']) window.addEventListener(type, e => {
    if (!v.found || v.done || e.altKey || e.metaKey || e.ctrlKey) return;
    const k = e.key.toLowerCase();
    if (!['a','d','arrowleft','arrowright'].includes(k)) return;
    e.preventDefault();
    if (type === 'keydown') held.add(k); else held.delete(k);
  }, opts);
  window.addEventListener('blur', () => held.clear(), opts);
  const stars = Array.from({length: 135}, () => [Math.random()*600, Math.random()*300]);
  const station = document.querySelector('#stage .bg');
  const patches = ['fix_nose','fix_fin','fix_hatch','fix_light'].map(id => document.getElementById(id));
  function draw(now) {
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    c.fillStyle = '#05091e'; c.fillRect(0,0,600,300);
    stars.forEach(([x,y],i) => {
      c.fillStyle = i % 5 ? '#566cae' : '#c0e6ff';
      c.fillRect(x,y,2,2);
    });
    if (!v.found) {
      globe(c,...v.target,35);
      c.fillStyle = '#010310';
      if (pointer) {
        const light = c.createRadialGradient(...pointer,37,...pointer,99);
        light.addColorStop(0,'#01031000'); light.addColorStop(1,'#010310');
        c.fillStyle = light;
      }
      c.fillRect(0,0,600,300);
    } else {
      if (!v.done) {
        const left = held.has('a') || held.has('arrowleft'), right = held.has('d') || held.has('arrowright');
        stepGyro(v, Number(right) - Number(left), dt);
        if (v.done) { phase(); onChange(true, {}); }
      }
      const color = Math.abs(v.angle) <= LIMIT ? '#51f6a5' : '#ffbc5c';
      globe(c,300,581,334);
      c.save(); c.translate(300,163);
      c.lineWidth = 3;
      c.strokeStyle = '#546aa9'; c.beginPath(); c.arc(0,0,127,-2.63,-.51); c.stroke();
      for (let i=-55; i<=55; i+=5) {
        c.save(); c.rotate(i*Math.PI/180);
        c.fillStyle = Math.abs(i) <= LIMIT ? '#51f6a5' : '#a6c9ff';
        c.fillRect(-1,-132,2,i%10 ? 9 : 16);
        c.restore();
      }
      c.strokeStyle = '#51f6a5'; c.lineWidth = 6; c.beginPath(); c.arc(0,0,127,-Math.PI/2-LIMIT*Math.PI/180,-Math.PI/2+LIMIT*Math.PI/180); c.stroke();
      c.fillStyle = '#8abffc'; c.fillRect(-173,0,100,2); c.fillRect(73,0,100,2);
      c.rotate(v.angle*Math.PI/180);
      c.fillStyle = color; c.fillRect(-3,-124,6,25); c.fillRect(-127,-2,254,4);
      // Aynı kapsülün istasyon ve onarım katmanlarını jiroskopta da kullan.
      c.scale(.76,.76); c.translate(-940,-157);
      c.beginPath();
      for (const [x,y] of [[940,45],[962,72],[974,100],[974,175],[1005,204],[1005,249],[972,234],[977,264],[903,264],[909,234],[875,249],[875,204],[906,175],[906,100],[918,72]]) c.lineTo(x,y);
      c.closePath(); c.clip();
      if (station.naturalWidth) c.drawImage(station,870,40,145,230,870,40,145,230);
      for (const p of patches) {
        if (p.naturalWidth) c.drawImage(p,parseFloat(p.style.left),parseFloat(p.style.top));
      }
      c.restore();
      meter.value = v.stable;
      readout.style.color = color;
      readout.textContent = Math.round(v.angle) + '° · ' + v.stable.toFixed(1) + ' s';
    }
    if (!v.done) frame = requestAnimationFrame(draw);
  }
  phase();
  onChange(!!v.done, {});
  draw(last);
  return () => { events.abort(); cancelAnimationFrame(frame); };
}
