// game.js — Block Kills client
import * as THREE from '/three/three.module.min.js';
import { WEAPONS, ITEMS, TIERS, tierFor, P, MOVE, ARENA, MAX_HP, PRIMARIES, SECONDARIES, getMap, MAP_NAMES, moveAndCollide, rayWorld, sanitizeLoadout } from '/shared.js';
import { initAudio, sfx, toggleMute } from '/audio.js';
import { makePlayerModel, makeGunModel, makeTag, updateTag, lambert } from '/models.js';

const $ = (id) => document.getElementById(id);
const QS = new URLSearchParams(location.search);
const INTERP = 100; // ms remote players are rendered behind
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const r3 = (v) => Math.round(v * 1000) / 1000;
const DEG = Math.PI / 180;

// ------------------------------------------------------------------ save data (coins + unlocks live in this browser)
const SAVE_KEY = 'blockkills.v1';
const defXh = () => ({ color: '#ffffff', size: 8, gap: 6, thick: 2, opacity: 100, outline: true, dot: false, tstyle: false });
const defSave = () => ({ name: '', coins: 0, owned: { carbine: 1, pistol: 1, medkit: 1 }, loadout: { p: 'carbine', s: 'pistol', i1: 'medkit', i2: null }, sens: 1, crosshair: defXh(), stats: { kills: 0, deaths: 0, best: 0 } });
let save = defSave();
try { const s = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'); save = Object.assign(defSave(), s); save.owned = Object.assign({ carbine: 1, pistol: 1, medkit: 1 }, s.owned || {}); save.loadout = sanitizeLoadout(save.loadout); save.stats = Object.assign({ kills: 0, deaths: 0, best: 0 }, s.stats || {}); save.crosshair = Object.assign(defXh(), s.crosshair || {}); } catch {}
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch {} }
// make sure the equipped loadout is owned
for (const k of ['p', 's', 'i1', 'i2']) if (save.loadout[k] && !save.owned[save.loadout[k]]) save.loadout[k] = k === 'p' ? 'carbine' : k === 's' ? 'pistol' : null;

