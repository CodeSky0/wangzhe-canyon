// 逐英雄、逐技能的专属表现层
// 在 skills.js 的通用判定之上叠加：弹道造型、命中反馈、施法法阵与终极技能演出
import * as THREE from 'three';
import { S } from './state.js';
import {
  spawnParticles, ringPulse, addSlash, addBeam, groundCrack, fxExplosion,
} from './fx.js';

const TAU = Math.PI * 2;
const rnd = (a = 0, b = 1) => a + Math.random() * (b - a);
const V = (x, z, y = 0) => new THREE.Vector3(x, y, z);

const effects = [];

function track(obj, dur, update, onEnd) {
  effects.push({ obj, t: 0, dur, update, onEnd });
}

// ---------------------------------------------------------------
// 法阵 / 纹样
// ---------------------------------------------------------------
const glyphCache = {};
function glyphTexture(kind) {
  if (glyphCache[kind]) return glyphCache[kind];
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  ctx.translate(128, 128);
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 2;
  const circle = (r, w = 2, a0 = 0, a1 = TAU) => {
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.arc(0, 0, r, a0, a1);
    ctx.stroke();
  };
  switch (kind) {
    case 'ice':
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate((i / 6) * TAU);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -108); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, -70); ctx.lineTo(-20, -88); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, -70); ctx.lineTo(20, -88); ctx.stroke();
        ctx.restore();
      }
      circle(118, 1.4);
      break;
    case 'lotus':
      for (let i = 0; i < 8; i++) {
        ctx.save();
        ctx.rotate((i / 8) * TAU);
        ctx.beginPath();
        ctx.ellipse(0, -62, 24, 62, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
      circle(30, 1.4);
      circle(118, 1.2);
      break;
    case 'star':
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i / 5) * TAU;
        const a2 = a + (2 / 5) * TAU;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 104, Math.sin(a) * 104);
        ctx.lineTo(Math.cos(a2) * 104, Math.sin(a2) * 104);
        ctx.stroke();
      }
      circle(112, 1.6);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 120, Math.sin(a) * 120, 3, 0, TAU);
        ctx.fill();
      }
      break;
    case 'constellation': {
      const pts = [];
      for (let i = 0; i < 7; i++) pts.push([Math.cos(i * 2.3) * 92, Math.sin(i * 1.7) * 82]);
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.stroke();
      pts.forEach((p) => { ctx.beginPath(); ctx.arc(p[0], p[1], 4, 0, TAU); ctx.fill(); });
      circle(118, 1.2);
      break;
    }
    case 'wind':
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        for (let i = 0; i < 40; i++) {
          const a = (i / 40) * TAU * 1.5;
          const r = 18 + a * 13 + k * 20;
          const x = Math.cos(a) * r, y = Math.sin(a) * r;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      circle(118, 1.2);
      break;
    case 'blade':
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate((i / 6) * TAU);
        ctx.beginPath();
        ctx.moveTo(0, -30);
        ctx.lineTo(-12, -100);
        ctx.lineTo(0, -122);
        ctx.lineTo(12, -100);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }
      circle(36, 1.4);
      circle(118, 1.2);
      break;
    case 'hex':
      for (let k = 0; k < 3; k++) {
        const r = 38 + k * 30;
        ctx.beginPath();
        for (let i = 0; i <= 6; i++) {
          const a = (i / 6) * TAU;
          const x = Math.cos(a) * r, y = Math.sin(a) * r;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      break;
    case 'shell': {
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 20, 92, Math.PI * 1.06, Math.PI * 1.94); ctx.stroke();
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 38, -71);
        ctx.lineTo(i * 54, 96);
        ctx.stroke();
      }
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(0, 20 + i * 30, 92 - i * 20, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
      }
      break;
    }
    case 'ink':
      for (let i = 0; i < 9; i++) {
        ctx.save();
        ctx.rotate((i / 9) * TAU + rnd(-0.2, 0.2));
        ctx.beginPath();
        ctx.ellipse(0, -74, rnd(8, 22), rnd(34, 64), 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
      circle(110, 1.2);
      break;
    default:
      circle(112, 1.5);
      circle(72, 1);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 74, Math.sin(a) * 74);
        ctx.lineTo(Math.cos(a) * 108, Math.sin(a) * 108);
        ctx.stroke();
      }
      break;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  glyphCache[kind] = t;
  return t;
}

const GLYPH_BY_HERO = {
  changfeng: 'blade', xuanji: 'constellation', zhuyue: 'star', wuhen: 'blade',
  shanhe: 'shell', mobai: 'lotus', chixiao: 'blade', qingluan: 'wind',
  bailu: 'ice', xuanwu: 'hex',
};

export function castSigil(u, sk, color) {
  const kind = GLYPH_BY_HERO[u.def.id] || 'circle';
  const isDash = sk.type === 'dash';
  const radius = isDash ? 2.4 : (sk.ult ? 3.6 : 2.6);
  addGlyph(u.pos, color, radius, sk.ult ? 1.1 : 0.7, kind, sk.ult ? 0.5 : 0.4);
  if (!isDash) {
    spawnParticles(u.pos, {
      count: sk.ult ? 26 : 12, color, speed: sk.ult ? 3.4 : 1.8, lifeTime: sk.ult ? 1.0 : 0.6,
      size: 0.34, yOff: 0.15, gravity: 2.6, spread: 0.9, floor: false,
    });
  }
}

export function addGlyph(pos, color, radius, dur = 0.8, kind = 'circle', opacity = 0.6, follow = null) {
  opacity = Math.min(opacity, 0.5);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({
      map: glyphTexture(kind), color, transparent: true, opacity,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(pos.x, 0.09, pos.z);
  mesh.frustumCulled = false;
  S.scene.add(mesh);
  track(mesh, dur, (p) => {
    mesh.rotation.z += 0.008;
    mesh.material.opacity = opacity * (1 - p) * (0.6 + Math.sin(p * Math.PI) * 0.7);
    const s = 0.65 + p * 0.45;
    mesh.scale.setScalar(s);
    if (follow) mesh.position.set(follow.pos.x, 0.09, follow.pos.z);
  }, () => {
    S.scene.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
  });
}

// ---------------------------------------------------------------
// 弹道造型
// ---------------------------------------------------------------
const SHOT_BY_HERO = {
  changfeng: ['crescent', 'crescent', 'crescent', 'crescent'],
  xuanji: ['comet', 'comet', 'comet', 'comet'],
  zhuyue: ['sunArrow', 'arrow', 'arrow', 'sunArrow'],
  wuhen: ['kunai', 'kunai', 'kunai', 'kunai'],
  shanhe: ['stone', 'stone', 'stone', 'stone'],
  mobai: ['ink', 'ink', 'ink', 'ink'],
  chixiao: ['flameCrescent', 'flameCrescent', 'flameCrescent', 'flameCrescent'],
  qingluan: ['windCrescent', 'windCrescent', 'windCrescent', 'windCrescent'],
  bailu: ['iceArrow', 'iceArrow', 'iceArrow', 'iceArrow'],
  xuanwu: ['stone', 'stone', 'stone', 'stone'],
};

function glowBasic(color, opacity = 0.6) {
  return new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  });
}

