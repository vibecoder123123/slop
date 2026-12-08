// shared.js — single source of truth for server AND client (weapons, items, tiers, map, physics)

export const TICK_HZ = 20;
export const ARENA = 50; // half-extent of the playable square
export const P = { HALF: 0.35, H: 1.8, EYE: 1.62 };
export const CROUCH_H = 1.15, CROUCH_EYE = 1.0; // real crouch: shorter body, lower eyes, fits under low gaps
export const MOVE = { WALK: 6.4, SPRINT: 8.8, JUMP: 8.4, GRAV: 27, STEP: 0.56 };
export const ROUND_SECONDS = 300;
export const BREAK_SECONDS = 15;
export const MAX_HP = 100;
// raid boss (the Storm Golem): one player turns into it with a secret code. Its health is kept apart from the normal 100 hp.
export const BOSS = { SIZE: 3, HP: 15000, HP2: 20000, CAP: 150, HW: 0.8, WS: 2.4, SHIELD_MS: 6000, CD: { slam: 1.3, sweep: 1.0, meteor: 9, beam: 7, leap: 6, chain: 5, shield: 14, smite: 8, vortex: 11, nova: 13, storm: 18, lance: 15, quake: 10, rend: 9 } };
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
  linewize:    { name: 'The Linewize',slot: 'p', cost: 300,  dmg: 5,  head: 1.2, rof: 40,   auto: true,  mag: 999, reload: 0.6, spread: 2.4, ads: 0.7,  pellets: 1, fs: 20,  fe: 60,  fmin: 0.7,  zoom: 1.2,  recoil: 0.2, speed: 1.35, color: 0x1fb8ff, len: 0.6,  kind: 'smg',     hidden: true, desc: 'Only 5 damage but insanely fast, and you run like you are on adrenaline. Whoever it hits gets blocked.' },
  gold:        { name: 'Golden AR',     slot: 'p', cost: 4000, dmg: 28, head: 2,   rof: 12,   auto: true,  mag: 40,  reload: 1.6, spread: 1.0, ads: 0.3,  pellets: 1, fs: 45,  fe: 110, fmin: 0.7,  zoom: 1.5,  recoil: 1.0, speed: 1.02, color: 0xe6b800, len: 0.85, kind: 'rifle',   desc: 'The best gun in the game.' },
};

// secret gun : not in the shop lists. One tap, huge hit radius, fires a giant CHUD sign.
export const CHUD_GUN = { name: 'CHUD Cannon', slot: 'x', cost: 0, dmg: 500, head: 1, rof: 1.6, auto: false, mag: 9999, reload: 0.1, spread: 0, ads: 1, pellets: 1, fs: 999, fe: 999, fmin: 1, zoom: 1.15, recoil: 3, speed: 1, color: 0xb81c1c, len: 0.9, kind: 'rifle', desc: '' };
export const CHUD_RADIUS = 2.2;

// ---------------------------------------------------------------- items (side items with cooldowns)
export const ITEMS = {
  medkit:     { name: 'Medkit',     cost: 0,   cd: 18, heal: 45,            icon: '✚', color: '#4cd964', desc: 'Instantly heal 45 HP.' },
  shield:     { name: 'Shield',     cost: 200, cd: 25, absorb: 40, dur: 8,   icon: '🛡', color: '#4aa8ff', desc: 'Absorb 40 damage for 8 seconds.' },
  adrenaline: { name: 'Adrenaline', cost: 150, cd: 20, speed: 1.35, dur: 5,  icon: '⚡', color: '#ffd23f', desc: 'Move 35% faster for 5 seconds.' },
  grenade:    { name: 'Grenade',    cost: 250, cd: 14, dmg: 120, radius: 6, fuse: 1.7, icon: '💣', color: '#ff7a3d', desc: 'Throw an explosive (120 dmg). Blast radius 6. Shows its path.' },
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
  // past 15 kills every extra kill adds +2% damage on top of Unstoppable (up to +80% at 40 kills), no extra speed or healing
  if (t && streak > 15) { const extra = Math.min(streak, 40) - 15; t = { ...t, dmg: t.dmg + extra * 0.02, name: 'Unstoppable +' + (streak - 15) }; }
  return t;
}

export const PRIMARIES = Object.keys(WEAPONS).filter((k) => WEAPONS[k].slot === 'p' && !WEAPONS[k].hidden); // hidden weapons come only from codes
export const SECONDARIES = Object.keys(WEAPONS).filter((k) => WEAPONS[k].slot === 's');

