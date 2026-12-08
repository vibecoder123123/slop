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

// Kill switch: the game is offline while a file named DOWN exists next to server.js (or env GAME_DOWN=1). Delete the file and redeploy to bring it back.
const isDown = () => process.env.GAME_DOWN === '1' || fs.existsSync(path.join(__dirname, 'DOWN'));
const server = http.createServer((req, res) => {
  const url = (req.url || '/').split('?')[0];
  if (url === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }
  if (isDown()) { res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', 'Retry-After': '3600' }); res.end('<!doctype html><title>Offline</title><body style="font-family:sans-serif;background:#111;color:#eee;display:grid;place-items:center;height:100vh;margin:0"><h1>Offline for now</h1></body>'); return; }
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

// secret codes are stored only as hashes so they can't be read from the source (env SECRET_CODE / CHUD_CODE / ELY_CODE / PLANE_CODE can override)
const hashOf = (envName, def) => (process.env[envName] ? S.codeHash(process.env[envName]) : def);
const SECRET_CODE = hashOf('SECRET_CODE', 'l9128uvnu1');
const BUILD_ID = String(Date.now()); // changes every deploy; clients with an old page reload themselves
const CHUD_CODE = hashOf('CHUD_CODE', 'u45sjzwo4a');
const ELY_CODE = hashOf('ELY_CODE', '1ix4wit70hf');
const BOT_CODE = hashOf('BOT_CODE', '2cfzacpbxc4');
const MAGE_CODE = hashOf('MAGE_CODE', '15oq5kryvd2');
const DIG_CODE = hashOf('DIG_CODE', '37bbny0o40');
const PLANE_CODES = process.env.PLANE_CODE ? [S.codeHash(process.env.PLANE_CODE)] : ['1guswdrv9a6', '1s6jdnsttue', '4eno1iwf5v', 'i0endzx5su']; // a few spellings are accepted
if (process.env.TEST_BOSS_HP) S.BOSS.HP = S.BOSS.HP2 = Number(process.env.TEST_BOSS_HP); // tests only
const LW_CODES = process.env.LW_CODE ? [S.codeHash(process.env.LW_CODE)] : ['7k4d11ohrc', 'gkpxcsb39z']; // a couple of spellings are accepted
const BOSS2_CODES = process.env.BOSS2_CODE ? [S.codeHash(process.env.BOSS2_CODE)] : ['zuqsqbu7f7', '148mgockvja', '26wl1mya9zj']; // the awakened golem (a few spellings)
const BOSS_CODES = process.env.BOSS_CODE ? [S.codeHash(process.env.BOSS_CODE)] : ['228clvp9if', '1ehhrzlvr3u', 'gxoc2zau3x']; // a few spellings are accepted

function send(p, obj) {
  if (p.ws && p.ws.readyState === 1) p.ws.send(JSON.stringify(obj));
}

// ------------------------------------------------------------------ one game room (ffa / 1v1 / 2v2); each has its own players, map, clock
function createRoom(roomKey, cfg) {
// ------------------------------------------------------------------ state
let mapIndex = process.env.TEST_MAP && cfg.maps.includes(Number(process.env.TEST_MAP)) ? Number(process.env.TEST_MAP) : cfg.maps[Math.floor(Math.random() * cfg.maps.length)]; // start on a random map after every restart (TEST_MAP is for automated tests only)
let MAP = S.getMap(mapIndex);
let boxes = MAP.boxes;
let spawns = MAP.spawns;
let vote = null; // end-of-round map vote: { opts: [3 map ids], votes: Map(playerId -> option) }
const voteCounts = () => vote.opts.map((_, i) => [...vote.votes.values()].filter((v) => v === i).length);
const voteLeader = () => { const c = voteCounts(); let b = 0; for (let i = 1; i < c.length; i++) if (c[i] > c[b]) b = i; return vote.opts[b]; }; // ties go to the first option
const nextMapIndex = () => vote ? voteLeader() : cfg.maps[(cfg.maps.indexOf(mapIndex) + 1) % cfg.maps.length];
let fullAt = 0, hostId = 0; // the room host (first real player in); only the host can move players between teams
const mapInfo = () => ({ map: mapIndex, next: nextMapIndex(), have: realCount(), need: cfg.need, mode: cfg.mode, host: hostId });
const ally = (a, b) => !!cfg.teams && a.team >= 0 && a.team === b.team;
let winLabel = '';
const players = new Map();
let nextId = 1;
let phase = cfg.need > 1 ? 'wait' : 'active';
let phaseEnds = Date.now() + cfg.roundMs;
let grenades = [];
let nextGid = 1;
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
    team: -1, kills: 0, deaths: 0, streak: 0, bestStreak: 0, deployed: false,
    loadout: S.sanitizeLoadout(loadout),
    lastShot: { p: 0, s: 0 }, itemCd: [0, 0], adrenUntil: 0,
    respawnAt: 0, protUntil: 0, lastDmg: 0, lastAct: Date.now(), hist: [], msgCount: 0, msgWindow: 0,
  };
  players.set(p.id, p);
  return p;
}

// ------------------------------------------------------------------ rounds
function rosterList() {
  return [...players.values()].map((p) => [p.id, p.name, p.kills, p.deaths, p.streak, p.state === 'alive' ? 1 : 0, p.team]);
}
function sendRoster() {
  rosterDirty = false; lastRoster = Date.now();
  broadcast({ t: 'roster', r: rosterList() });
}

function teamKills(tm) { let n = 0; for (const q of players.values()) if (q.team === tm) n += q.kills; return n; }
function teamNames(tm) { return [...players.values()].filter((q) => q.team === tm && !q.bot).map((q) => q.name).join(' + '); }
function endRound() {
  winLabel = '';
  if (cfg.teams) { const a = teamKills(0), b = teamKills(1); winLabel = a === b ? 'DRAW' : (a > b ? teamNames(0) : teamNames(1)) + ' WIN' + (cfg.mode === 'd1' ? 'S' : ''); }
  phase = 'break';
  phaseEnds = Date.now() + cfg.breakMs;
  const list = [...players.values()].filter((p) => !p.bot && (p.deployed || p.kills > 0 || p.deaths > 0));
  list.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || b.bestStreak - a.bestStreak);
  const top = list.slice(0, 8).map((p) => [p.name, p.kills, p.deaths, p.bestStreak]);
  const bonusFor = (rank) => (rank === 1 ? 150 : rank === 2 ? 100 : rank === 3 ? 60 : 20);
  for (const p of players.values()) {
    const idx = list.indexOf(p);
    const rank = idx >= 0 ? idx + 1 : 0;
    send(p, { t: 'roundEnd', top, rank, kills: p.kills, deaths: p.deaths, best: p.bestStreak, bonus: rank ? bonusFor(rank) : 0, endsAt: phaseEnds, win: winLabel });
    p.state = 'lobby'; p.streak = 0; p.shield = 0; p.respawnAt = phaseEnds;
  }
  grenades = [];
  vote = null;
  if (cfg.maps.length >= 3) { // players vote on the next map: 3 random options
    const pool = cfg.maps.filter((m) => m !== mapIndex).sort(() => Math.random() - 0.5);
    vote = { opts: pool.slice(0, 3), votes: new Map() };
  }
  broadcast({ t: 'phase', phase, endsAt: phaseEnds, ...mapInfo() });
  if (vote) broadcast({ t: 'vote', opts: vote.opts, c: voteCounts(), endsAt: phaseEnds });
  rosterDirty = true;
}
function toWait() {
  phase = 'wait'; phaseEnds = Date.now() + cfg.roundMs; grenades = [];
  for (const p of players.values()) { p.kills = 0; p.deaths = 0; p.streak = 0; p.bestStreak = 0; p.deployed = false; p.state = 'lobby'; p.respawnAt = 0; }
  broadcast({ t: 'phase', phase, endsAt: phaseEnds, ...mapInfo() });
  rosterDirty = true;
}
function sendWaitRoster(t) { if (rosterDirty || t - lastRoster > 1500) sendRoster(); }
function startRound(rotate = true) {
  phase = 'active';
  phaseEnds = Date.now() + cfg.roundMs;
  if (rotate) { mapIndex = nextMapIndex(); MAP = S.getMap(mapIndex); boxes = MAP.boxes; spawns = MAP.spawns; }
  vote = null;
  grenades = [];
  for (const p of players.values()) {
    p.kills = 0; p.deaths = 0; p.streak = 0; p.bestStreak = 0; p.deployed = false; p.respawnAt = 0; p.state = 'lobby';
  }
  broadcast({ t: 'phase', phase, endsAt: phaseEnds, ...mapInfo() });
  rosterDirty = true;
}

// ------------------------------------------------------------------ spawning
function pickSpawn(p) {
  const pool = cfg.teams && p.team >= 0 && MAP.teamSpawns ? MAP.teamSpawns[p.team] : spawns;
  const scored = pool.map((s) => {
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
  const sp = process.env.TEST_FIXED_SPAWN ? { x: spawns[0].x + (p.id % 2) * 2, z: spawns[0].z } : pickSpawn(p); // TEST_FIXED_SPAWN is for automated tests only
  p.x = sp.x; p.y = p.plane ? 22 : 0; p.z = sp.z; // plane mode starts in the air
  p.yaw = Math.atan2(p.x, p.z); p.pitch = 0;
  p.state = 'alive'; p.hp = S.MAX_HP; p.shield = 0; p.shieldExp = 0; p.deployed = true;
  p.peakY = 0; p.fall = 0; p.cw = 'p'; p.itemCd = [0, 0]; p.adrenUntil = 0; p.protUntil = t + S.SPAWN_PROTECT_MS; p.hist = [];
  if (p.boss) { p.bhp = p.bmax || S.BOSS.HP; p.size = S.BOSS.SIZE; p.bshieldUntil = 0; p.bcd = {}; p.leapUntil = 0; p.beamUntil = 0; p.awake = p.bvar === 'aw'; }
  p.lastShot = { p: 0, s: 0 }; p.ug = 0; p.pit = 0; p.digCd = 0; p.stunUntil = 0; p.fly = 0;
  send(p, { t: 'spawn', x: r2(p.x), y: r2(p.y), z: r2(p.z), yaw: p.yaw, prot: S.SPAWN_PROTECT_MS });
  rosterDirty = true;
}

// ------------------------------------------------------------------ damage / kills
function damage(v, a, dmg, hs, wid) {
  if (a && a.boss && a.awake && wid === 'golem') dmg *= 1.4; // the awakened golem hits much harder
  const t = Date.now();
  if (v.state !== 'alive' || t < v.protUntil) return;
  if (v.secret && (t < (v.airUntil || 0) || (v.fall || 0) > 1 || t < (v.landAt || 0) + 500)) return; // mace users are immune the whole time they are airborne (rising or falling, bots and players alike) and for a moment after landing
  if (v.ug) return; // underground = untouchable
  if (a !== v && t < (v.infUntil || 0) && !damage.pierce) return; // infinity: nothing gets through (except the golem's smite)
  if (a !== v && ally(a, v)) return; // no friendly fire
  if (v.plane && v.pfly && a !== v) { dmg = 9999; v.shield = 0; } // a plane dies to any single hit
  if (a.bot) dmg *= 0.6; // bots hit softer than players (shotguns especially were brutal at point blank)
  const at = cfg.tiers ? S.tierFor(a.streak) : null;
  if (at && a !== v) dmg *= at.dmg;
  const vt = cfg.tiers ? S.tierFor(v.streak) : null;
  if (vt && vt.dr) dmg *= 1 - vt.dr;
  if (a === v) dmg *= 0.5;
  if (wid === 'linewize' && a !== v && !v.bot) send(v, { t: 'blocked' }); // the Linewize blocks your screen for a second
  if (v.boss && a !== v) { bossHurt(v, a, dmg); return; } // the boss has its own big health pool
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
  v.state = 'lobby'; v.deaths++; v.ug = 0;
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
    if (tier && tier.at === a.streak && !a.boss) {
      a.hp = Math.min(S.MAX_HP, a.hp + 25);
      if (tier.over) { a.shield = Math.max(a.shield, tier.over); a.shieldExp = 0; }
      send(a, { t: 'tier', name: tier.name, at: tier.at });
    }
  }
  if (a !== v && !a.bot && v.bot) { // killing a bot adds to YOUR streak (buffs + streak bonus), but pays no coins and doesn't count for ranking
    a.streak++;
    a.bestStreak = Math.max(a.bestStreak, a.streak);
    const tier = S.tierFor(a.streak);
    if (tier && tier.at === a.streak && !a.boss) {
      a.hp = Math.min(S.MAX_HP, a.hp + 25);
      if (tier.over) { a.shield = Math.max(a.shield, tier.over); a.shieldExp = 0; }
      send(a, { t: 'tier', name: tier.name, at: tier.at });
    }
  }
  if (a !== v && a.bot) { // bots build killstreaks too (buffs only, no coins, no ranking)
    a.streak = Math.min(a.streak + 1, 12); // bots stop at 12
    const tier = S.tierFor(a.streak);
    if (tier && tier.at === a.streak) { a.hp = Math.min(S.MAX_HP, a.hp + 25); if (tier.over) a.shield = Math.max(a.shield, tier.over); }
  }
  broadcast({ t: 'kill', k: a.id, kn: a.name, v: v.id, vn: v.name, w: wid, hs: hs ? 1 : 0, ks: a.streak, vs: lost, self: a === v ? 1 : 0 });
  send(v, { t: 'died', by: a.id, byName: a.name, w: wid, hp: Math.max(0, Math.ceil(a.hp)), self: a === v ? 1 : 0, respawnAt: v.respawnAt, lost });
  rosterDirty = true;
  if (cfg.target && phase === 'active' && a !== v && a.team >= 0 && teamKills(a.team) >= cfg.target) endRound(); // first team to the kill target wins the round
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
  if (p.boss) return; // the golem fights with its moves, not a gun
  if (Date.now() < (p.stunUntil || 0)) return;
  p.revealUntil = Date.now() + 1500; // shooting gives your bush away for a moment
  if (p.state !== 'alive' || phase !== 'active' || p.secret || (p.plane && p.pfly)) return; // secret mode = no gun, melee only; planes only drop bombs
  const key = m.s === 's' ? 's' : 'p';
  const wid = p.chud ? 'chud' : (p.lw && key === 'p') ? 'linewize' : p.loadout[key];
  const w = p.chud ? S.CHUD_GUN : S.WEAPONS[wid];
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
  const targets = [...players.values()].filter((q) => q !== p && q.state === 'alive' && !q.ug && !!q.pit === !!p.pit && !ally(p, q));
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
      let h;
      if (p.chud) { // giant sign: anyone within CHUD_RADIUS of the line gets hit
        const cx = pos[0] - o[0], cy = pos[1] + 0.9 - o[1], cz = pos[2] - o[2];
        const tt = cx * dx + cy * dy + cz * dz;
        h = tt > 0 && Math.hypot(cx - dx * tt, cy - dy * tt, cz - dz * tt) <= S.CHUD_RADIUS ? { t: tt, head: false } : null;
      } else h = S.hitPlayer(o[0], o[1], o[2], dx, dy, dz, pos[0], pos[1], pos[2], (q.crouch ? 0.64 : 1) * (q.size || 1), q.boss ? S.BOSS.WS : 1);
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
  if (p.boss) return;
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
    const gs0 = S.grenadeStart(p.x, p.y + S.P.EYE, p.z, d[0], d[1], d[2]);
    grenades.push({ id: nextGid++, owner: p, ...gs0, fuse: it.fuse });
  }
  send(p, { t: 'itemok', i, id });
}

function stepGrenades(dt) {
  const keep = [];
  for (const g of grenades) {
    g.fuse -= dt;
    if (g.orb) { // mage orbs fly straight; blue/red burst on contact, purple only on the world
      g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt;
      let burst = g.fuse <= 0 || Math.abs(g.x) > S.ARENA + 1 || Math.abs(g.z) > S.ARENA + 1 || g.y < 0.05;
      if (!burst) for (const b of boxes) { if (g.x > b.minx && g.x < b.maxx && g.y > b.miny && g.y < b.maxy && g.z > b.minz && g.z < b.maxz) { burst = true; break; } }
      if (!burst && g.orb !== 'p') for (const q of players.values()) { if (q.state === 'alive' && q !== g.owner && !q.ug && !ally(g.owner, q) && Math.hypot(q.x - g.x, q.y + 0.9 - g.y, q.z - g.z) < 1.3) { burst = true; break; } }
      if (burst) orbBurst(g); else keep.push(g);
      continue;
    }
    if (g.dom) { // domain: everyone enemy inside the dome is frozen while it stands
      const t = Date.now();
      if (g.fuse > 0) {
        for (const q of players.values()) {
          if (q === g.owner || q.boss || q.state !== 'alive' || q.ug || ally(g.owner, q) || !!q.pit !== !!g.owner.pit) continue; // the golem ignores domains
          if (Math.hypot(q.x - g.x, q.y + 0.9 - (g.y + 1), q.z - g.z) > g.r) continue;
          q.stunUntil = t + 350; if (!q.bot) send(q, { t: 'stun', ms: 350, owner: g.owner.id });
        }
        keep.push(g);
      }
      continue;
    }
    if (g.bomb) { // plane bombs fall under gravity and blow up on the first thing they touch
      g.vy -= 30 * dt;
      g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt;
      let hit = g.fuse <= 0 || g.y <= 0.1;
      if (!hit) for (const b of boxes) { if (g.x > b.minx && g.x < b.maxx && g.y > b.miny && g.y < b.maxy && g.z > b.minz && g.z < b.maxz) { hit = true; break; } }
      if (hit) bombBlast(g); else keep.push(g);
      continue;
    }
    if (g.wind) { // flies straight, bursts on anything solid or when it reaches a player
      const stepx = g.vx * dt, stepy = g.vy * dt, stepz = g.vz * dt;
      g.x += stepx; g.y += stepy; g.z += stepz;
      let burst = g.fuse <= 0 || Math.abs(g.x) > S.ARENA + 2 || Math.abs(g.z) > S.ARENA + 2;
      for (const b of boxes) { if (g.x > b.minx && g.x < b.maxx && g.y > b.miny && g.y < b.maxy && g.z > b.minz && g.z < b.maxz) { burst = true; g.x -= stepx; g.y -= stepy; g.z -= stepz; break; } }
      if (!burst) for (const q of players.values()) { if (q.state === 'alive' && q !== g.owner && Math.hypot(q.x - g.x, q.y + 0.9 - g.y, q.z - g.z) < 1.1) { burst = true; break; } }
      if (burst) windBurst(g); else keep.push(g);
      continue;
    }
    S.grenadeTick(g, dt, boxes);
    if (g.fuse <= 0) { explode(g); continue; }
    keep.push(g);
  }
  grenades = keep;
}
function orbBurst(g) {
  const k = g.orb, R = k === 'p' ? 8 : k === 'r' ? 9 : 11;
  broadcast({ t: 'orbfx', k, x: r2(g.x), y: r2(Math.max(0.2, g.y)), z: r2(g.z) });
  for (const q of players.values()) {
    if (q.state !== 'alive' || q === g.owner || q.ug || ally(g.owner, q) || !!q.pit !== !!g.owner.pit) continue;
    const cx = q.x - g.x, cy = q.y + 0.9 - g.y, cz = q.z - g.z, d = Math.hypot(cx, cy, cz);
    if (d >= R) continue;
    const f = 1 - d / R, hl = Math.hypot(cx, cz) || 1;
    if (k === 'p') {
      if (d > 0.4 && S.rayWorld(boxes, g.x, Math.max(0.3, g.y), g.z, cx / d, (q.y + 0.9 - Math.max(0.3, g.y)) / d, cz / d, d - 0.2) >= 0) continue; // cover blocks it
      damage(q, g.owner, 200 * (1 - d / R * 0.55), false, 'void');
    } else if (k === 'r') {
      damage(q, g.owner, 60 * f + 10, false, 'void');
      if (!q.bot) send(q, { t: 'kb', vx: (cx / hl) * (20 * f + 8), vy: 8, vz: (cz / hl) * (20 * f + 8) });
    } else {
      damage(q, g.owner, 25 * f + 8, false, 'void');
      if (!q.bot) send(q, { t: 'kb', vx: -(cx / hl) * (Math.min(d, 14) * 1.3 + 4), vy: 4, vz: -(cz / hl) * (Math.min(d, 14) * 1.3 + 4) }); // dragged to the centre
    }
  }
}
function bombBlast(g) {
  const nuke = !!g.nuke, R = nuke ? 1000 : 7, D = nuke ? 9999 : 90; // the nuke reaches the whole map
  broadcast({ t: 'boom', x: r2(g.x), y: r2(Math.max(0.2, g.y)), z: r2(g.z), r: R, nuke: nuke ? 1 : 0 });
  for (const q of players.values()) {
    if (q.state !== 'alive' || q === g.owner) continue;
    const d = Math.hypot(q.x - g.x, q.y + 0.9 - g.y, q.z - g.z);
    if (d >= R) continue;
    if (nuke) { // survivable: far from the blast, or behind a lot of solid cover
      if (d > 55) continue;
      let solid = 0; const sy = Math.max(0.5, g.y), n = Math.max(2, Math.ceil(d / 0.5));
      for (let i = 1; i < n; i++) { const f = i / n, x = g.x + (q.x - g.x) * f, y = sy + (q.y + 0.9 - sy) * f, z = g.z + (q.z - g.z) * f;
        for (const b of boxes) if (x > b.minx && x < b.maxx && y > b.miny && y < b.maxy && z > b.minz && z < b.maxz) { solid += d / n; break; } }
      if (solid >= 5) continue;
    }
    if (!nuke && d > 0.4 && S.rayWorld(boxes, g.x, Math.max(0.3, g.y), g.z, (q.x - g.x) / d, (q.y + 0.9 - Math.max(0.3, g.y)) / d, (q.z - g.z) / d, d - 0.2) >= 0) continue; // bombs are blocked by cover, the nuke is not
    damage(q, g.owner, nuke ? D : D * (1 - d / R), false, nuke ? 'nuke' : 'bomb');
  }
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
    damage(q, g.owner, it.dmg, false, 'grenade');
  }
}