export function buildSkillShot(u, sk, color, index = 0, mode = 'line') {
  const kind = (SHOT_BY_HERO[u.def.id] || [])[index] || 'orb';
  const g = new THREE.Group();
  const size = Math.min(1.5, Math.max(0.7, (sk.radius || 2) * 0.42));

  switch (kind) {
    case 'crescent': {
      const arc = new THREE.Mesh(new THREE.RingGeometry(0.5, 1.0, 28, 1, -1.15, 2.3), glowBasic(color, 0.72));
      arc.scale.setScalar(size * 1.25);
      g.add(arc);
      const core = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.62, 24, 1, -1.0, 2.0), glowBasic(0xffffff, 0.9));
      core.scale.setScalar(size * 1.15);
      core.position.z = 0.02;
      g.add(core);
      const trail = new THREE.Mesh(new THREE.PlaneGeometry(size * 0.5, size * 2.4), glowBasic(color, 0.25));
      trail.position.z = -size * 1.2;
      trail.rotation.x = 0;
      g.add(trail);
      break;
    }
    case 'windCrescent': {
      const arc = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.98, 30, 1, -1.3, 2.6), glowBasic(color, 0.6));
      arc.scale.setScalar(size * 1.35);
      g.add(arc);
      for (let i = 0; i < 2; i++) {
        const line = new THREE.Mesh(new THREE.RingGeometry(0.7 + i * 0.12, 0.73 + i * 0.12, 26, 1, -1.1, 2.2), glowBasic(0xffffff, 0.4 - i * 0.12));
        line.scale.setScalar(size * 1.3);
        line.position.z = (i + 1) * 0.01;
        g.add(line);
      }
      break;
    }
    case 'flameCrescent': {
      const arc = new THREE.Mesh(new THREE.RingGeometry(0.5, 1.02, 30, 1, -1.25, 2.5), glowBasic(color, 0.78));
      arc.scale.setScalar(size * 1.3);
      g.add(arc);
      const inner = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.62, 24, 1, -1.15, 2.3), glowBasic(0xffd27a, 0.65));
      inner.scale.setScalar(size * 1.2);
      inner.position.z = 0.02;
      g.add(inner);
      break;
    }
    case 'comet': {
      const orb = new THREE.Mesh(new THREE.SphereGeometry(size * 0.42, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      g.add(orb);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(size * 0.9, 14, 12), glowBasic(color, 0.36));
      g.add(glow);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(size * 0.5, size * 2.4, 8, 1, true), glowBasic(color, 0.28));
      tail.rotation.x = -Math.PI / 2;
      tail.position.z = -size * 1.3;
      g.add(tail);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(size * 0.6, size * 0.035, 4, 18), glowBasic(color, 0.7));
      ring.rotation.x = Math.PI / 2.4;
      g.add(ring);
      break;
    }
    case 'sunArrow': {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(size * 0.09, size * 0.09, size * 2.6, 6), new THREE.MeshBasicMaterial({ color: 0xfff0c8 }));
      shaft.rotation.x = Math.PI / 2;
      g.add(shaft);
      const head = new THREE.Mesh(new THREE.ConeGeometry(size * 0.26, size * 0.8, 6), glowBasic(0xffd27a, 0.95));
      head.rotation.x = Math.PI / 2;
      head.position.z = size * 1.6;
      g.add(head);
      const aura = new THREE.Mesh(new THREE.CylinderGeometry(size * 0.3, size * 0.12, size * 3.2, 8, 1, true), glowBasic(color, 0.28));
      aura.rotation.x = Math.PI / 2;
      g.add(aura);
      const fletch = new THREE.Mesh(new THREE.PlaneGeometry(size * 0.7, size * 0.7), glowBasic(color, 0.55));
      fletch.position.z = -size * 1.1;
      fletch.rotation.z = Math.PI / 4;
      g.add(fletch);
      break;
    }
    case 'iceArrow': {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(size * 0.08, size * 0.08, size * 2.2, 5), new THREE.MeshBasicMaterial({ color: 0xe8faff }));
      shaft.rotation.x = Math.PI / 2;
      g.add(shaft);
      const head = new THREE.Mesh(new THREE.OctahedronGeometry(size * 0.32, 0), glowBasic(color, 0.95));
      head.position.z = size * 1.35;
      g.add(head);
      for (let i = 0; i < 4; i++) {
        const shard = new THREE.Mesh(new THREE.ConeGeometry(size * 0.09, size * 0.6, 4), glowBasic(0xdff4ff, 0.65));
        shard.rotation.x = Math.PI / 2;
        shard.position.set(Math.cos(i * 1.7) * size * 0.28, Math.sin(i * 1.7) * size * 0.28, -size * (0.3 + i * 0.2));
        g.add(shard);
      }
      break;
    }
    case 'kunai': {
      const body = new THREE.Mesh(new THREE.ConeGeometry(size * 0.16, size * 1.1, 4), new THREE.MeshBasicMaterial({ color: 0xcfe8d8 }));
      body.rotation.x = Math.PI / 2;
      g.add(body);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(size * 0.18, size * 0.035, 4, 12), glowBasic(0x8affb0, 0.9));
      ring.position.z = -size * 0.62;
      g.add(ring);
      const aura = new THREE.Mesh(new THREE.SphereGeometry(size * 0.34, 10, 8), glowBasic(color, 0.35));
      g.add(aura);
      break;
    }
    case 'ink': {
      const blob = new THREE.Mesh(new THREE.SphereGeometry(size * 0.38, 12, 10), new THREE.MeshBasicMaterial({ color: 0x1a3a34 }));
      g.add(blob);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(size * 0.72, 14, 12), glowBasic(color, 0.34));
      g.add(glow);
      for (let i = 0; i < 4; i++) {
        const drop = new THREE.Mesh(new THREE.SphereGeometry(size * (0.1 + rnd(0, 0.08)), 6, 5), glowBasic(color, 0.7));
        drop.position.set(rnd(-0.3, 0.3) * size, rnd(-0.3, 0.3) * size, -size * (0.4 + i * 0.3));
        g.add(drop);
      }
      break;
    }
    default: {
      const core = new THREE.Mesh(new THREE.SphereGeometry(size * 0.3, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      g.add(core);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(size * 0.7, 12, 10), glowBasic(color, 0.4));
      g.add(glow);
      break;
    }
  }
  g.userData.kind = kind;
  g.userData.index = index;
  return g;
}

