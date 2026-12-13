import * as THREE from 'three';
import { TEAM_COLOR } from './data.js';

const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({
  color, roughness: opts.rough ?? 0.62, metalness: opts.metal ?? 0.12,
  emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.ei ?? 1,
  flatShading: !!opts.flat, transparent: !!opts.transparent,
  opacity: opts.opacity ?? 1, side: opts.side ?? THREE.FrontSide,
});

const glowMat = (color, opacity = 0.85) => new THREE.MeshBasicMaterial({
  color, transparent: true, opacity, blending: THREE.AdditiveBlending,
  depthWrite: false, side: THREE.DoubleSide,
});

function box(w, h, d, m, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
function cyl(rt, rb, h, m, seg = 8, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
function sph(r, m, x = 0, y = 0, z = 0, seg = 12) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 3)), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

// ---------------- 武器 ----------------
function makeWeapon(type, color, accent) {
  const g = new THREE.Group();
  const steel = mat(0xd8e4ee, { rough: 0.28, metal: 0.85 });
  const dark = mat(0x2a2f3a, { rough: 0.5, metal: 0.5 });
  const glow = glowMat(color, 0.9);
  if (type === 'sword' || type === 'greatsword' || type === 'dagger') {
    const long = type === 'greatsword' ? 2.6 : type === 'dagger' ? 1.0 : 1.9;
    const blade = box(type === 'greatsword' ? 0.34 : 0.14, long, type === 'greatsword' ? 0.1 : 0.06, steel, 0, long / 2 + 0.2, 0);
    g.add(blade);
    g.add(box(0.44, 0.1, 0.14, dark, 0, 0.2, 0));
    g.add(cyl(0.06, 0.06, 0.34, dark, 6, 0, 0.02, 0));
    const edge = box(type === 'greatsword' ? 0.1 : 0.05, long * 0.92, 0.02, glow, 0, long / 2 + 0.24, 0.05);
    g.add(edge);
  } else if (type === 'staff' || type === 'brush') {
    g.add(cyl(0.05, 0.07, 2.4, dark, 6, 0, 1.2, 0));
    const orb = sph(type === 'brush' ? 0.24 : 0.26, new THREE.MeshStandardMaterial({
      color, emissive: color, emissiveIntensity: 2.2, roughness: 0.3,
    }), 0, 2.5, 0);
    g.add(orb);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.025, 4, 22), glowMat(accent, 0.85));
    halo.position.y = 2.5;
    halo.rotation.x = Math.PI / 2;
    g.add(halo);
  } else if (type === 'bow' || type === 'crossbow') {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.05, 6, 20, Math.PI * 1.15), mat(0x7a5230, { rough: 0.5 }));
    arc.rotation.z = Math.PI / 2 + 0.3;
    arc.position.y = 1.3;
    g.add(arc);
    const string = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.62, 0.72, 0), new THREE.Vector3(0.05, 1.3, 0), new THREE.Vector3(-0.62, 1.88, 0),
    ]), new THREE.LineBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: 0.6 }));
    g.add(string);
    if (type === 'crossbow') {
      g.add(box(1.3, 0.09, 0.09, dark, 0.2, 1.3, 0));
      const bolt = box(0.05, 0.05, 0.9, glow, 0.5, 1.3, 0);
      bolt.rotation.x = Math.PI / 2;
      g.add(bolt);
    }
  } else if (type === 'shield' || type === 'bulwark') {
    const big = type === 'bulwark';
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(big ? 0.95 : 0.72, big ? 0.95 : 0.72, 0.12, 18), mat(0x9a8a5a, { rough: 0.45, metal: 0.6 }));
    sh.rotation.x = Math.PI / 2;
    sh.position.set(0, 1.3, 0.1);
    g.add(sh);
    const boss = sph(big ? 0.3 : 0.2, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.4 }), 0, 1.3, 0.2);
    g.add(boss);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(big ? 0.95 : 0.72, 0.05, 4, 26), glowMat(accent, 0.5));
    rim.position.set(0, 1.3, 0.12);
    g.add(rim);
  } else if (type === 'fan') {
    for (let i = 0; i < 7; i++) {
      const a = -0.7 + i * 0.23;
      const rib = box(0.035, 1.0, 0.02, mat(0x2a5a4a, { rough: 0.5 }), 0, 0.5, 0);
      rib.rotation.z = a;
      g.add(rib);
    }
    const web = new THREE.Mesh(new THREE.CircleGeometry(0.95, 16, -0.7, 1.45), glowMat(color, 0.55));
    web.position.set(0, 1.0, 0.02);
    g.add(web);
  }
  return g;
}