// ------------------------------------------------------------------ secret gear (unlocked with a code): spear, mace, wind charges
const MELEE = {
  spear: { reach: 4.2, cd: 650 },
  mace: { reach: 6, cd: 700 },
};
function handleMelee(p, m) {
  if (!p.secret || p.state !== 'alive' || phase !== 'active') return;
  const k = m.k === 'mace' ? 'mace' : 'spear';
  const def = MELEE[k], t = Date.now();
  const hold = k === 'spear' && m.hold && (p.spd || 0) >= 5; // spear held out while moving fast (e.g. gliding) keeps hurting whoever you touch
  const cont = k === 'spear' && ((m.cont && t < (p.dashUntil || 0)) || hold); // follow-up checks while a lunge is in progress
  if (!cont) {
    if (t < (p['cd_' + k] || 0)) return;
    p['cd_' + k] = t + (k === 'spear' ? 1350 : def.cd * 0.9);
    if (k === 'spear') { p.dashUntil = t + 500; p.dashHit = new Set(); }
  }
  p.protUntil = 0;
  let d = (m.d || []).map(Number);
  if (d.length !== 3 || d.some((v) => !Number.isFinite(v))) return;
  const l = Math.hypot(d[0], d[1], d[2]) || 1; d = d.map((v) => v / l);
  const ox = p.x, oy = p.y + S.P.EYE, oz = p.z;
  let best = null, bt = 1e9;
  for (const q of players.values()) {
    if (q === p || q.state !== 'alive' || ally(p, q)) continue;
    if (k === 'spear' && !hold && p.dashHit && p.dashHit.has(q.id)) continue; // one hit per lunge
    if (hold && t - ((p.holdHit && p.holdHit.get(q.id)) || 0) < 900) continue;
    const cx = q.x - ox, cy = q.y + 0.9 - oy, cz = q.z - oz;
    const proj = cx * d[0] + cy * d[1] + cz * d[2];
    if (proj < 0 || proj > def.reach + 0.4) continue;
    const dd = Math.hypot(cx, cy, cz) || 1;
    if (k === 'mace' && proj / dd > 0.4 && dd <= def.reach) { // mace auto-aims: anyone in a wide cone in front of you
      const hl = S.rayWorld(boxes, ox, oy, oz, cx / dd, cy / dd, cz / dd, dd - 0.3);
      if (hl < 0 && dd < bt) { bt = dd; best = q; }
      continue;
    }
    const px = cx - proj * d[0], py = cy - proj * d[1], pz = cz - proj * d[2];
    if (Math.hypot(px, py, pz) > (k === 'mace' ? 1.7 : 0.95)) continue; // mace has a generous hit cone
    const dist = Math.hypot(cx, cy, cz);
    const hit = S.rayWorld(boxes, ox, oy, oz, cx / dist, cy / dist, cz / dist, dist - 0.3);
    if (hit >= 0) continue;
    if (proj < bt) { bt = proj; best = q; }
  }
  let smash = 0;
  if (k === 'mace') {
    const fall = Math.max(p.fall || 0, t - (p.landAt || 0) < 400 ? p.landFall || 0 : 0); // still counts for a moment after you land
    if (fall > 0.8) { smash = fall; p.peakY = p.y; p.fall = 0; }
  }
  if (!cont) broadcast({ t: 'swing', id: p.id, k, hit: best ? 1 : 0, sm: smash > 0 ? 1 : 0 });
  if (!best) return;
  if (hold) { (p.holdHit = p.holdHit || new Map()).set(best.id, t); } else if (k === 'spear' && p.dashHit) p.dashHit.add(best.id);
  let dmg;
  if (k === 'spear') dmg = 24 + Math.min(18, p.spd || 0) / 18 * 26;       // faster = harder lunge
  else if (smash > 0) dmg = 45 + Math.min(smash, 20) * 22;                  // minecraft-style: damage grows with the fall
  else dmg = 45;
  if (smash > 0) {
    broadcast({ t: 'wburst', x: r2(best.x), y: r2(best.y + 0.2), z: r2(best.z), big: 1 });
    send(p, { t: 'kb', vx: 0, vy: 7, vz: 0 }); // bounce off the hit
  }
  damage(best, p, dmg, false, k);
}
function windBurst(g) {
  const R = 3.6;
  broadcast({ t: 'wburst', x: r2(g.x), y: r2(g.y), z: r2(g.z) });
  for (const q of players.values()) {
    if (q.state !== 'alive') continue;
    const cx = q.x - g.x, cy = q.y + 0.9 - g.y, cz = q.z - g.z;
    const d = Math.hypot(cx, cy, cz);
    if (d >= R) continue;
    if (d > 0.4) {
      const hit = S.rayWorld(boxes, g.x, g.y, g.z, cx / d, cy / d, cz / d, d - 0.2);
      if (hit >= 0) continue;
    }
    const f = 1 - d / R, hl = Math.hypot(cx, cz) || 1;
    const self = q === g.owner;
    const vx = (cx / hl) * (self ? 5 : 11) * f, vz = (cz / hl) * (self ? 5 : 11) * f;
    const vy = self ? 10.5 + 6 * f : 6 + 6 * f;
    if (q.bot) { q.vx += vx; q.vz += vz; q.vy = vy; q.onGround = false; }
    else send(q, { t: 'kb', vx, vy, vz });
    if (!self) damage(q, g.owner, 4 * f, false, 'wind');
  }
}
function handleWind(p, m) {
  if (!p.secret || p.state !== 'alive' || phase !== 'active') return;
  const t = Date.now();
  if (t < (p.cd_wind || 0)) return;
  p.cd_wind = t + 1300;
  p.protUntil = 0;
  let d = (m.d || []).map(Number);
  if (d.length !== 3 || d.some((v) => !Number.isFinite(v))) return;
  const l = Math.hypot(d[0], d[1], d[2]) || 1; d = d.map((v) => v / l);
  grenades.push({ id: nextGid++, owner: p, wind: true, x: p.x + d[0] * 0.6, y: p.y + S.P.EYE + d[1] * 0.6, z: p.z + d[2] * 0.6, vx: d[0] * 26, vy: d[1] * 26, vz: d[2] * 26, fuse: 2.5 });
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
  if (!cfg.bots) return;
  const nb = [...players.values()].filter((p) => p.botis && !p.bot).length; // players disguised as bots don't count as real players
  const real = presentCount() - nb;
  const want = real === 1 ? Math.max(0, BOT_TARGET - 1) : (real === 0 && nb > 0 ? BOT_TARGET - 1 : 0); // bots only keep a lone player company; any second real player removes them all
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
    if (t < (b.stunUntil || 0)) continue; // frozen by a domain
    const A = b.ai, w = S.WEAPONS[b.loadout.p];
    const ex = b.x, ey = b.y + S.P.EYE, ez = b.z;
    // target: nearest living real player, else nearest bot
    let tg = null, td = 1e9;
    for (const q of players.values()) {
      if (q === b || q.state !== 'alive' || q.botis) continue; // bots never go after a disguised player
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
      const err = (0.09 + vl * 0.003) * (A.moving ? 1.6 : 1.2) * (vl < 9 ? 1.5 : 1); // bots get sloppy up close instead of laser-accurate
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
    if (b.y < -12) { b.y = 0; }
    if (t - b.lastDmg > 4000 && b.hp < S.MAX_HP) b.hp = Math.min(S.MAX_HP, b.hp + 8 * dt);
    b.lastAct = t;
  }
}


