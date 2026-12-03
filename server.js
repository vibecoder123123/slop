// server.js — authoritative game server + static file host (Render free web service friendly)
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import * as S from './shared.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const ROUND_MS = (Number(process.env.ROUND_SECONDS) || S.ROUND_SECONDS) * 1000;
const BREAK_MS = (Number(process.env.BREAK_SECONDS) || S.BREAK_SECONDS) * 1000;

// ------------------------------------------------------------------ static files
const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/game.js': ['game.js', 'text/javascript; charset=utf-8'],
  '/shared.js': ['shared.js', 'text/javascript; charset=utf-8'],
  '/models.js': ['models.js', 'text/javascript; charset=utf-8'],
  '/config.js': ['config.js', 'text/javascript; charset=utf-8'],
  '/audio.js': ['audio.js', 'text/javascript; charset=utf-8'],
};
const THREE_DIR = path.join(__dirname, 'node_modules', 'three', 'build');

const server = http.createServer((req, res) => {
  const url = (req.url || '/').split('?')[0];
  if (url === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }
  let file = null, type = null, cache = 'no-cache';
  if (FILES[url]) { file = path.join(__dirname, FILES[url][0]); type = FILES[url][1]; }
  else if (url.startsWith('/three/')) {
    const name = path.basename(url);
    if (/^three\.module(\.min)?\.js$/.test(name)) { file = path.join(THREE_DIR, name); type = 'text/javascript; charset=utf-8'; cache = 'public, max-age=86400'; }
  }
  if (!file) { res.writeHead(404); res.end('not found'); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cache });
    res.end(data);
  });
});

// ------------------------------------------------------------------ state
let mapIndex = Math.floor(Math.random() * S.MAP_NAMES.length); // start on a random map after every restart
let MAP = S.getMap(mapIndex);
let boxes = MAP.boxes;
let spawns = MAP.spawns;
const nextMapIndex = () => (mapIndex + 1) % S.MAP_NAMES.length;
const mapInfo = () => ({ map: mapIndex, next: nextMapIndex() });
const players = new Map();
let nextId = 1;
let phase = 'active';
let phaseEnds = Date.now() + ROUND_MS;
let grenades = [];
let nextGid = 1;
let winds = [];
let nextWindId = 1;
let rosterDirty = true;
let lastRoster = 0;

const r2 = (v) => Math.round(v * 100) / 100;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function send(p, obj) {
  if (p.ws && p.ws.readyState === 1) p.ws.send(JSON.stringify(obj));
}
function broadcast(obj, except) {
  const s = JSON.stringify(obj);
  for (const p of players.values()) if (p !== except && p.ws && p.ws.readyState === 1) p.ws.send(s);
}
function cleanName(n) {
  n = String(n || '').replace(/[^\w \-.!]/g, '').trim().slice(0, 14);
  return n || 'Player' + Math.floor(100 + Math.random() * 900);
}

function newPlayer(ws, name, loadout) {
  const p = {
    id: nextId++, ws, name: cleanName(name), state: 'lobby',
    x: 0, y: 0, z: 0, yaw: 0, pitch: 0, cw: 'p',
    hp: S.MAX_HP, shield: 0, shieldExp: 0,
    kills: 0, deaths: 0, streak: 0, bestStreak: 0, deployed: false,
    loadout: S.sanitizeLoadout(loadout),
    lastShot: { p: 0, s: 0 }, itemCd: [0, 0], adrenUntil: 0,
    respawnAt: 0, protUntil: 0, lastDmg: 0, lastAct: Date.now(), hist: [], msgCount: 0, msgWindow: 0,
  };
  players.set(p.id, p);
  return p;
}

// ------------------------------------------------------------------ rounds
function rosterList() {
  return [...players.values()].map((p) => [p.id, p.name, p.kills, p.deaths, p.streak, p.state === 'alive' ? 1 : 0]);
}
function sendRoster() {
  rosterDirty = false; lastRoster = Date.now();
  broadcast({ t: 'roster', r: rosterList() });
}