export function sanitizeLoadout(l) {
  l = l || {};
  const p = WEAPONS[l.p] && WEAPONS[l.p].slot === 'p' && !WEAPONS[l.p].hidden ? l.p : 'carbine';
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

// ---------------------------------------------------------------- maps (deterministic, rotated every round)
export const MAP_NAMES = ['Ziggurat', 'Canyon Run', 'Warehouse', 'Fortress', 'Rooftops', 'The Pit', 'Courtyard', 'Container Yard', 'Neon Box', 'Bush Meadow']; // 0-4 and 9 free-for-all, 5-8 small duel arenas

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function builder() {
  const boxes = [];
  const add = (cx, bottom, cz, w, h, d, c, flag) => {
    const b = { minx: cx - w / 2, maxx: cx + w / 2, miny: bottom, maxy: bottom + h, minz: cz - d / 2, maxz: cz + d / 2, c, g: 0, ceil: 0 };
    if (flag === 'g') b.g = 1; else if (flag === 'ceil') b.ceil = 1;
    boxes.push(b);
  };
  const addAll = (list, sx = 1, sz = 1) => { for (const b of list) add(b[0] * sx, b[1], b[2] * sz, b[3], b[4], b[5], b[6]); };
  // stairs: (nx,nz) = unit normal pointing away from the block; the highest step touches the block face
  const stairsList = (out, cx, cz, nx, nz, faceDist, n, width, stepH, stepD, baseY, c) => {
    for (let i = 0; i < n; i++) {
      const h = (i + 1) * stepH;
      const dist = faceDist + (n - 1 - i) * stepD + stepD / 2;
      out.push([cx + nx * dist, baseY, cz + nz * dist, nx !== 0 ? stepD : width, h, nx !== 0 ? width : stepD, c]);
    }
  };
  const stairs = (...a) => { const o = []; stairsList(o, ...a); addAll(o); };
  const shell = (wallColor, groundColor, wallH = 12) => {
    add(0, -1, 0, (ARENA + 4) * 2, 1, (ARENA + 4) * 2, groundColor, 'g');
    add(0, 0, -(ARENA + 1), 2 * ARENA + 4, wallH, 2, wallColor);
    add(0, 0, ARENA + 1, 2 * ARENA + 4, wallH, 2, wallColor);
    add(-(ARENA + 1), 0, 0, 2, wallH, 2 * ARENA + 4, wallColor);
    add(ARENA + 1, 0, 0, 2, wallH, 2 * ARENA + 4, wallColor);
  };
  const mirror4 = (list) => { for (const sx of [1, -1]) for (const sz of [1, -1]) addAll(list, sx, sz); };
  const finish = (index, theme) => {
    const spawns = [];
    for (let x = -44; x <= 44; x += 6) for (let z = -44; z <= 44; z += 6) {
      let bad = false;
      for (const b of boxes) {
        if (b.g || b.ceil || b.miny > 2 || b.maxy <= 0.01) continue;
        if (x + 1.3 > b.minx && x - 1.3 < b.maxx && z + 1.3 > b.minz && z - 1.3 < b.maxz) { bad = true; break; }
      }
      if (!bad) spawns.push({ x, y: 0, z });
    }
    return { name: MAP_NAMES[index], boxes, spawns, theme };
  };
  return { add, addAll, stairs, stairsList, shell, mirror4, finish };
}

// random non-overlapping scatter inside a quadrant-local rectangle. returns list of boxes
function scatter(rnd, B, opts) {
  const { count, tries, xr, zr, size, heights, colors, reject } = opts;
  const placed = [], out = [];
  for (let i = 0; i < tries && out.length < count; i++) {
    const w = size[0] + Math.floor(rnd() * (size[1] - size[0] + 1));
    const d = size[0] + Math.floor(rnd() * (size[1] - size[0] + 1));
    const h = heights[Math.floor(rnd() * heights.length)];
    const x = Math.round(xr[0] + w / 2 + rnd() * (xr[1] - xr[0] - w));
    const z = Math.round(zr[0] + d / 2 + rnd() * (zr[1] - zr[0] - d));
    const c = colors[Math.floor(rnd() * colors.length)];
    if (reject && reject(x, z, w, d)) continue;
    if (placed.some((p) => Math.abs(p.x - x) < (p.w + w) / 2 + 2.2 && Math.abs(p.z - z) < (p.d + d) / 2 + 2.2)) continue;
    placed.push({ x, z, w, d });
    out.push([x, 0, z, w, h, d, c]);
  }
  return out;
}

// ---- 0: Ziggurat (meadow with a stepped tower in the middle)
function genZiggurat() {
  const rnd = mulberry32(1337), B = builder();
  const PAL = [0xc4281c, 0x0d69ac, 0xf5cd30, 0x4b974b, 0xda8541, 0xa3a2a5, 0x6b327c, 0x1b2a34];
  B.shell(0xd7d9de, 0x5aa84a);
  // the base tier is hollow: a secret crawl maze under a roof, and a thin slit into it on the front and back faces
  B.add(0, 0.55, 0, 18, 1.45, 18, 0xf5cd30);
  { const put = (x, z, w, d, y, h, c) => B.add(x, y, z, w, h, d, c), f = 0xf5cd30;
    for (const [cx, w, d, cz] of [[-6.75, 4.5, 18, 0], [6.75, 4.5, 18, 0]]) put(cx, cz, w, d, 0, 0.55, f);
    put(-0.6, -6.75, 7.8, 4.5, 0, 0.55, f); put(4.1, -6.75, 0.8, 4.5, 0, 0.55, f); put(-0.6, 6.75, 7.8, 4.5, 0, 0.55, f); put(4.1, 6.75, 0.8, 4.5, 0, 0.55, f);
    crawlMaze(put, 0, 0, 0, f, 0); }
  B.add(0, 2, 0, 12, 2, 12, 0xda8541); B.add(0, 4, 0, 6, 2, 6, 0xc4281c);
  for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) B.stairs(0, 0, nx, nz, 9, 4, 5, 0.5, 1, 0, 0xa3a2a5);
  for (const [nx, nz] of [[1, 0], [-1, 0]]) B.stairs(0, 0, nx, nz, 6, 4, 4, 0.5, 0.75, 2, 0xa3a2a5);
  for (const [nx, nz] of [[0, 1], [0, -1]]) B.stairs(0, 0, nx, nz, 3, 4, 3, 0.5, 0.75, 4, 0xa3a2a5);
  const q = [[32, 0, 30, 10, 3, 10, 0xa3a2a5]];
  B.stairsList(q, 32, 30, -1, 0, 5, 6, 4, 0.5, 1, 0, 0x7a7d83);
  const rocks = scatter(rnd, B, {
    count: 13, tries: 90, xr: [2, 48], zr: [2, 48], size: [2, 4], heights: [1, 2, 3], colors: PAL,
    reject: (x, z, w, d) => (x - w / 2 < 16 && z - d / 2 < 16) || (x > 17 && x < 31 && z > 25 && z < 35),
  });
  B.mirror4(q.concat(rocks));
  for (const s of [32, -32]) { B.add(s, 0, 0, 2, 4, 12, 0x1b2a34); B.add(0, 0, s, 12, 4, 2, 0x1b2a34); }
  const zmap = B.finish(0, { sky: 0x8fd3ff, fog: [70, 190], hemi: [0xffffff, 0x7a9a68, 1.7], sun: [0xfff4d6, 2.0], ground: 0x5aa84a, clouds: true });
  zmap.crawl = [{ x: 0, z: 0, rot: 0 }];
  return zmap;
}

// ---- 1: Canyon Run (desert canyon, two plateaus, central mesa with bridges)
function genCanyon() {
  const rnd = mulberry32(2024), B = builder();
  const ROCK = [0xc99555, 0xb5774a, 0xa5693f, 0xd8a86a];
  B.shell(0xb5774a, 0xd9b36c);
  B.add(0, 0, 37, 100, 4, 26, 0xc99555); B.add(0, 0, -37, 100, 4, 26, 0xc99555);
  for (const sx of [-30, -8, 8, 30]) { B.stairs(sx, 37, 0, -1, 13, 8, 5, 0.5, 1, 0, 0xa5693f); B.stairs(sx, -37, 0, 1, 13, 8, 5, 0.5, 1, 0, 0xa5693f); }
  B.add(0, 0, 0, 14, 4, 14, 0xc99555); B.add(0, 4, 0, 6, 2, 6, 0xb5774a);
  B.stairs(0, 0, 1, 0, 7, 8, 5, 0.5, 1, 0, 0xa5693f); B.stairs(0, 0, -1, 0, 7, 8, 5, 0.5, 1, 0, 0xa5693f);
  B.stairs(0, 0, 0, 1, 3, 4, 3, 0.5, 0.75, 4, 0xa5693f); B.stairs(0, 0, 0, -1, 3, 4, 3, 0.5, 0.75, 4, 0xa5693f);
  B.add(0, 3.5, 15.5, 4, 0.5, 17, 0x8a5a36); B.add(0, 3.5, -15.5, 4, 0.5, 17, 0x8a5a36);
  const rocks = scatter(rnd, B, {
    count: 6, tries: 80, xr: [14, 48], zr: [3, 21], size: [3, 5], heights: [1, 2, 3], colors: ROCK,
    reject: (x, z, w, d) => x + w / 2 > 25 && x - w / 2 < 35 && z + d / 2 > 14,
  });
  B.mirror4(rocks);
  const cover = [];
  for (const x of [-42, -22, 22, 42]) cover.push([x, 4, 31, 6, 1.2, 1, 0x8a5a36], [x, 4, 44, 3, 2, 3, 0xb5774a]);
  B.addAll(cover, 1, 1); B.addAll(cover, 1, -1);
  return B.finish(1, { sky: 0xf2c48d, fog: [60, 170], hemi: [0xfff1d6, 0xb88a55, 1.6], sun: [0xffe2b0, 2.1], ground: 0xd9b36c, clouds: true });
}

// ---- 2: Warehouse (indoor: shelf aisles, containers, catwalks, central office)
function genWarehouse() {
  const B = builder();
  B.shell(0x4d545e, 0x6e7480, 14);
  B.add(0, 13, 0, 108, 1, 108, 0x6b727e, 'ceil');
  const SH = [0x8a5a2b, 0x3b6ea5, 0xa33a2a, 0xc79a2a];
  const shelves = [];
  [8, 20, 32, 44].forEach((z, i) => { shelves.push([20, 0, z, 18, 3.2, 2, SH[i]], [40.5, 0, z, 17, 3.2, 2, SH[i]]); });
  shelves.push([38, 0, 14, 6, 2.4, 2.4, 0xc4281c], [42, 0, 14, 2, 1.2, 2, 0xf5cd30]);
  shelves.push([38, 0, 26, 6, 2.4, 2.4, 0x0d69ac], [42, 0, 26, 2, 1.2, 2, 0xf5cd30]);
  B.mirror4(shelves);
  B.add(0, 0, 0, 16, 4, 16, 0x8a8f99);
  B.stairs(0, 0, 1, 0, 8, 8, 5, 0.5, 1, 0, 0x6e7480); B.stairs(0, 0, -1, 0, 8, 8, 5, 0.5, 1, 0, 0x6e7480);
  B.add(0, 4, -7.5, 16, 1.2, 1, 0x59606b); B.add(0, 4, 7.5, 16, 1.2, 1, 0x59606b);
  B.add(0, 3.5, 25, 4, 0.5, 34, 0x59606b); B.add(0, 3.5, -25, 4, 0.5, 34, 0x59606b);
  B.add(0, 3.5, 45, 92, 0.5, 6, 0x59606b); B.add(0, 3.5, -45, 92, 0.5, 6, 0x59606b);
  B.add(0, 4, 47.5, 92, 1.2, 1, 0x4d545e); B.add(0, 4, -47.5, 92, 1.2, 1, 0x4d545e);
  for (const sx of [-24, 24]) { B.stairs(sx, 45, 0, -1, 3, 8, 4, 0.5, 1, 0, 0x7f8590); B.stairs(sx, -45, 0, 1, 3, 8, 4, 0.5, 1, 0, 0x7f8590); }
  return B.finish(2, { sky: 0x242a33, fog: [28, 100], hemi: [0xe3ebf7, 0x8a919e, 1.9], sun: [0xffffff, 1.0], ground: 0x6e7480, clouds: false, indoor: true });
}

