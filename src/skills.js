import * as THREE from 'three';
import { S } from './state.js';
import {
  damage, healUnit, addBuff, nearestEnemy, nearestAlly, enemiesInRadius, unitDistance,
  faceTo, isStunned, attackDamage,
} from './units.js';
import {
  spawnParticles, ringPulse, addSlash, addBeam, addLightning, fxExplosion, groundCrack,
  spawnLightPillar, addText,
} from './fx.js';
import {
  buildSkillShot, shotTrail, shotImpact, castSigil, presentSkill, updateHeroSkillFx,
  clearHeroSkillFx, addAfterimage,
} from './heroSkills.js';
import { SFX } from './audio.js';

const pending = [];
const zones = [];
const shots = [];

const V = (x, z) => new THREE.Vector3(x, 0, z);

function powerOf(u, sk) {
  return sk.dmg ? sk.dmg * (1 + (u.level - 1) * 0.085) + u.ad * 0.55 : 0;
}

function clampAim(u, aim, range) {
  const dx = aim.x - u.pos.x, dz = aim.z - u.pos.z;
  const d = Math.hypot(dx, dz);
  if (!range || d <= range) return V(aim.x, aim.z);
  return V(u.pos.x + (dx / d) * range, u.pos.z + (dz / d) * range);
}

export function skillReady(u, i) {
  const sk = u.def.skills[i];
  if (!sk) return false;
  return u.alive && u.skillCds[i] <= 0 && u.mp >= sk.mp && !isStunned(u);
}

export function castSkill(u, i, aim, opts = {}) {
  const sk = u.def.skills[i];
  if (!sk) return false;
  if (!skillReady(u, i)) {
    if (u.isPlayer && !opts.silent) {
      if (u.skillCds[i] > 0) addText(u.pos, '技能冷却中', '#bfd8ff', { yOff: 3, size: 0.85 });
      else if (u.mp < sk.mp) addText(u.pos, '法力不足', '#8fd8ff', { yOff: 3, size: 0.85 });
    }
    return false;
  }
  u.skillCds[i] = sk.cd;
  u.mp -= sk.mp;
  const castDur = sk.ult ? 0.95 : sk.type === 'dash' ? 0.42 : 0.58;
  u.anim.cast = castDur;
  u.anim.castMax = castDur;
  u.anim.castSkill = i;
  const yaw = Math.atan2(aim.x - u.pos.x, aim.z - u.pos.z);
  u.facing = yaw;
  if (u.model) u.model.group.rotation.y = yaw;
  u.castGlow = 0.5;

  if (sk.ult) { SFX.ult(); S.shake = Math.max(S.shake, 0.45); }
  else if (sk.type === 'dash') SFX.cast('dash');
  else if (sk.type === 'line' || sk.type === 'beam') SFX.cast('slash');
  else SFX.cast('magic');

  const aimP = clampAim(u, aim, sk.range || 0);
  const color = sk.color || u.def.accent;
  const power = powerOf(u, sk);

  castSigil(u, sk, color);

  switch (sk.type) {
    case 'line': {
      const dir = new THREE.Vector3(aimP.x - u.pos.x, 0, aimP.z - u.pos.z);
      if (dir.lengthSq() < 0.0001) dir.set(Math.sin(u.facing || 0), 0, Math.cos(u.facing || 0));
      dir.normalize();
      spawnLineShot(u, dir, sk, power, color, i);
      break;
    }
    case 'beam': {
      const dir = new THREE.Vector3(aimP.x - u.pos.x, 0, aimP.z - u.pos.z);
      if (dir.lengthSq() < 0.0001) dir.set(Math.sin(u.facing || 0), 0, Math.cos(u.facing || 0));
      dir.normalize();
      castBeam(u, dir, sk, power, color);
      break;
    }
    case 'arc': {
      spawnArcShot(u, aimP, sk, power, color, i);
      break;
    }
    case 'dash': {
      doDash(u, aimP, sk, power, color);
      break;
    }
    case 'nova': {
      castNova(u, aimP, sk, power, color);
      break;
    }
    case 'zone': {
      castZone(u, aimP, sk, power, color);
      break;
    }
    case 'buff': {
      castBuff(u, sk, color);
      break;
    }
    case 'heal': {
      castHeal(u, sk, color);
      break;
    }
    default:
      break;
  }
  presentSkill(u, i, sk, aimP, color, power);
  return true;
}

