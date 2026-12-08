// game.js — Block Kills client
import * as THREE from '/three/three.module.min.js';
import { WEAPONS, ITEMS, TIERS, tierFor, P, MOVE, ARENA, MAX_HP, PRIMARIES, SECONDARIES, getMap, getLighting, MAP_NAMES, moveAndCollide, rayWorld, sanitizeLoadout, ELY, elytraTick, CHUD_GUN, grenadePath, codeHash, CROUCH_H, CROUCH_EYE, embedded, PIT, inBush, BOSS } from '/shared.js';
import { initAudio, sfx, toggleMute } from '/audio.js';
import { makePlayerModel, makeGunModel, makeTag, updateTag, lambert, makePlane, makeGolem, animateGolem } from '/models.js';

const $ = (id) => document.getElementById(id);
const QS = new URLSearchParams(location.search);
const INTERP = 100; // ms remote players are rendered behind
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const r3 = (v) => Math.round(v * 1000) / 1000;
const DEG = Math.PI / 180;

// ------------------------------------------------------------------ save data (coins + unlocks live in this browser)
const SAVE_KEY = 'blockkills.v1';
const defXh = () => ({ color: '#ffffff', size: 8, gap: 6, thick: 2, opacity: 100, outline: true, dot: false, tstyle: false });
const defSave = () => ({ name: '', coins: 0, owned: { carbine: 1, pistol: 1, medkit: 1 }, loadout: { p: 'carbine', s: 'pistol', i1: 'medkit', i2: null }, sens: 1, crosshair: defXh(), stats: { kills: 0, deaths: 0, best: 0 }, code: '' });
let save = defSave();
try { const s = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'); save = Object.assign(defSave(), s); save.owned = Object.assign({ carbine: 1, pistol: 1, medkit: 1 }, s.owned || {}); save.loadout = sanitizeLoadout(save.loadout); save.stats = Object.assign({ kills: 0, deaths: 0, best: 0 }, s.stats || {}); save.crosshair = Object.assign(defXh(), s.crosshair || {}); } catch {}
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch {} }
// make sure the equipped loadout is owned
for (const k of ['p', 's', 'i1', 'i2']) if (save.loadout[k] && !save.owned[save.loadout[k]]) save.loadout[k] = k === 'p' ? 'carbine' : k === 's' ? 'pistol' : null;

// ------------------------------------------------------------------ three.js setup
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fd3ff);
scene.fog = new THREE.Fog(0x8fd3ff, 70, 190);
const camera = new THREE.PerspectiveCamera(80, 1, 0.01, 400);
camera.rotation.order = 'YXZ';
scene.add(camera);
const hemi = new THREE.HemisphereLight(0xffffff, 0x7a9a68, 1.7);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff4d6, 2.0);
sun.position.set(30, 60, 20);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const sc = sun.shadow.camera; sc.left = -78; sc.right = 78; sc.top = 78; sc.bottom = -78; sc.near = 5; sc.far = 260;
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06;
scene.add(sun);
const lightGroup = new THREE.Group(); scene.add(lightGroup);
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// ------------------------------------------------------------------ world
let MAP = getMap(0), mapIdx = 0, nextIdx = 1;
const BOXGEO = new THREE.BoxGeometry(1, 1, 1);
const worldGroup = new THREE.Group();
scene.add(worldGroup);
let studCache = null;
function studTexture(hex) {
  const key = hex;
  if (studCache && studCache.key === key) return studCache.t;
  const col = new THREE.Color(hex);
  const lite = col.clone().multiplyScalar(1.12), dark = col.clone().multiplyScalar(0.85);
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#' + col.getHexString(); x.fillRect(0, 0, 64, 64);
  x.fillStyle = '#' + dark.getHexString(); x.beginPath(); x.arc(32, 35, 14, 0.1, Math.PI - 0.1); x.fill();
  x.fillStyle = '#' + lite.getHexString(); x.beginPath(); x.arc(32, 32, 13, 0, Math.PI * 2); x.fill();
  x.strokeStyle = 'rgba(0,0,0,.15)'; x.strokeRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  studCache = { key, t };
  return t;
}
function loadMap(i) {
  i = ((i % MAP_NAMES.length) + MAP_NAMES.length) % MAP_NAMES.length;
  MAP = getMap(i); mapIdx = i;
  for (const ch of [...worldGroup.children]) worldGroup.remove(ch);
  const th = MAP.theme;
  scene.background = new THREE.Color(th.sky);
  scene.fog = new THREE.Fog(th.sky, th.fog[0], th.fog[1]);
  hemi.color.set(th.hemi[0]); hemi.groundColor.set(th.hemi[1]); hemi.intensity = th.hemi[2];
  const L = getLighting(i);
  hemi.intensity = th.hemi[2] * L.hemiK;
  sun.color.set(th.sun[0]); sun.intensity = th.sun[1] * L.sunK; sun.castShadow = L.sunK > 0;
  sun.position.set(L.sunPos[0], L.sunPos[1], L.sunPos[2]);
  for (const ch of [...lightGroup.children]) { lightGroup.remove(ch); if (ch.shadow && ch.shadow.map) ch.shadow.map.dispose(); }
  const glow = (x, y, z, c, w, h) => { const m = new THREE.Mesh(BOXGEO, new THREE.MeshBasicMaterial({ color: c })); m.scale.set(w, h, w); m.position.set(x, y, z); lightGroup.add(m); };
  for (const [x, y, z, c, I] of L.lamps || []) {
    const pl = new THREE.PointLight(c, I, 0, 2); pl.position.set(x, y - 0.6, z); lightGroup.add(pl);
    glow(x, y + (th.indoor ? 0.35 : 0), z, c, th.indoor ? 2.4 : 0.9, th.indoor ? 0.3 : 0.9);
  }
  for (const [x, y, z, c, I] of L.spots || []) { // skylights: pools of light with real shadows
    const sl = new THREE.SpotLight(c, I, 0, 0.5, 0.65, 2); sl.position.set(x, y, z); sl.target.position.set(x, 0, z);
    sl.castShadow = true; sl.shadow.mapSize.set(512, 512); sl.shadow.bias = -0.001; sl.shadow.camera.near = 1; sl.shadow.camera.far = 30;
    lightGroup.add(sl, sl.target);
    glow(x, y + 0.45, z, c, 5, 0.2);
  }
  { const pl = new THREE.PointLight(0xffd9a0, 2.2, 0, 1.6); pl.position.set(PIT.x, PIT.y + 7, PIT.z); lightGroup.add(pl); } // lights the pit room
  for (const [x, z, c] of MAP.glows || []) { const m = new THREE.Mesh(BOXGEO, new THREE.MeshBasicMaterial({ color: c })); m.scale.set(1.8, 0.12, 1.8); m.position.set(x, -3.08, z); worldGroup.add(m); } // ceiling lights down in the tunnels
  for (const b of MAP.bushes || []) { // bushes: leafy, walk-through, see-through from inside
    const w = b.maxx - b.minx, d = b.maxz - b.minz, h = b.maxy;
    const m = new THREE.Mesh(BOXGEO, new THREE.MeshLambertMaterial({ color: b.c, transparent: true, opacity: 0.88, side: THREE.DoubleSide }));
    m.scale.set(w, h, d); m.position.set((b.minx + b.maxx) / 2, h / 2, (b.minz + b.maxz) / 2); m.castShadow = true; m.receiveShadow = true; worldGroup.add(m);
  }
  for (const b of MAP.boxes) {
    const w = b.maxx - b.minx, h = b.maxy - b.miny, d = b.maxz - b.minz;
    let mat;
    if (b.g) { const t = studTexture(th.ground).clone(); t.needsUpdate = true; t.repeat.set(w / 2, d / 2); mat = new THREE.MeshLambertMaterial({ map: t }); }
    else mat = lambert(b.c);
    const m = new THREE.Mesh(BOXGEO, mat);
    m.castShadow = !b.g && !b.ceil && !b.pit; m.receiveShadow = true;
    m.scale.set(w, h, d);
    m.position.set((b.minx + b.maxx) / 2, (b.miny + b.maxy) / 2, (b.minz + b.maxz) / 2);
    worldGroup.add(m);
  }
  if (th.clouds) {
    const cm = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (let k = 0; k < 16; k++) {
      const g = new THREE.Group();
      for (let j = 0; j < 4; j++) { const m = new THREE.Mesh(BOXGEO, cm); m.scale.set(8 + Math.random() * 10, 3, 6 + Math.random() * 6); m.position.set(j * 6 - 9, Math.random() * 2, Math.random() * 4); g.add(m); }
      g.position.set((Math.random() - 0.5) * 260, 55 + Math.random() * 25, (Math.random() - 0.5) * 260);
      worldGroup.add(g);
    }
  } else if (!th.indoor) { // night: scatter stars
    const sm = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (let k = 0; k < 90; k++) { const m = new THREE.Mesh(BOXGEO, sm); m.scale.setScalar(0.6); m.position.set((Math.random() - 0.5) * 300, 40 + Math.random() * 60, (Math.random() - 0.5) * 300); worldGroup.add(m); }
  }
  const hm = document.getElementById('hMap'); if (hm) hm.textContent = MAP.name.toUpperCase();
}
loadMap(0);

// ------------------------------------------------------------------ state
let noReconnect = false, lastActSent = 0;
let ws = null, connected = false, myId = 0, reconnectTimer = 0, reconnectDelay = 1000, started = false;
let clockOffset = Date.now() - performance.now();
const estNow = () => performance.now() + clockOffset;
let phase = 'active', phaseEnds = Date.now() + 300000;
let hostId = 0, roomKey = '', gameMode = 'ffa', needN = 1, haveN = 1, myTeam = -1;
const roster = new Map(); // id -> {name,kills,deaths,streak,alive}
let rosterVersion = 0;
let respawnAt = 0;
let lwOn = false;
const curLoadout = () => { const l = sanitizeLoadout(save.loadout); if (lwOn) l.p = 'linewize'; return l; }; // the Linewize replaces your primary while its code is on
let activeLoadout = curLoadout();
let lastResult = null, deathText = '';

const me = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, onGround: true, yaw: 0, pitch: 0, alive: false, hp: 100, shield: 0, streak: 0, fl: 0 };
let recoilP = 0, recoilY = 0;
let slot = 'p';
const ammo = { p: 30, s: 12 };
let fireCd = 0, reloading = false, reloadT = 0, reloadTotal = 1, switchT = 0;
let mouseDown = false, firedClick = false, ads = false, adsT = 0, sprinting = false;
const itemEnd = [0, 0]; // perf-ms when cooldown ends
const itemTotal = [1, 1];
let radarUntil = 0;
let locked = false;
const keys = {};
let ping = 0, fps = 0, shake = 0, time = 0, stepT = 0, protUntil = 0;

let chudOn = false, crouching = false, crouchK = 0, holdPing = 0;
const W = () => chudOn ? CHUD_GUN : WEAPONS[activeLoadout[slot]];

// ------------------------------------------------------------------ remote players
const remotes = new Map();
const SHIRTS = [0xc4281c, 0x0d69ac, 0x4b974b, 0xda8541, 0x6b327c, 0x1b2a34, 0xf5cd30, 0xa3a2a5];
const PANTS = [0x1b2a34, 0x26407a, 0x3b3b3b, 0x5a3a22];
function ensureRemote(id) {
  let e = remotes.get(id);
  if (e) return e;
  const model = makePlayerModel(SHIRTS[id % SHIRTS.length], PANTS[(id >> 1) % PANTS.length]);
  model.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  const tag = makeTag();
  tag.sprite.position.set(0, 2.3, 0);
  model.group.add(tag.sprite);
  scene.add(model.group);
  e = { id, model, tag, snaps: [], hp: 100, sh: 0, streak: 0, wid: 'carbine', fl: 0, lx: 0, lz: 0, last: null, phase: 0 };
  remotes.set(id, e);
  return e;
}
function removeRemote(id, burst) {
  const e = remotes.get(id);
  if (!e) return;
  if (burst && phase === 'active' && e.last) {
    spawnBurst(e.last.x, e.last.y + 0.9, e.last.z, e.model.colors, 12, 5);
    const d = Math.hypot(e.last.x - me.x, e.last.z - me.z);
    if (d < 60) sfx.oof();
  }
  scene.remove(e.model.group);
  remotes.delete(id);
}
function lerpAngle(a, b, k) { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; }
function sampleSnaps(e, rt) {
  const s = e.snaps;
  if (!s.length) return null;
  if (rt >= s[s.length - 1].t) return s[s.length - 1];
  if (rt <= s[0].t) return s[0];
  for (let i = s.length - 1; i > 0; i--) {
    if (s[i - 1].t <= rt) {
      const A = s[i - 1], B = s[i], k = (rt - A.t) / (B.t - A.t || 1);
      return { x: A.x + (B.x - A.x) * k, y: A.y + (B.y - A.y) * k, z: A.z + (B.z - A.z) * k, yaw: lerpAngle(A.yaw, B.yaw, k), pitch: A.pitch + (B.pitch - A.pitch) * k };
    }
  }
  return s[0];
}
function updateRemotes(dt) {
  const rt = estNow() - INTERP;
  const radar = performance.now() < radarUntil;
  for (const e of remotes.values()) {
    const s = sampleSnaps(e, rt);
    if (!s) continue;
    const g = e.model.group;
    const v = Math.hypot(s.x - e.lx, s.z - e.lz) / Math.max(dt, 0.001);
    e.lx = s.x; e.lz = s.z; e.last = s;
    g.position.set(s.x, s.y, s.z);
    g.rotation.y = s.yaw;
    e.phase += Math.min(v, 9) * dt * 1.7;
    const sw = Math.sin(e.phase) * 0.8 * Math.min(1, v / 5);
    e.model.legL.rotation.x = sw; e.model.legR.rotation.x = -sw;
    e.model.armR.rotation.x = Math.PI / 2 + s.pitch;
    e.model.armL.rotation.x = Math.PI / 2.3 + s.pitch * 0.8;
    e.model.armL.rotation.z = -0.25;
    e.model.headPivot.rotation.x = s.pitch * 0.8;
    e.model.setGun(e.wid, WEAPONS[e.wid] || WEAPONS.carbine);
    e.model.outline.visible = radar;
    e.model.bubble.visible = !!(e.fl & 4);
    e.model.shieldMesh.visible = !!(e.fl & 1);
    e.model.wings.visible = !!(e.fl & 8) && !(e.fl & 64);
    e.model.setPlane(!!(e.fl & 64));
    if (e.fl & 64) { const bk = Math.max(-0.7, Math.min(0.7, ((s.yaw - (e.pyaw === undefined ? s.yaw : e.pyaw)) * -6))); e.bank = (e.bank || 0) + (bk - (e.bank || 0)) * Math.min(1, dt * 6); e.pyaw = s.yaw; e.model.plane.rotation.set(-s.pitch, Math.PI, e.bank, 'YXZ'); }
    { const z = e.size || 1; e.model.group.scale.set(z, z * (e.fl & 32 ? 0.64 : 1), z); }
    if (e.fl & 16) { e.fwT = (e.fwT || 0) - dt; if (e.fwT <= 0) { e.fwT = 0.05; spawnBurst(s.x, s.y + 1.1, s.z, [0xffd23f, 0xff7a3d, 0xdddddd], 2, 2.5, 0.14); } }
    const info = roster.get(e.id);
    updateTag(e.tag, info ? info.name : '...', (e.fl & 4096) ? bossInfo.hp / bossInfo.max * 100 : e.hp + e.sh * 0.0, e.streak, info && myTeam >= 0 && info.team >= 0 ? (info.team === myTeam ? '#5dff7a' : '#ff6b5a') : '#fff');
    const dist = Math.hypot(s.x - me.x, s.z - me.z);
    e.tag.sprite.visible = dist < 70 && !(radar && false) && !(e.fl & 128) && !(e.fl & 2048 && !(e.fl & 4096));
    e.model.group.visible = !(e.fl & 128) && (!(e.fl & 2048) || (e.fl & 4096) || dist < 5); // someone hiding in a bush only shows when you're right next to them
    e.model.setMage(!!(e.fl & 512)); e.model.inf.visible = !!(e.fl & 1024); if (e.fl & 1024) e.model.inf.rotation.y += dt;
    if (e.fl & 512) { e.model.mageOrbs.rotation.y += dt * (e.fl & 256 ? 5 : 2.2); e.model.mageG.position.y = (e.fl & 256) ? 0.15 + Math.sin(time * 3) * 0.08 : 0; if ((e.fl & 256) && Math.random() < dt * 25) spawnBurst(s.x, s.y + 0.4, s.z, [0xb36bff, 0x5ec8ff, 0xffffff], 2, 1.4, 0.14); }
    { const isB = !!(e.fl & 4096); e.model.setBoss(isB);
      if (isB) {
        const gl = e.model.golem, hb = bossInfo.id === e.id ? bossInfo.hp / bossInfo.max : 1;
        animateGolem(gl, dt, time, v, e.banim || null, hb, !!(e.fl & 8192), !!(e.fl & 16384));
        const sp = Math.sin(gl.ph);
        if (e.lastSp !== undefined && Math.sign(sp) !== Math.sign(e.lastSp) && v > 2) { const dd = Math.hypot(s.x - me.x, s.z - me.z); if (dd < 45) { shake = Math.max(shake, 0.22 * (1 - dd / 45)); if (dd < 30) sfx.step(); } }
        e.lastSp = sp;
      } }
    digMarker(e, !!(e.fl & 128), s.x, s.z, dt);
  }
}

// ------------------------------------------------------------------ particles / tracers / explosions
const parts = [];
const tracers = [];
const SPARK_GEO = BOXGEO;
function spawnBurst(x, y, z, colors, n, speed, size = 0.22) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(SPARK_GEO, lambert(colors[i % colors.length]));
    m.scale.setScalar(size * (0.6 + Math.random() * 0.8));
    m.position.set(x, y, z);
    scene.add(m);
    parts.push({ m, vx: (Math.random() - 0.5) * speed, vy: Math.random() * speed * 0.8, vz: (Math.random() - 0.5) * speed, life: 0.9 + Math.random() * 0.4, grav: 14 });
  }
}
const tracerGeo = new THREE.BoxGeometry(0.025, 0.025, 1);
function spawnTracer(sx, sy, sz, ex, ey, ez) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xfff1a8, transparent: true, opacity: 0.9 });
  const m = new THREE.Mesh(tracerGeo, mat);
  const len = Math.hypot(ex - sx, ey - sy, ez - sz);
  m.position.set((sx + ex) / 2, (sy + ey) / 2, (sz + ez) / 2);
  m.scale.z = len;
  m.lookAt(ex, ey, ez);
  scene.add(m);
  tracers.push({ m, life: 0.09 });
}
const explosions = [];
function spawnExplosion(x, y, z) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, opacity: 0.85 }));
  m.position.set(x, y, z); scene.add(m);
  explosions.push({ m, t: 0 });
  spawnBurst(x, y, z, [0xff7a3d, 0xffd23f, 0x444444, 0xc4281c], 22, 14, 0.3);
}
function updateFX(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt; p.vy -= p.grav * dt;
    p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt;
    if (p.m.position.y < 0.1) { p.m.position.y = 0.1; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
    p.m.rotation.x += dt * 6; p.m.rotation.z += dt * 4;
    if (p.life < 0.3) p.m.scale.multiplyScalar(0.9);
    if (p.life <= 0) { scene.remove(p.m); parts.splice(i, 1); }
  }
  for (let i = tracers.length - 1; i >= 0; i--) {
    const t = tracers[i]; t.life -= dt; t.m.material.opacity = Math.max(0, t.life / 0.09);
    if (t.life <= 0) { scene.remove(t.m); t.m.material.dispose(); tracers.splice(i, 1); }
  }
  for (let i = explosions.length - 1; i >= 0; i--) {
    const e = explosions[i]; e.t += dt;
    const k = e.t / 0.4;
    e.m.scale.setScalar(0.5 + k * 5.5);
    e.m.material.opacity = Math.max(0, 0.85 * (1 - k));
    if (k >= 1) { scene.remove(e.m); e.m.geometry.dispose(); e.m.material.dispose(); explosions.splice(i, 1); }
  }
  for (const gm of grenadeMeshes.values()) gm.rotation.x += dt * 8;
}
const grenadeMeshes = new Map();
const grenadeGeo = new THREE.SphereGeometry(0.15, 8, 6);
const grenadeMat = new THREE.MeshLambertMaterial({ color: 0x2f4f2f });
const windGeo = new THREE.IcosahedronGeometry(0.22, 0);
const windMat = new THREE.MeshBasicMaterial({ color: 0xcdf3ff });
function bombMesh(k) {
  const nuke = k === 3, g = new THREE.Group(), sc = nuke ? 3.2 : 1.8;
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.28 * sc, 14, 10), new THREE.MeshLambertMaterial({ color: nuke ? 0x6b7078 : 0x30363d }));
  body.scale.set(1, 1, 2.3); g.add(body);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.285 * sc, 0.285 * sc, 0.12 * sc, 14), new THREE.MeshBasicMaterial({ color: nuke ? 0xffd23f : 0xff7a1a })); band.rotation.x = Math.PI / 2; band.position.z = 0.15 * sc; g.add(band);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.1 * sc, 0.22 * sc, 8), new THREE.MeshBasicMaterial({ color: 0xff3b2e })); tip.rotation.x = Math.PI / 2; tip.position.z = 0.7 * sc; g.add(tip);
  for (let a = 0; a < 4; a++) { const fin = new THREE.Mesh(new THREE.BoxGeometry(0.04 * sc, 0.34 * sc, 0.28 * sc), new THREE.MeshLambertMaterial({ color: 0x20252b })); fin.position.z = -0.6 * sc; const h = new THREE.Group(); h.rotation.z = a * Math.PI / 2; fin.position.y = 0.26 * sc; h.add(fin); h.position.z = 0; h.children[0].position.z = -0.6 * sc; g.add(h); }
  g.userData.trail = 0;
  return g;
}