function endRound() {
  phase = 'break';
  phaseEnds = Date.now() + BREAK_MS;
  const list = [...players.values()].filter((p) => !p.bot && (p.deployed || p.kills > 0 || p.deaths > 0));
  list.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || b.bestStreak - a.bestStreak);
  const top = list.slice(0, 8).map((p) => [p.name, p.kills, p.deaths, p.bestStreak]);
  const bonusFor = (rank) => (rank === 1 ? 150 : rank === 2 ? 100 : rank === 3 ? 60 : 20);
  for (const p of players.values()) {
    const idx = list.indexOf(p);
    const rank = idx >= 0 ? idx + 1 : 0;
    send(p, { t: 'roundEnd', top, rank, kills: p.kills, deaths: p.deaths, best: p.bestStreak, bonus: rank ? bonusFor(rank) : 0, endsAt: phaseEnds });
    p.state = 'lobby'; p.streak = 0; p.shield = 0; p.respawnAt = phaseEnds;
  }
  grenades = []; winds = [];
  broadcast({ t: 'phase', phase, endsAt: phaseEnds, ...mapInfo() });
  rosterDirty = true;
}
function startRound(rotate = true) {
  phase = 'active';
  phaseEnds = Date.now() + ROUND_MS;
  if (rotate) { mapIndex = nextMapIndex(); MAP = S.getMap(mapIndex); boxes = MAP.boxes; spawns = MAP.spawns; }
  grenades = []; winds = [];
  for (const p of players.values()) {
    p.kills = 0; p.deaths = 0; p.streak = 0; p.bestStreak = 0; p.deployed = false; p.respawnAt = 0; p.state = 'lobby';
  }
  broadcast({ t: 'phase', phase, endsAt: phaseEnds, ...mapInfo() });
  rosterDirty = true;
}

// ------------------------------------------------------------------ spawning
function pickSpawn(p) {
  const scored = spawns.map((s) => {
    let md = 1e9;
    for (const q of players.values()) {
      if (q === p || q.state !== 'alive') continue;
      md = Math.min(md, Math.hypot(q.x - s.x, q.z - s.z));
    }
    return { s, md };
  });
  scored.sort((a, b) => b.md - a.md);
  const top = scored.slice(0, Math.min(5, scored.length));
  return top[Math.floor(Math.random() * top.length)].s;
}
function deploy(p, loadout) {
  const t = Date.now();
  if (phase !== 'active' || p.state !== 'lobby' || t < p.respawnAt) { send(p, { t: 'denied', why: phase !== 'active' ? 'break' : 'wait' }); return; }
  p.loadout = S.sanitizeLoadout(loadout || p.loadout);
  const sp = pickSpawn(p);
  p.x = sp.x; p.y = 0; p.z = sp.z;
  p.yaw = Math.atan2(p.x, p.z); p.pitch = 0;
  p.state = 'alive'; p.hp = S.MAX_HP; p.shield = 0; p.shieldExp = 0; p.deployed = true;
  p.cw = 'p'; p.itemCd = [0, 0]; p.adrenUntil = 0; p.protUntil = t + S.SPAWN_PROTECT_MS; p.hist = [];
  p.lastShot = { p: 0, s: 0 };
  send(p, { t: 'spawn', x: r2(p.x), y: 0, z: r2(p.z), yaw: p.yaw, prot: S.SPAWN_PROTECT_MS });
  rosterDirty = true;
}

// ------------------------------------------------------------------ damage / kills
function damage(v, a, dmg, hs, wid) {
  const t = Date.now();
  if (v.state !== 'alive' || t < v.protUntil) return;
  const at = S.tierFor(a.streak);
  if (at && a !== v) dmg *= at.dmg;
  const vt = S.tierFor(v.streak);
  if (vt && vt.dr) dmg *= 1 - vt.dr;
  if (a === v) dmg *= 0.5;
  v.lastDmg = t;
  let rem = dmg;
  if (v.shield > 0) { const ab = Math.min(v.shield, rem); v.shield -= ab; rem -= ab; }
  v.hp -= rem;
  const dead = v.hp <= 0;
  if (a !== v) send(a, { t: 'hit', v: v.id, d: Math.round(dmg), hs: hs ? 1 : 0, k: dead ? 1 : 0 });
  send(v, { t: 'hurt', a: a.id, x: r2(a.x), z: r2(a.z), d: Math.round(dmg) });
  if (dead) kill(v, a, wid, hs);
}

function kill(v, a, wid, hs) {
  const t = Date.now();
  v.state = 'lobby'; v.deaths++;
  const lost = v.streak;
  v.streak = 0; v.hp = 0; v.shield = 0;
  v.respawnAt = t + S.RESPAWN_MS;
  if (a !== v && !a.bot && !v.bot) {
    a.kills++; a.streak++;
    a.bestStreak = Math.max(a.bestStreak, a.streak);
    const parts = [['Kill', 15]];
    const sb = Math.min(a.streak, 10) * 3;
    if (sb) parts.push(['Streak x' + a.streak, sb]);
    if (hs) parts.push(['Headshot', 5]);
    if (lost >= 3) parts.push(['Bounty', Math.min(100, lost * 5)]);
    const coins = parts.reduce((s, x) => s + x[1], 0);
    send(a, { t: 'reward', c: coins, p: parts });
    const tier = S.tierFor(a.streak);
    if (tier && tier.at === a.streak) {
      a.hp = Math.min(S.MAX_HP, a.hp + 25);
      if (tier.over) { a.shield = Math.max(a.shield, tier.over); a.shieldExp = 0; }
      send(a, { t: 'tier', name: tier.name, at: tier.at });
    }
  }
  broadcast({ t: 'kill', k: a.id, kn: a.name, v: v.id, vn: v.name, w: wid, hs: hs ? 1 : 0, ks: a.streak, vs: lost, self: a === v ? 1 : 0 });
  send(v, { t: 'died', by: a.id, byName: a.name, w: wid, hp: Math.max(0, Math.ceil(a.hp)), self: a === v ? 1 : 0, respawnAt: v.respawnAt, lost });
  rosterDirty = true;
}

