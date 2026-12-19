import { S, rnd } from './state.js';
import { MAP, lanePathFor, towersFor } from './data.js';
import {
  nearestEnemy, nearestAlly, unitDistance, isHiddenFrom, isStunned, moveSpeedOf,
} from './units.js';
import { castSkill, skillReady } from './skills.js';
import { WINPROB_W } from './winprobModel.js';
import { LOCALVAL_W } from './localValueModel.js';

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
  // 防御塔 / 水晶（有护盾的水晶打不动，跳过避免原地空转）
  for (const s of S.structures) {
    if (!s.alive || s.team === u.team) continue;
    if (s.kind === 'crystal' && s.shielded) continue;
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
  u.aiTimer = 0.35 + rnd() * 0.3;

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
    // 目标进入草丛/隐身 → 立即丢失锁定（王者机制）
    if (u.aiTarget && u.aiTarget.alive && isHiddenFrom(u.aiTarget, u)) u.aiTarget = null;
    const ver = u.aiVer || 1;
    if (ver >= 3) updateHeroAIv3(u, dt);
    else if (ver >= 2) updateHeroAIv2(u, dt);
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
    if (d < 0.05) { vx += (rnd() - 0.5) * 2; vz += (rnd() - 0.5) * 2; }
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
  const v3 = (u.aiVer || 1) >= 3;
  const kiteKeep = v3 ? tv(u, 'kiteKeep') : T2.kiteKeep;

  // 远程拉扯：保持射程边缘，目标过近时后撤
  if (target && ranged && (target.kind === 'hero' || target.kind === 'tower' || target.isBoss)) {
    const keep = u.range * kiteKeep + target.radius;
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
    if (myHp < (v3 ? tv(u, 'diveHp') : T2.diveHp) || !chasingHero || (target && target.hp / target.maxHp > 0.5 && theirsStrong(u))) {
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
  u.aiTimer = T2.thinkMin + rnd() * T2.thinkVar;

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

/* ================================================================
 * v3 强化AI：在 v2 的走位/技能层之上，重做「交战选择 / 集火 /
 * 协防 / 抱团 / 推进收尾」决策层。核心思想：
 *   - 只在局部不亏（人数/战力占优，或可斩杀）时开战，避免送人头；
 *   - 集火对方最脆、最残血的英雄，优先秒杀 carry；
 *   - 不利时边打边退（远程风筝），绝不深追进塔；
 *   - 己方塔被推时回防；中期抱团推进；水晶破盾后集火收尾。
 * 通过 u.aiVer >= 3 启用。参数集中到 T3，可由自对弈训练器优化。
 * ================================================================ */

const T3 = {
  thinkMin: 0.10,        // 决策间隔下限（秒）
  thinkVar: 0.10,        // 决策间隔抖动
  fightRange: 13,        // 交战感知半径
  retreatHp: 0.26,       // 周围有敌时低于此血线触发撤退
  recallHp: 0.22,        // 安全时低于此血线原地回城
  recallGuard: 10,       // 回城要求附近无敌英雄半径
  engageHp: 0.42,        // 主动进攻所需最低血量
  advRatio: 1.0,         // 战力比达到此值视为有利可开团
  outnumRatio: 0.82,     // 战力比低于此值视为劣势，避免开团
  pokeHp: 0.5,           // 远程劣势时仍可消耗的血线
  kiteKeep: 0.82,        // 远程保持射程比例（越大越远，1=射程边缘）
  diveHp: 0.64,          // 越塔/无兵线挡塔时允许的最低血量
  siegeAdvRatio: 1.05,   // 无兵线时推水晶所需的战力比
  ultFinishMul: 1.15,    // 大招斩杀预估倍率门槛
  focusCarry: 22,        // 集火脆皮 carry 的评分加成
  useWPEngage: 0,        // 0=关 1=开：用线性胜率打分器辅助开团决策（A/B 实验）
  wpEngageK: 1.2,        // 胜率偏置强度
  useLocalModel: 0,      // 0=关 1=开：用局部交战价值模型辅助开团（A/B 实验）
  localK: 1.2,           // 局部价值偏置强度
  useForecast: 0,        // 0=关 1=开：用局部前瞻战斗评估(教师)辅助开团（A/B 实验）
  forecastK: 1.2,        // 前瞻价值偏置强度
  // 分角色参数覆盖（未覆盖的键回落到上面的全局值）。让射手/法师更保守，刺客/坦克更敢进。
  role: {
    射手: { retreatHp: 0.32, engageHp: 0.5, kiteKeep: 0.9, diveHp: 0.5 },
    法师: { retreatHp: 0.3, engageHp: 0.48, kiteKeep: 0.88, diveHp: 0.52 },
    刺客: { retreatHp: 0.22, engageHp: 0.34, diveHp: 0.76 },
    坦克: { retreatHp: 0.2, engageHp: 0.38, diveHp: 0.8 },
    辅助: { retreatHp: 0.34, engageHp: 0.46, kiteKeep: 0.85, diveHp: 0.45 },
    战士: { retreatHp: 0.24, engageHp: 0.4, diveHp: 0.68 },
  },
};

export function setAiTuneV3(partial) {
  Object.assign(T3, partial);
}

export function aiTuneV3() {
  return T3;
}

// 读取 v3 参数：优先该英雄角色的覆盖值，否则全局默认
function tv(u, key) {
  const r = T3.role && T3.role[u.role];
  return r && r[key] != null ? r[key] : T3[key];
}

// 线性胜率打分器：团队当前预测胜率（权重来自 src/winprobModel.js，供开团决策 A/B 实验）
function teamWinProb(team) {
  if (!WINPROB_W || WINPROB_W.length !== 6) return 0.5;
  const opp = 1 - team;
  let lvl = 0, hp = 0, alive = 0, olvl = 0, ohp = 0, oalive = 0;
  for (const h of S.heroes) {
    if (h.team === team) { lvl += h.level; if (h.alive) { alive++; hp += h.hp / h.maxHp; } }
    else if (h.team === opp) { olvl += h.level; if (h.alive) { oalive++; ohp += h.hp / h.maxHp; } }
  }
  const towersAdv = (S.towersDown[opp] || 0) - (S.towersDown[team] || 0);
  const killAdv = (S.kills[team] || 0) - (S.kills[opp] || 0);
  const f = [1, (lvl - olvl) / 10, killAdv / 5, towersAdv / 3, (hp - ohp) / 5, alive - oalive];
  let z = 0;
  for (let i = 0; i < 6; i++) z += WINPROB_W[i] * f[i];
  return 1 / (1 + Math.exp(-z));
}

// 局部交战价值模型：用英雄周围 R 内敌我态势预测「这波对峙是否赚」（权重来自 src/localValueModel.js）
function localValue(u) {
  if (!LOCALVAL_W || LOCALVAL_W.length !== 7) return 0.5;
  const R = 10;
  const enemies = S.heroes.filter((h) => h.alive && h.team !== u.team && unitDistance(u, h) <= R);
  if (!enemies.length) return 0.5;
  const allies = S.heroes.filter((h) => h.alive && h.team === u.team && unitDistance(u, h) <= R);
  const ah = allies.reduce((s, h) => s + h.hp / h.maxHp, 0);
  const eh = enemies.reduce((s, h) => s + h.hp / h.maxHp, 0);
  const adps = allies.reduce((s, h) => s + (h.ad || 0) * (h.atkSpeed || 1), 0);
  const edps = enemies.reduce((s, h) => s + (h.ad || 0) * (h.atkSpeed || 1), 0);
  const eLvl = enemies.reduce((s, h) => s + h.level, 0) / enemies.length;
  let underTower = 0;
  for (const s of S.structures) {
    if (!s.alive || s.kind !== 'tower' || s.team === u.team) continue;
    if (unitDistance(u, s) < s.range + 1.5) {
      const cov = S.minions.some((m) => m.alive && m.team === u.team && unitDistance(m, s) < s.range + 1);
      if (!cov) underTower = 1;
    }
  }
  const dpsRatio = Math.max(-1, Math.min(1, adps / (edps + 1) - 1));
  const f = [1, u.hp / u.maxHp - 0.5, ah - eh, (allies.length - enemies.length) / 3,
    dpsRatio, underTower, (u.level - eLvl) / 5];
  let z = 0;
  for (let i = 0; i < 7; i++) z += LOCALVAL_W[i] * f[i];
  return 1 / (1 + Math.exp(-z));
}

// ---------- v3 辅助 ----------
function nearestEnemyMinion(u, pos, radius) {
  let best = null, bd = radius;
  for (const m of S.minions) {
    if (!m.alive || m.team === u.team) continue;
    const d = Math.hypot(m.pos.x - pos.x, m.pos.z - pos.z);
    if (d < bd) { bd = d; best = m; }
  }
  return best;
}

// 本路推进/守塔/收尾：守本路塔 → 随兵推塔 → 水晶破盾收尾。
// 返回 true 表示已给出目标/目的地。
function laneAdvance(u) {
  // (a) 就近的己方塔受围攻 → 回防清兵/反击
  let ownTower = null, od = 30;
  for (const s of S.structures) {
    if (!s.alive || s.kind !== 'tower' || s.team !== u.team) continue;
    const d = unitDistance(u, s);
    if (d >= od) continue;
    const threat = nearestEnemyMinion(u, s.pos, s.range + 5)
      || heroEnemiesNear(s.pos, u.team, s.range + 5).filter((h) => !isHiddenFrom(h, u))[0];
    if (threat) { od = d; ownTower = s; }
  }
  if (ownTower) {
    const threat = nearestEnemyMinion(u, ownTower.pos, ownTower.range + 5)
      || heroEnemiesNear(ownTower.pos, u.team, ownTower.range + 5).filter((h) => !isHiddenFrom(h, u))[0];
    if (threat) {
      u.aiTarget = threat; u.dest = null; u.aiState = 'defend';
      tryCast(u, threat);
      return true;
    }
  }
  // (b) 本路最近的敌方塔——把局部胜势转化为拆塔
  let tower = null, bd = 1e9;
  for (const s of S.structures) {
    if (!s.alive || s.kind !== 'tower' || s.team === u.team || s.lane !== u.lane) continue;
    const d = unitDistance(u, s);
    if (d < bd) { bd = d; tower = s; }
  }
  const laneId = u.lane;
  const crystal = S.structures.find((s) => s.kind === 'crystal' && s.team !== u.team && s.alive);
  // (c) 无塔可推 → 水晶破盾则收尾，否则交回兜底
  if (!tower) {
    const hasMinion = laneMinions(u, u.team, laneId).length > 0;
    if (crystal && !crystal.shielded && (hasMinion || localPowerRatio(u, 16) > T3.siegeAdvRatio)) {
      u.aiTarget = crystal; u.dest = null; u.aiState = 'siege';
      tryCast(u, crystal);
      return true;
    }
    return false;
  }
  // (d) 塔在攻击范围内 → 拆塔 / 塔下杀敌
  if (unitDistance(u, tower) <= u.range + tower.radius + 0.3) {
    u.aiTarget = tower; u.dest = null; u.aiState = 'siege';
    tryCast(u, tower);
    return true;
  }
  // (e) 有兵线 → 跟兵推进；沿途优先清敌兵
  const myMinions = laneMinions(u, u.team, laneId);
  if (myMinions.length) {
    const em = nearestEnemyMinion(u, u.pos, u.range + 2.5);
    if (em) { u.aiTarget = em; u.dest = null; u.aiState = 'push'; tryCast(u, em); return true; }
    let front = myMinions[0], best = -1e9;
    for (const m of myMinions) {
      const sc = (u.team === 0 ? -1 : 1) * (m.pos.x + m.pos.z);
      if (sc > best) { best = sc; front = m; }
    }
    const dx = tower.pos.x - front.pos.x, dz = tower.pos.z - front.pos.z;
    const L = Math.hypot(dx, dz) || 1;
    u.aiTarget = null;
    u.dest = { x: front.pos.x + (dx / L) * 2.0, z: front.pos.z + (dz / L) * 2.0 };
    u.aiState = 'push';
    return true;
  }
  return false;
}

// 攻击范围内最近的敌方防御塔
function enemyTowerInRangeOf(u) {
  let best = null, bd = 1e9;
  for (const s of S.structures) {
    if (!s.alive || s.kind !== 'tower' || s.team === u.team) continue;
    const d = unitDistance(u, s);
    if (d <= u.range + s.radius + 0.6 && d < bd) { bd = d; best = s; }
  }
  return best;
}

// 是否有己方小兵在塔下扛塔
function towerHasMinionCover(u, tower) {
  for (const m of S.minions) {
    if (m.alive && m.team === u.team && unitDistance(m, tower) < tower.range + 0.8) return true;
  }
  return false;
}

// 局部战力比：己方(含自己) vs 敌方英雄。>1 占优，<1 劣势。
function localPowerRatio(u, radius) {
  const { mine, theirs } = teamPower(u, radius);
  const score = (s) => (s.dps * 0.9 + s.hp * 0.12) + 30 * s.n;
  return (score(mine) + 1) / (score(theirs) + 1);
}

// 集火评分：越脆、越残、越近、越是 carry 越高分
function bestEnemyHero(u, radius) {
  let best = null, bs = -1e9;
  for (const h of S.heroes) {
    if (!h.alive || h.team === u.team || isHiddenFrom(h, u)) continue;
    const d = unitDistance(u, h);
    if (d > radius) continue;
    const hpR = h.hp / h.maxHp;
    let s = 70 - d * 2.2;
    s += (1 - hpR) * 90;                                   // 残血优先
    if (h.role === '射手' || h.role === '法师') s += T3.focusCarry; // 脆皮 carry
    if (h.role === '辅助') s -= 10;                         // 辅助价值略低
    if ((h.lastHitBy && h.lastHitBy.team === u.team)) s += 8; // 已被集火
    if (s > bs) { bs = s; best = h; }
  }
  return best;
}

// 撤向最近队友/基地
function retreatToAlly(u) {
  const ally = nearestAlly(u, 34);
  const b = basePos(u);
  u.aiTarget = null;
  u.dest = ally ? { x: ally.pos.x, z: ally.pos.z } : { x: b.x, z: b.z };
  u.aiState = 'retreat';
}

// 进攻执行：集火目标 + 走位（execMove 内含风筝/危险区/塔下规避）
function engage(u, target) {
  if (!target || !target.alive) return;
  u.aiTarget = target;
  u.dest = null;
  u.aiState = 'fight';
  tryCast(u, target);
  execMove(u);
}

// ---------- v3 主循环 ----------
// 局部前瞻战斗评估（教师）：用真实伤害/护甲/攻速把当前局部混战前推约 2 秒，估计我方换血优劣(0..1)
function forecastValue(u) {
  const R = 12, DT = 0.1, STEPS = 20;
  const P = [];
  for (const h of S.heroes) {
    if (!h.alive) continue;
    if (Math.abs(h.pos.x - u.pos.x) > R || Math.abs(h.pos.z - u.pos.z) > R) continue;
    P.push({ side: h.team === u.team ? 0 : 1, hp: h.hp, maxHp: h.maxHp, ad: h.ad || 60,
      aspd: h.atkSpeed || 1, armor: h.armor || 30, cd: 0.3, dead: false, x: h.pos.x, z: h.pos.z, tower: false });
  }
  if (!P.some((p) => p.side === 1)) return 0.5;
  for (const s of S.structures) {
    if (!s.alive || s.kind !== 'tower') continue;
    if (Math.abs(s.pos.x - u.pos.x) > R + 2 || Math.abs(s.pos.z - u.pos.z) > R + 2) continue;
    P.push({ side: s.team === u.team ? 0 : 1, hp: s.hp, maxHp: s.maxHp, ad: s.ad,
      aspd: s.atkSpeed || 0.95, armor: s.armor || 40, cd: 0.5, dead: false, x: s.pos.x, z: s.pos.z, tower: true });
  }
  const initAlly = P.filter((p) => p.side === 0 && !p.tower).reduce((s, p) => s + p.hp / p.maxHp, 0) || 1;
  for (let st = 0; st < STEPS; st++) {
    for (const a of P) {
      if (a.dead) continue;
      a.cd -= DT;
      if (a.cd > 0) continue;
      a.cd = 1 / Math.max(0.2, a.aspd);
      let tgt = null, bd = 1e9;
      for (const b of P) {
        if (b.dead || b.side === a.side) continue;
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (d < bd) { bd = d; tgt = b; }
      }
      if (!tgt) break;
      tgt.hp -= a.ad * 100 / (100 + tgt.armor * 1.55);
      if (tgt.hp <= 0) { tgt.hp = 0; tgt.dead = true; }
    }
  }
  const hpOf = (side) => P.filter((p) => p.side === side && !p.tower).reduce((s, p) => s + p.hp / p.maxHp, 0);
  const deadOf = (side) => P.filter((p) => p.side === side && !p.tower && p.dead).length;
  const val = (hpOf(0) - hpOf(1)) / initAlly + 0.6 * (deadOf(1) - deadOf(0));
  return 1 / (1 + Math.exp(-val * 1.5));
}

function updateHeroAIv3(u, dt) {
  if (!u.alive || u.isPlayer) return;
  u.aiCastCd = Math.max(0, (u.aiCastCd || 0) - dt);
  u.kiteDir = null;
  // 动态难度强度（真实游戏由 main.js 计算；训练/无头仿真为 null → 1，保持纯参数强度）
  const I = S.aiDDA ? (S.aiDDA[u.team] || 1) : 1;
  const per = u.aiPersona; // 趣味人格 {aggr,risk}，真实游戏开局生成；仿真为 undefined

  // 回城中
  if (u.aiRecall) { tickRecallAI(u, dt); return; }

  const myHp = u.hp / u.maxHp;
  const b = basePos(u);
  const atBase = Math.hypot(u.pos.x - b.x, u.pos.z - b.z) < 11;

  // 1) 低血且安全 → 回城
  if (!atBase && myHp < T3.recallHp
    && heroEnemiesNear(u.pos, u.team, T3.recallGuard).length === 0) {
    startRecallAI(u);
    return;
  }

  // 2) 撤退状态维持
  if (u.aiState === 'retreat') {
    if (myHp > 0.9 || (atBase && myHp > 0.72)) u.aiState = 'lane';
    else if (!atBase) { retreat(u); execMove(u); return; }
    else { u.aiTarget = null; u.dest = null; return; }
  }

  // 3) 低血 + 附近有敌 → 撤退
  const enemyHeroes = heroEnemiesNear(u.pos, u.team, T3.fightRange);
  if (myHp < tv(u, 'retreatHp') && enemyHeroes.length > 0) {
    retreat(u); execMove(u); return;
  }

  // 4) 泉水补给
  if (atBase) {
    if (myHp > 0.9) u.aiState = 'lane';
    else { u.dest = null; u.aiTarget = null; u._moveSpeed = 0; return; }
  }

  // 5) 决策节流（节流期间仍可施法/走位，保持手速）
  u.aiTimer -= dt;
  if (u.aiTimer > 0) {
    if (u.aiTarget && u.aiTarget.alive) tryCast(u, u.aiTarget);
    execMove(u);
    return;
  }
  u.aiTimer = (T3.thinkMin + rnd() * T3.thinkVar) / Math.max(0.6, I);

  const ratio = localPowerRatio(u, T3.fightRange);
  const ranged = (u.range || 0) > 4;
  // 交战半径收敛到「射程附近」，避免跨图深追导致放弃推塔
  const engageR = Math.max((u.range || 0) + 3, 7);
  // 强度/人格调节：I>1 更激进更果断，I<1 更保守
  const agg = I * (per ? per.aggr : 1);
  const outnumRatio = tv(u, 'outnumRatio') / Math.max(0.7, agg);
  const advRatio = tv(u, 'advRatio') / Math.max(0.7, agg);
  const engageHp = tv(u, 'engageHp') / Math.max(0.7, agg);

  // 6) 被攻击优先应对
  if (u.lastHitBy && u.lastHitT > 0 && u.lastHitBy.alive
    && unitDistance(u, u.lastHitBy) < u.range + 3.5 && !isHiddenFrom(u.lastHitBy, u)) {
    if (ratio >= outnumRatio || myHp > 0.62 || u.lastHitBy.hp / u.lastHitBy.maxHp < 0.3) {
      engage(u, u.lastHitBy);
    } else {
      retreatToAlly(u);
      tryCast(u, u.lastHitBy);
    }
    return;
  }

  // 6.5) 已抵敌塔且（有兵线扛塔 / 塔残 / 自身够肉）→ 优先拆塔，不被敌英雄拉走
  const twIn = enemyTowerInRangeOf(u);
  if (twIn && (towerHasMinionCover(u, twIn) || twIn.hp / twIn.maxHp < 0.35
    || (myHp > 0.5 && u.role === '坦克'))) {
    u.aiTarget = twIn; u.dest = null; u.aiState = 'siege';
    tryCast(u, twIn);
    execMove(u);
    return;
  }

  // 7) 射程附近有敌方英雄 → 就地集火（不跨图深追，保证持续推塔）
  // 趣味「犹豫/失误」：仅在动态难度开启时生效，制造人类般波动、给玩家空间
  const lapse = !!S.aiDDA && rnd() < 0.07 * (per ? per.risk : 0.5) * (1.4 - Math.min(1.3, I));
  const engageHeroes = heroEnemiesNear(u.pos, u.team, engageR);
  if (!lapse && engageHeroes.length) {
    const focus = bestEnemyHero(u, engageR);
    // 打分器辅助：领先更敢开团、落后更谨慎（A/B 开关 T3.useWPEngage）
    let wpBias = 0;
    if (T3.useWPEngage) wpBias = (teamWinProb(u.team) - 0.5) * (T3.wpEngageK || 1.2);
    else if (T3.useLocalModel) wpBias = (localValue(u) - 0.5) * (T3.localK || 1.2);
    else if (T3.useForecast) wpBias = (forecastValue(u) - 0.5) * (T3.forecastK || 1.2);
    const outnumbered = ratio < (outnumRatio + Math.max(0, -wpBias));
    const favorable = ratio >= (advRatio - wpBias);
    const canKill = focus && focus.hp / focus.maxHp < 0.32 && myHp > engageHp;

    // 可斩杀：果断追击（execMove 会自动规避塔与危险区）
    if (canKill && !outnumbered) { engage(u, focus); return; }

    // 有利或血量健康且非明显劣势：开团集火
    if (!outnumbered && (favorable || myHp > 0.62)) { engage(u, focus); return; }

    // 劣势：远程血够则边退边消耗，近战则撤回队友/塔下
    if (ranged && myHp > tv(u, 'pokeHp') && !outnumbered && focus) {
      u.aiTarget = focus; u.dest = null; u.aiState = 'poke';
      tryCast(u, focus);
      execMove(u);
      return;
    }
    retreatToAlly(u);
    if (focus) tryCast(u, focus);
    return;
  }

  // 7.5) 敌方水晶破盾 → 全队直扑收尾（把「破一路」转化为胜利）
  const ec = S.structures.find((s) => s.kind === 'crystal' && s.team !== u.team && s.alive);
  if (ec && !ec.shielded) {
    const dc = unitDistance(u, ec);
    if (dc <= u.range + ec.radius + 0.4) {
      u.aiTarget = ec; u.dest = null; u.aiState = 'siege';
      tryCast(u, ec);
      execMove(u);
      return;
    }
    if (myHp > 0.35 || dc < 26) {
      u.aiTarget = null; u.dest = { x: ec.pos.x, z: ec.pos.z }; u.aiState = 'siege';
      execMove(u);
      return;
    }
  }

  // 8) 宏观：辅助跟团、打野清野抓人、其余随兵推塔/守本路/收尾
  if (u.role === '辅助') supportLogic(u);
  else if (u.role === '刺客' || u.lane === 'jungle') jungleLogic(u);
  else if (!laneAdvance(u)) laneLogic(u); // 本路无兵可推时退回 v1 兜底

  execMove(u);
}