// ---------------- 英雄 ----------------
export function makeHeroModel(def) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const skin = mat(def.skin ?? 0xf0c8a8, { rough: 0.55 });
  const cloth = mat(def.cloth, { rough: 0.72 });
  const armor = mat(def.color, { rough: 0.4, metal: 0.45 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: def.accent, emissive: def.accent, emissiveIntensity: 0.9, roughness: 0.35, metalness: 0.3,
  });
  const hairMat = mat(def.hair ?? 0x1b1b22, { rough: 0.5 });
  const s = (def.scale ?? 1) * 1.3;

  // 腿
  const legs = [];
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.18, 0.92, 0);
    hip.add(cyl(0.11, 0.09, 0.5, cloth, 6, 0, -0.25, 0));
    const knee = new THREE.Group();
    knee.position.y = -0.5;
    knee.add(cyl(0.08, 0.07, 0.4, cloth, 6, 0, -0.2, 0));
    knee.add(box(0.16, 0.12, 0.3, armor, 0, -0.42, 0.06));
    hip.add(knee);
    body.add(hip);
    legs.push(hip);
  }

  // 下摆
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.56, 0.95, 12, 1, true), cloth);
  skirt.position.y = 0.62;
  skirt.castShadow = true;
  body.add(skirt);
  const skirtGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.57, 0.06, 12, 1, true), glowMat(def.accent, 0.5));
  skirtGlow.position.y = 0.18;
  body.add(skirtGlow);

  // 躯干
  body.add(cyl(0.24, 0.3, 0.72, cloth, 10, 0, 1.32, 0));
  const chest = box(0.5, 0.44, 0.34, armor, 0, 1.52, 0.02);
  body.add(chest);
  const emblem = new THREE.Mesh(new THREE.CircleGeometry(0.1, 12), glowMat(def.accent, 0.9));
  emblem.position.set(0, 1.55, 0.2);
  body.add(emblem);

  // 肩甲
  for (const side of [-1, 1]) {
    const pad = sph(0.2, armor, side * 0.42, 1.68, 0, 10);
    pad.scale.set(1.25, 0.85, 1.1);
    body.add(pad);
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.3, 5), accentMat);
    spike.position.set(side * 0.48, 1.84, 0);
    spike.rotation.z = side * 0.5;
    body.add(spike);
  }

  // 手臂
  const arms = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.36, 1.62, 0);
    shoulder.add(cyl(0.08, 0.075, 0.5, skin, 6, 0, -0.25, 0));
    const fore = new THREE.Group();
    fore.position.y = -0.5;
    fore.add(cyl(0.075, 0.065, 0.42, skin, 6, 0, -0.21, 0));
    fore.add(box(0.15, 0.16, 0.17, armor, 0, -0.44, 0));
    shoulder.add(fore);
    body.add(shoulder);
    arms.push({ shoulder, fore });
  }

  // 头 + 发
  const head = new THREE.Group();
  head.position.y = 2.06;
  head.add(sph(0.235, skin, 0, 0, 0, 14));
  const hair = sph(0.255, hairMat, 0, 0.05, -0.03, 12);
  hair.scale.set(1.02, 0.95, 1.0);
  head.add(hair);
  const knot = sph(0.1, hairMat, 0, 0.22, -0.1, 8);
  head.add(knot);
  const eyes = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.05), new THREE.MeshBasicMaterial({ color: 0x101018 }));
  eyes.position.set(0, 0.02, 0.22);
  head.add(eyes);
  // 背后的长发
  const longHair = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.1, 0.7, 8, 1, true), hairMat);
  longHair.position.set(0, -0.25, -0.14);
  longHair.rotation.x = 0.22;
  head.add(longHair);
  body.add(head);

  // 披风
  let cape = null, capeGeo = null;
  if (def.cape) {
    capeGeo = new THREE.PlaneGeometry(0.78, 1.25, 5, 6);
    const capeMat = new THREE.MeshStandardMaterial({
      color: def.color, roughness: 0.8, side: THREE.DoubleSide,
      emissive: def.color, emissiveIntensity: 0.12,
    });
    cape = new THREE.Mesh(capeGeo, capeMat);
    cape.position.set(0, 1.45, -0.24);
    cape.castShadow = true;
    body.add(cape);
  }

  // 武器
  const weapon = makeWeapon(def.weapon, def.color, def.accent);
  weapon.scale.setScalar(0.82);
  weapon.position.set(0, -0.46, 0);
  weapon.rotation.x = 0.2;
  arms[1].fore.add(weapon);
  // 左手持盾类
  if (def.weapon === 'shield' || def.weapon === 'bulwark') {
    arms[0].fore.add(weapon.clone());
  }

  // 队伍光环
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.12, 1.4, 48), glowMat(0x4fc3ff, 0.32));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  root.add(ring);
  const runeRing = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.022, 4, 56), glowMat(0xffffff, 0.14));
  runeRing.rotation.x = Math.PI / 2;
  runeRing.position.y = 0.06;
  root.add(runeRing);

  // 受击闪光
  const flash = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 8), glowMat(0xff8a6a, 0));
  flash.position.y = 1.35;
  root.add(flash);

  root.scale.setScalar(s);
  return {
    group: root, body, legs, arms, head, cape, capeGeo, weapon, skirt,
    ring, runeRing, flash, headBaseY: 2.06, height: 2.5 * s, baseScale: s,
  };
}