// ------------------------------------------------------------------ shooting (server-side hit validation with lag rewind)
function rewind(q, ts) {
  const h = q.hist;
  if (!h.length) return [q.x, q.y, q.z];
  if (ts >= h[h.length - 1].t) return [q.x, q.y, q.z];
  if (ts <= h[0].t) return [h[0].x, h[0].y, h[0].z];
  for (let i = h.length - 1; i > 0; i--) {
    if (h[i - 1].t <= ts) {
      const A = h[i - 1], B = h[i], k = (ts - A.t) / (B.t - A.t || 1);
      return [A.x + (B.x - A.x) * k, A.y + (B.y - A.y) * k, A.z + (B.z - A.z) * k];
    }
  }
  return [h[0].x, h[0].y, h[0].z];
}

function handleShoot(p, m) {
  if (p.state !== 'alive' || phase !== 'active') return;
  const key = m.s === 's' ? 's' : 'p';
  const wid = p.loadout[key];
  const w = S.WEAPONS[wid];
  const t = Date.now();
  if (t - p.lastShot[key] < (1000 / w.rof) * 0.75) return;
  p.lastShot[key] = t;
  p.protUntil = 0;
  if (!Array.isArray(m.o) || !Array.isArray(m.d)) return;
  const o = m.o.map(Number);
  if (o.length !== 3 || o.some((v) => !Number.isFinite(v))) return;
  // origin must be near the player's eye
  if (Math.hypot(o[0] - p.x, o[1] - (p.y + S.P.EYE), o[2] - p.z) > 3) return;
  const ts = clamp(Number(m.ts) || t, t - 600, t);
  const dirs = m.d.slice(0, w.pellets);
  const targets = [...players.values()].filter((q) => q !== p && q.state === 'alive');
  const agg = new Map();
  const fx = [];
  for (const d of dirs) {
    if (!Array.isArray(d) || d.length !== 3) continue;
    let [dx, dy, dz] = d.map(Number);
    const l = Math.hypot(dx, dy, dz);
    if (!l || !Number.isFinite(l)) continue;
    dx /= l; dy /= l; dz /= l;
    const MAXR = 200;
    let tw = S.rayWorld(boxes, o[0], o[1], o[2], dx, dy, dz, MAXR);
    let bt = tw < 0 ? MAXR : tw;
    let best = null;
    for (const q of targets) {
      const pos = rewind(q, ts);
      const h = S.hitPlayer(o[0], o[1], o[2], dx, dy, dz, pos[0], pos[1], pos[2]);
      if (h && h.t < bt) { bt = h.t; best = { q, head: h.head }; }
    }
    if (best) {
      const dmg = w.dmg * (best.head ? w.head : 1) * S.falloff(w, bt) * (p.bot ? 0.5 : 1);
      const e = agg.get(best.q) || { dmg: 0, head: false };
      e.dmg += dmg; e.head = e.head || best.head;
      agg.set(best.q, e);
    }
    if (fx.length < 3) fx.push([r2(o[0] + dx * bt), r2(o[1] + dy * bt), r2(o[2] + dz * bt), best ? 1 : 0]);
  }
  broadcast({ t: 'fx', id: p.id, w: wid, o: o.map(r2), e: fx }, p);
  for (const [q, e] of agg) damage(q, p, e.dmg, e.head, wid);
}

