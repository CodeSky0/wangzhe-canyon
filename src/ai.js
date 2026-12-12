import * as THREE from 'three';
import { S } from './state.js';
import {
  attackTarget, unitDistance, moveSpeedOf, nearestEnemy, isStunned, buffValue,
} from './units.js';
import { castSkill, skillReady } from './skills.js';

function moveToward(u, tx, tz, dt, speedScale = 1) {
  let dx = tx - u.pos.x, dz = tz - u.pos.z;
  const len = Math.hypot(dx, dz);
  if (len < 0.15) { u._moveSpeed = 0; return; }
  dx /= len; dz /= len;
  const sp = moveSpeedOf(u) * speedScale;
  const step = Math.min(len, sp * dt);
  u.pos.x += dx * step;
  u.pos.z += dz * step;
  u._moveSpeed = step / dt;
  u.yaw = Math.atan2(dx, dz);
  u.model.group.rotation.y = u.yaw;
}

function enemiesOf(team, includeStealth = false) {
  return S.units.filter((o) => o.alive && o.team !== team && (includeStealth || !o.stealth));
}

function frontLineX(team) {
  let mx = team === 0 ? -60 : 60;
  for (const m of S.minions) {
    if (m.team !== team) continue;
    if (team === 0) mx = Math.max(mx, m.pos.x);
    else mx = Math.min(mx, m.pos.x);
  }
  return mx;
}

function chooseTarget(u) {
  const cands = enemiesOf(u.team);
  const hpRatio = u.hp / u.maxHp;
  let heroA = null, heroD = Infinity;
  for (const o of cands) {
    if (o.kind !== 'hero') continue;
    const d = unitDistance(u, o);
    if (d < heroD) { heroD = d; heroA = o; }
  }
  const isRanged = u.range > 4;

  if (heroA && heroD < u.range + (isRanged ? 3 : 5) && (hpRatio > 0.35 || heroD < 3)) return heroA;

  let minion = null, minionD = Infinity;
  for (const o of cands) {
    if (o.kind !== 'minion') continue;
    const d = unitDistance(u, o);
    if (d < minionD) { minionD = d; minion = o; }
  }
  if (minion && minionD < (isRanged ? 13 : 9)) return minion;

  if (heroA && heroD < 9 && hpRatio > 0.5) return heroA;

  // structures
  let structure = null, sD = Infinity;
  for (const o of cands) {
    if (o.kind === 'hero' || o.kind === 'minion') continue;
    if (o.protected) continue;
    const d = unitDistance(u, o);
    if (d < sD) { sD = d; structure = o; }
  }
  if (structure && sD < (isRanged ? 14 : 10)) {
    const cover = S.minions.some((m) => m.alive && m.team === u.team
      && Math.hypot(m.pos.x - structure.pos.x, m.pos.z - structure.pos.z) < 14);
    if (cover || structure.hp / structure.maxHp < 0.3) return structure;
  }

  if (minion) return minion;
  if (heroA) return heroA;
  return structure;
}

function skillUsable(u, sk, tgt, dist) {
  if (!tgt) return false;
  const t = sk.type;
  if (t === 'dash') return dist > 2.2 && dist < (sk.dist || 6) + 2.5;
  if (t === 'blink') return dist > 4 && dist < 14;
  if (t === 'ring') return dist < (sk.radius || 4);
  if (t === 'cleave') return dist < (sk.range || 3.5);
  if (t === 'taunt') return dist < (sk.radius || 5);
  if (t === 'shield') return u.hp / u.maxHp < 0.8;
  if (t === 'aoeShield') return u.hp / u.maxHp < 0.85 || dist < 6;
  if (t === 'projectile') return dist < 15 && dist > 1.5;
  if (t === 'cone') return dist < 12;
  if (t === 'ground' || t === 'rain') return dist < 13;
  if (t === 'beam') return dist < 20 && dist > 3;
  if (t === 'stealth') return u.hp / u.maxHp < 0.7 || dist < 8;
  if (t === 'execute') return tgt.kind === 'hero' && dist < 14;
  return false;
}

