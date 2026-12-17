import * as THREE from 'three';
import { S, rnd } from './state.js';
import { HEROES, MAP, TEAM_COLOR, lanePathFor, towersFor, ITEM_BUILDS, buildKeyFor } from './data.js';
import { makeHeroModel, makeMinionModel, makeTowerModel, makeCrystalModel, makeMonsterModel, updateModelVisual } from './models.js';
import { attackAnimDuration } from './heroArt.js';
import { inBush } from './world.js';
import {
  spawnParticles, ringPulse, addSlash, addText, spawnLightPillar, fxExplosion, fxHit, fxLevelUp, groundCrack, addBeam,
} from './fx.js';
import { SFX } from './audio.js';

let uid = 1;
const XP_NEED = [0, 180, 420, 700, 1020, 1380, 1780, 2220, 2700, 3220, 3780, 4380, 5020, 5700, 6420];
const BOUND = 49.5;

export const yawTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
export const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const unitDistance = (a, b) => Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);

function baseOf(team) {
  const b = team === 0 ? MAP.blueBase : MAP.redBase;
  return new THREE.Vector3(b.x, 0, b.z);
}

function spawnSlot(team, i) {
  const b = baseOf(team);
  const facing = team === 0 ? -Math.PI / 4 : Math.PI * 3 / 4;
  const a = facing + (i - 2) * 0.24;
  const r = 8.4 + (i % 2) * 1.4;
  return new THREE.Vector3(b.x + Math.cos(a) * r, 0, b.z + Math.sin(a) * r);
}

// ---------------- 生成 ----------------
export function spawnHero(def, team, isPlayer, laneId) {
  const model = makeHeroModel(def);
  const idx = S.heroes.filter((h) => h.team === team).length;
  const pos = spawnSlot(team, idx);
  model.group.position.copy(pos);
  model.group.rotation.y = team === 0 ? 0.6 : Math.PI + 0.6;
  model.ring.material.color.setHex(isPlayer ? 0xffd27a : TEAM_COLOR[team]);
  model.runeRing.material.color.setHex(isPlayer ? 0xffe6a8 : 0xffffff);
  if (isPlayer) { model.ring.scale.setScalar(1.2); model.runeRing.scale.setScalar(1.2); }
  S.scene.add(model.group);

  const u = {
    id: uid++, team, kind: 'hero', def, name: def.name, role: def.role,
    pos, homePos: pos.clone(), model, lane: laneId,
    radius: 1.0, height: 2.5, alive: true, level: 1, xp: 0,
    maxHp: def.stats.hp, hp: def.stats.hp, maxMp: def.stats.mp, mp: def.stats.mp,
    ad: def.stats.ad, armor: def.stats.armor, speed: def.stats.speed,
    range: def.stats.range, atkSpeed: def.stats.atk,
    atkTimer: 0, skillCds: [0, 0, 0, 0], buffs: [], shield: 0, shieldT: 0,
    slowPct: 0, slowT: 0, stunT: 0, stealthT: 0,
    anim: {
      t: rnd() * 5, run: 0, atk: 0, atkMax: 0.42, cast: 0, castMax: 0.55, castSkill: 0,
      dead: 0, hitT: 0, hitMax: 0.24, hitDir: 0, spawnT: 1, combo: 0, dashT: 0,
      _deathFx: null, _spawnFx: false,
    },
    isPlayer: !!isPlayer, atBase: true, recallT: 0,
    aiState: 'lane', aiTimer: 0, aiTarget: null, aiCastCd: 0, dest: null,
    respawnT: 0, deadT: 0, kills: 0, deaths: 0, assists: 0,
    gold: 300, items: [], buildKey: buildKeyFor(def.role),
    killStreak: 0, multiKill: 0, lastKillAt: -99, dmgLog: null,
    path: null, pathIndex: 0, inBush: false, hidden: false, _moveSpeed: 0,
    lastHitBy: null, lastHitT: 0, towerAggro: 0, castGlow: 0,
    facing: 0,
  };
  model.group.scale.setScalar((model.baseScale || 1) * 0.15);
  u.anim.spawnT = 0;
  S.units.push(u);
  S.heroes.push(u);
  spawnLightPillar(pos, isPlayer ? 0xffe6a8 : TEAM_COLOR[team], 8, 0.9);
  return u;
}

export function spawnMinion(team, laneId, type = 'melee', wave = 0) {
  const path = lanePathFor(team, laneId);
  const start = path[0];
  const model = makeMinionModel(team, type);
  const jitter = (rnd() - 0.5) * 3.2;
  const pos = new THREE.Vector3(start.x + jitter, 0, start.z + jitter);
  model.group.position.copy(pos);
  S.scene.add(model.group);
  const hpBase = type === 'melee' ? 430 : type === 'ranged' ? 330 : 980;
  const dmgBase = type === 'melee' ? 26 : type === 'ranged' ? 34 : 52;
  const u = {
    id: uid++, team, kind: 'minion', type, lane: laneId, wave, pos, model,
    radius: type === 'siege' ? 0.9 : 0.55, height: 1.7,
    alive: true, hp: hpBase + wave * 48, maxHp: hpBase + wave * 48,
    armor: type === 'siege' ? 26 : 8, ad: dmgBase + wave * 4.0,
    speed: type === 'siege' ? 3.5 : 5.2, range: type === 'melee' ? 1.9 : type === 'siege' ? 7 : 6,
    atkSpeed: type === 'siege' ? 1.5 : 1.1, atkTimer: rnd() * 0.5,
    buffs: [], shield: 0, shieldT: 0, slowPct: 0, slowT: 0, stunT: 0,
    anim: { t: rnd() * 9, run: 0, atk: 0, cast: 0, dead: 0, hitT: 0 },
    path, pathIndex: 1, aiTarget: null, _moveSpeed: 0, deadT: 0,
    inBush: false, hidden: false, lastHitBy: null,
  };
  S.units.push(u);
  S.minions.push(u);
  return u;
}