// ---------- 技能弹道 ----------
function spawnLineShot(u, dir, sk, power, color, index = 0) {
  const mesh = buildSkillShot(u, sk, color, index, 'line');
  const pos = new THREE.Vector3(u.pos.x, 1.25, u.pos.z);
  mesh.position.copy(pos);
  mesh.rotation.y = Math.atan2(dir.x, dir.z);
  S.scene.add(mesh);
  shots.push({
    kind: 'line', mesh, pos, dir, speed: sk.speed || 28, radius: sk.radius || 1.8,
    maxDist: sk.range || 13, traveled: 0, source: u, team: u.team, dmg: power,
    color, pierce: !!sk.pierce, slow: sk.slow || 0, hit: new Set(), sk, index,
  });
  // 起手斩击
  addSlash(u.pos, u.facing, color, { radius: 2.0, duration: 0.22 });
  spawnParticles(pos, { count: 10, color, speed: 4, lifeTime: 0.3, size: 0.4, yOff: 0, gravity: 0, spread: 0.4 });
}

function spawnArcShot(u, aimP, sk, power, color, index = 0) {
  const mesh = buildSkillShot(u, sk, color, index, 'arc');
  const pos = new THREE.Vector3(u.pos.x, 1.5, u.pos.z);
  mesh.position.copy(pos);
  S.scene.add(mesh);
  shots.push({
    kind: 'arc', mesh, pos, target: new THREE.Vector3(aimP.x, 1.2, aimP.z),
    speed: sk.speed || 22, source: u, team: u.team, dmg: power,
    radius: sk.radius || 3, color, sk, traveled: 0, index,
  });
}

function castBeam(u, dir, sk, power, color) {
  const len = sk.range || 20;
  const width = sk.radius || 1.8;
  const from = new THREE.Vector3(u.pos.x, 1.4, u.pos.z);
  const to = from.clone().add(dir.clone().multiplyScalar(len));
  addBeam(from, to, color, width * 0.55, 0.4);
  addBeam(from, to, 0xffffff, width * 0.22, 0.28);
  S.shake = Math.max(S.shake, 0.35);
  // 判定
  for (const o of S.units) {
    if (!o.alive || o.team === u.team || o.team === 2) continue;
    const p = o.pos;
    const vx = p.x - from.x, vz = p.z - from.z;
    const proj = vx * dir.x + vz * dir.z;
    if (proj < 0 || proj > len) continue;
    const perp = Math.abs(vx * dir.z - vz * dir.x);
    if (perp < width + o.radius) {
      damage(o, power, u);
      if (sk.slow) { o.slowPct = Math.max(o.slowPct, sk.slow); o.slowT = 2.4; }
      fxExplosion(V(o.pos.x, o.pos.z), color, 1.8, 0.6);
    }
  }
  spawnParticles(from, { count: 30, color, speed: 10, lifeTime: 0.5, size: 0.6, yOff: 0, gravity: 0, dir, cone: 0.25 });
}

function doDash(u, aimP, sk, power, color) {
  const from = u.pos.clone();
  const to = aimP.clone();
  const dx = to.x - from.x, dz = to.z - from.z;
  const dist = Math.hypot(dx, dz);
  u._lastDash = { from: from.clone(), to: to.clone() };
  u.anim.dashT = 0.42;
  addAfterimage(u, color);
  // 拖影
  for (let i = 1; i <= 6; i++) {
    const t = i / 6;
    spawnParticles(V(from.x + dx * t, from.z + dz * t), {
      count: 4, color, speed: 1.2, lifeTime: 0.45, size: 0.5, yOff: 1, gravity: 0.2, spread: 0.6,
    });
  }
  u.pos.set(to.x, 0, to.z);
  u.model.group.position.copy(u.pos);
  addAfterimage(u, color);
  if (sk.dmg) {
    for (const o of enemiesInRadius(u.pos, u.team, sk.radius || 2.6)) {
      damage(o, power, u);
      if (sk.stun) o.stunT = Math.max(o.stunT, sk.stun);
    }
    fxExplosion(u.pos, color, sk.radius || 2.6, 0.8);
  }
  ringPulse(u.pos, { color, radius: 3.2, duration: 0.4, opacity: 0.7 });
  if (sk.shield) {
    addBuff(u, { kind: 'shield', value: sk.shield, t: 4 });
    ringPulse(u.pos, { color: 0xd8f0ff, radius: 2.8, duration: 0.6, opacity: 0.8 });
  }
  u._moveSpeed = 0;
}