// ------------------------------------------------------------------ items & grenades
function handleItem(p, m) {
  if (p.state !== 'alive' || phase !== 'active') return;
  const i = m.i === 1 ? 1 : 0;
  const id = p.loadout[i === 0 ? 'i1' : 'i2'];
  const it = S.ITEMS[id];
  const t = Date.now();
  if (!it || t < p.itemCd[i]) return;
  p.itemCd[i] = t + it.cd * 1000;
  p.protUntil = 0;
  if (id === 'medkit') p.hp = Math.min(S.MAX_HP, p.hp + it.heal);
  else if (id === 'shield') { p.shield = Math.max(p.shield, it.absorb); p.shieldExp = t + it.dur * 1000; }
  else if (id === 'adrenaline') p.adrenUntil = t + it.dur * 1000;
  else if (id === 'grenade') {
    let d = (m.d || []).map(Number);
    if (d.length !== 3 || d.some((v) => !Number.isFinite(v))) d = [0, 0, -1];
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    const ex = p.x, ey = p.y + S.P.EYE, ez = p.z;
    grenades.push({
      id: nextGid++, owner: p,
      x: ex + (d[0] / l) * 0.6, y: ey + (d[1] / l) * 0.6, z: ez + (d[2] / l) * 0.6,
      vx: (d[0] / l) * 16, vy: (d[1] / l) * 16 + 4, vz: (d[2] / l) * 16,
      fuse: it.fuse,
    });
  }
  send(p, { t: 'itemok', i, id });
}

function stepGrenades(dt) {
  const keep = [];
  for (const g of grenades) {
    g.fuse -= dt;
    g.vy -= 20 * dt;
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
    if (g.fuse <= 0) { explode(g); continue; }
    keep.push(g);
  }
  grenades = keep;
}
function explode(g) {
  const it = S.ITEMS.grenade;
  broadcast({ t: 'boom', x: r2(g.x), y: r2(g.y), z: r2(g.z) });
  for (const q of players.values()) {
    if (q.state !== 'alive') continue;
    const cx = q.x, cy = q.y + 0.9, cz = q.z;
    const d = Math.hypot(cx - g.x, cy - g.y, cz - g.z);
    if (d >= it.radius) continue;
    if (d > 0.4) {
      const hit = S.rayWorld(boxes, g.x, g.y, g.z, (cx - g.x) / d, (cy - g.y) / d, (cz - g.z) / d, d - 0.2);
      if (hit >= 0) continue;
    }
    damage(q, g.owner, it.dmg * (1 - d / it.radius), false, 'grenade');
  }
}


// ------------------------------------------------------------------ ningle cheat code: wind charge, mace, spear
const HPS = S.MAX_HP / 20; // Minecraft numbers are out of 20 HP
const NING = { WIND_CD: 500, MACE_CD: 1000, SPEAR_CD: 700, WIND_SPEED: 24, WIND_LIFE: 3, WIND_R: 3, WIND_POWER: 20,
  MACE_BASE: 6 * HPS, MACE_REACH: 3.2, SMASH_MIN: 1.5, SMASH_R: 3.5, SMASH_POWER: 13,
  SPEAR_DMG: 4 * HPS, SPEAR_REACH: 5, SPEAR_CONE: 0.8 };
