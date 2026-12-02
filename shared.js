// shared.js — single source of truth for server AND client (weapons, items, tiers, map, physics)

export const TICK_HZ = 20;
export const ARENA = 50; // half-extent of the playable square
export const P = { HALF: 0.35, H: 1.8, EYE: 1.62 };
export const MOVE = { WALK: 6.4, SPRINT: 8.8, JUMP: 8.4, GRAV: 27, STEP: 0.56 };
export const ROUND_SECONDS = 300;
export const BREAK_SECONDS = 15;
export const MAX_HP = 100;
export const RESPAWN_MS = 2500;
export const SPAWN_PROTECT_MS = 2500;
export const MAX_PLAYERS = 24;

// ---------------------------------------------------------------- weapons
// slot: 'p' primary, 's' secondary. spread in degrees (hip). ads = spread multiplier while aiming.
// fs/fe/fmin = damage falloff start / end distance / min multiplier.
export const WEAPONS = {
  pistol:      { name: 'Pistol',        slot: 's', cost: 0,    dmg: 20, head: 2,   rof: 6,    auto: false, mag: 12,  reload: 1.2, spread: 1.0, ads: 0.5,  pellets: 1, fs: 25,  fe: 70,  fmin: 0.6,  zoom: 1.25, recoil: 1.3, speed: 1,    color: 0x4a4f57, len: 0.34, kind: 'pistol',  desc: 'Reliable starter sidearm.' },
  revolver:    { name: 'Revolver',      slot: 's', cost: 350,  dmg: 55, head: 2,   rof: 2.2,  auto: false, mag: 6,   reload: 2.0, spread: 0.8, ads: 0.3,  pellets: 1, fs: 30,  fe: 90,  fmin: 0.7,  zoom: 1.3,  recoil: 3.5, speed: 1,    color: 0x8a6a3a, len: 0.4,  kind: 'pistol',  desc: 'Slow, heavy hitter. Two body shots.' },
  machinepist: { name: 'Machine Pistol',slot: 's', cost: 600,  dmg: 11, head: 1.6, rof: 15,   auto: true,  mag: 25,  reload: 1.5, spread: 3.0, ads: 0.7,  pellets: 1, fs: 12,  fe: 40,  fmin: 0.5,  zoom: 1.2,  recoil: 0.8, speed: 1.03, color: 0x333840, len: 0.32, kind: 'pistol',  desc: 'Full-auto sidearm for close fights.' },
  handcannon:  { name: 'Hand Cannon',   slot: 's', cost: 1100, dmg: 85, head: 1.6, rof: 1.6,  auto: false, mag: 7,   reload: 2.2, spread: 0.6, ads: 0.3,  pellets: 1, fs: 40,  fe: 100, fmin: 0.8,  zoom: 1.3,  recoil: 5.0, speed: 1,    color: 0xd4af37, len: 0.44, kind: 'pistol',  desc: 'Golden. One headshot or two body shots.' },

  carbine:     { name: 'Carbine',       slot: 'p', cost: 0,    dmg: 20, head: 1.8, rof: 8,    auto: true,  mag: 30,  reload: 1.9, spread: 1.6, ads: 0.45, pellets: 1, fs: 30,  fe: 80,  fmin: 0.6,  zoom: 1.4,  recoil: 1.0, speed: 1,    color: 0x5b6f4a, len: 0.75, kind: 'rifle',   desc: 'Starter rifle. Solid all-rounder.' },
  smg:         { name: 'SMG',           slot: 'p', cost: 250,  dmg: 13, head: 1.6, rof: 13,   auto: true,  mag: 35,  reload: 1.6, spread: 2.6, ads: 0.6,  pellets: 1, fs: 15,  fe: 45,  fmin: 0.45, zoom: 1.3,  recoil: 0.8, speed: 1.05, color: 0x2d3a4a, len: 0.6,  kind: 'smg',     desc: 'Fast and mobile. Great up close.' },
  shotgun:     { name: 'Pump Shotgun',  slot: 'p', cost: 450,  dmg: 12, head: 1.5, rof: 1.2,  auto: false, mag: 6,   reload: 2.8, spread: 4.5, ads: 0.8,  pellets: 8, fs: 6,   fe: 28,  fmin: 0.2,  zoom: 1.2,  recoil: 6.0, speed: 1,    color: 0x6b4423, len: 0.8,  kind: 'shotgun', desc: 'Devastating point blank. Useless far away.' },
  ar:          { name: 'Assault Rifle', slot: 'p', cost: 800,  dmg: 24, head: 1.8, rof: 9,    auto: true,  mag: 30,  reload: 2.0, spread: 1.3, ads: 0.35, pellets: 1, fs: 40,  fe: 100, fmin: 0.65, zoom: 1.5,  recoil: 1.2, speed: 1,    color: 0x3a3a3a, len: 0.8,  kind: 'rifle',   desc: 'Accurate and hard hitting.' },
  sniper:      { name: 'Sniper',        slot: 'p', cost: 1500, dmg: 100,head: 2,   rof: 0.85, auto: false, mag: 5,   reload: 2.8, spread: 5.0, ads: 0,    pellets: 1, fs: 200, fe: 200, fmin: 1,    zoom: 4,    recoil: 6.0, speed: 0.92, color: 0x2b2f36, len: 1.1,  kind: 'sniper',  scope: true, desc: 'One shot, one kill. Aim down sights.' },
  lmg:         { name: 'LMG',           slot: 'p', cost: 2200, dmg: 22, head: 1.6, rof: 11,   auto: true,  mag: 100, reload: 4.5, spread: 2.4, ads: 0.6,  pellets: 1, fs: 35,  fe: 90,  fmin: 0.6,  zoom: 1.3,  recoil: 1.4, speed: 0.88, color: 0x444b3c, len: 0.95, kind: 'lmg',     desc: '100 round belt. Slow to reload.' },
  gold:        { name: 'Golden AR',     slot: 'p', cost: 4000, dmg: 28, head: 2,   rof: 12,   auto: true,  mag: 40,  reload: 1.6, spread: 1.0, ads: 0.3,  pellets: 1, fs: 45,  fe: 110, fmin: 0.7,  zoom: 1.5,  recoil: 1.0, speed: 1.02, color: 0xe6b800, len: 0.85, kind: 'rifle',   desc: 'The best gun in the game.' },
};