export function spawnTower(team, laneId, tier, x, z) {
  const model = makeTowerModel(team, tier);
  const pos = new THREE.Vector3(x, 0, z);
  model.group.position.copy(pos);
  S.scene.add(model.group);
  const u = {
    id: uid++, team, kind: 'tower', lane: laneId, tier, pos, model,
    radius: 2.3, height: 9, alive: true,
    hp: 2700, maxHp: 2700, armor: 36, ad: 190, range: 10.5, atkSpeed: 0.95,
    atkTimer: 0, buffs: [], shield: 0, stunT: 0, anim: { t: rnd() * 6, dead: 0 },
    aiTarget: null, deadT: 0, _moveSpeed: 0,
  };
  S.units.push(u);
  S.structures.push(u);
  return u;
}

export function spawnCrystal(team) {
  const model = makeCrystalModel(team);
  const b = baseOf(team);
  const pos = new THREE.Vector3(b.x, 0, b.z);
  model.group.position.copy(pos);
  S.scene.add(model.group);
  const u = {
    id: uid++, team, kind: 'crystal', pos, model,
    radius: 3.4, height: 7, alive: true,
    hp: 3600, maxHp: 3600, armor: 22, ad: 170, range: 8.5, atkSpeed: 0.9,
    atkTimer: 0, buffs: [], shield: 0, stunT: 0, anim: { t: 0, dead: 0 },
    aiTarget: null, deadT: 0, shielded: true, _moveSpeed: 0,
  };
  S.units.push(u);
  S.structures.push(u);
  return u;
}

export function spawnCamp(camp, count) {
  camp.aliveCount = count;
  camp.respawnT = 0;
  for (let i = 0; i < count; i++) {
    const model = makeMonsterModel(camp.kind);
    const a = (i / Math.max(1, count)) * Math.PI * 2;
    const pos = new THREE.Vector3(camp.x + Math.cos(a) * 1.8, 0, camp.z + Math.sin(a) * 1.8);
    model.group.position.copy(pos);
    S.scene.add(model.group);
    const hp = camp.kind === 'golem' ? 1500 : camp.kind === 'boar' ? 1250 : 900;
    const u = {
      id: uid++, team: 2, kind: 'monster', campId: camp.id, pos, model,
      radius: camp.kind === 'golem' ? 1.3 : 1.0, height: 2.4, alive: true,
      hp, maxHp: hp, armor: 25, ad: 65, range: 3.2, atkSpeed: 0.8, atkTimer: 0,
      speed: 4.6, buffs: [], shield: 0, stunT: 0, anim: { t: rnd() * 6, dead: 0, run: 0, atk: 0 },
      homePos: pos.clone(), aiTarget: null, deadT: 0, leash: 9, _moveSpeed: 0,
      buff: camp.buff, camp,
    };
    S.units.push(u);
    S.neutrals.push(u);
  }
}

export function spawnBoss() {
  if (S.bossSpawned) return null;
  S.bossSpawned = true;
  const model = makeMonsterModel('boss');
  const pos = new THREE.Vector3(0, 0, 0);
  model.group.position.copy(pos);
  S.scene.add(model.group);
  const u = {
    id: uid++, team: 2, kind: 'boss', pos, model,
    radius: 2.6, height: 6, alive: true,
    hp: MAP.boss.hp, maxHp: MAP.boss.hp, armor: 40, ad: 130, range: 4.6,
    atkSpeed: 0.7, atkTimer: 0, speed: 2.4, buffs: [], shield: 0, stunT: 0,
    anim: { t: 0, dead: 0, run: 0, atk: 0 }, homePos: pos.clone(),
    aiTarget: null, deadT: 0, leash: 14, _moveSpeed: 0, buff: 'boss', isBoss: true,
  };
  S.units.push(u);
  S.neutrals.push(u);
  S.boss = u;
  S.hud.announce && S.hud.announce('河道之灵 · 暴君降临', 2400);
  ringPulse(pos, { color: 0xffb060, radius: 12, duration: 1.6, opacity: 0.9 });
  spawnParticles(pos, { count: 60, color: 0xffb060, speed: 12, lifeTime: 1.2, size: 0.7, yOff: 0.4, gravity: -4 });
  return u;
}

// ---------------- Buff / 治疗 ----------------
export function addBuff(u, buff) {
  u.buffs = u.buffs.filter((b) => b.kind !== buff.kind);
  u.buffs.push({ t: buff.t, kind: buff.kind, value: buff.value });
  if (buff.kind === 'shield') {
    u.shield = Math.max(u.shield, buff.value);
    u.shieldT = Math.max(u.shieldT, buff.t);
  }
}

export function isStunned(u) {
  return (u.stunT || 0) > 0;
}

export function hasBuff(u, kind) {
  return u.buffs.some((b) => b.kind === kind);
}

export function moveSpeedOf(u) {
  const haste = u.buffs.find((b) => b.kind === 'haste');
  const slow = Math.min(0.75, u.slowPct || 0);
  return (u.speed || 5) * (1 + (haste ? haste.value : 0)) * (1 - slow);
}

// 攻速：基础攻速 × (1 + aspd buff)，修复攻速增益技能不生效的问题
export function attackSpeedOf(u) {
  const aspd = u.buffs && u.buffs.find((b) => b.kind === 'aspd');
  return Math.max(0.2, (u.atkSpeed || 1) * (1 + (aspd ? aspd.value : 0)));
}