const unit = (d) => {
  if (!Array.isArray(d) || d.length !== 3) return null;
  const x = Number(d[0]), y = Number(d[1]), z = Number(d[2]);
  if (![x, y, z].every(Number.isFinite)) return null;
  const l = Math.hypot(x, y, z);
  return l < 0.01 ? null : [x / l, y / l, z / l];
};
function knock(q, v) {
  if (q.bot) { q.vx += v[0]; q.vy += v[1]; q.vz += v[2]; q.onGround = false; }
  else send(q, { t: 'kb', v: v.map(r2) });
}
// push every living player (bots too) away from a point; `skip` is a list of players to leave alone
function gust(x, y, z, radius, power, skip) {
  broadcast({ t: 'gust', x: r2(x), y: r2(y), z: r2(z), r: radius });
  for (const q of players.values()) {
    if (q.state !== 'alive' || (skip && skip.includes(q))) continue;
    const cx = q.x, cy = q.y + 0.9, cz = q.z;
    const dx = cx - x, dy = cy - y, dz = cz - z, d = Math.hypot(dx, dy, dz);
    if (d >= radius) continue;
    if (d > 0.4) {
      const hit = S.rayWorld(boxes, x, y, z, dx / d, dy / d, dz / d, d - 0.2);
      if (hit >= 0) continue;
    }
    let nx = d < 0.05 ? 0 : dx / d, ny = d < 0.05 ? 1 : dy / d, nz = d < 0.05 ? 0 : dz / d;
    ny += 0.45; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const k = power * Math.max(0.2, 1 - d / radius);
    knock(q, [nx * k, ny * k, nz * k]);
  }
}
function stepWinds(dt) {
  const keep = [];
  for (const w of winds) {
    w.life -= dt;
    const dist = NING.WIND_SPEED * dt;
    let t = S.rayWorld(boxes, w.x, w.y, w.z, w.dx, w.dy, w.dz, dist);
    let hitP = false;
    for (const q of players.values()) {
      if (q.state !== 'alive' || q === w.owner) continue;
      const h = S.hitPlayer(w.x, w.y, w.z, w.dx, w.dy, w.dz, q.x, q.y, q.z);
      if (h && h.t <= dist && (t < 0 || h.t < t)) { t = h.t; hitP = true; }
    }
    if (t >= 0 || w.life <= 0 || w.y < -2) {
      const k = t >= 0 ? Math.max(0, t - 0.15) : dist;
      gust(w.x + w.dx * k, w.y + w.dy * k, w.z + w.dz * k, NING.WIND_R, NING.WIND_POWER);
      continue;
    }
    w.x += w.dx * dist; w.y += w.dy * dist; w.z += w.dz * dist;
    keep.push(w);
  }
  winds = keep;
}
// how many blocks the player has fallen (0 unless currently dropping)
function fallBlocks(p) {
  const t = Date.now();
  let top = p.y;
  for (const h of p.hist) if (t - h.t < 2500 && h.y > top) top = h.y;
  const prev = p.hist.length > 4 ? p.hist[p.hist.length - 5].y : p.y;
  return p.y < prev - 0.2 ? top - p.y : 0;
}
function meleeTarget(p, d, reach, cone) {
  const ex = p.x, ey = p.y + S.P.EYE, ez = p.z;
  let best = null, bd = 1e9;
  for (const q of players.values()) {
    if (q === p || q.state !== 'alive') continue;
    const dx = q.x - ex, dy = q.y + 0.9 - ey, dz = q.z - ez, dist = Math.hypot(dx, dy, dz);
    if (dist - 0.5 > reach || dist < 0.01) continue;
    if ((dx * d[0] + dy * d[1] + dz * d[2]) / dist < cone) continue;
    if (dist > 0.6 && S.rayWorld(boxes, ex, ey, ez, dx / dist, dy / dist, dz / dist, dist - 0.4) >= 0) continue;
    if (dist < bd) { bd = dist; best = q; }
  }
  return best;
}
function smashBonus(b) {
  return (Math.min(b, 3) * 4 + Math.min(Math.max(b - 3, 0), 5) * 2 + Math.max(b - 8, 0)) * HPS;
}
function handleNing(p, m) {
  if (!p.ningle || p.state !== 'alive' || phase !== 'active') return;
  const d = unit(m.d);
  if (!d) return;
  const t = Date.now();
  p.ncd = p.ncd || { w: 0, m: 0, s: 0 };
  p.protUntil = 0;
  if (m.k === 'w') {
    if (t < p.ncd.w) return;
    p.ncd.w = t + NING.WIND_CD;
    winds.push({ id: nextWindId++, owner: p, x: p.x + d[0] * 0.8, y: p.y + S.P.EYE + d[1] * 0.8, z: p.z + d[2] * 0.8, dx: d[0], dy: d[1], dz: d[2], life: NING.WIND_LIFE });
  } else if (m.k === 'm') {
    if (t < p.ncd.m) return;
    p.ncd.m = t + NING.MACE_CD;
    const q = meleeTarget(p, d, NING.MACE_REACH, 0.5);
    if (!q) return;
    const blocks = fallBlocks(p);
    if (blocks > NING.SMASH_MIN) {
      damage(q, p, NING.MACE_BASE + smashBonus(blocks), false, 'mace');
      gust(q.x, q.y + 0.9, q.z, NING.SMASH_R, NING.SMASH_POWER, [p, q]);
      send(p, { t: 'smash', f: r2(blocks) });
    } else damage(q, p, NING.MACE_BASE, false, 'mace');
  } else if (m.k === 's') {
    if (t < p.ncd.s) return;
    p.ncd.s = t + NING.SPEAR_CD;
    const q = meleeTarget(p, d, NING.SPEAR_REACH, NING.SPEAR_CONE);
    if (q) damage(q, p, NING.SPEAR_DMG, false, 'spear');
  }
}