function useSkills(u, tgt, dist) {
  if (!tgt) return;
  if (u.aiSkillTimer > 0) return;
  u.aiSkillTimer = 0.35 + Math.random() * 0.55;
  const order = [3, 3, 1, 0, 2];
  for (const i of order) {
    const sk = u.def.skills[i];
    if (!sk || !skillReady(u, i)) continue;
    if (sk.type === 'shield' || sk.type === 'aoeShield' || sk.type === 'stealth') {
      if (!skillUsable(u, sk, tgt, dist)) continue;
    } else if (!skillUsable(u, sk, tgt, dist)) continue;
    const aim = new THREE.Vector3(tgt.pos.x + tgt.pos.x - u.pos.x, 0, tgt.pos.z + tgt.pos.z - u.pos.z);
    if (sk.type === 'ground' || sk.type === 'rain') aim.copy(tgt.pos);
    if (sk.aim === 'point') aim.copy(tgt.pos);
    castSkill(u, i, aim);
    return;
  }
}

export function updateHeroAI(u, dt) {
  if (!u.alive) return;
  u.aiSkillTimer = (u.aiSkillTimer || 0) - dt;
  u._moveSpeed = 0;
  if (S.over) return;
  if (isStunned(u)) return;

  // taunt forces targeting
  const taunt = u.buffs.find((b) => b.type === 'taunt' && b.until > S.time);
  if (taunt) {
    const src = S.units.find((o) => o.id === taunt.source && o.alive);
    if (src) {
      u.target = src;
      const d = unitDistance(u, src);
      if (d > u.range + src.radius - 0.2) moveToward(u, src.pos.x, src.pos.z, dt);
      else attackTarget(u, src);
      return;
    }
  }

  const hpRatio = u.hp / u.maxHp;
  const base = u.homePos;
  const distToBase = Math.hypot(u.pos.x - base.x, u.pos.z - base.z);
  const retreating = hpRatio < (u.retreatThreshold || 0.32) && u.kind === 'hero';

  if (retreating && distToBase > 5) {
    u.target = null;
    moveToward(u, base.x, base.z, dt, 1.05);
    const chaser = nearestEnemy(u, 8);
    if (chaser && u.aiSkillTimer <= 0) {
      if (u.def.id === 'wuhen' && skillReady(u, 2)) castSkill(u, 2, new THREE.Vector3(base.x, 0, base.z));
      else if (u.def.id === 'xuanji' && skillReady(u, 2)) castSkill(u, 2, new THREE.Vector3(base.x, 0, base.z));
      else if (u.def.id === 'zhuyue' && skillReady(u, 2)) castSkill(u, 2, new THREE.Vector3(base.x, 0, base.z));
    }
    return;
  }

  u.retarget -= dt;
  if (u.retarget <= 0 || !u.target || !u.target.alive) {
    u.retarget = 0.4;
    u.target = chooseTarget(u);
  }

  const tgt = u.target;
  if (!tgt) {
    const fl = frontLineX(u.team);
    const goalX = u.team === 0 ? Math.min(fl + 5, 44) : Math.max(fl - 5, -44);
    const laneZ = Math.sin(u.id * 1.7) * 1.5;
    if (Math.abs(u.pos.x - goalX) > 1.2) moveToward(u, goalX, laneZ, dt);
    return;
  }

  const dist = unitDistance(u, tgt);
  const isRanged = u.range > 4;
  const idealMin = isRanged ? u.range * 0.62 : 0.4;
  const idealMax = u.range + tgt.radius - 0.1;

  // tower diving protection
  if (tgt.kind === 'hero') {
    const enemyTower = S.towers.find((t) => t.team !== u.team && t.alive);
    if (enemyTower) {
      const tgtNearTower = Math.hypot(tgt.pos.x - enemyTower.pos.x, tgt.pos.z - enemyTower.pos.z) < enemyTower.range + 1.5;
      const selfNearTower = Math.hypot(u.pos.x - enemyTower.pos.x, u.pos.z - enemyTower.pos.z) < enemyTower.range + 2;
      if (tgtNearTower && selfNearTower) {
        const cover = S.minions.some((m) => m.alive && m.team === u.team
          && Math.hypot(m.pos.x - enemyTower.pos.x, m.pos.z - enemyTower.pos.z) < enemyTower.range + 2);
        if (hpRatio < 0.62 || !cover) {
          const backX = u.team === 0 ? enemyTower.pos.x - 15 : enemyTower.pos.x + 15;
          moveToward(u, backX, u.pos.z, dt);
          return;
        }
      }
    }
  }

  if (dist > idealMax) {
    moveToward(u, tgt.pos.x, tgt.pos.z, dt);
    if (isRanged && dist < u.range + 6) useSkills(u, tgt, dist);
  } else if (dist < idealMin) {
    const dx = u.pos.x - tgt.pos.x, dz = u.pos.z - tgt.pos.z;
    const len = Math.hypot(dx, dz) || 1;
    moveToward(u, u.pos.x + (dx / len) * 3, u.pos.z + (dz / len) * 3, dt, 0.85);
    attackTarget(u, tgt);
  } else {
    attackTarget(u, tgt);
    // small strafe for liveliness
    const ang = Math.atan2(u.pos.z - tgt.pos.z, u.pos.x - tgt.pos.x) + Math.PI / 2;
    u.pos.x += Math.cos(ang) * dt * 1.4;
    u.pos.z += Math.sin(ang) * dt * 1.4;
    u._moveSpeed = 1.4;
  }

  useSkills(u, tgt, dist);
}

