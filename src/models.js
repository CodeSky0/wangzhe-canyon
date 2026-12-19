import * as THREE from 'three';
import { TEAM_COLOR } from './data.js';
import { HERO_ART, updateHeroVisual } from './heroArt.js';
import { TEX } from './textures.js';

// 角色材质贴图：镜像平铺避免接缝；缓存保证 10 个英雄共用同一份纹理
const heroTexCache = new Map();
function heroTex(src, rx = 1, ry = rx, aniso = 4) {
  const key = `${src}|${rx}|${ry}`;
  if (heroTexCache.has(key)) return heroTexCache.get(key);
  const t = new THREE.TextureLoader().load(src);
  t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  heroTexCache.set(key, t);
  return t;
}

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

// 百褶下摆：径向波浪起伏，越靠近腰部越平，避免纯圆锥的塑料感
function pleatedSkirtGeo(topR, botR, h, pleats = 9, depth = 0.05) {
  const geo = new THREE.CylinderGeometry(topR, botR, h, 48, 4, true);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-5) continue;
    const a = Math.atan2(z, x);
    const t = (y + h / 2) / h; // 0 = 裙摆，1 = 腰部
    const wave = 1 + depth * (1 - t) * Math.cos(a * pleats);
    pos.setX(i, x * wave);
    pos.setZ(i, z * wave);
  }
  geo.computeVertexNormals();
  return geo;
}