function explodeAt(pos, radius, power, source, color, opts = {}) {
  fxExplosion(pos, color, radius, opts.big ? 2 : 1);
  if (opts.crack) groundCrack(pos, color, radius * 0.9, 2.6);
  for (const o of enemiesInRadius(pos, source.team, radius)) {
    damage(o, power, source);
    if (opts.stun) o.stunT = Math.max(o.stunT, opts.stun);
    if (opts.slow) { o.slowPct = Math.max(o.slowPct, opts.slow); o.slowT = 2.2; }
  }
  if (opts.big) S.shake = Math.max(S.shake, 0.55);
}

function castNova(u, aimP, sk, power, color) {
  const radius = sk.radius || 5;
  const hasAim = (sk.range || 0) > 0;
  const pos = hasAim ? V(aimP.x, aimP.z) : V(u.pos.x, u.pos.z);
  const delay = sk.delay || 0;
  if (delay > 0) {
    // 延迟爆发区登记为危险区，供 AI 预判躲避（信息同时以预警盘呈现给玩家）
    if (S.dangers) S.dangers.push({ x: pos.x, z: pos.z, radius, t: S.time + delay, team: u.team });
    // 地面预警
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 48),
      new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide,
      }),
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(pos.x, 0.09, pos.z);
    S.scene.add(disc);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.92, radius, 48),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, 0.1, pos.z);
    S.scene.add(ring);
    pending.push({
      t: 0, dur: delay,
      update(p) {
        ring.scale.setScalar(0.3 + p.t / p.dur * 0.7);
        disc.material.opacity = 0.08 + (p.t / p.dur) * 0.14;
      },
      done() {
        S.scene.remove(disc); S.scene.remove(ring);
        disc.geometry.dispose(); disc.material.dispose();
        ring.geometry.dispose(); ring.material.dispose();
        explodeAt(pos, radius, power, u, color, { big: true, stun: sk.stun, slow: sk.slow, crack: sk.shock });
      },
    });
  } else {
    const hits = sk.hits || 1;
    for (let k = 0; k < hits; k++) {
      pending.push({
        t: 0, dur: k * 0.16,
        update() {},
        done() {
          explodeAt(pos, radius, power / hits, u, color, { big: sk.ult, stun: sk.stun, slow: sk.slow, crack: sk.shock });
        },
      });
    }
    // 英雄终极技能由 heroSkills 提供专属演出，避免通用光柱遮挡角色
    if (!(sk.ult && u.kind === 'hero')) spawnLightPillar(pos, color, 6, 0.6);
  }
}

// ---------- 地面区域 ----------
function castZone(u, aimP, sk, power, color) {
  const radius = sk.radius || 5;
  const follow = (sk.range || 0) === 0;
  const pos = follow ? V(u.pos.x, u.pos.z) : V(aimP.x, aimP.z);
  const tex = makeRuneTex(color);
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 48),
    new THREE.MeshBasicMaterial({
      map: tex, color, transparent: true, opacity: 0.22, depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.set(pos.x, 0.085, pos.z);
  S.scene.add(disc);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.94, radius * 1.02, 56),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(pos.x, 0.09, pos.z);
  S.scene.add(ring);
  zones.push({
    pos, radius, dur: sk.dur || 4, t: 0, tick: 0, source: u, team: u.team,
    dps: power, slow: sk.slow || 0, color, disc, ring, follow: follow ? u : null,
    sourceId: u.id,
  });
  // 持续伤害区同样登记为危险区，供 AI 离开（跟随型区域以施法者位置为准）
  if (S.dangers) S.dangers.push({
    x: pos.x, z: pos.z, radius, t: S.time + (sk.dur || 4), team: u.team,
    zone: true, follow: follow ? u : null,
  });
}