// ------------------------------------------------------------------ raid boss (the Storm Golem)
const bossTasks = [], bossWaves = [];
const later = (ms, fn) => bossTasks.push({ at: Date.now() + ms, fn });
const bossUp = (me) => me.boss && me.state === 'alive' && phase === 'active';
const bossFoes = (me) => [...players.values()].filter((q) => q !== me && q.state === 'alive' && !q.ug && !!q.pit === !!me.pit && !ally(me, q));
function bossPush(q, me, f, up) { if (q.bot) return; const cx = q.x - me.x, cz = q.z - me.z, hl = Math.hypot(cx, cz) || 1; send(q, { t: 'kb', vx: (cx / hl) * f, vy: up, vz: (cz / hl) * f }); }
function toggleBoss(me, set, variant = '') {
  const on = typeof set === 'boolean' ? set : !(me.boss && (me.bvar || '') === variant);
  if (on && [...players.values()].some((q) => q !== me && q.boss)) { send(me, { t: 'unlocked', on: 0, boss: 1, busy: 1 }); return; } // only one golem per match
  if (on) { clearModes(me, 'boss'); me.boss = true; me.bvar = variant; me.size = S.BOSS.SIZE; me.bmax = variant === 'aw' ? S.BOSS.HP2 : S.BOSS.HP; me.bhp = me.bmax; me.bshieldUntil = 0; me.awake = variant === 'aw'; me.bcd = {}; me.leapUntil = 0; me.beamUntil = 0; }
  else { me.boss = false; me.awake = false; me.bvar = ''; me.size = 1; me.leapUntil = 0; me.beamUntil = 0; }
  send(me, { t: 'unlocked', on: me.boss ? 1 : 0, boss: 1, v: me.bvar || '' });
  if (me.boss) broadcast({ t: 'bossup', n: me.name });
}
function bossHurt(v, a, dmg) {
  const t = Date.now();
  v.lastDmg = t; v.protUntil = 0;
  dmg = Math.min(dmg, S.BOSS.CAP);                     // no single hit (golden gun, explosions...) can melt it
  if (t < (v.bshieldUntil || 0)) dmg *= 0.03;          // storm shield
  v.bhp = Math.max(0, v.bhp - dmg);
  const dead = v.bhp <= 0;
  if (!dead && !v.awake && v.bhp <= (v.bmax || S.BOSS.HP) * 0.5) bossAwaken(v);
  if (!a.bot) send(a, { t: 'hit', v: v.id, d: Math.round(dmg), hs: 0, k: dead ? 1 : 0 });
  send(v, { t: 'hurt', a: a.id, x: r2(a.x), z: r2(a.z), d: Math.round(dmg) });
  if (!dead) return;
  v.hp = 0;
  kill(v, a, 'golem', false);
  { const rw = v.bvar === 'aw' ? 2000 : 1000; if (!a.bot) send(a, { t: 'reward', c: rw, p: [[v.bvar === 'aw' ? 'Last hit on the Awakened Golem' : 'Last hit on the Storm Golem', rw]] }); } // whoever lands the final shot gets 1000 coins
  broadcast({ t: 'bossdown', n: a.name });
  v.boss = false; v.awake = false; v.bvar = ''; v.size = 1; v.leapUntil = 0; v.beamUntil = 0;
  send(v, { t: 'unlocked', on: 0, boss: 1, auto: 1 });
}
function bossAwaken(v) {
  const t = Date.now(); v.awake = true; v.bshieldUntil = t + 3500; v.bcd = {}; v.leapUntil = 0;
  broadcast({ t: 'bfx', k: 'awaken', id: v.id, x: r2(v.x), y: r2(v.y), z: r2(v.z) });
  for (const q of bossFoes(v)) { const d = Math.hypot(q.x - v.x, q.z - v.z); if (d < 26) { damage(q, v, 80 * (1 - d / 40), false, 'golem'); bossPush(q, v, 24, 11); } }
}
function bossStomp(me) {
  broadcast({ t: 'bfx', k: 'stomp', id: me.id, x: r2(me.x), y: r2(me.y), z: r2(me.z) });
  for (const q of bossFoes(me)) {
    const d = Math.hypot(q.x - me.x, q.z - me.z); if (d > 20 || q.y > me.y + 4) continue;
    damage(q, me, 130 * (1 - (d / 20) * 0.4), false, 'golem'); bossPush(q, me, 18 * (1 - d / 26), 10);
  }
}
function bossAct(me, m) {
  if (!bossUp(me)) return;
  const t = Date.now(); if (t < (me.stunUntil || 0)) return;
  const B = S.BOSS, a = String(m.a); me.bcd = me.bcd || {};
  if (me.bvar === 'aw' && !['slam', 'sweep', 'smite', 'lance', 'rend', 'quake', 'shield', 'storm', 'vortex', 'nova'].includes(a) && a !== 'land') return; // the awakened golem has its own moveset
  if (a === 'land') { if (t < (me.leapUntil || 0)) { me.leapUntil = 0; bossStomp(me); } return; }
  if (!(a in B.CD) || t < (me.bcd[a] || 0)) return;
  if (['storm', 'lance', 'quake', 'rend'].includes(a) && !me.awake) return;
  me.bcd[a] = t + B.CD[a] * 1000 * (me.awake ? 0.7 : 1) - 120; me.protUntil = 0;
  const fwd = () => [-Math.sin(me.yaw), -Math.cos(me.yaw)];
  broadcast({ t: 'bfx', k: a, id: me.id });
  if (a === 'slam') later(450, () => {
    if (!bossUp(me)) return;
    const [fx, fz] = fwd(), cx = me.x + fx * 5, cz = me.z + fz * 5, hit = new Set();
    broadcast({ t: 'bfx', k: 'slamhit', id: me.id, x: r2(cx), y: r2(me.y), z: r2(cz) });
    for (const q of bossFoes(me)) if (Math.hypot(q.x - cx, q.z - cz) < 5.5 && q.y < me.y + 3) { damage(q, me, 105, false, 'golem'); bossPush(q, me, 8, 7); hit.add(q); }
    bossWaves.push({ x: cx, z: cz, y: me.y, t0: Date.now(), owner: me, hit }); // a ground shockwave rolls out, jump over it
  });
  else if (a === 'sweep') later(350, () => {
    if (!bossUp(me)) return;
    const [fx, fz] = fwd();
    broadcast({ t: 'bfx', k: 'sweephit', id: me.id, x: r2(me.x), y: r2(me.y), z: r2(me.z), yaw: r2(me.yaw) });
    for (const q of bossFoes(me)) {
      const dx = q.x - me.x, dz = q.z - me.z, d = Math.hypot(dx, dz) || 0.01;
      if (d > 16 || Math.abs(q.y - me.y) > 6 || (dx * fx + dz * fz) / d < 0.2) continue;
      damage(q, me, 115, false, 'golem'); bossPush(q, me, 20, 7);
    }
  });
  else if (a === 'meteor') {
    const foes = bossFoes(me).filter((q) => Math.hypot(q.x - me.x, q.z - me.z) < 60);
    for (let i = 0; i < 14; i++) {
      let x, z;
      if (foes.length && i % 2 === 0) { const q = foes[(Math.random() * foes.length) | 0]; x = q.x + (Math.random() - 0.5) * 8; z = q.z + (Math.random() - 0.5) * 8; }
      else { const ang = Math.random() * Math.PI * 2, r = 8 + Math.random() * 26; x = me.x + Math.cos(ang) * r; z = me.z + Math.sin(ang) * r; }
      x = clamp(x, -S.ARENA + 2, S.ARENA - 2); z = clamp(z, -S.ARENA + 2, S.ARENA - 2);
      const delay = 700 + i * 220 + 900, gy = me.y;
      broadcast({ t: 'bfx', k: 'mt', id: me.id, x: r2(x), y: r2(gy), z: r2(z), d: delay / 1000 });
      later(delay, () => {
        broadcast({ t: 'bfx', k: 'mthit', x: r2(x), y: r2(gy), z: r2(z) });
        for (const q of bossFoes(me)) { const d = Math.hypot(q.x - x, q.z - z); if (d < 7.5 && Math.abs(q.y - gy) < 5) { damage(q, me, 100 * (1 - (d / 7.5) * 0.4), false, 'golem'); bossPush(q, { x, z }, 11, 6); } }
      });
    }
  }
  else if (a === 'beam') later(800, () => {
    if (!bossUp(me)) return;
    me.beamUntil = Date.now() + 2000; broadcast({ t: 'bfx', k: 'beamon', id: me.id });
    const step = () => {
      if (!bossUp(me) || Date.now() > me.beamUntil) { broadcast({ t: 'bfx', k: 'beamoff', id: me.id }); return; }
      const cp = Math.cos(me.pitch), dx = -Math.sin(me.yaw) * cp, dy = Math.sin(me.pitch), dz = -Math.cos(me.yaw) * cp;
      const ox = me.x, oy = me.y + 3.4, oz = me.z, wl = S.rayWorld(boxes, ox, oy, oz, dx, dy, dz, 70), len = wl < 0 ? 70 : wl;
      for (const q of bossFoes(me)) {
        const cx = q.x - ox, cy = q.y + 0.9 - oy, cz = q.z - oz, tt = Math.max(0, Math.min(len, cx * dx + cy * dy + cz * dz));
        if (Math.hypot(cx - dx * tt, cz - dz * tt) < 2.3 && Math.abs(cy - dy * tt) < 4.4) damage(q, me, 16, false, 'golem'); // a tall wall of lightning, so players on the ground can't duck under it
      }
      later(100, step);
    };
    step();
  });
  else if (a === 'leap') { me.leapUntil = t + 3500; later(3500, () => { if (me.leapUntil && bossUp(me)) { me.leapUntil = 0; bossStomp(me); } }); }
  else if (a === 'chain') later(250, () => {
    if (!bossUp(me)) return;
    let cur = [me.x, me.y + 3.4, me.z]; const pts = [cur], hit = new Set();
    for (let i = 0; i < 8; i++) {
      let best = null, bd = i === 0 ? 55 : 20;
      for (const q of bossFoes(me)) {
        if (hit.has(q)) continue;
        const cx = q.x - cur[0], cy = q.y + 1 - cur[1], cz = q.z - cur[2], d = Math.hypot(cx, cy, cz); if (d >= bd) continue;
        const w = S.rayWorld(boxes, cur[0], cur[1], cur[2], cx / d, cy / d, cz / d, d); if (w >= 0 && w < d - 0.5) continue;
        best = q; bd = d;
      }
      if (!best) break;
      hit.add(best); damage(best, me, 80, false, 'golem'); bossPush(best, { x: cur[0], z: cur[2] }, 7, 5); cur = [best.x, best.y + 1, best.z]; pts.push(cur);
    }
    if (pts.length > 1) broadcast({ t: 'bfx', k: 'chainhit', id: me.id, pts: pts.map((p) => [r2(p[0]), r2(p[1]), r2(p[2])]) });
    else me.bcd.chain = Date.now() + 400; // nothing in reach: no real cooldown
  });
  else if (a === 'shield') {
    me.bshieldUntil = t + B.SHIELD_MS;
    broadcast({ t: 'bfx', k: 'shieldburst', id: me.id, x: r2(me.x), y: r2(me.y), z: r2(me.z) });
    for (const q of bossFoes(me)) { const d = Math.hypot(q.x - me.x, q.z - me.z); if (d < 9) { damage(q, me, 40, false, 'golem'); bossPush(q, me, 15, 6); } } // the shield flares and shoves everyone off
  }
  else if (a === 'storm') { // thunderstorm: ten volleys of lightning that chase every enemy
    for (let n = 0; n < 10; n++) later(300 + n * 450, () => {
      if (!bossUp(me)) return;
      for (const q of bossFoes(me)) {
        if (Math.hypot(q.x - me.x, q.z - me.z) > 65) continue;
        const x = q.x + (Math.random() - 0.5) * 4, z = q.z + (Math.random() - 0.5) * 4, gy = q.y;
        broadcast({ t: 'bfx', k: 'smite', x: r2(x), y: r2(gy), z: r2(z), d: 0.55 });
        later(550, () => {
          broadcast({ t: 'bfx', k: 'smitehit', x: r2(x), y: r2(gy), z: r2(z) });
          for (const w of bossFoes(me)) { const d = Math.hypot(w.x - x, w.z - z); if (d < 4.2 && Math.abs(w.y - gy) < 6) { { damage.pierce = true; damage(w, me, 95 * (1 - d / 9), false, 'golem'); damage.pierce = false; } bossPush(w, { x, z }, 7, 8); } }
        });
      }
    });
  }
  else if (a === 'lance') { // four rotating lances of light
    const a0 = me.yaw, w = (Math.random() < 0.5 ? -1 : 1) * 1.5, dur = 3400, t0 = t + 900;
    broadcast({ t: 'bfx', k: 'lanceon', id: me.id, a0: r2(a0), w, d: 0.9, dur: dur / 1000 });
    const step = () => {
      const now = Date.now(); if (!bossUp(me) || now > t0 + dur) return;
      if (now >= t0) {
        const th0 = a0 + w * (now - t0) / 1000;
        for (const q of bossFoes(me)) {
          const cx = q.x - me.x, cz = q.z - me.z, cy = q.y + 0.9 - (me.y + 2.4); if (Math.abs(cy) > 5.5) continue;
          for (let i = 0; i < 4; i++) {
            const th = th0 + i * Math.PI / 2, dx = -Math.sin(th), dz = -Math.cos(th), al = cx * dx + cz * dz, lat = Math.abs(cx * dz - cz * dx);
            if (al > 0 && al < 46 && lat < 2) { const wl = S.rayWorld(boxes, me.x, me.y + 2.4, me.z, dx, 0, dz, 46); if (wl < 0 || wl > al) { damage(q, me, 26, false, 'golem'); break; } }
          }
        }
      }
      later(100, step);
    };
    step();
  }
  else if (a === 'quake') later(500, () => { // eight lines of eruptions tear outward
    if (!bossUp(me)) return;
    const ox = me.x, oz = me.z, oy = me.y, yaw = me.yaw, hit = new Set();
    broadcast({ t: 'bfx', k: 'quake', id: me.id, x: r2(ox), y: r2(oy), z: r2(oz), yaw: r2(yaw) });
    for (let d = 0; d < 8; d++) for (let i = 0; i < 7; i++) {
      const th = yaw + d * Math.PI / 4, r = 5 + i * 4.5, x = ox - Math.sin(th) * r, z = oz - Math.cos(th) * r;
      later(i * 130, () => {
        for (const q of bossFoes(me)) { if (hit.has(q)) continue; const dd = Math.hypot(q.x - x, q.z - z); if (dd < 4.2 && Math.abs(q.y - oy) < 5) { hit.add(q); damage(q, me, 100, false, 'golem'); bossPush(q, { x, z }, 6, 13); } }
      });
    }
  });
  else if (a === 'rend') { // blink next to the nearest enemy and crash down
    const foes = bossFoes(me).filter((q) => Math.hypot(q.x - me.x, q.z - me.z) < 90).sort((p, q) => Math.hypot(p.x - me.x, p.z - me.z) - Math.hypot(q.x - me.x, q.z - me.z));
    const f = foes[0]; if (!f) { me.bcd.rend = Date.now() + 400; return; }
    let nx = 0, ny = f.y, nz = 0, ok = false;
    for (let k = 0; k < 8 && !ok; k++) { const ang = Math.atan2(me.x - f.x, me.z - f.z) + k * 0.8 * (k % 2 ? 1 : -1); nx = f.x + Math.sin(ang) * 6; nz = f.z + Math.cos(ang) * 6; ok = !S.embedded(nx, ny, nz, boxes, 0.2, S.BOSS.SIZE * 1.8, S.BOSS.HW) && Math.abs(nx) < S.ARENA - 2 && Math.abs(nz) < S.ARENA - 2; }
    if (!ok) { me.bcd.rend = Date.now() + 400; return; }
    broadcast({ t: 'bfx', k: 'rendout', x: r2(me.x), y: r2(me.y), z: r2(me.z) });
    me.x = nx; me.y = ny; me.z = nz; me.yaw = Math.atan2(-(f.x - nx), -(f.z - nz));
    send(me, { t: 'tp', x: r2(nx), y: r2(ny), z: r2(nz), yaw: r2(me.yaw) });
    broadcast({ t: 'bfx', k: 'rendin', id: me.id, x: r2(nx), y: r2(ny), z: r2(nz) });
    later(450, () => { if (bossUp(me)) { broadcast({ t: 'bfx', k: 'rendhit', x: r2(me.x), y: r2(me.y), z: r2(me.z) }); for (const q of bossFoes(me)) { const d = Math.hypot(q.x - me.x, q.z - me.z); if (d < 13 && Math.abs(q.y - me.y) < 6) { damage(q, me, 150 * (1 - d / 26), false, 'golem'); bossPush(q, me, 20, 11); } } } });
  }
  else if (a === 'smite') { // lightning columns strike every enemy in range, with a short warning
    const foes = bossFoes(me).filter((q) => Math.hypot(q.x - me.x, q.z - me.z) < 70);
    for (const q of foes) {
      const x = q.x, z = q.z, gy = q.y;
      broadcast({ t: 'bfx', k: 'smite', x: r2(x), y: r2(gy), z: r2(z), d: 0.9 });
      later(900, () => {
        broadcast({ t: 'bfx', k: 'smitehit', x: r2(x), y: r2(gy), z: r2(z) });
        for (const w of bossFoes(me)) { const d = Math.hypot(w.x - x, w.z - z); if (d < 4 && Math.abs(w.y - gy) < 6) { { damage.pierce = true; damage(w, me, 120 * (1 - d / 8), false, 'golem'); damage.pierce = false; } bossPush(w, { x, z }, 8, 9); } }
      });
    }
    if (!foes.length) me.bcd.smite = Date.now() + 500;
  }
  else if (a === 'vortex') { // sucks everyone in, then blasts them away
    broadcast({ t: 'bfx', k: 'vortexon', id: me.id, x: r2(me.x), y: r2(me.y), z: r2(me.z) });
    for (let i = 1; i <= 6; i++) later(i * 300, () => { if (!bossUp(me)) return; for (const q of bossFoes(me)) { const d = Math.hypot(q.x - me.x, q.z - me.z); if (d < 30 && d > 3 && !q.bot) { const cx = me.x - q.x, cz = me.z - q.z; send(q, { t: 'kb', vx: (cx / d) * 14, vy: 1, vz: (cz / d) * 14 }); } } });
    later(2000, () => {
      if (!bossUp(me)) return;
      broadcast({ t: 'bfx', k: 'vortexblast', id: me.id, x: r2(me.x), y: r2(me.y), z: r2(me.z) });
      for (const q of bossFoes(me)) { const d = Math.hypot(q.x - me.x, q.z - me.z); if (d < 13 && Math.abs(q.y - me.y) < 6) { damage(q, me, 140 * (1 - d / 26), false, 'golem'); bossPush(q, me, 24, 11); } }
    });
  }
  else if (a === 'nova') later(700, () => { // a huge ring of lightning bolts in every direction
    if (!bossUp(me)) return;
    broadcast({ t: 'bfx', k: 'novahit', id: me.id, x: r2(me.x), y: r2(me.y), z: r2(me.z) });
    for (const q of bossFoes(me)) {
      const d = Math.hypot(q.x - me.x, q.z - me.z); if (d > 34) continue;
      const w = S.rayWorld(boxes, me.x, me.y + 3, me.z, (q.x - me.x) / d, (q.y + 1 - me.y - 3) / d, (q.z - me.z) / d, d); if (w >= 0 && w < d - 1) continue;
      damage(q, me, 110 * (1 - (d / 34) * 0.5), false, 'golem'); bossPush(q, me, 14, 8);
    }
  });
}
function tickBoss(t) {
  for (let i = bossTasks.length - 1; i >= 0; i--) if (t >= bossTasks[i].at) { const f = bossTasks[i].fn; bossTasks.splice(i, 1); try { f(); } catch (e) { console.error("boss task", e); } }
  for (let i = bossWaves.length - 1; i >= 0; i--) {
    const w = bossWaves[i], r = 24 * (t - w.t0) / 1000;
    if (r > 22 || !w.owner.boss) { bossWaves.splice(i, 1); continue; }
    for (const q of bossFoes(w.owner)) {
      if (w.hit.has(q) || q.y > w.y + 1.1) continue; // jump over it
      const d = Math.hypot(q.x - w.x, q.z - w.z); if (Math.abs(d - r) > 1.8) continue;
      w.hit.add(q); damage(q, w.owner, 75, false, 'golem'); bossPush(q, { x: w.x, z: w.z }, 13, 7);
    }
  }
}