export function attackDamage(u) {
  const b = u.buffs.find((x) => x.kind === 'atk');
  return (u.ad || 0) * (1 + (b ? b.value : 0));
}

export function healUnit(u, amount, source) {
  if (!u.alive) return;
  u.hp = Math.min(u.maxHp, u.hp + amount);
  addText(u.pos, `+${Math.round(amount)}`, '#8fffc0', { yOff: 2.2, size: 0.95 });
  spawnParticles(u.pos, { count: 8, color: 0x8fffc0, speed: 2.4, lifeTime: 0.8, size: 0.35, yOff: 0.8, gravity: 2 });
}

// ---------------- 伤害 ----------------
export function damage(target, amount, source, opts = {}) {
  if (!target || !target.alive) return 0;
  if (target.kind === 'crystal' && target.shielded) {
    if (!opts.silent) addText(target.pos, '水晶护盾', '#bfe8ff', { yOff: 5.5, size: 1.1 });
    ringPulse(target.pos, { color: 0xbfe8ff, radius: 6, duration: 0.4, opacity: 0.6 });
    return 0;
  }
  const armor = target.armor || 0;
  let dmg = amount * 100 / (100 + armor * 1.55);
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, dmg);
    target.shield -= absorbed;
    dmg -= absorbed;
    ringPulse(target.pos, { color: 0xcfe8ff, radius: 2.2, duration: 0.3, opacity: 0.5, y: 1.2 });
    if (dmg <= 0.5) return 0;
  }
  target.hp -= dmg;
  if (target.anim) {
    target.anim.hitMax = 0.24;
    target.anim.hitT = 0.24;
    if (source && source.pos) {
      target.anim.hitDir = Math.atan2(source.pos.x - target.pos.x, source.pos.z - target.pos.z) - (target.facing || 0);
    }
  }
  if (target.kind === 'hero' || target.kind === 'boss' || target.kind === 'tower') {
    if (!opts.silent) {
      const crit = dmg > 260;
      addText(target.pos, `${Math.round(dmg)}`, crit ? '#ffd27a' : '#ffffff', {
        yOff: target.kind === 'tower' ? 7.5 : 2.4, size: crit ? 1.15 : 0.9, life: 0.8,
      });
      fxHit(target.pos, source && source.isPlayer ? 0xffd27a : 0xff9a6a, crit);
    }
  }
  if (source && source.kind === 'hero') {
    target.lastHitBy = source;
    target.lastHitT = 6;
    // 记录伤害来源，供击杀助攻判定
    if (target.kind === 'hero' && source.team !== target.team) {
      if (!target.dmgLog) target.dmgLog = [];
      target.dmgLog.push({ u: source, t: S.time });
      if (target.dmgLog.length > 48) target.dmgLog.shift();
    }
    if (target.kind === 'hero' && source.team !== target.team) {
      // 塔下仇恨
      for (const t of S.structures) {
        if (t.kind === 'tower' && t.team === target.team && t.alive && unitDistance(t, target) < t.range) {
          t.aiTarget = source; t.atkTimer = Math.min(t.atkTimer, 0.2);
        }
      }
    }
  }
  if (target.hp <= 0) killUnit(target, source);
  else if (!opts.silent) SFX.hit();
  return dmg;
}

function awardXp(u, amount, source) {
  if (!u || u.kind !== 'hero' || !u.alive) return;
  u.xp += amount;
  while (u.level < 15 && u.xp >= XP_NEED[u.level]) {
    u.xp -= XP_NEED[u.level];
    levelUp(u);
  }
}

export function levelUp(u) {
  u.level++;
  const L = u.level - 1;
  const def = u.def;
  const oldMax = u.maxHp;
  u.maxHp = Math.round(def.stats.hp + L * 190);
  u.maxMp = Math.round(def.stats.mp + L * 30);
  u.ad = Math.round(def.stats.ad + L * 9);
  u.armor = Math.round(def.stats.armor + L * 3.2);
  u.hp += u.maxHp - oldMax;
  u.mp = Math.min(u.maxMp, u.mp + 80);
  u.hp = Math.round(u.hp);
  fxLevelUp(u.pos, u.isPlayer ? 0xffe6a8 : TEAM_COLOR[u.team]);
  if (u.isPlayer) SFX.levelUp();
}

function spreadXp(pos, team, amount) {
  for (const h of S.heroes) {
    if (!h.alive || h.team !== team) continue;
    const d = Math.hypot(h.pos.x - pos.x, h.pos.z - pos.z);
    if (d < 15) awardXp(h, amount * (d < 8 ? 1 : 0.6), null);
  }
}

// 一血 / 多杀 / 连杀播报（王者式击杀体验）
function announceKillStreak(killer, victim) {
  if (!S.hud.announce) return;
  if (!S.firstBlood) {
    S.firstBlood = true;
    S.hud.announce(`${killer.name} 拿下第一滴血！`, 2200);
    return;
  }
  const now = S.time;
  killer.killStreak = (killer.killStreak || 0) + 1;
  killer.multiKill = (now - (killer.lastKillAt ?? -99) <= 10) ? (killer.multiKill || 0) + 1 : 1;
  killer.lastKillAt = now;
  const mk = ['', '', `${killer.name} 双杀！`, `${killer.name} 三杀！`, `${killer.name} 四杀！`, `${killer.name} 五杀！`][killer.multiKill];
  if (mk) { S.hud.announce(mk, 2000); return; }
  if (killer.killStreak === 3) S.hud.announce(`${killer.name} 杀神降临！`, 2000);
  else if (killer.killStreak === 5) S.hud.announce(`${killer.name} 超神！`, 2200);
  else if (killer.killStreak === 7) S.hud.announce(`${killer.name} 天下无双！`, 2200);
}

