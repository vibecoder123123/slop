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
  api.setBoss = (on) => { // raid boss: hide the little person and show the Storm Golem
    if (api.isBoss === on) return; api.isBoss = on;
    if (on && !api.golem) { api.golem = makeGolem(); group.add(api.golem.group); }
    if (api.golem) api.golem.group.visible = on;
    for (const o of [torso, legL, legR, armL, armR, headPivot, cape, mageG]) o.visible = !on && (o !== cape && o !== mageG || api.isMage);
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

// ------------------------------------------------------------------ the Storm Golem (raid boss): one connected armoured body, not loose shapes
// Built about 1.9 units tall like a person; the game scales it up (x3). Every glowing part shares one material so the whole body can change colour as it gets hurt.
export function makeGolem() {
  const lm = (c) => new THREE.MeshLambertMaterial({ color: c }), DARK = lm(0x3d4c70), PLATE = lm(0x6a80ae), TRIM = lm(0xb4cbf0), UNDER = lm(0x1a2030), IRON = lm(0x7488ad); // own materials (the awakened form recolours them)
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x45e8ff }), whiteMat = new THREE.MeshBasicMaterial({ color: 0xeafcff });
  const root = new THREE.Group(), inner = new THREE.Group(); inner.scale.setScalar(0.6); root.add(inner);
  const G = { mats: { DARK, PLATE, TRIM, UNDER, IRON }, group: root, inner, glowMat, t: 0, ph: 0, pose: { alx: 0, arx: 0, alz: 0, arz: 0, tx: 0, ty: 0, hx: 0, iy: 0, lk: 0 } };
  const bx = (w, h, d, m, x, y, z, par) => { const o = box(w, h, d, m, x, y, z); (par || inner).add(o); return o; };
  // ---- legs: thigh, knee guard, shin with front plate and glow vent, wide foot
  const mkLeg = (sd) => {
    const l = new THREE.Group(); l.position.set(sd * 0.32, 0.95, 0); inner.add(l);
    bx(0.46, 0.52, 0.48, PLATE, 0, -0.27, 0, l); bx(0.1, 0.44, 0.52, DARK, sd * 0.28, -0.27, 0, l); bx(0.36, 0.1, 0.4, TRIM, 0, -0.02, 0, l);
    bx(0.52, 0.2, 0.54, DARK, 0, -0.58, -0.02, l); bx(0.3, 0.16, 0.14, TRIM, 0, -0.58, -0.3, l); bx(0.1, 0.1, 0.05, glowMat, 0, -0.58, -0.38, l);
    bx(0.4, 0.4, 0.42, PLATE, 0, -0.78, 0, l); bx(0.3, 0.34, 0.1, DARK, 0, -0.78, -0.25, l); bx(0.06, 0.28, 0.03, glowMat, 0, -0.78, -0.31, l);
    bx(0.5, 0.12, 0.7, DARK, 0, -0.92, -0.1, l); bx(0.44, 0.07, 0.22, TRIM, 0, -0.9, -0.42, l); bx(0.14, 0.14, 0.1, IRON, sd * 0.2, -0.62, 0.26, l);
    return l;
  };
  G.legL = mkLeg(-1); G.legR = mkLeg(1);
  // ---- hips
  bx(0.92, 0.28, 0.56, DARK, 0, 1.0, 0); bx(0.98, 0.08, 0.62, TRIM, 0, 1.13, 0); bx(0.22, 0.08, 0.02, glowMat, 0, 1.13, -0.32);
  for (const sd of [-1, 1]) bx(0.22, 0.36, 0.52, PLATE, sd * 0.52, 0.95, 0);
  // ---- torso (pivots at the waist)
  const tor = new THREE.Group(); tor.position.set(0, 1.1, 0); inner.add(tor); G.tor = tor;
  bx(0.72, 0.34, 0.5, UNDER, 0, 0.17, 0, tor);
  for (let i = 0; i < 3; i++) bx(0.78, 0.05, 0.54, DARK, 0, 0.07 + i * 0.1, 0, tor);
  bx(1.28, 0.72, 0.82, PLATE, 0, 0.76, 0, tor); bx(1.04, 0.22, 0.76, DARK, 0, 1.2, 0, tor);
  bx(1.02, 0.52, 0.12, DARK, 0, 0.78, -0.46, tor); bx(1.06, 0.06, 0.14, TRIM, 0, 1.05, -0.47, tor); bx(1.06, 0.06, 0.14, TRIM, 0, 0.51, -0.47, tor); bx(0.14, 0.52, 0.15, TRIM, 0, 0.78, -0.48, tor);
  for (const sd of [-1, 1]) { bx(0.12, 0.4, 0.14, IRON, sd * 0.34, 0.78, -0.5, tor); bx(0.05, 0.3, 0.42, glowMat, sd * 0.66, 0.74, -0.12, tor); bx(0.5, 0.3, 0.7, DARK, sd * 0.8, 1.17, 0, tor); }
  // chest core: glowing crystal inside a four-piece frame and a ring
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.2), whiteMat); core.position.set(0, 0.8, -0.58); tor.add(core); G.core = core;
  const coreHalo = new THREE.Mesh(new THREE.OctahedronGeometry(0.3), new THREE.MeshBasicMaterial({ color: 0x45e8ff, transparent: true, opacity: 0.32, depthWrite: false })); coreHalo.position.copy(core.position); tor.add(coreHalo); G.coreHalo = coreHalo;
  bx(0.52, 0.08, 0.1, IRON, 0, 1.06, -0.54, tor); bx(0.52, 0.08, 0.1, IRON, 0, 0.54, -0.54, tor); bx(0.08, 0.5, 0.1, IRON, -0.26, 0.8, -0.54, tor); bx(0.08, 0.5, 0.1, IRON, 0.26, 0.8, -0.54, tor);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.022, 6, 24), glowMat); ring.position.copy(core.position); ring.position.z -= 0.02; tor.add(ring); G.ring = ring;
  // back: plate, twin exhaust stacks, spine ridge
  bx(1.02, 0.62, 0.14, DARK, 0, 0.8, 0.47, tor);
  for (const sd of [-1, 1]) { bx(0.16, 0.52, 0.16, DARK, sd * 0.3, 1.22, 0.52, tor); bx(0.12, 0.04, 0.12, glowMat, sd * 0.3, 1.5, 0.52, tor); }
  for (let i = 0; i < 4; i++) bx(0.1, 0.1, 0.12, TRIM, 0, 0.55 + i * 0.16, 0.57, tor);
  bx(0.32, 0.2, 0.32, UNDER, 0, 1.38, 0, tor);
  // ---- head: helm, brow, faceplate with a glowing visor, side cheeks, crest and two antenna horns
  const head = new THREE.Group(); head.position.set(0, 1.44, 0); tor.add(head); G.headPivot = head;
  bx(0.54, 0.46, 0.54, PLATE, 0, 0.24, 0, head); bx(0.58, 0.1, 0.58, DARK, 0, 0.44, -0.03, head); bx(0.44, 0.3, 0.1, DARK, 0, 0.2, -0.3, head);
  bx(0.4, 0.07, 0.04, glowMat, 0, 0.27, -0.36, head); bx(0.28, 0.025, 0.04, glowMat, 0, 0.12, -0.36, head); bx(0.4, 0.12, 0.4, DARK, 0, 0.02, -0.08, head);
  bx(0.1, 0.3, 0.5, TRIM, 0, 0.6, 0.02, head); bx(0.1, 0.18, 0.3, DARK, 0, 0.76, 0.08, head);
  for (const sd of [-1, 1]) {
    bx(0.1, 0.3, 0.42, DARK, sd * 0.32, 0.2, 0, head);
    const horn = bx(0.06, 0.42, 0.06, TRIM, sd * 0.34, 0.66, 0, head); horn.rotation.z = -sd * 0.4;
    bx(0.09, 0.09, 0.09, glowMat, sd * 0.45, 0.88, 0, head);
  }
  // ---- arms (pivot at the shoulder): stacked pauldron, upper arm, elbow, big gauntlet with lightning coils, fist
  const mkArm = (sd) => {
    const a = new THREE.Group(); a.position.set(sd * 0.98, 2.2 - 1.1 + 0.05, 0); tor.add(a);
    a.position.set(sd * 0.98, 1.1, 0);
    bx(0.64, 0.14, 0.8, DARK, sd * 0.04, 0.14, 0, a); bx(0.54, 0.12, 0.7, PLATE, sd * 0.04, 0.25, 0, a); bx(0.42, 0.1, 0.58, TRIM, sd * 0.04, 0.34, 0, a);
    bx(0.64, 0.03, 0.03, glowMat, sd * 0.04, 0.2, -0.41, a); const sp = bx(0.08, 0.32, 0.08, TRIM, sd * 0.2, 0.55, 0, a); sp.rotation.z = -sd * 0.3;
    bx(0.36, 0.52, 0.36, PLATE, 0, -0.3, 0, a); bx(0.42, 0.18, 0.42, DARK, 0, -0.62, 0, a); bx(0.1, 0.1, 0.1, glowMat, sd * 0.2, -0.62, 0, a);
    bx(0.48, 0.52, 0.48, PLATE, 0, -0.96, 0, a); bx(0.52, 0.36, 0.12, DARK, 0, -0.96, -0.27, a); bx(0.1, 0.4, 0.5, IRON, sd * 0.27, -0.96, 0, a);
    for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.016, 5, 16), glowMat); c.rotation.x = Math.PI / 2; c.position.y = -0.82 - i * 0.14; a.add(c); }
    bx(0.52, 0.34, 0.52, DARK, 0, -1.32, 0, a);
    for (let i = 0; i < 4; i++) bx(0.1, 0.1, 0.06, TRIM, -0.18 + i * 0.12, -1.22, -0.3, a);
    bx(0.3, 0.04, 0.3, glowMat, 0, -1.5, 0, a);
    return a;
  };
  G.armL = mkArm(-1); G.armR = mkArm(1);
  // ---- storm halo behind the shoulders: a ring plus six floating blades that turn slowly
  const halo = new THREE.Group(); halo.position.set(0, 1.2, 0.8); tor.add(halo); G.halo = halo;
  const hr = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.045, 6, 36), glowMat); halo.add(hr);
  const blades = new THREE.Group(); halo.add(blades); G.blades = blades;
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, b = bx(0.1, 0.46, 0.05, i % 2 ? TRIM : whiteMat, Math.cos(a) * 1.15, Math.sin(a) * 1.15, 0, blades); b.rotation.z = a; }
  // ---- crackling sparks that jump around the arms and shoulders
  G.sparks = []; for (let i = 0; i < 12; i++) { const sp = box(0.04, 0.3, 0.04, whiteMat, 0, 0, 0); sp.visible = false; (i % 2 ? G.armL : G.armR).add(sp); G.sparks.push(sp); }
  // ---- storm shield bubble
  const sh = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: 0x45e8ff, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide })); sh.scale.set(1.9, 1.7, 1.9); sh.position.y = 1.0; sh.visible = false; root.add(sh); G.shield = sh;
  const shw = new THREE.Mesh(new THREE.SphereGeometry(1.01, 12, 8), new THREE.MeshBasicMaterial({ color: 0xbffbff, wireframe: true, transparent: true, opacity: 0.3 })); sh.add(shw); G.shieldWire = shw;
  return G;
}
const _ease = (x) => x * x * (3 - 2 * x), _cl = (x) => Math.max(0, Math.min(1, x));
// poses for each move: t = seconds since the move started
function golemTarget(k, t) {
  const P = { alx: 0, arx: 0, alz: 0, arz: 0, tx: 0, ty: 0, hx: 0, iy: 0, lk: 0 };
  if (k === 'slam') {
    if (t < 0.42) { const u = _ease(t / 0.42); P.alx = P.arx = -2.7 * u; P.tx = -0.28 * u; P.hx = -0.2 * u; }
    else if (t < 0.7) { const u = _ease((t - 0.42) / 0.28); P.alx = P.arx = -2.7 + 2.5 * u; P.tx = -0.28 + 0.65 * u; P.hx = 0.25 * u; P.iy = -0.06 * u; }
    else { const u = _ease(_cl((t - 0.7) / 0.5)); P.alx = P.arx = -0.2 * (1 - u); P.tx = 0.37 * (1 - u); }
  } else if (k === 'sweep') {
    const u = _cl(t / 0.3), v = _ease(_cl((t - 0.3) / 0.22)), w = _ease(_cl((t - 0.7) / 0.4));
    P.ty = (0.95 * _ease(u) - 1.9 * v + 0.95 * w) * 1; P.arz = 1.45 * (1 - w); P.alz = -1.45 * (1 - w); P.arx = -0.3; P.alx = -0.3;
  } else if (k === 'meteor') {
    const u = _ease(_cl(t / 0.45)), d = _ease(_cl((t - 1.9) / 0.4)); P.alx = P.arx = -2.9 * u * (1 - d); P.tx = -0.2 * u * (1 - d); P.hx = -0.5 * u * (1 - d); P.alz = -0.15 * u; P.arz = 0.15 * u;
  } else if (k === 'beam') {
    const u = _ease(_cl(t / 0.7)), d = _ease(_cl((t - 2.3) / 0.4)); P.tx = (t < 0.8 ? -0.25 * u : 0.12) * (1 - d); P.alz = -1.1 * (t < 0.8 ? u : 0) * (1 - d); P.arz = 1.1 * (t < 0.8 ? u : 0) * (1 - d);
    if (t >= 0.8) { P.alx = P.arx = -1.55 * (1 - d); P.alz = P.arz = 0; }
  } else if (k === 'leap') {
    const c = _ease(_cl(t / 0.22)), up = _ease(_cl((t - 0.22) / 0.2)); P.iy = -0.16 * c * (1 - up); P.lk = c * (1 - up); P.alx = P.arx = 0.9 * c * (1 - up) - 2.4 * up * _cl(1.4 - t);
  } else if (k === 'chain') {
    const u = _ease(_cl(t / 0.2)), d = _ease(_cl((t - 0.7) / 0.3)); P.arx = -1.5 * u * (1 - d); P.arz = 0.1; P.ty = -0.3 * u * (1 - d); P.alx = 0.3 * u * (1 - d);
  } else if (k === 'smite') {
    const u = _ease(_cl(t / 0.35)), d = _ease(_cl((t - 0.9) / 0.3)); P.alx = P.arx = -2.9 * u * (1 - d); P.hx = -0.45 * u * (1 - d); P.tx = -0.15 * u * (1 - d);
  } else if (k === 'vortex') {
    const u = _ease(_cl(t / 0.3)), d = _ease(_cl((t - 1.8) / 0.4)); P.alx = P.arx = -1.35 * u * (1 - d); P.alz = 0.8 * u * (1 - d); P.arz = -0.8 * u * (1 - d); P.tx = 0.2 * u * (1 - d) - 0.5 * _ease(_cl((t - 1.9) / 0.15)) * (1 - d); P.iy = -0.1 * u * (1 - d);
  } else if (k === 'nova') {
    const u = _ease(_cl(t / 0.65)), b = _ease(_cl((t - 0.7) / 0.12)), d = _ease(_cl((t - 1.1) / 0.5)); P.iy = -0.22 * u * (1 - b); P.alx = P.arx = 0.5 * u * (1 - b); P.alz = -1.55 * b * (1 - d); P.arz = 1.55 * b * (1 - d); P.tx = (0.3 * u * (1 - b) - 0.2 * b) * (1 - d); P.hx = -0.4 * b * (1 - d);
  } else if (k === 'storm') {
    const u = _ease(_cl(t / 0.5)), d = _ease(_cl((t - 4.8) / 0.5)); P.alx = P.arx = (-2.9 + Math.sin(t * 25) * 0.07) * u * (1 - d); P.alz = -0.5 * u * (1 - d); P.arz = 0.5 * u * (1 - d); P.hx = -0.6 * u * (1 - d);
  } else if (k === 'lance') {
    const u = _ease(_cl(t / 0.6)), d = _ease(_cl((t - 4.2) / 0.5)); P.alz = -1.5 * u * (1 - d); P.arz = 1.5 * u * (1 - d); P.hx = -0.3 * u * (1 - d); P.ty = t > 0.9 ? Math.sin((t - 0.9) * 2.2) * 1.4 * (1 - d) : 0;
  } else if (k === 'quake') {
    const u = _ease(_cl(t / 0.5)), v = _ease(_cl((t - 0.5) / 0.14)), d = _ease(_cl((t - 0.8) / 0.5)); P.alx = P.arx = (-3.0 * u + 3.5 * v) * (1 - d); P.tx = (-0.35 * u + 0.8 * v) * (1 - d); P.iy = -0.18 * v * (1 - d); P.hx = -0.3 * u * (1 - v);
  } else if (k === 'rend') {
    const u = _ease(_cl(t / 0.3)), d = _ease(_cl((t - 0.9) / 0.4)); P.iy = -0.2 * u * (1 - d); P.lk = u * (1 - d); P.alx = P.arx = (0.8 * u - 2.2 * _ease(_cl((t - 0.3) / 0.15))) * (1 - d); P.tx = -0.2 * _ease(_cl((t - 0.4) / 0.1)) * (1 - d) + 0.4 * _ease(_cl((t - 0.45) / 0.12)) * (1 - d);
  } else if (k === 'awaken') {
    const u = _ease(_cl(t / 0.6)), d = _ease(_cl((t - 2.6) / 0.6)); P.alz = -1.25 * u * (1 - d); P.arz = 1.25 * u * (1 - d); P.alx = P.arx = 0.5 * u * (1 - d); P.hx = -0.7 * u * (1 - d); P.tx = -0.3 * u * (1 - d); P.iy = Math.sin(t * 30) * 0.015 * (1 - d);
  } else if (k === 'shield') {
    const u = _ease(_cl(t / 0.3)), d = _ease(_cl((t - 3.9) / 0.5)); P.alx = P.arx = -1.25 * u * (1 - d); P.alz = 0.7 * u * (1 - d); P.arz = -0.7 * u * (1 - d); P.tx = 0.12 * u * (1 - d);
  }
  return P;
}
// advance the golem's animation. v = ground speed, anim = {k,t0} or null, hpf = 0..1 health left, shield = bool, now = seconds
function golemAwaken(G, on) { // awakened: the same golem, but brighter and ringed by a few floating blocks
  G.awake = on;
  if (on && !G.aw) {
    const aw = new THREE.Group(); G.aw = aw; G.group.add(aw);
    const orb = new THREE.Group(); orb.position.y = 1.2; aw.add(orb); G.orbit = orb;
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, c = box(0.22, 0.22, 0.22, i % 2 ? G.glowMat : new THREE.MeshBasicMaterial({ color: 0xeafcff }), Math.cos(a) * 1.75, Math.sin(a * 2) * 0.45, Math.sin(a) * 1.75); orb.add(c); }
  }
  if (G.aw) G.aw.visible = on;
}
export function animateGolem(G, dt, now, v, anim, hpf, shield, awake) {
  G.t += dt; G.ph += v * dt * 0.62;
  if (!!awake !== !!G.awake) golemAwaken(G, !!awake);
  if (G.aw && G.awake) { G.orbit.rotation.y += dt * 1.8; G.orbit.children.forEach((c, k) => { c.rotation.x += dt * 2; c.rotation.y += dt * 3; }); }
  const walk = Math.min(1, v / 4), sw = Math.sin(G.ph) * 0.6 * walk;
  const T = anim ? golemTarget(anim.k, now - anim.t0) : golemTarget('', 0), P = G.pose, kk = Math.min(1, dt * 14);
  for (const key in T) P[key] += (T[key] - P[key]) * kk;
  G.legL.rotation.x = sw + P.lk * -0.9; G.legR.rotation.x = -sw + P.lk * -0.9;
  G.legL.position.z = P.lk * -0.1; G.legR.position.z = P.lk * -0.1;
  G.inner.position.y = P.iy + Math.abs(Math.sin(G.ph)) * 0.05 * walk + 0.02 * Math.sin(G.t * 1.7);
  G.tor.rotation.x = P.tx + Math.sin(G.ph) * 0.03 * walk; G.tor.rotation.y = P.ty + Math.sin(G.ph) * 0.07 * walk;
  G.tor.scale.y = 1 + Math.sin(G.t * 1.6) * 0.012;
  G.armL.rotation.x = P.alx + sw * 0.7 + Math.sin(G.t * 1.2) * 0.03; G.armR.rotation.x = P.arx - sw * 0.7 - Math.sin(G.t * 1.2) * 0.03;
  G.armL.rotation.z = P.alz + 0.07; G.armR.rotation.z = P.arz - 0.07;
  G.headPivot.rotation.x = P.hx; G.headPivot.rotation.y = -P.ty * 0.5;
  G.halo.rotation.z += dt * 0.5; G.blades.rotation.z -= dt * 1.4;
  const charge = anim && anim.k === 'beam' && now - anim.t0 < 0.9 ? (now - anim.t0) / 0.9 : 0, firing = anim && anim.k === 'beam' && now - anim.t0 >= 0.8 && now - anim.t0 < 2.4;
  const pulse = 1 + Math.sin(G.t * 4) * 0.09 + (1 - hpf) * 0.25 + charge * 1.2 + (firing ? 0.9 : 0);
  G.core.scale.setScalar(pulse); G.coreHalo.scale.setScalar(pulse * (1 + Math.sin(G.t * 7) * 0.12)); G.core.rotation.y += dt * 2; G.core.rotation.x += dt * 1.2; G.ring.rotation.z += dt * (1.5 + (1 - hpf) * 3);
  if (G.awake) G.glowMat.color.setHSL(0.52 + (1 - hpf) * 0.3 + Math.sin(G.t * 3) * 0.03, 1, 0.68); else G.glowMat.color.setHSL(0.52 + (1 - hpf) * 0.3, 1, 0.58); // cyan when healthy, shifting to violet as it gets angrier
  G.shield.visible = !!shield; if (shield) { G.shield.rotation.y += dt * 0.6; G.shield.scale.set(1.9 + Math.sin(G.t * 9) * 0.03, 1.7, 1.9); }
  for (const sp of G.sparks) { if (Math.random() < dt * 14) { sp.visible = !sp.visible; sp.position.set((Math.random() - 0.5) * 0.7, -0.2 - Math.random() * 1.3, (Math.random() - 0.5) * 0.7); sp.rotation.set(Math.random() * 3, 0, Math.random() * 3); } }
}