// ---------------- 武器 ----------------
// 所有武器握把都位于原点，刃/杖身向 +Y 延伸，便于挂到任意手骨上
function makeWeapon(type, color, accent, def = {}, hand = 1) {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({
    color: 0xdfe8f0, roughness: 0.3, metalness: 0.35, map: heroTex(TEX.steel, 1, 2),
  });
  const dark = new THREE.MeshStandardMaterial({
    color: 0x242a36, roughness: 0.48, metalness: 0.55, map: heroTex(TEX.armor, 1),
  });
  const wood = new THREE.MeshStandardMaterial({
    color: 0x8a6038, roughness: 0.62, map: heroTex(TEX.wood, 1, 2),
  });
  const glow = glowMat(color, 0.9);
  const accentGlow = new THREE.MeshStandardMaterial({
    color: accent, emissive: accent, emissiveIntensity: 1.8, roughness: 0.3,
  });
  const crystal = new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: 1.3, roughness: 0.24, transparent: true, opacity: 0.94,
  });

  if (type === 'sword' || type === 'greatsword' || type === 'dagger') {
    const great = type === 'greatsword';
    const dagger = type === 'dagger';
    const len = great ? 2.15 : dagger ? 0.72 : 1.75;
    const w = great ? 0.17 : dagger ? 0.055 : 0.085;
    // 剑身：四棱锥柱，扁平化后形成中脊
    const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.015, w, len, 4), steel);
    blade.scale.z = 0.42;
    blade.position.y = 0.3 + len / 2;
    blade.castShadow = true;
    if (great) blade.scale.x = 1.5;
    g.add(blade);
    // 中脊灵光
    const fuller = box(great ? 0.045 : 0.022, len * 0.82, 0.012, glow, 0, 0.3 + len * 0.46, 0.045);
    g.add(fuller);
    if (great) {
      g.add(box(0.5, 0.09, 0.14, dark, 0, 0.24, 0));
      g.add(box(0.06, 0.3, 0.06, dark, 0, 0.02, 0));
      g.add(box(0.05, 0.34, 0.05, dark, 0, -0.16, 0));
      g.add(sph(0.1, accentGlow, 0, 0.26, 0, 8));
    } else if (dagger) {
      g.add(box(0.24, 0.055, 0.1, dark, 0, 0.24, 0));
      g.add(cyl(0.045, 0.045, 0.24, dark, 6, 0, 0.1, 0));
      g.add(sph(0.045, accentGlow, 0, -0.04, 0, 6));
    } else {
      g.add(box(0.36, 0.06, 0.12, dark, 0, 0.25, 0));
      g.add(box(0.1, 0.05, 0.1, accentGlow, 0, 0.26, 0));
      g.add(cyl(0.05, 0.052, 0.3, dark, 6, 0, 0.06, 0));
      g.add(sph(0.06, accentGlow, 0, -0.1, 0, 6));
      // 剑穗
      const tassel = new THREE.Group();
      tassel.position.set(0, -0.14, 0.02);
      const cord = cyl(0.012, 0.012, 0.26, new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.7 }), 4, 0, -0.13, 0);
      tassel.add(cord);
      tassel.add(sph(0.05, accentGlow, 0, -0.28, 0, 6));
      g.add(tassel);
      g.userData.tassel = tassel;
    }
  } else if (type === 'staff' || type === 'brush') {
    const brush = type === 'brush';
    const shaftLen = brush ? 1.55 : 2.15;
    g.add(cyl(0.048, 0.068, shaftLen, brush ? wood : new THREE.MeshStandardMaterial({ color: 0x3a414f, roughness: 0.45, metalness: 0.35, map: heroTex(TEX.armor, 1) }), 6, 0, shaftLen * 0.35, 0));
    // 握把缠绳
    for (let i = 0; i < 3; i++) {
      const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.012, 4, 12), accentGlow);
      wrap.rotation.x = Math.PI / 2;
      wrap.position.y = -0.18 + i * 0.14;
      g.add(wrap);
    }
    if (brush) {
      const ferrule = cyl(0.09, 0.075, 0.16, accentGlow, 8, 0, 1.2, 0);
      g.add(ferrule);
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 8), new THREE.MeshStandardMaterial({
        color: 0x2f5a52, emissive: 0x2f8f76, emissiveIntensity: 0.7, roughness: 0.6,
      }));
      head.position.y = 1.52;
      head.rotation.x = Math.PI;
      g.add(head);
      const tip = sph(0.06, crystal, 0, 1.28, 0, 8);
      g.add(tip);
    } else {
      const orb = sph(0.24, crystal, 0, 2.02, 0, 14);
      g.add(orb);
      const rings = [];
      for (let i = 0; i < 2; i++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36 + i * 0.08, 0.018, 4, 24), glowMat(accent, 0.85));
        ring.rotation.x = Math.PI / 2 + (i ? 0.5 : 0);
        ring.position.y = 2.02;
        g.add(ring);
        rings.push(ring);
      }
      // 顶部四芒
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.26, 4), accentGlow);
        spike.position.set(Math.cos(a) * 0.3, 2.06, Math.sin(a) * 0.3);
        spike.rotation.z = Math.cos(a) * 0.4;
        spike.rotation.x = Math.sin(a) * 0.4;
        g.add(spike);
      }
      g.userData.rings = rings;
    }
  } else if (type === 'bow') {
    const sx = hand === 0 ? -1 : 1;
    const limbMat = new THREE.MeshStandardMaterial({
      color: def.color ? new THREE.Color(def.color).multiplyScalar(0.5).getHex() : 0x6b4a2e,
      roughness: 0.48, map: heroTex(TEX.wood, 1, 1),
    });
    // 上下弓臂：两段式反曲弓，形成明显 D 形轮廓
    for (const side of [-1, 1]) {
      const l1 = box(0.09, 0.72, 0.09, limbMat, 0.22 * sx, side * 0.35, 0);
      l1.rotation.z = side * -0.38 * sx;
      g.add(l1);
      const l2 = box(0.08, 0.6, 0.08, limbMat, 0.52 * sx, side * 0.86, 0);
      l2.rotation.z = side * -0.14 * sx;
      g.add(l2);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 5), accentGlow);
      tip.position.set(0.62 * sx, side * 1.12, 0);
      tip.rotation.z = side > 0 ? Math.PI : 0;
      g.add(tip);
    }
    // 握把与缠绳
    g.add(cyl(0.075, 0.075, 0.3, dark, 6, 0.02 * sx, 0, 0));
    for (let i = 0; i < 3; i++) {
      const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.014, 4, 12), accentGlow);
      wrap.rotation.x = Math.PI / 2;
      wrap.position.set(0.02 * sx, -0.09 + i * 0.09, 0);
      g.add(wrap);
    }
    // 弓弦（用细圆柱，远处也能看清）
    for (const side of [-1, 1]) {
      const ex = 0.62 * sx, sy = side * 1.12;
      const len = Math.hypot(ex - 0.02 * sx, sy);
      const sc = cyl(0.012, 0.012, len, new THREE.MeshStandardMaterial({
        color: 0xfff0c8, emissive: 0xffd9a0, emissiveIntensity: 0.5, roughness: 0.4,
      }), 4, (ex + 0.02 * sx) / 2, sy / 2, 0);
      sc.rotation.z = Math.atan2(ex - 0.02 * sx, -sy);
      g.add(sc);
    }
  } else if (type === 'crossbow') {
    g.add(box(0.1, 0.1, 1.15, mat(0x3a4a5a, { rough: 0.4, metal: 0.55 }), 0, 0, 0.18));
    g.add(box(0.12, 0.12, 0.4, dark, 0, 0, -0.28));
    // 弓臂
    for (const side of [-1, 1]) {
      const limb = box(0.62, 0.055, 0.075, steel, side * 0.36, 0.02, 0.56);
      limb.rotation.z = side * -0.16;
      g.add(limb);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.14, 4), accentGlow);
      tip.position.set(side * 0.68, 0.04, 0.58);
      tip.rotation.z = side * 0.4;
      g.add(tip);
    }
    const rail = box(0.035, 0.035, 0.9, glow, 0, 0.085, 0.36);
    g.add(rail);
    const bolt = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.34, 4), steel);
    bolt.rotation.x = Math.PI / 2;
    bolt.position.set(0, 0.085, 0.62);
    g.add(bolt);
    g.add(box(0.08, 0.12, 0.2, dark, 0, -0.09, -0.02));
  } else if (type === 'shield' || type === 'bulwark') {
    const big = type === 'bulwark';
    const R = big ? 0.95 : 0.74;
    const shieldMat = mat(big ? 0x6f7f5e : 0x9a8a5a, { rough: 0.42, metal: 0.62 });
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.1, 24), shieldMat);
    disc.rotation.x = Math.PI / 2;
    disc.position.y = 0.35;
    disc.castShadow = true;
    g.add(disc);
    const back = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.86, R * 0.9, 0.07, 20), dark);
    back.rotation.x = Math.PI / 2;
    back.position.set(0, 0.35, -0.08);
    g.add(back);
    const boss = sph(big ? 0.26 : 0.19, crystal, 0, 0.35, 0.13, 12);
    g.add(boss);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R * 0.97, 0.04, 5, 30), glowMat(accent, 0.28));
    rim.position.set(0, 0.35, 0.09);
    g.add(rim);
    const trim = new THREE.Mesh(new THREE.TorusGeometry(R * 0.56, 0.018, 4, 28), glowMat(accent, 0.2));
    trim.position.set(0, 0.35, 0.1);
    g.add(trim);
    g.userData.rim = rim;
    g.userData.trim = trim;
  } else if (type === 'fan') {
    const ribMat = mat(0x24554a, { rough: 0.45 });
    const featherMat = new THREE.MeshStandardMaterial({
      color, emissive: accent, emissiveIntensity: 0.5, roughness: 0.5, side: THREE.DoubleSide,
    });
    for (let i = 0; i < 9; i++) {
      const a = -0.82 + i * 0.205;
      const rib = box(0.028, 1.02, 0.018, ribMat, 0, 0.51, 0);
      rib.rotation.z = a;
      g.add(rib);
    }
    for (let i = 0; i < 7; i++) {
      const a = -0.72 + i * 0.24;
      const feather = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.86), featherMat);
      feather.position.set(Math.sin(a) * 0.62, Math.cos(a) * 0.62 + 0.06, 0.02);
      feather.rotation.z = -a;
      g.add(feather);
    }
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.99, 0.018, 4, 24, 1.7), glowMat(accent, 0.32));
    arc.rotation.z = 0.06;
    g.add(arc);
    g.add(sph(0.07, accentGlow, 0, 0.03, 0, 8));
  }
  return g;
}