// ---------------------------------------------------------------- items (side items with cooldowns)
export const ITEMS = {
  medkit:     { name: 'Medkit',     cost: 0,   cd: 18, heal: 45,            icon: '✚', color: '#4cd964', desc: 'Instantly heal 45 HP.' },
  shield:     { name: 'Shield',     cost: 200, cd: 25, absorb: 40, dur: 8,   icon: '🛡', color: '#4aa8ff', desc: 'Absorb 40 damage for 8 seconds.' },
  adrenaline: { name: 'Adrenaline', cost: 150, cd: 20, speed: 1.35, dur: 5,  icon: '⚡', color: '#ffd23f', desc: 'Move 35% faster for 5 seconds.' },
  grenade:    { name: 'Grenade',    cost: 250, cd: 14, dmg: 100, radius: 6, fuse: 1.7, icon: '💣', color: '#ff7a3d', desc: 'Throw an explosive. Blast radius 6.' },
  radar:      { name: 'Radar',      cost: 300, cd: 30, dur: 6,             icon: '📡', color: '#ff4d6d', desc: 'See all enemies through walls for 6s.' },
};

// ---------------------------------------------------------------- killstreak buffs (highest tier reached applies)
export const TIERS = [
  { at: 3,  name: 'Bloodlust',   dmg: 1.10, speed: 1.00, reload: 1.0, regen: 0, dr: 0,    over: 0 },
  { at: 5,  name: 'Quick Hands', dmg: 1.10, speed: 1.08, reload: 0.8, regen: 0, dr: 0,    over: 0 },
  { at: 7,  name: 'Second Wind', dmg: 1.15, speed: 1.10, reload: 0.8, regen: 4, dr: 0,    over: 0 },
  { at: 10, name: 'Juggernaut',  dmg: 1.25, speed: 1.12, reload: 0.7, regen: 6, dr: 0.15, over: 40 },
  { at: 15, name: 'Unstoppable', dmg: 1.40, speed: 1.18, reload: 0.6, regen: 8, dr: 0.30, over: 80 },
];
export function tierFor(streak) {
  let t = null;
  for (const x of TIERS) if (streak >= x.at) t = x;
  return t;
}

