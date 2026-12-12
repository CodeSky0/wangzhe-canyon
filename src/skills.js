import * as THREE from 'three';
import { S } from './state.js';
import { SFX } from './audio.js';
import * as FX from './fx.js';
import {
  applyDamage, addBuff, enemiesInRadius, alliesInRadius, nearestEnemy, spawnProjectile,
  faceTo, removeBuff, isStunned, setStealthVisual, unitDistance,
} from './units.js';

const V2 = new THREE.Vector2();

function scaled(u, sk) {
  return (sk.dmg || 0) + (sk.ratio || 0) * u.atk;
}

function aimDirOf(u, aim) {
  let dx = aim.x - u.pos.x;
  let dz = aim.z - u.pos.z;
  const len = Math.hypot(dx, dz);
  if (len < 0.001) {
    dx = Math.sin(u.yaw);
    dz = Math.cos(u.yaw);
  } else { dx /= len; dz /= len; }
  return { x: dx, z: dz, len };
}

function clampPoint(u, aim, maxDist) {
  const dx = aim.x - u.pos.x, dz = aim.z - u.pos.z;
  const len = Math.hypot(dx, dz);
  if (len > maxDist) {
    return new THREE.Vector3(u.pos.x + (dx / len) * maxDist, 0, u.pos.z + (dz / len) * maxDist);
  }
  return new THREE.Vector3(aim.x, 0, aim.z);
}

function skillHit(owner, target) {
  if (owner.def && owner.def.id === 'xuanji') {
    owner.passiveStacks = (owner.passiveStacks || 0) + 1;
    if (owner.passiveStacks >= 3) {
      owner.passiveStacks = 0;
      applyDamage(owner, target, 55 + owner.atk * 0.35, 'magic', { big: true, hitFX: false });
      FX.spawnParticles(target.pos, { count: 16, color: 0xb45cff, speed: 5, size: 0.45, lifeTime: 0.5 });
    }
  }
}

function knockback(target, fromPos, dist) {
  const dx = target.pos.x - fromPos.x, dz = target.pos.z - fromPos.z;
  const len = Math.hypot(dx, dz) || 1;
  target.pos.x += (dx / len) * dist;
  target.pos.z += (dz / len) * dist;
}

export function skillReady(u, idx) {
  const sk = u.def.skills[idx];
  return u.skillCds[idx] <= 0 && u.mp >= sk.cost && u.alive;
}

export function castSkill(u, idx, aimPoint) {
  if (!u.alive || S.over || isStunned(u)) return false;
  const sk = u.def.skills[idx];
  if (!sk) return false;
  if (u.skillCds[idx] > 0) return false;
  if (u.mp < sk.cost) {
    if (u.isPlayer) FX.addText(u.pos, '法力不足', '#8fd8ff', { yOff: 3.2, size: 1.1, life: 0.8 });
    return false;
  }

  const aim = aimPoint ? new THREE.Vector3(aimPoint.x, 0, aimPoint.z) : new THREE.Vector3(u.pos.x + Math.sin(u.yaw) * 8, 0, u.pos.z + Math.cos(u.yaw) * 8);
  const dir = aimDirOf(u, aim);

  if (sk.type === 'execute') {
    const tgt = findExecuteTarget(u, sk.range);
    if (!tgt) {
      if (u.isPlayer) FX.addText(u.pos, '附近没有可收割目标', '#c891ff', { yOff: 3.2, size: 1, life: 0.8 });
      return false;
    }
    u.mp -= sk.cost;
    u.skillCds[idx] = sk.cd;
    u.anim.cast = 0.45;
    executeDash(u, tgt, sk);
    return true;
  }

  u.mp -= sk.cost;
  u.skillCds[idx] = sk.cd;
  u.anim.cast = 0.5;

  if (['dash', 'blink', 'stealth'].includes(sk.type)) faceTo(u, aim);
  else if (sk.type === 'ring' || sk.type === 'cleave' || sk.type === 'taunt' || sk.type === 'aoeShield' || sk.type === 'shield') {
    if (sk.type !== 'shield') faceTo(u, aim);
  } else faceTo(u, aim);

  FX.ringPulse(u.pos, { color: u.def.colors.accent, radius: 1.9, duration: 0.32, opacity: 0.12 });
  if (idx === 3) SFX.ult(); else SFX.cast(sk.magic ? 'magic' : (sk.type === 'dash' || sk.type === 'blink') ? 'dash' : 'normal');

  switch (sk.type) {
    case 'dash': return doDash(u, sk, dir);
    case 'ring': return doRing(u, sk);
    case 'shield': return doShield(u, sk);
    case 'projectile': return doProjectile(u, sk, dir);
    case 'ground': return doGround(u, sk, aim);
    case 'blink': return doBlink(u, sk, dir);
    case 'rain': return doRain(u, sk, aim);
    case 'cone': return doCone(u, sk, dir);
    case 'stealth': return doStealth(u, sk);
    case 'cleave': return doCleave(u, sk, dir);
    case 'aoeShield': return doAoeShield(u, sk);
    case 'taunt': return doTaunt(u, sk);
    case 'beam': return doBeam(u, sk, dir);
    default: return false;
  }
}