export function shotTrail(source, index, pos, color, dt) {
  const kind = (SHOT_BY_HERO[source.def.id] || [])[index] || 'orb';
  let color2 = color;
  let count = 1;
  let size = 0.28;
  let gravity = 0;
  if (kind === 'flameCrescent') { color2 = Math.random() < 0.5 ? 0xff8a4d : 0xffcf6a; size = 0.4; gravity = 1.2; }
  else if (kind === 'windCrescent') { color2 = 0xb8fff0; size = 0.24; }
  else if (kind === 'iceArrow') { color2 = 0xdff4ff; size = 0.3; }
  else if (kind === 'kunai') { color2 = 0x8affb0; size = 0.26; }
  else if (kind === 'ink') { color2 = Math.random() < 0.5 ? 0x2f5a52 : color; size = 0.32; }
  else if (kind === 'sunArrow') { color2 = 0xffd27a; size = 0.42; }
  else if (kind === 'comet') { color2 = color; size = 0.4; }
  else if (kind === 'crescent') { color2 = 0xbfe6ff; size = 0.3; }
  if (Math.random() > 0.65) count = 0;
  spawnParticles(pos, {
    count, color: color2, speed: 0.6, lifeTime: 0.36, size, yOff: 0, gravity,
    spread: 0.18, drag: 1.2, floor: false,
  });
  return true;
}

export function shotImpact(u, sk, pos, color, index = 0) {
  const kind = (SHOT_BY_HERO[u.def.id] || [])[index] || 'orb';
  const c = V(pos.x, pos.z);
  switch (kind) {
    case 'crescent': {
      addSlash(c, Math.random() * TAU, 0xbfe6ff, { radius: 2.2, y: 1.1, duration: 0.22, tilt: 0.7 });
      spawnParticles(c, { count: 10, color: 0xffffff, speed: 5, lifeTime: 0.3, size: 0.36, yOff: 1.0, gravity: -6 });
      break;
    }
    case 'windCrescent': {
      ringPulse(c, { color, radius: 2.6, duration: 0.3, opacity: 0.7, y: 1.0 });
      spawnParticles(c, { count: 12, color: 0xb8fff0, speed: 4.6, lifeTime: 0.45, size: 0.32, yOff: 1.0, gravity: -1.5 });
      break;
    }
    case 'flameCrescent': {
      fxExplosion(c, color, 2.4, 0.8);
      spawnParticles(c, { count: 16, color: 0xffcf6a, speed: 4.2, lifeTime: 0.6, size: 0.4, yOff: 1.0, gravity: 2.2 });
      groundCrack(c, 0xff8a4d, 2.0, 1.0);
      break;
    }
    case 'comet': {
      ringPulse(c, { color, radius: 2.4, duration: 0.35, opacity: 0.9, y: 0.8 });
      ringPulse(c, { color: 0xffffff, radius: 1.5, duration: 0.25, opacity: 0.7, y: 1.1 });
      spawnParticles(c, { count: 18, color: 0xffffff, speed: 5.5, lifeTime: 0.5, size: 0.34, yOff: 1.0, gravity: -3 });
      break;
    }
    case 'sunArrow': {
      ringPulse(c, { color: 0xffb066, radius: 3.2, duration: 0.4, opacity: 0.85, y: 0.9 });
      spawnParticles(c, { count: 20, color: 0xffd27a, speed: 6, lifeTime: 0.55, size: 0.4, yOff: 1.1, gravity: -2 });
      break;
    }
    case 'iceArrow': {
      ringPulse(c, { color: 0xbfe8ff, radius: 2.2, duration: 0.35, opacity: 0.75, y: 1.0 });
      spawnParticles(c, { count: 14, color: 0xdff4ff, speed: 5, lifeTime: 0.5, size: 0.32, yOff: 1.0, gravity: -7 });
      addIceCrystals(c, 0xbfe8ff, 1.6, 4, 0.5);
      break;
    }
    case 'kunai': {
      spawnParticles(c, { count: 12, color: 0x8affb0, speed: 3.4, lifeTime: 0.6, size: 0.34, yOff: 1.0, gravity: -2 });
      ringPulse(c, { color: 0x8affb0, radius: 1.8, duration: 0.4, opacity: 0.5, y: 0.9 });
      break;
    }
    case 'ink': {
      addInkSplat(c, color, 2.0, 0.9);
      spawnParticles(c, { count: 12, color: 0x1a3a34, speed: 3.2, lifeTime: 0.55, size: 0.4, yOff: 1.0, gravity: -4 });
      break;
    }
    default:
      break;
  }
}

// ---------------------------------------------------------------
// 技能演出
// ---------------------------------------------------------------
export function presentSkill(u, i, sk, aimP, color, power) {
  const id = u.def.id;
  const c = V(aimP.x, aimP.z);
  switch (id) {
    case 'changfeng': return changfengFx(u, i, sk, c, color);
    case 'xuanji': return xuanjiFx(u, i, sk, c, color);
    case 'zhuyue': return zhuyueFx(u, i, sk, c, color);
    case 'wuhen': return wuhenFx(u, i, sk, c, color);
    case 'shanhe': return shanheFx(u, i, sk, c, color);
    case 'mobai': return mobaiFx(u, i, sk, c, color);
    case 'chixiao': return chixiaoFx(u, i, sk, c, color);
    case 'qingluan': return qingluanFx(u, i, sk, c, color);
    case 'bailu': return bailuFx(u, i, sk, c, color);
    case 'xuanwu': return xuanwuFx(u, i, sk, c, color);
    default: return null;
  }
}

// ---------------- 长风 ----------------
function changfengFx(u, i, sk, c, color) {
  if (i === 0) {
    // 破风斩：三道交错剑气
    for (let k = 0; k < 2; k++) {
      const pos = V(u.pos.x, u.pos.z);
      addSlash(pos, u.facing + (k - 0.5) * 0.5, color, { radius: 2.6 + k * 0.5, y: 1.2 + k * 0.35, duration: 0.26 });
    }
    spawnParticles(c, { count: 10, color: 0xbfe6ff, speed: 4.5, lifeTime: 0.4, size: 0.3, yOff: 1.1, gravity: -2 });
  } else if (i === 1) {
    // 疾影步：残影 + 落点剑圈
    const from = u._lastDash ? u._lastDash.from : u.pos;
    const to = u._lastDash ? u._lastDash.to : u.pos;
    for (let k = 0; k < 3; k++) {
      const t = (k + 1) / 4;
      spawnParticles(V(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t), {
        count: 3, color, speed: 1.2, lifeTime: 0.4, size: 0.4, yOff: 1.0, gravity: 0, spread: 0.5, floor: false,
      });
    }
    addSlash(u.pos, u.facing, color, { radius: 3.0, y: 1.1, duration: 0.28 });
  } else if (i === 2) {
    // 剑气护体：四柄剑灵环绕
    addOrbitBlades(u, 4, color, 2.2);
  } else {
    // 万剑归宗：剑雨 + 剑阵
    const pos = V(u.pos.x, u.pos.z);
    addGlyph(pos, 0xbfe6ff, 6.2, 2.6, 'blade', 0.42);
    addSwordRain(pos, color, 8.5, 14, { dur: 2.4, delay: 0.15 });
    ringPulse(pos, { color: 0xbfe6ff, radius: 9, duration: 0.6, opacity: 0.8 });
    S.shake = Math.max(S.shake, 0.7);
    S.hitStop = Math.max(S.hitStop || 0, 0.07);
  }
}

