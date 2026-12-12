import { MAP_W, MAP_H } from './world.js?v=36';

const pets = ['Spark', 'Patch', 'Scout'];

// The same role order is used by every client, even when join messages arrive out of order.
export function syncPets(crew, layer, colors) {
  crew.forEach((p, i) => {
    const name = crew.length >= 2 && crew.length <= pets.length ? pets[i] : null;
    if (p.pet?.name === name) return;
    p.pet?.el.remove();
    p.pet = null;
    if (!name) return;
    const el = document.createElement('div');
    el.className = 'robot-pet';
    el.hidden = true;
    el.style.setProperty('--owner', colors[p.role].color);
    const art = document.createElement('img');
    art.src = 'assets/pet-' + name.toLowerCase() + '.png';
    art.alt = '';
    const tag = document.createElement('span');
    tag.textContent = name;
    el.append(art, tag);
    layer.append(el);
    p.pet = { el, art, name, i };
  });
}

const clamp = (n, max) => Math.min(max, Math.max(32, n));

export function follow(p, crew, dt, now, reduced) {
  const bot = p.pet;
  if (!bot) return;
  bot.el.hidden = p.el.hidden;
  if (p.el.hidden) { bot.room = null; return; }
  const inSpace = p.room === 'outside';
  const close = crew.some(q => q !== p && q.room === p.room && Math.hypot(q.x-p.x,q.y-p.y) < 88);
  // Fan out around the crew at spawn and in narrow passages.
  const side = close ? [-1,1,0][bot.i] : -p.face;
  const x = clamp(p.x + side * (inSpace ? 69 : 57), MAP_W-32);
  const y = clamp(p.y + (side === 0 ? (inSpace ? 78 : 32) : (inSpace ? -6 : -38)), MAP_H-42);
  const k = reduced || bot.room !== p.room ? 1 : 1-Math.exp(-dt*8);
  bot.room = p.room;
  bot.x = (bot.x ?? x)*(1-k) + x*k;
  bot.y = (bot.y ?? y)*(1-k) + y*k;
  const bob = reduced ? 0 : 3*Math.sin(now*.004 + bot.i*2);
  bot.el.style.transform = 'translate('+Math.round(bot.x)+'px,'+Math.round(bot.y+bob)+'px)';
  bot.el.style.zIndex = Math.max(0,Math.round(p.y)-1);
  bot.art.style.transform = 'scaleX(' + (side>0 ? -1 : 1) + ')';
}