// ---- 3: Fortress (corner towers joined by walkways, keep, inner ring wall)
function genFortress() {
  const rnd = mulberry32(909), B = builder();
  const STONE = 0xa8a295, DARK = 0x8c867a;
  B.shell(0xb9b3a6, 0x7aa35f);
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    B.add(40 * sx, 0, 40 * sz, 12, 8, 12, STONE);
    for (const mx of [-5, 5]) for (const mz of [-5, 5]) B.add(40 * sx + mx, 8, 40 * sz + mz, 1.6, 1.2, 1.6, DARK);
    B.stairs(40 * sx, 44 * sz, -sx, 0, 6, 16, 4, 0.5, 0.75, 0, DARK); // beside the walkway, not under it (headroom)
  }
  B.add(0, 7.5, 40, 68, 0.5, 4, DARK); B.add(0, 7.5, -40, 68, 0.5, 4, DARK);
  B.add(40, 7.5, 0, 4, 0.5, 68, DARK); B.add(-40, 7.5, 0, 4, 0.5, 68, DARK);
  B.add(0, 0, 0, 16, 5, 16, STONE);
  B.stairs(0, 0, 0, 1, 8, 10, 4, 0.5, 0.8, 0, DARK); B.stairs(0, 0, 0, -1, 8, 10, 4, 0.5, 0.8, 0, DARK);
  for (const mx of [-7.2, 7.2]) for (const mz of [-7.2, 7.2]) B.add(mx, 5, mz, 1.6, 1.2, 1.6, DARK);
  const ring = [[-12.5, 0, -22, 19, 4.5, 2, DARK], [-22, 0, -12.5, 2, 4.5, 19, DARK]];
  B.mirror4(ring);
  const hay = scatter(rnd, B, { count: 5, tries: 80, xr: [24, 47], zr: [4, 30], size: [2, 4], heights: [1, 2], colors: [0xd8b04a, 0x8a5a2b, 0xc4281c, 0x0d69ac] });
  B.mirror4(hay);
  return B.finish(3, { sky: 0xa8d4f0, fog: [70, 190], hemi: [0xffffff, 0x6f8f5d, 1.7], sun: [0xfff0d0, 2.0], ground: 0x7aa35f, clouds: true });
}

// ---- 4: Rooftops (night city: blocks of different heights, stairs, bridges between the tall ones)
function genRooftops() {
  const rnd = mulberry32(5), B = builder();
  B.shell(0x4a4580, 0x34344a);
  const xs = [-33, -11, 11, 33];
  const H = [[4, 2, 2, 4], [2, 6, 6, 2], [2, 6, 6, 2], [4, 2, 2, 4]];
  const COL = { 2: 0x3a3f5c, 4: 0x6b327c, 6: 0x0d69ac };
  const NEON = [0xff2d95, 0x00e5ff, 0xb6ff00, 0xffd23f];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const bx = xs[i], bz = xs[j], h = H[j][i], n = h / 0.5;
    B.add(bx, 0, bz, 12, h, 12, COL[h]);
    B.add(bx + (rnd() - 0.5) * 5, h, bz + (rnd() - 0.5) * 5, 2, 1, 2, NEON[Math.floor(rnd() * 4)]);
    if (h >= 4) B.add(bx + (rnd() - 0.5) * 5, h, bz + (rnd() - 0.5) * 5, 3, 1.2, 1, NEON[Math.floor(rnd() * 4)]);
    const ax = Math.abs(bx), az = Math.abs(bz);
    if (ax === 11 && az === 11) B.stairs(bx, bz, 0, Math.sign(bz), 6, n, 4, 0.5, 0.75, 0, 0x5a5f80);
    else if (ax === 11) B.stairs(bx, bz, 0, Math.sign(bz), 6, n, 4, 0.5, 0.75, 0, 0x5a5f80);
    else if (az === 11) B.stairs(bx, bz, Math.sign(bx), 0, 6, n, 4, 0.5, 0.75, 0, 0x5a5f80);
    else B.stairs(bx, bz, -Math.sign(bx), 0, 6, n, 4, 0.5, 0.75, 0, 0x5a5f80);
  }
  B.add(0, 5.5, -11, 10, 0.5, 3, 0x00e5ff); B.add(0, 5.5, 11, 10, 0.5, 3, 0x00e5ff);
  B.add(-11, 5.5, 0, 3, 0.5, 10, 0xff2d95); B.add(11, 5.5, 0, 3, 0.5, 10, 0xff2d95);
  return B.finish(4, { sky: 0x261a4d, fog: [35, 115], hemi: [0xb4c0ff, 0x4a4470, 2.3], sun: [0xb9b0ff, 1.5], ground: 0x34344a, clouds: false });
}