// ---------------- 小兵 ----------------
export function makeMinionModel(team, type) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const tc = TEAM_COLOR[team];
  const cloth = mat(tc, { rough: 0.8 });
  const metal = mat(0x8a93a0, { rough: 0.45, metal: 0.6 });
  const dark = mat(0x2a2a30, { rough: 0.8 });
  const skin = mat(0xd8b090, { rough: 0.7 });
  const glow = glowMat(tc, 0.7);

  const legs = [];
  for (const side of [-1, 1]) {
    const leg = cyl(0.09, 0.08, 0.55, dark, 6, side * 0.13, 0.28, 0);
    body.add(leg);
    legs.push(leg);
  }
  const torso = cyl(0.2, 0.26, 0.62, cloth, 8, 0, 0.82, 0);
  body.add(torso);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.03, 4, 14), glow);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.62;
  body.add(belt);
  const head = sph(0.18, skin, 0, 1.3, 0, 10);
  body.add(head);
  const helm = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.26, 8), metal);
  helm.position.y = 1.45;
  body.add(helm);
  // 肩
  for (const side of [-1, 1]) body.add(sph(0.13, metal, side * 0.24, 1.05, 0, 8));
  // 武器
  const arm = new THREE.Group();
  arm.position.set(0.28, 1.0, 0.08);
  body.add(arm);
  if (type === 'melee') {
    arm.add(box(0.06, 0.9, 0.12, metal, 0, -0.42, 0));
    arm.add(box(0.05, 0.7, 0.05, glow, 0, -0.4, 0.05));
  } else if (type === 'ranged') {
    arm.add(cyl(0.035, 0.045, 1.1, dark, 6, 0, -0.3, 0));
    const orb = sph(0.1, new THREE.MeshStandardMaterial({ color: tc, emissive: tc, emissiveIntensity: 2 }), 0, 0.3, 0);
    arm.add(orb);
  } else {
    // 攻城车
    body.scale.setScalar(1.55);
    body.add(box(0.9, 0.5, 1.3, dark, 0, 0.75, 0));
    const barrel = cyl(0.14, 0.14, 0.9, metal, 8, 0, 0.95, 0.5);
    barrel.rotation.x = Math.PI / 2;
    body.add(barrel);
    const wheelMat = mat(0x3a2f28, { rough: 0.9 });
    for (const side of [-1, 1]) for (const z of [-0.4, 0.4]) {
      const w = cyl(0.3, 0.3, 0.12, wheelMat, 12, side * 0.5, 0.3, z);
      w.rotation.z = Math.PI / 2;
      body.add(w);
    }
    legs.length = 0;
  }

  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 24), glowMat(tc, 0.28));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  root.add(ring);
  return { group: root, body, legs, head, arms: [{ shoulder: arm, fore: arm }], ring, runeRing: ring, flash: null, height: type === 'siege' ? 2.2 : 1.7 };
}