// ------------------------------------------------------------------ viewmodel
const vm = new THREE.Group();
camera.add(vm);
vm.scale.setScalar(0.62);
let vmGun = null, vmGunId = '', flash = null, flashT = 0, kick = 0;
function setViewGun(id) {
  if (vmGunId === id) return;
  vmGunId = id;
  if (vmGun) vm.remove(vmGun);
  vmGun = makeGunModel(id === 'chud' ? CHUD_GUN : WEAPONS[id], true, id);
  vm.add(vmGun);
  flash = new THREE.Mesh(BOXGEO, new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending }));
  flash.scale.set(0.12, 0.12, 0.04);
  flash.position.copy(vmGun.userData.muzzle);
  flash.visible = false;
  vmGun.add(flash);
}
const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _d = new THREE.Vector3();
const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const viewPitch = () => me.pitch + recoilP;
const viewYaw = () => me.yaw + recoilY;
function viewBasis() {
  _e.set(viewPitch(), viewYaw(), 0); _q.setFromEuler(_e);
  _f.set(0, 0, -1).applyQuaternion(_q); _r.set(1, 0, 0).applyQuaternion(_q); _u.set(0, 1, 0).applyQuaternion(_q);
}

// ------------------------------------------------------------------ networking
function wsUrl() {
  if (QS.get('server')) return QS.get('server');
  if (window.BK_SERVER) return window.BK_SERVER;
  return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host;
}
function noteActivity() { const t = performance.now(); if (t - lastActSent > 20000) { lastActSent = t; send({ t: 'act' }); } }
for (const ev of ['keydown', 'mousedown', 'mousemove', 'wheel']) document.addEventListener(ev, noteActivity, { passive: true });
function send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }
function connect() {
  clearTimeout(reconnectTimer);
  $('conn').classList.remove('hidden');
  $('conn').textContent = connected ? 'Reconnecting…' : 'Connecting…';
  try { ws = new WebSocket(wsUrl()); } catch { scheduleReconnect(); return; }
  ws.onopen = () => {
    reconnectDelay = 1000;
    send({ t: 'join', name: save.name, loadout: activeLoadout, mode: save.mode || 'ffa', room: (save.mode || 'ffa') === 'ffa' ? '' : (save.room || '') }); // room codes only apply to 1v1/2v2; FFA is always the one public room
    if (save.code && save.secretOn) send({ t: 'code', c: save.code, set: true });
    if (save.chudCode && save.chudOn) send({ t: 'code', c: save.chudCode, set: true });
    if (save.elyCode && save.elyOn) send({ t: 'code', c: save.elyCode, set: true });
    if (save.planeCode && save.planeOn) send({ t: 'code', c: save.planeCode, set: true });
    if (save.digCode && save.digOn) send({ t: 'code', c: save.digCode, set: true });
    if (save.mageCode && save.mageOn) send({ t: 'code', c: save.mageCode, set: true });
    if (save.bossCode && save.bossOn) send({ t: 'code', c: save.bossCode, set: true });
    if (save.lwCode && save.lwOn) send({ t: 'code', c: save.lwCode, set: true });
    if (save.botCode && save.botOn) send({ t: 'code', c: save.botCode, set: true });
  };
  ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } onMsg(m); };
  const hostName = wsUrl().replace(/^wss?:\/\//, '').split('/')[0];
  ws.onclose = (ev) => {
    connected = false; goLobbyState();
    if (started && !noReconnect) {
      scheduleReconnect();
      $('conn').textContent = 'Cannot reach ' + hostName + ' (code ' + (ev && ev.code) + ') — server may be waking up (wait ~1 min) or blocked by the network. Retrying…';
    }
  };
  ws.onerror = () => {};
}
function scheduleReconnect() {
  $('conn').classList.remove('hidden');
  $('conn').textContent = 'Reconnecting…';
  reconnectTimer = setTimeout(connect, reconnectDelay);
  reconnectDelay = Math.min(8000, reconnectDelay * 1.6);
}
setInterval(() => send({ t: 'ping', c: performance.now() }), 2500);

function onMsg(m) {
  switch (m.t) {
    case 'welcome':
      if (m.build) { const sb = sessionStorage.getItem('bk.build'); if (sb && sb !== m.build) { sessionStorage.setItem('bk.build', m.build); location.reload(); return; } sessionStorage.setItem('bk.build', m.build); }
      connected = true; myId = m.id;
      clockOffset = m.st - performance.now();
      phase = m.phase; phaseEnds = m.endsAt; gameMode = m.mode || 'ffa'; needN = m.need || 1; haveN = m.have || 1; myTeam = m.team != null ? m.team : -1; hostId = m.host || 0; roomKey = m.room || ''; updateModeBar();
      if (m.next != null) nextIdx = m.next;
      if (m.map != null && m.map !== mapIdx) loadMap(m.map);
      setRoster(m.roster);
      for (const id of [...remotes.keys()]) removeRemote(id, false);
      $('conn').classList.add('hidden');
      goLobbyState();
      break;
    case 's': onSnapshot(m); break;
    case 'roster': setRoster(m.r); break;
    case 'vote': voteOpts = m.opts; voteC = m.c; myVote = -1; renderVote(); break;
    case 'votes': voteC = m.c; if (m.next != null) nextIdx = m.next; renderVote(); break;
    case 'phase':
      phase = m.phase; renderVote(); phaseEnds = m.endsAt; if (m.need) { needN = m.need; haveN = m.have; } if (m.host != null) hostId = m.host; renderTeams();
      if (m.next != null) nextIdx = m.next;
      if (m.map != null && m.map !== mapIdx) loadMap(m.map);
      if (phase === 'active') { lastResult = null; renderLastResult(); respawnAt = 0; }
      break;
    case 'blinkfx': { const c = [0xb36bff, 0xffffff, 0x7a3dff]; spawnBurst(m.x0, m.y0 + 1, m.z0, c, 16, 5, 0.22); spawnBurst(m.x1, m.y1 + 1, m.z1, c, 22, 6, 0.26); addRing(m.x1, m.y1 + 0.1, m.z1, 2.5, 0xb36bff, 0.35); const d = Math.hypot(m.x1 - me.x, m.z1 - me.z); if (d < 3) shake = Math.max(shake, 0.25); break; }
    case 'shockfx': addRing(m.x, m.y + 0.2, m.z, 9, 0xb36bff, 0.5); addRing(m.x, m.y + 0.8, m.z, 6, 0x5ec8ff, 0.4); spawnBurst(m.x, m.y + 1, m.z, [0xb36bff, 0x5ec8ff, 0xffffff], 28, 9, 0.2); sfx.boom(); if (Math.hypot(m.x - me.x, m.z - me.z) < 14) shake = Math.max(shake, 0.6); break;
    case 'stun': if (stunT <= 0) { showBanner('DOMAIN EXPANSION', 'you are frozen'); sfx.deny(); } stunT = Math.max(stunT, m.ms / 1000); break;
    case 'orbfx': {
      const col = m.k === 'p' ? [0xb36bff, 0xff5ec8, 0xffffff] : m.k === 'r' ? [0xff3b4d, 0xff9a5e, 0xffffff] : [0x4db8ff, 0x9ad8ff, 0xffffff];
      const main = m.k === 'p' ? 0xb36bff : m.k === 'r' ? 0xff3b4d : 0x4db8ff;
      spawnBurst(m.x, m.y, m.z, col, m.k === 'p' ? 60 : 32, m.k === 'p' ? 14 : 9, m.k === 'p' ? 0.4 : 0.24);
      addRing(m.x, m.y + 0.1, m.z, m.k === 'p' ? 16 : 10, main, 0.55); if (m.k === 'p') { addRing(m.x, m.y + 1.2, m.z, 12, 0xffffff, 0.4); spawnExplosion(m.x, m.y, m.z); }
      sfx.boom(); const dd = Math.hypot(m.x - me.x, m.z - me.z); if (dd < 30) shake = Math.max(shake, (m.k === 'p' ? 1.4 : 0.6) * (1 - dd / 30)); break;
    }
    case 'domok': domCd = 0; showBanner('DOMAIN EXPANSION', 'void unleashed'); sfx.boom(); shake = Math.max(shake, 0.8); break;
    case 'dug':
      if (m.ug) { ug = true; me.y = -2.5; me.vx = me.vy = me.vz = 0; me.onGround = false; digPing = 0; sfx.boom && sfx.boom(); }
      else { ug = false; me.y = 0; me.vy = 0; me.onGround = true; burstDirt(me.x, me.z, 14); }
      break;
    case 'digno': notice(m.why === 'room' ? 'No room to surface here' : 'Dig on cooldown', '#ffd23f'); sfx.deny(); break;
    case 'pit':
      me.x = m.x; me.y = m.y; me.z = m.z; me.vx = me.vy = me.vz = 0; me.pit = !!m.on; ug = false; me.onGround = false;
      if (m.on) { showBanner(m.owner ? 'PIT DUEL' : 'DRAGGED INTO THE PIT', m.owner ? 'finish them' : 'fight or die'); sfx.boom && sfx.boom(); } else notice('Back on the surface', '#7CFC9A');
      break;
    case 'tp': if (m.yaw !== undefined) me.yaw = m.yaw; me.x = m.x; me.y = m.y; me.z = m.z; me.vx = me.vy = me.vz = 0; break;
    case 'spawn': onSpawn(m); break;
    case 'died': onDied(m); break;
    case 'hit': onHit(m); break;
    case 'hurt': onHurt(m); break;
    case 'blocked': showBlocked(); break;
    case 'kill': onKillFeed(m); break;
    case 'bfx': onBossFx(m); break;
    case 'bossup': showBanner('⚡ THE STORM GOLEM HAS ARRIVED', m.n.toUpperCase() + ' is the boss'); sfx.tier(); break;
    case 'bossdown': showBanner('STORM GOLEM DEFEATED', m.n + ' landed the final hit'); sfx.tier(); break;
    case 'reward': onReward(m); break;
    case 'tier': showBanner(m.at + ' KILL STREAK', m.name.toUpperCase() + ' unlocked'); sfx.tier(); break;
    case 'fx': onFx(m); break;
    case 'boom': onBoom(m); break;
    case 'bombok': if (m.k === 'n') nukeCd = m.cd; else bombCd = m.cd; break;
    case 'unlocked':
      if (m.auto) { if (m.boss) setBoss(false); else if (m.mage) setMage(false); else if (m.dig) setDig(false); else if (m.plane) setPlane(false); else setSecret(false); break; } // another mode took over: switch this one off quietly
      if (m.botis) {
        save.botOn = !!m.on; persist();
        if (pendingCode) {
          if (m.on) save.botCode = pendingCode; persist(); pendingCode = '';
          notice(m.on ? '🤖 Disguise ON: bots leave you alone' : '🤖 Disguise OFF', m.on ? '#7CFC9A' : '#ffd23f');
          $('codeMsg').textContent = m.on ? '✅ DISGUISE ON (enter code again to switch off)' : '🤖 Disguise OFF (enter code again to switch on)';
        } break;
      }
      if (m.lw) {
        lwOn = !!m.on; save.lwOn = lwOn; activeLoadout = curLoadout(); ammo.p = WEAPONS[activeLoadout.p].mag; reloading = false; if (slot === 'p') setViewGun(activeLoadout.p);
        if (pendingCode) {
          if (m.on) save.lwCode = pendingCode; persist(); pendingCode = '';
          notice(m.on ? '🚫 The Linewize equipped' : '🚫 The Linewize off', m.on ? '#1fb8ff' : '#ffd23f');
          $('codeMsg').textContent = m.on ? '✅ THE LINEWIZE ON (enter code again to switch off)' : '🚫 The Linewize off (enter code again to switch on)';
        } else persist();
        break;
      }
      if (m.boss) {
        if (m.busy) { notice('⚡ Someone is already the Storm Golem', '#ffd23f'); if (pendingCode) { pendingCode = ''; $('codeMsg').textContent = '⚡ Another player is already the boss'; } break; }
        setBoss(!!m.on, m.v);
        if (pendingCode) {
          if (m.on) save.bossCode = pendingCode; persist(); pendingCode = '';
          notice(m.on ? (bossVar === 'aw' ? '☄ AWAKENED GOLEM: LMB slam · RMB sweep · Q smite · E lances · R rend · C quake · F shield · X storm · G vortex · Z nova' : '⚡ STORM GOLEM: LMB slam · RMB sweep · Q meteors · E beam · R leap · C chain · F shield · X smite · G vortex · Z nova') : '⚡ Storm Golem OFF', m.on ? '#45e8ff' : '#ffd23f');
          $('codeMsg').textContent = m.on ? (bossVar === 'aw' ? '✅ AWAKENED GOLEM ON: LMB slam · RMB sweep · Q smite · E lances · R rend · C quake · F shield · X storm · G vortex · Z nova (enter code again to switch off)' : '✅ STORM GOLEM ON: LMB slam · RMB sweep · Q meteors · E beam · R leap · C chain · F shield · X smite · G vortex · Z nova (enter code again to switch off)') : '⚡ Storm Golem OFF (enter code again to switch on)';
        } break;
      }
      if (m.mage) {
        setMage(!!m.on);
        if (pendingCode) {
          if (m.on) save.mageCode = pendingCode; persist(); pendingCode = '';
          notice(m.on ? '🔮 OJOG ON: C blink · F fly · X shock · G domain · T pull · Y push · U purple · H infinity' : '🔮 OJOG OFF', m.on ? '#b36bff' : '#ffd23f');
          $('codeMsg').textContent = m.on ? '✅ OJOG ON: C blink · F fly · X shock · G domain · T pull · Y push · U purple · H infinity (enter code again to switch off)' : '🔮 OJOG OFF (enter code again to switch on)';
        } break;
      }
      if (m.dig) {
        setDig(!!m.on);
        if (pendingCode) {
          if (m.on) save.digCode = pendingCode; persist(); pendingCode = '';
          notice(m.on ? '⛏️ Dig sword ON: V dig · F dash · click slash' : '⛏️ Dig sword OFF', m.on ? '#7CFC9A' : '#ffd23f');
          $('codeMsg').textContent = m.on ? '✅ DIG SWORD ON: V dig/surface · F dash · click slash (enter code again to switch off)' : '⛏️ Dig sword OFF (enter code again to switch on)';
        } break;
      }
      if (m.plane) {
        setPlane(!!m.on);
        if (pendingCode) {
          if (m.on) save.planeCode = pendingCode; persist(); pendingCode = '';
          notice(m.on ? '✈️ Bomber ON: C bomb · F nuke' : '✈️ Bomber OFF', m.on ? '#7CFC9A' : '#ffd23f');
          $('codeMsg').textContent = m.on ? '✅ BOMBER ON: C bomb · F nuke (enter code again to switch off)' : '✈️ Bomber OFF (enter code again to switch on)';
        } break;
      }
      if (m.chud) {
        setChud(!!m.on);
        if (pendingCode) {
          if (m.on) save.chudCode = pendingCode; persist(); pendingCode = '';
          notice(m.on ? '💬 CHUD CANNON ON: one tap, huge hitbox' : '💬 CHUD cannon OFF', m.on ? '#7CFC9A' : '#ffd23f');
          $('codeMsg').textContent = m.on ? '✅ CHUD CANNON ON (enter code again to switch off)' : '💬 CHUD cannon OFF (enter code again to switch on)';
        } break;
      }
      if (m.ely) {
        setEly(!!m.on);
        if (pendingCode) {
          if (m.on) save.elyCode = pendingCode; persist(); pendingCode = '';
          notice(m.on ? '🪽 Elytra ON: Space in the air to glide · F firework' : '🪽 Elytra OFF', m.on ? '#7CFC9A' : '#ffd23f');
          $('codeMsg').textContent = m.on ? '✅ ELYTRA ON: Space (in air) glide · F fireworks · works with any weapon (enter code again to switch off)' : '🪽 Elytra OFF (enter code again to switch on)';
        } break;
      }
      setSecret(!!m.on); if (pendingCode) {
        save.code = m.on ? pendingCode : save.code; persist(); pendingCode = '';
        notice(m.on ? '🔓 Secret mode ON: Spear [V] · Mace [X] · Wind Charges [C]' : '🔫 Secret mode OFF: gun back', m.on ? '#7CFC9A' : '#ffd23f');
        $('codeMsg').textContent = m.on ? '✅ ON: V spear · X mace · C wind (enter code again to switch off)' : '🔫 OFF (enter code again to switch on)';
      } break;
    case 'badcode': if (pendingCode) { pendingCode = ''; $('codeMsg').textContent = '❌ Wrong code'; sfx.deny(); } else { save.code = ''; save.secretOn = false; save.elyCode = ''; save.elyOn = false; save.chudCode = ''; save.chudOn = false; save.planeCode = ''; save.planeOn = false; save.digCode = ''; save.digOn = false; save.mageCode = ''; save.mageOn = false; save.botCode = ''; save.botOn = false; persist(); } break;
    case 'kb': me.vx += m.vx; me.vz += m.vz; me.vy = m.vy; me.onGround = false; kbT = 0.7; break;
    case 'wburst': onWindBurst(m); break;
    case 'teamSet': myTeam = m.team; renderTeams(); break;
    case 'swing': if (m.id !== myId && m.sm) sfx.boom(); break;
    case 'itemok': sfx.item(); if (m.id === 'medkit') notice('+45 HP', '#4cd964'); break;
    case 'roundEnd': onRoundEnd(m); break;
    case 'denied': if (m.why === 'wait') sfx.deny(); if (!me.alive && document.pointerLockElement) document.exitPointerLock(); break;
    case 'pong': ping = Math.round(performance.now() - m.c); break;
    case 'leave': removeRemote(m.id, false); break;
    case 'kicked': noReconnect = true; $('conn').classList.remove('hidden'); $('conn').textContent = 'Disconnected for inactivity — refresh the page to rejoin'; break;
    case 'full': $('conn').classList.remove('hidden'); $('conn').textContent = 'Server full — try again soon'; break;
  }
}
function setRoster(list) {
  roster.clear();
  for (const r of list) roster.set(r[0], { name: r[1], kills: r[2], deaths: r[3], streak: r[4], alive: r[5], team: r[6] != null ? r[6] : -1 });
  const mine = roster.get(myId); if (mine && mine.team >= 0) myTeam = mine.team;
  rosterVersion++; renderTeams();
}
function onSnapshot(m) {
  const sample = m.st - performance.now();
  clockOffset += (sample - clockOffset) * 0.05;
  const seen = new Set();
  for (const a of m.ps) {
    const id = a[0];
    if (id === myId) { me.hp = a[6]; me.shield = a[7]; me.streak = a[8]; me.fl = a[10]; continue; }
    seen.add(id);
    const e = ensureRemote(id);
    e.snaps.push({ t: m.st, x: a[1], y: a[2], z: a[3], yaw: a[4], pitch: a[5] });
    if (e.snaps.length > 12) e.snaps.shift();
    e.hp = a[6]; e.sh = a[7]; e.streak = a[8]; e.wid = a[9]; e.fl = a[10]; e.size = a[11] || 1;
  }
  for (const id of [...remotes.keys()]) if (!seen.has(id)) removeRemote(id, true);
  if (m.bb) { bossInfo.on = true; bossInfo.id = m.bb[0]; bossInfo.hp = m.bb[1]; bossInfo.max = m.bb[2]; bossInfo.sh = m.bb[3]; bossInfo.aw = m.bb[4] | 0; } else bossInfo.on = false;
  const gseen = new Set();
  for (const g of m.gs) {
    gseen.add(g[0]);
    let gm = grenadeMeshes.get(g[0]);
    if (!gm) { gm = g[4] === 4 ? domainMesh() : g[4] >= 5 ? orbMesh(g[4]) : g[4] >= 2 ? bombMesh(g[4]) : new THREE.Mesh(g[4] ? windGeo : grenadeGeo, g[4] ? windMat : grenadeMat); scene.add(gm); grenadeMeshes.set(g[0], gm); }
    if (g[4] === 4) gm.userData.owner = g[5];
    if (g[4] >= 5) spawnBurst(g[1], g[2], g[3], g[4] === 7 ? [0xb36bff, 0xff5ec8] : g[4] === 6 ? [0xff3b4d, 0xff9a5e] : [0x4db8ff, 0x9ad8ff], g[4] === 7 ? 3 : 1, 0.8, g[4] === 7 ? 0.35 : 0.16);
    if (g[4] === 2 || g[4] === 3) { // bombs: point along the fall and leave a smoke trail
      const dx = g[1] - gm.position.x, dy = g[2] - gm.position.y, dz = g[3] - gm.position.z;
      if (dx * dx + dy * dy + dz * dz > 1e-4) gm.lookAt(g[1] + dx, g[2] + dy, g[3] + dz);
      spawnBurst(g[1], g[2], g[3], g[4] === 3 ? [0xff9a1f, 0xffd23f, 0x888888] : [0xbbbbbb, 0x888888, 0xffb347], g[4] === 3 ? 3 : 1, 0.6, g[4] === 3 ? 0.5 : 0.12);
    }
    gm.position.set(g[1], g[2], g[3]);
  }
  for (const [id, gm] of grenadeMeshes) if (!gseen.has(id)) { scene.remove(gm); grenadeMeshes.delete(id); }
}
function onSpawn(m) {
  endGlide(); ug = false; me.pit = false; flying = false; stunT = 0; me.x = m.x; me.y = m.y; me.z = m.z; me.vx = me.vy = me.vz = 0; me.onGround = true;
  me.yaw = m.yaw; me.pitch = 0; recoilP = recoilY = 0;
  me.alive = true; me.hp = MAX_HP; me.shield = 0; me.streak = 0; me.fl = 0; bossLeap = 0; bossAnimSelf = null;
  protUntil = performance.now() + m.prot;
  slot = 'p';
  ammo.p = WEAPONS[activeLoadout.p].mag; ammo.s = WEAPONS[activeLoadout.s].mag;
  reloading = false; switchT = 0.3; fireCd = 0.2; ads = false; adsT = 0; mouseDown = false; firedClick = false;
  itemEnd[0] = itemEnd[1] = 0; radarUntil = 0;
  setViewGun(activeLoadout.p);
  $('lobby').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('deathInfo').textContent = '';
  buildItemHud();
  if (document.pointerLockElement !== canvas) {
    try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch {}
    $('pausehint').classList.remove('hidden');
  }
}
function onDied(m) {
  me.alive = false; mouseDown = false; ads = false;
  respawnAt = m.respawnAt;
  save.stats.deaths++; persist();
  sfx.hurt();
  deathText = m.self ? 'You blew yourself up!' : 'Eliminated by ' + m.byName + (m.hp ? ' (' + m.hp + ' HP left)' : '') + (m.lost >= 3 ? ' — streak of ' + m.lost + ' lost' : '');
  goLobbyState();
}
function goLobbyState() {
  me.alive = false; mouseDown = false;
  if (document.pointerLockElement) document.exitPointerLock();
  $('hud').classList.add('hidden');
  if (started) $('lobby').classList.remove('hidden');
  $('deathInfo').textContent = deathText; deathText = '';
  $('scope').style.display = 'none';
  renderAll();
}
function onRoundEnd(m) {
  lastResult = m;
  if (m.bonus) { save.coins += m.bonus; persist(); }
  if (m.kills > save.stats.kills) { /* noop */ }
  save.stats.kills += m.kills; save.stats.best = Math.max(save.stats.best, m.best); persist();
  respawnAt = m.endsAt;
  if (me.alive) { me.alive = false; goLobbyState(); }
  renderLastResult(); renderAll();
}
function onHit(m) {
  const hm = $('hitmarker');
  hm.className = 'show' + (m.k ? ' kill' : m.hs ? ' hs' : '');
  clearTimeout(hm._t); hm._t = setTimeout(() => { hm.className = ''; }, 90);
  const d = document.createElement('div');
  d.className = 'dn' + (m.hs ? ' hs' : '');
  d.textContent = m.d;
  d.style.left = (Math.random() * 60 + 14) + 'px'; d.style.top = (Math.random() * 30 - 40) + 'px';
  $('dmgnums').appendChild(d); setTimeout(() => d.remove(), 800);
  if (m.k) sfx.kill(); else sfx.hit(!!m.hs);
}
function onHurt(m) {
  const v = $('vignette'); v.classList.add('on'); setTimeout(() => v.classList.remove('on'), 60);
  sfx.hurt(); shake = Math.max(shake, 0.15);
  const dx = m.x - me.x, dz = m.z - me.z;
  const fwd = -Math.sin(me.yaw) * dx - Math.cos(me.yaw) * dz;
  const right = Math.cos(me.yaw) * dx - Math.sin(me.yaw) * dz;
  const ang = Math.atan2(right, fwd);
  const i = document.createElement('i');
  i.style.transform = 'rotate(' + ang + 'rad)'; i.style.transformOrigin = '18px 130px'; i.style.opacity = 1;
  $('hurtdir').appendChild(i);
  requestAnimationFrame(() => { i.style.opacity = 0; });
  setTimeout(() => i.remove(), 700);
}
function onKillFeed(m) {
  const feed = $('killfeed');
  const d = document.createElement('div');
  const wname = m.w === 'grenade' ? '💣' : m.w === 'spear' ? '🔱 Spear' : m.w === 'mace' ? '🔨 Mace' : m.w === 'wind' ? '🌀 Wind' : m.w === 'sword' ? '⛏️ Dig Sword' : m.w === 'void' ? '🔮 Ojog' : m.w === 'golem' ? '⚡ Storm Golem' : m.w === 'bomb' ? '✈️ Bomb' : m.w === 'nuke' ? '☢️ Nuke' : (WEAPONS[m.w] ? WEAPONS[m.w].name : '');
  d.textContent = m.self ? m.vn + ' blew themselves up' : m.kn + '  [' + wname + ']' + (m.hs ? ' 🎯' : '') + '  ' + m.vn + (m.ks >= 3 ? '   🔥' + m.ks : '');
  if (m.k === myId || m.v === myId) d.className = 'me';
  feed.appendChild(d);
  while (feed.children.length > 6) feed.removeChild(feed.firstChild);
  setTimeout(() => d.remove(), 6000);
  if (!m.self && m.ks >= 5 && m.ks % 5 === 0 && m.k !== myId) {
    const a = document.createElement('div'); a.textContent = '🔥 ' + m.kn + ' is on a ' + m.ks + ' killstreak!'; a.className = 'me';
    feed.appendChild(a); setTimeout(() => a.remove(), 6000);
  }
}
function onReward(m) {
  save.coins += m.c; persist();
  sfx.coin();
  notice('+' + m.c + ' 🪙  ' + m.p.map((x) => x[0]).join(' · '), '#ffd23f');
  $('hCoins').textContent = save.coins;
}
function onFx(m) {
  const e = remotes.get(m.id);
  let sx = m.o[0], sy = m.o[1], sz = m.o[2];
  const w = m.w === 'chud' ? CHUD_GUN : WEAPONS[m.w];
  const first = m.e[0];
  if (first) { const dx = first[0] - sx, dy = first[1] - sy, dz = first[2] - sz, l = Math.hypot(dx, dy, dz) || 1; sx += dx / l * 0.7; sy += dy / l * 0.7 - 0.25; sz += dz / l * 0.7; }
  for (const p of m.e) {
    if (m.w === 'chud') spawnChud(sx, sy, sz, p[0], p[1], p[2]); else spawnTracer(sx, sy, sz, p[0], p[1], p[2]);
    if (p[3]) spawnBurst(p[0], p[1], p[2], [0xc4281c, 0xff6b5a], 4, 4, 0.14);
    else spawnBurst(p[0], p[1], p[2], [0xdddddd, 0x999999], 3, 4, 0.1);
  }
  const dist = Math.hypot(m.o[0] - me.x, m.o[2] - me.z);
  if (w && dist < 90) sfx.shot(w.kind, clamp(1 - dist / 90, 0.05, 0.7));
}