// ---------------- 玄机 ----------------
function xuanjiFx(u, i, sk, c, color) {
  if (i === 0) {
    ringPulse(c, { color, radius: 2.6, duration: 0.4, opacity: 0.6, y: 0.8 });
    addGlyph(c, color, 2.4, 0.7, 'star', 0.6);
    spawnParticles(c, { count: 8, color: 0xffffff, speed: 3, lifeTime: 0.5, size: 0.28, yOff: 1.2, gravity: 0.6 });
  } else if (i === 1) {
    // 星阵：阵眼 + 星点连线
    addGlyph(c, color, sk.radius || 5, (sk.dur || 4) + 0.2, 'constellation', 0.55);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU + 0.3;
      spawnParticles(V(c.x + Math.cos(a) * (sk.radius || 5) * 0.7, c.z + Math.sin(a) * (sk.radius || 5) * 0.7), {
        count: 1, color: k % 2 ? color : 0xffffff, speed: 0.4, lifeTime: 1.4, size: 0.32, yOff: 0.3, gravity: 0.6, floor: false,
      });
    }
  } else if (i === 2) {
    // 星移：两端星尘
    addGlyph(u.pos, color, 2.2, 0.6, 'star', 0.8);
    ringPulse(u.pos, { color: 0xd9b3ff, radius: 3.4, duration: 0.45, opacity: 0.8 });
    spawnParticles(u.pos, { count: 20, color: 0xffffff, speed: 2.4, lifeTime: 0.6, size: 0.3, yOff: 1.2, gravity: 0.8 });
  } else {
    // 天罚：星环天降
    addGlyph(c, 0xe0c2ff, 5.6, 1.6, 'star', 0.5);
    addGlyph(c, color, 5.0, 1.2, 'constellation', 0.45);
    addStarFall(c, color, 4.0, 0.7);
    S.shake = Math.max(S.shake, 0.6);
    S.hitStop = Math.max(S.hitStop || 0, 0.06);
  }
}

// ---------------- 朱月 ----------------
function zhuyueFx(u, i, sk, c, color) {
  if (i === 0) {
    const from = V(u.pos.x, u.pos.z);
    addBeam(V(from.x, 1.4, from.z), V(c.x, 1.4, c.z), color, 0.14, 0.35);
    ringPulse(c, { color: 0xffb066, radius: 2.2, duration: 0.35, opacity: 0.7, y: 0.9 });
  } else if (i === 1) {
    arrowRain(c, color, sk.radius || 5.2);
  } else if (i === 2) {
    ringPulse(u.pos, { color, radius: 3.2, duration: 0.6, opacity: 0.7 });
    spawnParticles(u.pos, { count: 16, color: 0xffd9a8, speed: 2.2, lifeTime: 0.8, size: 0.3, yOff: 0.8, gravity: 1.6 });
  } else {
    // 逐日：贯穿全场的光箭
    addBeam(V(u.pos.x, 1.5, u.pos.z), V(c.x, 1.5, c.z), 0xffb066, 0.5, 0.6);
    addBeam(V(u.pos.x, 1.5, u.pos.z), V(c.x, 1.5, c.z), 0xffffff, 0.16, 0.5);
    spawnParticles(V(u.pos.x, u.pos.z), { count: 24, color: 0xffd27a, speed: 5, lifeTime: 0.7, size: 0.4, yOff: 1.2, gravity: 0.6 });
    S.shake = Math.max(S.shake, 0.6);
    S.hitStop = Math.max(S.hitStop || 0, 0.06);
  }
}

// ---------------- 无痕 ----------------
function wuhenFx(u, i, sk, c, color) {
  if (i === 0) {
    const from = u._lastDash ? u._lastDash.from : u.pos;
    const to = u._lastDash ? u._lastDash.to : u.pos;
    for (let k = 0; k < 2; k++) {
      spawnParticles(V(from.x + (to.x - from.x) * (k + 1) / 3, from.z + (to.z - from.z) * (k + 1) / 3), {
        count: 8, color: 0x2a1b3d, speed: 1.4, lifeTime: 0.55, size: 0.35, yOff: 1.0, gravity: 0.4, spread: 0.6, floor: false,
      });
    }
    addCrossSlash(u.pos, color);
  } else if (i === 1) {
    spawnParticles(c, { count: 10, color: 0x2a6b3a, speed: 2.2, lifeTime: 0.9, size: 0.4, yOff: 0.4, gravity: 1.2 });
    addGlyph(c, 0x8affb0, 1.8, 1.2, 'circle', 0.4);
  } else if (i === 2) {
    ringPulse(u.pos, { color: 0x2a1b3d, radius: 3.2, duration: 0.7, opacity: 0.9 });
    spawnParticles(u.pos, { count: 22, color: 0x8a6bff, speed: 2.6, lifeTime: 0.8, size: 0.34, yOff: 1.0, gravity: 0, spread: 0.8, floor: false });
  } else {
    // 影杀：三道影分身突袭
    const baseAng = u.facing;
    for (let k = 0; k < 3; k++) {
      const a = baseAng + (k - 1) * 0.7;
      const p = V(c.x + Math.cos(a) * 2.4, c.z + Math.sin(a) * 2.4);
      addCrossSlash(p, k === 1 ? 0xc9b3ff : color);
      spawnShadowPillar(p, 0x8a6bff, 3.6, 0.5 + k * 0.08);
    }
    ringPulse(c, { color: 0xc9b3ff, radius: 5.5, duration: 0.6, opacity: 0.8 });
    S.shake = Math.max(S.shake, 0.6);
    S.hitStop = Math.max(S.hitStop || 0, 0.06);
  }
}

// ---------------- 山河 ----------------
function shanheFx(u, i, sk, c, color) {
  if (i === 0) {
    addShockRing(u.pos, color, 4.6, 0.55);
    groundCrack(u.pos, 0xffcf8a, 3.0, 2.2);
    addStoneSpikes(u.pos, 0xd8a24a, 3.6, 6, 0.8);
  } else if (i === 1) {
    addOrbitSlabs(u, 3, color, 4.5);
    ringPulse(u.pos, { color, radius: 3.4, duration: 0.8, opacity: 0.8 });
  } else if (i === 2) {
    const from = u._lastDash ? u._lastDash.from : u.pos;
    const to = u._lastDash ? u._lastDash.to : u.pos;
    for (let k = 0; k < 4; k++) {
      const t = (k + 1) / 5;
      addStoneSpikes(V(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t), color, 2.0, 4, 0.6);
    }
    addGlyph(to, color, 3.4, 0.7, 'shell', 0.6);
  } else {
    addGlyph(u.pos, 0xffd28a, 6.8, 2.2, 'shell', 0.45);
    addGlyph(u.pos, color, 6.5, 1.6, 'hex', 0.45);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU;
      addStoneSpikes(V(u.pos.x + Math.cos(a) * 6.5, u.pos.z + Math.sin(a) * 6.5), color, 2.2, 5, 0.9);
    }
    groundCrack(u.pos, 0xffd28a, 8, 3);
    addShockRing(u.pos, 0xffd28a, 9, 0.8);
    S.shake = Math.max(S.shake, 0.9);
    S.hitStop = Math.max(S.hitStop || 0, 0.08);
  }
}