// ---------------- 防御塔 ----------------
export function makeTowerModel(team, tier = 0) {
  const root = new THREE.Group();
  const tc = TEAM_COLOR[team];
  const stone = mat(0xa6b2a8, { rough: 0.88 });
  const dark = mat(0x4a5650, { rough: 0.9 });
  const gold = mat(0xc8a45a, { rough: 0.35, metal: 0.7 });
  const glow = new THREE.MeshStandardMaterial({ color: tc, emissive: tc, emissiveIntensity: 1.5, roughness: 0.3 });

  const base = cyl(2.0, 2.5, 1.2, stone, 8, 0, 0.6, 0);
  root.add(base);
  const step = cyl(1.7, 2.0, 0.4, dark, 8, 0, 1.35, 0);
  root.add(step);
  const trunk = cyl(1.2, 1.55, 4.0, stone, 8, 0, 3.4, 0);
  root.add(trunk);
  // 塔身棱线
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const rib = box(0.14, 3.2, 0.14, gold, Math.cos(a) * 1.36, 3.2, Math.sin(a) * 1.36);
    rib.rotation.y = -a;
    root.add(rib);
  }
  const eave1 = cyl(2.55, 1.6, 0.55, dark, 8, 0, 5.35, 0);
  root.add(eave1);
  const eave2 = cyl(1.95, 1.1, 0.5, gold, 8, 0, 6.4, 0);
  root.add(eave2);
  const core = sph(0.64, glow, 0, 8.2, 0, 16);
  root.add(core);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.04, 4, 28), glowMat(tc, 0.85));
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 8.2;
  root.add(halo);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const lamp = sph(0.16, new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffb060, emissiveIntensity: 1.6 }), Math.cos(a) * 1.55, 4.85, Math.sin(a) * 1.55, 8);
    root.add(lamp);
  }
  const trim = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.05, 4, 32), glowMat(tc, 0.6));
  trim.rotation.x = Math.PI / 2;
  trim.position.y = 6.65;
  root.add(trim);
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.5, 40), glowMat(tc, 0.25));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  root.add(ring);
  root.scale.setScalar(tier === 1 ? 0.92 : 1);
  return { group: root, core, halo, ring, runeRing: halo, body: root, legs: [], flash: null, height: 9 };
}