function killUnit(target, source) {
  if (!target.alive) return;
  target.alive = false;
  target.deadT = 0;
  target.anim && (target.anim.dead = 0);
  if (target.anim) { target.anim._deathFx = null; target.anim.hitT = 0; }
  const pos = target.pos;

  if (target.kind === 'hero') {
    target.deaths++;
    target.respawnT = 9 + target.level * 1.4;
    S.kills[1 - target.team]++;
    if (source && source.kind === 'hero') {
      source.kills++;
      awardXp(source, 220, source);
      source.gold += 200 + target.level * 12;
      S.hud.addFeed && S.hud.addFeed(source, target);
      announceKillStreak(source, target);
    } else if (source) {
      const killerName = source.kind === 'tower' ? '防御塔'
        : source.kind === 'crystal' ? '水晶'
          : source.kind === 'boss' ? '暴君'
            : source.kind === 'monster' ? '野怪' : '小兵';
      S.hud.addFeed && S.hud.addFeed({ def: { name: killerName } }, target);
    }
    // 助攻：10 秒内对该英雄造成过伤害的敌方英雄（不含击杀者）
    if (target.dmgLog && target.dmgLog.length) {
      const seen = new Set();
      for (const e of target.dmgLog) {
        if (S.time - e.t > 10) continue;
        if (!e.u.alive || e.u === source || seen.has(e.u.id)) continue;
        seen.add(e.u.id);
        e.u.assists++;
        e.u.gold += 60;
      }
    }
    target.dmgLog = null;
    if ((target.killStreak || 0) >= 3) {
      S.hud.announce && S.hud.announce(`${(source && source.name) || '防御塔'} 终结了 ${target.name} 的连杀`, 2000);
    }
    target.killStreak = 0;
    target.multiKill = 0;
    spreadXp(pos, 1 - target.team, 260);
    fxExplosion(pos, TEAM_COLOR[target.team], 4, 1.1);
    ringPulse(pos, { color: 0xffffff, radius: 5, duration: 0.8, opacity: 0.6 });
    SFX.death();
    if (target.isPlayer) S.hud.onPlayerDeath && S.hud.onPlayerDeath();
    if (target === S.player) S.shake = Math.max(S.shake, 0.6);
  } else if (target.kind === 'minion') {
    spreadXp(pos, 1 - target.team, 55);
    spawnParticles(pos, { count: 10, color: TEAM_COLOR[target.team], speed: 3, lifeTime: 0.5, size: 0.4, yOff: 0.8, gravity: -5 });
    if (source && source.kind === 'hero') {
      awardXp(source, 8);
      source.gold += 40 + Math.min(40, (target.wave || 0) * 2);
    }
  } else if (target.kind === 'tower') {
    S.towersDown[target.team]++;
    S.hud.announce && S.hud.announce(`${target.team === 0 ? '蓝方' : '红方'} ${MAP.lanes.find((l) => l.id === target.lane)?.name || ''}防御塔被摧毁`, 2000);
    fxExplosion(pos, TEAM_COLOR[target.team], 9, 2.2);
    groundCrack(pos, 0xffc27a, 8, 3);
    SFX.towerDown();
    S.shake = Math.max(S.shake, 0.5);
    spreadXp(pos, 1 - target.team, 320);
    if (source && source.kind === 'hero') source.gold += 150;
    for (const h of S.heroes) if (h.team !== target.team) h.gold += 75;
    updateCrystalShields();
    if (source && source.kind === 'hero' && source.isPlayer) addText(pos, '防御塔已摧毁', '#ffd27a', { yOff: 7, size: 1.2, life: 1.6 });
  } else if (target.kind === 'crystal') {
    fxExplosion(pos, TEAM_COLOR[target.team], 16, 3);
    S.over = true;
    S.hud.showResult && S.hud.showResult(target.team !== 0 ? 'victory' : 'defeat');
    SFX[target.team !== 0 ? 'win' : 'lose']();
    S.shake = 1.2;
  } else if (target.kind === 'monster' || target.kind === 'boss') {
    if (target.camp) {
      target.camp.aliveCount = (target.camp.aliveCount || target.camp.count) - 1;
      if (target.camp.aliveCount <= 0) target.camp.respawnT = 75;
    }
    if (source && source.kind === 'hero') spreadXp(pos, source.team, target.isBoss ? 420 : 150);
    if (source && source.kind === 'hero') {
      source.gold += target.isBoss ? 200 : 80;
      const buffMap = { atk: { kind: 'atk', value: 0.18, t: 70 }, shield: { kind: 'shield', value: 420, t: 70 }, haste: { kind: 'haste', value: 0.22, t: 70 } };
      const b = buffMap[target.buff];
      if (b) {
        addBuff(source, b);
        addText(source.pos, target.isBoss ? '暴君之力' : '野区祝福', '#ffd27a', { yOff: 3, size: 1.1, life: 1.4 });
      }
      if (target.isBoss) {
        for (const h of S.heroes) if (h.team === source.team) { addBuff(h, { kind: 'atk', value: 0.2, t: 90 }); h.gold += 50; }
        S.hud.announce && S.hud.announce(`${source.team === 0 ? '蓝方' : '红方'}击杀暴君，全队获得强化`, 2600);
        S.boss = null;
      }
    }
    fxExplosion(pos, target.isBoss ? 0xffb060 : 0xffd27a, target.isBoss ? 10 : 3, 1.2);
  }
}

