// Harita: yürünebilir alanlar, yol bulma ve oyuncu hareketi. Koordinatlar station.png pikselleri (1160×665).
export const MAP_W = 1160, MAP_H = 665;

const R = (x, y, w, h) => ({ x, y, w, h });
const inR = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

const CORRIDOR = R(18, 58, 1124, 592);
const BLOCKED = [
  R(32, 180, 290, 352),    // güç odası
  R(338, 30, 414, 238),    // O₂ odası
  R(752, 328, 378, 266),   // navigasyon odası
  R(872, 30, 136, 236),    // kapsül gövdesi
];
const OPEN = [
  R(88, 380, 200, 108),    // güç odası içi
  R(282, 392, 44, 46),     // güç kapısı
  R(368, 150, 360, 80),    // O₂ odası içi
  R(512, 222, 70, 50),     // O₂ kapısı
  R(786, 446, 296, 100),   // nav odası içi
  R(744, 448, 50, 46),     // nav kapısı
];

export function walkable(p) {
  if (OPEN.some((r) => inR(p, r))) return true;
  return inR(p, CORRIDOR) && !BLOCKED.some((r) => inR(p, r));
}

// --- ızgara üzerinde A* ---
const CELL = 8;
const GW = Math.ceil(MAP_W / CELL), GH = Math.ceil(MAP_H / CELL);
const grid = new Uint8Array(GW * GH);
for (let gy = 0; gy < GH; gy++)
  for (let gx = 0; gx < GW; gx++)
    grid[gy * GW + gx] = walkable({ x: gx * CELL + CELL / 2, y: gy * CELL + CELL / 2 }) ? 1 : 0;

function nearestWalkable(gx, gy) {
  for (let r = 0; r < 30; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const x = gx + dx, y = gy + dy;
        if (x >= 0 && y >= 0 && x < GW && y < GH && grid[y * GW + x]) return [x, y];
      }
  return null;
}

export function findPath(from, to) {
  const s = nearestWalkable(Math.floor(from.x / CELL), Math.floor(from.y / CELL));
  const g = nearestWalkable(Math.floor(to.x / CELL), Math.floor(to.y / CELL));
  if (!s || !g) return [];
  const key = (x, y) => y * GW + x;
  const open = new Map([[key(...s), { x: s[0], y: s[1], g: 0, f: 0, p: null }]]);
  const closed = new Map();
  const h = (x, y) => Math.hypot(x - g[0], y - g[1]);
  while (open.size) {
    let cur = null;
    for (const n of open.values()) if (!cur || n.f < cur.f) cur = n;
    open.delete(key(cur.x, cur.y));
    closed.set(key(cur.x, cur.y), cur);
    if (cur.x === g[0] && cur.y === g[1]) {
      const pts = [];
      for (let n = cur; n; n = n.p) pts.push({ x: n.x * CELL + CELL / 2, y: n.y * CELL + CELL / 2 });
      pts.reverse();
      pts[pts.length - 1] = walkable(to) ? { ...to } : pts[pts.length - 1];
      return simplify(pts);
    }
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const x = cur.x + dx, y = cur.y + dy;
        if (x < 0 || y < 0 || x >= GW || y >= GH || !grid[key(x, y)] || closed.has(key(x, y))) continue;
        if (dx && dy && (!grid[key(cur.x + dx, cur.y)] || !grid[key(cur.x, cur.y + dy)])) continue;
        const gC = cur.g + (dx && dy ? 1.414 : 1);
        const ex = open.get(key(x, y));
        if (!ex || gC < ex.g) open.set(key(x, y), { x, y, g: gC, f: gC + h(x, y), p: cur });
      }
  }
  return [];
}

// gereksiz ara noktaları at (görüş hattı varsa)
function clear(a, b) {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4);
  for (let i = 1; i < n; i++) if (!walkable({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n })) return false;
  return true;
}
function simplify(pts) {
  if (pts.length < 3) return pts;
  const out = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    while (j > i + 1 && !clear(pts[i], pts[j])) j--;
    out.push(pts[j]);
    i = j;
  }
  return out;
}

// --- oyuncu ---
export function createPlayer() {
  return { x: 560, y: 470, face: 1, moving: false, path: [], speed: 150, walkT: 0, dist: 0 };
}

export function stepPlayer(p, keys, dt) {
  let vx = 0, vy = 0;
  if (keys.left) vx -= 1;
  if (keys.right) vx += 1;
  if (keys.up) vy -= 1;
  if (keys.down) vy += 1;
  if (vx || vy) p.path = [];
  else if (p.path.length) {
    const t = p.path[0];
    const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy);
    if (d < 3) { p.path.shift(); }
    else { vx = dx / d; vy = dy / d; }
  }
  const len = Math.hypot(vx, vy);
  p.moving = len > 0;
  if (!p.moving) return;
  vx /= len; vy /= len;
  const step = p.speed * dt;
  const ox = p.x, oy = p.y;
  const nx = { x: p.x + vx * step, y: p.y };
  if (walkable(nx)) p.x = nx.x;
  const ny = { x: p.x, y: p.y + vy * step };
  if (walkable(ny)) p.y = ny.y;
  p.dist += Math.hypot(p.x - ox, p.y - oy);
  if (Math.abs(vx) > 0.2) p.face = vx > 0 ? 1 : -1;
  p.walkT += dt;
}