// ------------------------------------------------------------------ tick
function clearModes(me, keep) { // the plane, dig sword, mage and melee modes replace each other
  if (keep !== 'secret' && me.secret) { me.secret = false; send(me, { t: 'unlocked', on: 0, auto: 1 }); }
  if (keep !== 'plane' && me.plane) { me.plane = false; me.pfly = 0; send(me, { t: 'unlocked', on: 0, plane: 1, auto: 1 }); }
  if (keep !== 'dig' && me.dig) { if (me.ug) surfaceDig(me, true); me.dig = false; send(me, { t: 'unlocked', on: 0, dig: 1, auto: 1 }); }
  if (keep !== 'boss' && me.boss) { me.boss = false; me.awake = false; me.size = 1; me.leapUntil = 0; me.beamUntil = 0; send(me, { t: 'unlocked', on: 0, boss: 1, auto: 1 }); }
  if (keep !== 'mage' && me.mage) { me.mage = false; me.fly = 0; send(me, { t: 'unlocked', on: 0, mage: 1, auto: 1 }); }
}
let pit = null; // one dug-out 1v1 pit per room at a time
function surfaceDig(p, forced) {
  const t = Date.now();
  if (S.embedded(p.x, 0, p.z, boxes, 0.1, 0)) { if (!forced) send(p, { t: 'digno', why: 'room' }); return; } // can't come up inside a wall
  p.ug = 0; p.y = 0; p.peakY = 0; p.fall = 0; p.digCd = t + 6000; p.protUntil = 0;
  send(p, { t: 'dug', ug: 0, x: r2(p.x), z: r2(p.z) });
  if (pit || p.state !== 'alive') return;
  const R = 7, vs = [...players.values()].filter((q) => q !== p && q.state === 'alive' && !q.ug && !q.pit && !ally(p, q) && Math.hypot(q.x - p.x, q.z - p.z) <= R); // anyone inside the circle, any height
  vs.sort((a, b) => (a.hp + (a.shield || 0)) - (b.hp + (b.shield || 0))); vs.length = Math.min(vs.length, 1); // 1v1: only the weakest gets dragged down
  if (!vs.length) return;
  pit = { owner: p, victims: vs, until: t + 25000, ret: { x: p.x, z: p.z } };
  const place = (q, x, z, owner) => { q.pit = 1; q.x = x; q.y = S.PIT.y; q.z = z; q.peakY = q.y; q.fall = 0; q.protUntil = 0; q.lastSt = Date.now(); send(q, { t: 'pit', on: 1, x, y: q.y, z, owner: owner ? 1 : 0 }); };
  place(p, S.PIT.x - 3, S.PIT.z, true);
  vs.forEach((q, i) => place(q, S.PIT.x + 3, S.PIT.z + (i - (vs.length - 1) / 2) * 3, false));
}
function endPit() {
  if (!pit) return;
  const all = [pit.owner, ...pit.victims], r = pit.ret, t = Date.now();
  all.forEach((q, i) => {
    if (!q.pit) return; q.pit = 0;
    if (q.state !== 'alive') return;
    const a = (i / all.length) * Math.PI * 2, x = r.x + Math.cos(a) * 2.2, z = r.z + Math.sin(a) * 2.2;
    q.x = S.embedded(x, 0, z, boxes, 0.1, 0) ? r.x : x; q.y = 0; q.z = S.embedded(x, 0, z, boxes, 0.1, 0) ? r.z : z; q.peakY = 0; q.fall = 0; q.lastSt = t; q.protUntil = t + 1200;
    send(q, { t: 'pit', on: 0, x: q.x, y: 0, z: q.z });
  });
  pit = null;
}
function tick() {
  const t = Date.now();
  for (const q of players.values()) if (q.ug && t - q.ugAt > 15000) surfaceDig(q, true); // you can't stay under forever
  if (pit) { const live = pit.victims.some((q) => q.state === 'alive' && q.pit); if (pit.ended || pit.owner.state !== 'alive' || !pit.owner.pit || !live || t > pit.until || phase !== 'active') endPit(); }
  const dt = 1 / S.TICK_HZ;
  if (players.size === 0) {
    // nobody here: hold a fresh full round so the first arrival never joins a half-spent clock
    if (phase === 'break') startRound(false);
    phaseEnds = t + cfg.roundMs;
    grenades = [];
    return;
  }
  if (cfg.need > 1) { // duel rooms wait for a full lobby, and drop back to waiting if someone leaves
    const n = realCount();
    if (phase === 'wait') {
      if (n >= cfg.need) { // full: short countdown so the host can rearrange teams (longer in private rooms)
        if (!fullAt) { fullAt = t; phaseEnds = t + (roomKey.includes(':pub') ? 4000 : 15000); broadcast({ t: 'phase', phase, endsAt: phaseEnds, ...mapInfo() }); }
        if (t >= phaseEnds) { fullAt = 0; startRound(false); }
        return sendWaitRoster(t);
      }
      fullAt = 0; phaseEnds = t + cfg.roundMs; return sendWaitRoster(t);
    }
    else if (n < cfg.need) { toWait(); return; }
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
  if (cfg.bots && phase === 'active') botsThink(t, dt);
  tickBoss(t);
  stepGrenades(dt);
  const ps = [];
  for (const p of players.values()) {
    if (p.state !== 'alive') continue;
    let fl = 0;
    if (p.shield > 0) fl |= 1;
    if (t < p.adrenUntil) fl |= 2;
    if (t < p.protUntil) fl |= 4;
    if (p.glide) fl |= 8;
    if (p.pfly) fl |= 64;
    if (p.ug) fl |= 128;
    if (p.mage) fl |= 512;
    if (!p.boss && t > (p.revealUntil || 0) && S.inBush(MAP, p.x, p.y, p.z)) fl |= 2048; // hidden in a bush
    if (t < (p.infUntil || 0)) fl |= 1024;
    if (p.mage && p.fly) fl |= 256;
    if (p.crouch) fl |= 32;
    if (p.boost) fl |= 16;
    if (p.boss) { fl |= 4096; if (p.awake) fl |= 16384; if (t < (p.bshieldUntil || 0)) fl |= 8192; }
    ps.push([p.id, r2(p.x), r2(p.y), r2(p.z), r2(p.yaw), r2(p.pitch), Math.ceil(p.hp), Math.ceil(p.shield), p.streak, (p.lw && p.cw !== 's' ? 'linewize' : p.loadout[p.cw === 's' ? 's' : 'p']), fl, r2(p.size || 1)]);
  }
  const gs = grenades.map((g) => { const e = [g.id, r2(g.x), r2(g.y), r2(g.z), g.wind ? 1 : g.nuke ? 3 : g.bomb ? 2 : g.dom ? 4 : g.orb ? ({ b: 5, r: 6, p: 7 })[g.orb] : 0]; if (g.dom) e.push(g.owner.id); return e; });
  const bo = [...players.values()].find((p) => p.boss && p.state === 'alive');
  broadcast(bo ? { t: 's', st: t, ps, gs, bb: [bo.id, Math.ceil(bo.bhp), bo.bmax || S.BOSS.HP, t < (bo.bshieldUntil || 0) ? 1 : 0, bo.awake ? 1 : 0] } : { t: 's', st: t, ps, gs });
  if (rosterDirty && t - lastRoster > 400) sendRoster();
  else if (t - lastRoster > 3000) sendRoster();
}
  // ---- room API used by the websocket layer
  function join(ws, m) {
    const me = newPlayer(ws, m.name, m.loadout); me.lastMsg = Date.now();
    if (cfg.teams) { let c0 = 0, c1 = 0; for (const q of players.values()) { if (q === me) continue; if (q.team === 0) c0++; else if (q.team === 1) c1++; } me.team = c0 <= c1 ? 0 : 1; }
    if (!players.get(hostId) || players.get(hostId).bot) hostId = me.id;
    syncBots();
    send(me, { t: 'welcome', build: BUILD_ID, id: me.id, st: Date.now(), phase, endsAt: phaseEnds, ...mapInfo(), team: me.team, target: cfg.target || 0, room: roomKey, roster: rosterList() });
    if (cfg.need > 1) broadcast({ t: 'phase', phase, endsAt: phaseEnds, ...mapInfo() }, me);
    if (vote && phase === 'break') send(me, { t: 'vote', opts: vote.opts, c: voteCounts(), endsAt: phaseEnds });
    rosterDirty = true;
    return me;
  }
  function onMsg(me, m) {
    if (m.t === 'act' || m.t === 'deploy' || m.t === 'shoot' || m.t === 'item') me.lastAct = Date.now();
    switch (m.t) {
      case 'deploy': deploy(me, m.loadout); break;
      case 'st':
        if (me.state !== 'alive') break;
        { const x = Number(m.x), y = Number(m.y), z = Number(m.z);
          if (![x, y, z].every(Number.isFinite)) break;
          const stunned = Date.now() < (me.stunUntil || 0);
          const szv = me.boss ? S.BOSS.SIZE : clamp(Number(m.sz) || 1, 0.05, 5), hwv = me.boss ? S.BOSS.HW : S.P.HALF * Math.min(1, szv);
          const nx = clamp(stunned ? me.x : x, -S.ARENA, S.ARENA), ny = clamp(y, me.pit ? -60 : -9, 40), nz = clamp(stunned ? me.z : z, -S.ARENA, S.ARENA);
          const now = Date.now();
          const el = Math.min(1, Math.max(0.03, (now - (me.lastSt || now)) / 1000));
          const hd = Math.hypot(nx - me.x, nz - me.z);
          let blocked = false;
          if (!stunned && !me.boss) for (const g of grenades) { if (!g.dom || g.owner === me || ally(g.owner, me)) continue; const cy = g.y + 1; if (Math.hypot(nx - g.x, ny + 0.9 - cy, nz - g.z) < g.r + 0.1 && Math.hypot(me.x - g.x, me.y + 0.9 - cy, me.z - g.z) >= g.r - 0.3) blocked = true; } // the domain is a wall: nobody walks in
          let bad = blocked || hd > (me.ely || me.plane || me.mage || me.boss ? 70 : S.MOVE.SPRINT * 1.9) * el + 1.2 || Math.abs(ny - me.y) > (me.ely || me.plane || me.mage || me.boss ? 70 : 40) * el + 1.5 || (!me.ug && S.embedded(nx, ny, nz, boxes, 0.12, (m.c ? S.CROUCH_H : (szv !== 1 ? S.P.H : 0)) * szv, hwv));
          if (!bad && hd > 0.4 && !me.ug) { // sweep the path so nobody can hop through a wall between two updates
            const n = Math.ceil(hd / 0.3);
            for (let i = 1; i < n && !bad; i++) { const f = i / n; if (S.embedded(me.x + (nx - me.x) * f, me.y + (ny - me.y) * f, me.z + (nz - me.z) * f, boxes, 0.2, m.c ? S.CROUCH_H * szv : 0, hwv)) bad = true; }
          }
          me.lastSt = now;
          if (bad) { send(me, { t: 'tp', x: me.x, y: me.y, z: me.z }); break; }
          me.spd = hd / el;
          me.airN = Math.abs(ny - me.y) > 0.01 ? (me.airN || 0) + 1 : 0;      // sustained vertical movement = in the air (jump, wind launch, fall)
          if (me.airN >= 2) me.airUntil = now + 220;
          if (Math.abs(ny - me.y) < 0.004 && me.peakY - ny > 0.8) { me.landFall = me.peakY - ny; me.landAt = now; }
          if (Math.abs(ny - me.y) < 0.004 || me.peakY === undefined) me.peakY = ny;       // standing still vertically = grounded
          else if (ny > me.peakY) me.peakY = ny;
          me.fall = Math.max(0, me.peakY - ny);
          me.x = nx; me.y = ny; me.z = nz;
          me.pfly = me.plane && m.pl ? 1 : 0; me.fly = me.mage && m.fy ? 1 : 0; me.size = szv; me.crouch = m.c ? 1 : 0; me.glide = me.ely && m.g ? 1 : 0; me.boost = me.glide && m.b ? 1 : 0;
          me.yaw = Number(m.yaw) || 0; me.pitch = clamp(Number(m.pitch) || 0, -1.6, 1.6);
          me.cw = m.w === 's' ? 's' : 'p'; }
        break;
      case 'vote': {
        if (!vote || phase !== 'break') break;
        const i = m.i | 0; if (i < 0 || i >= vote.opts.length) break;
        vote.votes.set(me.id, i); broadcast({ t: 'votes', c: voteCounts(), next: nextMapIndex() });
        break;
      }
      case 'shoot': handleShoot(me, m); break;
      case 'item': handleItem(me, m); break;
      case 'bomb': { // plane mode: B = bomb, N = nuke
        if (!me.plane || !me.pfly || me.state !== 'alive' || phase !== 'active') break;
        const t = Date.now(), nuke = m.k === 'n';
        if (t < (nuke ? me.nukeAt || 0 : me.bombAt || 0)) break;
        if (nuke) me.nukeAt = t + 25000; else me.bombAt = t + 350;
        let d = (m.d || []).map(Number); if (d.length !== 3 || d.some((v) => !Number.isFinite(v))) d = [0, 0, -1];
        const l = Math.hypot(d[0], d[1], d[2]) || 1;
        grenades.push({ id: nextGid++, owner: me, bomb: 1, nuke: nuke ? 1 : 0, x: me.x, y: me.y - 0.8, z: me.z, vx: d[0] / l * 16, vy: Math.min(0, d[1] / l * 16) - 2, vz: d[2] / l * 16, fuse: 20 });
        send(me, { t: 'bombok', k: nuke ? 'n' : 'b', cd: nuke ? 25 : 0.35 });
        break;
      }
      case 'melee': handleMelee(me, m); break;
      case 'blink': { // mage: teleport along your look direction (stops short of walls)
        if (!me.mage || me.state !== 'alive' || phase !== 'active') break;
        const t = Date.now(); if (t < (me.blinkAt || 0) || t < (me.stunUntil || 0)) break;
        let d = (m.d || []).map(Number); if (d.length !== 3 || d.some((v) => !Number.isFinite(v))) break;
        const l = Math.hypot(d[0], d[1], d[2]) || 1; d = d.map((v) => v / l);
        const ox = me.x, oy = me.y + S.P.EYE, oz = me.z, hit = S.rayWorld(boxes, ox, oy, oz, d[0], d[1], d[2], 18);
        let len = hit >= 0 ? Math.max(0, hit - 0.9) : 18, nx, ny, nz, ok = false;
        for (let i = 0; i < 20 && len > 0.5; i++, len -= 0.8) {
          nx = clamp(ox + d[0] * len, -S.ARENA + 0.5, S.ARENA - 0.5); nz = clamp(oz + d[2] * len, -S.ARENA + 0.5, S.ARENA - 0.5); ny = Math.max(0, Math.min(38, oy + d[1] * len - S.P.EYE));
          if (!S.embedded(nx, ny, nz, boxes, 0.12, 0)) { ok = true; break; }
        }
        if (!ok) break;
        me.blinkAt = t + 80; me.protUntil = 0;
        broadcast({ t: 'blinkfx', x0: r2(me.x), y0: r2(me.y), z0: r2(me.z), x1: r2(nx), y1: r2(ny), z1: r2(nz) });
        me.x = nx; me.y = ny; me.z = nz; me.lastSt = t; me.peakY = ny; me.fall = 0;
        send(me, { t: 'tp', x: r2(nx), y: r2(ny), z: r2(nz) });
        break;
      }
      case 'shock': { // mage: pulse that damages and throws back everyone close
        if (!me.mage || me.state !== 'alive' || phase !== 'active') break;
        const t = Date.now(); if (t < (me.shockAt || 0) || t < (me.stunUntil || 0)) break; me.shockAt = t + 80; me.protUntil = 0;
        const R = 9; broadcast({ t: 'shockfx', x: r2(me.x), y: r2(me.y), z: r2(me.z) });
        for (const q of players.values()) {
          if (q === me || q.state !== 'alive' || q.ug || ally(me, q) || !!q.pit !== !!me.pit) continue;
          const cx = q.x - me.x, cy = q.y + 0.9 - (me.y + 0.9), cz = q.z - me.z, d = Math.hypot(cx, cy, cz);
          if (d >= R) continue;
          const f = 1 - d / R, hl = Math.hypot(cx, cz) || 1;
          damage(q, me, 30 * (0.4 + 0.6 * f), false, 'void');
          if (!q.bot) send(q, { t: 'kb', vx: (cx / hl) * (14 * f + 6), vy: 7, vz: (cz / hl) * (14 * f + 6) });
        }
        break;
      }
      case 'inf': { // mage: infinity, nothing can touch you for a few seconds
        if (!me.mage || me.state !== 'alive' || phase !== 'active') break;
        const t = Date.now(); if (t < (me.infAt || 0) || t < (me.stunUntil || 0)) break;
        me.infUntil = t + 4000; me.infAt = t + 80; me.protUntil = 0;
        break;
      }
      case 'orb': { // mage: b = pull orb, r = push orb, p = big purple orb
        if (!me.mage || me.state !== 'alive' || phase !== 'active') break;
        const k = m.k === 'r' ? 'r' : m.k === 'p' ? 'p' : 'b', t = Date.now(); me.orbAt = me.orbAt || {};
        if (t < (me.orbAt[k] || 0) || t < (me.stunUntil || 0)) break;
        me.orbAt[k] = t + 80; me.protUntil = 0;
        let d = (m.d || []).map(Number); if (d.length !== 3 || d.some((v) => !Number.isFinite(v))) break;
        const l = Math.hypot(d[0], d[1], d[2]) || 1; d = d.map((v) => v / l); const sp = k === 'p' ? 17 : 27;
        grenades.push({ id: nextGid++, owner: me, orb: k, x: me.x + d[0] * 1.2, y: me.y + S.P.EYE + d[1] * 1.2, z: me.z + d[2] * 1.2, vx: d[0] * sp, vy: d[1] * sp, vz: d[2] * sp, fuse: k === 'p' ? 4 : 2.2 });
        break;
      }
      case 'domain': { // mage: a black dome that freezes every enemy caught inside for a few seconds
        if (!me.mage || me.state !== 'alive' || phase !== 'active') break;
        const t = Date.now(); if (t < (me.domAt || 0) || t < (me.stunUntil || 0)) break; me.domAt = t + 80; grenades = grenades.filter((g) => !(g.dom && g.owner === me)); // a new domain replaces your old one me.protUntil = 0;
        grenades.push({ id: nextGid++, owner: me, dom: 1, x: me.x, y: me.y, z: me.z, fuse: 5.5, r: 13 });
        send(me, { t: 'domok', cd: 0.08 });
        break;
      }
      case 'dig': { // dig sword: V goes underground / comes back up (and pulls nearby players into the pit)
        if (!me.dig || me.state !== 'alive' || phase !== 'active' || me.pit) break;
        const t = Date.now();
        if (!me.ug) {
          if (t < (me.digCd || 0)) { send(me, { t: 'digno', why: 'cd' }); break; }
          me.ug = 1; me.ugAt = t; me.protUntil = 0; me.y = -2.5; send(me, { t: 'dug', ug: 1 });
        } else surfaceDig(me, false);
        break;
      }
      case 'sword': {
        if (!me.dig || me.ug || me.state !== 'alive' || phase !== 'active') break;
        const t = Date.now(); if (t < (me.swordAt || 0)) break; me.swordAt = t + 280; me.protUntil = 0;
        let d = (m.d || []).map(Number); if (d.length !== 3 || d.some((v) => !Number.isFinite(v))) break;
        const l = Math.hypot(d[0], d[1], d[2]) || 1; d = d.map((v) => v / l);
        const ox = me.x, oy = me.y + S.P.EYE, oz = me.z; let best = null, bd = 1e9;
        for (const q of players.values()) {
          if (q === me || q.state !== 'alive' || q.ug || ally(me, q) || !!q.pit !== !!me.pit) continue;
          const cx = q.x - ox, cy = q.y + 0.9 - oy, cz = q.z - oz, dd = Math.hypot(cx, cy, cz) || 1;
          if (dd > 4.8 || (cx * d[0] + cy * d[1] + cz * d[2]) / dd < 0.1) continue; // wide slash: roughly 160 degrees in front
          const hy = q.y + 1.5 - oy, dh = Math.hypot(cx, hy, cz) || 1;
          if (S.rayWorld(boxes, ox, oy, oz, cx / dd, cy / dd, cz / dd, dd - 0.3) >= 0 && S.rayWorld(boxes, ox, oy, oz, cx / dh, hy / dh, cz / dh, dh - 0.3) >= 0) continue;
          const hpv = q.hp + (q.shield || 0); if (hpv < bd) { bd = hpv; best = q; } // weakest target in reach
        }
        if (best) damage(best, me, 100, false, 'sword');
        break;
      }
      case 'wind': handleWind(me, m); break;
      case 'team': { // host moves a player to the other team (swaps with someone if that team is full)
        if (!cfg.teams || me.id !== hostId || (phase !== 'wait' && phase !== 'break')) break;
        const q = players.get(m.id | 0); if (!q || q.bot) break;
        const nt = m.team === 1 ? 1 : 0; if (q.team === nt) break;
        const cap = cfg.need / 2, there = [...players.values()].filter((x) => x.team === nt);
        if (there.length >= cap) { const sw = there[there.length - 1]; sw.team = q.team; send(sw, { t: 'teamSet', team: sw.team }); }
        q.team = nt; send(q, { t: 'teamSet', team: nt });
        rosterDirty = true; broadcast({ t: 'phase', phase, endsAt: phaseEnds, ...mapInfo() });
        break;
      }
      case 'code': if (S.codeHash(m.c || '') === BOT_CODE) {
        me.botis = typeof m.set === 'boolean' ? m.set : !me.botis;
        if (me.botis) { me.realName = me.realName || me.name; const bn = [...players.values()].filter((q) => q.bot).map((q) => q.name); me.name = bn.length ? bn[(Math.random() * bn.length) | 0] : 'BOT ' + BOT_NAMES[(Math.random() * BOT_NAMES.length) | 0]; }
        else if (me.realName) { me.name = me.realName; me.realName = null; }
        rosterDirty = true; syncBots(); send(me, { t: 'unlocked', on: me.botis ? 1 : 0, botis: 1 });
      } else if (S.codeHash(m.c || '') === MAGE_CODE) { me.mage = typeof m.set === 'boolean' ? m.set : !me.mage; if (me.mage) clearModes(me, 'mage'); else me.fly = 0; send(me, { t: 'unlocked', on: me.mage ? 1 : 0, mage: 1 }); } else if (LW_CODES.includes(S.codeHash(m.c || ''))) { me.lw = typeof m.set === 'boolean' ? m.set : !me.lw; send(me, { t: 'unlocked', on: me.lw ? 1 : 0, lw: 1 }); } else if (BOSS_CODES.includes(S.codeHash(m.c || ''))) { toggleBoss(me, m.set); } else if (BOSS2_CODES.includes(S.codeHash(m.c || ''))) { toggleBoss(me, m.set, 'aw'); } else if (S.codeHash(m.c || '') === DIG_CODE) { me.dig = typeof m.set === 'boolean' ? m.set : !me.dig; if (me.dig) clearModes(me, 'dig'); else if (me.ug) surfaceDig(me, true); send(me, { t: 'unlocked', on: me.dig ? 1 : 0, dig: 1 }); } else if (PLANE_CODES.includes(S.codeHash(m.c || ''))) { me.plane = typeof m.set === 'boolean' ? m.set : !me.plane; if (!me.plane) me.pfly = 0; else clearModes(me, 'plane'); send(me, { t: 'unlocked', on: me.plane ? 1 : 0, plane: 1 }); } else if (S.codeHash(m.c || '') === CHUD_CODE) { me.chud = typeof m.set === 'boolean' ? m.set : !me.chud; send(me, { t: 'unlocked', on: me.chud ? 1 : 0, chud: 1 }); } else if (S.codeHash(m.c || '') === ELY_CODE) { me.ely = typeof m.set === 'boolean' ? m.set : !me.ely; if (!me.ely) me.glide = me.boost = 0; send(me, { t: 'unlocked', on: me.ely ? 1 : 0, ely: 1 }); } else if (S.codeHash(m.c || '') === SECRET_CODE) { me.secret = typeof m.set === 'boolean' ? m.set : !me.secret; if (me.secret) clearModes(me, 'secret'); send(me, { t: 'unlocked', on: me.secret ? 1 : 0 }); } else send(me, { t: 'badcode' }); break; // entering the code toggles secret mode on/off
      case 'boss': bossAct(me, m); break;
      case 'ping': send(me, { t: 'pong', c: m.c }); break;
    }
  }
  function leave(me) {
    players.delete(me.id); if (vote) vote.votes.delete(me.id); if (pit && pit.owner === me) pit.ended = true; broadcast({ t: 'leave', id: me.id }); rosterDirty = true; syncBots();
    if (hostId === me.id) { const nx = [...players.values()].find((q) => !q.bot); hostId = nx ? nx.id : 0; }
    if (cfg.need > 1) broadcast({ t: 'phase', phase, endsAt: phaseEnds, ...mapInfo() });
  }
  return { key: roomKey, cfg, players, tick, syncBots, realCount, join, onMsg, leave };
}

