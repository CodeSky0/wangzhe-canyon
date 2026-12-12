import * as THREE from 'three';
import { TEAM_COLOR } from './data.js';

const std = (color, opts = {}) => new THREE.MeshStandardMaterial({
  color, roughness: 0.62, metalness: 0.18, ...opts,
});

function emissive(color, intensity = 1.4) {
  return new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: intensity, roughness: 0.35, metalness: 0.1,
  });
}

function addShadow(obj) {
  obj.castShadow = true;
  obj.receiveShadow = true;
  return obj;
}

let blobTex = null;
function getBlobTex() {
  if (blobTex) return blobTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0, 'rgba(0,0,0,0.85)');
  rg.addColorStop(0.45, 'rgba(0,0,0,0.45)');
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, 128, 128);
  blobTex = new THREE.CanvasTexture(c);
  return blobTex;
}

export function addBlobShadow(group, radius = 0.9, opacity = 0.5) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), new THREE.MeshBasicMaterial({
    map: getBlobTex(), transparent: true, opacity, depthWrite: false, color: 0x000000,
  }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.025;
  mesh.renderOrder = 1;
  group.add(mesh);
  return mesh;
}

export function buildHeroModel(def, team) {
  const c = def.colors;
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const clothMat = std(c.cloth, { roughness: 0.72 });
  const armorMat = std(c.armor, { roughness: 0.42, metalness: 0.55 });
  const trimMat = std(c.trim, { roughness: 0.3, metalness: 0.85 });
  const skinMat = std(c.skin, { roughness: 0.75 });
  const hairMat = std(c.hair, { roughness: 0.55 });

  const torso = addShadow(new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.62, 6, 14), clothMat));
  torso.position.y = 1.38;
  torso.scale.set(1.06, 1, 0.82);
  body.add(torso);

  const chest = addShadow(new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.42, 0.38), armorMat));
  chest.position.set(0, 1.6, 0.02);
  body.add(chest);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.4), trimMat);
  belt.position.set(0, 1.08, 0);
  body.add(belt);

  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.44, 0.62, 12, 1, true), clothMat);
  skirt.position.y = 0.82;
  body.add(skirt);

  const head = addShadow(new THREE.Mesh(new THREE.SphereGeometry(0.255, 20, 16), skinMat));
  head.position.set(0, 1.96, 0.015);
  body.add(head);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.275, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
  hair.position.set(0, 1.985, -0.01);
  hair.rotation.x = -0.12;
  body.add(hair);

  const queue = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.42, 4, 8), hairMat);
  queue.position.set(0, 1.72, -0.26);
  queue.rotation.x = 0.3;
  body.add(queue);

  const shoulderGeo = new THREE.SphereGeometry(0.18, 14, 12);
  const shL = addShadow(new THREE.Mesh(shoulderGeo, armorMat));
  shL.position.set(-0.36, 1.74, 0);
  shL.scale.set(1.1, 0.85, 1.1);
  body.add(shL);
  const shR = shL.clone();
  shR.position.x = 0.36;
  body.add(shR);

  const armL = new THREE.Group();
  armL.position.set(-0.36, 1.7, 0);
  const armLMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.46, 4, 8), c.armor && def.role === '法师' ? clothMat : armorMat);
  armLMesh.position.y = -0.3;
  addShadow(armLMesh);
  armL.add(armLMesh);
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), skinMat);
  handL.position.y = -0.6;
  armL.add(handL);
  body.add(armL);

  const armR = new THREE.Group();
  armR.position.set(0.36, 1.7, 0);
  const armRMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.46, 4, 8), armorMat);
  armRMesh.position.y = -0.3;
  addShadow(armRMesh);
  armR.add(armRMesh);
  const handR = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), skinMat);
  handR.position.y = -0.6;
  armR.add(handR);
  body.add(armR);

  const legGeo = new THREE.CapsuleGeometry(0.105, 0.44, 4, 8);
  const legL = new THREE.Group();
  legL.position.set(-0.16, 0.78, 0);
  const lmL = new THREE.Mesh(legGeo, std(0x1b1f27, { roughness: 0.7 }));
  lmL.position.y = -0.34;
  addShadow(lmL);
  legL.add(lmL);
  const footL = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.12, 0.3), std(0x11141a));
  footL.position.set(0, -0.64, 0.07);
  legL.add(footL);
  body.add(legL);

  const legR = legL.clone();
  legR.position.x = 0.16;
  body.add(legR);

  const cape = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 1.1, 1, 4), new THREE.MeshStandardMaterial({
    color: c.armor, roughness: 0.85, side: THREE.DoubleSide, transparent: true, opacity: 0.95,
  }));
  cape.position.set(0, 1.35, -0.3);
  cape.rotation.x = 0.12;
  body.add(cape);

  const weapon = new THREE.Group();
  const accentMat = emissive(c.accent, 1.8);
  if (def.weapon === 'sword') {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.075, 1.35, 0.16), accentMat);
    blade.position.y = 0.72;
    weapon.add(blade);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.12), trimMat);
    guard.position.y = 0.06;
    weapon.add(guard);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.26, 8), std(0x1d2028));
    grip.position.y = -0.1;
    weapon.add(grip);
    armR.add(weapon);
    weapon.position.set(0, -0.62, 0.06);
    weapon.rotation.set(-1.15, 0, 0.25);
  } else if (def.weapon === 'staff') {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 1.85, 8), trimMat);
    pole.position.y = 0.5;
    weapon.add(pole);
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), accentMat);
    orb.position.y = 1.46;
    weapon.add(orb);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.022, 8, 32), accentMat);
    ring.position.y = 1.46;
    weapon.add(ring);
    armR.add(weapon);
    weapon.position.set(0, -0.62, 0.06);
    weapon.rotation.set(-0.2, 0, -0.16);
  } else if (def.weapon === 'bow') {
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 8, 28, Math.PI * 1.25), emissive(c.weapon, 1.2));
    bow.rotation.z = Math.PI * 0.62;
    weapon.add(bow);
    const str = new THREE.Mesh(new THREE.BoxGeometry(0.012, 1.2, 0.012), emissive(0xffffff, 0.8));
    str.position.x = 0.06;
    weapon.add(str);
    armL.add(weapon);
    weapon.position.set(-0.05, -0.68, 0.12);
    weapon.rotation.set(-0.1, 0, 0.1);
  } else if (def.weapon === 'daggers') {
    for (const arm of [armL, armR]) {
      const d = new THREE.Group();
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.62, 4), emissive(c.weapon, 1.6));
      blade.position.y = 0.2;
      blade.rotation.x = Math.PI;
      d.add(blade);
      const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.18, 6), std(0x2a2038));
      hilt.position.y = -0.15;
      d.add(hilt);
      d.position.set(0, -0.62, 0.08);
      d.rotation.x = -0.5;
      arm.add(d);
    }
  } else if (def.weapon === 'hammer') {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.5, 8), std(0x2b2622));
    handle.position.y = 0.45;
    weapon.add(handle);
    const hb = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.36), armorMat);
    hb.position.y = 1.16;
    weapon.add(hb);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.17, 0), accentMat);
    gem.position.set(0, 1.16, 0.2);
    weapon.add(gem);
    armR.add(weapon);
    weapon.position.set(0, -0.62, 0.05);
    weapon.rotation.set(-0.35, 0, 0.12);
  }

  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.72, 40), new THREE.MeshBasicMaterial({
    color: TEAM_COLOR[team], transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  group.add(ring);
  addBlobShadow(group, 0.95, 0.55);

  group.scale.setScalar(1.2);

  return {
    group, body, ring, torso, head, cape, armL, armR, legL, legR, weapon,
    hairMat, glowMat: accentMat, ringMat: ring.material,
  };
}

export function buildMinionModel(team, type, small = false) {
  const group = new THREE.Group();
  const teamColor = TEAM_COLOR[team];
  const cloth = std(team === 0 ? 0x4a8fd8 : 0xd05a3f, { roughness: 0.7 });
  const armor = std(0x6b6a63, { roughness: 0.5, metalness: 0.6 });
  const body = new THREE.Group();
  group.add(body);

  const torso = addShadow(new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.5, 5, 10), cloth));
  torso.position.y = 1.02;
  body.add(torso);

  const head = addShadow(new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), std(0xd8b28f)));
  head.position.y = 1.52;
  body.add(head);

  const helm = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.28, 10), armor);
  helm.position.y = 1.68;
  body.add(helm);

  const legL = new THREE.Group();
  legL.position.set(-0.13, 0.62, 0);
  const lm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.34, 3, 6), std(0x23262e));
  lm.position.y = -0.24;
  legL.add(lm);
  body.add(legL);
  const legR = legL.clone();
  legR.position.x = 0.13;
  body.add(legR);

  const armR = new THREE.Group();
  armR.position.set(0.28, 1.28, 0);
  const amr = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.34, 3, 6), cloth);
  amr.position.y = -0.2;
  armR.add(amr);
  body.add(armR);

  if (type === 'ranged') {
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.025, 6, 18, Math.PI * 1.2), std(0x8a6a3a));
    bow.rotation.z = Math.PI * 0.6;
    bow.position.set(0, -0.42, 0.1);
    armR.add(bow);
  } else {
    const sword = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.75, 0.1), std(0xb9c4cf, { metalness: 0.8, roughness: 0.3 }));
    sword.position.set(0, -0.5, 0.08);
    armR.add(sword);
  }

  const armL = new THREE.Group();
  armL.position.set(-0.28, 1.28, 0);
  const aml = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.34, 3, 6), cloth);
  aml.position.y = -0.2;
  armL.add(aml);
  body.add(armL);

  const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.48, 24), new THREE.MeshBasicMaterial({
    color: teamColor, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  group.add(ring);
  addBlobShadow(group, 0.6, 0.45);

  group.scale.setScalar(small ? 0.86 : 1);
  return { group, body, legL, legR, armL, armR, ring };
}

export function buildTowerModel(team) {
  const group = new THREE.Group();
  const teamColor = TEAM_COLOR[team];
  const stone = std(0x8a8478, { roughness: 0.78, metalness: 0.12 });
  const stoneDark = std(0x5b564d, { roughness: 0.85 });
  const trim = std(0xc8a256, { roughness: 0.32, metalness: 0.9 });
  const teamTrim = std(teamColor, { roughness: 0.3, metalness: 0.5, emissive: teamColor, emissiveIntensity: 0.55 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.45, 0.6, 8), stoneDark);
  base.position.y = 0.3;
  base.receiveShadow = true; base.castShadow = true;
  group.add(base);

  const step = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.95, 0.34, 8), stone);
  step.position.y = 0.72;
  step.castShadow = true;
  group.add(step);

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(1.98, 1.98, 0.1, 8), trim);
  rim.position.y = 0.9;
  group.add(rim);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.42, 2.5, 8), stone);
  shaft.position.y = 2.3;
  shaft.castShadow = true; shaft.receiveShadow = true;
  group.add(shaft);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const buttress = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.5, 0.62), stone);
    buttress.position.set(Math.cos(a) * 1.5, 1.55, Math.sin(a) * 1.5);
    buttress.rotation.y = -a;
    buttress.rotation.x = 0.16;
    buttress.castShadow = true;
    group.add(buttress);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.0, 0.1), teamTrim);
    strip.position.set(Math.cos(a) * 1.2, 2.3, Math.sin(a) * 1.2);
    group.add(strip);
  }

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 0.95, 0.4, 8), trim);
  collar.position.y = 3.68;
  group.add(collar);

  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.9, 1.3, 8), stone);
  upper.position.y = 4.3;
  upper.castShadow = true;
  group.add(upper);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const prong = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.7, 4), trim);
    prong.position.set(Math.cos(a) * 0.78, 4.9, Math.sin(a) * 0.78);
    group.add(prong);
  }

  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.78, 0), new THREE.MeshStandardMaterial({
    color: teamColor, emissive: teamColor, emissiveIntensity: 1.9,
    roughness: 0.12, metalness: 0.35, transparent: true, opacity: 0.95,
  }));
  core.position.y = 5.5;
  group.add(core);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.05, 8, 44), new THREE.MeshBasicMaterial({
    color: teamColor, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  ring.rotation.x = Math.PI / 2.2;
  ring.position.y = 5.5;
  group.add(ring);

  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.03, 8, 36), new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  ring2.rotation.x = Math.PI / 1.7;
  ring2.rotation.z = 0.6;
  ring2.position.y = 5.5;
  group.add(ring2);
  addBlobShadow(group, 2.7, 0.45);

  return { group, core, ring, ring2, coreMat: core.material, base };
}

