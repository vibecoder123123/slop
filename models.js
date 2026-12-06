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
const CYL = new THREE.CylinderGeometry(1, 1, 1, 12);
function cyl(r, len, mat, x = 0, y = 0, z = 0) { // blocky "cylinder": square-section bar along Z
  const m = new THREE.Mesh(BOX, mat);
  m.scale.set(r * 1.8, r * 1.8, len); m.position.set(x, y, z);
  return m;
}
export function makeGunModel(def, view = false, key = '') {
  const g = new THREE.Group();
  const isGold = def.color === 0xffd23f || (def.name || '').toLowerCase().includes('gold');
  const body = isGold ? new THREE.MeshLambertMaterial({ color: 0xffd23f, emissive: 0x4a3600 }) : lambert(def.color);
  const dark = lambert(0x1c1f24), mid = lambert(0x3a3f47), metal = lambert(0x8d939c), wood = lambert(0x6b4423);
  const L = def.len;
  const tip = { z: -L };
  switch (def.kind) {
    case 'pistol': {
      g.add(box(0.055, 0.075, L * 0.78, body, 0, 0.01, -L * 0.39));              // slide
      g.add(box(0.058, 0.02, L * 0.78, dark, 0, 0.055, -L * 0.39));              // rib
      g.add(box(0.05, 0.05, L * 0.3, mid, 0, -0.045, -L * 0.2));                  // frame
      const grip = box(0.05, 0.14, 0.07, dark, 0, -0.1, -L * 0.08); grip.rotation.x = 0.18; g.add(grip);
      g.add(box(0.012, 0.03, 0.05, dark, 0, -0.07, -L * 0.28));                   // trigger guard
      g.add(box(0.01, 0.014, 0.014, metal, 0, 0.075, -L * 0.04));                 // rear sight
      g.add(box(0.01, 0.014, 0.014, metal, 0, 0.075, -L * 0.76));                 // front sight
      if (key === 'revolver' || key === 'handcannon') {
        g.add(cyl(0.05, 0.1, mid, 0, 0.0, -L * 0.3));                             // cylinder drum
        g.add(cyl(0.02, L * 0.3, metal, 0, 0.0, -L * 0.88));                      // barrel
        if (key === 'handcannon') g.add(box(0.07, 0.07, L * 0.5, body, 0, 0.0, -L * 0.62));
      } else {
        g.add(cyl(0.017, 0.05, dark, 0, 0.01, -L - 0.02));                        // muzzle
      }
      if (key === 'machinepist') g.add(box(0.04, 0.2, 0.05, dark, 0, -0.2, -L * 0.3)); // extended mag
      tip.z = -L - (key === 'revolver' || key === 'handcannon' ? 0.0 : 0.04);
      break;
    }
    case 'smg': case 'rifle': {
      const rifle = def.kind === 'rifle';
      g.add(box(0.065, 0.1, L * 0.5, body, 0, 0, -L * 0.32));                     // receiver
      g.add(box(0.07, 0.07, L * 0.3, mid, 0, 0.0, -L * 0.62));                    // handguard
      g.add(cyl(0.02, L * 0.34, metal, 0, 0.02, -L * 0.9));                       // barrel
      g.add(cyl(0.028, 0.07, dark, 0, 0.02, -L - 0.03));                          // muzzle brake
      const stock = box(0.05, 0.1, L * 0.3, dark, 0, -0.02, L * 0.12); stock.rotation.x = 0.05; stock.userData.stock = 1; g.add(stock);
      const mag = box(0.04, rifle ? 0.17 : 0.2, 0.06, dark, 0, -0.14, -L * 0.34); mag.rotation.x = rifle ? 0.12 : 0; g.add(mag);
      const grip = box(0.045, 0.12, 0.06, dark, 0, -0.1, -L * 0.1); grip.rotation.x = 0.25; g.add(grip);
      g.add(box(0.03, 0.04, L * 0.3, dark, 0, 0.07, -L * 0.34));                  // top rail
      g.add(box(0.02, 0.035, 0.03, metal, 0, 0.1, -L * 0.2));                     // rear sight
      g.add(box(0.015, 0.045, 0.015, metal, 0, 0.1, -L * 0.84));                  // front post
      g.add(box(0.07, 0.015, 0.05, metal, 0.0, 0.008, -L * 0.18).translateX(0.0)); // ejection port glint
      tip.z = -L - 0.06;
      break;
    }
    case 'shotgun': {
      g.add(box(0.07, 0.1, L * 0.35, body, 0, 0, -L * 0.2));                      // receiver
      g.add(cyl(0.03, L * 0.62, metal, 0, 0.02, -L * 0.68));                      // barrel
      g.add(cyl(0.026, L * 0.5, dark, 0, -0.035, -L * 0.62));                     // magazine tube
      g.add(box(0.075, 0.06, 0.2, wood, 0, -0.035, -L * 0.52));                   // pump
      const stock = box(0.06, 0.12, L * 0.3, wood, 0, -0.03, L * 0.14); stock.rotation.x = 0.08; stock.userData.stock = 1; g.add(stock);
      g.add(box(0.045, 0.1, 0.055, dark, 0, -0.095, -L * 0.1));                   // grip
      g.add(box(0.015, 0.025, 0.015, metal, 0, 0.065, -L * 0.98));                // bead
      tip.z = -L - 0.02;
      break;
    }
    case 'lmg': {
      g.add(box(0.08, 0.12, L * 0.5, body, 0, 0, -L * 0.3));
      g.add(box(0.08, 0.08, L * 0.28, mid, 0, 0.0, -L * 0.62));
      g.add(cyl(0.028, L * 0.34, metal, 0, 0.02, -L * 0.9));
      g.add(cyl(0.04, 0.08, dark, 0, 0.02, -L - 0.03));
      g.add(box(0.1, 0.13, 0.13, dark, 0, -0.13, -L * 0.34));                     // box mag
      const stock = box(0.055, 0.11, L * 0.3, dark, 0, -0.02, L * 0.12); stock.userData.stock = 1; g.add(stock);
      const grip = box(0.045, 0.12, 0.06, dark, 0, -0.11, -L * 0.1); grip.rotation.x = 0.25; g.add(grip);
      g.add(box(0.015, 0.14, 0.015, metal, -0.03, -0.09, -L * 0.82).rotateZ(0.5)); // bipod leg
      g.add(box(0.015, 0.14, 0.015, metal, 0.03, -0.09, -L * 0.82).rotateZ(-0.5));
      g.add(box(0.05, 0.05, 0.28, dark, 0, 0.09, -L * 0.34));                     // carry handle / optic
      tip.z = -L - 0.07;
      break;
    }
    case 'sniper': {
      g.add(box(0.06, 0.1, L * 0.4, body, 0, 0, -L * 0.28));
      g.add(cyl(0.022, L * 0.55, metal, 0, 0.02, -L * 0.72));
      g.add(cyl(0.032, 0.08, dark, 0, 0.02, -L - 0.03));
      const stock = box(0.06, 0.13, L * 0.3, wood, 0, -0.03, L * 0.1); stock.rotation.x = 0.06; stock.userData.stock = 1; g.add(stock);
      g.add(box(0.04, 0.09, 0.06, dark, 0, -0.095, -L * 0.1));
      g.add(box(0.04, 0.12, 0.05, dark, 0, -0.11, -L * 0.34));                    // mag
      g.add(cyl(0.036, 0.36, dark, 0, 0.11, -L * 0.34));                          // scope tube
      g.add(cyl(0.048, 0.07, mid, 0, 0.11, -L * 0.34 - 0.2));                     // objective bell
      g.add(cyl(0.042, 0.06, mid, 0, 0.11, -L * 0.34 + 0.2));                     // eyepiece
      g.add(box(0.02, 0.05, 0.03, dark, 0, 0.07, -L * 0.28));                     // mounts
      g.add(box(0.02, 0.05, 0.03, dark, 0, 0.07, -L * 0.42));
      g.add(box(0.012, 0.012, 0.09, metal, 0.04, 0.05, -L * 0.18));               // bolt handle
      tip.z = -L - 0.06;
      break;
    }
    default: g.add(box(0.06, 0.09, L * 0.6, body, 0, 0, -L * 0.3)); break;
  }
  if (view) for (const ch of g.children) if (ch.userData.stock) ch.visible = false;
  g.userData.muzzle = new THREE.Vector3(0, 0.015, tip.z);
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
  const torso = box(0.7, 0.65, 0.36, lambert(shirt), 0, 1.075, 0); group.add(torso);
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

  // elytra wings (only shown while the player is gliding)
  const wings = new THREE.Group(); wings.visible = false; wings.position.set(0, 1.35, 0.2);
  const wingMat = lambert(0x9a9aa8);
  for (const sd of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(sd * 0.12, 0, 0); w.rotation.z = sd * -0.5; w.rotation.x = 0.35;
    w.add(box(0.9, 0.05, 0.75, wingMat, sd * 0.45, -0.05, 0.3));
    wings.add(w);
  }
  group.add(wings);
  // void mage look: glowing visor, dark cape, and a ring of orbs circling the body
  const mageG = new THREE.Group(); mageG.visible = false; group.add(mageG);
  const glow = new THREE.MeshBasicMaterial({ color: 0xb36bff });
  const visor = box(0.46, 0.1, 0.05, glow, 0, 0.22, -0.21); headPivot.add(visor); visor.visible = false;
  const cape = box(0.74, 0.95, 0.06, lambert(0x2a1745), 0, 0.95, 0.23); cape.visible = false; group.add(cape);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.025, 6, 28), glow); ring.rotation.x = Math.PI / 2; ring.position.y = 1.1; mageG.add(ring);
  const orbs = new THREE.Group(); orbs.position.y = 1.1; mageG.add(orbs);
  for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: i === 0 ? 0x5ec8ff : i === 1 ? 0xff5e7e : 0xd9a6ff })); const a = i * Math.PI * 2 / 3; o.position.set(Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62); orbs.add(o); }
  const plane = makePlane(shirt); plane.visible = false; plane.position.y = 0.9; group.add(plane);
  const api = { group, legL, legR, armL, armR, headPivot, hand, outline, bubble, shieldMesh, wings, plane, torso, gun: null, gunId: '', colors: [shirt, pants, 0xf5cd30] };
  const inf = new THREE.Mesh(new THREE.SphereGeometry(1.35, 20, 14), new THREE.MeshBasicMaterial({ color: 0x6ec8ff, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide })); inf.position.y = 1.0; inf.visible = false; group.add(inf);
  api.inf = inf;
  api.mageG = mageG; api.mageOrbs = orbs;
  api.setMage = (on) => { if (api.isMage === on) return; api.isMage = on; mageG.visible = on; visor.visible = on; cape.visible = on; };
  api.setPlane = (on) => { // plane mode: swap the little person for a plane
    if (api.isPlane === on) return; api.isPlane = on;
    plane.visible = on; for (const o of [torso, legL, legR, armL, armR, headPivot]) o.visible = !on;
    if (on) wings.visible = false;
  };
  api.setGun = (id, def) => {
    if (api.gunId === id) return;
    api.gunId = id;
    if (api.gun) hand.remove(api.gun);
    api.gun = makeGunModel(def, false, id);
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
export function updateTag(t, name, hp, streak, col = '#fff') {
  const key = name + '|' + Math.ceil(hp) + '|' + streak + '|' + col;
  if (key === t.key) return;
  t.key = key;
  const x = t.ctx;
  x.clearRect(0, 0, 256, 64);
  x.font = 'bold 26px Arial'; x.textAlign = 'center'; x.lineWidth = 5; x.strokeStyle = '#000'; x.fillStyle = col;
  x.strokeText(name, 128, 26); x.fillText(name, 128, 26);
  x.fillStyle = '#111'; x.fillRect(38, 36, 180, 14);
  const f = Math.max(0, Math.min(1, hp / 100));
  x.fillStyle = f > 0.5 ? '#4cd964' : f > 0.25 ? '#ffcc00' : '#ff3b30';
  x.fillRect(40, 38, 176 * f, 10);
  if (streak >= 3) { x.font = 'bold 22px Arial'; x.textAlign = 'left'; x.fillStyle = '#ff9f0a'; x.strokeText('🔥' + streak, 222, 50); x.fillText('🔥' + streak, 222, 50); }
  t.tex.needsUpdate = true;
}

// blocky bomber plane (nose points along +Z); used for the boom mode in third person and for other players' view
export function makePlane(color = 0x5a7fa8) {
  const g = new THREE.Group(), body = lambert(color), dark = lambert(0x2b3440), red = lambert(0xd9352b);
  g.add(box(0.9, 0.9, 4.4, body, 0, 0, 0));                 // fuselage
  g.add(box(0.7, 0.6, 0.9, dark, 0, 0.1, 2.5));             // nose
  g.add(box(0.5, 0.45, 0.5, lambert(0x9fd3ff), 0, 0.6, 0.7)); // cockpit
  g.add(box(7.4, 0.14, 1.5, body, 0, -0.05, 0.2));          // main wings
  g.add(box(7.4, 0.15, 0.35, red, 0, -0.04, -0.35));        // wing stripe
  g.add(box(2.6, 0.12, 0.9, body, 0, 0.05, -1.9));          // tail wings
  g.add(box(0.12, 1.0, 0.9, red, 0, 0.7, -1.9));            // fin
  g.add(box(0.14, 0.14, 0.14, dark, 0, 0, 2.95));           // prop hub
  const prop = box(1.7, 0.14, 0.1, dark, 0, 0, 3.0); prop.userData.prop = true; g.add(prop);
  g.userData.prop = prop;
  return g;
}