// ---------------- 墨白 ----------------
function mobaiFx(u, i, sk, c, color) {
  if (i === 0) {
    addInkSplat(c, color, 2.2, 1.0);
    addBeam(V(u.pos.x, 1.3, u.pos.z), V(c.x, 1.3, c.z), 0x9fffd8, 0.1, 0.3);
  } else if (i === 1) {
    addLotus(c, 0x8fffc0, sk.radius || 7, 1.6);
    spawnParticles(c, { count: 24, color: 0x8fffc0, speed: 2.2, lifeTime: 1.1, size: 0.34, yOff: 0.3, gravity: 1.8, spread: 1.2 });
  } else if (i === 2) {
    addGlyph(u.pos, 0xb8ffe0, 3.2, 4.2, 'lotus', 0.5, u);
    addShieldRings(u, 0xb8ffe0, 4.0);
  } else {
    addGlyph(u.pos, 0xc8ffe8, 8, 2.4, 'lotus', 0.42);
    addLotus(u.pos, 0x8fffc0, 8, 2.2);
    for (let k = 0; k < 20; k++) {
      setTimeout(() => {
        if (!S.scene) return;
        spawnParticles(u.pos, {
          count: 1, color: 0xc8ffe8, speed: 0.5, lifeTime: 1.3, size: 0.28,
          yOff: rnd(4, 8), gravity: -1.4, spread: 7, floor: false,
        });
      }, k * 60);
    }
    S.shake = Math.max(S.shake, 0.4);
  }
}

// ---------------- 赤霄 ----------------
function chixiaoFx(u, i, sk, c, color) {
  if (i === 0) {
    addSlash(u.pos, u.facing, 0xffcf6a, { radius: 3.2, y: 1.3, duration: 0.28 });
    groundCrack(c, 0xff8a4d, 2.4, 1.4);
    spawnParticles(c, { count: 18, color: 0xff8a4d, speed: 4.2, lifeTime: 0.7, size: 0.4, yOff: 0.8, gravity: 1.6 });
  } else if (i === 1) {
    addFlameRing(u, 0xff6a3c, sk.dur || 4);
  } else if (i === 2) {
    const from = u._lastDash ? u._lastDash.from : u.pos;
    const to = u._lastDash ? u._lastDash.to : u.pos;
    for (let k = 0; k < 6; k++) {
      const t = (k + 1) / 7;
      spawnParticles(V(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t), {
        count: 4, color: k % 2 ? 0xff8a4d : 0xffcf6a, speed: 1.6, lifeTime: 0.7, size: 0.45, yOff: 1.1, gravity: 1.4, spread: 0.6, floor: false,
      });
    }
  } else {
    addMeteor(c, 0xffa04d, sk.radius || 7.5);
    groundCrack(c, 0xff6a3c, 6, 3);
    S.shake = Math.max(S.shake, 0.8);
    S.hitStop = Math.max(S.hitStop || 0, 0.07);
  }
}

// ---------------- 青鸾 ----------------
function qingluanFx(u, i, sk, c, color) {
  if (i === 0) {
    addSlash(u.pos, u.facing, 0xa8ffe8, { radius: 2.8, y: 1.2, duration: 0.24 });
    for (let k = 0; k < 3; k++) {
      const a = u.facing + (k - 1) * 0.5;
      spawnParticles(V(u.pos.x + Math.sin(a) * 2, u.pos.z + Math.cos(a) * 2), {
        count: 2, color: 0xb8fff0, speed: 2.6, lifeTime: 0.5, size: 0.3, yOff: 1.1, gravity: 0.4, spread: 0.4, floor: false,
      });
    }
  } else if (i === 1) {
    addVortex(c, color, sk.radius || 5, (sk.dur || 3.5) + 0.2);
  } else if (i === 2) {
    addFeatherWard(u, color, 4.2);
  } else {
    addVortex(c, 0xa8ffe8, (sk.radius || 8) * 1.15, (sk.dur || 5) + 0.3);
    addVortex(c, 0x5ff0c8, (sk.radius || 8) * 0.7, (sk.dur || 5) - 0.4);
    addGlyph(c, 0xa8ffe8, (sk.radius || 8) * 0.82, 2.6, 'wind', 0.45);
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * TAU;
      spawnParticles(V(c.x + Math.cos(a) * 5, c.z + Math.sin(a) * 5), {
        count: 2, color: 0xb8fff0, speed: 4.2, lifeTime: 1.0, size: 0.35, yOff: 0.2, gravity: 0.8, floor: false,
      });
    }
    S.shake = Math.max(S.shake, 0.85);
    S.hitStop = Math.max(S.hitStop || 0, 0.07);
  }
}

// ---------------- 白露 ----------------
function bailuFx(u, i, sk, c, color) {
  if (i === 0) {
    ringPulse(c, { color: 0xbfe8ff, radius: 2.0, duration: 0.35, opacity: 0.8, y: 1.0 });
    addIceCrystals(c, color, 2.2, 5, 0.6);
  } else if (i === 1) {
    addGlyph(c, 0x9fdcff, sk.radius || 4.8, (sk.dur || 4) + 0.2, 'ice', 0.6);
    addIceCrystals(c, 0xdff4ff, (sk.radius || 4.8) * 0.8, 8, 1.1);
  } else if (i === 2) {
    ringPulse(u.pos, { color: 0xdff2ff, radius: 3.2, duration: 0.6, opacity: 0.8 });
    spawnParticles(u.pos, { count: 20, color: 0xdff4ff, speed: 2.4, lifeTime: 0.9, size: 0.3, yOff: 0.6, gravity: -0.4, spread: 0.8, floor: false });
  } else {
    addBeam(V(u.pos.x, 1.4, u.pos.z), V(c.x, 1.4, c.z), 0x9fdcff, 0.6, 0.7);
    addBeam(V(u.pos.x, 1.4, u.pos.z), V(c.x, 1.4, c.z), 0xffffff, 0.2, 0.6);
    addIceCrystals(c, 0xdff4ff, 3.0, 10, 1.2);
    for (let k = 0; k < 5; k++) {
      const t = (k + 1) / 6;
      addIceCrystals(V(u.pos.x + (c.x - u.pos.x) * t, u.pos.z + (c.z - u.pos.z) * t), 0xbfe8ff, 1.4, 3, 0.6);
    }
    S.shake = Math.max(S.shake, 0.7);
    S.hitStop = Math.max(S.hitStop || 0, 0.06);
  }
}

// ---------------- 玄武 ----------------
function xuanwuFx(u, i, sk, c, color) {
  if (i === 0) {
    addShockRing(u.pos, color, 4.2, 0.5);
    addGlyph(u.pos, color, 3.6, 0.6, 'hex', 0.55);
  } else if (i === 1) {
    addShieldRings(u, color, 4.8);
    addGlyph(u.pos, color, 3.8, 4.6, 'shell', 0.5, u);
  } else if (i === 2) {
    addGlyph(c, color, sk.radius || 5.5, (sk.dur || 4) + 0.2, 'hex', 0.55);
    addShockRing(c, 0xbfe88a, (sk.radius || 5.5) * 0.8, 0.7);
    groundCrack(c, 0xbfe88a, 4, 2);
  } else {
    addGlyph(u.pos, 0xe8ffb0, 6.5, 2.2, 'shell', 0.45);
    addShellAvatar(u, color);
    ringPulse(u.pos, { color: 0xe8ffb0, radius: 7.5, duration: 0.8, opacity: 0.85 });
    addShockRing(u.pos, color, 7.5, 0.7);
    S.shake = Math.max(S.shake, 0.85);
    S.hitStop = Math.max(S.hitStop || 0, 0.07);
  }
}