// ---------------------------------------------------------------- small duel arenas (1v1 / 2v2): a walled box inside the big shell, symmetric so neither side has the advantage
function duelShell(B, half, wallC, groundC) {
  B.add(0, -1, 0, (ARENA + 4) * 2, 1, (ARENA + 4) * 2, groundC, 'g');
  const w = 2 * half + 4;
  B.add(0, 0, -(half + 1), w, 40, 2, wallC); B.add(0, 0, half + 1, w, 40, 2, wallC);
  B.add(-(half + 1), 0, 0, 2, 40, w, wallC); B.add(half + 1, 0, 0, 2, 40, w, wallC);
}
function duelFinish(B, index, theme, half) {
  const m = B.finish(index, theme);
  const sp = (x, z) => ({ x, y: 0, z });
  const A = [sp(-half + 3, 0), sp(-half + 3, -6), sp(-half + 3, 6)];   // team 0 spawns on the left
  const Bt = [sp(half - 3, 0), sp(half - 3, 6), sp(half - 3, -6)];     // team 1 on the right
  m.teamSpawns = [A, Bt];
  m.spawns = [...A, ...Bt];
  return m;
}
function genPit() {
  const B = builder(), h = 18;
  duelShell(B, h, 0x6b5a46, 0x8a7358);
  B.add(0, 0, 0, 4, 4.5, 4, 0x9c8667);                                   // central pillar
  for (const sz of [1, -1]) {
    B.add(0, 0, sz * 8, 2, 1.8, 7, 0xb59a74);                            // low walls in front of the pillar
    B.add(-9, 0, sz * 11, 5, 2.4, 1.6, 0x7d6a50); B.add(9, 0, sz * 11, 5, 2.4, 1.6, 0x7d6a50);
    B.add(0, 3, sz * 15, 14, 0.5, 4, 0xb59a74);                          // balconies along the long walls
    B.stairs(0, sz * 15, 0, -sz, 2, 6, 4, 0.5, 0.75, 0, 0x9c8667);
  }
  return duelFinish(B, 5, { sky: 0xe8b277, fog: [30, 110], hemi: [0xffe9c4, 0x8a6a46, 1.6], sun: [0xffd9a0, 1.8], ground: 0x8a7358, clouds: false }, h);
}
function genCourtyard() {
  const B = builder(), h = 20;
  duelShell(B, h, 0xcfc7b8, 0x7fae6a);
  B.add(0, 0, 0, 10, 2.5, 10, 0xe8dfcf);                                 // central dais
  B.stairs(0, 0, 0, 1, 5, 5, 4, 0.5, 0.8, 0, 0xcfc7b8); B.stairs(0, 0, 0, -1, 5, 5, 4, 0.5, 0.8, 0, 0xcfc7b8);
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    B.add(sx * 12, 0, sz * 9, 3, 2.2, 3, 0xb48a5a);                      // crates
    B.add(sx * 6, 0, sz * 14, 6, 3, 1.2, 0xcfc7b8);                      // hedge-height walls
  }
  B.add(-13, 0, 0, 1.2, 2.6, 8, 0xcfc7b8); B.add(13, 0, 0, 1.2, 2.6, 8, 0xcfc7b8); // cover in front of each spawn
  return duelFinish(B, 6, { sky: 0x8fd3ff, fog: [60, 160], hemi: [0xffffff, 0x7a9a68, 1.7], sun: [0xfff4d6, 2.0], ground: 0x7fae6a, clouds: true }, h);
}
function genYard() {
  const B = builder(), h = 20;
  duelShell(B, h, 0x59626e, 0x6e7480);
  const C = [0xc0392b, 0x2e6fb5, 0xe08a1e, 0x3a8a4a];
  const cont = (x, z, rot, i) => { if (rot) B.add(x, 0, z, 2.6, 2.6, 8, C[i % 4]); else B.add(x, 0, z, 8, 2.6, 2.6, C[i % 4]); };
  let i = 0;
  for (const sz of [1, -1]) {
    cont(-6, sz * 5, 0, i++); cont(6, sz * 5, 0, i++);
    cont(0, sz * 12, 0, i++);
    cont(-14, sz * 11, 1, i++); cont(14, sz * 11, 1, i++);
  }
  B.add(0, 0, 0, 3, 3.4, 3, 0x333a44);                                    // middle block
  B.add(0, 2.6, 5, 8, 2.6, 2.6, 0xc0392b); B.add(0, 2.6, -5, 8, 2.6, 2.6, 0x2e6fb5); // stacked containers (jump up from the crates)
  return duelFinish(B, 7, { sky: 0x9fb4c4, fog: [28, 105], hemi: [0xe3ebf7, 0x8a919e, 1.8], sun: [0xffffff, 1.4], ground: 0x6e7480, clouds: false }, h);
}
function genNeonBox() {
  const B = builder(), h = 17;
  duelShell(B, h, 0x1d1f33, 0x272a45);
  const N = [0xff2d95, 0x00e5ff, 0xb6ff00, 0xffd23f];
  for (const sz of [1, -1]) {
    B.add(-5, 0, sz * 6, 1.4, 3, 8, N[(sz > 0 ? 0 : 1)]); B.add(5, 0, sz * 6, 1.4, 3, 8, N[(sz > 0 ? 1 : 0)]);
    B.add(0, 0, sz * 12, 9, 1.9, 1.4, N[2]);
    B.add(-12, 0, sz * 3, 3, 1.6, 3, N[3]); B.add(12, 0, sz * 3, 3, 1.6, 3, N[3]);
  }
  B.add(0, 3.2, 0, 8, 0.5, 8, 0x3a3f5c);                                  // floating centre platform
  B.add(0, 0, 0, 1.4, 3.2, 1.4, 0x3a3f5c);
  B.stairs(0, 0, 1, 0, 4, 6, 3, 0.5, 0.75, 0, 0x5a5f80);
  return duelFinish(B, 8, { sky: 0x1a1233, fog: [26, 90], hemi: [0xb4c0ff, 0x4a4470, 2.1], sun: [0xb9b0ff, 1.2], ground: 0x272a45, clouds: false }, h);
}

// per-map lighting (used by the client): sun/moon position + shadows, plus lamps / skylights / neon for enclosed or night maps
const LIGHTING = [
  { sunPos: [45, 70, 30], hemiK: 0.62, sunK: 1.35 },
  { sunPos: [-65, 42, 25], hemiK: 0.55, sunK: 1.45 },
  { sunPos: [0, 80, 0], hemiK: 0.3, sunK: 0,
    lamps: [[-22, -22], [22, -22], [-22, 22], [22, 22], [0, -34], [0, 34], [-36, 0], [36, 0]].map(([x, z]) => [x, 12.3, z, 0xffd9a0, 380]),
    spots: [[-14, 0], [14, 0], [0, -18], [0, 18]].map(([x, z]) => [x, 12.7, z, 0xcfe6ff, 2600]) },
  { sunPos: [-55, 60, 40], hemiK: 0.62, sunK: 1.35 },
  { sunPos: [30, 80, -40], hemiK: 0.5, sunK: 0.9,
    lamps: [[-22, 9, -22, 0xff2d95], [22, 9, 22, 0x00e5ff], [-22, 9, 22, 0xb6ff00], [22, 9, -22, 0xff2d95], [0, 9, 0, 0x00e5ff], [-44, 8, 0, 0xffd23f], [44, 8, 0, 0xffd23f]].map(([x, y, z, c]) => [x, y, z, c, 3200]) },
  { sunPos: [30, 60, 20], hemiK: 0.6, sunK: 1.3 },
  { sunPos: [35, 75, -25], hemiK: 0.62, sunK: 1.4 },
  { sunPos: [0, 60, 0], hemiK: 0.5, sunK: 0.6,
    lamps: [[-10, 9, -8, 0xffe0b0, 300], [10, 9, 8, 0xffe0b0, 300], [-10, 9, 8, 0xffe0b0, 300], [10, 9, -8, 0xffe0b0, 300]] },
  { sunPos: [20, 70, 10], hemiK: 0.5, sunK: 0.8,
    lamps: [[-12, 8, -8, 0xff2d95], [12, 8, 8, 0x00e5ff], [-12, 8, 8, 0xb6ff00], [12, 8, -8, 0xff2d95], [0, 8, 0, 0x00e5ff]].map(([x, y, z, c]) => [x, y, z, c, 260]) },
  { sunPos: [40, 75, -30], hemiK: 0.62, sunK: 1.35 }, // Bush Meadow
];
export function getLighting(i) { return LIGHTING[((i % LIGHTING.length) + LIGHTING.length) % LIGHTING.length]; }