export const PRIMARIES = Object.keys(WEAPONS).filter((k) => WEAPONS[k].slot === 'p');
export const SECONDARIES = Object.keys(WEAPONS).filter((k) => WEAPONS[k].slot === 's');

export function sanitizeLoadout(l) {
  l = l || {};
  const p = WEAPONS[l.p] && WEAPONS[l.p].slot === 'p' ? l.p : 'carbine';
  const s = WEAPONS[l.s] && WEAPONS[l.s].slot === 's' ? l.s : 'pistol';
  let i1 = ITEMS[l.i1] ? l.i1 : null;
  let i2 = ITEMS[l.i2] ? l.i2 : null;
  if (i1 && i1 === i2) i2 = null;
  return { p, s, i1, i2 };
}

// damage multiplier from distance
export function falloff(w, dist) {
  if (dist <= w.fs) return 1;
  if (dist >= w.fe) return w.fmin;
  return 1 + (w.fmin - 1) * ((dist - w.fs) / (w.fe - w.fs));
}

// ---------------------------------------------------------------- map (deterministic)
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let _map = null;
export function getMap() {
  if (_map) return _map;
  const rnd = mulberry32(1337);
  const boxes = [];
  const add = (cx, bottom, cz, w, h, d, c, g) =>
    boxes.push({ minx: cx - w / 2, maxx: cx + w / 2, miny: bottom, maxy: bottom + h, minz: cz - d / 2, maxz: cz + d / 2, c, g: g ? 1 : 0 });
  const PAL = [0xc4281c, 0x0d69ac, 0xf5cd30, 0x4b974b, 0xda8541, 0xa3a2a5, 0x6b327c, 0x1b2a34];

  // ground + perimeter walls
  add(0, -1, 0, (ARENA + 4) * 2, 1, (ARENA + 4) * 2, 0x5aa84a, true);
  const WALL = 0xd7d9de;
  add(0, 0, -(ARENA + 1), 2 * ARENA + 4, 12, 2, WALL);
  add(0, 0, ARENA + 1, 2 * ARENA + 4, 12, 2, WALL);
  add(-(ARENA + 1), 0, 0, 2, 12, 2 * ARENA + 4, WALL);
  add(ARENA + 1, 0, 0, 2, 12, 2 * ARENA + 4, WALL);

  // stairs helper: (nx,nz) unit normal pointing away from block; highest step touches the block face
  const stairs = (out, cx, cz, nx, nz, faceDist, n, width, stepH, stepD, baseY, c) => {
    for (let i = 0; i < n; i++) {
      const h = (i + 1) * stepH;
      const dist = faceDist + (n - 1 - i) * stepD + stepD / 2;
      const sx = cx + nx * dist, sz = cz + nz * dist;
      const w = nx !== 0 ? stepD : width;
      const d = nx !== 0 ? width : stepD;
      out.push([sx, baseY, sz, w, h, d, c]);
    }
  };

  // central ziggurat
  add(0, 0, 0, 18, 2, 18, 0xf5cd30);
  add(0, 2, 0, 12, 2, 12, 0xda8541);
  add(0, 4, 0, 6, 2, 6, 0xc4281c);
  const zig = [];
  for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) stairs(zig, 0, 0, nx, nz, 9, 4, 5, 0.5, 1, 0, 0xa3a2a5);
  for (const [nx, nz] of [[1, 0], [-1, 0]]) stairs(zig, 0, 0, nx, nz, 6, 4, 4, 0.5, 0.75, 2, 0xa3a2a5);
  for (const [nx, nz] of [[0, 1], [0, -1]]) stairs(zig, 0, 0, nx, nz, 3, 4, 3, 0.5, 0.75, 4, 0xa3a2a5);
  for (const b of zig) add(b[0], b[1], b[2], b[3], b[4], b[5], b[6]);

  // quadrant content (mirrored 4 ways => fair map)
  const q = [];
  const placed = [];
  const fits = (x, z, w, d) => !placed.some((p) => Math.abs(p.x - x) < (p.w + w) / 2 + 2.2 && Math.abs(p.z - z) < (p.d + d) / 2 + 2.2);
  const put = (x, z, w, d, h, c) => { q.push([x, 0, z, w, h, d, c]); placed.push({ x, z, w, d }); };
  // hill with stairs
  put(32, 30, 10, 10, 3, 0xa3a2a5);
  placed.push({ x: 24, z: 30, w: 7, d: 5 });
  stairs(q, 32, 30, -1, 0, 5, 6, 4, 0.5, 1, 0, 0x7a7d83);
  let count = 0;
  for (let i = 0; i < 90 && count < 13; i++) {
    const kind = rnd();
    let w, d, h;
    if (kind < 0.55) { w = 2 + Math.floor(rnd() * 3); d = 2 + Math.floor(rnd() * 3); h = 1 + Math.floor(rnd() * 3); }
    else if (kind < 0.8) { if (rnd() < 0.5) { w = 8 + Math.floor(rnd() * 3); d = 1; } else { w = 1; d = 8 + Math.floor(rnd() * 3); } h = 3; }
    else { w = 2; d = 2; h = 6; }
    const x = Math.round(w / 2 + 2 + rnd() * (ARENA - 3.5 - w));
    const z = Math.round(d / 2 + 2 + rnd() * (ARENA - 3.5 - d));
    const c = PAL[Math.floor(rnd() * PAL.length)];
    if (x - w / 2 < 16 && z - d / 2 < 16) continue;
    if (!fits(x, z, w, d)) continue;
    put(x, z, w, d, h, c);
    count++;
  }
  for (const sx of [1, -1]) for (const sz of [1, -1])
    for (const b of q) add(b[0] * sx, b[1], b[2] * sz, b[3], b[4], b[5], b[6]);

  // lane walls on the axes
  add(32, 0, 0, 2, 4, 12, 0x1b2a34); add(-32, 0, 0, 2, 4, 12, 0x1b2a34);
  add(0, 0, 32, 12, 4, 2, 0x1b2a34); add(0, 0, -32, 12, 4, 2, 0x1b2a34);

  // spawn points: clear of any box
  const spawns = [];
  for (let x = -44; x <= 44; x += 8) for (let z = -44; z <= 44; z += 8) {
    if (Math.abs(x) < 16 && Math.abs(z) < 16) continue;
    const probe = { x, y: 0, z };
    let bad = false;
    for (const b of boxes) {
      if (b.g) continue;
      if (x + 1.2 > b.minx && x - 1.2 < b.maxx && z + 1.2 > b.minz && z - 1.2 < b.maxz && b.maxy > 0.01) { bad = true; break; }
    }
    if (!bad) spawns.push(probe);
  }
  _map = { boxes, spawns };
  return _map;
}