export function updateCrystalShields() {
  for (const team of [0, 1]) {
    const cr = S.structures.find((s) => s.kind === 'crystal' && s.team === team);
    if (!cr) continue;
    let open = false;
    for (const lane of MAP.lanes) {
      const towers = towersFor(team, lane.id);
      const down = towers.every((tw) => {
        const inst = S.structures.find((s) => s.kind === 'tower' && s.team === team && s.lane === lane.id
          && Math.abs(s.pos.x - tw.x) < 0.5 && Math.abs(s.pos.z - tw.z) < 0.5);
        return inst && !inst.alive;
      });
      if (down) open = true;
    }
    const was = cr.shielded;
    cr.shielded = !open;
    if (was && !cr.shielded) {
      S.hud.announce && S.hud.announce(`${team === 0 ? '蓝方' : '红方'}水晶护盾消失`, 2200);
      ringPulse(cr.pos, { color: 0xbfe8ff, radius: 14, duration: 1.4, opacity: 0.8 });
      addText(cr.pos, '护盾破碎', '#bfe8ff', { yOff: 7, size: 1.4, life: 2 });
    }
  }
}

// ---------------- 索敌 ----------------
// 草丛蹲伏或隐身中的单位对 viewer 不可见（贴脸 3.6 内可见）
export function isHiddenFrom(u, viewer) {
  if (!u.alive) return false;
  const stealthed = (u.stealthT || 0) > 0;
  if (!u.inBush && !stealthed) return false;
  if (viewer && Math.hypot(viewer.pos.x - u.pos.x, viewer.pos.z - u.pos.z) < 3.6) return false;
  return true;
}

export function nearestEnemy(u, range = 999, opts = {}) {
  let best = null, bestD = range;
  for (const o of S.units) {
    if (!o.alive || o.team === u.team) continue;
    if (o.team === 2 && !opts.neutral) continue;
    if (u.team === 2 && o.team === 2) continue;
    if (isHiddenFrom(o, u)) continue;
    const d = unitDistance(u, o) - o.radius;
    if (d < bestD) { bestD = d; best = o; }
  }
  return best;
}

export function nearestAlly(u, range = 999) {
  let best = null, bestD = range;
  for (const o of S.units) {
    if (!o.alive || o.team !== u.team || o === u || o.kind !== 'hero') continue;
    const d = unitDistance(u, o);
    if (d < bestD) { bestD = d; best = o; }
  }
  return best;
}

export function enemiesInRadius(pos, team, radius) {
  const list = [];
  for (const o of S.units) {
    if (!o.alive || o.team === team || o.team === 2) continue;
    if (Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) - o.radius <= radius) list.push(o);
  }
  return list;
}

export function faceTo(u, target) {
  u.facing = yawTo(u.pos, target);
  if (u.model) u.model.group.rotation.y = u.facing;
}

// ---------------- 普攻 ----------------
function makeProjectileMesh(color, size, type) {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(size, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  g.add(core);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(size * 2.4, 10, 8), new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  g.add(glow);
  if (type === 'arrow') {
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(size * 0.6, size * 0.1, 1.4, 5), new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    tail.rotation.x = Math.PI / 2;
    tail.position.z = -0.6;
    g.add(tail);
  }
  return g;
}

export function fireProjectile(u, target, dmg, color, opts = {}) {
  const speed = opts.speed || 26;
  const size = opts.size || 0.16;
  const type = opts.type || 'orb';
  const mesh = makeProjectileMesh(color, size, type);
  const origin = new THREE.Vector3(u.pos.x, (u.kind === 'tower' ? 7 : 1.4), u.pos.z);
  mesh.position.copy(origin);
  S.scene.add(mesh);
  S.projectiles.push({
    mesh, pos: origin, target, source: u, team: u.team,
    dmg, speed, life: 3.5, color, trail: !!opts.trail, radius: opts.radius || 0,
    aoe: opts.aoe || 0, hitFx: opts.hitFx, targetPos: target ? target.pos.clone() : null,
  });
}

export function attackTarget(u, target, opts = {}) {
  if (!u.alive || !target || !target.alive) return false;
  if (u.atkTimer > 0 || isStunned(u)) return false;
  const d = unitDistance(u, target);
  if (d > (u.range || 2) + target.radius + 0.4) return false;
  u.atkTimer = 1 / attackSpeedOf(u);
  if (u.anim) {
    const dur = u.kind === 'hero' ? attackAnimDuration(u) : 0.42;
    u.anim.atk = dur;
    u.anim.atkMax = dur;
    u.anim.combo = ((u.anim.combo || 0) + 1) % 6;
  }
  faceTo(u, target.pos);
  const dmg = attackDamage(u);
  const color = u.kind === 'hero' ? (u.def?.accent || 0xffffff) : u.team === 0 ? 0x7fc4ff : 0xff8a6a;
  const ranged = (u.range || 0) > 4 || u.kind === 'tower' || u.kind === 'crystal';

  if (!ranged) {
    addSlash(u.pos, u.facing, color, { radius: u.range > 2.4 ? 3.2 : 2.4 });
    damage(target, dmg, u);
    if (u.anim) u.anim.hitT = 0;
  } else {
    fireProjectile(u, target, dmg, color, {
      speed: u.kind === 'tower' ? 24 : u.kind === 'crystal' ? 26 : 32,
      size: u.kind === 'tower' ? 0.3 : 0.16,
      type: u.kind === 'hero' && (u.def.weapon === 'bow' || u.def.weapon === 'crossbow') ? 'arrow' : 'orb',
      trail: u.kind === 'hero',
    });
    SFX.cast && u.kind === 'hero' && rnd() < 0.4 && SFX.cast('magic');
  }
  return true;
}

// ---------------- 更新 ----------------
export function updateProjectiles(dt) {
  for (let i = S.projectiles.length - 1; i >= 0; i--) {
    const p = S.projectiles[i];
    p.life -= dt;
    if (p.life <= 0) {
      S.scene.remove(p.mesh);
      S.projectiles.splice(i, 1);
      continue;
    }
    let tx, ty, tz;
    if (p.target && p.target.alive) {
      p.targetPos.set(p.target.pos.x, p.target.kind === 'tower' ? 6.2 : 1.3, p.target.pos.z);
      tx = p.target.pos.x; ty = p.target.kind === 'tower' ? 6.2 : 1.3; tz = p.target.pos.z;
    } else {
      if (!p.targetPos) { S.scene.remove(p.mesh); S.projectiles.splice(i, 1); continue; }
      tx = p.targetPos.x; ty = 1.0; tz = p.targetPos.z;
    }
    const dx = tx - p.pos.x, dy = ty - p.pos.y, dz = tz - p.pos.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.6) {
      const t = p.target && p.target.alive ? p.target : null;
      if (t) damage(t, p.dmg, p.source);
      const hp = new THREE.Vector3(tx, 1.0, tz);
      if (p.trail) fxExplosion(hp, p.color, 1.6, 0.4);
      else spawnParticles(hp, { count: 6, color: p.color, speed: 3, lifeTime: 0.3, size: 0.3, yOff: 0, gravity: -3 });
      S.scene.remove(p.mesh);
      S.projectiles.splice(i, 1);
      continue;
    }
    const step = Math.min(len, p.speed * dt);
    p.pos.x += (dx / len) * step;
    p.pos.y += (dy / len) * step;
    p.pos.z += (dz / len) * step;
    p.mesh.position.copy(p.pos);
    if (p.trail && rnd() < 0.9) {
      spawnParticles(p.pos, { count: 1, color: p.color, speed: 0.6, lifeTime: 0.28, size: 0.22, yOff: 0, gravity: 0, spread: 0.1 });
    }
  }
}