let runeTexCache = {};
function makeRuneTex(color) {
  const key = color.toString(16);
  if (runeTexCache[key]) return runeTexCache[key];
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.arc(128, 128, 60 + i * 34, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 60, 128 + Math.sin(a) * 60);
    ctx.lineTo(128 + Math.cos(a + 0.5) * 128, 128 + Math.sin(a + 0.5) * 128);
    ctx.stroke();
  }
  ctx.lineWidth = 1;
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.arc(128, 128, 100 + i * 8, i, i + 4);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  runeTexCache[key] = t;
  return t;
}

// ---------- Buff / 治疗 ----------
function castBuff(u, sk, color) {
  const targets = [u];
  if (sk.ally) {
    const ally = nearestAlly(u, 14);
    if (ally) targets.push(ally);
  }
  for (const t of targets) {
    if (sk.shield) addBuff(t, { kind: 'shield', value: sk.shield, t: sk.dur || 4 });
    if (sk.haste) addBuff(t, { kind: 'haste', value: sk.haste, t: sk.dur || 4 });
    if (sk.aspd) addBuff(t, { kind: 'aspd', value: sk.aspd, t: sk.dur || 4 });
    if (sk.stealth) t.stealthT = sk.dur || 3;
    ringPulse(t.pos, { color, radius: 3.2, duration: 0.6, opacity: 0.85 });
    spawnLightPillar(t.pos, color, 4.5, 0.6);
    spawnParticles(t.pos, {
      count: 20, color, speed: 3.4, lifeTime: 0.8, size: 0.35, yOff: 0.4, gravity: 1.6,
    });
  }
  if (sk.nova) {
    explodeAt(V(u.pos.x, u.pos.z), sk.radius || 6, sk.nova * (1 + u.level * 0.05), u, color, { big: true });
  }
}

function castHeal(u, sk, color) {
  const radius = sk.radius || 7;
  const amount = (sk.heal || 300) * (1 + (u.level - 1) * 0.1);
  for (const o of S.units) {
    if (!o.alive || o.team !== u.team || o.kind !== 'hero') continue;
    const d = Math.hypot(o.pos.x - u.pos.x, o.pos.z - u.pos.z);
    if (d <= radius + o.radius) {
      healUnit(o, amount, u);
      if (sk.haste) addBuff(o, { kind: 'haste', value: sk.haste, t: 3.5 });
      ringPulse(o.pos, { color, radius: 3.0, duration: 0.7, opacity: 0.8 });
      spawnParticles(o.pos, {
        count: 16, color: 0x8fffc0, speed: 2.4, lifeTime: 1.0, size: 0.34, yOff: 0.2, gravity: 1.4, up: 1.4,
      });
    }
  }
  spawnLightPillar(u.pos, color, 7, 0.9);
}