// ---- 9: Bush Meadow (open grass with a hill in the middle, lots of bushes to hide in and a few trees)
function genMeadow() {
  const rnd = mulberry32(2024), B = builder();
  { const W = 0x7c9a66, E = ARENA + 1; // outer walls only: the ground is a thick slab with holes in it (built below) so there can be tunnels underneath
    B.add(0, 0, -E, 2 * ARENA + 4, 8, 2, W); B.add(0, 0, E, 2 * ARENA + 4, 8, 2, W); B.add(-E, 0, 0, 2, 8, 2 * ARENA + 4, W); B.add(E, 0, 0, 2, 8, 2 * ARENA + 4, W); }
  const G = [0x2f7d32, 0x3b9a3f, 0x24692a, 0x4aa84a];
  B.add(0, 0, 0, 18, 1.2, 18, 0x8c7a55); B.add(0, 1.2, 0, 11, 1.2, 11, 0x9c8a63); B.add(0, 2.4, 0, 5, 1.2, 5, 0xb09c70); // stepped hill
  for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) B.stairs(0, 0, nx, nz, 9, 6, 6, 0.4, 0.5, 0, 0x8c7a55);
  const bush = (cx, cz) => { const out = [], n = 3 + ((rnd() * 3) | 0); for (let i = 0; i < n; i++) { const w = 1.8 + rnd() * 1.8, d = 1.8 + rnd() * 1.8, h = 1.5 + rnd() * 1.1; out.push([cx + (rnd() - 0.5) * 2.2, 0, cz + (rnd() - 0.5) * 2.2, w, h, d, G[(rnd() * 4) | 0]]); } return out; };
  const placed = [];
  const list = [];
  for (let tries = 0; tries < 400 && placed.length < 16; tries++) {
    const x = 5 + rnd() * 41, z = 3 + rnd() * 43;
    if (x < 13 && z < 13) continue;
    if (placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 7)) continue;
    placed.push([x, z]); list.push(...bush(x, z));
  }
  const bushes = []; // bushes are walk-through leaf volumes: you can stand inside and hide
  for (const sx of [1, -1]) for (const sz of [1, -1]) for (const b of list) bushes.push({ minx: b[0] * sx - b[3] / 2, maxx: b[0] * sx + b[3] / 2, minz: b[2] * sz - b[5] / 2, maxz: b[2] * sz + b[5] / 2, maxy: b[4], c: b[6] });
  // ---- the tunnels: a maze of corridors under the grass, reached through stairs hidden in bushes and drop-down vents
  const NC = 12, CS = 8, X0 = -NC * CS / 2, FLOOR = -7, CEIL = -3, WT = 1.2;
  const holes = [], stairsList = [], ventList = [], glows = [];
  const cands = placed.filter(([x, z]) => z >= 8 && z <= 34 && x >= 3);
  for (const [x, z] of cands.slice(0, 2)) for (const sx of [1, -1]) for (const sz of [1, -1]) { // stairs: start inside a bush, run outward and down
    const X = x * sx, Z0 = z * sz, L = 13 * 0.8, Z1 = Z0 + sz * L;
    holes.push({ minx: X - 2, maxx: X + 2, minz: Math.min(Z0, Z1), maxz: Math.max(Z0, Z1) }); stairsList.push({ X, Z0, sz });
  }
  for (const [x, z] of cands.slice(2, 5)) for (const sx of [1, -1]) for (const sz of [1, -1]) { // vents: small holes you drop through
    const ci = Math.floor((x * sx - X0) / CS), cj = Math.floor((z * sz - X0) / CS), vx = X0 + CS * ci + CS / 2, vz = X0 + CS * cj + CS / 2;
    if (Math.abs(vx) < 11 && Math.abs(vz) < 11) continue;
    if (holes.some((h) => vx > h.minx - 2.5 && vx < h.maxx + 2.5 && vz > h.minz - 2.5 && vz < h.maxz + 2.5)) continue;
    holes.push({ minx: vx - 0.9, maxx: vx + 0.9, minz: vz - 0.9, maxz: vz + 0.9 }); ventList.push([vx, vz]);
  }
  // ground slab (3 thick) tiled around the holes
  { const lo = -(ARENA + 4), hi = ARENA + 4, zs = [lo, hi]; for (const h of holes) zs.push(h.minz, h.maxz); zs.sort((a, b) => a - b);
    for (let k = 0; k < zs.length - 1; k++) {
      const za = zs[k], zb = zs[k + 1]; if (zb - za < 0.01) continue;
      const cut = holes.filter((h) => h.minz <= za + 1e-6 && h.maxz >= zb - 1e-6).map((h) => [h.minx, h.maxx]).sort((a, b) => a[0] - b[0]);
      let x = lo;
      for (const [a, b] of cut) { if (a > x + 0.01) B.add((x + a) / 2, CEIL, (za + zb) / 2, a - x, 3, zb - za, 0x6aa84f, 'g'); x = Math.max(x, b); }
      if (hi > x + 0.01) B.add((x + hi) / 2, CEIL, (za + zb) / 2, hi - x, 3, zb - za, 0x6aa84f, 'g');
    } }
  // tunnel floor and outer shell
  B.add(0, -8, 0, 2 * (ARENA + 4), 1, 2 * (ARENA + 4), 0x4a3f33);
  { const E = ARENA + 1; for (const [x, z, w, d] of [[0, -E, 2 * ARENA + 4, 2], [0, E, 2 * ARENA + 4, 2], [-E, 0, 2, 2 * ARENA + 4], [E, 0, 2, 2 * ARENA + 4]]) B.add(x, -8, z, w, 5, d, 0x5a4a38); }
  // stairs down (each step is a solid block; 0.5 high so you just walk down)
  for (const { X, Z0, sz } of stairsList) for (let i = 0; i < 13; i++) { const top = -(i + 1) * 0.5, zc = Z0 + sz * (i + 0.5) * 0.8; B.add(X, FLOOR, zc, 4, top - FLOOR, 0.8, i % 2 ? 0x8a7a64 : 0x7a6a56); }
  // vent rims so you can spot them
  for (const [vx, vz] of ventList) { B.add(vx, 0, vz - 1.15, 2.6, 0.35, 0.3, 0x3a3f46); B.add(vx, 0, vz + 1.15, 2.6, 0.35, 0.3, 0x3a3f46); B.add(vx - 1.15, 0, vz, 0.3, 0.35, 2, 0x3a3f46); B.add(vx + 1.15, 0, vz, 0.3, 0.35, 2, 0x3a3f46); }
  // the maze itself: perfect maze + extra openings so there are loops and shortcuts
  { const wallV = [], wallH = []; for (let i = 0; i <= NC; i++) { wallV[i] = []; wallH[i] = []; for (let j = 0; j < NC; j++) { wallV[i][j] = true; wallH[i][j] = true; } }
    const seen = []; for (let i = 0; i < NC; i++) { seen[i] = []; for (let j = 0; j < NC; j++) seen[i][j] = false; }
    const st = [[0, 0]]; seen[0][0] = true;
    while (st.length) {
      const [ci, cj] = st[st.length - 1], nb = [];
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = ci + di, nj = cj + dj; if (ni >= 0 && nj >= 0 && ni < NC && nj < NC && !seen[ni][nj]) nb.push([ni, nj, di, dj]); }
      if (!nb.length) { st.pop(); continue; }
      const [ni, nj, di, dj] = nb[(rnd() * nb.length) | 0]; seen[ni][nj] = true;
      if (di === 1) wallV[ci + 1][cj] = false; else if (di === -1) wallV[ci][cj] = false; else if (dj === 1) wallH[cj + 1][ci] = false; else wallH[cj][ci] = false;
      st.push([ni, nj]);
    }
    for (let i = 1; i < NC; i++) for (let j = 0; j < NC; j++) { if (rnd() < 0.22) wallV[i][j] = false; if (rnd() < 0.22) wallH[i][j] = false; }
    const hitsHole = (minx, maxx, minz, maxz) => holes.some((h) => maxx > h.minx - 0.6 && minx < h.maxx + 0.6 && maxz > h.minz - 0.6 && minz < h.maxz + 0.6);
    for (let i = 0; i <= NC; i++) { // walls running along z at x = X0 + i*CS
      const x = X0 + i * CS; let j = 0;
      while (j < NC) {
        const on = (jj) => (i === 0 || i === NC || wallV[i][jj]) && !hitsHole(x - WT / 2, x + WT / 2, X0 + jj * CS, X0 + (jj + 1) * CS);
        if (!on(j)) { j++; continue; } let j1 = j; while (j1 + 1 < NC && on(j1 + 1)) j1++;
        B.add(x, FLOOR, X0 + (j + j1 + 1) * CS / 2, WT, CEIL - FLOOR, (j1 - j + 1) * CS + WT, 0x6b5a46); j = j1 + 1;
      }
    }
    for (let j = 0; j <= NC; j++) { // walls running along x at z = X0 + j*CS
      const z = X0 + j * CS; let i = 0;
      while (i < NC) {
        const on = (ii) => (j === 0 || j === NC || wallH[j][ii]) && !hitsHole(X0 + ii * CS, X0 + (ii + 1) * CS, z - WT / 2, z + WT / 2);
        if (!on(i)) { i++; continue; } let i1 = i; while (i1 + 1 < NC && on(i1 + 1)) i1++;
        B.add(X0 + (i + i1 + 1) * CS / 2, FLOOR, z, (i1 - i + 1) * CS + WT, CEIL - FLOOR, WT, 0x6b5a46); i = i1 + 1;
      }
    }
    for (let i = 0; i < NC; i++) for (let j = 0; j < NC; j++) if ((i + j) % 2 === 0) glows.push([X0 + i * CS + CS / 2, X0 + j * CS + CS / 2, ((i * 7 + j * 3) % 3) === 0 ? 0x7ad7ff : 0xffd9a0]); }
  // a few trees: trunk + a raised leafy top you can walk under
  const trees = [[-24, -10], [24, 10], [-10, 26], [10, -26]];
  for (const [x, z] of trees) { B.add(x, 0, z, 1.6, 6, 1.6, 0x6b4423); B.add(x, 6, z, 7, 2, 7, 0x2f7d32); B.add(x, 8, z, 4, 1.4, 4, 0x3b9a3f); }
  for (const [x, z, w, d] of [[-34, 0, 2, 12], [34, 0, 2, 12], [0, -34, 12, 2], [0, 34, 12, 2]]) B.add(x, 0, z, w, 1.8, d, 0x8d8f94); // low stone walls
  const map = B.finish(9, { sky: 0x8fd0f5, fog: [60, 170], hemi: [0xffffff, 0x6aa84f, 1.8], sun: [0xfff3d6, 2.0], ground: 0x6aa84f, clouds: true });
  map.bushes = bushes; map.glows = glows; map.holes = holes;
  map.spawns = map.spawns.filter((sp) => !holes.some((h) => sp.x > h.minx - 1.5 && sp.x < h.maxx + 1.5 && sp.z > h.minz - 1.5 && sp.z < h.maxz + 1.5)); // nobody spawns over a hole
  return map;
}
const GEN = [genZiggurat, genCanyon, genWarehouse, genFortress, genRooftops, genPit, genCourtyard, genYard, genNeonBox, genMeadow];
const _maps = {};