// ------------------------------------------------------------------ CHUD cannon : one tap, giant sign
function setChud(on) { chudOn = on; save.chudOn = on; persist(); if (on) { ads = false; reloading = false; } }
let chudTex = null; const chudSigns = [];
function spawnChud(sx, sy, sz, ex, ey, ez) {
  if (!chudTex) {
    const c = document.createElement('canvas'); c.width = 640; c.height = 240;
    const x = c.getContext('2d'); x.font = '900 190px Impact, "Arial Black", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineJoin = 'round'; x.lineWidth = 26; x.strokeStyle = '#000'; x.strokeText('CHUD', 320, 125);
    x.fillStyle = '#ff2b2b'; x.fillText('CHUD', 320, 125);
    chudTex = new THREE.CanvasTexture(c); chudTex.colorSpace = THREE.SRGBColorSpace;
  }
  const g = new THREE.Group();
  const geo = new THREE.PlaneGeometry(8, 3), mat = new THREE.MeshBasicMaterial({ map: chudTex, transparent: true, alphaTest: 0.05 });
  g.add(new THREE.Mesh(geo, mat));
  const dx = ex - sx, dy = ey - sy, dz = ez - sz, d = Math.hypot(dx, dy, dz) || 1;
  g.position.set(sx + dx / d * 4, sy + dy / d * 4, sz + dz / d * 4);
  g.lookAt(ex, ey, ez); scene.add(g);
  chudSigns.push({ g, v: [dx / d * 85, dy / d * 85, dz / d * 85], life: Math.max(0.05, (d - 4) / 85) });
}
function updateChud(dt) {
  for (let i = chudSigns.length - 1; i >= 0; i--) {
    const c = chudSigns[i]; c.life -= dt;
    c.g.position.x += c.v[0] * dt; c.g.position.y += c.v[1] * dt; c.g.position.z += c.v[2] * dt;
    c.g.lookAt(camera.position); // always faces whoever is looking, so everyone reads it the right way round
    if (c.life <= 0) { scene.remove(c.g); chudSigns.splice(i, 1); }
  }
}

// ------------------------------------------------------------------ elytra : Space in the air = glide, F = infinite fireworks
const flashEl = (() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:15'; document.body.appendChild(d); return d; })();
const nukeBalls = [];
function updateNukeBalls(dt) {
  for (let i = nukeBalls.length - 1; i >= 0; i--) {
    const n = nukeBalls[i]; n.t += dt; const k = Math.min(1, n.t / 2.5);
    if (n.stem) { n.ball.scale.set(6 + k * 8, 10 + k * 70, 6 + k * 8); n.ball.position.y = n.y0 + n.ball.scale.y / 2; }
    else { const r = 6 + k * 70; n.ball.scale.set(r, r * 0.8, r); n.ball.position.y += dt * 12; }
    n.ball.material.opacity = Math.max(0, (n.stem ? 0.85 : 0.9) * (1 - Math.max(0, n.t - 1.5) / 2.5));
    if (n.t > 4) { scene.remove(n.ball); nukeBalls.splice(i, 1); }
  }
}
let digOn = false, ug = false, digPing = 0, swordCd = 0, dashCd = 0, digHud = null, digTrailT = 0;
const mounds = [], digRing = new THREE.Group(), digHump = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.7, 1.5), lambert(0x6b4a2b));
{ const ringM = new THREE.Mesh(new THREE.RingGeometry(6.5, 7, 56), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })); ringM.rotation.x = -Math.PI / 2;
  const fill = new THREE.Mesh(new THREE.CircleGeometry(6.5, 48), new THREE.MeshBasicMaterial({ color: 0x8a5a2b, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false })); fill.rotation.x = -Math.PI / 2;
  digRing.add(ringM, fill); digRing.position.y = 0.08; digRing.visible = false; digHump.visible = false; scene.add(digRing, digHump); }