// ---------------- 英雄配件 ----------------
function planeCloth(w, h, color, segX = 3, segY = 6) {
  const geo = new THREE.PlaneGeometry(w, h, segX, segY);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color, roughness: 0.82, side: THREE.DoubleSide,
    emissive: color, emissiveIntensity: 0.08, transparent: true, opacity: 0.96,
  }));
  mesh.castShadow = true;
  return { mesh, geo };
}

function addHeroAccessories(id, ctx) {
  const {
    body, head, arms, skin, cloth, armor, accentMat, hairMat, dark, steel, def, extras, s,
  } = ctx;
  const accent = def.accent;

  switch (id) {
    case 'changfeng': {
      // 头带 + 双飘带
      const band = box(0.46, 0.07, 0.05, new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.5, emissive: def.accent, emissiveIntensity: 0.25 }), 0, 0.13, 0.17);
      band.rotation.x = 0.1;
      head.add(band);
      const gem = sph(0.032, accentMat, 0, 0.13, 0.22, 6);
      head.add(gem);
      for (const side of [-1, 1]) {
        const rb = planeCloth(0.1, 0.72, accent, 1, 6);
        rb.mesh.position.set(side * 0.09, 1.86, -0.24);
        rb.mesh.rotation.x = 0.55;
        body.add(rb.mesh);
        extras.ribbons.push(rb);
      }
      // 分叉战袍后摆
      for (const side of [-1, 1]) {
        const tail = planeCloth(0.34, 0.85, def.cloth, 3, 5);
        tail.mesh.position.set(side * 0.2, 0.55, -0.3);
        tail.mesh.rotation.x = 0.12;
        body.add(tail.mesh);
        extras.capeTails = extras.capeTails || [];
        extras.capeTails.push(tail);
      }
      // 右肩甲：外层甲片 + 金属包边，强化长风的单侧武将剪影
      const pauldron = sph(0.24, armor, 0.44, 1.7, 0, 12);
      pauldron.scale.set(1.3, 0.9, 1.15);
      body.add(pauldron);
      const trimGold = new THREE.MeshStandardMaterial({
        color: 0xc9a86b, roughness: 0.34, metalness: 0.72,
      });
      const shoulderRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.205, 0.022, 5, 24), trimGold,
      );
      shoulderRim.position.set(0.44, 1.7, 0.035);
      shoulderRim.scale.set(1.22, 0.82, 0.7);
      body.add(shoulderRim);
      // 胸前叠片：略微隆起的护心镜，避免胸甲像单一圆柱
      const chestGuard = sph(0.22, armor, 0, 1.52, 0.275, 12);
      chestGuard.scale.set(1.08, 0.82, 0.34);
      body.add(chestGuard);
      const chestRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.17, 0.014, 4, 24), trimGold,
      );
      chestRim.position.set(0, 1.52, 0.352);
      body.add(chestRim);
      const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), accentMat);
      crest.position.set(0, 1.53, 0.37);
      crest.rotation.z = Math.PI / 4;
      body.add(crest);
      // 腰侧短甲片，与分叉战袍形成清晰的层次
      for (const side of [-1, 1]) {
        const tasset = new THREE.Mesh(
          new THREE.BoxGeometry(0.19, 0.28, 0.055), armor,
        );
        tasset.position.set(side * 0.24, 0.79, 0.19);
        tasset.rotation.z = side * -0.12;
        body.add(tasset);
        const tassetRim = new THREE.Mesh(
          new THREE.BoxGeometry(0.2, 0.025, 0.065), trimGold,
        );
        tassetRim.position.set(side * 0.24, 0.65, 0.2);
        tassetRim.rotation.z = side * -0.12;
        body.add(tassetRim);
      }
      break;
    }
    case 'xuanji': {
      // 星轨头环
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.014, 4, 36), glowMat(accent, 0.5));
      halo.position.set(0, 1.95, -0.18);
      body.add(halo);
      extras.halo = halo;
      // 三颗环绕星核
      for (let i = 0; i < 3; i++) {
        const og = new THREE.Group();
        const core = sph(0.085, new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 1.5 }), 0, 0, 0, 8);
        og.add(core);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.008, 3, 14), glowMat(accent, 0.5));
        ring.rotation.x = Math.PI / 2.6;
        og.add(ring);
        body.add(og);
        extras.orbs.push({ group: og });
      }
      // 星纱披肩
      const stole = planeCloth(0.62, 1.0, accent, 3, 6);
      stole.mesh.position.set(0, 1.35, -0.28);
      body.add(stole.mesh);
      extras.scarf = stole;
      break;
    }
    case 'zhuyue': {
      // 高马尾
      const tail = new THREE.Group();
      tail.position.set(0, 2.26, -0.12);
      const base = sph(0.12, hairMat, 0, 0, 0, 8);
      tail.add(base);
      for (let i = 0; i < 3; i++) {
        const seg = cyl(0.09 - i * 0.018, 0.06 - i * 0.012, 0.34, hairMat, 6, 0, -0.18 - i * 0.3, -0.06);
        tail.add(seg);
      }
      body.add(tail);
      extras.ponytail = tail;
      // 围巾
      const scarf = planeCloth(0.3, 1.0, accent, 2, 6);
      scarf.mesh.position.set(0, 1.58, -0.26);
      scarf.mesh.rotation.x = 0.18;
      body.add(scarf.mesh);
      extras.scarf = scarf;
      // 箭袋
      const quiver = cyl(0.11, 0.13, 0.62, dark, 7, -0.22, 1.42, -0.3);
      quiver.rotation.z = 0.3;
      quiver.rotation.x = -0.18;
      body.add(quiver);
      for (let i = 0; i < 4; i++) {
        const ax = -0.34 + i * 0.07;
        const shaft = cyl(0.012, 0.012, 0.7, mat(0xd8c8a8, { rough: 0.6 }), 4, ax, 1.75, -0.32);
        shaft.rotation.z = 0.3;
        shaft.rotation.x = -0.18;
        body.add(shaft);
        const fl = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 4), accentMat);
        fl.position.set(ax - 0.1, 2.06, -0.38);
        fl.rotation.z = 0.3;
        body.add(fl);
      }
      break;
    }
    case 'wuhen': {
      // 兜帽
      const hood = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.5, 8, 1, true), cloth);
      hood.position.set(0, 2.18, -0.14);
      hood.rotation.x = -0.95;
      body.add(hood);
      const hoodCap = sph(0.28, cloth, 0, 2.12, -0.02, 10);
      hoodCap.scale.set(1.03, 0.8, 1.03);
      head.add(hoodCap);
      // 面罩：贴合面部弧度的下半罩
      const mask = new THREE.Mesh(
        new THREE.CylinderGeometry(0.236, 0.236, 0.13, 14, 1, true, -0.95, 1.9),
        dark,
      );
      mask.position.set(0, -0.075, 0);
      head.add(mask);
      // 围巾
      const scarf = planeCloth(0.26, 1.15, accent, 2, 7);
      scarf.mesh.position.set(0.1, 1.4, -0.28);
      scarf.mesh.rotation.x = 0.28;
      scarf.mesh.material.opacity = 0.82;
      body.add(scarf.mesh);
      extras.scarf = scarf;
      // 背后短披风
      const cape = planeCloth(0.6, 1.0, def.cloth, 3, 5);
      cape.mesh.position.set(0, 1.2, -0.32);
      body.add(cape.mesh);
      extras.ribbons.push({ mesh: cape.mesh, geo: cape.geo });
      break;
    }
    case 'shanhe': {
      // 头盔 + 盔缨
      const helm = sph(0.245, armor, 0, 0.1, 0, 12);
      helm.scale.set(1.02, 0.62, 1.0);
      head.add(helm);
      const crest = new THREE.Group();
      crest.position.set(0, 2.3, -0.02);
      for (let i = 0; i < 3; i++) {
        const pl = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.5 - i * 0.08, 4), mat(0x8a2a20, { rough: 0.55, emissive: 0x3a0f0a, ei: 0.2 }));
        pl.position.set(0, 0.16 + i * 0.06, -0.04 - i * 0.05);
        pl.rotation.x = -0.5 - i * 0.1;
        crest.add(pl);
      }
      body.add(crest);
      extras.plume = crest;
      // 背旗（布面绘制金边与山纹）
      const pole = cyl(0.035, 0.035, 3.0, dark, 5, 0.02, 1.4, -0.42);
      body.add(pole);
      const bc = document.createElement('canvas');
      bc.width = 192; bc.height = 256;
      const bx = bc.getContext('2d');
      bx.fillStyle = '#c9a24a'; bx.fillRect(0, 0, 192, 256);
      bx.strokeStyle = '#5a3a18'; bx.lineWidth = 16; bx.strokeRect(8, 8, 176, 240);
      bx.strokeStyle = '#8a1f18'; bx.lineWidth = 5; bx.strokeRect(30, 30, 132, 196);
      bx.fillStyle = '#5a1a12';
      bx.font = 'bold 96px serif'; bx.textAlign = 'center'; bx.textBaseline = 'middle';
      bx.fillText('山', 96, 128);
      const flagTex = new THREE.CanvasTexture(bc);
      flagTex.colorSpace = THREE.SRGBColorSpace;
      const flagGeo = new THREE.PlaneGeometry(0.72, 0.95, 4, 5);
      const flag = { mesh: new THREE.Mesh(flagGeo, new THREE.MeshStandardMaterial({
        map: flagTex, roughness: 0.85, side: THREE.DoubleSide,
        emissive: def.color, emissiveIntensity: 0.08,
      })), geo: flagGeo };
      flag.mesh.position.set(0.38, 2.62, -0.5);
      flag.mesh.rotation.y = 0.05;
      flag.mesh.castShadow = true;
      body.add(flag.mesh);
      const crossbar = box(0.78, 0.05, 0.05, mat(0x3a2a18, { rough: 0.6 }), 0.37, 3.13, -0.48);
      body.add(crossbar);
      extras.bannerFlag = flag;
      extras.bannerPole = pole;
      // 胸口山纹
      const glyph = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.17, 3), glowMat(accent, 0.8));
      glyph.position.set(0, 1.56, 0.2);
      body.add(glyph);
      break;
    }
    case 'mobai': {
      // 长披帛
      const stole = planeCloth(0.32, 1.12, accent, 2, 6);
      stole.mesh.position.set(0, 1.22, -0.3);
      stole.mesh.rotation.x = 0.06;
      stole.mesh.material.opacity = 0.9;
      stole.mesh.name = 'mobaiStole';
      body.add(stole.mesh);
      extras.scarf = stole;
      // 书卷
      const scroll = cyl(0.1, 0.1, 0.75, mat(0xe6dfc8, { rough: 0.7 }), 8, -0.28, 1.45, -0.3);
      scroll.rotation.z = 0.35;
      scroll.name = 'mobaiScroll';
      body.add(scroll);
      for (const side of [-1, 1]) {
        const cap = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 4, 12), accentMat);
        cap.position.set(-0.4, 1.75 + side * 0.35, -0.3);
        cap.rotation.y = Math.PI / 2;
        cap.name = 'mobaiScrollCap';
        body.add(cap);
      }
      // 悬浮墨滴
      for (let i = 0; i < 3; i++) {
        const drop = sph(0.055, new THREE.MeshStandardMaterial({ color: 0x2f5a52, emissive: 0x3fd6a8, emissiveIntensity: 1.2, roughness: 0.4 }), 0, 1.4, 0, 8);
        drop.name = 'inkDrop';
        body.add(drop);
        extras.inkDrops.push(drop);
      }
      break;
    }
    case 'chixiao': {
      // 双角盔
      for (const side of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.48, 5), accentMat);
        horn.position.set(side * 0.2, 2.36, -0.02);
        horn.rotation.z = side * -0.5;
        horn.rotation.x = -0.15;
        body.add(horn);
      }
      // 熔岩胸核
      const core = sph(0.13, new THREE.MeshStandardMaterial({ color: 0xffb060, emissive: 0xff6a2a, emissiveIntensity: 2.6, roughness: 0.3 }), 0, 1.54, 0.18, 8);
      body.add(core);
      extras.emberGlow = core;
      // 尖刺肩甲
      for (const side of [-1, 1]) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.5, 5), accentMat);
        spike.position.set(side * 0.5, 1.92, -0.02);
        spike.rotation.z = side * 0.55;
        body.add(spike);
      }
      // 破烂披风下摆
      for (let i = 0; i < 3; i++) {
        const strip = planeCloth(0.2, 0.7, 0x5a1a12, 2, 4);
        strip.mesh.position.set((i - 1) * 0.22, 0.42, -0.3);
        strip.mesh.rotation.x = 0.14;
        body.add(strip.mesh);
        extras.ribbons.push(strip);
      }
      break;
    }
    case 'qingluan': {
      // 羽冠
      for (let i = 0; i < 3; i++) {
        const a = -0.4 + i * 0.4;
        const feather = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.42, 4), accentMat);
        feather.position.set(Math.sin(a) * 0.16, 2.38, -0.06);
        feather.rotation.z = a;
        body.add(feather);
      }
      // 羽翼
      for (const side of [-1, 1]) {
        const wing = new THREE.Group();
        wing.position.set(side * 0.42, 1.62, -0.16);
        wing.userData.side = side;
        for (let i = 0; i < 4; i++) {
          const len = 0.9 - i * 0.12;
          const feather = new THREE.Mesh(
            new THREE.PlaneGeometry(0.16, len),
            new THREE.MeshStandardMaterial({
              color: i % 2 ? accent : def.color, roughness: 0.55, side: THREE.DoubleSide,
              emissive: accent, emissiveIntensity: 0.35, transparent: true, opacity: 0.9,
            }),
          );
          feather.position.set(side * (0.2 + i * 0.13), -len / 2 - i * 0.03, 0.02 + i * 0.02);
          feather.rotation.z = side * (0.35 + i * 0.18);
          wing.add(feather);
        }
        body.add(wing);
        extras.wings.push(wing);
      }
      // 长飘带
      for (const side of [-1, 1]) {
        const rb = planeCloth(0.14, 1.35, accent, 2, 8);
        rb.mesh.position.set(side * 0.3, 0.9, -0.3);
        rb.mesh.rotation.x = 0.1;
        rb.mesh.material.opacity = 0.78;
        body.add(rb.mesh);
        extras.ribbons.push(rb);
      }
      break;
    }
    case 'bailu': {
      // 毛领
      const furMat = mat(0xe8f2f8, { rough: 0.95, flat: true });
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.12, 6, 16), furMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 1.86;
      body.add(collar);
      // 兜帽
      const hood = sph(0.265, cloth, 0, 0.1, -0.04, 10);
      hood.scale.set(1.04, 0.68, 1.02);
      head.add(hood);
      // 雪花挂饰
      const snow = new THREE.Group();
      snow.position.set(0.26, 1.28, 0.2);
      for (let i = 0; i < 3; i++) {
        const bar = box(0.02, 0.2, 0.02, accentMat, 0, 0, 0);
        bar.rotation.z = (i / 3) * Math.PI;
        snow.add(bar);
      }
      body.add(snow);
      extras.snowflake = snow;
      break;
    }
    case 'xuanwu': {
      // 玄甲盔
      const cap = sph(0.25, armor, 0, 0.1, 0, 10);
      cap.scale.set(1.02, 0.62, 1.0);
      head.add(cap);
      // 龟甲
      const shell = new THREE.Group();
      shell.position.set(0, 1.3, -0.34);
      const dome = sph(0.72, mat(0x4a5a38, { rough: 0.9, flat: true }), 0, 0, 0, 12);
      dome.scale.set(1.15, 1.0, 0.55);
      shell.add(dome);
      for (let i = 0; i < 3; i++) {
        const ridge = box(0.95 - i * 0.2, 0.06, 0.5, mat(0x6a7a50, { rough: 0.9, flat: true }), 0, 0.28 - i * 0.26, 0.08);
        shell.add(ridge);
      }
      const rune = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.02, 4, 36), glowMat(accent, 0.3));
      rune.position.set(0, 0.1, 0.4);
      shell.add(rune);
      body.add(shell);
      extras.shell = shell;
      extras.shellRune = rune;
      // 盔角
      for (const side of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.3, 5), accentMat);
        horn.position.set(side * 0.2, 2.28, 0);
        horn.rotation.z = side * -0.4;
        body.add(horn);
      }
      break;
    }
    default:
      break;
  }
}