// ------------------------------------------------------------------ bots (just for fun: no coins, no streaks, no ranking)
const BOT_TARGET = process.env.BOTS !== undefined ? Number(process.env.BOTS) : 6; // total players to aim for; each real player replaces one bot
const BOT_NAMES = ['Rex', 'Blocky', 'Noob', 'Pixel', 'Tank', 'Ziggy', 'Brick', 'Lego', 'Turbo', 'Dummy', 'Chunk', 'Stud'];
const BOT_KITS = [['carbine', 'pistol'], ['smg', 'pistol'], ['shotgun', 'pistol'], ['ar', 'revolver'], ['carbine', 'machinepist'], ['smg', 'revolver']];
const realCount = () => { let n = 0; for (const p of players.values()) if (!p.bot) n++; return n; };
// real players that are actually talking to us (a half-dead ghost socket from a reconnect must not count)
const presentCount = () => { const t = Date.now(); let n = 0; for (const p of players.values()) if (!p.bot && t - (p.lastMsg || 0) < 8000) n++; return n; };
function addBot() {
  const used = new Set([...players.values()].map((p) => p.name));
  const nm = BOT_NAMES.filter((n) => !used.has('BOT ' + n));
  const kit = BOT_KITS[Math.floor(Math.random() * BOT_KITS.length)];
  const p = newPlayer(null, 'BOT ' + (nm.length ? nm[Math.floor(Math.random() * nm.length)] : Math.floor(Math.random() * 99)), { p: kit[0], s: kit[1], i1: 'medkit', i2: null });
  p.bot = true; p.vx = p.vy = p.vz = 0; p.onGround = true;
  p.ai = { tgt: 0, reactAt: 0, strafe: 1, strafeT: 0, burstEnd: 0, pauseEnd: 0, lx: 0, lz: 0, stuckT: 0, wx: 0, wz: 0, wT: 0 };
  p.respawnAt = Date.now() + 800 + Math.random() * 2500;
  rosterDirty = true;
}
function syncBots() {
  const real = presentCount();
  const want = real === 1 ? Math.max(0, BOT_TARGET - 1) : 0; // bots only keep a lone player company; any second real player removes them all
  const bots = [...players.values()].filter((p) => p.bot);
  for (let i = bots.length; i < want; i++) addBot();
  if (bots.length > want) {
    bots.sort((a, b) => (a.state === 'alive') - (b.state === 'alive')); // drop dead ones first
    for (const b of bots.slice(0, bots.length - want)) { players.delete(b.id); broadcast({ t: 'leave', id: b.id }); }
    rosterDirty = true;
  }
}
function botsThink(t, dt) {
  for (const b of players.values()) {
    if (!b.bot) continue;
    if (b.state !== 'alive') { if (b.state === 'lobby' && t >= b.respawnAt) deploy(b, b.loadout); continue; }
    const A = b.ai, w = S.WEAPONS[b.loadout.p];
    const ex = b.x, ey = b.y + S.P.EYE, ez = b.z;
    // target: nearest living real player, else nearest bot
    let tg = null, td = 1e9;
    for (const q of players.values()) {
      if (q === b || q.state !== 'alive') continue;
      const d = Math.hypot(q.x - b.x, q.z - b.z) + (q.bot ? 40 : 0);
      if (d < td) { td = d; tg = q; }
    }
    let dx = 0, dz = 0, dist = 0, los = false;
    if (tg) {
      dx = tg.x - b.x; dz = tg.z - b.z; dist = Math.hypot(dx, dz) || 0.01;
      const ty = tg.y + 1.0, vx = dx, vy = ty - ey, vz = dz, vl = Math.hypot(vx, vy, vz) || 1;
      const hit = S.rayWorld(boxes, ex, ey, ez, vx / vl, vy / vl, vz / vl, vl - 0.4);
      los = hit < 0 && dist < 70;
      if (A.tgt !== tg.id) { A.tgt = tg.id; A.reactAt = t + 700 + Math.random() * 500; }
      if (!los) A.reactAt = Math.max(A.reactAt, t + 350);
      // aim
      const err = (0.05 + vl * 0.003) * (A.moving ? 1.5 : 1);
      const ax = vx / vl + (Math.random() - 0.5) * err * 2, ay = vy / vl + (Math.random() - 0.5) * err * 2, az = vz / vl + (Math.random() - 0.5) * err * 2;
      b.yaw = Math.atan2(-vx, -vz); b.pitch = clamp(Math.atan2(vy, Math.hypot(vx, vz)), -1.2, 1.2);
      if (los && t >= A.reactAt && dist < Math.min(40, Math.max(18, w.fe * 0.9))) {
        if (t >= A.pauseEnd) {
          if (!A.burstEnd || t > A.burstEnd) A.burstEnd = t + (w.auto ? 350 + Math.random() * 450 : 250 + Math.random() * 350);
          const dirs = [];
          for (let i = 0; i < w.pellets; i++) {
            const sp = w.pellets > 1 ? 0.05 : 0;
            dirs.push([ax + (Math.random() - 0.5) * sp * 2, ay + (Math.random() - 0.5) * sp * 2, az + (Math.random() - 0.5) * sp * 2]);
          }
          handleShoot(b, { s: 'p', o: [ex, ey, ez], d: dirs, ts: t });
          if (t > A.burstEnd) { A.pauseEnd = t + 700 + Math.random() * 900; A.burstEnd = 0; }
        }
      }
    }
    // movement
    A.strafeT -= dt; if (A.strafeT <= 0) { A.strafe = Math.random() < 0.5 ? -1 : 1; A.strafeT = 0.8 + Math.random() * 1.6; }
    let mx = 0, mz = 0;
    if (tg) {
      const nx = dx / dist, nz = dz / dist;
      const fwd = !los ? 1 : dist > 22 ? 1 : dist < 9 ? -0.7 : 0.1;
      mx = nx * fwd + -nz * A.strafe * (los ? 0.9 : 0.2);
      mz = nz * fwd + nx * A.strafe * (los ? 0.9 : 0.2);
    } else {
      A.wT -= dt; if (A.wT <= 0) { const a = Math.random() * 6.28; A.wx = Math.cos(a); A.wz = Math.sin(a); A.wT = 1 + Math.random() * 2; }
      mx = A.wx; mz = A.wz;
    }
    A.goT = (A.goT || 0) - dt;
    if (A.goT <= 0) { A.moving = !A.moving || Math.random() < 0.25; A.goT = A.moving ? 0.5 + Math.random() * 1.0 : 0.25 + Math.random() * 0.5; }
    const ml = Math.hypot(mx, mz) || 1;
    const sp = A.moving ? 4.3 : 0;
    const k = Math.min(1, dt * 9);
    b.vx += ((mx / ml) * sp - b.vx) * k; b.vz += ((mz / ml) * sp - b.vz) * k;
    // jump when stuck against something
    const moved = Math.hypot(b.x - A.lx, b.z - A.lz); A.lx = b.x; A.lz = b.z;
    A.stuckT = A.moving && moved < 4.3 * dt * 0.3 ? A.stuckT + dt : 0;
    if (b.onGround && A.stuckT > 0.2) { b.vy = S.MOVE.JUMP; A.stuckT = 0; if (Math.random() < 0.5) A.strafe = -A.strafe; }
    b.vy -= S.MOVE.GRAV * dt;
    S.moveAndCollide(b, dt, boxes);
    b.x = clamp(b.x, -S.ARENA + 0.4, S.ARENA - 0.4); b.z = clamp(b.z, -S.ARENA + 0.4, S.ARENA - 0.4);
    if (b.y < -5) { b.y = 0; }
    if (t - b.lastDmg > 4000 && b.hp < S.MAX_HP) b.hp = Math.min(S.MAX_HP, b.hp + 8 * dt);
    b.lastAct = t;
  }
}