// ---------------------------------------------------------------- physics
const EPS = 1e-4;
function overlap(p, b) {
  return p.x + P.HALF > b.minx + EPS && p.x - P.HALF < b.maxx - EPS &&
         p.z + P.HALF > b.minz + EPS && p.z - P.HALF < b.maxz - EPS &&
         p.y + P.H > b.miny + EPS && p.y < b.maxy - EPS;
}
function blockedAt(x, y, z, boxes) {
  const q = { x, y, z };
  for (const b of boxes) if (overlap(q, b)) return true;
  return false;
}
// p: {x,y,z,vx,vy,vz,onGround}. Axis-separated move with auto step-up for stairs.
export function moveAndCollide(p, dt, boxes) {
  for (let ax = 0; ax < 2; ax++) {
    if (ax === 0) p.x += p.vx * dt; else p.z += p.vz * dt;
    for (const b of boxes) {
      if (!overlap(p, b)) continue;
      const rise = b.maxy - p.y;
      if (p.onGround && rise > 0 && rise <= MOVE.STEP && !blockedAt(p.x, b.maxy + 0.001, p.z, boxes)) { p.y = b.maxy; continue; }
      if (ax === 0) { p.x = p.x < (b.minx + b.maxx) / 2 ? b.minx - P.HALF : b.maxx + P.HALF; p.vx = 0; }
      else { p.z = p.z < (b.minz + b.maxz) / 2 ? b.minz - P.HALF : b.maxz + P.HALF; p.vz = 0; }
    }
  }
  p.y += p.vy * dt;
  p.onGround = false;
  for (const b of boxes) {
    if (!overlap(p, b)) continue;
    if (p.vy <= 0) { p.y = b.maxy; p.onGround = true; } else { p.y = b.miny - P.H; }
    p.vy = 0;
  }
}