// ---------------- 英雄 ----------------
export function makeHeroModel(def) {
  const art = HERO_ART[def.id] || {};
  const bd = art.model || {};
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const skin = new THREE.MeshStandardMaterial({ color: def.skin ?? 0xf0c8a8, roughness: 0.55, map: heroTex(TEX.skin, 1) });
  const cloth = new THREE.MeshStandardMaterial({ color: def.cloth, roughness: 0.72, map: heroTex(TEX.cloth, 1.3) });
  const armor = new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.4, metalness: 0.45, map: heroTex(TEX.armor, 1.2) });
  const accentMat = new THREE.MeshStandardMaterial({
    color: def.accent, emissive: def.accent, emissiveIntensity: 0.9, roughness: 0.35, metalness: 0.3,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: def.accent, emissive: def.accent, emissiveIntensity: 0.28, roughness: 0.28, metalness: 0.6,
  });
  const jadeMat = new THREE.MeshStandardMaterial({
    color: 0xcbe9d4, emissive: 0x3f8f68, emissiveIntensity: 0.12, roughness: 0.22, metalness: 0.1,
    map: heroTex(TEX.jade, 1),
  });
  const hairMat = mat(def.hair ?? 0x1b1b22, { rough: 0.5 });
  const dark = mat(0x1e232c, { rough: 0.62, metal: 0.2 });
  const s = (def.scale ?? 1) * 1.3;
  const torsoW = bd.torsoW ?? 1;
  const pad = bd.pad ?? 1;
  const robeLen = bd.robeLen ?? 0.7;
  const robeR = bd.robeR ?? 0.55;
  const extras = { ribbons: [], orbs: [], wings: [], inkDrops: [] };

  // 腿
  const legs = [];
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.18 * torsoW, 0.92, 0);
    hip.add(cyl(0.11, 0.09, 0.5, cloth, 6, 0, -0.25, 0));
    const knee = new THREE.Group();
    knee.position.y = -0.5;
    knee.add(cyl(0.08, 0.07, 0.4, cloth, 6, 0, -0.2, 0));
    knee.add(box(0.16, 0.12, 0.3, armor, 0, -0.42, 0.06));
    // 靴头包边
    knee.add(box(0.14, 0.06, 0.16, armor, 0, -0.47, 0.2));
    // 护胫 / 绑腿
    if (bd.robe === 'armor' || bd.build === 'tank' || bd.build === 'guardian') {
      knee.add(box(0.18, 0.26, 0.18, armor, 0, -0.2, 0.02));
    }
    hip.add(knee);
    body.add(hip);
    legs.push(hip);
  }

  // 下摆 / 战裙
  let skirt = null;
  if (bd.robe !== 'none') {
    const pleats = bd.robe === 'armor' ? 12 : 9;
    const depth = bd.robe === 'armor' ? 0.032 : 0.058;
    skirt = new THREE.Mesh(pleatedSkirtGeo(0.3 * torsoW, robeR, robeLen, pleats, depth), cloth);
    skirt.position.y = 0.15 + robeLen / 2;
    skirt.castShadow = true;
    body.add(skirt);
    // 裙摆包边（随褶皱外扩，避免穿模）
    const hemR = robeR * (1 + depth) + 0.012;
    const skirtGlow = new THREE.Mesh(
      new THREE.CylinderGeometry(hemR, hemR + 0.02, 0.05, 48, 1, true),
      glowMat(def.accent, 0.42),
    );
    skirtGlow.position.y = 0.17;
    body.add(skirtGlow);
  }

  // 躯干
  body.add(cyl(0.24 * torsoW, 0.3 * torsoW, 0.72, cloth, 10, 0, 1.32, 0));
  const chestMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(def.color).multiplyScalar(0.62).getHex(),
    roughness: 0.45, metalness: 0.5, map: heroTex(TEX.armor, 1.1),
  });
  const chest = new THREE.Mesh(
    new THREE.CylinderGeometry(0.265 * torsoW, 0.3 * torsoW, 0.5, 16, 1, true, -1.15, 2.3),
    chestMat,
  );
  chest.name = 'chest';
  chest.position.y = 1.5;
  chest.castShadow = true;
  body.add(chest);
  const emblem = new THREE.Mesh(new THREE.RingGeometry(0.052, 0.082, 18), glowMat(def.accent, 0.55));
  emblem.position.set(0, 1.55, 0.345);
  body.add(emblem);
  // 立领
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 4, 16), chestMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.78;
  body.add(collar);
  // 腰封 + 玉扣
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.3 * torsoW, 0.035, 4, 18), trimMat);
  belt.name = 'belt';
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.98;
  body.add(belt);
  const buckle = new THREE.Mesh(new THREE.CircleGeometry(0.072, 20), jadeMat);
  buckle.position.set(0, 0.99, 0.372 * torsoW);
  body.add(buckle);
  const buckleRim = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.011, 4, 20), trimMat);
  buckleRim.position.set(0, 0.99, 0.373 * torsoW);
  body.add(buckleRim);
  // 腰封上方的一圈布腰
  const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.305 * torsoW, 0.315 * torsoW, 0.13, 14, 1, true), cloth);
  sash.position.y = 0.93;
  body.add(sash);

  // 肩甲（双层甲片，随 pad 加厚）
  for (const side of [-1, 1]) {
    const shoulderPad = sph(0.18 * pad, armor, side * 0.42 * torsoW, 1.68, 0, 10);
    shoulderPad.name = 'shoulderPad';
    shoulderPad.scale.set(1.08, 0.8 * Math.min(pad, 1.2), 1.02);
    body.add(shoulderPad);
    if (pad > 0.9) {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.13 * pad, 0.24 * pad, 0.12, 10, 1, true), armor);
      plate.position.set(side * 0.44 * torsoW, 1.56, 0);
      plate.rotation.z = side * 0.26;
      body.add(plate);
    }
    if (pad > 1.05) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08 * pad, 0.32 * pad, 5), accentMat);
      spike.position.set(side * 0.48 * torsoW, 1.86, 0);
      spike.rotation.z = side * 0.5;
      body.add(spike);
    }
  }

  // 手臂
  const arms = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.36 * torsoW, 1.62, 0);
    shoulder.add(cyl(0.09, 0.083, 0.5, skin, 6, 0, -0.25, 0));
    // 宽袖（墨客/羽仙）
    if (bd.build === 'scholar' || bd.build === 'dancer' || bd.build === 'mage') {
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.2, 0.6, 8, 1, true), cloth);
      sleeve.name = 'sleeve';
      sleeve.position.y = -0.26;
      shoulder.add(sleeve);
    }
    const fore = new THREE.Group();
    fore.position.y = -0.5;
    fore.add(cyl(0.085, 0.072, 0.42, skin, 6, 0, -0.21, 0));
    if (bd.build !== 'mage' && bd.build !== 'scholar' && bd.build !== 'dancer') {
      const bracer = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.086, 0.26, 8, 1, true), armor);
      bracer.position.y = -0.24;
      fore.add(bracer);
    }
    fore.add(box(0.15, 0.16, 0.17, armor, 0, -0.44, 0));
    const hand = new THREE.Group();
    hand.position.y = -0.46;
    fore.add(hand);
    shoulder.add(fore);
    body.add(shoulder);
    arms.push({ shoulder, fore, hand });
  }

  // 头 + 发
  const head = new THREE.Group();
  head.position.y = 2.06;
  head.scale.setScalar(bd.headScale ?? 1);
  head.add(sph(0.235, skin, 0, 0, 0, 14));
  const hair = sph(0.255, hairMat, 0, 0.055, -0.07, 12);
  hair.scale.set(1.02, 0.94, 0.92);
  head.add(hair);
  const knot = sph(0.1, hairMat, 0, 0.22, -0.1, 8);
  head.add(knot);
  // 眉眼：双眼 + 细眉，替代整条色带，面部更耐看
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x14141c });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.PlaneGeometry(0.062, 0.03), eyeMat);
    eye.position.set(side * 0.078, 0.015, 0.225);
    head.add(eye);
    const brow = new THREE.Mesh(new THREE.PlaneGeometry(0.085, 0.014), new THREE.MeshBasicMaterial({ color: 0x2a2020 }));
    brow.position.set(side * 0.078, 0.072, 0.222);
    brow.rotation.z = side * 0.12;
    head.add(brow);
  }
  // 鼻梁与唇线：极简点缀，避免五官空白
  const nose = sph(0.032, skin, 0, -0.03, 0.222, 8);
  nose.scale.set(0.8, 1, 0.55);
  head.add(nose);
  const mouth = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.012), new THREE.MeshBasicMaterial({ color: 0x8a4a4a }));
  mouth.position.set(0, -0.115, 0.222);
  head.add(mouth);
  // 背后的长发
  const longHair = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.1, 0.7, 8, 1, true), hairMat);
  longHair.position.set(0, -0.25, -0.14);
  longHair.rotation.x = 0.22;
  head.add(longHair);
  // 耳饰/侧发
  for (const side of [-1, 1]) {
    const strand = cyl(0.035, 0.02, 0.34, hairMat, 4, side * 0.19, -0.12, 0.04);
    strand.rotation.z = side * 0.12;
    head.add(strand);
  }
  body.add(head);

  // 披风
  let cape = null, capeGeo = null;
  if (def.cape) {
    const cw = bd.capeTatter ? 0.86 : 0.78;
    capeGeo = new THREE.PlaneGeometry(cw * 1.05, 1.55, 5, 7);
    // 上窄下宽，避免披风顶角在肩颈处露出形成突兀色块
    const cpos = capeGeo.attributes.position;
    for (let i = 0; i < cpos.count; i++) {
      const cy = cpos.getY(i);
      const k = 0.5 + 0.5 * ((0.775 - cy) / 1.55);
      cpos.setX(i, cpos.getX(i) * k);
    }
    const capeMat = new THREE.MeshStandardMaterial({
      color: def.color, roughness: 0.8, side: THREE.DoubleSide,
      emissive: def.color, emissiveIntensity: 0.12, map: heroTex(TEX.cloth, 1.2),
    });
    cape = new THREE.Mesh(capeGeo, capeMat);
    cape.position.set(0, 1.0, -0.26);
    cape.castShadow = true;
    body.add(cape);
  }

  // 武器（挂到手骨上，握把在原点）
  const weaponPose = bd.weaponPose || [0.2, 0, 0];
  const weaponHand = bd.weaponHand === 0 ? 0 : 1;
  const weapon = makeWeapon(def.weapon, def.color, def.accent, def, weaponHand);
  const wScale = bd.weaponScale ?? (def.weapon === 'bow' ? 1.0 : def.weapon === 'bulwark' || def.weapon === 'crossbow' ? 0.92 : 0.82);
  weapon.scale.setScalar(wScale);
  weapon.rotation.set(weaponPose[0], weaponPose[1], weaponPose[2]);
  arms[weaponHand].hand.add(weapon);

  // 双持（刺客双刃）
  let weapon2 = null;
  let weapon2Base = null;
  if (bd.twinBlade) {
    weapon2 = makeWeapon(def.weapon, def.color, def.accent, def, weaponHand === 0 ? 1 : 0);
    weapon2.scale.setScalar(0.78);
    weapon2Base = [weaponPose[0] + 0.1, 0, -weaponPose[2]];
    weapon2.rotation.set(weapon2Base[0], weapon2Base[1], weapon2Base[2]);
    arms[weaponHand === 0 ? 1 : 0].hand.add(weapon2);
  }

  // 英雄专属配件
  addHeroAccessories(def.id, {
    body, head, arms, skin, cloth, armor, accentMat, hairMat, dark, steel: mat(0xdfe8f0, { rough: 0.3, metal: 0.35 }),
    def, extras, s,
  });

  // 法杖环动画引用
  if (weapon.userData.rings) extras.staffRings = weapon.userData.rings;
  if (weapon.userData.rim) extras.shieldRune = weapon.userData.rim;
  if (weapon.userData.tassel) extras.tassel = weapon.userData.tassel;

  // 队伍光环
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.12, 1.4, 48), glowMat(0x4fc3ff, 0.32));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  root.add(ring);
  const runeRing = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.022, 4, 56), glowMat(0xffffff, 0.14));
  runeRing.rotation.x = Math.PI / 2;
  runeRing.position.y = 0.06;
  root.add(runeRing);

  // 施法脚环
  const castAura = new THREE.Mesh(
    new THREE.RingGeometry(0.92, 1.22, 40, 1),
    glowMat(def.accent, 0),
  );
  castAura.rotation.x = -Math.PI / 2;
  castAura.position.y = 0.07;
  root.add(castAura);

  // 护盾泡
  const shieldBubble = new THREE.Mesh(
    new THREE.SphereGeometry(1.08, 16, 12),
    new THREE.MeshBasicMaterial({
      color: def.accent, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide,
    }),
  );
  shieldBubble.position.y = 1.3;
  root.add(shieldBubble);

  // 受击闪光
  const flash = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 8), glowMat(0xff8a6a, 0));
  flash.position.y = 1.35;
  root.add(flash);

  root.scale.setScalar(s);
  return {
    group: root, body, legs, arms, head, cape, capeGeo, weapon, weapon2, skirt,
    ring, runeRing, flash, shieldBubble, castAura, extras,
    weaponBase: weaponPose.slice(), weapon2Base,
    headBaseY: 2.06, height: 2.5 * s, baseScale: s, visualYaw: 0,
  };
}

