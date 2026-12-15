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
  // v2 单位技能层走增强版（决策层仍为 v1 骨架）
  if ((u.aiVer || 1) >= 2 && T2.useSkillV2 !== false) { tryCastV2(u, target); return; }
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

function updateHeroAIv1(u, dt) {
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
    if ((u.aiVer || 1) >= 2) updateHeroAIv2(u, dt);
    else updateHeroAIv1(u, dt);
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

/* ================================================================
 * v2 增强AI：走位拉扯、技能预警躲避、越塔评估、回城、集火、
 * 暴君争夺、技能连招、弹道预判。通过 u.aiVer >= 2 启用。
 * ================================================================ */

// 可调参数表（tools/sim/tune.mjs 训练后写回）
const T2 = {
  useExecMove: true,     // 消融开关：走位/危险规避层
  useSkillV2: true,      // 消融开关：技能层 v2
  useRecall: true,       // 消融开关：回城
  thinkMin: 0.14,        // 决策间隔下限（秒）
  thinkVar: 0.14,        // 决策间隔抖动
  retreatHp: 0.3,        // 触发撤退血线
  retreatHpFight: 0.18,  // 优势团战中撤退血线（更能扛）
  recallHp: 0.26,        // 触发回城血线
  recallGuard: 10,       // 回城要求附近无敌英雄半径
  kiteKeep: 0.72,        // 远程保持射程比例
  diveHp: 0.62,          // 无兵线挡塔时允许的最低血量
  heroEngage: 0.38,      // 主动交战最低血量
  roamTime: 170,         // 开始抱团时间（秒）
  bossJoinHp: 0.42,      // 暴君血量低于此参团（避免全员站桩打野浪费时间）
  ultHpMul: 1.35,        // 大招预估击杀倍率门槛
  dangerMargin: 1.8,     // 危险区外扩半径
};

export function setAiTune(partial) {
  Object.assign(T2, partial);
}

export function aiTune() {
  return T2;
}

// ---------------- 感知 ----------------
function teamPower(u, radius) {
  const mine = { n: 0, hp: 0, dps: 0 };
  const theirs = { n: 0, hp: 0, dps: 0 };
  for (const h of S.heroes) {
    if (!h.alive) continue;
    if (unitDistance(u, h) > radius) continue;
    const dps = (h.ad || 0) * (h.atkSpeed || 1);
    if (h.team === u.team) { mine.n++; mine.hp += h.hp; mine.dps += dps; }
    else if (!isHiddenFrom(h, u)) { theirs.n++; theirs.hp += h.hp; theirs.dps += dps; }
  }
  return { mine, theirs };
}

// 危险方向：敌方延迟爆发区与持续伤害区（含跟随型）
function dangerVector(u) {
  let vx = 0, vz = 0, hit = false;
  const add = (x, z, r, margin) => {
    const dx = u.pos.x - x, dz = u.pos.z - z;
    const d = Math.hypot(dx, dz);
    const rr = r + margin;
    if (d >= rr) return;
    const k = (rr - d) / rr;
    if (d < 0.05) { vx += (Math.random() - 0.5) * 2; vz += (Math.random() - 0.5) * 2; }
    else { vx += (dx / d) * k; vz += (dz / d) * k; }
    hit = true;
  };
  for (const d of S.dangers || []) {
    if (d.team === u.team) continue;
    let x = d.x, z = d.z;
    if (d.zone && d.follow && d.follow.alive) { x = d.follow.pos.x; z = d.follow.pos.z; }
    add(x, z, d.radius, d.zone ? 1.0 : T2.dangerMargin);
  }
  if (!hit) return null;
  const len = Math.hypot(vx, vz) || 1;
  return { x: vx / len, z: vz / len };
}

// 敌方塔威胁：返回最近敌塔（射程内）、距离与是否有己方兵线挡塔
function towerDanger(u) {
  let nearest = null, nd = 1e9;
  for (const s of S.structures) {
    if (!s.alive || s.team === u.team || s.kind !== 'tower') continue;
    const d = unitDistance(u, s);
    if (d < s.range + 2 && d < nd) { nd = d; nearest = s; }
  }
  if (!nearest) return null;
  let tank = false;
  for (const m of S.minions) {
    if (!m.alive || m.team !== u.team) continue;
    if (unitDistance(m, nearest) < nearest.range + 0.5) { tank = true; break; }
  }
  return { tower: nearest, d: nd, tank };
}


// ---------------- 移动执行（每帧） ----------------
function norm(x, z) {
  const len = Math.hypot(x, z) || 1;
  return { x: x / len, z: z / len };
}

function execMove(u) {
  u.kiteDir = null;
  const target = u.aiTarget && u.aiTarget.alive ? u.aiTarget : null;
  const ranged = (u.range || 0) > 4;

  // 远程拉扯：保持射程边缘，目标过近时后撤
  if (target && ranged && (target.kind === 'hero' || target.kind === 'tower' || target.isBoss)) {
    const keep = u.range * T2.kiteKeep + target.radius;
    const d = unitDistance(u, target);
    if (d < keep - 1.5) {
      const away = norm(u.pos.x - target.pos.x, u.pos.z - target.pos.z);
      u.kiteDir = away;
    }
  }

  // 危险区躲避（近战也要躲）
  const dv = dangerVector(u);
  if (dv) {
    u.kiteDir = u.kiteDir ? norm(u.kiteDir.x + dv.x * 2, u.kiteDir.z + dv.z * 2) : dv;
  }

  // 塔下评估：无兵线挡塔时不深追
  const td = towerDanger(u);
  if (td && !td.tank) {
    const myHp = u.hp / u.maxHp;
    const chasingHero = target && target.kind === 'hero';
    if (myHp < T2.diveHp || !chasingHero || (target && target.hp / target.maxHp > 0.5 && theirsStrong(u))) {
      const away = norm(u.pos.x - td.tower.pos.x, u.pos.z - td.tower.pos.z);
      u.kiteDir = u.kiteDir ? norm(u.kiteDir.x + away.x * 1.5, u.kiteDir.z + away.z * 1.5) : away;
    }
  }
}

function theirsStrong(u) {
  const { mine, theirs } = teamPower(u, 12);
  return theirs.n > mine.n;
}

// ---------------- 回城 ----------------
function startRecallAI(u) {
  u.aiRecall = 3.0;
  u.aiTarget = null;
  u.dest = null;
  u.aiState = 'recall';
}

function tickRecallAI(u, dt) {
  u._moveSpeed = 0;
  u.kiteDir = null;
  const interrupted = u.lastHitT > 4.5
    || heroEnemiesNear(u.pos, u.team, 9).length > 0;
  if (interrupted) {
    u.aiRecall = 0;
    u.aiState = 'lane';
    return;
  }
  u.aiRecall -= dt;
  if (u.aiRecall <= 0) {
    u.aiRecall = 0;
    u.pos.x = u.homePos.x;
    u.pos.z = u.homePos.z;
    u.aiState = 'lane';
  }
}

// ---------------- 技能释放 ----------------
function leadAim(u, target, s) {
  const spd = target._moveSpeed || 0;
  let lead = 0;
  if (spd > 0.5) {
    const projSpeed = s.speed || 0;
    if (projSpeed > 0) {
      const d = unitDistance(u, target);
      lead = Math.min(2.6, (d / projSpeed) * spd * 0.85);
    } else {
      lead = Math.min(1.8, spd * 0.3);
    }
    if (s.delay) lead += spd * s.delay * 0.9;
  }
  return {
    x: target.pos.x + Math.sin(target.facing || 0) * lead,
    z: target.pos.z + Math.cos(target.facing || 0) * lead,
  };
}

function tryCastV2(u, target) {
  if (u.aiCastCd > 0 || isStunned(u)) return;
  const sk = u.def.skills;
  const d = unitDistance(u, target);
  const myHp = u.hp / u.maxHp;
  const isHero = target.kind === 'hero';
  const tgtHp = isHero ? target.hp / target.maxHp : 1;

  // 治疗：有残血队友或自己告急
  if (u.role === '辅助') {
    for (let i = 0; i < 4; i++) {
      if (sk[i].type !== 'heal' || !skillReady(u, i)) continue;
      const r = sk[i].radius || 7;
      const hurt = S.heroes.some((h) => h.alive && h.team === u.team
        && h.hp / h.maxHp < 0.6 && unitDistance(u, h) < r);
      if (hurt || myHp < 0.45) {
        castSkill(u, i, { x: u.pos.x, z: u.pos.z });
        u.aiCastCd = 1.0;
        return;
      }
    }
  }

  // 保命：血线危险时护盾 / 朝家位移
  if (myHp < 0.3) {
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

  // 攻击技能：R → Q
  for (let i = 3; i >= 0; i--) {
    const s = sk[i];
    if (!skillReady(u, i)) continue;
    if (s.type === 'heal') continue;

    if (s.type === 'buff') {
      // 交战或血量受威胁时开
      if ((isHero && d < u.range + 5) || myHp < 0.6) {
        castSkill(u, i, { x: u.pos.x, z: u.pos.z });
        u.aiCastCd = 0.9;
        return;
      }
      continue;
    }

    const range = s.range || s.radius || 4;

    if (s.type === 'dash') {
      // 刺客连招：突进接爆发；血量危险不突
      if (isHero && myHp > 0.45 && d > u.range + target.radius && d <= range * 0.9) {
        castSkill(u, i, { x: target.pos.x, z: target.pos.z });
        u.aiCastCd = 0.6;
        return;
      }
      continue;
    }

    // 大招门槛：只对英雄或破盾水晶；预估伤害能造成击杀或命中 2+ 英雄
    if (s.ult) {
      const est = (s.dmg || 0) * (1 + (u.level - 1) * 0.085) * 0.6;
      const crowd = heroEnemiesNear(target.pos, u.team, (s.radius || 5) + 2).length;
      const finisher = isHero && target.hp < est * T2.ultHpMul;
      const crystalKill = target.kind === 'crystal' && !target.shielded;
      if (!(finisher || crowd >= 2 || crystalKill)) continue;
    }

    if (d <= range * 0.95 + (target.radius || 0)) {
      castSkill(u, i, leadAim(u, target, s));
      u.aiCastCd = 0.55;
      return;
    }
  }
}

// ---------------- v2 主循环（v1 决策骨架 + v2 技能/走位/回城层） ----------------
function updateHeroAIv2(u, dt) {
  if (!u.alive || u.isPlayer) return;
  u.aiCastCd = Math.max(0, (u.aiCastCd || 0) - dt);
  u.kiteDir = null;

  // 回城通道（比 v1 走路回家快得多）
  if (u.aiRecall && T2.useRecall !== false) { tickRecallAI(u, dt); return; }

  const myHp = u.hp / u.maxHp;
  const b = basePos(u);
  const atBase = Math.hypot(u.pos.x - b.x, u.pos.z - b.z) < 11;

  // 血量偏低且附近无威胁 → 原地回城
  if (T2.useRecall !== false && !atBase && myHp < T2.recallHp
    && heroEnemiesNear(u.pos, u.team, T2.recallGuard).length === 0) {
    startRecallAI(u);
    return;
  }

  // 撤退状态（v1 语义）
  if (u.aiState === 'retreat') {
    if (myHp > 0.85 || (atBase && myHp > 0.7)) {
      u.aiState = 'lane';
    } else if (!atBase) {
      retreat(u);
      if (T2.useExecMove !== false) execMove(u);
      return;
    } else {
      u.aiTarget = null;
      u.dest = null;
      return;
    }
  }

  // 决策节流（v2 反应更快）
  u.aiTimer -= dt;
  if (u.aiTimer > 0) {
    if (u.aiTarget && u.aiTarget.alive) tryCast(u, u.aiTarget);
    if (T2.useExecMove !== false) execMove(u);
    return;
  }
  u.aiTimer = T2.thinkMin + Math.random() * T2.thinkVar;

  // ---- v1 决策主体 ----
  // 残血敌人追杀
  const lowEnemy = heroEnemiesNear(u.pos, u.team, 10).find((h) => h.hp / h.maxHp < 0.25);
  if (lowEnemy && myHp > 0.5 && !isHiddenFrom(lowEnemy, u)) {
    u.aiTarget = lowEnemy;
    u.dest = null;
    execMove(u);
    return;
  }

  if (u.role === '辅助') supportLogic(u);
  else if (u.role === '刺客' || u.lane === 'jungle') jungleLogic(u);
  else laneLogic(u);

  if (T2.useExecMove !== false) execMove(u);
}