// ---------------------------------------------------------------- rays
export function rayAABB(ox, oy, oz, dx, dy, dz, minx, miny, minz, maxx, maxy, maxz) {
  let tmin = 0, tmax = Infinity;
  if (Math.abs(dx) < 1e-9) { if (ox < minx || ox > maxx) return -1; }
  else { let t1 = (minx - ox) / dx, t2 = (maxx - ox) / dx; if (t1 > t2) { const s = t1; t1 = t2; t2 = s; } if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2; if (tmin > tmax) return -1; }
  if (Math.abs(dy) < 1e-9) { if (oy < miny || oy > maxy) return -1; }
  else { let t1 = (miny - oy) / dy, t2 = (maxy - oy) / dy; if (t1 > t2) { const s = t1; t1 = t2; t2 = s; } if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2; if (tmin > tmax) return -1; }
  if (Math.abs(dz) < 1e-9) { if (oz < minz || oz > maxz) return -1; }
  else { let t1 = (minz - oz) / dz, t2 = (maxz - oz) / dz; if (t1 > t2) { const s = t1; t1 = t2; t2 = s; } if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2; if (tmin > tmax) return -1; }
  return tmin;
}
// nearest world hit distance within maxT, or -1
export function rayWorld(boxes, ox, oy, oz, dx, dy, dz, maxT) {
  let best = maxT, hit = false;
  for (const b of boxes) {
    const t = rayAABB(ox, oy, oz, dx, dy, dz, b.minx, b.miny, b.minz, b.maxx, b.maxy, b.maxz);
    if (t >= 0 && t < best) { best = t; hit = true; }
  }
  return hit ? best : -1;
}
// ray vs a player standing with feet at (px,py,pz). returns {t, head} or null
export function hitPlayer(ox, oy, oz, dx, dy, dz, px, py, pz) {
  const th = rayAABB(ox, oy, oz, dx, dy, dz, px - 0.25, py + 1.35, pz - 0.25, px + 0.25, py + 1.8, pz + 0.25);
  const tb = rayAABB(ox, oy, oz, dx, dy, dz, px - 0.4, py, pz - 0.4, px + 0.4, py + 1.35, pz + 0.4);
  if (th < 0 && tb < 0) return null;
  if (th >= 0 && (tb < 0 || th <= tb)) return { t: th, head: true };
  return { t: tb, head: false };
}