// ------------------------------------------------------------------ rooms / websocket
const FFA_MAPS = [0, 1, 2, 3, 4, 9];
const DUEL_MAPS = [5, 6, 7, 8];
const MODES = {
  ffa: { mode: 'ffa', need: 1, maps: FFA_MAPS, roundMs: ROUND_MS, breakMs: BREAK_MS, bots: true, teams: false, tiers: true, target: 0 },
  d1: { mode: 'd1', need: 2, maps: DUEL_MAPS, roundMs: 180000, breakMs: 8000, bots: false, teams: true, tiers: false, target: 7 },
  d2: { mode: 'd2', need: 4, maps: DUEL_MAPS, roundMs: 240000, breakMs: 8000, bots: false, teams: true, tiers: false, target: 12 },
};
const rooms = new Map();
let roomSeq = 1;
function getRoom(key, mode) {
  let r = rooms.get(key);
  if (!r) { r = createRoom(key, MODES[mode]); rooms.set(key, r); }
  return r;
}
function pickRoom(m) {
  const mode = MODES[m.mode] ? m.mode : 'ffa';
  const code = String(m.room || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
  const cap = mode === 'ffa' ? S.MAX_PLAYERS : MODES[mode].need;
  if (code) { const r = getRoom(mode + ':' + code, mode); return r.realCount() >= cap ? null : r; }       // private room by code
  if (mode === 'ffa') { const r = getRoom('ffa:pub', 'ffa'); return r.realCount() >= cap ? null : r; }
  for (const r of rooms.values()) if (r.cfg.mode === mode && r.key.startsWith(mode + ':pub') && r.realCount() < cap) return r; // fill an open public duel first
  return getRoom(mode + ':pub' + roomSeq++, mode);
}
setInterval(() => { for (const r of rooms.values()) { try { r.tick(); } catch (e) { console.error('tick error', e); } } }, 1000 / S.TICK_HZ);
setInterval(() => { for (const r of rooms.values()) r.syncBots(); }, 3000);
getRoom('ffa:pub', 'ffa'); // always keep the main room warm
process.on('uncaughtException', (e) => console.error('uncaught', e));
process.on('unhandledRejection', (e) => console.error('unhandled', e));

const wss = new WebSocketServer({ server, maxPayload: 8192, perMessageDeflate: false });
// ban list: env BANNED = comma-separated names and/or IPs (case-insensitive). Joins are logged with name + IP so you can see who to ban.
const BANNED = String(process.env.BANNED || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
wss.on('connection', (ws, req) => {
  if (isDown()) { try { ws.close(); } catch {} return; }
  let me = null, room = null;
  const ip = String((req && req.headers && req.headers['x-forwarded-for'] || (req && req.socket && req.socket.remoteAddress) || '')).split(',')[0].trim().toLowerCase();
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
      { const nm = String(m.name || '').trim().toLowerCase(); console.log('JOIN', JSON.stringify(m.name), ip, m.mode || 'ffa', m.room || '');
        if (BANNED.includes(ip) || (nm && BANNED.includes(nm))) { ws.send(JSON.stringify({ t: 'full' })); ws.close(); return; } }
      room = pickRoom(m);
      if (!room) { ws.send(JSON.stringify({ t: 'full' })); return; }
      me = room.join(ws, m);
      return;
    }
    if (!me) return;
    room.onMsg(me, m);
  } catch (e) { console.error('msg error', e); } });
  ws.on('close', () => {
    if (me && room) {
      room.leave(me);
      if (room.cfg.mode !== 'ffa' && room.players.size === 0) rooms.delete(room.key); // empty duel rooms disappear
    }
  });
  ws.on('error', () => {});
});
const IDLE_MS = (Number(process.env.IDLE_MINUTES) || 5) * 60 * 1000;
setInterval(() => {
  const t = Date.now();
  for (const r of rooms.values()) for (const p of r.players.values()) {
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