// ---------------------------------------------------------------
// 具体演出组件
// ---------------------------------------------------------------
export function addSwordRain(pos, color, radius, count, opts = {}) {
  const dur = opts.dur || 1.6;
  for (let i = 0; i < count; i++) {
    const delay = (opts.delay || 0.1) + (i / count) * dur * 0.8;
    const life = delay + 0.95;
    const a = rnd(0, TAU);
    const r = Math.sqrt(Math.random()) * radius * 0.85;
    const x = pos.x + Math.cos(a) * r;
    const z = pos.z + Math.sin(a) * r;
    const g = new THREE.Group();
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.8, 0.03), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    g.add(blade);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.9, 0.06), glowBasic(color, 0.45));
    g.add(glow);
    const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.08), new THREE.MeshBasicMaterial({ color: 0x9fc4d8 }));
    hilt.position.y = -0.94;
    g.add(hilt);
    g.position.set(x, 11, z);
    g.rotation.set(0, rnd(0, TAU), Math.PI);
    g.frustumCulled = false;
    S.scene.add(g);
    track(g, life, (p) => {
      const fall = Math.max(0, Math.min(1, (p * life - delay) / 0.95));
      g.position.y = 11 - fall * 10.7;
      g.rotation.y += 0.02;
      if (fall >= 1) g.visible = false;
    }, () => {
      S.scene.remove(g);
      g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
      const hit = V(x, z);
      ringPulse(hit, { color, radius: 1.6, duration: 0.3, opacity: 0.7, y: 0.09 });
      spawnParticles(hit, { count: 6, color: 0xffffff, speed: 4, lifeTime: 0.3, size: 0.28, yOff: 0.3, gravity: -7 });
    });
  }
}

function addStarFall(c, color, radius, delay) {
  const warnRing = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.85, radius, 48),
    glowBasic(color, 0.5),
  );
  warnRing.rotation.x = -Math.PI / 2;
  warnRing.position.set(c.x, 0.1, c.z);
  S.scene.add(warnRing);
  const star = new THREE.Group();
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.0, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  star.add(core);
  const halo = new THREE.Mesh(new THREE.OctahedronGeometry(1.7, 0), glowBasic(color, 0.3));
  star.add(halo);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.06, 4, 26), glowBasic(color, 0.7));
  ring.rotation.x = Math.PI / 2;
  star.add(ring);
  star.position.set(c.x, 18, c.z);
  S.scene.add(star);
  track(star, 1.3, (p) => {
    warnRing.material.opacity = 0.5 * (0.5 + Math.sin(p * 30) * 0.4);
    warnRing.scale.setScalar(0.6 + p * 0.5);
    const k = Math.max(0, (p - delay) / (1 - delay));
    star.position.y = 18 - k * 16;
    star.rotation.y += 0.08;
    star.rotation.x += 0.04;
  }, () => {
    S.scene.remove(star);
    S.scene.remove(warnRing);
    star.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    warnRing.geometry.dispose();
    warnRing.material.dispose();
    fxExplosion(c, color, radius, 1.6);
    addShockRing(c, color, radius, 0.7);
    groundCrack(c, color, radius * 0.8, 2.6);
    S.shake = Math.max(S.shake, 0.6);
  });
}

function addMeteor(c, color, radius) {
  const warn = new THREE.Mesh(new THREE.RingGeometry(radius * 0.9, radius, 56), glowBasic(color, 0.55));
  warn.rotation.x = -Math.PI / 2;
  warn.position.set(c.x, 0.1, c.z);
  S.scene.add(warn);
  const meteor = new THREE.Group();
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.3, 0), new THREE.MeshBasicMaterial({ color: 0xffe0b0 }));
  meteor.add(core);
  const glow = new THREE.Mesh(new THREE.IcosahedronGeometry(2.3, 0), glowBasic(color, 0.35));
  meteor.add(glow);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(1.2, 7, 8, 1, true), glowBasic(color, 0.3));
  tail.rotation.x = -Math.PI / 2;
  tail.position.z = -4.5;
  meteor.add(tail);
  meteor.position.set(c.x, 20, c.z);
  S.scene.add(meteor);
  track(meteor, 1.5, (p) => {
    warn.material.opacity = 0.55 * (0.5 + Math.sin(p * 26) * 0.4);
    warn.scale.setScalar(0.55 + p * 0.55);
    const k = Math.max(0, (p - 0.35) / 0.6);
    meteor.position.y = 20 - k * 18;
    meteor.rotation.y += 0.06;
  }, () => {
    S.scene.remove(meteor);
    S.scene.remove(warn);
    meteor.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    warn.geometry.dispose(); warn.material.dispose();
    fxExplosion(c, color, radius, 2.2);
    addShockRing(c, color, radius, 0.8);
    groundCrack(c, 0xff6a3c, radius * 0.9, 3);
    S.shake = Math.max(S.shake, 0.9);
    S.hitStop = Math.max(S.hitStop || 0, 0.08);
  });
}

export function addVortex(c, color, radius, dur) {
  const g = new THREE.Group();
  g.position.set(c.x, 0, c.z);
  S.scene.add(g);
  const rings = [];
  for (let i = 0; i < 4; i++) {
    const r = radius * (0.4 + i * 0.18);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.035, 4, 40), glowBasic(color, 0.55 - i * 0.08));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.15 + i * 0.75;
    g.add(ring);
    rings.push({ ring, r, dir: i % 2 ? 1 : -1 });
  }
  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.2, radius * 0.55, 5, 12, 1, true),
    glowBasic(color, 0.14),
  );
  core.position.y = 2.5;
  g.add(core);
  const dir = Math.random() < 0.5 ? 1 : -1;
  track(g, dur, (p, dt) => {
    rings.forEach((o, i) => {
      o.ring.rotation.z += dt * (2.2 + i * 0.8) * o.dir * dir;
      o.ring.position.y = 0.2 + ((p * 5 + i * 0.8) % 3.6);
      o.ring.material.opacity = (0.55 - i * 0.08) * (1 - p * 0.3);
    });
    g.rotation.y += dt * 1.4 * dir;
    core.material.opacity = 0.12 * (1 - p * 0.5);
    if (Math.random() < dt * 24) {
      const a = rnd(0, TAU), r = rnd(radius * 0.3, radius);
      spawnParticles(V(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r), {
        count: 1, color, speed: 2.4, lifeTime: 0.6, size: 0.3, yOff: rnd(0.1, 2.6), gravity: 1.8, spread: 0.3, floor: false,
      });
    }
  }, () => {
    S.scene.remove(g);
    g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  });
}