// secret crawlspaces: solid-looking blocks with a thin dark slit under them. Only a player shrunk with /size (about 0.3 or less, for the 0.55 high
// gap and 0.4 wide slits) fits, and inside is a little maze of low corridors. They sit around every map and blend in with the outer wall.
const CRAWL_H = 0.55;
const _rot = (rot, u, v) => (rot === 0 ? [u, v] : rot === 1 ? [-v, u] : rot === 2 ? [-u, -v] : [v, -u]);
// put(cx, cz, w, d, y, h, color): adds one box. Builds the 9x9 maze centred on (cx,cz); roofTop 0 = no roof (the caller supplies it)
function crawlMaze(put, cx, cz, rot, wc, roofTop, closedBack) {
  const add = (u, v, w, d, y, h, c) => { const [x, z] = _rot(rot, u, v); const sw = rot % 2 ? d : w, sd = rot % 2 ? w : d; put(cx + x, cz + z, sw, sd, y, h, c); };
  if (roofTop) add(0, 0, 9, 9, CRAWL_H, roofTop - CRAWL_H, wc);
  const wl = (u0, u1, v) => { if (u1 - u0 > 0.05) add((u0 + u1) / 2, v, u1 - u0, 0.5, 0, CRAWL_H, wc); };
  // perimeter: a narrow slit (0.4 wide) at the front to get in and one at the back to get out
  wl(-4.5, 3.3, -4.25); wl(3.7, 4.5, -4.25); if (closedBack) wl(-4.5, 4.5, 4.25); else { wl(-4.5, 3.3, 4.25); wl(3.7, 4.5, 4.25); }
  add(-4.25, 0, 0.5, 9, 0, CRAWL_H, wc); add(4.25, 0, 0.5, 9, 0, CRAWL_H, wc);
  // dividers with alternating gaps make a snaking corridor, plus a very narrow mouse hole in the middle of each one as a shortcut
  [[-2.25, -3.5], [-0.25, 3.5], [1.75, -3.5]].forEach(([v, g]) => {
    const pieces = g > 0 ? [[-4.5, -0.2], [0.2, g - 0.7]] : [[g + 0.7, -0.2], [0.2, 4.5]];
    for (const [u0, u1] of pieces) wl(u0, u1, v);
    wl(g > 0 ? g + 0.7 : -4.5, g > 0 ? 4.5 : g - 0.7, v);
  });
}
function addCrawl(map, index) {
  // tunnels are carved INSIDE existing big solid blocks (no extra blocks): the block's ground floor is hollowed out into the maze, its top stays untouched
  const rnd = mulberry32(index * 131 + 7), used = (map.crawl = map.crawl || []), cands = [];
  for (const b of map.boxes) {
    if (b.g || b.ceil || b.miny !== 0 || b.maxy < 1.1 || b.maxx - b.minx < 9.2 || b.maxz - b.minz < 9.2) continue;
    for (let rot = 0; rot < 4; rot++) {
      const alongX = rot === 0 || rot === 2, lo = (alongX ? b.minx : b.minz) + 4.5, hi = (alongX ? b.maxx : b.maxz) - 4.5;
      for (let k = 0; k < 3; k++) {
        const t = Math.round((lo + (hi - lo) * (k / 2)) * 2) / 2;
        const cx = rot === 0 || rot === 2 ? t : rot === 1 ? b.maxx - 4.5 : b.minx + 4.5, cz = rot === 1 || rot === 3 ? t : rot === 0 ? b.minz + 4.5 : b.maxz - 4.5;
        cands.push({ b, rot, cx, cz });
      }
    }
  }
  for (let i = cands.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [cands[i], cands[j]] = [cands[j], cands[i]]; }
  const ok = (c) => {
    for (const u of used) if (Math.abs(u.x - c.cx) < 11 && Math.abs(u.z - c.cz) < 11) return false;
    if (!map.boxes.includes(c.b)) return false;
    for (const v of [-5, -6]) for (const w of [-0.6, 0, 0.6]) { const [dx, dz] = _rot(c.rot, 3.5 + w, v); if (embedded(c.cx + dx, 0, c.cz + dz, map.boxes, 0.05, 0.36, 0.05)) return false; } // the slit must open onto free ground
    const x0 = c.cx - 4.7, x1 = c.cx + 4.7, z0 = c.cz - 4.7, z1 = c.cz + 4.7;
    for (const b of map.boxes) { if (b === c.b || b.g || b.ceil || b.miny > 0.6 || b.maxy < 0.05) continue; if (x1 > b.minx && x0 < b.maxx && z1 > b.minz && z0 < b.maxz) return false; } // nothing else may poke into the hollow
    for (const h of map.holes || []) if (x1 > h.minx && x0 < h.maxx && z1 > h.minz && z0 < h.maxz) return false;
    return true;
  };
  const mk = (x0, x1, z0, z1, y0, y1, src) => { if (x1 - x0 > 0.02 && z1 - z0 > 0.02 && y1 - y0 > 0.02) map.boxes.push({ ...src, minx: x0, maxx: x1, minz: z0, maxz: z1, miny: y0, maxy: y1 }); };
  const want = 5 - used.length;
  let made = 0;
  for (const c of cands) {
    if (made >= want) break;
    if (!ok(c)) continue;
    const b = c.b, R = { x0: c.cx - 4.5, x1: c.cx + 4.5, z0: c.cz - 4.5, z1: c.cz + 4.5 };
    map.boxes.splice(map.boxes.indexOf(b), 1);
    mk(b.minx, b.maxx, b.minz, b.maxz, CRAWL_H, b.maxy, b); // the top of the block, floating over the hollow
    mk(b.minx, R.x0, b.minz, b.maxz, 0, CRAWL_H, b); mk(R.x1, b.maxx, b.minz, b.maxz, 0, CRAWL_H, b); // the solid ground-floor rest of the block around the hollow
    mk(R.x0, R.x1, b.minz, R.z0, 0, CRAWL_H, b); mk(R.x0, R.x1, R.z1, b.maxz, 0, CRAWL_H, b);
    const put = (x, z, w, d, y, h, col) => map.boxes.push({ ...b, minx: x - w / 2, maxx: x + w / 2, miny: y, maxy: y + h, minz: z - d / 2, maxz: z + d / 2, c: col });
    crawlMaze(put, c.cx, c.cz, c.rot, b.c, 0, true); used.push({ x: c.cx, z: c.cz, rot: c.rot }); made++;
  }
  // maps without enough big blocks: hollow a long low corridor inside one of the thick outer walls instead, entered through a thin slit on the arena side
  const walls = map.boxes.filter((b) => !b.g && !b.ceil && b.miny === 0 && b.maxy >= 3);
  for (let i = walls.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [walls[i], walls[j]] = [walls[j], walls[i]]; }
  for (const b of walls) {
    if (made >= want) break;
    const dx = b.maxx - b.minx, dz = b.maxz - b.minz, ax = dx > dz, t = ax ? dz : dx, L = ax ? dx : dz;
    if (t < 1.8 || t > 3 || L < 24 || !map.boxes.includes(b)) continue;
    const l0 = ax ? b.minx : b.minz, cc = (ax ? b.minz + b.maxz : b.minx + b.maxx) / 2, sgn = cc > 0 ? -1 : 1;
    let carved = false;
    for (let attempt = 0; attempt < 14 && !carved; attempt++) {
    const p = Math.round((l0 + 8 + rnd() * (L - 16)) * 2) / 2, dir = rnd() < 0.5 ? -1 : 1, e = Math.max(l0 + 3, Math.min(l0 + L - 3, p + dir * 15)), a0 = Math.min(p - 0.5 * dir, e), a1 = Math.max(p - 0.5 * dir, e);
    if (a1 - a0 < 12) continue;
    const wx = (lo, hi, k0, k1) => ax ? { minx: lo, maxx: hi, minz: k0, maxz: k1 } : { minx: k0, maxx: k1, minz: lo, maxz: hi };
    const px = ax ? p : cc + sgn * (t / 2 + 1), pz = ax ? cc + sgn * (t / 2 + 1) : p; // a point just outside the slit
    let fine = true;
    for (const u of used) if (Math.hypot(u.x - (ax ? p : cc), u.z - (ax ? cc : p)) < 11) fine = false;
    for (const w of [-0.6, 0, 0.6]) for (const d of [1, 2]) { const o = ax ? [p + w, cc + sgn * (t / 2 + d)] : [cc + sgn * (t / 2 + d), p + w]; if (embedded(o[0], 0, o[1], map.boxes, 0.05, 0.36, 0.05)) fine = false; }
    const hb = wx(a0, a1, cc - 0.8, cc + 0.8);
    for (const o of map.boxes) { if (o === b || o.g || o.ceil || o.miny > 0.6 || o.maxy < 0.05) continue; if (hb.maxx > o.minx && hb.minx < o.maxx && hb.maxz > o.minz && hb.minz < o.maxz) fine = false; }
    if (!fine) continue;
    carved = true;
    map.boxes.splice(map.boxes.indexOf(b), 1);
    const put2 = (lo, hi, k0, k1, y0, y1) => { if (hi - lo > 0.02 && k1 - k0 > 0.02) map.boxes.push({ ...b, ...wx(lo, hi, k0, k1), miny: y0, maxy: y1 }); };
    const k0 = ax ? b.minz : b.minx, k1 = ax ? b.maxz : b.maxx, m0 = cc - 0.5, m1 = cc + 0.5, inner0 = sgn < 0; // inner0: the arena-side skin is the low-coordinate one
    put2(l0, l0 + L, k0, k1, CRAWL_H, b.maxy);
    put2(l0, a0, k0, k1, 0, CRAWL_H); put2(a1, l0 + L, k0, k1, 0, CRAWL_H);
    const sk = [[k0, m0, inner0], [m1, k1, !inner0]];
    for (const [s0, s1, isInner] of sk) { if (isInner) { put2(a0, p - 0.2, s0, s1, 0, CRAWL_H); put2(p + 0.2, a1, s0, s1, 0, CRAWL_H); } else put2(a0, a1, s0, s1, 0, CRAWL_H); }
    used.push({ x: ax ? p : cc, z: ax ? cc : p, rot: 0, wall: true, ax, sgn, p, cc, a0, a1, t }); made++;
    }
  }
  map.spawns = map.spawns.filter((sp) => !used.some((u) => Math.abs(sp.x - u.x) < 6.5 && Math.abs(sp.z - u.z) < 6.5));
}
// true when a point is inside one of the map's bushes (walk-through cover you can hide in)
export function inBush(map, x, y, z) {
  if (!map || !map.bushes) return false;
  for (const b of map.bushes) if (x > b.minx && x < b.maxx && z > b.minz && z < b.maxz && y > -1 && y < b.maxy) return true;
  return false;
}
// the pit: a sealed room far under every map where dug-down players fight 1v1
export const PIT = { x: 0, z: 0, y: -40, half: 5, h: 10 };
function pitBoxes() {
  const { x, z, y, half: hf, h } = PIT, c = 0x5b4129, mk = (minx, maxx, miny, maxy, minz, maxz) => ({ minx, maxx, miny, maxy, minz, maxz, c, g: 0, ceil: 0, pit: 1 });
  return [mk(x - hf - 1, x + hf + 1, y - 1, y, z - hf - 1, z + hf + 1), mk(x - hf - 1, x + hf + 1, y + h, y + h + 1, z - hf - 1, z + hf + 1),
    mk(x - hf - 1, x - hf, y, y + h, z - hf - 1, z + hf + 1), mk(x + hf, x + hf + 1, y, y + h, z - hf - 1, z + hf + 1),
    mk(x - hf, x + hf, y, y + h, z - hf - 1, z - hf), mk(x - hf, x + hf, y, y + h, z + hf, z + hf + 1)];
}
export function getMap(i = 0) {
  const n = MAP_NAMES.length;
  i = ((i % n) + n) % n;
  if (!_maps[i]) { _maps[i] = GEN[i](); addCrawl(_maps[i], i); _maps[i].boxes.push(...pitBoxes()); }
  return _maps[i];
}