// ---------------- 小兵 ----------------
export function makeMinionModel(team, type) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const tc = TEAM_COLOR[team];
  const cloth = new THREE.MeshStandardMaterial({ color: tc, roughness: 0.8, map: heroTex(TEX.cloth, 1.2) });
  const metal = new THREE.MeshStandardMaterial({ color: 0x8a93a0, roughness: 0.45, metalness: 0.6, map: heroTex(TEX.armor, 1.1) });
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
  const stone = new THREE.MeshStandardMaterial({ color: 0xa6b2a8, roughness: 0.88, map: heroTex(TEX.stonecarve, 2.2, 1.4) });
  const dark = new THREE.MeshStandardMaterial({ color: 0x4a5650, roughness: 0.9, map: heroTex(TEX.stonecarve, 1.6, 1) });
  const gold = new THREE.MeshStandardMaterial({ color: 0xffe1a0, roughness: 0.32, metalness: 0.7, map: heroTex(TEX.gold, 2, 1) });
  const roof = new THREE.MeshStandardMaterial({ color: 0x707c82, roughness: 0.74, metalness: 0.08, map: heroTex(TEX.roof, 3, 1) });
  const runeTex = heroTex(TEX.runes, 3, 1);
  const runeMat = new THREE.MeshStandardMaterial({
    color: 0x141c26, roughness: 0.7, map: runeTex, emissive: tc, emissiveMap: runeTex, emissiveIntensity: 2.0,
  });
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
  const eave1 = cyl(2.55, 1.6, 0.55, roof, 8, 0, 5.35, 0);
  root.add(eave1);
  // 檐口金边
  const eaveRim = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.035, 4, 40), gold);
  eaveRim.rotation.x = Math.PI / 2;
  eaveRim.position.y = 5.6;
  root.add(eaveRim);
  const eave2 = cyl(1.95, 1.1, 0.5, gold, 8, 0, 6.4, 0);
  root.add(eave2);
  // 塔身符文环
  const runeBand = new THREE.Mesh(new THREE.CylinderGeometry(1.52, 1.55, 0.4, 32, 1, true), runeMat);
  runeBand.position.y = 2.05;
  root.add(runeBand);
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
  const stone = new THREE.MeshStandardMaterial({ color: 0x8d9a92, roughness: 0.85, map: heroTex(TEX.stonecarve, 2, 1) });
  const gold = new THREE.MeshStandardMaterial({ color: 0xffe1a0, roughness: 0.3, metalness: 0.75, map: heroTex(TEX.gold, 1.8, 1) });
  const runeTex = heroTex(TEX.runes, 4, 1);
  const runeMat = new THREE.MeshStandardMaterial({
    color: 0x101820, roughness: 0.6, map: runeTex, emissive: tc, emissiveMap: runeTex, emissiveIntensity: 2.4,
  });
  const gemColor = new THREE.Color(tc).multiplyScalar(0.5);
  const crystalMat = new THREE.MeshStandardMaterial({
    color: gemColor, emissive: tc, emissiveIntensity: 0.7, roughness: 0.18, metalness: 0.2,
    transparent: true, opacity: 0.95, flatShading: true,
  });

  root.add(cyl(3.6, 4.2, 0.8, stone, 10, 0, 0.4, 0));
  root.add(cyl(2.8, 3.6, 0.5, gold, 10, 0, 1.0, 0));
  // 悬浮符文环
  const runeBand = new THREE.Mesh(new THREE.CylinderGeometry(2.72, 2.88, 0.42, 48, 1, true), runeMat);
  runeBand.position.y = 1.55;
  root.add(runeBand);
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
    const rock = kind === 'boar'
      ? mat(0x8a5a3a, { rough: 0.95, flat: true })
      : new THREE.MeshStandardMaterial({ color: 0x6b7a6a, roughness: 0.95, flatShading: true, map: heroTex(TEX.stonecarve, 1.6) });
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
  // 英雄使用逐角色动画系统
  if (u.kind === 'hero') {
    updateHeroVisual(u, dt);
    return;
  }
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