export function addIceCrystals(pos, color, radius, count, dur = 0.8) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + rnd(-0.3, 0.3);
    const r = radius * rnd(0.35, 0.95);
    const h = rnd(1.2, 2.6);
    const mesh = new THREE.Mesh(new THREE.ConeGeometry(rnd(0.16, 0.3), h, 5), new THREE.MeshStandardMaterial({
      color: 0xdff4ff, emissive: color, emissiveIntensity: 0.8, roughness: 0.2,
      transparent: true, opacity: 0.92, flatShading: true,
    }));
    mesh.position.set(pos.x + Math.cos(a) * r, -h / 2, pos.z + Math.sin(a) * r);
    mesh.rotation.z = rnd(-0.2, 0.2);
    mesh.castShadow = true;
    S.scene.add(mesh);
    track(mesh, dur, (p) => {
      const e = p < 0.3 ? p / 0.3 : 1;
      mesh.position.y = -h / 2 + e * h * 0.5 * 0.55;
      mesh.material.opacity = 0.92 * (1 - Math.max(0, (p - 0.6) / 0.4));
    }, () => {
      S.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    });
  }
}

export function addStoneSpikes(pos, color, radius, count, dur = 0.8) {
  for (let i = 0; i < count; i++) {
    const a = rnd(0, TAU);
    const r = radius * rnd(0.3, 0.95);
    const h = rnd(0.9, 2.2);
    const mesh = new THREE.Mesh(new THREE.ConeGeometry(rnd(0.25, 0.5), h, 5), new THREE.MeshStandardMaterial({
      color: 0x6b5a3a, emissive: color, emissiveIntensity: 0.25, roughness: 0.9, flatShading: true,
    }));
    mesh.position.set(pos.x + Math.cos(a) * r, -h * 0.6, pos.z + Math.sin(a) * r);
    mesh.rotation.y = rnd(0, TAU);
    mesh.castShadow = true;
    S.scene.add(mesh);
    S.shake = Math.max(S.shake, 0.12);
    track(mesh, dur, (p) => {
      const e = p < 0.25 ? p / 0.25 : 1;
      mesh.position.y = -h * 0.6 + e * h * 0.5;
      mesh.material.opacity = 1;
    }, () => {
      S.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
      spawnParticles(V(mesh.position.x, mesh.position.z), {
        count: 5, color: 0xd8c8a8, speed: 3, lifeTime: 0.5, size: 0.35, yOff: 0.3, gravity: -6,
      });
    });
  }
}

function addInkSplat(pos, color, radius, dur) {
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 24),
    new THREE.MeshBasicMaterial({ color: 0x1a3a34, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(pos.x, 0.075, pos.z);
  S.scene.add(mesh);
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.7, radius, 32), glowBasic(color, 0.5));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(pos.x, 0.08, pos.z);
  S.scene.add(ring);
  track(mesh, dur, (p) => {
    mesh.material.opacity = 0.55 * (1 - p);
    mesh.scale.setScalar(0.6 + p * 0.5);
    ring.material.opacity = 0.5 * (1 - p);
    ring.scale.setScalar(0.8 + p * 0.6);
  }, () => {
    S.scene.remove(mesh); S.scene.remove(ring);
    mesh.geometry.dispose(); mesh.material.dispose();
    ring.geometry.dispose(); ring.material.dispose();
    spawnParticles(pos, { count: 10, color, speed: 3.4, lifeTime: 0.5, size: 0.3, yOff: 0.4, gravity: -4 });
  });
}

function addLotus(pos, color, radius, dur) {
  const g = new THREE.Group();
  g.position.set(pos.x, 0.08, pos.z);
  S.scene.add(g);
  const petals = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    const petal = new THREE.Mesh(
      new THREE.PlaneGeometry(0.55, radius * 1.1),
      new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0.30, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.DoubleSide,
      }),
    );
    petal.position.set(Math.cos(a) * radius * 0.4, 0, Math.sin(a) * radius * 0.4);
    petal.rotation.x = -Math.PI / 2;
    petal.rotation.z = -a;
    g.add(petal);
    petals.push(petal);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.85, 0.04, 4, 44), glowBasic(color, 0.5));
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  track(g, dur, (p, dt) => {
    const open = Math.min(1, p * 2.2);
    petals.forEach((pt, i) => {
      pt.scale.set(open, 0.5 + open * 0.6, 1);
      pt.position.set(Math.cos((i / 10) * TAU) * radius * (0.25 + open * 0.5), 0.05 + Math.sin(p * 6 + i) * 0.04, Math.sin((i / 10) * TAU) * radius * (0.25 + open * 0.5));
      pt.material.opacity = 0.3 * (1 - p);
    });
    ring.rotation.z += dt * 0.6;
    ring.material.opacity = 0.5 * (1 - p);
    if (Math.random() < dt * 14) {
      const a = rnd(0, TAU);
      spawnParticles(V(pos.x + Math.cos(a) * radius * 0.5, pos.z + Math.sin(a) * radius * 0.5), {
        count: 1, color, speed: 1.2, lifeTime: 1.0, size: 0.28, yOff: 0.2, gravity: 1.2, floor: false,
      });
    }
  }, () => {
    S.scene.remove(g);
    g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  });
}

function addOrbitBlades(u, count, color, dur) {
  const g = new THREE.Group();
  u.model.group.add(g);
  g.position.y = 1.2;
  const blades = [];
  for (let i = 0; i < count; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.9, 0.04), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    b.rotation.z = 0.3;
    g.add(b);
    blades.push(b);
  }
  track(g, dur, (p, dt) => {
    g.rotation.y += dt * 2.4;
    blades.forEach((b, i) => {
      const a = (i / count) * TAU;
      const r = 1.2 + Math.sin(p * 3 + i) * 0.1;
      b.position.set(Math.cos(a) * r, 0.3 + Math.sin(p * 2 + i) * 0.15, Math.sin(a) * r);
      b.rotation.y = -a;
    });
    g.position.y = 1.2 + Math.sin(p * 2) * 0.1;
  }, () => {
    u.model.group.remove(g);
    g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  });
}

function addOrbitSlabs(u, count, color, dur) {
  const g = new THREE.Group();
  u.model.group.add(g);
  for (let i = 0; i < count; i++) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 0.9), new THREE.MeshStandardMaterial({
      color: 0x8a7a5a, emissive: color, emissiveIntensity: 0.25, roughness: 0.85, flatShading: true,
    }));
    slab.castShadow = true;
    g.add(slab);
  }
  track(g, dur, (p, dt) => {
    g.rotation.y += dt * 1.6;
    g.children.forEach((slab, i) => {
      const a = (i / count) * TAU;
      const r = 1.5 + Math.sin(p * 4 + i) * 0.12;
      slab.position.set(Math.cos(a) * r, 0.6 + Math.sin(p * 3 + i * 2) * 0.25, Math.sin(a) * r);
      slab.rotation.set(0.2, -a, 0.1);
    });
  }, () => {
    u.model.group.remove(g);
    g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  });
}