function findExecuteTarget(u, range) {
  let best = null, bestHp = Infinity;
  for (const o of S.units) {
    if (!o.alive || o.team === u.team || o.kind !== 'hero' || o.stealth) continue;
    if (unitDistance(u, o) > range) continue;
    if (o.hp < bestHp) { bestHp = o.hp; best = o; }
  }
  return best;
}

function executeDash(u, tgt, sk) {
  const from = u.pos.clone();
  const back = new THREE.Vector3(tgt.pos.x - Math.sin(tgt.yaw) * 1.6, 0, tgt.pos.z - Math.cos(tgt.yaw) * 1.6);
  u.pos.copy(back);
  u.model.group.position.copy(u.pos);
  faceTo(u, tgt.pos);
  FX.spawnParticles(from, { count: 26, color: 0xa855ff, speed: 6, size: 0.55, lifeTime: 0.45, yOff: 1 });
  FX.spawnParticles(tgt.pos, { count: 30, color: 0xffffff, speed: 8, size: 0.5, lifeTime: 0.4, yOff: 1 });
  FX.slashFX(tgt.pos, u.yaw, { color: 0xd6a3ff, radius: 2.6, duration: 0.3, arc: Math.PI * 1.2 });
  const bonus = tgt.hp / tgt.maxHp < 0.4 ? sk.bonus : 1;
  applyDamage(u, tgt, scaled(u, sk) * bonus, 'physical', { big: true });
  addBuff(tgt, 'slow', 0.3, 1.2);
  if (tgt.alive) addBuff(tgt, 'stun', 1, 0.35);
  if (u.isPlayer) FX.addText(tgt.pos, '绝影杀', '#d6a3ff', { yOff: 3.6, size: 1.2, life: 0.9 });
}

function doDash(u, sk, dir) {
  const from = u.pos.clone();
  const dist = sk.dist || 6;
  const width = (sk.width || 2) * 0.5;
  const steps = 6;
  const moved = new THREE.Vector3();
  for (let s = 1; s <= steps; s++) {
    const p = new THREE.Vector3(u.pos.x + dir.x * (dist * s / steps), 0, u.pos.z + dir.z * (dist * s / steps));
    FX.spawnParticles(p, { count: 2, color: u.def.colors.accent, speed: 1.5, size: 0.5, lifeTime: 0.35, yOff: 1, gravity: 0 });
  }
  u.pos.x += dir.x * dist;
  u.pos.z += dir.z * dist;
  u.model.group.position.copy(u.pos);

  for (const o of S.units) {
    if (!o.alive || o.team === u.team) continue;
    const t = ((o.pos.x - from.x) * dir.x + (o.pos.z - from.z) * dir.z);
    if (t < 0 || t > dist) continue;
    const px = from.x + dir.x * t, pz = from.z + dir.z * t;
    const perp = Math.hypot(o.pos.x - px, o.pos.z - pz);
    if (perp > width + o.radius) continue;
    if (sk.dmg > 0) {
      applyDamage(u, o, scaled(u, sk), 'physical', { big: true });
      skillHit(u, o);
    }
    if (sk.slow) addBuff(o, 'slow', sk.slow, sk.slowTime || 1);
  }
  FX.slashFX(from, Math.atan2(dir.z, dir.x), { color: u.def.colors.accent, radius: dist * 0.85, duration: 0.3, arc: Math.PI * 0.5 });
  if (sk.atkSpeed) addBuff(u, 'atkSpeed', sk.atkSpeed, sk.duration || 3);
  if (sk.speed) addBuff(u, 'speed', sk.speed, sk.duration || 2);
  return true;
}

