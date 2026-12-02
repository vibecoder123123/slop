// models.js — blocky Roblox-style player, gun and nametag builders
import * as THREE from '/three/three.module.min.js';

const BOX = new THREE.BoxGeometry(1, 1, 1);
const matCache = new Map();
export function lambert(c) {
  let m = matCache.get(c);
  if (!m) { m = new THREE.MeshLambertMaterial({ color: c }); matCache.set(c, m); }
  return m;
}
function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(BOX, mat);
  m.scale.set(w, h, d); m.position.set(x, y, z);
  return m;
}

// ------------------------------------------------------------------ guns (barrel points down -Z)
export function makeGunModel(def, view = false) {
  const g = new THREE.Group();
  const body = lambert(def.color), dark = lambert(0x23262b), skin = lambert(0xf5cd30);
  const L = def.len;
  g.add(box(0.06, 0.09, L * 0.6, body, 0, 0, -L * 0.3));            // receiver
  g.add(box(0.035, 0.035, L * 0.5, dark, 0, 0.012, -L * 0.75));      // barrel
  g.add(box(0.05, 0.12, 0.06, dark, 0, -0.1, -L * 0.1));             // grip
  switch (def.kind) {
    case 'smg': case 'rifle': case 'lmg':
      g.add(box(0.045, def.kind === 'lmg' ? 0.2 : 0.14, 0.06, dark, 0, -0.12, -L * 0.38));
      if (def.kind !== 'smg') g.add(box(0.05, 0.08, L * 0.28, body, 0, -0.01, L * 0.14));
      g.add(box(0.02, 0.03, 0.05, dark, 0, 0.065, -L * 0.2));
      break;
    case 'shotgun':
      g.add(box(0.06, 0.05, 0.22, lambert(0x3a2615), 0, -0.05, -L * 0.62));
      g.add(box(0.05, 0.08, L * 0.28, lambert(0x3a2615), 0, -0.01, L * 0.14));
      break;
    case 'sniper':
      g.add(box(0.05, 0.08, L * 0.28, dark, 0, -0.01, L * 0.14));
      g.add(box(0.045, 0.045, 0.32, dark, 0, 0.075, -L * 0.35));
      g.add(box(0.06, 0.06, 0.04, dark, 0, 0.075, -L * 0.35 - 0.17));
      break;
    default: break; // pistol
  }
  if (view) {
    g.add(box(0.085, 0.085, 0.11, skin, 0, -0.11, -L * 0.1));                       // right hand
    const fa = box(0.09, 0.09, 0.5, skin, 0.03, -0.2, L * 0.3); fa.rotation.x = -0.4; g.add(fa);
    if (def.kind !== 'pistol') g.add(box(0.085, 0.085, 0.1, skin, 0, -0.065, -L * 0.55)); // support hand
  }
  g.userData.muzzle = new THREE.Vector3(0, 0.012, -L);
  return g;
}

// ------------------------------------------------------------------ player model (feet at y=0, faces -Z)
function faceTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#f5cd30'; x.fillRect(0, 0, 64, 64);
  x.fillStyle = '#1b1b1b';
  x.fillRect(16, 20, 8, 12); x.fillRect(40, 20, 8, 12);
  x.lineWidth = 5; x.strokeStyle = '#1b1b1b'; x.beginPath(); x.arc(32, 36, 14, 0.15 * Math.PI, 0.85 * Math.PI); x.stroke();
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter;
  return t;
}
let _face = null;