export function updateMinionAI(u, dt) {
  if (!u.alive) return;
  u._moveSpeed = 0;
  if (S.over) return;
  if (isStunned(u)) return;
  u.retarget -= dt;
  if (u.retarget <= 0 || !u.target || !u.target.alive) {
    u.retarget = 0.35;
    let best = null, bestD = 8.5;
    for (const o of S.units) {
      if (!o.alive || o.team === u.team || o.stealth) continue;
      const d = unitDistance(u, o);
      if (d < bestD) { bestD = d; best = o; }
    }
    u.target = best;
  }
  const tgt = u.target;
  if (tgt) {
    const d = unitDistance(u, tgt);
    if (d <= u.range + tgt.radius) {
      attackTarget(u, tgt);
      u.yaw = Math.atan2(tgt.pos.x - u.pos.x, tgt.pos.z - u.pos.z);
      u.model.group.rotation.y = u.yaw;
      return;
    }
    if (d < 9) {
      moveToward(u, tgt.pos.x, tgt.pos.z, dt);
      return;
    }
  }
  const dir = u.team === 0 ? 1 : -1;
  const tx = u.pos.x + dir * 10;
  moveToward(u, tx, u.laneOffset * 0.8, dt);
}

export function updateTowerAI(u, dt) {
  if (!u.alive || S.over) return;
  u.atkTimer -= 0;
  if (u.atkTimer > 0) return;
  let best = null, bestScore = Infinity;
  for (const o of S.units) {
    if (!o.alive || o.team === u.team || o.stealth) continue;
    if (unitDistance(u, o) > u.range + o.radius) continue;
    let score = unitDistance(u, o);
    if (o.kind === 'minion') score -= 6;
    if (o.kind === 'hero') score += 2;
    if (score < bestScore) { bestScore = score; best = o; }
  }
  if (best) {
    u.yaw = Math.atan2(best.pos.x - u.pos.x, best.pos.z - u.pos.z);
    attackTarget(u, best);
    if (u.model && u.model.core) u.model.core.rotation.y += 2 * dt;
  }
}