const dirtCols = [0x6b4a2b, 0x7a5533, 0x5a3d22, 0x8a6a3f];
function burstDirt(x, z, n) { spawnBurst(x, 0.3, z, dirtCols, n, 4, 0.2); }
function addMound(x, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.9 + Math.random() * 0.4, 0.3 + Math.random() * 0.2, 0.9 + Math.random() * 0.4), lambert(dirtCols[(Math.random() * 4) | 0]));
  m.position.set(x + (Math.random() - 0.5) * 0.5, 0.15, z + (Math.random() - 0.5) * 0.5); m.rotation.y = Math.random() * 3; scene.add(m); mounds.push({ m, t: 0 });
}
function updateDigFx(dt) {
  for (let i = mounds.length - 1; i >= 0; i--) { const o = mounds[i]; o.t += dt; if (o.t > 2.6) { scene.remove(o.m); mounds.splice(i, 1); } else if (o.t > 1.8) o.m.scale.setScalar(Math.max(0.01, 1 - (o.t - 1.8) / 0.8)); }
  swordCd -= dt; dashCd -= dt;
  const self = ug && me.alive;
  digRing.visible = self; digHump.visible = self;
  if (self) { digRing.position.set(me.x, 0.08, me.z); digRing.rotation.y += dt * 0.5; digHump.position.set(me.x, 0.3, me.z); digTrailT -= dt; if (digTrailT <= 0 && Math.hypot(me.vx, me.vz) > 1) { digTrailT = 0.07; addMound(me.x, me.z); } }
  if (digOn && digHud) digHud.textContent = '⛏️ V ' + (ug ? 'SURFACE & PULL' : 'DIG') + '   ·   F DASH' + (dashCd > 0 ? ' …' : '') + '   ·   CLICK SLASH (100)';
  if (digOn && me.alive && locked && !ug && mouseDown && swordCd <= 0 && phase === 'active') doSword();
}
function digMarker(e, on, x, z, dt) {
  if (!e.dRing) { e.dRing = digRing.clone(); e.dHump = digHump.clone(); e.dRing.visible = e.dHump.visible = false; scene.add(e.dRing, e.dHump); e.dTrail = 0; }
  e.dRing.visible = e.dHump.visible = on;
  if (on) { e.dRing.position.set(x, 0.08, z); e.dRing.rotation.y += dt * 0.5; e.dHump.position.set(x, 0.3, z); e.dTrail -= dt; if (e.dTrail <= 0) { e.dTrail = 0.09; addMound(x, z); } }
}
function setDig(on) {
  digOn = on; save.digOn = on; persist();
  if (on) { endGlide(); crouching = false; me.h = 0; crouchK = 0; mouseDown = false; ads = false; }
  else ug = false;
  if (!digHud) { digHud = document.createElement('div'); digHud.style.cssText = 'position:fixed;left:50%;bottom:70px;transform:translateX(-50%);padding:6px 14px;background:rgba(0,0,0,.55);color:#fff;font:700 15px system-ui,sans-serif;border-radius:8px;z-index:20;display:none;letter-spacing:.5px'; document.body.appendChild(digHud); }
  digHud.style.display = on ? 'block' : 'none';
}
function requestDig() { if (!digOn || !me.alive || !locked || phase !== 'active' || me.pit) return; if (ug && embedded(me.x, 0, me.z, MAP.boxes, 0.1, 0)) { notice('No room to surface here', '#ffd23f'); sfx.deny(); return; } send({ t: 'dig' }); }
function doDigDash() {
  if (!digOn || !me.alive || !locked || dashCd > 0) return;
  dashCd = 1.2; viewBasis(); const hl = Math.hypot(_f.x, _f.z) || 1; dashDir = [_f.x / hl, _f.z / hl]; dashT = 0.3; kick = 0.3; sfx.firework && sfx.firework();
}
function doSword() { swordCd = 0.28; if (swingT <= 0) swingT = 0.001; else if (swingT > 0.2) swingT = 0.001; viewBasis(); send({ t: 'sword', d: [r3(_f.x), r3(_f.y), r3(_f.z)] }); swingT = 0.001; sfx.click(); }
function ugStep(dt) { // moving through the dirt: no walls, just the arena edge
  const fw = locked ? (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) : 0, st = locked ? (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) : 0;
  let vx, vz;
  if (dashT > 0) { dashT -= dt; vx = dashDir[0] * 17; vz = dashDir[1] * 17; }
  else { let wx = -Math.sin(me.yaw) * fw + Math.cos(me.yaw) * st, wz = -Math.cos(me.yaw) * fw - Math.sin(me.yaw) * st; const l = Math.hypot(wx, wz); if (l > 1) { wx /= l; wz /= l; } vx = wx * 9; vz = wz * 9; }
  me.vx = vx; me.vz = vz; me.vy = 0; me.x += vx * dt; me.z += vz * dt; me.y = -2.5; me.onGround = false;
}
let mySize = Math.min(5, Math.max(0.05, Number(save.size) || 1));
function setSize(v) {
  if (bossOn) { notice('The Storm Golem has a fixed size', '#ffd23f'); return; }
  if (!(v >= 0.05 && v <= 5)) { notice('/size needs a number from 0.05 to 5 (1 = normal)', '#ffd23f'); return; }
  if (v > mySize && me.alive && embedded(me.x, me.y, me.z, MAP.boxes, 0.05, P.H * v)) { notice('No room to grow here', '#ffd23f'); sfx.deny(); return; }
  mySize = Math.round(v * 100) / 100; save.size = mySize; persist(); notice('Size set to ' + mySize + (mySize === 1 ? ' (normal)' : ''), '#7CFC9A');
}
let cmdBox = null;
function openCmd() {
  if (!cmdBox) {
    cmdBox = document.createElement('input'); cmdBox.type = 'text'; cmdBox.maxLength = 40; cmdBox.autocomplete = 'off';
    cmdBox.style.cssText = 'position:fixed;left:50%;bottom:120px;transform:translateX(-50%);width:320px;padding:8px 12px;font:700 16px system-ui,sans-serif;background:rgba(0,0,0,.8);color:#fff;border:2px solid #7CFC9A;border-radius:8px;z-index:80;display:none;outline:none';
    document.body.appendChild(cmdBox);
    cmdBox.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.code === 'Escape') { cmdBox.style.display = 'none'; cmdBox.blur(); }
      else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
        const t = cmdBox.value.trim(); cmdBox.style.display = 'none'; cmdBox.blur(); cmdBox.value = '';
        const mm = /^\/size\s+(-?[0-9]*\.?[0-9]+)$/i.exec(t);
        if (mm) setSize(parseFloat(mm[1])); else if (/^\/size/i.test(t)) notice('Use /size 0.8 (0.05 to 5, 1 = normal)', '#ffd23f');
        try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch {}
      }
    });
  }
  keys.KeyW = keys.KeyA = keys.KeyS = keys.KeyD = false; mouseDown = false;
  if (document.pointerLockElement) document.exitPointerLock();
  cmdBox.style.display = 'block'; cmdBox.value = '/size '; cmdBox.focus();
}
let voteOpts = null, voteC = [0, 0, 0], myVote = -1, voteEl = null;
function renderVote() {
  if (!voteEl) {
    voteEl = document.createElement('div');
    voteEl.style.cssText = 'position:fixed;left:50%;top:92px;transform:translateX(-50%);z-index:60;display:none;text-align:center;font:700 14px system-ui,sans-serif;color:#fff;background:rgba(0,0,0,.72);padding:10px 14px;border-radius:12px;pointer-events:auto';
    document.body.appendChild(voteEl);
    setInterval(() => { const t = document.getElementById('voteT'); if (t) t.textContent = Math.max(0, Math.ceil((phaseEnds - Date.now()) / 1000)) + 's'; }, 400);
  }
  const show = !!voteOpts && phase === 'break';
  voteEl.style.display = show ? 'block' : 'none';
  if (!show) { if (phase === 'active') voteOpts = null; return; }
  voteEl.innerHTML = '<div style="margin-bottom:8px">🗳️ VOTE NEXT MAP · <span id="voteT"></span></div>';
  const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px';
  voteOpts.forEach((o, i) => {
    const b = document.createElement('button');
    b.textContent = MAP_NAMES[o] + '  ·  ' + (voteC[i] || 0);
    b.style.cssText = 'cursor:pointer;padding:10px 14px;border-radius:8px;border:2px solid ' + (myVote === i ? '#7CFC9A' : '#666') + ';background:' + (myVote === i ? '#1f5a2e' : '#2a2f36') + ';color:#fff;font:700 14px system-ui,sans-serif';
    b.onclick = (e) => { e.stopPropagation(); myVote = i; send({ t: 'vote', i }); renderVote(); sfx.click(); };
    row.appendChild(b);
  });
  voteEl.appendChild(row);
}
let mageOn = false, flying = false, stunT = 0, blinkCd = 0, shockCd = 0, domCd = 0, mageHud = null;
const rings = []; let bushHud = null;
function addRing(x, y, z, maxR, color, dur) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); scene.add(m); rings.push({ m, t: 0, maxR, dur });
}
function domainMesh() {
  const g = new THREE.Group(), R = 13;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(R, 40, 28), new THREE.MeshBasicMaterial({ color: 0x03000a, side: THREE.DoubleSide, transparent: true, opacity: 0.93, depthWrite: false }));
  const edge = new THREE.Mesh(new THREE.SphereGeometry(R * 1.003, 24, 16), new THREE.MeshBasicMaterial({ color: 0x8a4dff, wireframe: true, transparent: true, opacity: 0.35 }));
  const stars = new THREE.BufferGeometry(), pos = new Float32Array(420 * 3);
  for (let i = 0; i < 420; i++) { const u = Math.random() * 2 - 1, a = Math.random() * 6.283, r = R * (0.25 + Math.random() * 0.74), q = Math.sqrt(1 - u * u); pos[i * 3] = Math.cos(a) * q * r; pos[i * 3 + 1] = u * r; pos[i * 3 + 2] = Math.sin(a) * q * r; }
  stars.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(stars, new THREE.PointsMaterial({ color: 0xdcc8ff, size: 2.6, sizeAttenuation: false, transparent: true, opacity: 0.9, depthWrite: false }));
  const floor = new THREE.Mesh(new THREE.CircleGeometry(R, 48), new THREE.MeshBasicMaterial({ color: 0x4a1fa8, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })); floor.rotation.x = -Math.PI / 2; floor.position.y = 0.06;
  g.add(dome, edge, pts, floor); g.userData = { dom: 1, t: 0, pts, edge, dome, floor };
  const gg = new THREE.Group(); gg.add(g); gg.userData = g.userData; gg.userData.inner = g; return gg;
}
function updateMageFx(dt) {
  for (let i = rings.length - 1; i >= 0; i--) { const o = rings[i]; o.t += dt; const k = o.t / o.dur; if (k >= 1) { scene.remove(o.m); rings.splice(i, 1); continue; } o.m.scale.setScalar(0.5 + k * o.maxR); o.m.material.opacity = 0.9 * (1 - k); }
  for (const gm of grenadeMeshes.values()) if (gm.userData && gm.userData.dom) {
    const u = gm.userData; u.t += dt; const k = Math.min(1, u.t / 0.7), e = 1 - Math.pow(1 - k, 3);
    gm.scale.setScalar(Math.max(0.02, e)); u.pts.rotation.y += dt * 0.25; u.edge.rotation.y -= dt * 0.12; u.edge.material.opacity = 0.25 + Math.sin(u.t * 3) * 0.1;
  }
  { const hid = me.alive && !ug && !bossOn && inBush(MAP, me.x, me.y, me.z); if (!bushHud) { bushHud = document.createElement('div'); bushHud.textContent = '🌿 HIDDEN'; bushHud.style.cssText = 'position:fixed;left:50%;top:150px;transform:translateX(-50%);padding:4px 12px;background:rgba(20,70,30,.7);color:#bfffc4;font:700 14px system-ui,sans-serif;border-radius:8px;z-index:20;display:none'; document.body.appendChild(bushHud); } bushHud.style.display = hid ? 'block' : 'none'; }
  blinkCd -= dt; shockCd -= dt; domCd -= dt; infCd -= dt; orbCd.b -= dt; orbCd.r -= dt; orbCd.p -= dt;
  if (mageOn && mageHud) mageHud.innerHTML = '🔮 C BLINK · F FLY' + (flying ? ' ON' : '') + ' · X SHOCK · G DOMAIN<br>T <span style="color:#4db8ff">PULL</span> · Y <span style="color:#ff6b7a">PUSH</span> · U <span style="color:#d9a6ff">PURPLE</span> · H INFINITY';
}
function setMage(on) {
  mageOn = on; save.mageOn = on; persist();
  if (!on) flying = false;
  if (!mageHud) { mageHud = document.createElement('div'); mageHud.style.cssText = 'position:fixed;left:50%;bottom:70px;transform:translateX(-50%);padding:6px 14px;text-align:center;line-height:1.5;background:rgba(30,10,60,.7);border:1px solid #b36bff;color:#fff;font:700 15px system-ui,sans-serif;border-radius:8px;z-index:20;display:none;letter-spacing:.5px'; document.body.appendChild(mageHud); }
  mageHud.style.display = on ? 'block' : 'none';
}
const orbCd = { b: 0, r: 0, p: 0 }; let infCd = 0;
function orbMesh(k) {
  const col = k === 7 ? 0xb36bff : k === 6 ? 0xff3b4d : 0x4db8ff, sc = k === 7 ? 1.4 : 0.6, g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(sc, 16, 12), new THREE.MeshBasicMaterial({ color: k === 7 ? 0xf0ddff : 0xffffff })));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(sc * 1.7, 16, 12), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.45, depthWrite: false })));
  return g;
}
function doOrb(k) { if (!mageReady() || orbCd[k] > 0) return; orbCd[k] = 0.08; viewBasis(); send({ t: 'orb', k, d: [r3(_f.x), r3(_f.y), r3(_f.z)] }); sfx.firework && sfx.firework(); }
function doInf() { if (!mageReady() || infCd > 0) return; infCd = 0.08; send({ t: 'inf' }); notice('♾️ Infinity: nothing touches you', '#6ec8ff'); }
const mageReady = () => mageOn && me.alive && locked && phase === 'active' && stunT <= 0;
function toggleFly() { if (!mageReady()) return; flying = !flying; if (flying) { me.vy = Math.max(me.vy, 4); me.onGround = false; } notice(flying ? '🕊️ Flight ON (Space up, Z/V down)' : 'Flight OFF', '#b36bff'); }
function doBlink() { if (!mageReady() || blinkCd > 0) return; blinkCd = 0.08; viewBasis(); send({ t: 'blink', d: [r3(_f.x), r3(_f.y), r3(_f.z)] }); sfx.firework && sfx.firework(); }
function doShock() { if (!mageReady() || shockCd > 0) return; shockCd = 0.08; send({ t: 'shock' }); }
function doDomain() { if (!mageReady() || domCd > 0) return; send({ t: 'domain' }); }