// ------------------------------------------------------------------ three.js setup
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fd3ff);
scene.fog = new THREE.Fog(0x8fd3ff, 70, 190);
const camera = new THREE.PerspectiveCamera(80, 1, 0.05, 400);
camera.rotation.order = 'YXZ';
scene.add(camera);
const hemi = new THREE.HemisphereLight(0xffffff, 0x7a9a68, 1.7);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff4d6, 2.0);
sun.position.set(30, 60, 20);
scene.add(sun);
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
  sun.color.set(th.sun[0]); sun.intensity = th.sun[1];
  for (const b of MAP.boxes) {
    const w = b.maxx - b.minx, h = b.maxy - b.miny, d = b.maxz - b.minz;
    let mat;
    if (b.g) { const t = studTexture(th.ground).clone(); t.needsUpdate = true; t.repeat.set(w / 2, d / 2); mat = new THREE.MeshLambertMaterial({ map: t }); }
    else mat = lambert(b.c);
    const m = new THREE.Mesh(BOXGEO, mat);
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
const roster = new Map(); // id -> {name,kills,deaths,streak,alive}
let rosterVersion = 0;
let respawnAt = 0;
let activeLoadout = sanitizeLoadout(save.loadout);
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

const W = () => WEAPONS[activeLoadout[slot]];

// ------------------------------------------------------------------ remote players
const remotes = new Map();
const SHIRTS = [0xc4281c, 0x0d69ac, 0x4b974b, 0xda8541, 0x6b327c, 0x1b2a34, 0xf5cd30, 0xa3a2a5];
const PANTS = [0x1b2a34, 0x26407a, 0x3b3b3b, 0x5a3a22];
function ensureRemote(id) {
  let e = remotes.get(id);
  if (e) return e;
  const model = makePlayerModel(SHIRTS[id % SHIRTS.length], PANTS[(id >> 1) % PANTS.length]);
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
    const info = roster.get(e.id);
    updateTag(e.tag, info ? info.name : '...', e.hp + e.sh * 0.0, e.streak);
    const dist = Math.hypot(s.x - me.x, s.z - me.z);
    e.tag.sprite.visible = dist < 70 && !(radar && false);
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

// ------------------------------------------------------------------ viewmodel
const vm = new THREE.Group();
camera.add(vm);
vm.scale.setScalar(0.62);
let vmGun = null, vmGunId = '', flash = null, flashT = 0, kick = 0;
function setViewGun(id) {
  if (vmGunId === id) return;
  vmGunId = id;
  if (vmGun) vm.remove(vmGun);
  vmGun = makeGunModel(WEAPONS[id], true, id);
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

// ------------------------------------------------------------------ ningle cheat code (type "ningle"): C wind charge, V spear, 3 mace
let ningBuf = '', maceHeld = false, kbUntil = 0, swingT = 0, spearT = 0;
const ningCd = { w: 0, m: 0, s: 0 };
const windMeshes = new Map();
const windGeo = new THREE.SphereGeometry(0.22, 10, 8);
const windMat = new THREE.MeshBasicMaterial({ color: 0xcfefff, transparent: true, opacity: 0.85 });
const box3 = (w, h, d, c, x, y, z) => { const m = new THREE.Mesh(BOXGEO, new THREE.MeshLambertMaterial({ color: c })); m.scale.set(w, h, d); m.position.set(x, y, z); return m; };
const maceVm = new THREE.Group();
maceVm.add(box3(0.06, 0.06, 0.62, 0x6b4a2b, 0, 0, 0), box3(0.2, 0.2, 0.2, 0x8a8f99, 0, 0, -0.34), box3(0.24, 0.07, 0.07, 0x555a63, 0, 0, -0.34), box3(0.07, 0.24, 0.07, 0x555a63, 0, 0, -0.34));
maceVm.position.set(0.3, -0.25, -0.55); maceVm.visible = false; vm.add(maceVm);
const spearVm = new THREE.Group();
spearVm.add(box3(0.04, 0.04, 1.5, 0x6b4a2b, 0, 0, 0), box3(0.07, 0.07, 0.3, 0xd7e3ee, 0, 0, -0.85));
spearVm.position.set(0.2, -0.2, -0.3); spearVm.visible = false; vm.add(spearVm);
function ningUnlocked() { return !!save.ningle; }
function toggleNingle() {
  save.ningle = !save.ningle; persist();
  send({ t: 'ningle', on: save.ningle });
  if (!save.ningle) setMace(false);
  notice(save.ningle ? 'NINGLE: [C] wind charge · [V] spear · [3] mace' : 'Ningle off', '#9ef');
  sfx.tier();
}
function setMace(on) {
  if (on && !(save.ningle && me.alive)) return;
  maceHeld = on; reloading = false; ads = false;
  if (on) sfx.click();
}
function knockMe(v) {
  me.vx = clamp(me.vx + v[0], -26, 26); me.vz = clamp(me.vz + v[2], -26, 26); me.vy = clamp(me.vy + v[1], -20, 20);
  me.onGround = false; kbUntil = performance.now() + 650;
}
function ningAct(k) {
  if (!ningUnlocked() || !me.alive || !locked) return;
  const now = performance.now();
  if (now < ningCd[k]) return;
  viewBasis();
  const d = [r3(_f.x), r3(_f.y), r3(_f.z)];
  if (k === 'w') { ningCd.w = now + 500; kick = Math.min(1.5, kick + 0.5); sfx.click(); }
  else if (k === 'm') { if (!maceHeld) return; ningCd.m = now + 1000; swingT = 0.3; }
  else { ningCd.s = now + 700; spearT = 0.25; if (sprinting) knockMe([_f.x * 10, 0, _f.z * 10]); }
  send({ t: 'ning', k, d });
  protUntil = 0;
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
    send({ t: 'join', name: save.name, loadout: activeLoadout });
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
      connected = true; myId = m.id;
      clockOffset = m.st - performance.now();
      phase = m.phase; phaseEnds = m.endsAt;
      if (m.next != null) nextIdx = m.next;
      if (m.map != null && m.map !== mapIdx) loadMap(m.map);
      setRoster(m.roster);
      for (const id of [...remotes.keys()]) removeRemote(id, false);
      $('conn').classList.add('hidden');
      if (save.ningle) send({ t: 'ningle', on: true });
      goLobbyState();
      break;
    case 's': onSnapshot(m); break;
    case 'roster': setRoster(m.r); break;
    case 'phase':
      phase = m.phase; phaseEnds = m.endsAt;
      if (m.next != null) nextIdx = m.next;
      if (m.map != null && m.map !== mapIdx) loadMap(m.map);
      if (phase === 'active') { lastResult = null; renderLastResult(); respawnAt = 0; }
      break;
    case 'tp': me.x = m.x; me.y = m.y; me.z = m.z; me.vx = me.vy = me.vz = 0; break;
    case 'spawn': onSpawn(m); break;
    case 'died': onDied(m); break;
    case 'hit': onHit(m); break;
    case 'hurt': onHurt(m); break;
    case 'kill': onKillFeed(m); break;
    case 'reward': onReward(m); break;
    case 'tier': showBanner(m.at + ' KILL STREAK', m.name.toUpperCase() + ' unlocked'); sfx.tier(); break;
    case 'fx': onFx(m); break;
    case 'boom': onBoom(m); break;
    case 'kb': knockMe(m.v); break;
    case 'smash': me.vy = 7.5; me.onGround = false; shake = Math.max(shake, 0.35); sfx.boom(); notice('SMASH! ' + Math.round(m.f) + ' blocks', '#ffd23f'); break;
    case 'gust': onGust(m); break;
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
  for (const r of list) roster.set(r[0], { name: r[1], kills: r[2], deaths: r[3], streak: r[4], alive: r[5] });
  rosterVersion++;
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
    e.hp = a[6]; e.sh = a[7]; e.streak = a[8]; e.wid = a[9]; e.fl = a[10];
  }
  for (const id of [...remotes.keys()]) if (!seen.has(id)) removeRemote(id, true);
  const gseen = new Set();
  for (const g of m.gs) {
    gseen.add(g[0]);
    let gm = grenadeMeshes.get(g[0]);
    if (!gm) { gm = new THREE.Mesh(grenadeGeo, grenadeMat); scene.add(gm); grenadeMeshes.set(g[0], gm); }
    gm.position.set(g[1], g[2], g[3]);
  }
  for (const [id, gm] of grenadeMeshes) if (!gseen.has(id)) { scene.remove(gm); grenadeMeshes.delete(id); }
  const wseen = new Set();
  for (const w of (m.wc || [])) {
    wseen.add(w[0]);
    let wm = windMeshes.get(w[0]);
    if (!wm) { wm = new THREE.Mesh(windGeo, windMat); scene.add(wm); windMeshes.set(w[0], wm); }
    wm.position.set(w[1], w[2], w[3]);
  }
  for (const [id, wm] of windMeshes) if (!wseen.has(id)) { scene.remove(wm); windMeshes.delete(id); }
}
function onSpawn(m) {
  me.x = m.x; me.y = m.y; me.z = m.z; me.vx = me.vy = me.vz = 0; me.onGround = true;
  me.yaw = m.yaw; me.pitch = 0; recoilP = recoilY = 0;
  me.alive = true; me.hp = MAX_HP; me.shield = 0; me.streak = 0; me.fl = 0;
  protUntil = performance.now() + m.prot;
  slot = 'p';
  ammo.p = WEAPONS[activeLoadout.p].mag; ammo.s = WEAPONS[activeLoadout.s].mag;
  reloading = false; switchT = 0.3; fireCd = 0.2; ads = false; adsT = 0; mouseDown = false; firedClick = false; maceHeld = false; swingT = spearT = 0;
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
  const wname = m.w === 'grenade' ? '💣' : m.w === 'mace' ? '🔨 Mace' : m.w === 'spear' ? '🔱 Spear' : (WEAPONS[m.w] ? WEAPONS[m.w].name : '');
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
  const w = WEAPONS[m.w];
  const first = m.e[0];
  if (first) { const dx = first[0] - sx, dy = first[1] - sy, dz = first[2] - sz, l = Math.hypot(dx, dy, dz) || 1; sx += dx / l * 0.7; sy += dy / l * 0.7 - 0.25; sz += dz / l * 0.7; }
  for (const p of m.e) {
    spawnTracer(sx, sy, sz, p[0], p[1], p[2]);
    if (p[3]) spawnBurst(p[0], p[1], p[2], [0xc4281c, 0xff6b5a], 4, 4, 0.14);
    else spawnBurst(p[0], p[1], p[2], [0xdddddd, 0x999999], 3, 4, 0.1);
  }
  const dist = Math.hypot(m.o[0] - me.x, m.o[2] - me.z);
  if (w && dist < 90) sfx.shot(w.kind, clamp(1 - dist / 90, 0.05, 0.7));
}
function onGust(m) {
  spawnBurst(m.x, m.y, m.z, [0xcfefff, 0xffffff, 0x9fd8ff], 16, 9, 0.18);
  const d = Math.hypot(m.x - me.x, m.y - me.y, m.z - me.z);
  sfx.shot('shotgun', clamp(1 - d / 40, 0.05, 0.6));
  if (d < 12) shake = Math.max(shake, 0.25 * (1 - d / 12));
}
function onBoom(m) {
  spawnExplosion(m.x, m.y, m.z);
  const d = Math.hypot(m.x - me.x, m.y - me.y, m.z - me.z);
  sfx.boom();
  if (d < 25) shake = Math.max(shake, 0.5 * (1 - d / 25));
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
  const hpw = clamp(me.hp, 0, MAX_HP) + '%';
  if (hudCache.hpw !== hpw) { hudCache.hpw = hpw; hpEl.style.width = hpw; hpEl.style.background = me.hp > 50 ? '#4cd964' : me.hp > 25 ? '#ffcc00' : '#ff3b30'; }
  setText('hpText', Math.ceil(me.hp));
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
  equip(id); persist(); activeLoadout = sanitizeLoadout(save.loadout); renderAll();
});
$('catalog').addEventListener('mouseover', (e) => { const b = e.target.closest('.card'); const id = b ? b.dataset.id : null; if (id !== hoverId) { hoverId = id; renderInfo(); } });
$('catalog').addEventListener('mouseleave', () => { hoverId = null; renderInfo(); });

function deployNow() {
  if (!connected || me.alive) return;
  const t = estNow();
  if (phase !== 'active' || t < respawnAt) return;
  initAudio();
  activeLoadout = sanitizeLoadout(save.loadout);
  try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch {}
  send({ t: 'deploy', loadout: activeLoadout });
}
$('deployBtn').addEventListener('click', deployNow);
setInterval(() => {
  if (!started) return;
  const t = estNow();
  const btn = $('deployBtn');
  if (!connected) { btn.textContent = 'CONNECTING…'; btn.disabled = true; }
  else if (phase !== 'active') { btn.textContent = 'NEXT: ' + MAP_NAMES[nextIdx].toUpperCase() + ' IN ' + Math.ceil(Math.max(0, phaseEnds - t) / 1000) + 's'; btn.disabled = true; }
  else if (t < respawnAt) { btn.textContent = 'RESPAWN IN ' + Math.ceil((respawnAt - t) / 1000) + 's'; btn.disabled = true; }
  else { btn.textContent = 'DEPLOY'; btn.disabled = false; }
  $('lbTimer').textContent = phase === 'active' ? 'ROUND ENDS IN ' + fmtTime(phaseEnds - t) : 'NEW ROUND IN ' + fmtTime(phaseEnds - t);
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
  if (e.button === 0) { if (maceHeld) ningAct('m'); else mouseDown = true; }
  if (e.button === 2 && !maceHeld) ads = true;
});
document.addEventListener('mouseup', (e) => { if (e.button === 0) mouseDown = false; if (e.button === 2) ads = false; });
document.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('blur', () => { mouseDown = false; ads = false; for (const k in keys) keys[k] = false; });
document.addEventListener('wheel', (e) => { if (locked && me.alive) { setMace(false); } if (locked && me.alive) switchTo(slot === 'p' ? 's' : 'p'); }, { passive: true });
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
  if (!e.repeat && e.key && e.key.length === 1) {
    ningBuf = (ningBuf + e.key.toLowerCase()).slice(-6);
    if (ningBuf === 'ningle') { ningBuf = ''; toggleNingle(); return; }
  }
  keys[e.code] = true;
  if (e.code === 'Tab') { e.preventDefault(); if (started) { $('scoreboard').classList.remove('hidden'); rosterShown = -1; refreshBoards(); } }
  if (e.code === 'KeyM') { notice(toggleMute() ? 'Muted' : 'Sound on'); }
  if (!started) return;
  if (!me.alive) { if (!$('xhModal').classList.contains('hidden')) return; if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) { e.preventDefault(); deployNow(); } return; }
  if (!locked) return;
  if (e.code === 'Digit1') { setMace(false); switchTo('p'); }
  else if (e.code === 'Digit2') { setMace(false); switchTo('s'); }
  else if (e.code === 'Digit3') setMace(!maceHeld);
  else if (e.code === 'KeyC') ningAct('w');
  else if (e.code === 'KeyV') ningAct('s');
  else if (e.code === 'KeyR') startReload();
  else if (e.code === 'KeyQ') useItem(0);
  else if (e.code === 'KeyE') useItem(1);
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
  send({ t: 'item', i, o: [r3(me.x), r3(me.y + P.EYE), r3(me.z)], d: [r3(_f.x), r3(_f.y), r3(_f.z)] });
  protUntil = 0;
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
  const ox = me.x, oy = me.y + P.EYE, oz = me.z;
  send({ t: 'shoot', s: slot, ts: Math.round(estNow() - INTERP), o: [r3(ox), r3(oy), r3(oz)], d: dirs });
  protUntil = 0;
  // local effects
  const d0 = dirs[0];
  const tw = rayWorld(MAP.boxes, ox, oy, oz, d0[0], d0[1], d0[2], 150);
  const dist = tw < 0 ? 120 : tw;
  const sx = ox + _f.x * 0.8 + _r.x * 0.22 - _u.x * 0.18, sy = oy + _f.y * 0.8 + _r.y * 0.22 - _u.y * 0.18, sz = oz + _f.z * 0.8 + _r.z * 0.22 - _u.z * 0.18;
  spawnTracer(sx, sy, sz, ox + d0[0] * dist, oy + d0[1] * dist, oz + d0[2] * dist);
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
  sprinting = !!keys.ShiftLeft && fw > 0 && adsT < 0.3 && locked;
  const adren = me.fl & 2 ? ITEMS.adrenaline.speed : 1;
  const speed = (sprinting ? MOVE.SPRINT : MOVE.WALK) * w.speed * (tier ? tier.speed : 1) * adren * (1 - adsT * 0.3);
  let wx = -Math.sin(me.yaw) * fw + Math.cos(me.yaw) * st;
  let wz = -Math.cos(me.yaw) * fw - Math.sin(me.yaw) * st;
  const l = Math.hypot(wx, wz); if (l > 1) { wx /= l; wz /= l; }
  const hasIn = (fw !== 0 || st !== 0);
  const knocked = performance.now() < kbUntil;
  const ctl = knocked ? 0.9 : me.onGround ? (hasIn ? 26 : 48) : 2.5; // snappy start/stop on the ground, floaty in the air
  if (me.onGround && !hasIn && !knocked) { me.vx = 0; me.vz = 0; } // instant stop, no ice sliding
  me.vx += (wx * speed - me.vx) * Math.min(1, ctl * dt);
  me.vz += (wz * speed - me.vz) * Math.min(1, ctl * dt);
  if (me.onGround) { me.vy = Math.max(me.vy, -1); if (keys.Space && locked) { me.vy = MOVE.JUMP; me.onGround = false; } }
  me.vy -= MOVE.GRAV * dt;
  moveAndCollide(me, dt, MAP.boxes);
  me.x = clamp(me.x, -ARENA + 0.4, ARENA - 0.4); me.z = clamp(me.z, -ARENA + 0.4, ARENA - 0.4);
  if (me.y < -3) { me.y = 0; me.vy = 0; }
  const hs = Math.hypot(me.vx, me.vz);
  if (me.onGround && hs > 2) { stepT -= dt * (hs / 6); if (stepT <= 0) { stepT = 0.38; sfx.step(); } }
  // shooting
  if (locked && switchT <= 0 && !maceHeld) {
    const want = mouseDown && (w.auto || !firedClick);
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
  camera.position.set(me.x + sx, me.y + P.EYE + bob + sx, me.z);
  camera.rotation.set(viewPitch() + sx * 0.5, viewYaw(), 0);
  const baseFov = 80 + (sprinting ? 5 : 0) + (me.fl & 2 ? 6 : 0);
  const fov = baseFov / (1 + (w.zoom - 1) * adsT);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
  // viewmodel
  setViewGun(activeLoadout[slot]);
  const scoped = w.scope && adsT > 0.85;
  vm.visible = !scoped;
  $('scope').style.display = scoped ? 'block' : 'none';
  $('crosshair').style.display = scoped || adsT > 0.6 && w.ads === 0 ? 'none' : 'block';
  const rp = reloading ? Math.sin((1 - reloadT / reloadTotal) * Math.PI) : 0;
  const swp = Math.max(0, switchT) / 0.28;
  vm.position.set(0.2 * (1 - adsT) + Math.sin(time * 9) * 0.004 * Math.min(1, hs / 6), -0.2 + adsT * 0.04 - rp * 0.1 - swp * 0.35 + bob * 0.5 - (sprinting ? 0.04 : 0), -0.45 + adsT * 0.12 + kick * 0.05);
  vm.rotation.set(kick * 0.08 - rp * 0.7 + (sprinting ? 0.25 : 0), (sprinting ? 0.4 : 0), (sprinting ? -0.2 : 0) + rp * 0.2);
  if (flashT > 0) { flashT -= dt; if (flashT <= 0 && flash) flash.visible = false; }
  if (vmGun) vmGun.visible = !maceHeld;
  maceVm.visible = maceHeld;
  if (swingT > 0) { swingT -= dt; const k = Math.sin((1 - Math.max(0, swingT) / 0.3) * Math.PI); maceVm.rotation.x = -0.3 - k * 1.3; maceVm.position.z = -0.55 - k * 0.15; }
  else { maceVm.rotation.x = -0.3; maceVm.position.z = -0.55; }
  if (spearT > 0) { spearT -= dt; const k = Math.sin((1 - Math.max(0, spearT) / 0.25) * Math.PI); spearVm.visible = true; spearVm.position.z = -0.3 - k * 0.7; }
  else spearVm.visible = false;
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
  send({ t: 'st', x: r3(me.x), y: r3(me.y), z: r3(me.z), yaw: r3(viewYaw()), pitch: r3(viewPitch()), w: slot });
}
let last = performance.now(), fpsN = 0, fpsT = 0;
function frame() {
  requestAnimationFrame(frame);
  const t = performance.now();
  const dt = Math.min(0.05, (t - last) / 1000); last = t; time += dt;
  fpsN++; fpsT += dt; if (fpsT >= 1) { fps = fpsN; fpsN = 0; fpsT = 0; }
  if (me.alive) updateMe(dt); else updateLobbyCam(dt);
  updateRemotes(dt);
  updateFX(dt);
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
window.__bk = { loadMap, get MAP() { return MAP; }, me, remotes, set locked(v) { locked = v; }, set mouseDown(v) { mouseDown = v; }, get ammo() { return ammo; }, get phase() { return phase; }, get connected() { return connected; }, roster, save };