// ---------------------------------------------------------------- physics
const EPS = 1e-4;
function overlap(p, b) {
  return p.x + (p.hw || P.HALF) > b.minx + EPS && p.x - (p.hw || P.HALF) < b.maxx - EPS &&
         p.z + (p.hw || P.HALF) > b.minz + EPS && p.z - (p.hw || P.HALF) < b.maxz - EPS &&
         p.y + (p.h || P.H) > b.miny + EPS && p.y < b.maxy - EPS;
}
function blockedAt(x, y, z, boxes) {
  const q = { x, y, z };
  for (const b of boxes) if (overlap(q, b)) return true;
  return false;
}
// p: {x,y,z,vx,vy,vz,onGround}. Axis-separated move with auto step-up for stairs.
// standing on something (feet at a surface under the footprint)? needed because with sub-stepping gravity can leave vy = 0 on the surface
function supported(p, boxes) {
  if (p.vy > 0) return false;
  for (const b of boxes) {
    if (p.x + (p.hw || P.HALF) > b.minx + EPS && p.x - (p.hw || P.HALF) < b.maxx - EPS && p.z + (p.hw || P.HALF) > b.minz + EPS && p.z - (p.hw || P.HALF) < b.maxz - EPS &&
        p.y >= b.maxy - 0.03 && p.y <= b.maxy + 0.03) return true;
  }
  return false;
}
function moveStep(p, dt, boxes) {
  if (!p.onGround && supported(p, boxes)) p.onGround = true;
  for (let ax = 0; ax < 2; ax++) {
    if (ax === 0) p.x += p.vx * dt; else p.z += p.vz * dt;
    for (const b of boxes) {
      if (!overlap(p, b)) continue;
      const rise = b.maxy - p.y;
      if (p.onGround && rise > 0 && rise <= MOVE.STEP && !blockedAt(p.x, b.maxy + 0.001, p.z, boxes)) { p.y = b.maxy; continue; }
      if (ax === 0) { p.x = p.x < (b.minx + b.maxx) / 2 ? b.minx - (p.hw || P.HALF) : b.maxx + (p.hw || P.HALF); p.vx = 0; }
      else { p.z = p.z < (b.minz + b.maxz) / 2 ? b.minz - (p.hw || P.HALF) : b.maxz + (p.hw || P.HALF); p.vz = 0; }
    }
  }
  p.y += p.vy * dt;
  p.onGround = false;
  for (const b of boxes) {
    if (!overlap(p, b)) continue;
    if (p.vy <= 0) { p.y = b.maxy; p.onGround = true; } else { p.y = b.miny - (p.h || P.H); }
    p.vy = 0;
  }
}