function doRing(u, sk) {
  const center = u.pos.clone();
  FX.ringPulse(center, { color: u.def.colors.accent, radius: sk.radius, duration: 0.5, filled: true, opacity: 0.3 });
  FX.spawnParticles(center, { count: 34, color: u.def.colors.accent, speed: sk.radius * 2.4, size: 0.5, lifeTime: 0.5, gravity: 0, yOff: 0.8 });
  for (const o of enemiesInRadius(u.team, center, sk.radius, false)) {
    applyDamage(u, o, scaled(u, sk), 'physical', { big: true });
    skillHit(u, o);
    if (sk.slow) addBuff(o, 'slow', sk.slow, sk.slowTime || 1);
  }
  return true;
}

function doShield(u, sk) {
  const amount = sk.shield + sk.shieldRatio * u.level;
  u.shield += amount;
  FX.ringPulse(u.pos, { color: 0x9fe8ff, radius: 3, duration: 0.8, filled: true, opacity: 0.4 });
  FX.spawnParticles(u.pos, { count: 26, color: 0x9fe8ff, speed: 3, size: 0.5, lifeTime: 0.8, gravity: -1, yOff: 1 });
  FX.addText(u.pos, `护盾 +${Math.round(amount)}`, '#9fd8ff', { yOff: 3, size: 1, life: 0.9 });
  if (sk.atkSpeed) addBuff(u, 'atkSpeed', sk.atkSpeed, sk.duration || 4);
  if (sk.speed) addBuff(u, 'speed', sk.speed, sk.duration || 4);
  return true;
}

function doProjectile(u, sk, dir) {
  spawnProjectile({
    owner: u, team: u.team, pos: u.pos.clone().setY(1.3), dir: new THREE.Vector3(dir.x, 0, dir.z),
    speed: sk.speed || 22, radius: sk.radius || 0.8, dmg: scaled(u, sk),
    type: sk.magic ? 'magic' : 'physical', color: u.def.colors.accent,
    size: (sk.radius || 0.8) * 0.85, range: 26, pierce: sk.pierce || 0,
    explode: sk.explode, explodeDmg: sk.explodeDmg, explodeRatio: sk.explodeRatio, magic: sk.magic,
    onHit: (t) => {
      applyDamage(u, t, scaled(u, sk), sk.magic ? 'magic' : 'physical', { big: true });
      skillHit(u, t);
      if (sk.slow) addBuff(t, 'slow', sk.slow, sk.slowTime || 1);
    },
  });
  return true;
}

function doGround(u, sk, aim) {
  const pos = clampPoint(u, aim, 13);
  const delay = sk.delay || 0.5;
  FX.telegraph(pos, sk.radius, delay, 0xff8a5c);
  S.zones.push({
    kind: 'aoe', pos, radius: sk.radius, delay, owner: u, team: u.team,
    dmg: scaled(u, sk), magic: !!sk.magic, slow: sk.slow, slowTime: sk.slowTime,
    knockup: sk.knockup, color: u.def.colors.accent || 0xffb36b,
  });
  return true;
}

function doBlink(u, sk, dir) {
  const from = u.pos.clone();
  FX.spawnParticles(from, { count: 24, color: u.def.colors.accent, speed: 5, size: 0.5, lifeTime: 0.45, gravity: 0, yOff: 1 });
  u.pos.x += dir.x * sk.dist;
  u.pos.z += dir.z * sk.dist;
  u.model.group.position.copy(u.pos);
  FX.spawnParticles(u.pos, { count: 24, color: u.def.colors.accent, speed: 5, size: 0.5, lifeTime: 0.45, gravity: 0, yOff: 1 });
  FX.ringPulse(u.pos, { color: u.def.colors.accent, radius: 2.4, duration: 0.45 });
  if (sk.speed) addBuff(u, 'speed', sk.speed, sk.duration || 2);
  return true;
}

