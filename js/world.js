// Harita: yürünebilir alanlar ve oyuncu hareketi. Koordinatlar station.png pikselleri (1160×665).
import { SPAWN } from './data.js?v=20';
export const MAP_W = 1160, MAP_H = 665;

const R = (x, y, w, h) => ({ x, y, w, h });
const inR = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

const CORRIDOR = R(18, 58, 1124, 592);
// Logo merkezleri ve aynı rafın önünde/yanında kullanılabilen alan.
export const racks = {
  sigorta:  { x: 135, y: 185, zone: R(215, 105, 155, 205) },
  kablo:    { x: 135, y: 414, zone: R(215, 310, 155, 305) },
  conta:    { x: 1025, y: 185, zone: R(790, 105, 155, 205) },
  valf:     { x: 1025, y: 414, zone: R(790, 310, 155, 305) },
  jiroskop: { x: 580, y: 490, zone: R(370, 340, 420, 275) },
};
export function rackAt(p) {
  return Object.keys(racks).find(k => inR(p, racks[k].zone));
}
const NORTH = R(538, 0, 84, 120);
const SOUTH = R(538, 594, 84, 71);
const STORE_FLOOR = R(230, 114, 700, 486);
const SHELF = R(421, 451, 316, 215);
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

export function walkable(p, room = p.room) {
  if (room === 'depot') return inR(p, NORTH) || (inR(p, STORE_FLOOR) && !inR(p, SHELF));
  if (inR(p, SOUTH)) return true;
  if (OPEN.some((r) => inR(p, r))) return true;
  return inR(p, CORRIDOR) && !BLOCKED.some((r) => inR(p, r));
}

// --- oyuncu ---
export function createPlayer() {
  return { ...SPAWN, room: 'station', face: 1, moving: false, speed: 150, walkT: 0, dist: 0 };
}

export function stepPlayer(p, keys, dt) {
  let vx = 0, vy = 0;
  if (keys.left) vx -= 1;
  if (keys.right) vx += 1;
  if (keys.up) vy -= 1;
  if (keys.down) vy += 1;
  const len = Math.hypot(vx, vy);
  p.moving = len > 0;
  if (!p.moving) return;
  vx /= len; vy /= len;
  const step = p.speed * dt;
  const ox = p.x, oy = p.y;
  const nx = { x: p.x + vx * step, y: p.y };
  if (walkable(nx, p.room)) p.x = nx.x;
  const ny = { x: p.x, y: p.y + vy * step };
  if (walkable(ny, p.room)) p.y = ny.y;
  p.dist += Math.hypot(p.x - ox, p.y - oy);
  if (Math.abs(vx) > 0.2) p.face = vx > 0 ? 1 : -1;
  p.walkT += dt;
  if (p.room === 'station' && vy > 0 && inR(p, SOUTH) && p.y >= 652) {
    p.room = 'depot';
    p.y = 104;
  } else if (p.room === 'depot' && vy < 0 && inR(p, NORTH) && p.y <= 26) {
    p.room = 'station';
    p.y = 630;
  }
}