// push the player out of anything it is still embedded in (corners, stacked pushes), along the shallowest axis
function depenetrate(p, boxes) {
  for (let it = 0; it < 4; it++) {
    let moved = false;
    for (const b of boxes) {
      if (!overlap(p, b)) continue;
      const px = Math.min(p.x + (p.hw || P.HALF) - b.minx, b.maxx - (p.x - (p.hw || P.HALF)));
      const pz = Math.min(p.z + (p.hw || P.HALF) - b.minz, b.maxz - (p.z - (p.hw || P.HALF)));
      const pyUp = b.maxy - p.y, pyDn = p.y + (p.h || P.H) - b.miny;
      const py = Math.min(pyUp, pyDn);
      if (py <= px && py <= pz) { if (pyUp <= pyDn) { p.y = b.maxy; p.onGround = true; } else p.y = b.miny - (p.h || P.H); p.vy = 0; }
      else if (px <= pz) { p.x = p.x < (b.minx + b.maxx) / 2 ? b.minx - (p.hw || P.HALF) : b.maxx + (p.hw || P.HALF); p.vx = 0; }
      else { p.z = p.z < (b.minz + b.maxz) / 2 ? b.minz - (p.hw || P.HALF) : b.maxz + (p.hw || P.HALF); p.vz = 0; }
      moved = true;
    }
    if (!moved) break;
  }
}
export function moveAndCollide(p, dt, boxes) {
  // small sub-steps so fast movement / lag spikes can never skip through thin walls
  const n = Math.max(1, Math.ceil(dt / 0.016));
  const h = dt / n;
  for (let i = 0; i < n; i++) { moveStep(p, h, boxes); depenetrate(p, boxes); }
  if (!p.onGround && supported(p, boxes)) p.onGround = true;
}
// server-side: is a claimed position inside solid geometry (beyond rounding)?
export function embedded(x, y, z, boxes, tol = 0.12, h = 0, hw = 0) {
  const W = hw || P.HALF;
  for (const b of boxes) {
    if (b.g) continue;
    if (x + W - tol > b.minx && x - W + tol < b.maxx && z + W - tol > b.minz && z - W + tol < b.maxz && y + (h || P.H) - tol > b.miny && y + tol < b.maxy) return true;
  }
  return false;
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
export function hitPlayer(ox, oy, oz, dx, dy, dz, px, py, pz, hs = 1, ws = 1) { // hs < 1 = crouching (shorter body), ws = body width scale (the boss is wide)
  const th = rayAABB(ox, oy, oz, dx, dy, dz, px - 0.25 * ws, py + 1.35 * hs, pz - 0.25 * ws, px + 0.25 * ws, py + 1.8 * hs, pz + 0.25 * ws);
  const tb = rayAABB(ox, oy, oz, dx, dy, dz, px - 0.4 * ws, py, pz - 0.4 * ws, px + 0.4 * ws, py + 1.35 * hs, pz + 0.4 * ws);
  if (th < 0 && tb < 0) return null;
  if (th >= 0 && (tb < 0 || th <= tb)) return { t: th, head: true };
  return { t: tb, head: false };
}

// ------------------------------------------------------------------ elytra (Minecraft glide physics, scaled to the arena)
// Velocities are in Minecraft units (blocks per 20 Hz tick). World speed = v * 20 * ELY.SLOW, so every trajectory is
// the exact Minecraft one, just shrunk to fit the arena.
export const ELY = { SLOW: 0.6, TICK: 0.05, FW_TICKS: 22, FW_SPEED: 1.5, FW_CD: 0, MAXV: 5 }; // exact Minecraft rocket (target 1.5 b/t, ~22 ticks), no cooldown
// One tick of fall-flying. v = {x,y,z}; (lx,ly,lz) = unit look vector; fw = number of active fireworks pushing this tick.
export function elytraTick(v, lx, ly, lz, fw = 0) {
  const lookH = Math.hypot(lx, lz);
  const hs = Math.hypot(v.x, v.z);
  const sqrCos = lookH * lookH;                       // cos(pitch)^2 (look is a unit vector)
  for (let i = 0; i < fw; i++) {                       // firework boost (exact Minecraft rocket)
    v.x += lx * 0.1 + (lx * ELY.FW_SPEED - v.x) * 0.5;
    v.y += ly * 0.1 + (ly * ELY.FW_SPEED - v.y) * 0.5;
    v.z += lz * 0.1 + (lz * ELY.FW_SPEED - v.z) * 0.5;
  }
  v.y += 0.08 * (-1 + sqrCos * 0.75);                 // gravity, reduced by the wing lift
  if (v.y < 0 && lookH > 0) { const d = v.y * -0.1 * sqrCos; v.x += lx * d / lookH; v.y += d; v.z += lz * d / lookH; }
  if (ly > 0 && lookH > 0) { const d = hs * ly * 0.04; v.x -= lx * d / lookH; v.y += d * 3.2; v.z -= lz * d / lookH; } // pulling up trades speed for height
  if (lookH > 0) { v.x += (lx / lookH * hs - v.x) * 0.1; v.z += (lz / lookH * hs - v.z) * 0.1; }
  v.x *= 0.99; v.y *= 0.98; v.z *= 0.99;
  const sp = Math.hypot(v.x, v.y, v.z);
  if (sp > ELY.MAXV) { const k = ELY.MAXV / sp; v.x *= k; v.y *= k; v.z *= k; }
}

// ------------------------------------------------------------------ grenades (shared so the client can draw the exact flight path)
export const GREN = { SPEED: 26, UP: 5, GRAV: 20 };
export function grenadeStart(ex, ey, ez, dx, dy, dz) {
  const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
  return { x: ex + dx * 0.6, y: ey + dy * 0.6, z: ez + dz * 0.6, vx: dx * GREN.SPEED, vy: dy * GREN.SPEED + GREN.UP, vz: dz * GREN.SPEED };
}
// one server tick of grenade physics (gravity, then two sub-steps of movement with bounces)
export function grenadeTick(g, dt, boxes) {
  g.vy -= GREN.GRAV * dt;
  for (let sub = 0; sub < 2; sub++) {
    const h = dt / 2;
    for (const ax of ['x', 'y', 'z']) {
      const old = g[ax];
      g[ax] += g['v' + ax] * h;
      let inside = false;
      for (const b of boxes) {
        if (g.x > b.minx - 0.15 && g.x < b.maxx + 0.15 && g.y > b.miny - 0.15 && g.y < b.maxy + 0.15 && g.z > b.minz - 0.15 && g.z < b.maxz + 0.15) { inside = true; break; }
      }
      if (inside) {
        g[ax] = old; g['v' + ax] *= -0.45;
        if (ax === 'y') { g.vx *= 0.7; g.vz *= 0.7; if (Math.abs(g.vy) < 1) g.vy = 0; }
      }
    }
  }
}
// predicted path: points (one per tick) until the fuse runs out; the last point is where it blows up
export function grenadePath(ex, ey, ez, dx, dy, dz, boxes, fuse) {
  const g = grenadeStart(ex, ey, ez, dx, dy, dz), pts = [[g.x, g.y, g.z]];
  for (let t = 0; t < fuse - 1e-6; t += 0.05) { grenadeTick(g, 0.05, boxes); pts.push([g.x, g.y, g.z]); }
  return pts;
}

// ------------------------------------------------------------------ code hashing (so secret codes never appear in the source)
export function codeHash(str) {
  str = String(str).trim().toLowerCase();
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