function doRain(u, sk, aim) {
  const pos = clampPoint(u, aim, 13);
  FX.telegraph(pos, sk.radius, sk.duration, u.def.colors.accent);
  S.zones.push({
    kind: 'rain', pos, radius: sk.radius, remaining: sk.duration, tick: sk.tick || 0.5,
    nextTick: 0.2, owner: u, team: u.team, dmg: scaled(u, sk), magic: !!sk.magic,
    slow: sk.slow, slowTime: sk.slowTime, color: u.def.colors.accent,
  });
  return true;
}

function doCone(u, sk, dir) {
  const base = Math.atan2(dir.z, dir.x);
  const count = sk.count || 3;
  const spread = sk.spread || 0.5;
  for (let i = 0; i < count; i++) {
    const a = base + (i - (count - 1) / 2) * spread;
    const d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    spawnProjectile({
      owner: u, team: u.team, pos: u.pos.clone().setY(1.2), dir: d,
      speed: sk.speed || 20, radius: sk.radius || 0.55, dmg: scaled(u, sk),
      type: 'physical', color: u.def.colors.accent, size: 0.32, range: 18,
      onHit: (t) => {
        applyDamage(u, t, scaled(u, sk), 'physical');
        skillHit(u, t);
        if (sk.poison) {
          S.zones.push({
            kind: 'dot', target: t, owner: u, team: u.team, dmg: sk.poison,
            remaining: sk.poisonTime || 3, tick: 0.5, nextTick: 0.5, magic: true, color: 0xa855ff,
          });
        }
      },
    });
  }
  return true;
}

function doStealth(u, sk) {
  addBuff(u, 'stealth', 1, sk.duration);
  addBuff(u, 'speed', sk.speed, sk.duration);
  u.stealth = true;
  setStealthVisual(u, true);
  FX.spawnParticles(u.pos, { count: 36, color: 0xa855ff, speed: 4, size: 0.6, lifeTime: 0.8, gravity: -1.5, yOff: 1 });
  FX.addText(u.pos, '隐身', '#c891ff', { yOff: 2.8, size: 1, life: 0.9 });
  return true;
}