function updateHeroTimers(u, dt) {
  u.stunT = Math.max(0, u.stunT - dt);
  u.slowT = Math.max(0, u.slowT - dt);
  if (u.slowT <= 0) u.slowPct = 0;
  u.stealthT = Math.max(0, u.stealthT - dt);
  u.shieldT = Math.max(0, u.shieldT - dt);
  if (u.shieldT <= 0) u.shield = 0;
  for (let i = 0; i < 4; i++) u.skillCds[i] = Math.max(0, u.skillCds[i] - dt);
  u.atkTimer = Math.max(0, u.atkTimer - dt);
  u.recallT = Math.max(0, (u.recallT || 0) - dt);
  u.lastHitT = Math.max(0, (u.lastHitT || 0) - dt);

  const atBase = Math.hypot(u.pos.x - u.homePos.x, u.pos.z - u.homePos.z) < 10;
  u.atBase = atBase;
  const regen = atBase ? 0.09 : 0.012;
  u.hp = Math.min(u.maxHp, u.hp + u.maxHp * regen * dt);
  u.mp = Math.min(u.maxMp, u.mp + u.maxMp * (atBase ? 0.16 : 0.022) * dt);

  for (let i = u.buffs.length - 1; i >= 0; i--) {
    u.buffs[i].t -= dt;
    if (u.buffs[i].t <= 0) u.buffs.splice(i, 1);
  }

  // 经济：被动金币 + 自动出装（王者式六神装成长）
  u.gold += 2.4 * dt;
  autoBuyItems(u);
}

function autoBuyItems(u) {
  const build = ITEM_BUILDS[u.buildKey] || ITEM_BUILDS['物理'];
  while (u.items.length < build.length) {
    const it = build[u.items.length];
    if ((u.gold || 0) < it.cost) break;
    u.gold -= it.cost;
    u.items.push(it.name);
    if (it.ad) u.ad += it.ad;
    if (it.armor) u.armor += it.armor;
    if (it.speed) u.speed += it.speed;
    if (it.hp) { u.maxHp += it.hp; u.hp += it.hp; }
    if (u.isPlayer) {
      addText(u.pos, it.name, '#ffd27a', { yOff: 3.2, size: 0.9, life: 1.4 });
      SFX.purchase && SFX.purchase();
    }
  }
}

function updateNeutralsTimers(u, dt) {
  u.atkTimer = Math.max(0, u.atkTimer - dt);
  u.stunT = Math.max(0, u.stunT - dt);
  u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.01 * dt);
}

function moveToward(u, x, z, dt) {
  if (isStunned(u)) { u._moveSpeed = 0; return; }
  const dx = x - u.pos.x, dz = z - u.pos.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.08) { u._moveSpeed = 0; return; }
  const sp = moveSpeedOf(u);
  const step = Math.min(d, sp * dt);
  u.pos.x += (dx / d) * step;
  u.pos.z += (dz / d) * step;
  u._moveSpeed = sp;
  u.facing = Math.atan2(dx, dz);
  if (u.model) u.model.group.rotation.y = u.facing;
}

function clampBounds(u) {
  if (u.kind === 'tower' || u.kind === 'crystal') return;
  const r = u.radius || 0.6;
  u.pos.x = Math.max(-BOUND + r, Math.min(BOUND - r, u.pos.x));
  u.pos.z = Math.max(-BOUND + r, Math.min(BOUND - r, u.pos.z));
}