// ---------- 更新 ----------
export function updateSkills(dt) {
  // 危险区生命周期
  if (S.dangers && S.dangers.length) {
    for (let i = S.dangers.length - 1; i >= 0; i--) {
      if (S.dangers[i].t <= S.time) S.dangers.splice(i, 1);
    }
  }
  // 弹道
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i];
    if (s.kind === 'line') {
      const step = s.speed * dt;
      s.pos.x += s.dir.x * step;
      s.pos.z += s.dir.z * step;
      s.traveled += step;
      s.mesh.position.set(s.pos.x, 1.25, s.pos.z);
      shotTrail(s.source, s.index || 0, s.pos, s.color, dt);
      for (const o of S.units) {
        if (!o.alive || o.team === s.team || o.team === 2 || s.hit.has(o.id)) continue;
        const d = Math.hypot(o.pos.x - s.pos.x, o.pos.z - s.pos.z);
        if (d < s.radius + o.radius) {
          damage(o, s.dmg, s.source);
          if (s.slow) { o.slowPct = Math.max(o.slowPct, s.slow); o.slowT = 2.2; }
          fxExplosion(V(o.pos.x, o.pos.z), s.color, 1.6, 0.5);
          shotImpact(s.source, s.sk, o.pos, s.color, s.index || 0);
          s.hit.add(o.id);
          if (!s.pierce) { s.traveled = s.maxDist + 1; }
        }
      }
      if (s.traveled >= s.maxDist) {
        S.scene.remove(s.mesh);
        shots.splice(i, 1);
      }
    } else {
      // 弧线弹
      const dx = s.target.x - s.pos.x, dz = s.target.z - s.pos.z;
      const dist = Math.hypot(dx, dz);
      const step = s.speed * dt;
      if (dist < 0.7) {
        explodeAt(V(s.target.x, s.target.z), s.radius, s.dmg, s.source, s.color, {});
        S.scene.remove(s.mesh);
        shots.splice(i, 1);
        continue;
      }
      s.pos.x += (dx / dist) * Math.min(step, dist);
      s.pos.z += (dz / dist) * Math.min(step, dist);
      s.mesh.position.set(s.pos.x, 1.4 + Math.sin(s.pos.x * 2) * 0.15, s.pos.z);
      shotTrail(s.source, s.index || 0, s.pos, s.color, dt);
    }
  }

  // 区域
  for (let i = zones.length - 1; i >= 0; i--) {
    const z = zones[i];
    z.t += dt;
    if (z.follow) {
      z.pos.set(z.follow.pos.x, 0, z.follow.pos.z);
      z.disc.position.set(z.pos.x, 0.085, z.pos.z);
      z.ring.position.set(z.pos.x, 0.09, z.pos.z);
    }
    z.disc.rotation.z += dt * 0.35;
    z.ring.rotation.z -= dt * 0.6;
    const k = 1 - z.t / z.dur;
    if (z.follow) z.disc.material.opacity = 0.16 * Math.max(0, k);
    else z.disc.material.opacity = 0.22 * Math.max(0.15, k);
    z.ring.material.opacity = 0.3 * Math.max(0, k);
    if (Math.random() < dt * 10) {
      spawnParticles(V(z.pos.x + (Math.random() - 0.5) * z.radius * 1.4, z.pos.z + (Math.random() - 0.5) * z.radius * 1.4), {
        count: 1, color: z.color, speed: 2.2, lifeTime: 0.55, size: 0.34, yOff: 0.1, gravity: 1.2, up: 1.2,
      });
    }
    z.tick += dt;
    if (z.tick >= 0.5) {
      z.tick -= 0.5;
      for (const o of S.units) {
        if (!o.alive || o.team === z.team || o.team === 2) continue;
        const d = Math.hypot(o.pos.x - z.pos.x, o.pos.z - z.pos.z);
        if (d <= z.radius + o.radius) {
          damage(o, z.dps / 2, z.source, { silent: o.kind !== 'hero' });
          if (z.slow) { o.slowPct = Math.max(o.slowPct, z.slow); o.slowT = 0.8; }
        }
      }
    }
    if (z.t >= z.dur) {
      S.scene.remove(z.disc); S.scene.remove(z.ring);
      z.disc.geometry.dispose(); z.disc.material.dispose();
      z.ring.geometry.dispose(); z.ring.material.dispose();
      zones.splice(i, 1);
    }
  }

  // 延迟事件
  for (let i = pending.length - 1; i >= 0; i--) {
    const p = pending[i];
    p.t += dt;
    p.update(p);
    if (p.t >= p.dur) { p.done(); pending.splice(i, 1); }
  }

  updateHeroSkillFx(dt);
}

export function isCasting(u) {
  return u.anim && u.anim.cast > 0;
}

export function clearSkillFX() {
  for (const s of shots) S.scene.remove(s.mesh);
  shots.length = 0;
  for (const z of zones) { S.scene.remove(z.disc); S.scene.remove(z.ring); }
  zones.length = 0;
  pending.length = 0;
  clearHeroSkillFx();
}