// ------------------------------------------------------------------ raid boss: the Storm Golem (7 moves, third person, huge health bar)
let bossOn = false, bossL = false, bossR = false, bossLeap = 0, golemSelf = null, bossAnimSelf = null, bossHudEl = null, bossBarEl = null, bossStepSp;
const bossCd = {}, bossInfo = { on: false, id: 0, hp: 0, max: 1, sh: 0, aw: 0 }, bossBeams = new Set(), bossBeamMeshes = new Map(), bossFx = [];
const BOSS_MOVES = [['slam', 'LMB', 'Slam'], ['sweep', 'RMB', 'Sweep'], ['meteor', 'Q', 'Meteors'], ['beam', 'E', 'Beam'], ['leap', 'R', 'Leap'], ['chain', 'C', 'Chain'], ['shield', 'F', 'Shield'], ['smite', 'X', 'Smite'], ['vortex', 'G', 'Vortex'], ['nova', 'Z', 'Nova'], ['storm', 'T', 'Storm'], ['lance', 'Y', 'Lances'], ['quake', 'U', 'Quake'], ['rend', 'H', 'Rend']];
const BOSS_MOVES_AW = [['slam', 'LMB', 'Slam'], ['sweep', 'RMB', 'Sweep'], ['smite', 'Q', 'Smite'], ['lance', 'E', 'Lances'], ['rend', 'R', 'Rend'], ['quake', 'C', 'Quake'], ['shield', 'F', 'Shield'], ['storm', 'X', 'Storm'], ['vortex', 'G', 'Vortex'], ['nova', 'Z', 'Nova']];
let bossVar = '';
const BOSS_AWAKE_ONLY = new Set(['storm', 'lance', 'quake', 'rend']), bossCdMax = {}, bossLances = new Map();
function flashScreen(col, ms) { const d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;z-index:50;pointer-events:none;background:' + col + ';opacity:.85;transition:opacity ' + ms + 'ms ease-out'; document.body.appendChild(d); requestAnimationFrame(() => requestAnimationFrame(() => { d.style.opacity = 0; })); setTimeout(() => d.remove(), ms + 100); }
const STORM = 0x45e8ff;
function buildBossCards() {
  bossHudEl.innerHTML = '';
  for (const [k, key, name] of (bossVar === 'aw' ? BOSS_MOVES_AW : BOSS_MOVES)) {
    const c = document.createElement('div'); c.dataset.k = k; c.style.cssText = 'position:relative;width:52px;height:54px;border-radius:8px;background:rgba(10,20,35,.78);border:1px solid #45e8ff;text-align:center;overflow:hidden';
    c.innerHTML = '<div style="margin-top:6px;font-size:13px;color:#45e8ff">' + key + '</div><div style="margin-top:3px">' + name + '</div><div class="cdo" style="position:absolute;left:0;right:0;bottom:0;height:0;background:rgba(0,0,0,.62)"></div><div class="cdt" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:18px"></div>';
    bossHudEl.appendChild(c);
  }
}
function ensureBossUi() {
  if (bossHudEl) return;
  bossHudEl = document.createElement('div'); bossHudEl.style.cssText = 'position:fixed;left:50%;bottom:112px;transform:translateX(-50%);display:none;gap:6px;z-index:20;font:700 11px system-ui,sans-serif;color:#dff8ff';
  buildBossCards();
  document.body.appendChild(bossHudEl);
  bossBarEl = document.createElement('div'); bossBarEl.style.cssText = 'position:fixed;left:50%;top:128px;transform:translateX(-50%);width:min(620px,70vw);display:none;z-index:19;text-align:center;font:800 13px system-ui,sans-serif;color:#dff8ff;letter-spacing:.12em;text-shadow:0 0 6px #000';
  bossBarEl.innerHTML = '<div class="bn" style="margin-bottom:3px"></div><div style="position:relative;height:20px;border:2px solid #0b1626;border-radius:6px;background:#0b1626;overflow:hidden;box-shadow:0 0 14px rgba(69,232,255,.5)"><div class="bk" style="position:absolute;left:50%;top:0;bottom:0;width:2px;background:rgba(255,255,255,.55);z-index:2"></div><div class="bf" style="height:100%;width:100%;background:linear-gradient(90deg,#1aa8d8,#45e8ff);transition:width .15s"></div></div><div class="bt" style="margin-top:2px;font-size:11px;opacity:.85"></div>';
  document.body.appendChild(bossBarEl);
}
function setBoss(on, variant) {
  if (on) { const nv = variant || ''; if (nv !== bossVar) { bossVar = nv; if (bossHudEl) buildBossCards(); } }
  bossOn = on; save.bossOn = on; persist(); ensureBossUi(); bossHudEl.style.display = on ? 'flex' : 'none'; $('ammo').style.display = on ? 'none' : ''; $('items').style.display = on ? 'none' : '';
  if (on) {
    mySize = BOSS.SIZE; ads = false; reloading = false; flying = false; bossL = bossR = false;
    if (!golemSelf) { golemSelf = makeGolem(); golemSelf.group.traverse((o) => { if (o.isMesh) o.castShadow = true; }); scene.add(golemSelf.group); }
    for (const k in BOSS.CD) bossCd[k] = 0;
  } else { mySize = Math.min(5, Math.max(0.05, Number(save.size) || 1)); bossLeap = 0; bossL = bossR = false; if (golemSelf) { scene.remove(golemSelf.group); golemSelf = null; } bossBeams.delete(myId); }
}
function doBoss(a) {
  if (!bossOn || !me.alive || !locked || phase !== 'active' || stunT > 0 || (bossCd[a] || 0) > 0) return;
  if (BOSS_AWAKE_ONLY.has(a) && !(me.fl & 16384)) { notice('Unlocks when the golem awakens (50% HP)', '#ffd23f'); return; }
  bossCd[a] = bossCdMax[a] = BOSS.CD[a] * (me.fl & 16384 ? 0.7 : 1); send({ t: 'boss', a });
  if (a === 'leap') { me.vy = 19; me.vx = -Math.sin(me.yaw) * 13; me.vz = -Math.cos(me.yaw) * 13; me.onGround = false; kbT = 1.4; bossLeap = 0.001; }
}
function boltFx(pts) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = 9, g = new THREE.Group(); let px = a[0], py = a[1], pz = a[2];
    for (let j = 1; j <= n; j++) {
      const f = j / n, j2 = j === n ? 0 : 0.7, x = a[0] + (b[0] - a[0]) * f + (Math.random() - 0.5) * j2, y = a[1] + (b[1] - a[1]) * f + (Math.random() - 0.5) * j2, z = a[2] + (b[2] - a[2]) * f + (Math.random() - 0.5) * j2;
      const len = Math.hypot(x - px, y - py, z - pz) || 0.01, seg = new THREE.Mesh(BOXGEO, new THREE.MeshBasicMaterial({ color: j % 2 ? 0xffffff : STORM, transparent: true, opacity: 1 }));
      seg.scale.set(0.16, 0.16, len); seg.position.set((x + px) / 2, (y + py) / 2, (z + pz) / 2); seg.lookAt(x, y, z); g.add(seg); px = x; py = y; pz = z;
    }
    scene.add(g); bossFx.push({ m: g, t: 0, life: 0.4, kind: 'fade' });
    spawnBurst(b[0], b[1], b[2], [STORM, 0xffffff], 10, 6, 0.18);
  }
}
function onBossFx(m) {
  const own = m.id === myId, e = own ? null : remotes.get(m.id);
  const near = (x, z, r, amt) => { const d = Math.hypot(x - me.x, z - me.z); if (d < r) shake = Math.max(shake, amt * (1 - d / r)); };
  switch (m.k) {
    case 'slam': case 'sweep': case 'meteor': case 'beam': case 'leap': case 'chain': case 'shield': case 'smite': case 'vortex': case 'nova': case 'storm': case 'lance': case 'quake': case 'rend': { const a = { k: m.k, t0: time }; if (own) bossAnimSelf = a; else if (e) e.banim = a; if (m.k === 'shield') sfx.firework && sfx.firework(); break; }
    case 'slamhit': addRing(m.x, m.y + 0.2, m.z, 18, STORM, 0.75); addRing(m.x, m.y + 0.5, m.z, 9, 0xffffff, 0.5); spawnBurst(m.x, m.y + 0.5, m.z, [0x7a8aa8, STORM, 0xffffff], 30, 10, 0.3); sfx.boom(); near(m.x, m.z, 45, 0.9); break;
    case 'sweephit': {
      const g = new THREE.Group(); g.position.set(m.x, m.y + 0.4, m.z); g.rotation.y = m.yaw + Math.PI / 2;
      const arc = new THREE.Mesh(new THREE.CircleGeometry(14, 28, -1.22, 2.44), new THREE.MeshBasicMaterial({ color: STORM, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })); arc.rotation.x = -Math.PI / 2; g.add(arc);
      scene.add(g); bossFx.push({ m: g, t: 0, life: 0.35, kind: 'fade', grow: 0.25 }); sfx.boom(); near(m.x, m.z, 35, 0.5); break;
    }
    case 'mt': {
      const g = new THREE.Group(); g.position.set(m.x, m.y + 0.12, m.z);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40), new THREE.MeshBasicMaterial({ color: 0xff6a3d, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.scale.setScalar(6.5); g.add(ring);
      const dot = new THREE.Mesh(new THREE.CircleGeometry(1, 28), new THREE.MeshBasicMaterial({ color: 0xff6a3d, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false })); dot.rotation.x = -Math.PI / 2; dot.scale.setScalar(6.5); g.add(dot);
      const rock = new THREE.Group(); rock.add(new THREE.Mesh(BOXGEO, lambert(0x2a3246))); rock.children[0].scale.set(2.6, 2.6, 2.6); const gl = new THREE.Mesh(BOXGEO, new THREE.MeshBasicMaterial({ color: STORM })); gl.scale.set(1.5, 1.5, 1.5); rock.add(gl); g.add(rock);
      scene.add(g); bossFx.push({ m: g, rock, ring, t: 0, d: m.d, life: m.d + 2.5, kind: 'meteor', x: m.x, z: m.z }); break;
    }
    case 'mthit': {
      for (let i = bossFx.length - 1; i >= 0; i--) { const f = bossFx[i]; if (f.kind === 'meteor' && Math.abs(f.x - m.x) < 0.2 && Math.abs(f.z - m.z) < 0.2) { scene.remove(f.m); bossFx.splice(i, 1); break; } }
      addRing(m.x, m.y + 0.2, m.z, 6.5, 0xff9a3d, 0.5); addRing(m.x, m.y + 0.4, m.z, 3.5, 0xffffff, 0.35); spawnBurst(m.x, m.y + 1, m.z, [STORM, 0xffffff, 0x7a8aa8, 0xff9a3d], 26, 10, 0.3); sfx.boom(); near(m.x, m.z, 50, 0.8); break;
    }
    case 'beamon': bossBeams.add(m.id); sfx.boom(); break;
    case 'beamoff': { bossBeams.delete(m.id); const b = bossBeamMeshes.get(m.id); if (b) b.visible = false; break; }
    case 'stomp': addRing(m.x, m.y + 0.2, m.z, 17, STORM, 0.7); addRing(m.x, m.y + 0.5, m.z, 10, 0xffffff, 0.5); addRing(m.x, m.y + 0.8, m.z, 5, 0xb36bff, 0.4); spawnBurst(m.x, m.y + 0.6, m.z, [0x7a8aa8, STORM, 0xffffff], 40, 12, 0.34); sfx.boom(); near(m.x, m.z, 65, 1.2); break;
    case 'shieldburst': addRing(m.x, m.y + 0.3, m.z, 9, 0xffffff, 0.6); addRing(m.x, m.y + 1.5, m.z, 6, 0x9aa8ff, 0.5); spawnBurst(m.x, m.y + 3, m.z, [0xffffff, 0x9aa8ff, STORM], 36, 9, 0.3); near(m.x, m.z, 30, 0.7); break;
    case 'smite': { const g = new THREE.Group(); g.position.set(m.x, m.y + 0.12, m.z); const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 36), new THREE.MeshBasicMaterial({ color: 0x9ff3ff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.scale.setScalar(4); g.add(ring); scene.add(g); bossFx.push({ m: g, t: 0, life: m.d, kind: 'fade' }); break; }
    case 'smitehit': { const g = new THREE.Group(); const col = new THREE.Mesh(BOXGEO, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 })); col.scale.set(1.4, 90, 1.4); col.position.set(m.x, m.y + 45, m.z); const col2 = new THREE.Mesh(BOXGEO, new THREE.MeshBasicMaterial({ color: STORM, transparent: true, opacity: 0.5 })); col2.scale.set(4, 90, 4); col2.position.copy(col.position); g.add(col, col2); scene.add(g); bossFx.push({ m: g, t: 0, life: 0.45, kind: 'fade' }); addRing(m.x, m.y + 0.2, m.z, 5, 0x9ff3ff, 0.5); spawnBurst(m.x, m.y + 1, m.z, [0xffffff, STORM, 0x9ff3ff], 30, 11, 0.3); sfx.boom(); near(m.x, m.z, 40, 0.8); break; }
    case 'vortexon': for (let i = 0; i < 5; i++) addRing(m.x, m.y + 0.3 + i * 0.4, m.z, 26 - i * 4, 0xb36bff, 2.0 + i * 0.1); spawnBurst(m.x, m.y + 2, m.z, [0xb36bff, STORM], 30, 6, 0.4); near(m.x, m.z, 40, 0.5); break;
    case 'vortexblast': addRing(m.x, m.y + 0.2, m.z, 26, 0xb36bff, 0.8); addRing(m.x, m.y + 0.5, m.z, 13, 0xffffff, 0.6); spawnBurst(m.x, m.y + 2, m.z, [0xb36bff, STORM, 0xffffff], 60, 16, 0.4); sfx.boom(); near(m.x, m.z, 70, 1.5); break;
    case 'novahit': { for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; boltFx([[m.x, m.y + 3, m.z], [m.x + Math.cos(a) * 32, m.y + 2, m.z + Math.sin(a) * 32]]); } addRing(m.x, m.y + 0.3, m.z, 34, STORM, 0.8); addRing(m.x, m.y + 1, m.z, 20, 0xffffff, 0.6); sfx.boom(); near(m.x, m.z, 80, 1.4); break; }
    case 'awaken': {
      flashScreen('rgba(200,245,255,.6)', 700); showBanner('THE GOLEM AWAKENS', 'it is far stronger now'); sfx.boom(); setTimeout(() => sfx.boom(), 250); setTimeout(() => sfx.boom(), 600);
      for (let i = 0; i < 6; i++) { const k = i; setTimeout(() => { addRing(m.x, m.y + 0.2 + k * 0.5, m.z, 12 + k * 6, k % 2 ? 0xffffff : 0xb36bff, 0.9); spawnBurst(m.x, m.y + 3, m.z, [0xffffff, 0xb36bff, 0xffffff], 30, 14, 0.35); }, k * 180); }
      const g = new THREE.Mesh(BOXGEO, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 })); g.scale.set(3, 160, 3); g.position.set(m.x, m.y + 80, m.z); scene.add(g); bossFx.push({ m: g, t: 0, life: 1.4, kind: 'fade' });
      const g2 = new THREE.Mesh(BOXGEO, new THREE.MeshBasicMaterial({ color: 0xb36bff, transparent: true, opacity: 0.5 })); g2.scale.set(6, 160, 6); g2.position.copy(g.position); scene.add(g2); bossFx.push({ m: g2, t: 0, life: 1.8, kind: 'fade' });
      const a = { k: 'awaken', t0: time }; if (m.id === myId) bossAnimSelf = a; else { const e = remotes.get(m.id); if (e) e.banim = a; }
      shake = Math.max(shake, 2.2); break;
    }
    case 'lanceon': { const old = bossLances.get(m.id); if (old) scene.remove(old.g); const g = new THREE.Group(), parts = [[], [], [], []]; scene.add(g); bossLances.set(m.id, { g, parts, t0: time + m.d, a0: m.a0, w: m.w, dur: m.dur }); sfx.boom(); break; }
    case 'quake': {
      shake = Math.max(shake, 0.8); flashScreen('rgba(120,230,255,.18)', 300);
      for (let d = 0; d < 8; d++) for (let i = 0; i < 7; i++) {
        const th = m.yaw + d * Math.PI / 4, r = 5 + i * 4.5, x = m.x - Math.sin(th) * r, z = m.z - Math.cos(th) * r;
        setTimeout(() => {
          for (let k = 0; k < 3; k++) { const sp = new THREE.Mesh(BOXGEO, k ? lambert(0x6a80ae) : new THREE.MeshBasicMaterial({ color: STORM, transparent: true, opacity: 0.9 })); const s = k ? 1.6 : 1.1; sp.scale.set(s, 2.5 + k * 1.6 + Math.random() * 2, s); sp.position.set(x + (k ? (Math.random() - 0.5) * 2 : 0), m.y + 1.5 + k * 0.8, z + (k ? (Math.random() - 0.5) * 2 : 0)); sp.rotation.y = Math.random() * 3; scene.add(sp); bossFx.push({ m: sp, t: 0, life: 0.5, kind: 'fade' }); }
          spawnBurst(x, m.y + 1, z, [0x7a8aa8, STORM, 0xffffff], 8, 9, 0.28); if (i % 2 === 0) addRing(x, m.y + 0.2, z, 4.2, 0xffffff, 0.35); near(x, z, 40, 0.25);
        }, i * 130);
      }
      sfx.boom(); break;
    }
    case 'rendout': for (let i = 0; i < 3; i++) addRing(m.x, m.y + 0.3 + i * 1.5, m.z, 5, 0xb36bff, 0.5); spawnBurst(m.x, m.y + 3, m.z, [0xb36bff, 0xffffff], 40, 12, 0.3); break;
    case 'rendin': addRing(m.x, m.y + 0.3, m.z, 10, 0xffffff, 0.5); spawnBurst(m.x, m.y + 3, m.z, [0xffffff, 0xb36bff, 0xffffff], 40, 12, 0.3); near(m.x, m.z, 50, 0.9); sfx.boom(); if (m.id === myId) flashScreen('rgba(194,123,255,.45)', 350); break;
    case 'rendhit': addRing(m.x, m.y + 0.2, m.z, 26, 0xffffff, 0.8); addRing(m.x, m.y + 0.5, m.z, 13, 0xffffff, 0.6); spawnBurst(m.x, m.y + 1, m.z, [0xffffff, 0xb36bff, 0xffffff], 70, 17, 0.38); sfx.boom(); near(m.x, m.z, 70, 1.6); break;
    case 'chainhit': boltFx(m.pts); sfx.boom(); break;
  }
}
function updateBossFx(dt) {
  ensureBossUi();
  for (const k in bossCd) bossCd[k] -= dt;
  if (bossOn) {
    for (const c of bossHudEl.children) {
      const k = c.dataset.k, cd = Math.max(0, bossCd[k] || 0), on = k === 'shield' && me.fl & 8192;
      c.firstChild.nextSibling.nextSibling.style.height = (cd > 0 ? cd / (bossCdMax[k] || BOSS.CD[k]) * 100 : 0) + '%';
      c.lastChild.textContent = cd > 0 ? Math.ceil(cd) : ''; c.style.borderColor = on ? '#ffffff' : '#45e8ff'; c.style.opacity = BOSS_AWAKE_ONLY.has(k) && !(me.fl & 16384) ? 0.35 : cd > 0 ? 0.85 : 1; if (BOSS_AWAKE_ONLY.has(k)) { if (!(me.fl & 16384)) c.lastChild.textContent = '🔒'; c.firstChild.style.color = me.fl & 16384 ? '#ffd86b' : '#45e8ff'; }
    }
    if (locked && me.alive) { if (bossL) doBoss('slam'); if (bossR) doBoss('sweep'); }
  }
  const showBar = bossInfo.on && phase === 'active' && me.alive;
  bossBarEl.style.display = showBar ? 'block' : 'none';
  if (showBar) {
    const info = roster.get(bossInfo.id), f = Math.max(0, bossInfo.hp / bossInfo.max);
    bossBarEl.querySelector('.bn').textContent = (bossInfo.aw ? '☄ AWAKENED STORM GOLEM — ' : '⚡ STORM GOLEM — ') + (info ? info.name : '') + (bossInfo.sh ? '  🛡 SHIELDED' : '');
    const bf = bossBarEl.querySelector('.bf'); bf.style.width = (f * 100) + '%'; bf.style.background = bossInfo.aw && !bossInfo.sh ? 'linear-gradient(90deg,#8a2be2,#ffd86b)' : bossInfo.sh ? 'linear-gradient(90deg,#9aa8ff,#ffffff)' : f < 0.3 ? 'linear-gradient(90deg,#8a2be2,#d36bff)' : 'linear-gradient(90deg,#1aa8d8,#45e8ff)';
    bossBarEl.querySelector('.bt').textContent = Math.ceil(bossInfo.hp) + ' / ' + bossInfo.max;
  }
  if (golemSelf) {
    const g = golemSelf.group, hs = Math.hypot(me.vx, me.vz);
    g.visible = me.alive; g.position.set(me.x, me.y, me.z); g.rotation.y = me.yaw; g.scale.setScalar(BOSS.SIZE);
    animateGolem(golemSelf, dt, time, me.onGround ? hs : 0, bossAnimSelf, bossInfo.on && bossInfo.id === myId ? bossInfo.hp / bossInfo.max : 1, !!(me.fl & 8192), !!(me.fl & 16384));
    const sp = Math.sin(golemSelf.ph); if (bossStepSp !== undefined && Math.sign(sp) !== Math.sign(bossStepSp) && hs > 2 && me.onGround) { shake = Math.max(shake, 0.2); sfx.step(); } bossStepSp = sp;
  }
  if (bossLeap > 0) { bossLeap += dt; if (me.onGround && bossLeap > 0.3) { send({ t: 'boss', a: 'land' }); bossLeap = 0; kbT = 0; me.vx = me.vz = 0; } else if (bossLeap > 4) bossLeap = 0; }
  for (const id of bossBeams) { // lightning beams: from the core along where the boss looks, stopping at walls
    let ox, oy, oz, yaw, pitch;
    if (id === myId) { ox = me.x; oy = me.y + 3.4; oz = me.z; yaw = me.yaw; pitch = me.pitch; }
    else { const e = remotes.get(id); if (!e || !e.last) continue; ox = e.last.x; oy = e.last.y + 3.4; oz = e.last.z; yaw = e.last.yaw; pitch = e.last.pitch; }
    const cp = Math.cos(pitch), dx = -Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp;
    const wl = rayWorld(MAP.boxes, ox, oy, oz, dx, dy, dz, 70), len = wl < 0 ? 70 : wl;
    let b = bossBeamMeshes.get(id);
    if (!b) { b = new THREE.Group(); const o = new THREE.Mesh(BOXGEO, new THREE.MeshBasicMaterial({ color: STORM, transparent: true, opacity: 0.45, depthWrite: false })), i = new THREE.Mesh(BOXGEO, new THREE.MeshBasicMaterial({ color: 0xffffff })); b.add(o, i); b.userData = { o, i }; scene.add(b); bossBeamMeshes.set(id, b); }
    b.visible = true; const w = 1 + Math.sin(time * 40) * 0.12; b.userData.o.scale.set(2.2 * w, 2.2 * w, len); b.userData.i.scale.set(0.8, 0.8, len);
    b.position.set(ox + dx * len / 2, oy + dy * len / 2, oz + dz * len / 2); b.lookAt(ox + dx * len, oy + dy * len, oz + dz * len);
    if (Math.random() < dt * 30) spawnBurst(ox + dx * len, oy + dy * len, oz + dz * len, [STORM, 0xffffff], 2, 5, 0.25);
    if (Math.random() < dt * 50) { const f = Math.random() * len; spawnBurst(ox + dx * f, oy + dy * f, oz + dz * f, [STORM, 0xffffff], 1, 3, 0.2); } // crackling sparks along the whole beam
  }
  for (const [id, L] of bossLances) {
    const tau = time - L.t0;
    if (tau > L.dur || !(id === myId ? bossOn : remotes.has(id))) { scene.remove(L.g); bossLances.delete(id); continue; }
    let ox, oy, oz; if (id === myId) { ox = me.x; oy = me.y + 2.4; oz = me.z; } else { const e = remotes.get(id); if (!e || !e.last) continue; ox = e.last.x; oy = e.last.y + 2.4; oz = e.last.z; }
    const th0 = L.a0 + L.w * Math.max(0, tau), live = tau >= 0;
    L.parts.forEach((p, i) => {
      const th = th0 + i * Math.PI / 2, dx = -Math.sin(th), dz = -Math.cos(th), wl = rayWorld(MAP.boxes, ox, oy, oz, dx, 0, dz, 46), len = wl < 0 ? 46 : wl, nseg = Math.floor(len / 2);
      while (p.length < 23) { const c = new THREE.Mesh(BOXGEO, new THREE.MeshBasicMaterial({ color: p.length % 2 ? 0xffffff : STORM })); scene.add(c); L.g.add(c); p.push(c); }
      p.forEach((c, k) => { c.visible = k < nseg; if (k >= nseg) return; const f = 1.5 + k * 2, s = live ? 1.5 + Math.sin(time * 30 + k) * 0.25 : 0.35; c.scale.set(s, live ? 3.2 : 0.35, s); c.position.set(ox + dx * f, oy - 1.5, oz + dz * f); c.rotation.set(time * 3 + k, time * 4 + k, 0); });
      if (live && Math.random() < dt * 60) { const f = Math.random() * len; spawnBurst(ox + dx * f, oy - 1.5, oz + dz * f, [STORM, 0xffffff], 1, 4, 0.22); }
      if (live && Math.random() < dt * 10) spawnBurst(ox + dx * len, oy - 1.4, oz + dz * len, [STORM, 0xffffff], 3, 7, 0.3);
    });
    if (live) shake = Math.max(shake, 0.08);
  }
  for (const [id, e] of remotes) if ((e.fl & 4096) && (e.fl & 16384) && e.last && Math.random() < dt * 20) spawnBurst(e.last.x + (Math.random() - 0.5) * 5, e.last.y + Math.random() * 6, e.last.z + (Math.random() - 0.5) * 5, [0xffffff, 0xb36bff], 1, 1.5, 0.18);
  if (bossOn && (me.fl & 16384) && Math.random() < dt * 20) spawnBurst(me.x + (Math.random() - 0.5) * 5, me.y + Math.random() * 6, me.z + (Math.random() - 0.5) * 5, [0xffffff, 0xb36bff], 1, 1.5, 0.18);
  for (let i = bossFx.length - 1; i >= 0; i--) {
    const f = bossFx[i]; f.t += dt;
    if (f.t >= f.life) { scene.remove(f.m); bossFx.splice(i, 1); continue; }
    if (f.kind === 'fade') { const k = f.t / f.life; f.m.traverse((o) => { if (o.material && o.material.transparent) o.material.opacity = Math.max(0, 1 - k) * (o.material.userData.o || 0.55); }); if (f.grow) f.m.scale.setScalar(1 + k * f.grow); }
    else if (f.kind === 'meteor') { const k = Math.min(1, f.t / f.d); f.rock.position.y = 0.12 + (1 - k * k) * 70; f.rock.rotation.x += dt * 2; f.rock.rotation.y += dt * 3; f.ring.material.opacity = 0.35 + k * 0.5; f.ring.scale.setScalar(6.5 * (0.9 + 0.1 * Math.sin(f.t * 10))); if (f.t > f.d) f.rock.visible = false; }
  }
}

// the Linewize weapon: whoever gets hit sees a mock "blocked" page over the screen for one second (a joke, the game keeps running underneath)
let blockedEl = null, blockedTimer = 0;
function showBlocked() {
  if (!blockedEl) {
    blockedEl = document.createElement('div');
    blockedEl.style.cssText = 'position:fixed;inset:0;z-index:60;background:#e9edf2;display:none;align-items:center;justify-content:center;font-family:system-ui,sans-serif;color:#26323f;pointer-events:none;text-align:center';
    blockedEl.innerHTML = '<div style="background:#fff;border-radius:10px;box-shadow:0 6px 30px rgba(0,0,0,.18);width:min(560px,88vw);overflow:hidden"><div style="background:#d93025;color:#fff;padding:14px;font-size:15px;font-weight:700;letter-spacing:.06em">SCHOOL WEB FILTER</div><div style="padding:30px 28px 26px"><div style="font-size:64px;line-height:1">🛡️</div><div style="font-size:30px;font-weight:800;margin-top:10px">Website blocked</div><div style="font-size:16px;margin-top:12px;opacity:.8">Access to this page is not allowed on the school network.</div><div style="margin-top:18px;padding:10px;background:#f4f6f9;border-radius:6px;font-size:14px;text-align:left"><b>Category:</b> Games &amp; Shooting<br><b>Reason:</b> you got hit by the weapon 😈</div><div style="font-size:12px;margin-top:16px;opacity:.5">(just a joke, you can still move)</div></div></div>';
    document.body.appendChild(blockedEl);
  }
  blockedEl.style.display = 'flex'; clearTimeout(blockedTimer); blockedTimer = setTimeout(() => { blockedEl.style.display = 'none'; }, 1000);
}

// private list of which modes are on, shown only on your own screen (press ` to show or hide). It names the modes, never the codes.
let modeListEl = null, modeListTimer = 0;
function modeListText() {
  const on = [[secretOn, 'Secret melee'], [planeOn, 'Plane'], [digOn, 'Dig sword'], [mageOn, 'Mage'], [bossOn, 'Storm Golem'], [!!save.botOn, 'Bot disguise'], [elyOn, 'Elytra'], [lwOn, 'The Linewize'], [chudOn, 'Giant sign gun']].filter((x) => x[0]).map((x) => '● ' + x[1]);
  return on.length ? on.join('<br>') : 'No modes on';
}
function toggleModeList() {
  if (!modeListEl) { modeListEl = document.createElement('div'); modeListEl.style.cssText = 'position:fixed;left:12px;bottom:130px;padding:8px 12px;background:rgba(10,15,25,.8);color:#cfe;font:600 13px system-ui,sans-serif;border-radius:8px;z-index:25;display:none;line-height:1.6'; document.body.appendChild(modeListEl); }
  const show = modeListEl.style.display === 'none';
  modeListEl.style.display = show ? 'block' : 'none'; clearInterval(modeListTimer);
  if (show) { const up = () => { modeListEl.innerHTML = '<div style="opacity:.6;font-size:11px">ACTIVE (only you see this)</div>' + modeListText(); }; up(); modeListTimer = setInterval(up, 500); }
}