function separate() {
  const list = S.units;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!a.alive) continue;
    const aStatic = a.kind === 'tower' || a.kind === 'crystal';
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (!b.alive) continue;
      const bStatic = b.kind === 'tower' || b.kind === 'crystal';
      if (aStatic && bStatic) continue;
      if (a.kind === 'monster' && b.kind === 'monster') continue;
      if (a.kind === 'boss' && b.kind === 'monster') continue;
      if (a.kind === 'monster' && b.kind === 'boss') continue;
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
      const minD = (a.radius || 0.6) + (b.radius || 0.6);
      const d2 = dx * dx + dz * dz;
      if (d2 > minD * minD || d2 < 1e-6) continue;
      const d = Math.sqrt(d2);
      const push = (minD - d) * 0.5;
      const nx = dx / d, nz = dz / d;
      // 静态建筑不移动，动态单位被推开（防止穿塔）
      if (!isStunned(a) && !aStatic) { a.pos.x -= nx * push; a.pos.z -= nz * push; }
      if (!isStunned(b) && !bStatic) { b.pos.x += nx * push; b.pos.z += nz * push; }
    }
  }
}

function updateMinion(u, dt) {
  if (!u.alive) return;
  updateNeutralsTimers(u, dt);
  if (isStunned(u)) { u._moveSpeed = 0; return; }

  const tgt = nearestEnemy(u, u.range + 4.5);
  if (tgt && !isHiddenFrom(tgt, u)) {
    const d = unitDistance(u, tgt);
    if (d <= u.range + tgt.radius) {
      attackTarget(u, tgt);
      u._moveSpeed = 0;
      return;
    }
    // 追击过远则继续推进
    if (d < u.range + 5.5) {
      moveToward(u, tgt.pos.x, tgt.pos.z, dt);
      return;
    }
  }
  // 沿兵线推进
  const path = u.path;
  if (path && u.pathIndex < path.length) {
    const wp = path[u.pathIndex];
    const d = Math.hypot(u.pos.x - wp.x, u.pos.z - wp.z);
    if (d < 2.6) u.pathIndex++;
    else moveToward(u, wp.x, wp.z, dt);
  } else {
    const enemyBase = baseOf(1 - u.team);
    moveToward(u, enemyBase.x, enemyBase.z, dt);
  }
}

function updateTower(u, dt) {
  if (!u.alive) return;
  updateNeutralsTimers(u, dt);
  if (!u.aiTarget || !u.aiTarget.alive || unitDistance(u, u.aiTarget) > u.range + 2.5) {
    // 王者机制：防御塔优先攻击小兵，无兵时才攻击英雄
    // （英雄攻击己方英雄时的仇恨转移见 damage()）
    let bestMinion = null, bestMinionD = u.range;
    let bestOther = null, bestOtherD = u.range;
    for (const o of S.units) {
      if (!o.alive || o.team === u.team || o.team === 2) continue;
      if (isHiddenFrom(o, u)) continue;
      const d = unitDistance(u, o);
      if (o.kind === 'minion') {
        if (d < bestMinionD) { bestMinionD = d; bestMinion = o; }
      } else if (d < bestOtherD) {
        bestOtherD = d; bestOther = o;
      }
    }
    u.aiTarget = bestMinion || bestOther;
  }
  if (u.aiTarget) attackTarget(u, u.aiTarget);
}

function updateCrystal(u, dt) {
  if (!u.alive) return;
  updateNeutralsTimers(u, dt);
  if (!u.aiTarget || !u.aiTarget.alive || unitDistance(u, u.aiTarget) > u.range + 3) {
    u.aiTarget = nearestEnemy(u, u.range);
  }
  if (u.aiTarget) attackTarget(u, u.aiTarget);
}

function updateMonster(u, dt) {
  if (!u.alive) return;
  updateNeutralsTimers(u, dt);
  const tgt = nearestEnemy(u, u.range + 5);
  if (tgt) {
    const d = unitDistance(u, tgt);
    if (d <= u.range + tgt.radius) attackTarget(u, tgt);
    else if (Math.hypot(u.homePos.x - u.pos.x, u.homePos.z - u.pos.z) < (u.leash || 8)) {
      moveToward(u, tgt.pos.x, tgt.pos.z, dt);
    }
    return;
  }
  u._moveSpeed = 0;
  const dHome = Math.hypot(u.homePos.x - u.pos.x, u.homePos.z - u.pos.z);
  if (dHome > 2) moveToward(u, u.homePos.x, u.homePos.z, dt);
  else if (u.kind === 'monster') {
    u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.05 * dt);
  }
}

function updateHeroMotion(u, dt) {
  if (!u.alive) return;
  if (u.isPlayer) {
    // 玩家移动由 main.js 控制
    return;
  }
  if (isStunned(u)) { u._moveSpeed = 0; return; }
  // 目标进入草丛/隐身 → 丢失锁定，改走目的地（王者机制）
  const target = u.aiTarget && u.aiTarget.alive && !isHiddenFrom(u.aiTarget, u) ? u.aiTarget : null;
  if (target && target.alive) {
    const d = unitDistance(u, target);
    if (d <= u.range + target.radius + 0.2) {
      attackTarget(u, target);
      // kiteDir：AI 边打边走（远程拉扯 / 躲避危险区）
      if (u.kiteDir && u.kind === 'hero') {
        moveToward(u, u.pos.x + u.kiteDir.x * 3.5, u.pos.z + u.kiteDir.z * 3.5, dt);
        faceTo(u, target.pos);
      } else {
        u._moveSpeed = 0;
      }
      return;
    }
    moveToward(u, target.pos.x, target.pos.z, dt);
    return;
  }
  if (u.dest) {
    const d = Math.hypot(u.pos.x - u.dest.x, u.pos.z - u.dest.z);
    if (d < 1.2) { u.dest = null; u._moveSpeed = 0; }
    else moveToward(u, u.dest.x, u.dest.z, dt);
    return;
  }
  // 无目标无目的地时也可执行规避移动
  if (u.kiteDir && u.kind === 'hero') {
    moveToward(u, u.pos.x + u.kiteDir.x * 4, u.pos.z + u.kiteDir.z * 4, dt);
    return;
  }
  u._moveSpeed = 0;
}