// ---------------- 水晶 ----------------
export function makeCrystalModel(team) {
  const root = new THREE.Group();
  const tc = TEAM_COLOR[team];
  const stone = mat(0x8d9a92, { rough: 0.85 });
  const gold = mat(0xd8b46a, { rough: 0.3, metal: 0.75 });
  const gemColor = new THREE.Color(tc).multiplyScalar(0.5);
  const crystalMat = new THREE.MeshStandardMaterial({
    color: gemColor, emissive: tc, emissiveIntensity: 0.7, roughness: 0.18, metalness: 0.2,
    transparent: true, opacity: 0.95, flatShading: true,
  });

  root.add(cyl(3.6, 4.2, 0.8, stone, 10, 0, 0.4, 0));
  root.add(cyl(2.8, 3.6, 0.5, gold, 10, 0, 1.0, 0));
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.5, 0), crystalMat);
  core.position.y = 3.4;
  core.scale.set(1, 1.7, 1);
  core.userData.baseScale = { x: 1, y: 1.7, z: 1 };
  core.castShadow = true;
  root.add(core);
  const inner = new THREE.Mesh(new THREE.OctahedronGeometry(2.2, 0), new THREE.MeshBasicMaterial({
    color: tc, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  inner.position.y = 3.4;
  inner.scale.set(1, 1.6, 1);
  root.add(inner);
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.06, 4, 60), glowMat(tc, 0.75));
  ring1.rotation.x = Math.PI / 2.4;
  ring1.position.y = 3.4;
  root.add(ring1);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.04, 4, 60), glowMat(0xffffff, 0.4));
  ring2.rotation.set(Math.PI / 2, 0, Math.PI / 3);
  ring2.position.y = 3.4;
  root.add(ring2);
  const shield = new THREE.Mesh(new THREE.SphereGeometry(4.6, 24, 16), new THREE.MeshBasicMaterial({
    color: 0xbfe8ff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending,
    depthWrite: false, wireframe: true,
  }));
  shield.position.y = 3.0;
  root.add(shield);
  const light = new THREE.PointLight(tc, 2.4, 20, 2);
  light.position.y = 3.6;
  root.add(light);
  return { group: root, core, inner, ring1, ring2, shield, light, body: root, legs: [], flash: null, height: 7 };
}

// ---------------- 野怪 ----------------
export function makeMonsterModel(kind) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  if (kind === 'wolf') {
    const fur = mat(0x5b4a6b, { rough: 0.9, flat: true });
    body.add(sph(0.55, fur, 0, 0.6, 0)); 
    const b = body.children[0];
    b.scale.set(1.0, 0.8, 1.5);
    const head = new THREE.Group();
    head.position.set(0, 0.85, 0.62);
    head.add(sph(0.3, fur, 0, 0, 0, 10));
    const snout = box(0.22, 0.2, 0.34, fur, 0, -0.08, 0.3);
    head.add(snout);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
    for (const s of [-1, 1]) head.add(sph(0.05, new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffb040, emissiveIntensity: 2 }), s * 0.13, 0.06, 0.24, 6));
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 4), fur);
      ear.position.set(s * 0.18, 0.26, -0.02);
      head.add(ear);
    }
    body.add(head);
    body.userData.head = head;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = cyl(0.09, 0.07, 0.55, mat(0x3f3448, { rough: 0.9 }), 5, sx * 0.3, 0.28, sz * 0.42);
      body.add(leg);
    }
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.7, 5), fur);
    tail.position.set(0, 0.75, -0.8);
    tail.rotation.x = -0.9;
    body.add(tail);
  } else if (kind === 'golem' || kind === 'boar' || kind === 'boss') {
    const rock = mat(kind === 'boar' ? 0x8a5a3a : 0x6b7a6a, { rough: 0.95, flat: true });
    const big = kind === 'boss';
    const scale = kind === 'golem' ? 1.3 : kind === 'boar' ? 0.95 : 2.4;
    body.scale.setScalar(scale);
    body.add(sph(big ? 0.9 : 0.62, rock, 0, big ? 1.5 : 0.9, 0));
    const head = sph(big ? 0.55 : 0.35, rock, 0, big ? 1.9 : 1.25, big ? 0.7 : 0.5, 10);
    body.add(head);
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0xff6a3c, emissive: 0xff4a1c, emissiveIntensity: 2.4 });
    for (const s of [-1, 1]) body.add(sph(0.06, eyeMat, s * 0.16, big ? 1.95 : 1.3, big ? 0.95 : 0.75, 6));
    if (kind === 'boar' || kind === 'boss') {
      for (const s of [-1, 1]) {
        const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.5, 5), mat(0xf0e0c0, { rough: 0.4 }));
        tusk.position.set(s * 0.24, big ? 1.7 : 1.1, big ? 0.95 : 0.72);
        tusk.rotation.x = 1.1;
        tusk.rotation.z = s * 0.2;
        body.add(tusk);
      }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      body.add(cyl(0.14, 0.1, big ? 1.0 : 0.6, rock, 6, sx * (big ? 0.5 : 0.32), big ? 0.5 : 0.3, sz * (big ? 0.5 : 0.3)));
    }
    if (big) {
      const crown = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.07, 4, 20), glowMat(0xffb060, 0.9));
      crown.position.y = 2.6;
      crown.rotation.x = Math.PI / 2.6;
      body.add(crown);
    }
  } else {
    // hawk
    const feather = mat(0x3f7a9a, { rough: 0.8, flat: true });
    body.add(sph(0.4, feather, 0, 0.9, 0));
    const head = sph(0.24, feather, 0, 1.2, 0.32, 10);
    body.add(head);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.3, 5), mat(0xffc060, { rough: 0.5 }));
    beak.position.set(0, 1.18, 0.55);
    beak.rotation.x = Math.PI / 2;
    body.add(beak);
    for (const s of [-1, 1]) {
      const wing = box(0.9, 0.06, 0.5, feather, s * 0.55, 1.0, -0.05);
      wing.rotation.z = s * 0.25;
      body.add(wing);
      body.userData[s > 0 ? 'wingR' : 'wingL'] = wing;
    }
  }
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 28), glowMat(0xffb060, 0.18));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  root.add(ring);
  return { group: root, body, legs: [], head: null, ring, runeRing: ring, flash: null, height: 2.4, kindOf: kind };
}