let planeOn = false, bombCd = 0, nukeCd = 0, planeSelf = null, planeBank = 0, nukeFlash = 0, planeHud = null;
function setPlane(on) {
  planeOn = on; save.planeOn = on; persist();
  if (on) { endGlide(); crouching = false; me.h = 0; crouchK = 0; if (!planeSelf) { planeSelf = makePlane(0x5a7fa8); scene.add(planeSelf); } }
  if (planeSelf) planeSelf.visible = on;
  if (!planeHud) { planeHud = document.createElement('div'); planeHud.style.cssText = 'position:fixed;left:50%;bottom:70px;transform:translateX(-50%);padding:6px 14px;background:rgba(0,0,0,.55);color:#fff;font:700 15px system-ui,sans-serif;border-radius:8px;z-index:20;display:none;letter-spacing:.5px'; document.body.appendChild(planeHud); }
  planeHud.style.display = on ? 'block' : 'none';
}
function dropBomb() { if (!planeOn || !me.alive || !locked || bombCd > 0 || phase !== 'active') return; bombCd = 0.35; viewBasis(); send({ t: 'bomb', k: 'b', d: [r3(_f.x), r3(_f.y), r3(_f.z)] }); sfx.firework && sfx.firework(); }
function dropNuke() { if (!planeOn || !me.alive || !locked || nukeCd > 0 || phase !== 'active') return; nukeCd = 25; viewBasis(); send({ t: 'bomb', k: 'n', d: [r3(_f.x), r3(_f.y), r3(_f.z)] }); }
function planeStep(dt) {
  me.pitch = clamp(me.pitch, -1.0, 1.0);
  const fw = locked ? (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) : 0, st = locked ? (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) : 0;
  me.yaw -= st * 1.1 * dt;
  const sp = 26 + fw * 10;
  const cp = Math.cos(me.pitch), dx = -Math.sin(me.yaw) * cp, dy = Math.sin(me.pitch), dz = -Math.cos(me.yaw) * cp;
  const n = Math.max(1, Math.ceil(sp * dt / 0.5)), sx = dx * sp * dt / n, sy = dy * sp * dt / n, sz = dz * sp * dt / n;
  for (let i = 0; i < n; i++) { // step in small pieces, sliding along anything solid
    if (!embedded(me.x + sx, me.y, me.z, MAP.boxes, 0.1, 0)) me.x += sx;
    if (!embedded(me.x, me.y + sy, me.z, MAP.boxes, 0.1, 0)) me.y += sy;
    if (!embedded(me.x, me.y, me.z + sz, MAP.boxes, 0.1, 0)) me.z += sz;
  }
  if (me.y < 1.2) me.y = 1.2;
  me.vx = dx * sp; me.vy = dy * sp; me.vz = dz * sp; me.onGround = false;
  planeBank += (-st * 0.6 - planeBank) * Math.min(1, dt * 6);
  if (keys.KeyC && locked) dropBomb();
}
let elyOn = false, gliding = false, glideAcc = 0, glideGrace = 0, fwCd = 0, fwTrailT = 0;
const ev = { x: 0, y: 0, z: 0 }, fws = []; // ev = velocity in Minecraft units (blocks/tick); fws = remaining ticks of each active firework
function setEly(on) {
  elyOn = on; save.elyOn = on; persist();
  $('elyHud').classList.toggle('hidden', !on);
  if (!on) endGlide();
}
function endGlide() { gliding = false; fws.length = 0; glideAcc = 0; }
function startGlide() {
  if (gliding) return;
  gliding = true; glideAcc = 0; glideGrace = 0.2; me.onGround = false;
  if (me.vy > 0) me.vy = 0; // the elytra never lifts you by itself
}
function elyReady() { return elyOn && me.alive && locked && phase === 'active'; }
function tryGlide() { if (elyReady() && !gliding && !me.onGround) startGlide(); }
function useFirework() {
  if (!elyReady() || fwCd > 0) return;
  fwCd = ELY.FW_CD;
  if (!gliding) { if (me.onGround) return; startGlide(); } // fireworks only work while airborne
  fws.push(ELY.FW_TICKS);
  sfx.firework(); spawnBurst(me.x, me.y + 1, me.z, [0xffd23f, 0xff7a3d, 0xffffff], 10, 5, 0.18);
}
// advance the glide: fixed 20 Hz Minecraft ticks, then hand the world velocity to the normal collision code
function glidePhys(dt) {
  const K = 20 * ELY.SLOW;
  ev.x = me.vx / K; ev.y = me.vy / K; ev.z = me.vz / K; // re-read so wall hits / knockback feed back in
  glideAcc += dt;
  while (glideAcc >= ELY.TICK) {
    glideAcc -= ELY.TICK;
    viewBasis();
    let n = 0; for (let i = fws.length - 1; i >= 0; i--) { n++; if (--fws[i] <= 0) fws.splice(i, 1); }
    elytraTick(ev, _f.x, _f.y, _f.z, n);
    if (n) spawnBurst(me.x - _f.x * 0.6, me.y + 1.2 - _f.y * 0.6, me.z - _f.z * 0.6, [0xffd23f, 0xff7a3d, 0xdddddd], 2, 2.5, 0.14);
  }
  me.vx = ev.x * K; me.vy = ev.y * K; me.vz = ev.z * K;
}

// ------------------------------------------------------------------ secret gear : spear [V], mace [X], wind charge [C]
let secretOn = false, pendingCode = '', kbT = 0;
function setSecret(on) {
  secretOn = on; save.secretOn = on; persist();
  $('secretHud').classList.toggle('hidden', !on);
  vm.visible = !on; // no gun in hand while secret mode is on
  if (on) { mouseDown = false; ads = false; }
}
const secCd = { spear: 0, mace: 0, wind: 0 }, secTotal = { spear: 1500, mace: 700, wind: 1300 };
const mvm = new THREE.Group(); camera.add(mvm); mvm.visible = false; mvm.scale.setScalar(0.5);
let mvmKind = '', swingT = 0;
function buildMelee(kind) {
  const g = new THREE.Group();
  const wood = lambert(0x6b4423), metal = lambert(0xc9d1d9), dark = lambert(0x2b2f36), gold = lambert(0xffd23f), blue = lambert(0x58c7ff);
  const bx = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); return o; };
  if (kind === 'spear') {
    bx(0.05, 0.05, 1.5, wood, 0, 0, -0.55);        // shaft
    bx(0.07, 0.07, 0.12, gold, 0, 0, 0.12);         // grip wrap
    bx(0.08, 0.08, 0.3, metal, 0, 0, -1.4);          // blade
    bx(0.05, 0.05, 0.15, metal, 0, 0, -1.62);        // tip
    bx(0.16, 0.04, 0.06, metal, 0, 0, -1.25);        // crossguard
  } else if (kind === 'sword') { // digging sword: broad blade with a drill-like orange edge
    bx(0.06, 0.06, 0.4, wood, 0, 0, 0.0);
    bx(0.3, 0.05, 0.07, gold, 0, 0, -0.22);
    bx(0.1, 0.035, 1.1, metal, 0, 0, -0.8);
    bx(0.03, 0.04, 1.05, lambert(0xff8a1f), 0.065, 0, -0.8);
    bx(0.03, 0.04, 1.05, lambert(0xff8a1f), -0.065, 0, -0.8);
    bx(0.08, 0.03, 0.14, metal, 0, 0, -1.4);
  } else {
    bx(0.06, 0.06, 0.95, wood, 0, 0, -0.3);          // handle
    bx(0.07, 0.07, 0.1, gold, 0, 0, 0.2);
    bx(0.3, 0.3, 0.3, dark, 0, 0, -0.85);            // head
    bx(0.34, 0.1, 0.34, metal, 0, 0, -0.85);         // band
    bx(0.1, 0.1, 0.1, blue, 0, 0, -1.05);            // glowing core
    for (const [x, y, z] of [[0.19, 0, 0], [-0.19, 0, 0], [0, 0.19, 0], [0, -0.19, 0]]) bx(0.08, 0.08, 0.08, metal, x, y, -0.85 + z);
  }
  return g;
}
const meleeCache = {};
let holdT = 0, dashT = 0, dashDir = [0, 0], dashPing = 0;
function setMvmKind(kind) {
  if (mvmKind === kind) return;
  while (mvm.children.length) mvm.remove(mvm.children[0]);
  meleeCache[kind] = meleeCache[kind] || buildMelee(kind);
  mvm.add(meleeCache[kind]); mvmKind = kind;
}
function showMelee(kind) { setMvmKind(kind); mvm.visible = true; swingT = 0.001; }
function updateMelee(dt) {
  if (digOn && me.alive) { // dig sword in hand
    if (ug) { mvm.visible = false; return; }
    setMvmKind('sword'); mvm.visible = true;
    if (swingT > 0) {
      swingT += dt; const k = Math.min(1, swingT / 0.27);
      const sn = Math.sin(k * Math.PI); mvm.position.set(0.32 - sn * 0.28, -0.34 + sn * 0.04, -0.62 - sn * 0.2); mvm.rotation.set(-0.5 + sn * 0.5, 0.1 + sn * 0.7, 0.5 - sn * 1.0);
      if (k >= 1) swingT = 0;
    } else { mvm.position.set(0.32, -0.34 + Math.sin(time * 1.8) * 0.012, -0.55); mvm.rotation.set(-0.5, 0.1, 0.5); }
    return;
  }
  if (!secretOn || !me.alive) { mvm.visible = false; swingT = 0; holdT = 0; return; }
  mvm.visible = true;
  if (holdT > 0 || (keys.KeyV && locked)) { // spear stays out for the dash and for as long as V is held
    holdT = Math.max(0, holdT - dt); setMvmKind('spear');
    mvm.position.set(0.22, -0.2, -0.75); mvm.rotation.set(0.03, 0.07, 0);
    return;
  }
  if (swingT > 0) {
    swingT += dt;
    const dur = mvmKind === 'mace' ? 0.5 : 0.32, k = Math.min(1, swingT / dur);
    if (mvmKind === 'spear') {
      mvm.position.set(0.28, -0.22, -0.25 - Math.sin(k * Math.PI) * 0.6); mvm.rotation.set(0.04, 0.1, 0);
    } else { // overhead slam
      const a = -1.2 + Math.sin(Math.min(1, k * 1.15) * Math.PI) * 1.9;
      mvm.position.set(0.3, -0.28 + Math.sin(k * Math.PI) * 0.1, -0.5); mvm.rotation.set(a * 0.8, 0, 0.15);
    }
    if (k >= 1) swingT = 0;
    return;
  }
  // idle: the mace rests in your hand
  setMvmKind('mace');
  mvm.position.set(0.34, -0.36 + Math.sin(time * 1.8) * 0.012, -0.55); mvm.rotation.set(-0.45, 0, 0.14);
}
function secretReady() { return secretOn && me.alive && locked && phase === 'active'; }
function doMelee(kind) {
  if (!secretReady()) return;
  const now = performance.now();
  if (now < secCd[kind]) { sfx.deny(); return; }
  secCd[kind] = now + secTotal[kind];
  viewBasis();
  send({ t: 'melee', k: kind, d: [r3(_f.x), r3(_f.y), r3(_f.z)] });
  protUntil = 0; sfx.click();
  if (kind === 'spear') { // minecraft-style lunge: charge forward with the spear out
    const hl = Math.hypot(_f.x, _f.z) || 1;
    dashDir = [_f.x / hl, _f.z / hl]; dashT = 0.4; holdT = 0.4; dashPing = 0.1; kick = 0.3;
    if (gliding) { me.vx += _f.x * 14; me.vy += _f.y * 14; me.vz += _f.z * 14; } // lunge while gliding = a forward burst along your look
    else if (me.onGround) { me.vy = 2.5; me.onGround = false; }
  } else { showMelee(kind); kick = 0.5; }
}
function doWind() {
  if (!secretReady()) return;
  const now = performance.now();
  if (now < secCd.wind) { sfx.deny(); return; }
  secCd.wind = now + secTotal.wind;
  viewBasis();
  send({ t: 'wind', d: [r3(_f.x), r3(_f.y), r3(_f.z)] });
  kick = 0.35; protUntil = 0; sfx.item();
}
function onWindBurst(m) {
  spawnBurst(m.x, m.y, m.z, [0xffffff, 0xbfefff, 0x9be7ff], m.big ? 26 : 16, m.big ? 9 : 6, 0.2);
  const d = Math.hypot(m.x - me.x, m.y - me.y, m.z - me.z);
  if (d < 30) { sfx.boom(); if (d < 14) shake = Math.max(shake, (m.big ? 0.5 : 0.25) * (1 - d / 14)); }
}
function updateSecretHud() {
  if (!secretOn) return;
  const now = performance.now();
  for (const [k, id] of [['spear', 'sV'], ['mace', 'sX'], ['wind', 'sC']]) {
    const el = $(id), left = Math.max(0, secCd[k] - now);
    el.style.opacity = left > 0 ? 0.35 : 1;
    el.dataset.cd = left > 0 ? (left / 1000).toFixed(1) : '';
  }
}
function onBoom(m) {
  spawnExplosion(m.x, m.y, m.z);
  const d = Math.hypot(m.x - me.x, m.y - me.y, m.z - me.z);
  sfx.boom();
  if (m.nuke) {
    for (let i = 0; i < 14; i++) spawnExplosion(m.x + (Math.random() - 0.5) * 30, m.y + Math.random() * 8, m.z + (Math.random() - 0.5) * 30);
    setTimeout(() => sfx.boom(), 150); setTimeout(() => sfx.boom(), 320);
    shake = Math.max(shake, 2.2 * Math.max(0.25, 1 - d / 120));
    nukeFlash = 1;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffa31a, transparent: true, opacity: 0.9 }));
    ball.position.set(m.x, m.y + 2, m.z); scene.add(ball); nukeBalls.push({ ball, t: 0 });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 16), new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0.85 }));
    stem.position.set(m.x, m.y, m.z); scene.add(stem); nukeBalls.push({ ball: stem, t: 0, stem: true, y0: m.y });
  } else if (m.r) {
    for (let i = 0; i < 3; i++) spawnExplosion(m.x + (Math.random() - 0.5) * 5, m.y + Math.random() * 2, m.z + (Math.random() - 0.5) * 5);
    if (d < 40) shake = Math.max(shake, 0.9 * (1 - d / 40));
  } else if (d < 25) shake = Math.max(shake, 0.5 * (1 - d / 25));
}

// ------------------------------------------------------------------ HUD helpers
function notice(text, color) {
  const d = document.createElement('div'); d.textContent = text; if (color) d.style.color = color;
  $('notices').appendChild(d); setTimeout(() => d.remove(), 2200);
  while ($('notices').children.length > 4) $('notices').removeChild($('notices').firstChild);
}
let bannerT = 0;
function showBanner(big, small) {
  const b = $('banner'); b.innerHTML = ''; b.append(document.createTextNode(big));
  const s = document.createElement('small'); s.textContent = small; b.appendChild(s);
  b.classList.add('show'); clearTimeout(bannerT); bannerT = setTimeout(() => b.classList.remove('show'), 2400);
}
function flashFx(id, ms, color) {
  const el = $(id); if (color) el.style.boxShadow = 'inset 0 0 140px 30px ' + color;
  el.style.opacity = 1; setTimeout(() => { el.style.opacity = 0; }, 250);
}
const fmtTime = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function buildItemHud() {
  for (let i = 0; i < 2; i++) {
    const id = activeLoadout[i === 0 ? 'i1' : 'i2'];
    const el = $('item' + i);
    el.classList.toggle('empty', !id);
    el.querySelector('.ico').textContent = id ? ITEMS[id].icon : '';
  }
}
const hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function setStyle(id, prop, v) { const k = id + prop; if (hudCache[k] !== v) { hudCache[k] = v; $(id).style[prop] = v; } }
let buffKey = '';
function updateHUD() {
  const now = performance.now();
  setText('timer', phase === 'active' ? fmtTime(phaseEnds - estNow()) : '0:00');
  const r = roster.get(myId);
  setText('hKills', r ? r.kills : 0);
  setText('hStreak', me.streak);
  setText('hCoins', save.coins);
  setStyle('hpbar', 'width', '100%');
  const hpEl = $('hpbar').firstChild;
  const hpv = bossOn && bossInfo.on ? bossInfo.hp / bossInfo.max * 100 : me.hp;
  const hpw = clamp(hpv, 0, MAX_HP) + '%';
  if (hudCache.hpw !== hpw) { hudCache.hpw = hpw; hpEl.style.width = hpw; hpEl.style.background = hpv > 50 ? '#4cd964' : hpv > 25 ? '#ffcc00' : '#ff3b30'; }
  setText('hpText', bossOn && bossInfo.on ? Math.ceil(bossInfo.hp) : Math.ceil(me.hp));
  const sh = $('shieldbar').firstChild; const shw = clamp(me.shield / 80 * 100, 0, 100) + '%';
  if (hudCache.shw !== shw) { hudCache.shw = shw; sh.style.width = shw; }
  const w = W();
  setText('wName', w.name);
  setText('ammoText', reloading ? '...' : ammo[slot]);
  setText('ammoRes', '/ ' + w.mag);
  for (let i = 0; i < 2; i++) {
    const id = activeLoadout[i === 0 ? 'i1' : 'i2'];
    const left = Math.max(0, itemEnd[i] - now);
    const el = $('item' + i);
    el.querySelector('.cd').style.height = id && left > 0 ? (left / (itemTotal[i] * 1000) * 100) + '%' : '0';
    el.querySelector('.cdt').textContent = id && left > 0 ? Math.ceil(left / 1000) : '';
  }
  const prot = now < protUntil;
  $('prot').classList.toggle('hidden', !prot);
  const adren = !!(me.fl & 2), shld = !!(me.fl & 1), radar = now < radarUntil;
  $('shieldfx').style.opacity = shld ? 1 : 0; if (shld) $('shieldfx').style.boxShadow = 'inset 0 0 120px 20px rgba(74,168,255,.45)';
  $('adrenfx').style.opacity = adren ? 1 : 0;
  const key = me.streak + '|' + adren + '|' + shld + '|' + radar;
  if (key !== buffKey) {
    buffKey = key;
    const box = $('buffs'); box.innerHTML = '';
    const t = tierFor(me.streak);
    const add = (txt, cls) => { const d = document.createElement('div'); d.textContent = txt; if (cls) d.className = cls; box.appendChild(d); };
    if (t) add('🔥 ' + t.name.toUpperCase(), 'tier');
    const nx = TIERS.find((x) => x.at > me.streak);
    if (nx) add('Next: ' + nx.at + ' kills → ' + nx.name);
    if (adren) add('⚡ Adrenaline'); if (shld) add('🛡 Shield'); if (radar) add('📡 Radar');
  }
  setText('pingtxt', ping + ' ms · ' + fps + ' fps');
}