export function buildCrystalModel(team) {
  const group = new THREE.Group();
  const teamColor = TEAM_COLOR[team];
  const stone = std(0x6e6c63, { roughness: 0.85 });
  const trim = std(0xa8894d, { roughness: 0.35, metalness: 0.85 });

  const platform = new THREE.Mesh(new THREE.CylinderGeometry(5.4, 5.9, 0.6, 12), stone);
  platform.position.y = 0.3;
  platform.receiveShadow = true;
  group.add(platform);

  const inner = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 4.0, 0.5, 12), std(0x565349));
  inner.position.y = 0.62;
  group.add(inner);

  const glowRing = new THREE.Mesh(new THREE.RingGeometry(3.9, 4.5, 48), new THREE.MeshBasicMaterial({
    color: teamColor, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  }));
  glowRing.rotation.x = -Math.PI / 2;
  glowRing.position.y = 0.9;
  group.add(glowRing);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.34, 2.2, 0.34), stone);
    p.position.set(Math.cos(a) * 4.6, 1.4, Math.sin(a) * 4.6);
    p.rotation.y = a;
    p.castShadow = true;
    group.add(p);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), emissive(teamColor, 1.6));
    gem.position.set(Math.cos(a) * 4.6, 2.7, Math.sin(a) * 4.6);
    group.add(gem);
  }

  const inlay = new THREE.Mesh(new THREE.RingGeometry(2.5, 3.2, 48), new THREE.MeshBasicMaterial({
    color: teamColor, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  }));
  inlay.rotation.x = -Math.PI / 2;
  inlay.position.y = 0.95;
  group.add(inlay);

  const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.7, 0), new THREE.MeshStandardMaterial({
    color: new THREE.Color(teamColor).multiplyScalar(0.42), emissive: teamColor, emissiveIntensity: 0.85,
    roughness: 0.34, metalness: 0.05, transparent: true, opacity: 0.98,
  }));
  core.position.y = 3.3;
  core.castShadow = true;
  group.add(core);

  const ringA = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.05, 8, 48), new THREE.MeshBasicMaterial({
    color: teamColor, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  ringA.rotation.x = Math.PI / 2;
  ringA.position.y = 3.0;
  group.add(ringA);

  const shield = new THREE.Mesh(new THREE.SphereGeometry(4.2, 24, 18), new THREE.MeshBasicMaterial({
    color: teamColor, transparent: true, opacity: 0.02, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  }));
  shield.position.y = 3.3;
  group.add(shield);

  return { group, core, ringA, shield, coreMat: core.material, shieldMat: shield.material };
}

export function setMaterialsOpacity(root, opacity) {
  root.traverse((o) => {
    if (o.material && o.material.transparent !== undefined) {
      if (o.userData.noFade) return;
      o.material.transparent = opacity < 1;
      o.material.opacity = opacity;
    }
  });
}