// ------------------------------------------------------------------ tick
function tick() {
  const t = Date.now();
  const dt = 1 / S.TICK_HZ;
  if (players.size === 0) {
    // nobody here: hold a fresh full round so the first arrival never joins a half-spent clock
    if (phase === 'break') startRound(false);
    phaseEnds = t + ROUND_MS;
    grenades = []; winds = [];
    return;
  }
  if (t >= phaseEnds) { if (phase === 'active') endRound(); else startRound(); }
  for (const p of players.values()) {
    if (p.state !== 'alive') continue;
    if (p.shieldExp && t > p.shieldExp) { p.shield = 0; p.shieldExp = 0; }
    const tier = S.tierFor(p.streak);
    if (tier && tier.regen && p.hp < S.MAX_HP && t - p.lastDmg > 3000) p.hp = Math.min(S.MAX_HP, p.hp + tier.regen * dt);
    p.hist.push({ t, x: p.x, y: p.y, z: p.z });
    if (p.hist.length > 40) p.hist.shift();
  }
  if (phase === 'active') botsThink(t, dt);
  stepGrenades(dt);
  stepWinds(dt);
  const ps = [];
  for (const p of players.values()) {
    if (p.state !== 'alive') continue;
    let fl = 0;
    if (p.shield > 0) fl |= 1;
    if (t < p.adrenUntil) fl |= 2;
    if (t < p.protUntil) fl |= 4;
    ps.push([p.id, r2(p.x), r2(p.y), r2(p.z), r2(p.yaw), r2(p.pitch), Math.ceil(p.hp), Math.ceil(p.shield), p.streak, p.loadout[p.cw === 's' ? 's' : 'p'], fl]);
  }
  const gs = grenades.map((g) => [g.id, r2(g.x), r2(g.y), r2(g.z)]);
  const wc = winds.map((w) => [w.id, r2(w.x), r2(w.y), r2(w.z)]);
  broadcast({ t: 's', st: t, ps, gs, wc });
  if (rosterDirty && t - lastRoster > 400) sendRoster();
  else if (t - lastRoster > 3000) sendRoster();
}
setInterval(() => { try { tick(); } catch (e) { console.error('tick error', e); } }, 1000 / S.TICK_HZ);
setInterval(syncBots, 3000);
process.on('uncaughtException', (e) => console.error('uncaught', e));
process.on('unhandledRejection', (e) => console.error('unhandled', e));