function addFlameRing(u, color, dur) {
  const g = new THREE.Group();
  u.model.group.add(g);
  g.position.y = 0.1;
  const rings = [];
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.2 + i * 0.25, 0.06, 4, 32), glowBasic(color, 0.6 - i * 0.12));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.1 + i * 0.55;
    g.add(ring);
    rings.push(ring);
  }
  track(g, dur, (p, dt) => {
    g.rotation.y += dt * 1.2;
    rings.forEach((r, i) => {
      r.material.opacity = (0.6 - i * 0.12) * (0.6 + Math.sin(p * 12 + i) * 0.4);
      r.position.y = 0.1 + i * 0.55 + Math.sin(p * 4 + i) * 0.1;
    });
    if (Math.random() < dt * 20) {
      const a = rnd(0, TAU);
      spawnParticles(V(u.pos.x + Math.cos(a) * 1.4, u.pos.z + Math.sin(a) * 1.4), {
        count: 1, color: Math.random() < 0.5 ? 0xff8a4d : 0xffcf6a, speed: 1.4, lifeTime: 0.7, size: 0.36,
        yOff: rnd(0.2, 1.6), gravity: 1.6, spread: 0.3, floor: false,
      });
    }
  }, () => {
    u.model.group.remove(g);
    g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  });
}

function addShieldRings(u, color, dur) {
  const g = new THREE.Group();
  u.model.group.add(g);
  for (let i = 0; i < 2; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.25 + i * 0.15, 0.035, 4, 36), glowBasic(color, 0.5 - i * 0.15));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.6 + i * 1.0;
    g.add(ring);
  }
  track(g, dur, (p, dt) => {
    g.rotation.y += dt * 1.4;
    g.children.forEach((r, i) => {
      r.scale.setScalar(1 + Math.sin(p * 8 + i) * 0.03);
      r.material.opacity = (0.5 - i * 0.15) * (0.7 + Math.sin(p * 6 + i) * 0.3);
    });
  }, () => {
    u.model.group.remove(g);
    g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  });
}

function addFeatherWard(u, color, dur) {
  const g = new THREE.Group();
  u.model.group.add(g);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 1.1), new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    f.position.set(Math.cos(a) * 1.15, 1.1 + Math.sin(i * 2) * 0.2, Math.sin(a) * 1.15);
    f.rotation.y = -a;
    f.rotation.z = 0.2;
    g.add(f);
  }
  track(g, dur, (p, dt) => {
    g.rotation.y += dt * 1.6;
    g.children.forEach((f) => { f.material.opacity = 0.45 * (1 - p) * (0.7 + Math.sin(p * 10) * 0.3); });
  }, () => {
    u.model.group.remove(g);
    g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  });
}

function addShellAvatar(u, color) {
  const g = new THREE.Group();
  g.position.set(u.pos.x, 0, u.pos.z);
  g.rotation.y = u.facing || 0;
  S.scene.add(g);
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(3.4, 20, 14, 0, TAU, 0, Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, wireframe: true,
    }),
  );
  dome.position.y = 0.1;
  g.add(dome);
  const rune = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.05, 4, 60), glowBasic(color, 0.6));
  rune.rotation.x = Math.PI / 2;
  rune.position.y = 0.2;
  g.add(rune);
  track(g, 2.2, (p, dt) => {
    dome.rotation.y += dt * 0.3;
    dome.scale.setScalar(1 + Math.sin(p * 4) * 0.03);
    dome.material.opacity = 0.16 * (1 - p * 0.5);
    rune.rotation.z += dt * 0.8;
    rune.material.opacity = 0.6 * (1 - p);
  }, () => {
    S.scene.remove(g);
    g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  });
}

function addShockRing(pos, color, radius, dur) {
  const mesh = new THREE.Mesh(new THREE.RingGeometry(0.94, 1.0, 64), glowBasic(color, 0.8));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(pos.x, 0.1, pos.z);
  mesh.scale.setScalar(0.3);
  S.scene.add(mesh);
  track(mesh, dur, (p) => {
    mesh.scale.setScalar(0.3 + p * radius);
    mesh.material.opacity = 0.8 * (1 - p);
  }, () => {
    S.scene.remove(mesh);
    mesh.geometry.dispose(); mesh.material.dispose();
  });
}

function addCrossSlash(pos, color) {
  addSlash(pos, 0.8, color, { radius: 2.4, y: 1.2, duration: 0.24 });
  addSlash(pos, -0.8, 0xffffff, { radius: 2.0, y: 1.3, duration: 0.22 });
}

function spawnShadowPillar(pos, color, height, dur) {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4, 0.9, height, 10, 1, true),
    new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide,
    }),
  );
  mesh.position.set(pos.x, height / 2, pos.z);
  S.scene.add(mesh);
  track(mesh, dur, (p) => {
    mesh.material.opacity = 0.25 * (1 - p);
    mesh.scale.x = mesh.scale.z = 1 + p * 0.6;
  }, () => {
    S.scene.remove(mesh);
    mesh.geometry.dispose(); mesh.material.dispose();
  });
}

function arrowRain(pos, color, radius) {
  for (let i = 0; i < 16; i++) {
    const a = rnd(0, TAU);
    const r = Math.sqrt(Math.random()) * radius * 0.85;
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.3, 4), new THREE.MeshBasicMaterial({ color: 0xffe0c0 }));
    shaft.rotation.x = Math.PI / 2;
    g.add(shaft);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 4), glowBasic(0xffc27a, 0.95));
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 0.66;
    g.add(tip);
    g.position.set(pos.x + Math.cos(a) * r, 8 + rnd(0, 3), pos.z + Math.sin(a) * r);
    g.rotation.x = Math.PI / 2;
    g.rotation.z = rnd(-0.2, 0.2);
    S.scene.add(g);
    const delay = rnd(0, 0.35);
    track(g, 0.9, (p) => {
      const k = Math.max(0, (p - delay) / (1 - delay));
      g.position.y = 8 - k * 7.7;
    }, () => {
      S.scene.remove(g);
      g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
      ringPulse(V(g.position.x, g.position.z), { color: 0xffc27a, radius: 1.4, duration: 0.25, opacity: 0.7, y: 0.09 });
    });
  }
}

export function addAfterimage(u, color) {
  const m = u.model;
  if (!m || S.lowFx) return;
  const ghost = m.body.clone(true);
  const mat = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  ghost.traverse((o) => { if (o.isMesh) o.material = mat; });
  ghost.position.set(u.pos.x, 0, u.pos.z);
  ghost.rotation.y = m.group.rotation.y;
  ghost.scale.setScalar(m.baseScale || 1);
  S.scene.add(ghost);
  const dur = 0.32;
  track(ghost, dur, (p) => {
    mat.opacity = 0.28 * (1 - p);
    ghost.position.y = p * 0.05;
  }, () => {
    S.scene.remove(ghost);
    mat.dispose();
  });
}

export function updateHeroSkillFx(dt) {
  for (let i = effects.length - 1; i >= 0; i--) {
    const e = effects[i];
    e.t += dt;
    const p = Math.min(1, e.t / e.dur);
    if (e.update) e.update(p, dt);
    if (p >= 1) {
      if (e.onEnd) e.onEnd();
      effects.splice(i, 1);
    }
  }
}

export function clearHeroSkillFx() {
  for (const e of effects) {
    if (e.obj && e.obj.parent) e.obj.parent.remove(e.obj);
  }
  effects.length = 0;
}