function doCleave(u, sk, dir) {
  const base = Math.atan2(dir.z, dir.x);
  const center = new THREE.Vector3(u.pos.x + dir.x * sk.range * 0.45, 0, u.pos.z + dir.z * sk.range * 0.45);
  FX.slashFX(u.pos, base, { color: u.def.colors.accent, radius: sk.range, duration: 0.35, arc: Math.PI * 0.85 });
  FX.spawnParticles(center, { count: 30, color: 0xffb347, speed: 6, size: 0.6, lifeTime: 0.6, gravity: 3, yOff: 1 });
  for (const o of S.units) {
    if (!o.alive || o.team === u.team) continue;
    const d = unitDistance(u, o);
    if (d > sk.range + o.radius) continue;
    const ang = Math.atan2(o.pos.z - u.pos.z, o.pos.x - u.pos.x);
    let diff = Math.abs(((ang - base + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    if (diff > Math.PI * 0.5) continue;
    applyDamage(u, o, scaled(u, sk), 'physical', { big: true });
    skillHit(u, o);
    if (sk.knockback) knockback(o, u.pos, sk.knockback * 0.4);
    if (sk.slow) addBuff(o, 'slow', sk.slow, sk.slowTime || 1);
    if (sk.knockup) addBuff(o, 'stun', 1, sk.knockup);
  }
  return true;
}

function doAoeShield(u, sk) {
  const targets = alliesInRadius(u.team, u.pos, sk.radius, false);
  for (const a of targets) {
    if (a.kind === 'minion') continue;
    a.shield += sk.shield + sk.shieldRatio * u.level;
    FX.ringPulse(a.pos, { color: 0xffd27a, radius: 2.2, duration: 0.6, opacity: 0.6 });
  }
  FX.ringPulse(u.pos, { color: 0xffd27a, radius: sk.radius, duration: 0.7, filled: true, opacity: 0.22 });
  FX.addText(u.pos, '铁壁', '#ffd27a', { yOff: 3, size: 1.1, life: 1 });
  return true;
}

function doTaunt(u, sk) {
  FX.ringPulse(u.pos, { color: 0xffb03a, radius: sk.radius, duration: 0.6, filled: true, opacity: 0.35 });
  for (const o of enemiesInRadius(u.team, u.pos, sk.radius, false)) {
    addBuff(o, 'taunt', 1, sk.duration, { source: u.id });
    addBuff(o, 'slow', sk.slow || 0.25, sk.slowTime || 1.8);
    applyDamage(u, o, 40 + u.atk * 0.2, 'magic', { hitFX: false });
    FX.spawnParticles(o.pos, { count: 10, color: 0xffb03a, speed: 3, size: 0.4, lifeTime: 0.5, yOff: 1.2 });
  }
  FX.addText(u.pos, '撼地战吼', '#ffb03a', { yOff: 3, size: 1.1, life: 1 });
  return true;
}

function doBeam(u, sk, dir) {
  const from = u.pos.clone();
  FX.beamFX(from, dir, { length: sk.range, width: sk.width, color: u.def.colors.accent, duration: 0.55 });
  for (const o of S.units) {
    if (!o.alive || o.team === u.team) continue;
    const t = (o.pos.x - from.x) * dir.x + (o.pos.z - from.z) * dir.z;
    if (t < 0 || t > sk.range) continue;
    const perp = Math.hypot(o.pos.x - (from.x + dir.x * t), o.pos.z - (from.z + dir.z * t));
    if (perp > sk.width * 0.5 + o.radius) continue;
    applyDamage(u, o, scaled(u, sk), 'physical', { big: true });
    skillHit(u, o);
  }
  return true;
}

export function updateZones(dt) {
  for (let i = S.zones.length - 1; i >= 0; i--) {
    const z = S.zones[i];
    if (z.kind === 'aoe') {
      z.delay -= dt;
      if (z.delay <= 0) {
        FX.ringPulse(z.pos, { color: z.color, radius: z.radius, duration: 0.5, filled: true, opacity: 0.32 });
        FX.spawnParticles(z.pos, { count: 40, color: z.color, speed: z.radius * 2, size: 0.7, lifeTime: 0.7, gravity: 4, yOff: 0.4 });
        for (const o of enemiesInRadius(z.team, z.pos, z.radius, false)) {
          applyDamage(z.owner, o, z.dmg, z.magic ? 'magic' : 'physical', { big: true });
          if (z.owner) skillHit(z.owner, o);
          if (z.slow) addBuff(o, 'slow', z.slow, z.slowTime || 1);
          if (z.knockup) addBuff(o, 'stun', 1, z.knockup);
        }
        S.zones.splice(i, 1);
      }
      continue;
    }
    if (z.kind === 'rain') {
      z.remaining -= dt;
      z.nextTick -= dt;
      if (z.nextTick <= 0) {
        z.nextTick = z.tick;
        FX.spawnParticles(z.pos, {
          count: 16, color: z.color, speed: 3, size: 0.6, lifeTime: 0.7, gravity: 14,
          yOff: 6, sizeJitter: 0.5,
        });
        FX.ringPulse(z.pos, { color: z.color, radius: z.radius * 0.92, duration: 0.5, opacity: 0.22 });
        for (const o of enemiesInRadius(z.team, z.pos, z.radius, false)) {
          applyDamage(z.owner, o, z.dmg, z.magic ? 'magic' : 'physical');
          if (z.owner) skillHit(z.owner, o);
          if (z.slow) addBuff(o, 'slow', z.slow, z.slowTime || 1);
        }
      }
      if (z.remaining <= 0) S.zones.splice(i, 1);
      continue;
    }
    if (z.kind === 'dot') {
      if (!z.target.alive) { S.zones.splice(i, 1); continue; }
      z.remaining -= dt;
      z.nextTick -= dt;
      if (z.nextTick <= 0) {
        z.nextTick = z.tick;
        applyDamage(z.owner, z.target, z.dmg, 'magic', { hitFX: false });
        FX.spawnParticles(z.target.pos, { count: 4, color: 0xa855ff, speed: 2, size: 0.3, lifeTime: 0.4, yOff: 1 });
      }
      if (z.remaining <= 0) S.zones.splice(i, 1);
    }
  }
}

export function updateBuffs(u, dt) {
  if (u.buffs.length === 0) return;
  for (let i = u.buffs.length - 1; i >= 0; i--) {
    const b = u.buffs[i];
    if (b.until <= S.time) {
      if (b.type === 'stealth') { u.stealth = false; setStealthVisual(u, false); }
      u.buffs.splice(i, 1);
    }
  }
}