// scoreboard / leaderboard
function fillTable(tbody, rows, max) {
  tbody.innerHTML = '';
  for (const r of rows.slice(0, max)) {
    const tr = document.createElement('tr');
    if (r.id === myId) tr.className = 'me';
    for (const [txt, cls] of [[r.name + (r.alive ? '' : ' ·lobby'), ''], [r.kills, 'n'], [r.deaths, 'n'], [r.streak, 'n']]) {
      const td = document.createElement('td'); td.textContent = txt; if (cls) td.className = cls; tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
}
function sortedRoster() {
  return [...roster.entries()].map(([id, r]) => ({ id, ...r })).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
}
let rosterShown = -1;
function refreshBoards() {
  if (rosterShown === rosterVersion) return;
  rosterShown = rosterVersion;
  const rows = sortedRoster();
  fillTable($('lbBody'), rows, 12);
  if (!$('scoreboard').classList.contains('hidden')) fillTable($('sbBody'), rows, 16);
}
function renderLastResult() {
  const el = $('lastResult');
  if (!lastResult) { el.textContent = ''; return; }
  const m = lastResult;
  el.innerHTML = '';
  const add = (t) => { const d = document.createElement('div'); d.textContent = t; el.appendChild(d); };
  if (m.win) add('🏆 ' + m.win);
  add('ROUND OVER — you placed #' + (m.rank || '-') + '  (' + m.kills + 'K / ' + m.deaths + 'D, best streak ' + m.best + ')');
  if (m.bonus) add('Round bonus: +' + m.bonus + ' 🪙');
  m.top.slice(0, 3).forEach((t, i) => add((i + 1) + '. ' + t[0] + ' — ' + t[1] + ' kills'));
}

// ------------------------------------------------------------------ lobby UI
let selSlot = 'p', hoverId = null;
const SLOT_LABEL = { p: 'PRIMARY', s: 'SECONDARY', i1: 'ITEM 1', i2: 'ITEM 2' };
const nameOf = (id) => (id ? (WEAPONS[id] || ITEMS[id]).name : 'None');
function renderSlots() {
  const box = $('slots'); box.innerHTML = '';
  for (const k of ['p', 's', 'i1', 'i2']) {
    const b = document.createElement('button');
    b.className = 'slot' + (k === selSlot ? ' sel' : ''); b.dataset.k = k;
    const s = document.createElement('small'); s.textContent = SLOT_LABEL[k];
    const n = document.createElement('b'); n.textContent = nameOf(save.loadout[k]);
    b.append(s, n); box.appendChild(b);
  }
}
function catalogIds() {
  if (selSlot === 'p') return [...PRIMARIES].sort((a, b) => WEAPONS[a].cost - WEAPONS[b].cost);
  if (selSlot === 's') return [...SECONDARIES].sort((a, b) => WEAPONS[a].cost - WEAPONS[b].cost);
  return [...Object.keys(ITEMS).sort((a, b) => ITEMS[a].cost - ITEMS[b].cost), 'none'];
}
const wIcon = (w) => (w.kind === 'sniper' ? '🎯' : w.kind === 'shotgun' ? '💥' : '🔫');
let buyArmed = null, buyTimer = 0; // buying needs two clicks so a stray click can't spend coins
function renderCatalog() {
  const box = $('catalog'); box.innerHTML = '';
  for (const id of catalogIds()) {
    const def = id === 'none' ? null : (WEAPONS[id] || ITEMS[id]);
    const owned = id === 'none' || !!save.owned[id];
    const eq = (id === 'none' ? !save.loadout[selSlot] : save.loadout[selSlot] === id);
    const b = document.createElement('button');
    b.className = 'card' + (eq ? ' eq' : '') + (!owned ? ' lock' : '') + (!owned && save.coins < def.cost ? ' cant' : '');
    b.dataset.id = id;
    const ic = document.createElement('div'); ic.className = 'ic'; ic.textContent = id === 'none' ? '∅' : (WEAPONS[id] ? wIcon(def) : def.icon);
    const nm = document.createElement('div'); nm.textContent = def ? def.name : 'None';
    const pr = document.createElement('div'); pr.className = 'pr';
    pr.textContent = eq ? 'EQUIPPED' : owned ? 'OWNED' : buyArmed === id ? 'CLICK AGAIN TO BUY' : '🪙 ' + def.cost;
    b.append(ic, nm, pr); box.appendChild(b);
  }
}
const MAXW = (() => {
  const v = Object.values(WEAPONS);
  return { dmg: Math.max(...v.map((w) => w.dmg * w.pellets)), rpm: Math.max(...v.map((w) => w.rof * 60)), mag: Math.max(...v.map((w) => w.mag)), range: Math.max(...v.map((w) => w.fe)) };
})();
function renderInfo() {
  const box = $('info'); box.innerHTML = '';
  const id = hoverId && hoverId !== 'none' ? hoverId : (save.loadout[selSlot] || null);
  const div = (cls, txt) => { const d = document.createElement('div'); if (cls) d.className = cls; d.textContent = txt; box.appendChild(d); return d; };
  const bar = (label, frac, val) => {
    const r = document.createElement('div'); r.className = 'bar';
    const s = document.createElement('span'); s.textContent = label;
    const w = document.createElement('div'); const i = document.createElement('i'); i.style.width = clamp(frac, 0.03, 1) * 100 + '%'; w.appendChild(i);
    const e = document.createElement('em'); e.textContent = val;
    r.append(s, w, e); box.appendChild(r);
  };
  if (id && WEAPONS[id]) {
    const w = WEAPONS[id];
    div('nm', w.name); div('ds', w.desc);
    bar('DAMAGE', (w.dmg * w.pellets) / MAXW.dmg, Math.round(w.dmg) + (w.pellets > 1 ? '×' + w.pellets : ''));
    bar('FIRE RATE', (w.rof * 60) / MAXW.rpm, Math.round(w.rof * 60));
    bar('MAGAZINE', w.mag / MAXW.mag, w.mag);
    bar('RANGE', w.fe / MAXW.range, Math.round(w.fe) + 'm');
    bar('MOBILITY', w.speed / 1.05, Math.round(w.speed * 100) + '%');
    bar('HEADSHOT', w.head / 2, '×' + w.head);
  } else if (id && ITEMS[id]) {
    const it = ITEMS[id];
    div('nm', it.icon + ' ' + it.name); div('ds', it.desc);
    bar('COOLDOWN', it.cd / 30, it.cd + 's');
  } else div('nm', 'No item'), div('ds', 'Empty slot.');
  const t = document.createElement('div'); t.id = 'tiersInfo';
  const h = document.createElement('div'); h.innerHTML = '<b>KILLSTREAK BUFFS</b>'; t.appendChild(h);
  for (const x of TIERS) {
    const d = document.createElement('div');
    const fx = [];
    if (x.dmg > 1) fx.push('+' + Math.round((x.dmg - 1) * 100) + '% dmg');
    if (x.speed > 1) fx.push('+' + Math.round((x.speed - 1) * 100) + '% speed');
    if (x.reload < 1) fx.push(Math.round((1 - x.reload) * 100) + '% faster reload');
    if (x.regen) fx.push(x.regen + ' HP/s regen');
    if (x.dr) fx.push(Math.round(x.dr * 100) + '% damage resist');
    if (x.over) fx.push('+' + x.over + ' overshield');
    d.textContent = x.at + ' kills — ' + x.name + ': ' + fx.join(', ');
    t.appendChild(d);
  }
  box.appendChild(t);
}
function renderAll() {
  $('lbCoins').textContent = '🪙 ' + save.coins;
  renderSlots(); renderCatalog(); renderInfo(); renderLastResult();
  rosterShown = -1; refreshBoards();
}
function equip(id) {
  const k = selSlot;
  if (id === 'none') { save.loadout[k] = null; }
  else if (k === 'i1' || k === 'i2') {
    const other = k === 'i1' ? 'i2' : 'i1';
    if (save.loadout[other] === id) save.loadout[other] = save.loadout[k];
    save.loadout[k] = id;
  } else save.loadout[k] = id;
}
$('slots').addEventListener('click', (e) => { const b = e.target.closest('.slot'); if (!b) return; selSlot = b.dataset.k; hoverId = null; sfx.click(); renderSlots(); renderCatalog(); renderInfo(); });
$('catalog').addEventListener('click', (e) => {
  const b = e.target.closest('.card'); if (!b) return;
  const id = b.dataset.id;
  const def = id === 'none' ? null : (WEAPONS[id] || ITEMS[id]);
  if (def && !save.owned[id]) {
    if (save.coins < def.cost) { sfx.deny(); b.animate([{ transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'none' }], { duration: 160 }); return; }
    if (buyArmed !== id) { buyArmed = id; sfx.click(); clearTimeout(buyTimer); buyTimer = setTimeout(() => { buyArmed = null; renderCatalog(); }, 3000); renderCatalog(); return; }
    buyArmed = null; clearTimeout(buyTimer);
    save.coins -= def.cost; save.owned[id] = 1; sfx.buy();
  } else sfx.click();
  equip(id); persist(); activeLoadout = curLoadout(); renderAll();
});
$('catalog').addEventListener('mouseover', (e) => { const b = e.target.closest('.card'); const id = b ? b.dataset.id : null; if (id !== hoverId) { hoverId = id; renderInfo(); } });
$('catalog').addEventListener('mouseleave', () => { hoverId = null; renderInfo(); });

function deployNow() {
  if (!connected || me.alive) return;
  const t = estNow();
  if (phase !== 'active' || t < respawnAt) return;
  initAudio();
  activeLoadout = curLoadout();
  try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch {}
  send({ t: 'deploy', loadout: activeLoadout });
}
$('deployBtn').addEventListener('click', deployNow);
setInterval(() => {
  if (!started) return;
  const t = estNow();
  const btn = $('deployBtn');
  if (!connected) { btn.textContent = 'CONNECTING…'; btn.disabled = true; }
  else if (phase === 'wait') { btn.textContent = 'WAITING FOR PLAYERS (' + haveN + '/' + needN + ')'; btn.disabled = true; }
  else if (phase !== 'active') { btn.textContent = 'NEXT: ' + MAP_NAMES[nextIdx].toUpperCase() + ' IN ' + Math.ceil(Math.max(0, phaseEnds - t) / 1000) + 's'; btn.disabled = true; }
  else if (t < respawnAt) { btn.textContent = 'RESPAWN IN ' + Math.ceil((respawnAt - t) / 1000) + 's'; btn.disabled = true; }
  else { btn.textContent = 'DEPLOY'; btn.disabled = false; }
  $('lbTimer').textContent = phase === 'wait' ? (haveN >= needN ? 'STARTING IN ' + fmtTime(phaseEnds - t) : 'WAITING FOR ' + (needN - haveN) + ' MORE') : phase === 'active' ? 'ROUND ENDS IN ' + fmtTime(phaseEnds - t) : 'NEW ROUND IN ' + fmtTime(phaseEnds - t);
  $('lbCoins').textContent = '🪙 ' + save.coins;
  refreshBoards();
}, 200);

// ------------------------------------------------------------------ input
function showPause(on) { $('pausehint').classList.toggle('hidden', !on); }
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  if (!locked) { mouseDown = false; ads = false; }
  if (me.alive) showPause(!locked); else showPause(false);
});
$('pausehint').addEventListener('click', () => { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch {} });
canvas.addEventListener('click', () => { if (me.alive && !locked) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch {} } });
document.addEventListener('mousemove', (e) => {
  if (!locked || !me.alive) return;
  const s = 0.0022 * save.sens * (ads ? 1 / Math.pow(W().zoom, 0.7) : 1);
  me.yaw -= e.movementX * s;
  me.pitch = clamp(me.pitch - e.movementY * s, -1.52, 1.52);
});
document.addEventListener('mousedown', (e) => {
  if (!locked) return;
  if (bossOn) { if (e.button === 0) bossL = true; if (e.button === 2) bossR = true; return; }
  if (e.button === 0) mouseDown = true;
  if (e.button === 2) ads = true;
});
document.addEventListener('mouseup', (e) => { if (e.button === 0) bossL = false; if (e.button === 2) bossR = false; if (e.button === 0) mouseDown = false; if (e.button === 2) ads = false; });
document.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('blur', () => { mouseDown = false; ads = false; for (const k in keys) keys[k] = false; });
document.addEventListener('wheel', (e) => { if (locked && me.alive) switchTo(slot === 'p' ? 's' : 'p'); }, { passive: true });
let capsPrev = false;
function capsToggle(e) { // Caps Lock toggles aim down sights (works on Mac and Windows)
  if (e.code !== 'CapsLock' || !e.getModifierState) return;
  const on = e.getModifierState('CapsLock');
  if (on !== capsPrev) { capsPrev = on; if (locked && me.alive) ads = !ads; }
}
document.addEventListener('keyup', capsToggle);
document.addEventListener('keydown', (e) => {
  capsToggle(e);
  if (e.target && e.target.tagName === 'INPUT') { if (e.code === 'Enter') startGame(); return; }
  if ((e.code === 'Slash' || e.key === '/') && me.alive && locked && !e.repeat) { e.preventDefault(); openCmd(); return; }
  keys[e.code] = true;
  if (e.code === 'Tab') { e.preventDefault(); if (started) { $('scoreboard').classList.remove('hidden'); rosterShown = -1; refreshBoards(); } }
  if (e.code === 'KeyM') { notice(toggleMute() ? 'Muted' : 'Sound on'); }
  if (e.code === 'Backquote') { e.preventDefault(); toggleModeList(); }
  if (!started) return;
  if (!me.alive) { if (!$('xhModal').classList.contains('hidden')) return; if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) { e.preventDefault(); deployNow(); } return; }
  if (!locked) return;
  if (bossOn) { const mv = (bossVar === 'aw' ? { KeyQ: 'smite', KeyE: 'lance', KeyR: 'rend', KeyC: 'quake', KeyF: 'shield', KeyX: 'storm', KeyG: 'vortex', KeyZ: 'nova' } : { KeyQ: 'meteor', KeyE: 'beam', KeyR: 'leap', KeyC: 'chain', KeyF: 'shield', KeyX: 'smite', KeyG: 'vortex', KeyZ: 'nova', KeyT: 'storm', KeyY: 'lance', KeyU: 'quake', KeyH: 'rend' })[e.code]; if (mv) { if (!e.repeat) doBoss(mv); return; } if (e.code === 'KeyV' || e.code === 'KeyX' || e.code === 'KeyG' || e.code === 'KeyT' || e.code === 'KeyY' || e.code === 'KeyU' || e.code === 'KeyH') return; }
  if (e.code === 'Digit1') switchTo('p');
  else if (e.code === 'Digit2') switchTo('s');
  else if (e.code === 'KeyR') startReload();
  else if (e.code === 'KeyQ') useItem(0);
  else if (e.code === 'KeyV' && !e.repeat) { if (digOn) requestDig(); else doMelee('spear'); }
  else if (e.code === 'KeyX' && !e.repeat) { if (mageOn) doShock(); else doMelee('mace'); }
  else if (e.code === 'KeyG' && !e.repeat) { if (mageOn) doDomain(); }
  else if (e.code === 'KeyT' && !e.repeat) { if (mageOn) doOrb('b'); }
  else if (e.code === 'KeyY' && !e.repeat) { if (mageOn) doOrb('r'); }
  else if (e.code === 'KeyU' && !e.repeat) { if (mageOn) doOrb('p'); }
  else if (e.code === 'KeyH' && !e.repeat) { if (mageOn) doInf(); }
  else if (e.code === 'KeyC' && !e.repeat) { if (mageOn) doBlink(); else if (planeOn) dropBomb(); else doWind(); }
  else if (e.code === 'KeyF' && !e.repeat) { if (mageOn) toggleFly(); else if (digOn) doDigDash(); else if (planeOn) dropNuke(); else useFirework(); }
  else if (e.code === 'Space' && !e.repeat) tryGlide();
  else if (e.code === 'KeyE') useItem(1);
  else if ((e.code === 'Minus' || e.code === 'Equal') && save.sensLock) notice('🔒 Sensitivity is locked at 0.2', '#ff6b5a');
  else if (e.code === 'Minus') { save.sens = Math.max(0.2, save.sens - 0.1); persist(); notice('Sensitivity ' + save.sens.toFixed(1)); }
  else if (e.code === 'Equal') { save.sens = Math.min(3, save.sens + 0.1); persist(); notice('Sensitivity ' + save.sens.toFixed(1)); }
});
document.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'Tab') $('scoreboard').classList.add('hidden');
});

function switchTo(s) {
  if (s === slot || switchT > 0) return;
  slot = s; reloading = false; switchT = 0.28; firedClick = true;
  setViewGun(activeLoadout[s]);
  sfx.click();
}
function startReload() {
  const w = W();
  if (reloading || ammo[slot] >= w.mag) return;
  const t = tierFor(me.streak);
  reloading = true; reloadTotal = w.reload * (t ? t.reload : 1); reloadT = reloadTotal;
  sfx.reload();
}
function useItem(i) {
  const id = activeLoadout[i === 0 ? 'i1' : 'i2'];
  const now = performance.now();
  if (!id || now < itemEnd[i]) { if (id) sfx.deny(); return; }
  viewBasis();
  const it = ITEMS[id];
  itemEnd[i] = now + it.cd * 1000; itemTotal[i] = it.cd;
  if (id === 'radar') radarUntil = now + it.dur * 1000;
  if (id === 'grenade') { kick = 0.6; }
  send({ t: 'item', i, o: [r3(me.x), r3(me.y + P.EYE * mySize), r3(me.z)], d: [r3(_f.x), r3(_f.y), r3(_f.z)] });
  protUntil = 0;
}

// ---- grenade path preview: a line along the exact flight path and a marker where it will blow up
let grenLine = null, grenMark = null;
function updateGrenadePreview() {
  const slotI = activeLoadout.i1 === 'grenade' ? 0 : activeLoadout.i2 === 'grenade' ? 1 : -1;
  const show = slotI >= 0 && me.alive && locked && phase === 'active' && performance.now() >= itemEnd[slotI];
  if (!grenLine) {
    grenLine = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(60 * 3), 3)),
      new THREE.LineBasicMaterial({ color: 0xff9a3d, transparent: true, opacity: 0.85, depthTest: false }));
    grenLine.renderOrder = 8; grenLine.frustumCulled = false; scene.add(grenLine);
    grenMark = new THREE.Mesh(new THREE.RingGeometry(ITEMS.grenade.radius - 0.25, ITEMS.grenade.radius, 40), new THREE.MeshBasicMaterial({ color: 0xff5a2d, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthTest: false }));
    grenMark.rotation.x = -Math.PI / 2; grenMark.renderOrder = 8; scene.add(grenMark);
  }
  grenLine.visible = grenMark.visible = show;
  if (!show) return;
  viewBasis();
  const pts = grenadePath(me.x, me.y + P.EYE * mySize, me.z, _f.x, _f.y, _f.z, MAP.boxes, ITEMS.grenade.fuse);
  const pos = grenLine.geometry.attributes.position, n = Math.min(pts.length, 60);
  const ry = me.yaw, rx = Math.cos(ry) * 0.35, rz = -Math.sin(ry) * 0.35; // draw the line out of your hand so it isn't edge-on to the camera
  for (let i = 0; i < n; i++) { const k = 1 - i / Math.max(1, n - 1); pos.setXYZ(i, pts[i][0] + rx * k, pts[i][1] - 0.3 * k, pts[i][2] + rz * k); }
  grenLine.geometry.setDrawRange(0, n); pos.needsUpdate = true;
  const e = pts[n - 1]; grenMark.position.set(e[0], e[1] + 0.05, e[2]);
}

// ------------------------------------------------------------------ shooting
function doShoot() {
  const w = W();
  viewBasis();
  const moving = Math.hypot(me.vx, me.vz) > 1.5;
  // spread is heavily reduced; snipers are pinpoint accurate
  const sp = w.kind === 'sniper' ? 0 : w.spread * 0.3 * (adsT > 0.5 ? w.ads : 1) * (moving ? 1.25 : 1) * (me.onGround ? 1 : 1.6);
  const dirs = [];
  for (let i = 0; i < w.pellets; i++) {
    const a = Math.tan(sp * DEG) * Math.sqrt(Math.random()), ph = Math.random() * Math.PI * 2;
    _d.copy(_f).addScaledVector(_r, Math.cos(ph) * a).addScaledVector(_u, Math.sin(ph) * a).normalize();
    dirs.push([r3(_d.x), r3(_d.y), r3(_d.z)]);
  }
  const ox = me.x, oy = me.y + P.EYE * mySize, oz = me.z;
  send({ t: 'shoot', s: slot, ts: Math.round(estNow() - INTERP), o: [r3(ox), r3(oy), r3(oz)], d: dirs });
  protUntil = 0;
  // local effects
  const d0 = dirs[0];
  const tw = rayWorld(MAP.boxes, ox, oy, oz, d0[0], d0[1], d0[2], 150);
  const dist = tw < 0 ? 120 : tw;
  const sx = ox + _f.x * 0.8 + _r.x * 0.22 - _u.x * 0.18, sy = oy + _f.y * 0.8 + _r.y * 0.22 - _u.y * 0.18, sz = oz + _f.z * 0.8 + _r.z * 0.22 - _u.z * 0.18;
  if (chudOn) spawnChud(sx, sy, sz, ox + d0[0] * dist, oy + d0[1] * dist, oz + d0[2] * dist);
  else spawnTracer(sx, sy, sz, ox + d0[0] * dist, oy + d0[1] * dist, oz + d0[2] * dist);
  if (tw >= 0) spawnBurst(ox + d0[0] * dist, oy + d0[1] * dist, oz + d0[2] * dist, [0xdddddd, 0x999999], 3, 4, 0.1);
  sfx.shot(w.kind, 1);
  kick = Math.min(1.5, kick + 0.5 + w.recoil * 0.06);
  recoilP = Math.min(0.4, recoilP + w.recoil * DEG * (adsT > 0.5 ? 0.7 : 1));
  recoilY += (Math.random() - 0.5) * w.recoil * DEG * 0.6;
  if (flash) { flash.visible = true; flashT = 0.045; flash.rotation.z = Math.random() * 3; }
}