export function makePlayerModel(shirt, pants) {
  if (!_face) _face = faceTexture();
  const skin = lambert(0xf5cd30);
  const group = new THREE.Group();
  const legL = new THREE.Group(), legR = new THREE.Group();
  legL.position.set(-0.17, 0.75, 0); legR.position.set(0.17, 0.75, 0);
  legL.add(box(0.33, 0.75, 0.33, lambert(pants), 0, -0.375, 0));
  legR.add(box(0.33, 0.75, 0.33, lambert(pants), 0, -0.375, 0));
  group.add(legL, legR);
  group.add(box(0.7, 0.65, 0.36, lambert(shirt), 0, 1.075, 0));
  // head with face on its -Z side
  const headMats = [skin, skin, skin, skin, skin, new THREE.MeshLambertMaterial({ map: _face })];
  const headPivot = new THREE.Group(); headPivot.position.set(0, 1.4, 0);
  const head = new THREE.Mesh(BOX, headMats); head.scale.set(0.4, 0.4, 0.4); head.position.y = 0.2;
  headPivot.add(head); group.add(headPivot);
  // arms (pivot at shoulder)
  const armL = new THREE.Group(), armR = new THREE.Group();
  armL.position.set(-0.47, 1.35, 0); armR.position.set(0.47, 1.35, 0);
  armL.add(box(0.22, 0.65, 0.22, skin, 0, -0.325, 0));
  armR.add(box(0.22, 0.65, 0.22, skin, 0, -0.325, 0));
  group.add(armL, armR);
  const hand = new THREE.Group(); hand.position.set(0, -0.6, 0); armR.add(hand);
  // radar outline (shown through walls)
  const outline = new THREE.Mesh(BOX, new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.4, depthTest: false }));
  outline.scale.set(0.95, 1.95, 0.95); outline.position.y = 0.9; outline.renderOrder = 999; outline.visible = false;
  group.add(outline);
  // protection bubble
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.25 }));
  bubble.position.y = 0.9; bubble.visible = false; group.add(bubble);
  const shieldMesh = new THREE.Mesh(new THREE.SphereGeometry(1.05, 12, 10), new THREE.MeshBasicMaterial({ color: 0x4aa8ff, transparent: true, opacity: 0.22 }));
  shieldMesh.position.y = 0.9; shieldMesh.visible = false; group.add(shieldMesh);

  const api = { group, legL, legR, armL, armR, headPivot, hand, outline, bubble, shieldMesh, gun: null, gunId: '', colors: [shirt, pants, 0xf5cd30] };
  api.setGun = (id, def) => {
    if (api.gunId === id) return;
    api.gunId = id;
    if (api.gun) hand.remove(api.gun);
    api.gun = makeGunModel(def, false);
    api.gun.rotation.x = -Math.PI / 2;
    hand.add(api.gun);
  };
  return api;
}

// ------------------------------------------------------------------ nametag sprite
export function makeTag() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const tex = new THREE.CanvasTexture(c); tex.minFilter = THREE.LinearFilter;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set(1.8, 0.45, 1); sprite.renderOrder = 5;
  return { sprite, canvas: c, ctx: c.getContext('2d'), tex, key: '' };
}
export function updateTag(t, name, hp, streak) {
  const key = name + '|' + Math.ceil(hp) + '|' + streak;
  if (key === t.key) return;
  t.key = key;
  const x = t.ctx;
  x.clearRect(0, 0, 256, 64);
  x.font = 'bold 26px Arial'; x.textAlign = 'center'; x.lineWidth = 5; x.strokeStyle = '#000'; x.fillStyle = '#fff';
  x.strokeText(name, 128, 26); x.fillText(name, 128, 26);
  x.fillStyle = '#111'; x.fillRect(38, 36, 180, 14);
  const f = Math.max(0, Math.min(1, hp / 100));
  x.fillStyle = f > 0.5 ? '#4cd964' : f > 0.25 ? '#ffcc00' : '#ff3b30';
  x.fillRect(40, 38, 176 * f, 10);
  if (streak >= 3) { x.font = 'bold 22px Arial'; x.textAlign = 'left'; x.fillStyle = '#ff9f0a'; x.strokeText('🔥' + streak, 222, 50); x.fillText('🔥' + streak, 222, 50); }
  t.tex.needsUpdate = true;
}