// ------------------------------------------------------------------ websocket
const wss = new WebSocketServer({ server, maxPayload: 8192, perMessageDeflate: false });
wss.on('connection', (ws) => {
  let me = null;
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; ws.missed = 0; });
  ws.on('message', (raw) => { try {
    ws.isAlive = true; ws.missed = 0; // any traffic proves the link is alive
    if (me) me.lastMsg = Date.now();
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    if (me) {
      const t = Date.now();
      if (t - me.msgWindow > 1000) { me.msgWindow = t; me.msgCount = 0; }
      if (++me.msgCount > 250) return;
    }
    if (m.t === 'join') {
      if (me) return;
      if (realCount() >= S.MAX_PLAYERS) { ws.send(JSON.stringify({ t: 'full' })); return; }
      me = newPlayer(ws, m.name, m.loadout); me.lastMsg = Date.now();
      syncBots();
      send(me, { t: 'welcome', id: me.id, st: Date.now(), phase, endsAt: phaseEnds, ...mapInfo(), roster: rosterList() });
      rosterDirty = true;
      return;
    }
    if (!me) return;
    if (m.t === 'act' || m.t === 'deploy' || m.t === 'shoot' || m.t === 'item') me.lastAct = Date.now();
    switch (m.t) {
      case 'deploy': deploy(me, m.loadout); break;
      case 'st':
        if (me.state !== 'alive') break;
        { const x = Number(m.x), y = Number(m.y), z = Number(m.z);
          if (![x, y, z].every(Number.isFinite)) break;
          const nx = clamp(x, -S.ARENA, S.ARENA), ny = clamp(y, -2, 40), nz = clamp(z, -S.ARENA, S.ARENA);
          const now = Date.now();
          const el = Math.min(1, Math.max(0.03, (now - (me.lastSt || now)) / 1000));
          const hd = Math.hypot(nx - me.x, nz - me.z);
          let bad = hd > S.MOVE.SPRINT * 1.9 * el + 1.2 || Math.abs(ny - me.y) > 40 * el + 1.5 || S.embedded(nx, ny, nz, boxes);
          if (!bad && hd > 0.4) { // sweep the path so nobody can hop through a wall between two updates
            const n = Math.ceil(hd / 0.3);
            for (let i = 1; i < n && !bad; i++) { const f = i / n; if (S.embedded(me.x + (nx - me.x) * f, me.y + (ny - me.y) * f, me.z + (nz - me.z) * f, boxes, 0.2)) bad = true; }
          }
          me.lastSt = now;
          if (bad) { send(me, { t: 'tp', x: me.x, y: me.y, z: me.z }); break; }
          me.x = nx; me.y = ny; me.z = nz;
          me.yaw = Number(m.yaw) || 0; me.pitch = clamp(Number(m.pitch) || 0, -1.6, 1.6);
          me.cw = m.w === 's' ? 's' : 'p'; }
        break;
      case 'shoot': handleShoot(me, m); break;
      case 'item': handleItem(me, m); break;
      case 'ningle': me.ningle = m.on !== false; break;
      case 'ning': handleNing(me, m); break;
      case 'ping': send(me, { t: 'pong', c: m.c }); break;
    }
  } catch (e) { console.error('msg error', e); } });
  ws.on('close', () => {
    if (me) { players.delete(me.id); broadcast({ t: 'leave', id: me.id }); rosterDirty = true; syncBots(); }
  });
  ws.on('error', () => {});
});
const IDLE_MS = (Number(process.env.IDLE_MINUTES) || 5) * 60 * 1000;
setInterval(() => {
  const t = Date.now();
  for (const p of players.values()) {
    if (p.ws && t - p.lastAct > IDLE_MS) { send(p, { t: 'kicked' }); try { p.ws.close(); } catch {} }
  }
}, 15000);
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive && (ws.missed = (ws.missed || 0) + 1) >= 3) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch {}
  }
}, 25000);

// ------------------------------------------------------------------ keep the free Render instance awake (always online)
const SELF = process.env.RENDER_EXTERNAL_URL;
if (SELF && process.env.KEEPALIVE !== '0') {
  setInterval(() => { fetch(SELF + '/healthz').catch(() => {}); }, 9 * 60 * 1000);
}

server.listen(PORT, () => console.log('Block Kills server on :' + PORT));