// ------------------------------------------------------------------ main update
function updateMe(dt) {
  const w = W();
  const tier = tierFor(me.streak);
  // timers
  fireCd -= dt; switchT -= dt;
  if (reloading) { reloadT -= dt; if (reloadT <= 0) { reloading = false; ammo[slot] = w.mag; } }
  adsT += ((ads && locked ? 1 : 0) - adsT) * Math.min(1, dt * 14);
  recoilP *= Math.exp(-6 * dt); recoilY *= Math.exp(-6 * dt);
  kick *= Math.exp(-14 * dt);
  // movement
  let fw = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), st = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  if (!locked) { fw = 0; st = 0; }
  if (stunT > 0) { stunT -= dt; fw = 0; st = 0; me.vx = 0; me.vz = 0; dashT = 0; }
  const wantCrouch = !bossOn && !!(keys.KeyV && !secretOn && !digOn || keys.KeyZ) && locked && !gliding && !planeOn && !ug && !(mageOn && flying); // V crouches (when the spear isn't on V); Z always does
  // stand up only if there's room above (so you can crouch under low gaps and stay low until clear)
  crouching = wantCrouch || (crouching && embedded(me.x, me.y, me.z, MAP.boxes, 0.05, P.H * mySize, P.HALF * Math.min(1, mySize)));
  me.hw = bossOn ? BOSS.HW : P.HALF * Math.min(1, mySize); me.h = crouching ? CROUCH_H * mySize : (mySize !== 1 ? P.H * mySize : 0); crouchK += ((crouching ? 1 : 0) - crouchK) * Math.min(1, dt * 12);
  sprinting = !!keys.ShiftLeft && fw > 0 && adsT < 0.3 && locked && !crouching;
  const adren = me.fl & 2 ? ITEMS.adrenaline.speed : 1;
  const speed = (sprinting ? MOVE.SPRINT : MOVE.WALK) * w.speed * (tier ? tier.speed : 1) * adren * (1 - adsT * 0.3) * (crouching ? 0.45 : 1) * (mageOn && flying ? 1.5 : 1) * (bossOn ? (bossBeams.has(myId) ? 0.3 : 0.6) : 1);
  let wx = -Math.sin(me.yaw) * fw + Math.cos(me.yaw) * st;
  let wz = -Math.cos(me.yaw) * fw - Math.sin(me.yaw) * st;
  const l = Math.hypot(wx, wz); if (l > 1) { wx /= l; wz /= l; }
  const hasIn = (fw !== 0 || st !== 0);
  const ctl = me.onGround ? (hasIn ? 26 : 48) : 2.5; // snappy start/stop on the ground, floaty in the air
  fwCd -= dt; glideGrace -= dt;
  if (planeOn) { dashT = 0; kbT = 0; }
  if (dashT > 0 && !ug) { // spear lunge overrides movement for its duration
    dashT -= dt; dashPing -= dt; if (!gliding) { me.vx = dashDir[0] * 17; me.vz = dashDir[1] * 17; }
    if (dashPing <= 0 && secretOn) { dashPing = 0.08; viewBasis(); send({ t: 'melee', k: 'spear', cont: 1, d: [r3(_f.x), r3(_f.y), r3(_f.z)] }); }
  }
  kbT = Math.max(0, kbT - dt);
  holdPing -= dt;
  if (secretOn && keys.KeyV && locked && dashT <= 0 && holdPing <= 0 && Math.hypot(me.vx, me.vy, me.vz) > 5) { holdPing = 0.08; viewBasis(); send({ t: 'melee', k: 'spear', cont: 1, hold: 1, d: [r3(_f.x), r3(_f.y), r3(_f.z)] }); } // spear held out while moving fast keeps hitting
  if (dashT > 0) { /* velocity already set */ }
  else if (kbT > 0) { if (hasIn) { me.vx += wx * 6 * dt; me.vz += wz * 6 * dt; } } // knocked back: keep the momentum
  else if (!gliding && !planeOn && !ug) {
    if (me.onGround && !hasIn) { me.vx = 0; me.vz = 0; } // instant stop, no ice sliding
    me.vx += (wx * speed - me.vx) * Math.min(1, ctl * dt);
    me.vz += (wz * speed - me.vz) * Math.min(1, ctl * dt);
  }
  if (planeOn || ug) { /* flown / dug elsewhere */ }
  else if (mageOn && flying) { // hover: Space up, Z / V down
    const up = locked && stunT <= 0 ? (keys.Space ? 1 : 0) - (keys.KeyZ || keys.KeyV ? 1 : 0) : 0;
    me.vy += (up * 9 - me.vy) * Math.min(1, dt * 7); me.onGround = false;
    if (up === 0 && Math.abs(me.vy) < 0.15) me.vy = Math.sin(time * 2) * 0.12;
  }
  else if (gliding) glidePhys(dt);
  else {
    if (me.onGround) { me.vy = Math.max(me.vy, -1); if (keys.Space && locked && stunT <= 0) { me.vy = MOVE.JUMP; me.onGround = false; } }
    me.vy -= MOVE.GRAV * dt;
  }
  if (planeOn) planeStep(dt); else if (ug) ugStep(dt); else moveAndCollide(me, dt, MAP.boxes);
  if (stunT <= 0) for (const gm of grenadeMeshes.values()) if (gm.userData && gm.userData.dom && gm.userData.owner !== myId) { // enemy domains are walls
    const dx = me.x - gm.position.x, dz = me.z - gm.position.z, dy = me.y + 0.9 - (gm.position.y + 1), R = 13.3, h = Math.hypot(dx, dz);
    if (Math.abs(dy) < R && h < Math.sqrt(R * R - dy * dy)) { const need = Math.sqrt(R * R - dy * dy), ux = h > 0.01 ? dx / h : 1, uz = h > 0.01 ? dz / h : 0; me.x = gm.position.x + ux * need; me.z = gm.position.z + uz * need; me.vx *= 0.3; me.vz *= 0.3; } // enemy domains are walls
  }
  if (gliding && me.onGround && glideGrace <= 0) endGlide(); // touching down ends the glide
  if (me.y > 36) { me.y = 36; if (me.vy > 0) me.vy = 0; }
  me.x = clamp(me.x, -ARENA + 0.4, ARENA - 0.4); me.z = clamp(me.z, -ARENA + 0.4, ARENA - 0.4);
  if (me.y < -12 && !me.pit && !ug) { me.y = 0; me.vy = 0; }
  const hs = Math.hypot(me.vx, me.vz);
  if (me.onGround && hs > 2) { stepT -= dt * (hs / 6); if (stepT <= 0) { stepT = 0.38; sfx.step(); } }
  // secret mode: the mace is always in hand, left click swings it like a sword
  if (secretOn && locked && mouseDown && performance.now() >= secCd.mace) doMelee('mace');
  // shooting
  if (locked && switchT <= 0) {
    const want = !bossOn && !secretOn && !planeOn && !digOn && stunT <= 0 && mouseDown && (w.auto || !firedClick);
    if (want && fireCd <= 0 && !reloading && !(sprinting && false)) {
      if (ammo[slot] > 0) {
        doShoot(); ammo[slot]--; fireCd = 1 / w.rof; if (!w.auto) firedClick = true;
        if (ammo[slot] === 0) startReload();
      } else startReload();
    }
  }
  if (!mouseDown) firedClick = false;
  // camera
  const bob = me.onGround ? Math.sin(time * (sprinting ? 13 : 9)) * Math.min(1, hs / 6) * 0.025 * (1 - adsT) : 0;
  const sx = shake > 0 ? (Math.random() - 0.5) * shake * 0.3 : 0;
  if (ug) { // underground: look down on yourself from above the surface
    const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
    camera.position.set(me.x - fx * 7, 6.5, me.z - fz * 7);
    camera.lookAt(me.x + fx * 5, 0, me.z + fz * 5);
  } else if (bossOn) { // third person, well behind the golem
    const cp = Math.cos(me.pitch), fx = -Math.sin(me.yaw) * cp, fy = Math.sin(me.pitch), fz = -Math.cos(me.yaw) * cp;
    const px = me.x, py = me.y + 4.6, pz = me.z;
    let cx = -fx * 15, cy = -fy * 15 + 1.5, cz = -fz * 15; const cl = Math.hypot(cx, cy, cz), wh = rayWorld(MAP.boxes, px, py, pz, cx / cl, cy / cl, cz / cl, cl); // pull the camera in so walls never block the view
    const kc = wh >= 0 ? Math.max(1.5, wh - 0.7) / cl : 1;
    camera.position.set(px + cx * kc + sx, Math.max(0.8, py + cy * kc) + sx, pz + cz * kc);
    camera.lookAt(px + fx * 20, py + fy * 20, pz + fz * 20);
  } else if (planeOn) { // third person, behind and above the plane
    const cp = Math.cos(me.pitch), fx = -Math.sin(me.yaw) * cp, fy = Math.sin(me.pitch), fz = -Math.cos(me.yaw) * cp;
    const px = me.x, py = me.y + 0.9, pz = me.z;
    camera.position.set(px - fx * 9 + sx, Math.max(0.6, py - fy * 9 + 2.6) + sx, pz - fz * 9);
    camera.lookAt(px + fx * 12, py + fy * 12, pz + fz * 12);
    if (planeSelf) { planeSelf.position.set(px, py, pz); planeSelf.rotation.set(-me.pitch, me.yaw + Math.PI, planeBank, 'YXZ'); }
  } else {
  camera.position.set(me.x + sx, me.y + (P.EYE - crouchK * (P.EYE - CROUCH_EYE)) * mySize + bob + sx, me.z);
  camera.rotation.set(viewPitch() + sx * 0.5, viewYaw(), 0);
  }
  const baseFov = 80 + (sprinting ? 5 : 0) + (me.fl & 2 ? 6 : 0) + (gliding ? Math.min(14, Math.hypot(me.vx, me.vy, me.vz) * 0.9) : 0);
  const fov = baseFov / (1 + (w.zoom - 1) * adsT);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
  // viewmodel
  setViewGun(chudOn ? 'chud' : activeLoadout[slot]);
  const scoped = w.scope && adsT > 0.85;
  vm.visible = !bossOn && !scoped && !secretOn && !planeOn && !digOn && swingT <= 0;
  $('scope').style.display = scoped ? 'block' : 'none';
  $('crosshair').style.display = planeOn || ug ? 'none' : scoped || adsT > 0.6 && w.ads === 0 ? 'none' : 'block';
  const rp = reloading ? Math.sin((1 - reloadT / reloadTotal) * Math.PI) : 0;
  const swp = Math.max(0, switchT) / 0.28;
  vm.position.set(0.2 * (1 - adsT) + Math.sin(time * 9) * 0.004 * Math.min(1, hs / 6), -0.2 + adsT * 0.04 - rp * 0.1 - swp * 0.35 + bob * 0.5 - (sprinting ? 0.04 : 0), -0.45 + adsT * 0.12 + kick * 0.05);
  vm.rotation.set(kick * 0.08 - rp * 0.7 + (sprinting ? 0.25 : 0), (sprinting ? 0.4 : 0), (sprinting ? -0.2 : 0) + rp * 0.2);
  if (flashT > 0) { flashT -= dt; if (flashT <= 0 && flash) flash.visible = false; }
  const rb = $('reloadbar');
  if (reloading) { rb.style.opacity = 1; rb.firstChild.style.width = (1 - reloadT / reloadTotal) * 100 + '%'; } else rb.style.opacity = 0;
  // regen of shake
  shake *= Math.exp(-8 * dt);
}
let orbit = 0;
function updateLobbyCam(dt) {
  orbit += dt * 0.12;
  camera.position.set(Math.cos(orbit) * 62, 28, Math.sin(orbit) * 62);
  camera.lookAt(0, 3, 0);
  if (camera.fov !== 65) { camera.fov = 65; camera.updateProjectionMatrix(); }
  vm.visible = false;
}
let lastSend = 0;
function sendState(t) {
  if (!me.alive || t - lastSend < 33) return;
  lastSend = t;
  send({ t: 'st', x: r3(me.x), y: r3(me.y), z: r3(me.z), yaw: r3(viewYaw()), pitch: r3(viewPitch()), w: slot, c: crouching ? 1 : 0, g: gliding ? 1 : 0, b: gliding && fws.length ? 1 : 0, pl: planeOn ? 1 : 0, ug: ug ? 1 : 0, fy: mageOn && flying ? 1 : 0, sz: mySize });
}
let last = performance.now(), fpsN = 0, fpsT = 0;
function frame() {
  requestAnimationFrame(frame);
  const t = performance.now();
  const dt = Math.min(0.05, (t - last) / 1000); last = t; time += dt;
  fpsN++; fpsT += dt; if (fpsT >= 1) { fps = fpsN; fpsN = 0; fpsT = 0; }
  if (me.alive) updateMe(dt); else { updateLobbyCam(dt); gliding = false; }
  bombCd -= dt; nukeCd -= dt; updateNukeBalls(dt); updateDigFx(dt); updateMageFx(dt); updateBossFx(dt);
  if (!me.alive) ug = false;
  if (planeOn && planeHud) planeHud.textContent = '✈️ C BOMB' + (bombCd > 0 ? ' …' : '') + '   ·   F NUKE' + (nukeCd > 0 ? ' ' + Math.ceil(nukeCd) + 's' : ' READY') + '   ·   A/D turn  W/S speed';
  if (planeSelf && !me.alive) planeSelf.visible = false; else if (planeSelf) planeSelf.visible = planeOn;
  if (nukeFlash > 0) { nukeFlash -= dt * 0.8; flashEl.style.opacity = Math.max(0, nukeFlash); } else if (flashEl.style.opacity !== '0') flashEl.style.opacity = 0;
  updateMelee(dt); updateSecretHud(); if (elyOn) { $('elyHud').classList.toggle('gl', gliding); $('eS').textContent = gliding ? '🪽 GLIDING' : '🪽 SPACE (air) GLIDE'; $('eF').textContent = 'F FIREWORK' + (fwCd > 0 ? ' ' + fwCd.toFixed(1) + 's' : ''); }
  updateRemotes(dt);
  updateFX(dt); updateChud(dt); updateGrenadePreview();
  if (me.alive) updateHUD();
  sendState(t);
  renderer.render(scene, camera);
}

// ------------------------------------------------------------------ crosshair editor
function drawCrosshair(canvas, c) {
  const x = canvas.getContext('2d'), w = canvas.width, cx = w / 2, cy = w / 2;
  x.clearRect(0, 0, w, w);
  x.globalAlpha = c.opacity / 100;
  const t = c.thick, g = c.gap, L = c.size;
  const segs = [];
  if (!c.tstyle) segs.push([cx - t / 2, cy - g - L, t, L]);
  segs.push([cx - t / 2, cy + g, t, L], [cx - g - L, cy - t / 2, L, t], [cx + g, cy - t / 2, L, t]);
  if (c.dot) segs.push([cx - 1.5, cy - 1.5, 3, 3]);
  if (c.outline) { x.fillStyle = '#000'; for (const s of segs) x.fillRect(Math.round(s[0]) - 1, Math.round(s[1]) - 1, Math.round(s[2]) + 2, Math.round(s[3]) + 2); }
  x.fillStyle = c.color;
  for (const s of segs) x.fillRect(Math.round(s[0]), Math.round(s[1]), Math.round(s[2]), Math.round(s[3]));
  x.globalAlpha = 1;
}
function applyCrosshair() { drawCrosshair($('xhCanvas'), save.crosshair); drawCrosshair($('xhPreview'), save.crosshair); }
function syncXhUi() {
  const c = save.crosshair;
  $('xhColor').value = c.color;
  for (const [id, k] of [['xhSize', 'size'], ['xhGap', 'gap'], ['xhThick', 'thick'], ['xhOpacity', 'opacity']]) { $(id).value = c[k]; $(id + 'V').textContent = c[k]; }
  $('xhOutline').checked = c.outline; $('xhDot').checked = c.dot; $('xhT').checked = c.tstyle;
}
for (const col of ['#ffffff', '#00ff66', '#00e5ff', '#ffe600', '#ff3b30', '#ff4dff']) {
  const sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = col;
  sw.addEventListener('click', () => { save.crosshair.color = col; persist(); syncXhUi(); applyCrosshair(); });
  $('xhSwatches').appendChild(sw);
}
$('xhColor').addEventListener('input', (e) => { save.crosshair.color = e.target.value; persist(); applyCrosshair(); });
for (const [id, k] of [['xhSize', 'size'], ['xhGap', 'gap'], ['xhThick', 'thick'], ['xhOpacity', 'opacity']])
  $(id).addEventListener('input', (e) => { save.crosshair[k] = Number(e.target.value); $(id + 'V').textContent = e.target.value; persist(); applyCrosshair(); });
for (const [id, k] of [['xhOutline', 'outline'], ['xhDot', 'dot'], ['xhT', 'tstyle']])
  $(id).addEventListener('change', (e) => { save.crosshair[k] = e.target.checked; persist(); applyCrosshair(); });
$('xhReset').addEventListener('click', () => { save.crosshair = defXh(); persist(); syncXhUi(); applyCrosshair(); });
function renderTeams() {
  const box = $('teamBox'); if (!box) return;
  if (gameMode === 'ffa') { box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  const isHost = hostId === myId, canMove = isHost && (phase === 'wait' || phase === 'break');
  box.innerHTML = '<h2>TEAMS' + (isHost ? ' (you are host 👑)' : '') + '</h2>';
  const cols = document.createElement('div'); cols.className = 'tcols';
  [0, 1].forEach((tm) => {
    const c = document.createElement('div'); c.className = 'tcol t' + tm;
    c.innerHTML = '<b>' + (tm === 0 ? 'TEAM A' : 'TEAM B') + '</b>';
    for (const [id, r] of roster) if (r.team === tm) {
      const row = document.createElement('div'); row.className = 'trow';
      row.textContent = (id === hostId ? '👑 ' : '') + r.name + (id === myId ? ' (you)' : '');
      if (canMove) { const b = document.createElement('button'); b.textContent = tm === 0 ? '→' : '←'; b.title = 'Move to the other team'; b.onclick = () => send({ t: 'team', id, team: tm === 0 ? 1 : 0 }); row.appendChild(b); }
      c.appendChild(row);
    }
    cols.appendChild(c);
  });
  box.appendChild(cols);
  if (!isHost) { const n = document.createElement('div'); n.className = 'tnote'; n.textContent = 'Only the host can move players between teams.'; box.appendChild(n); }
}
save.mode = 'ffa'; // every page load starts in the public FFA room
function updateModeBar() {
  for (const [id, mode] of [['modeFfa', 'ffa'], ['mode1', 'd1'], ['mode2', 'd2']]) { const b = $(id); if (b) b.classList.toggle('on', (save.mode || 'ffa') === mode); }
  const r = $('roomIn'); if (r && document.activeElement !== r) r.value = save.room || '';
  const code = roomKey.split(':')[1] || '';
  const priv = code && !code.startsWith('pub');
  $('roomLbl').textContent = priv ? '🔑 ROOM ' + code.toUpperCase() + ' — share this code' : (roomKey ? (roomKey.startsWith('ffa') ? 'PUBLIC' : 'PUBLIC MATCH') : '');
}
$('roomNew').addEventListener('click', () => {
  const code = Math.random().toString(36).slice(2, 7);
  save.room = code; if (save.mode === 'ffa' || !save.mode) save.mode = 'd1';
  persist(); roomKey = ''; updateModeBar(); if (ws) { try { ws.close(); } catch {} }
});
function setMode(mode) {
  if ((save.mode || 'ffa') === mode) return;
  save.mode = mode; persist(); updateModeBar();
  if (ws) { try { ws.close(); } catch {} }   // reconnect straight into the new mode's room
}
$('modeFfa').addEventListener('click', () => setMode('ffa'));
$('mode1').addEventListener('click', () => setMode('d1'));
$('mode2').addEventListener('click', () => setMode('d2'));
$('roomIn').addEventListener('change', () => { save.room = $('roomIn').value.trim().toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8); persist(); updateModeBar(); if (ws) { try { ws.close(); } catch {} } });
function redeemCode() {
  const c = $('codeIn').value.trim();
  if (!c) return;
  if (codeHash(c) === '24zo2xtmb9b') { save.sens = 0.2; save.sensLock = true; persist(); $('codeMsg').textContent = '🔒 Sensitivity set to 0.2 and locked'; $('codeIn').value = ''; sfx.deny(); return; }
  if (codeHash(c) === '9z00magd82') { save.sensLock = false; persist(); $('codeMsg').textContent = '🔓 Sensitivity unlocked (use - and = to change it)'; $('codeIn').value = ''; sfx.buy(); return; }
  pendingCode = c; $('codeMsg').textContent = '…';
  if (ws && ws.readyState === 1) send({ t: 'code', c });
  else { pendingCode = ''; $('codeMsg').textContent = 'Not connected yet'; }
}
$('codeBtn').addEventListener('click', redeemCode);
$('codeIn').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.code === 'Enter') redeemCode(); });
$('xhBtn').addEventListener('click', () => { syncXhUi(); applyCrosshair(); $('xhModal').classList.remove('hidden'); });
$('xhClose').addEventListener('click', () => $('xhModal').classList.add('hidden'));
syncXhUi(); applyCrosshair();

// ------------------------------------------------------------------ boot
function startGame() {
  if (started) return;
  const nm = $('nameInput').value.trim();
  save.name = nm.slice(0, 14) || ('Player' + Math.floor(100 + Math.random() * 900));
  persist();
  initAudio();
  started = true;
  $('menu').classList.add('hidden');
  connect();
}
$('nameInput').value = save.name || '';
$('playBtn').addEventListener('click', startGame);
buildItemHud();
renderAll();
frame();

// debug hook for automated smoke tests
window.__bk = { get beamOn() { return [...bossBeams].length; }, get beamVis() { return [...bossBeamMeshes.values()].filter((b) => b.visible).length; }, loadMap, get MAP() { return MAP; }, me, remotes, set locked(v) { locked = v; }, set mouseDown(v) { mouseDown = v; }, get ammo() { return ammo; }, get phase() { return phase; }, get connected() { return connected; }, roster, save, spawnChud, chudSigns };
