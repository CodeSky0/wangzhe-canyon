import { S } from './state.js';
import { MAP, lanePathFor, towersFor } from './data.js';
import {
  nearestEnemy, nearestAlly, unitDistance, isHiddenFrom, isStunned, moveSpeedOf,
} from './units.js';
import { castSkill, skillReady } from './skills.js';

const dist = (a, b) => Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);

function basePos(u) {
  return u.team === 0 ? MAP.blueBase : MAP.redBase;
}

function enemiesNear(pos, team, radius) {
  const out = [];
  for (const o of S.units) {
    if (!o.alive || o.team === team || o.team === 2) continue;
    if (Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) <= radius) out.push(o);
  }
  return out;
}

function heroEnemiesNear(pos, team, radius) {
  return enemiesNear(pos, team, radius).filter((o) => o.kind === 'hero');
}

function findNearestCamp(u) {
  let best = null, bestD = 1e9;
  for (const c of MAP.camps) {
    if ((c.aliveCount || 0) <= 0) continue;
    const d = Math.hypot(c.x - u.pos.x, c.z - u.pos.z);
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}

function findJungleMonster(u, camp) {
  let best = null, bestD = 1e9;
  for (const o of S.neutrals) {
    if (!o.alive || o.campId !== camp.id) continue;
    const d = unitDistance(u, o);
    if (d < bestD) { bestD = d; best = o; }
  }
  return best;
}

function laneMinions(u, team, lane) {
  return S.minions.filter((m) => m.alive && m.team === team && m.lane === lane);
}

function nearestTowerInLane(u) {
  let best = null, bestD = 1e9;
  for (const s of S.structures) {
    if (!s.alive || s.team === u.team || s.kind !== 'tower') continue;
    if (s.lane !== u.lane) continue;
    const d = unitDistance(u, s);
    if (d < bestD) { bestD = d; best = s; }
  }
  return best;
}

function ownTowerInLane(u) {
  let best = null, bestD = 1e9;
  for (const s of S.structures) {
    if (!s.alive || s.team !== u.team || s.kind !== 'tower') continue;
    if (s.lane !== u.lane) continue;
    const d = unitDistance(u, s);
    if (d < bestD) { bestD = d; best = s; }
  }
  return best;
}

function pickTarget(u) {
  // 团战优先：附近敌英雄
  const enemyHeroes = heroEnemiesNear(u.pos, u.team, u.role === '刺客' ? 15 : 13);
  const myHp = u.hp / u.maxHp;
  for (const h of enemyHeroes) {
    if (isHiddenFrom(h, u)) continue;
    const d = unitDistance(u, h);
    // 血量优势或对方残血才强打
    if (myHp > 0.45 || h.hp / h.maxHp < 0.35 || d < u.range + 1.5) return h;
  }
  // 小兵
  let best = null, bestD = 1e9;
  for (const m of S.minions) {
    if (!m.alive || m.team === u.team) continue;
    const d = unitDistance(u, m);
    if (d < 18 && d < bestD) { bestD = d; best = m; }
  }
  if (best) return best;
  // 防御塔 / 水晶
  for (const s of S.structures) {
    if (!s.alive || s.team === u.team) continue;
    if (s.kind === 'tower' && s.lane !== u.lane && u.role !== '刺客') continue;
    const d = unitDistance(u, s);
    if (d < 19 && myHp > 0.4) return s;
  }
  return null;
}

function tryCast(u, target) {
  if (u.aiCastCd > 0 || isStunned(u)) return;
  const d = unitDistance(u, target);
  const sk = u.def.skills;
  const myHp = u.hp / u.maxHp;
  const tgtHp = target.kind === 'hero' ? target.hp / target.maxHp : 1;

  // 治疗：自己或队友残血
  if (u.role === '辅助') {
    for (let i = 0; i < 4; i++) {
      if (sk[i].type !== 'heal' || !skillReady(u, i)) continue;
      const allyLow = S.heroes.some((h) => h.alive && h.team === u.team
        && h.hp / h.maxHp < 0.62 && Math.hypot(h.pos.x - u.pos.x, h.pos.z - u.pos.z) < (sk[i].radius || 7));
      if (allyLow || myHp < 0.5) {
        castSkill(u, i, { x: u.pos.x, z: u.pos.z });
        u.aiCastCd = 1.2;
        return;
      }
    }
  }

  // 保命技能
  if (myHp < 0.32) {
    for (let i = 0; i < 4; i++) {
      const t = sk[i].type;
      if ((t === 'buff' || t === 'dash') && skillReady(u, i)) {
        castSkill(u, i, t === 'dash'
          ? { x: u.pos.x + (u.homePos.x - u.pos.x) * 0.4, z: u.pos.z + (u.homePos.z - u.pos.z) * 0.4 }
          : { x: u.pos.x, z: u.pos.z });
        u.aiCastCd = 0.8;
        return;
      }
    }
  }

  // 攻击技能：从 R 到 Q 依次尝试
  for (let i = 3; i >= 0; i--) {
    const s = sk[i];
    if (!skillReady(u, i)) continue;
    if (s.type === 'heal') continue;
    if (s.type === 'buff' && !(s.nova || myHp < 0.55)) continue;
    const range = s.range || s.radius || 4;
    if (i === 3) {
      const crowd = enemiesNear(target.pos, u.team, 6).length;
      if (tgtHp > 0.55 && crowd < 2 && d > 6) continue;
    }
    if (s.type === 'buff') {
      castSkill(u, i, { x: u.pos.x, z: u.pos.z });
      u.aiCastCd = 1.1;
      return;
    }
    if (d <= range * 0.95 + (target.radius || 0)) {
      // 稍微预判
      const aim = {
        x: target.pos.x + (target._moveSpeed ? Math.sin(target.facing || 0) * 1.2 : 0),
        z: target.pos.z + (target._moveSpeed ? Math.cos(target.facing || 0) * 1.2 : 0),
      };
      castSkill(u, i, aim);
      u.aiCastCd = 1.0;
      return;
    }
  }
}

function retreat(u) {
  const b = basePos(u);
  u.aiTarget = null;
  u.dest = { x: b.x, z: b.z };
  u.aiState = 'retreat';
  // 逃跑时用加速/位移
  if (u.aiCastCd <= 0) {
    for (let i = 0; i < 4; i++) {
      const s = u.def.skills[i];
      if (s.type === 'buff' && skillReady(u, i)) {
        castSkill(u, i, { x: u.pos.x, z: u.pos.z });
        u.aiCastCd = 1.5;
        break;
      }
    }
  }
}

function laneLogic(u) {
  const myHp = u.hp / u.maxHp;
  const enemies = enemiesNear(u.pos, u.team, 13).filter((e) => !isHiddenFrom(e, u));
  const target = pickTarget(u);
  if (target) {
    u.aiTarget = target;
    u.dest = null;
    if (unitDistance(u, target) <= u.range + target.radius + 0.3) tryCast(u, target);
    return;
  }
  u.aiTarget = null;

  // 敌方水晶已破盾：兵线在场时全军压上
  const enemyCrystal = S.structures.find((s) => s.kind === 'crystal' && s.team !== u.team && s.alive);
  const mine0 = laneMinions(u, u.team, u.lane);
  if (enemyCrystal && !enemyCrystal.shielded) {
    const dc = unitDistance(u, enemyCrystal);
    const enemyHeroes = heroEnemiesNear(u.pos, u.team, 12);
    if (dc < 34 && (mine0.length > 0 || myHp > 0.62) && enemyHeroes.length < 3) {
      u.dest = { x: enemyCrystal.pos.x, z: enemyCrystal.pos.z };
      u.aiState = 'siege';
      return;
    }
  }

  // 跟兵线推进
  const mine = mine0.filter((m) => m.alive);
  if (mine.length) {
    // 选择最靠近敌方基地的小兵
    let front = mine[0], best = -1e9;
    for (const m of mine) {
      const score = (u.team === 0 ? -1 : 1) * (m.pos.x + m.pos.z);
      if (score > best) { best = score; front = m; }
    }
    const dir = u.team === 0 ? 1 : -1;
    u.dest = { x: front.pos.x - dir * 3.2, z: front.pos.z - dir * 3.2 };
    u.aiState = 'push';
    return;
  }
  // 没有兵线：退到己方外塔附近
  const ot = ownTowerInLane(u);
  if (ot) {
    const b = basePos(u);
    const dx = b.x - ot.pos.x, dz = b.z - ot.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    u.dest = { x: ot.pos.x + (dx / d) * 4.5, z: ot.pos.z + (dz / d) * 4.5 };
  } else {
    const b = basePos(u);
    u.dest = { x: b.x, z: b.z };
  }
  u.aiState = 'wait';
}

function jungleLogic(u) {
  // 打野：清野 → 抓人
  if (u.inBush) { /* noop */ }
  const camp = findNearestCamp(u);
  if (camp) {
    const mon = findJungleMonster(u, camp);
    if (mon) {
      u.aiTarget = mon;
      u.dest = null;
      if (unitDistance(u, mon) <= u.range + mon.radius + 0.4) tryCast(u, mon);
      return;
    }
    u.aiTarget = null;
    u.dest = { x: camp.x, z: camp.z };
    u.aiState = 'jungle';
    return;
  }
  // 野区清空 → 去抓最近的敌人
  let best = null, bestD = 1e9;
  for (const o of S.heroes) {
    if (!o.alive || o.team === u.team) continue;
    const d = unitDistance(u, o);
    if (d < 45 && d < bestD) { bestD = d; best = o; }
  }
  if (best) {
    u.aiTarget = best;
    u.dest = null;
    if (unitDistance(u, best) <= u.range + best.radius + 0.3) tryCast(u, best);
  } else {
    laneLogic(u);
  }
}

function supportLogic(u) {
  // 跟随队友 + 治疗
  let ally = null, bestD = 1e9;
  for (const h of S.heroes) {
    if (!h.alive || h.team !== u.team || h === u) continue;
    const d = unitDistance(u, h);
    if (d < bestD) { bestD = d; ally = h; }
  }
  const target = pickTarget(u);
  if (target && unitDistance(u, target) < 13) {
    u.aiTarget = target;
    u.dest = null;
    if (unitDistance(u, target) <= u.range + target.radius + 0.3) tryCast(u, target);
    return;
  }
  u.aiTarget = null;
  if (ally) {
    const d = unitDistance(u, ally);
    const b = basePos(u);
    const dx = ally.pos.x - b.x, dz = ally.pos.z - b.z;
    const len = Math.hypot(dx, dz) || 1;
    u.dest = d > 7
      ? { x: ally.pos.x - (dx / len) * 4, z: ally.pos.z - (dz / len) * 4 }
      : { x: u.pos.x, z: u.pos.z };
    u.aiState = 'support';
  } else {
    laneLogic(u);
  }
}

function updateHeroAI(u, dt) {
  if (!u.alive || u.isPlayer) return;
  u.aiCastCd = Math.max(0, (u.aiCastCd || 0) - dt);
  u.aiTimer -= dt;

  const myHp = u.hp / u.maxHp;
  const b = basePos(u);
  const atBase = Math.hypot(u.pos.x - b.x, u.pos.z - b.z) < 11;

  // 回城补给
  if (myHp < 0.27 && !atBase) { retreat(u); return; }
  if (atBase) {
    if (myHp > 0.85) u.aiState = 'lane';
    else { u.dest = null; u.aiTarget = null; u._moveSpeed = 0; return; }
  }
  if (u.aiState === 'retreat' && myHp < 0.9 && !atBase) { retreat(u); return; }
  if (u.aiState === 'retreat' && myHp > 0.75) u.aiState = 'lane';

  // 受到攻击优先反击
  if (u.lastHitBy && u.lastHitT > 0 && u.lastHitBy.alive && unitDistance(u, u.lastHitBy) < 12) {
    u.aiTarget = u.lastHitBy;
    u.dest = null;
    if (unitDistance(u, u.lastHitBy) <= u.range + u.lastHitBy.radius + 0.3) tryCast(u, u.lastHitBy);
    u.lastHitT = Math.max(0, u.lastHitT - dt);
    return;
  }

  // 决策节流
  if (u.aiTimer > 0) {
    if (u.aiTarget && u.aiTarget.alive) tryCast(u, u.aiTarget);
    return;
  }
  u.aiTimer = 0.35 + Math.random() * 0.3;

  // 残血敌人追杀
  const lowEnemy = heroEnemiesNear(u.pos, u.team, 10).find((h) => h.hp / h.maxHp < 0.25);
  if (lowEnemy && myHp > 0.5 && !isHiddenFrom(lowEnemy, u)) {
    u.aiTarget = lowEnemy;
    u.dest = null;
    if (unitDistance(u, lowEnemy) <= u.range + lowEnemy.radius) tryCast(u, lowEnemy);
    return;
  }

  if (u.role === '辅助') supportLogic(u);
  else if (u.role === '刺客' || u.lane === 'jungle') jungleLogic(u);
  else laneLogic(u);
}

export function updateAI(dt) {
  for (const u of S.heroes) {
    if (u.isPlayer || !u.alive) continue;
    updateHeroAI(u, dt);
  }
}

export function assignLane(hero, team, used) {
  const map = { 战士: 'top', 坦克: 'top', 法师: 'mid', 射手: 'bot', 辅助: 'bot', 刺客: 'jungle' };
  let lane = map[hero.role] || 'mid';
  const cap = { top: 2, mid: 1, bot: 2, jungle: 1 };
  const count = (l) => used.filter((x) => x === l).length;
  if (count(lane) >= cap[lane]) {
    const order = ['top', 'bot', 'mid', 'jungle'];
    lane = order.find((l) => count(l) < cap[l]) || 'top';
  }
  used.push(lane);
  return lane;
}