// ---------------- 动画 ----------------
const lerp = (a, b, t) => a + (b - a) * t;

export function updateModelVisual(u, dt) {
  const m = u.model;
  if (!m) return;
  const a = u.anim;
  a.t = (a.t || 0) + dt;
  const t = a.t;
  a.run = a.run || 0;
  a.atk = a.atk || 0;
  a.cast = a.cast || 0;
  a.dead = a.dead || 0;
  a.hitT = a.hitT || 0;

  if (!u.alive) {
    a.dead = Math.min(1, a.dead + dt * 2.2);
    const e = 1 - Math.pow(1 - a.dead, 2);
    m.body.rotation.x = -1.35 * e;
    m.body.position.y = -0.15 * e;
    m.ring.material.opacity = 0.2 * (1 - e);
    m.runeRing.material.opacity = 0.15 * (1 - e);
    return;
  }

  const moving = (u._moveSpeed || 0) > 0.1;
  a.run = lerp(a.run, moving ? 1 : 0, Math.min(1, dt * 9));
  a.atk = Math.max(0, a.atk - dt);
  a.cast = Math.max(0, a.cast - dt);
  a.hitT = Math.max(0, (a.hitT || 0) - dt);

  const swing = Math.sin(t * 10.5) * 0.62 * a.run;
  if (m.legs && m.legs.length >= 2) {
    m.legs[0].rotation.x = swing;
    m.legs[1].rotation.x = -swing;
  }
  const bob = Math.abs(Math.sin(t * 10.5)) * 0.055 * a.run;
  const isStructure = u.kind === 'tower' || u.kind === 'crystal';
  if (!isStructure) {
    m.body.position.y = bob;
    m.body.position.x = 0;
  }

  // 上半身
  const atkE = a.atk > 0 ? Math.sin((1 - a.atk / 0.42) * Math.PI) : 0;
  const castE = a.cast > 0 ? Math.sin((1 - a.cast / 0.5) * Math.PI) : 0;
  if (!isStructure) {
    m.body.rotation.y = 0;
    m.body.rotation.z = (swing * 0.03) + (atkE * -0.08);
    m.body.rotation.x = a.run * 0.07 + castE * -0.1;
  }

  if (m.arms && m.arms.length >= 2 && m.arms[0].shoulder !== m.arms[1].shoulder) {
    const [L, R] = m.arms;
    L.shoulder.rotation.x = -swing * 0.7;
    R.shoulder.rotation.x = swing * 0.7;
    L.shoulder.rotation.z = 0.16;
    R.shoulder.rotation.z = -0.16;
    if (atkE > 0) {
      R.shoulder.rotation.x = -1.5 * atkE + 0.3;
      R.shoulder.rotation.z = -0.5 * atkE;
      R.fore.rotation.x = -0.5 * atkE;
    } else {
      R.fore.rotation.x = -0.2;
    }
    if (castE > 0) {
      R.shoulder.rotation.x = -2.0 * castE;
      L.shoulder.rotation.x = -1.6 * castE;
      R.shoulder.rotation.z = -0.35;
      L.shoulder.rotation.z = 0.35;
    }
  }

  // 披风 CPU 摆动
  if (m.capeGeo) {
    const pos = m.capeGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      const wave = Math.sin(t * 3.2 + y * 3.2 + x * 2.0) * 0.05
        + Math.sin(t * 5.1 + x * 4.0) * 0.025
        + a.run * 0.18 * (0.5 - y);
      pos.setZ(i, wave);
    }
    pos.needsUpdate = true;
    m.capeGeo.computeVertexNormals();
  }

  if (m.head) m.head.rotation.y = Math.sin(t * 0.8) * 0.12 * (1 - a.run);

  // 受击闪光
  if (m.flash) m.flash.material.opacity = a.hitT > 0 ? a.hitT * 2.2 : 0;

  // 光环
  if (m.ring) {
    const pulse = 0.85 + Math.sin(t * 2.4) * 0.15;
    m.ring.scale.setScalar(pulse * (u.kind === 'hero' ? 1 : 0.9));
  }
  if (m.runeRing) {
    m.runeRing.rotation.z += dt * (u.kind === 'hero' ? 0.9 : 0.4);
    m.runeRing.material.opacity = 0.3 + Math.sin(t * 2) * 0.1;
  }
  if (m.halo) m.halo.rotation.z += dt * 1.4;
  if (m.core) {
    const bs = m.core.userData.baseScale;
    const s = 1 + Math.sin(t * 2.2) * 0.04;
    if (bs) m.core.scale.set(bs.x * s, bs.y * s, bs.z * s);
    else m.core.scale.setScalar(s);
    m.core.rotation.y += dt * 0.6;
  }
  if (m.inner) m.inner.rotation.y -= dt * 0.4;
  if (m.ring1) m.ring1.rotation.z += dt * 0.7;
  if (m.ring2) m.ring2.rotation.z -= dt * 0.5;
  if (m.shield) {
    m.shield.rotation.y += dt * 0.3;
    m.shield.rotation.x = Math.sin(t * 0.5) * 0.08;
    m.shield.material.opacity = u.shielded === false ? 0 : 0.045 + Math.sin(t * 2) * 0.018;
    m.shield.scale.setScalar(1 + Math.sin(t * 1.4) * 0.02);
  }
  // 鸟翼
  if (m.kindOf === 'hawk') {
    const w = Math.sin(t * 8) * 0.5;
    if (m.body.userData.wingL) m.body.userData.wingL.rotation.z = 0.25 + w;
    if (m.body.userData.wingR) m.body.userData.wingR.rotation.z = -0.25 - w;
    m.body.position.y = 0.9 + Math.sin(t * 3) * 0.12;
  }
  if (m.kindOf === 'wolf' || m.kindOf === 'boar' || m.kindOf === 'boss') {
    m.body.rotation.x = Math.sin(t * 8) * 0.03 * a.run;
  }
}

export function setTeamTint(u, color) {
  if (!u.model || !u.model.ring) return;
  u.model.ring.material.color.setHex(color);
  if (u.model.runeRing) u.model.runeRing.material.color.setHex(color);
}