function respawnHero(u) {
  u.alive = true;
  u.deadT = 0;
  u.anim.dead = 0;
  u.anim.spawnT = 0;
  u.anim._deathFx = null;
  u.anim._spawnFx = false;
  u.anim.hitT = 0;
  u.anim.atk = 0;
  u.anim.cast = 0;
  u.anim.dashT = 0;
  u.anim.combo = 0;
  if (u.model) {
    u.model.body.scale.setScalar(1);
    u.model.body.position.set(0, 0, 0);
    u.model.body.rotation.set(0, 0, 0);
  }
  u.hp = u.maxHp;
  u.mp = u.maxMp;
  u.pos.copy(u.homePos);
  u.stealthT = 0; u.stunT = 0; u.slowT = 0; u.slowPct = 0;
  u.shield = 0; u.shieldT = 0;
  u.aiTarget = null; u.dest = null; u.aiState = 'lane';
  u.model.group.position.copy(u.pos);
  u.model.group.visible = true;
  u.model.group.scale.setScalar(0.15);
  spawnLightPillar(u.pos, u.isPlayer ? 0xffe6a8 : TEAM_COLOR[u.team], 9, 1);
  ringPulse(u.pos, { color: TEAM_COLOR[u.team], radius: 5, duration: 0.9 });
}

export function updateUnits(dt) {
  for (const u of S.units) {
    if (!u.alive) {
      u.deadT = (u.deadT || 0) + dt;
      if (u.kind === 'hero') {
        u.respawnT -= dt;
        if (u.respawnT <= 0) respawnHero(u);
      } else if (u.kind === 'minion' && u.deadT > 2.4) {
        u.model.group.visible = false;
      } else if (u.kind === 'tower' && u.deadT > 0.9) {
        u.model.group.visible = false;
      }
      updateModelVisual(u, dt);
      continue;
    }

    if (u.kind === 'hero') {
      updateHeroTimers(u, dt);
      updateHeroMotion(u, dt);
      // 出生动画
      if (u.anim.spawnT < 1) {
        u.anim.spawnT = Math.min(1, u.anim.spawnT + dt * 2.6);
        const e = 1 - Math.pow(1 - u.anim.spawnT, 3);
        u.model.group.scale.setScalar((u.model.baseScale || 1) * (0.2 + 0.8 * e));
      }
      // 隐身表现：敌方隐身单位由 group.visible（u.hidden，含隐身判定）整体隐藏；
      // 己方隐身英雄保持可见，便于玩家掌握队友/自己的位置
      if (!u.isPlayer) u.model.body.visible = true;
      u.inBush = inBush(u.pos.x, u.pos.z);
      u.hidden = isHiddenFrom(u, S.player);
      const myTeam = S.player ? S.player.team : 0;
      u.model.group.visible = !(u.team !== myTeam && u.hidden);
    } else if (u.kind === 'minion') {
      updateMinion(u, dt);
      u.inBush = inBush(u.pos.x, u.pos.z);
      u.hidden = isHiddenFrom(u, S.player);
      const myTeam = S.player ? S.player.team : 0;
      u.model.group.visible = !(u.team !== myTeam && u.hidden);
    } else if (u.kind === 'tower') {
      updateTower(u, dt);
    } else if (u.kind === 'crystal') {
      updateCrystal(u, dt);
    } else if (u.kind === 'monster' || u.kind === 'boss') {
      updateMonster(u, dt);
    }

    clampBounds(u);
    u.model.group.position.set(u.pos.x, 0, u.pos.z);
    updateModelVisual(u, dt);
  }

  // 残影拖尾 / 脚步尘土（按英雄配色）
  for (const u of S.heroes) {
    if (!u.alive || u._moveSpeed < 0.5) continue;
    const heavy = u.def.scale > 1.1 ? 1.7 : 1;
    if (rnd() < dt * 6) {
      spawnParticles(u.pos, {
        count: heavy > 1 ? 2 : 1, color: u.def.accent || (u.team === 0 ? 0x8fd8ff : 0xffb0a0),
        speed: 0.8 * heavy, lifeTime: 0.55, size: 0.22 * heavy, yOff: 0.08,
        gravity: 0.6, floor: true, spread: 0.5,
      });
    }
  }

  separate();
  updateProjectiles(dt);
}

// 清理过期的尸体小兵
export function cleanupUnits() {
  for (let i = S.units.length - 1; i >= 0; i--) {
    const u = S.units[i];
    if (!u.alive && u.kind === 'minion' && u.deadT > 4) {
      S.scene.remove(u.model.group);
      S.units.splice(i, 1);
      const mi = S.minions.indexOf(u);
      if (mi >= 0) S.minions.splice(mi, 1);
    }
  }
}

// 野怪营地刷新
export function updateCamps(dt) {
  for (const c of MAP.camps) {
    if (c.respawnT > 0) {
      c.respawnT -= dt;
      if (c.respawnT <= 0) {
        spawnCamp(c, c.count);
      }
    }
  }
}
