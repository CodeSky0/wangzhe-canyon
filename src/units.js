import * as THREE from 'three';
import { S } from './state.js';
import {
  TEAM_COLOR, XP_TABLE, MINION_TYPES, TOWER_STATS, CRYSTAL_STATS, TEAM_NAME,
} from './data.js';
import { buildHeroModel, buildMinionModel, buildTowerModel, buildCrystalModel } from './models.js';
import * as FX from './fx.js';
import { SFX } from './audio.js';

const V = new THREE.Vector3();

export class Unit {
  constructor(kind, team, pos, opts = {}) {
    this.id = Unit.nextId++;
    this.kind = kind;
    this.team = team;
    this.pos = pos.clone();
    this.yaw = team === 0 ? Math.PI / 2 : -Math.PI / 2;
    this.radius = opts.radius || 0.6;
    this.alive = true;
    this.hp = 1; this.maxHp = 1;
    this.mp = 0; this.maxMp = 0;
    this.atk = 10; this.armor = 0; this.magicRes = 0;
    this.range = 2; this.atkInterval = 1; this.atkTimer = 0;
    this.speed = 5;
    this.target = null; this.retarget = 0;
    this.buffs = [];
    this.shield = 0;
    this.hitFlash = 0;
    this.anim = { walk: 0, atk: 0, cast: 0 };
    this.deadTimer = 0;
    this.level = 1; this.xp = 0;
    this.kills = 0; this.deaths = 0; this.assists = 0;
    this.lastAttacker = null;
    this.stealth = false;
    this.protected = false;
    this.isStructure = kind === 'tower' || kind === 'crystal';
    this.model = null;
  }
  get distanceTo() { return 0; }
}
Unit.nextId = 1;

export function unitDistance(a, b) {
  return Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);
}

export function isStunned(u) {
  return u.buffs.some((b) => b.type === 'stun' && b.until > S.time);
}

export function buffValue(u, type) {
  let v = 0;
  for (const b of u.buffs) if (b.type === type && b.until > S.time) v += b.value;
  return v;
}

export function moveSpeedOf(u) {
  const buff = buffValue(u, 'speed');
  const slow = Math.min(0.85, buffValue(u, 'slow'));
  return Math.max(1.6, u.speed * (1 + buff) * (1 - slow));
}

export function attackIntervalOf(u) {
  const buff = buffValue(u, 'atkSpeed');
  return u.atkInterval / (1 + buff);
}

export function addBuff(u, type, value, duration, extra = {}) {
  u.buffs.push({ type, value, until: S.time + duration, ...extra });
}

export function removeBuff(u, type) {
  u.buffs = u.buffs.filter((b) => b.type !== type);
  if (type === 'stealth') { u.stealth = false; if (u.model) setStealthVisual(u, false); }
}

export function setStealthVisual(u, on) {
  if (!u.model) return;
  u.model.group.traverse((o) => {
    if (!o.material) return;
    if (o.material.userData.baseOpacity === undefined) {
      o.material.userData.baseOpacity = o.material.opacity !== undefined ? o.material.opacity : 1;
    }
    const base = o.material.userData.baseOpacity;
    o.material.transparent = on ? true : base < 1;
    o.material.opacity = on ? base * 0.28 : base;
  });
}

export function nearestEnemy(u, radius, filter) {
  let best = null, bestD = radius;
  for (const o of S.units) {
    if (!o.alive || o.team === u.team) continue;
    if (o.stealth) continue;
    if (filter && !filter(o)) continue;
    const d = unitDistance(u, o);
    if (d < bestD) { bestD = d; best = o; }
  }
  return best;
}

export function enemiesInRadius(team, pos, radius, includeStructures = true) {
  const out = [];
  for (const o of S.units) {
    if (!o.alive || o.team === team) continue;
    if (o.stealth) continue;
    if (!includeStructures && o.isStructure) continue;
    if (Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) - o.radius <= radius) out.push(o);
  }
  return out;
}

export function alliesInRadius(team, pos, radius, includeStructures = false) {
  const out = [];
  for (const o of S.units) {
    if (!o.alive || o.team !== team) continue;
    if (!includeStructures && o.isStructure) continue;
    if (o.kind === 'minion' && !includeStructures) { /* minions count as allies */ }
    if (Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) <= radius) out.push(o);
  }
  return out;
}

export function damageReductionOf(u) {
  let dr = 0;
  if (u.def && u.def.id === 'shanhe' && u.hp / u.maxHp < 0.55) dr += 0.16;
  return dr;
}

export function applyDamage(src, tgt, raw, type = 'physical', opts = {}) {
  if (!tgt || !tgt.alive) return 0;
  if (tgt.protected) {
    if (opts.showProtected !== false) FX.addText(tgt.pos, '水晶护盾', '#9fd8ff', { yOff: 5.2, size: 1.1, life: 0.8 });
    return 0;
  }
  let dmg = raw;
  if (!opts.trueDamage) {
    const res = type === 'magic' ? tgt.magicRes : tgt.armor;
    dmg = raw * (100 / (100 + res));
  } else {
    dmg = raw;
  }
  if (src && src.kind === 'hero' && !opts.noAmp) {
    dmg *= 1 + buffValue(src, 'damageAmp');
  }
  dmg *= 1 - damageReductionOf(tgt);
  dmg = Math.max(1, Math.round(dmg));

  if (tgt.shield > 0) {
    const absorbed = Math.min(tgt.shield, dmg);
    tgt.shield -= absorbed;
    dmg -= absorbed;
    if (absorbed > 0) FX.damageText(tgt.pos, `-${Math.round(absorbed)}`, '#8fd8ff', 0.75);
  }
  if (dmg > 0) {
    tgt.hp -= dmg;
    const color = type === 'magic' ? '#c891ff' : type === 'true' ? '#ffffff' : '#ffdf6b';
    FX.damageText(tgt.pos, `${Math.round(dmg)}`, color, opts.big ? 1.35 : 1);
  }
  tgt.hitFlash = 0.14;
  tgt.lastAttacker = src;
  if (tgt === S.player) SFX.hurt(); else if (src === S.player) SFX.hit();
  if (src) onHitEffects(src, tgt);
  if (opts.hitFX !== false && !tgt.isStructure) FX.hitFX(tgt.pos, type === 'magic' ? 0xc891ff : 0xffd27a, !!opts.big);
  if (tgt.hp <= 0) killUnit(tgt, src);
  return dmg;
}

function onHitEffects(src, tgt) {
  if (src.kind !== 'hero') return;
  if (src.def.id === 'changfeng' && src.thirdHit) {
    src.thirdHit = 0;
    const raw = 60 + src.atk * 0.4;
    applyDamage(src, tgt, raw, 'true', { trueDamage: true, hitFX: false, noAmp: true });
    FX.spawnParticles(tgt.pos, { count: 10, color: 0x6ff2ff, speed: 6, size: 0.4, lifeTime: 0.4 });
  }
  if (src.def.id === 'wuhen' && src.hp > 0) {
    // lifesteal-ish shadow drain
    if (Math.random() < 0.25) healUnit(src, 12, null);
  }
}

export function healUnit(u, amount, src) {
  if (!u.alive) return;
  const before = u.hp;
  u.hp = Math.min(u.maxHp, u.hp + amount);
  const healed = Math.round(u.hp - before);
  if (healed > 5) FX.damageText(u.pos, `+${healed}`, '#63e58a', 0.85);
}

export function grantXp(team, pos, amount) {
  for (const h of S.heroes) {
    if (!h.alive || h.team !== team) continue;
    if (Math.hypot(h.pos.x - pos.x, h.pos.z - pos.z) > 16) continue;
    h.xp += amount;
    while (h.level < 8 && h.xp >= XP_TABLE[h.level]) {
      h.level++;
      levelUpHero(h);
    }
  }
}

function levelUpHero(h) {
  const s = h.def.stats;
  const newMax = s.hp + s.hpGrow * (h.level - 1);
  h.hp += newMax - h.maxHp;
  h.maxHp = newMax;
  h.maxMp = s.mp + 22 * (h.level - 1);
  h.atk = s.atk + s.atkGrow * (h.level - 1);
  h.armor = s.armor + 3.2 * (h.level - 1);
  h.magicRes = s.magicRes + 2.2 * (h.level - 1);
  h.hpReg = s.hpReg + 0.9 * (h.level - 1);
  h.mpReg = s.mpReg + 0.7 * (h.level - 1);
  h.speed = s.speed + 0.12 * (h.level - 1);
  FX.ringPulse(h.pos, { color: TEAM_COLOR[h.team], radius: 3.2, duration: 0.7 });
  FX.spawnParticles(h.pos, { count: 26, color: 0xffe08a, speed: 7, size: 0.5, lifeTime: 0.8, gravity: -1, yOff: 1 });
  FX.addText(h.pos, 'LEVEL UP', '#ffe08a', { yOff: 3.6, size: 1.2, life: 1 });
  if (h === S.player) SFX.levelUp();
}

export function killUnit(u, killer) {
  if (!u.alive) return;
  u.alive = false;
  u.deadTimer = 0;
  u.hp = 0;
  u.target = null;

  if (u.kind === 'hero') {
    u.deaths++;
    u.respawnTimer = 7 + u.level * 1.9;
    if (killer && killer.kind === 'hero') {
      killer.kills++;
      S.kills[killer.team]++;
      grantXp(killer.team, u.pos, 200);
      FX.addText(u.pos, '击杀', '#ffe08a', { yOff: 3.4, size: 1.5, life: 1.6 });
      if (killer.def.id === 'wuhen') addBuff(killer, 'atkSpeed', 0.4, 3);
      addFeed(`${killer.def.name} 击杀了 ${u.def.name}`, killer.team);
    } else {
      addFeed(`${u.def.name} 阵亡`, killer && killer.team === 0 ? 0 : 1);
    }
    if (u === S.player) { S.playerRespawn = u.respawnTimer; SFX.death(); }
    FX.spawnParticles(u.pos, { count: 40, color: TEAM_COLOR[u.team], speed: 9, size: 0.7, lifeTime: 0.9, gravity: 2, yOff: 1 });
    u.model.group.visible = false;
    removeBuff(u, 'stealth');
    u.buffs = [];
    u.shield = 0;
  } else if (u.kind === 'minion') {
    if (killer && killer.kind === 'hero') {
      grantXp(killer.team, u.pos, u.xpValue);
      if (killer.def.id === 'wuhen') addBuff(killer, 'atkSpeed', 0.4, 3);
    }
    FX.spawnParticles(u.pos, { count: 16, color: TEAM_COLOR[u.team], speed: 5, size: 0.4, lifeTime: 0.6, yOff: 1 });
    S.scene.remove(u.model.group);
    S.minions = S.minions.filter((m) => m !== u);
  } else if (u.kind === 'tower') {
    addFeed(`${TEAM_NAME[u.team]}防御塔被摧毁`, u.team === 0 ? 1 : 0);
    FX.colPulse(u.pos, 0xffc46b, 8);
    SFX.towerDown();
    FX.spawnParticles(u.pos, { count: 70, color: 0xffb347, speed: 12, size: 0.9, lifeTime: 1.4, gravity: 6, yOff: 3 });
    const crystal = S.crystals.find((c) => c.team === u.team);
    if (crystal) {
      crystal.protected = false;
      if (crystal.model) crystal.model.shieldMat.opacity = 0.03;
      FX.addText(crystal.pos, '护盾消失', '#ff9a6b', { yOff: 6.4, size: 1.4, life: 2 });
    }
    const idx = S.towers.indexOf(u);
    if (idx >= 0) S.towers.splice(idx, 1);
    u.model.group.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    FX.addEffect(u.model.group, 1.2, (e, p) => {
      e.mesh.position.y = -p * 6;
      e.mesh.rotation.z = p * 0.4;
    });
  } else if (u.kind === 'crystal') {
    addFeed(`${TEAM_NAME[u.team]}水晶被摧毁`, u.team === 0 ? 1 : 0);
    FX.colPulse(u.pos, TEAM_COLOR[u.team], 16);
    FX.spawnParticles(u.pos, { count: 160, color: TEAM_COLOR[u.team], speed: 16, size: 1.2, lifeTime: 2, gravity: 4, yOff: 3 });
    endGame(u.team === 0 ? 1 : 0);
  }
  S.units = S.units.filter((o) => !(o === u && u.kind === 'minion'));
}

export function addFeed(text, killerTeam) {
  S.feed.unshift({ text, team: killerTeam, t: S.time });
  if (S.feed.length > 5) S.feed.pop();
  if (S.hud && S.hud.addFeed) S.hud.addFeed(text, killerTeam);
}

export function endGame(winnerTeam) {
  if (S.over) return;
  S.over = true;
  S.result = { winner: winnerTeam, playerWin: winnerTeam === S.player.team };
  if (S.hud && S.hud.showResult) S.hud.showResult(S.result);
}

// ---------------- spawning ----------------

export function spawnHero(def, team, isPlayer) {
  const u = new Unit('hero', team, team === 0 ? S.world.blueSpawn : S.world.redSpawn, { radius: 0.62 });
  u.def = def;
  u.isPlayer = !!isPlayer;
  const s = def.stats;
  u.level = 1;
  u.maxHp = s.hp; u.hp = s.hp;
  u.maxMp = s.mp; u.mp = s.mp;
  u.atk = s.atk;
  u.armor = s.armor;
  u.magicRes = s.magicRes;
  u.speed = s.speed;
  u.range = s.range;
  u.atkInterval = s.atkInterval;
  u.hpReg = s.hpReg;
  u.mpReg = s.mpReg;
  u.thirdHit = 0;
  u.skillCds = [0, 0, 0, 0];
  u.passiveStacks = 0;
  u.respawnTimer = 0;
  u.retreatThreshold = 0.36;
  u.anim = { walk: 0, atk: 0, cast: 0 };

  const model = buildHeroModel(def, team);
  model.group.position.copy(u.pos);
  S.scene.add(model.group);
  u.model = model;
  u.homePos = (team === 0 ? S.world.blueSpawn : S.world.redSpawn).clone();
  S.units.push(u);
  S.heroes.push(u);
  if (team === 0) S.allies.push(u); else S.enemies.push(u);
  if (isPlayer) S.player = u;
  return u;
}

export function spawnMinion(team, type) {
  const t = MINION_TYPES[type];
  const base = team === 0 ? S.world.blueSpawn : S.world.redSpawn;
  const u = new Unit('minion', team, new THREE.Vector3(base.x + (team === 0 ? 2 : -2), 0, base.z + (Math.random() - 0.5) * 3), { radius: t.radius });
  u.type = type;
  u.maxHp = t.hp; u.hp = t.hp;
  u.atk = t.atk;
  u.armor = t.armor;
  u.magicRes = t.magicRes;
  u.speed = t.speed;
  u.range = t.range;
  u.atkInterval = t.atkInterval;
  u.xpValue = t.xp;
  u.rangeAttack = type === 'ranged';
  u.laneOffset = (Math.random() - 0.5) * 5;
  u.waypoint = new THREE.Vector3(team === 0 ? 66 : -66, 0, u.laneOffset);
  const model = buildMinionModel(team, type);
  model.group.position.copy(u.pos);
  S.scene.add(model.group);
  u.model = model;
  S.units.push(u);
  S.minions.push(u);
  return u;
}

export function spawnTower(team) {
  const pos = team === 0 ? S.world.blueTower : S.world.redTower;
  const u = new Unit('tower', team, pos, { radius: TOWER_STATS.radius });
  u.maxHp = TOWER_STATS.hp; u.hp = TOWER_STATS.hp;
  u.atk = TOWER_STATS.atk;
  u.armor = TOWER_STATS.armor;
  u.magicRes = TOWER_STATS.magicRes;
  u.range = TOWER_STATS.range;
  u.atkInterval = TOWER_STATS.atkInterval;
  u.speed = 0;
  const model = buildTowerModel(team);
  model.group.position.copy(pos);
  S.scene.add(model.group);
  u.model = model;
  u.homePos = pos.clone();
  S.units.push(u);
  S.towers.push(u);
  return u;
}

export function spawnCrystal(team) {
  const pos = team === 0 ? S.world.blueBase : S.world.redBase;
  const u = new Unit('crystal', team, pos, { radius: CRYSTAL_STATS.radius });
  u.maxHp = CRYSTAL_STATS.hp; u.hp = CRYSTAL_STATS.hp;
  u.armor = CRYSTAL_STATS.armor;
  u.magicRes = CRYSTAL_STATS.magicRes;
  u.range = 0;
  u.speed = 0;
  u.protected = true;
  const model = buildCrystalModel(team);
  model.group.position.copy(pos);
  S.scene.add(model.group);
  u.model = model;
  u.homePos = pos.clone();
  S.units.push(u);
  S.crystals.push(u);
  return u;
}

// ---------------- attacks ----------------

export function attackTarget(u, tgt) {
  if (!tgt || !tgt.alive || u.atkTimer > 0) return false;
  const d = unitDistance(u, tgt);
  if (d > u.range + tgt.radius) return false;
  u.atkTimer = attackIntervalOf(u);
  u.anim.atk = 0.3;
  faceTo(u, tgt.pos);
  const isRanged = u.kind === 'hero' ? u.def.stats.range > 4 : (u.kind === 'tower' || u.rangeAttack);
  let towerRamp = 1;
  if (u.kind === 'tower') {
    if (u._rampTarget === tgt.id) u._ramp = Math.min(4, (u._ramp || 0) + 1);
    else { u._ramp = 0; u._rampTarget = tgt.id; }
    towerRamp = 1 + u._ramp * 0.22;
  }

  if (isRanged) {
    const dir = V.set(tgt.pos.x - u.pos.x, 0, tgt.pos.z - u.pos.z).normalize().clone();
    const dmg = u.atk * towerRamp;
    const color = u.kind === 'hero' ? u.def.colors.accent : u.kind === 'tower' ? TEAM_COLOR[u.team] : 0xffe6b0;
    spawnProjectile({
      owner: u, team: u.team, pos: u.pos.clone().setY(1.35), dir, speed: u.kind === 'tower' ? 32 : 26,
      radius: u.kind === 'tower' ? 0.55 : 0.4, dmg, type: 'physical',
      color, size: u.kind === 'tower' ? 0.5 : 0.3, range: u.range + 12,
      onHit: (t) => {
        applyDamage(u, t, dmg, 'physical');
        if (u.kind === 'hero' && u.def.id === 'changfeng') {
          u.thirdHit = (u.thirdHit || 0) + 1;
          if (u.thirdHit >= 3) u.thirdHit = 2;
        }
        if (u.kind === 'hero' && u.def.id === 'zhuyue') {
          const c = (t._arrowCount || 0) + 1;
          t._arrowCount = c;
          if (c >= 3) {
            t._arrowCount = 0;
            applyDamage(u, t, t.maxHp * 0.06, 'true', { trueDamage: true, big: true, hitFX: false });
            FX.spawnParticles(t.pos, { count: 14, color: 0x9fe8ff, speed: 5, size: 0.4, lifeTime: 0.5 });
          }
        }
      },
    });
  } else {
    const dmg = u.atk;
    const t2 = u.kind === 'hero' ? tgt : tgt;
    applyDamage(u, t2, dmg, 'physical', { big: u.kind === 'hero' });
    FX.slashFX(tgt.pos, Math.atan2(tgt.pos.z - u.pos.z, tgt.pos.x - u.pos.x), {
      color: u.kind === 'hero' ? u.def.colors.accent : 0xffe6b0,
      radius: u.kind === 'hero' ? 2.3 : 1.5, duration: 0.22,
    });
    if (u.kind === 'hero' && u.def.id === 'changfeng') {
      u.thirdHit = (u.thirdHit || 0) + 1;
      if (u.thirdHit >= 3) u.thirdHit = 3;
    }
    if (u.kind === 'hero' && u.def.id === 'zhuyue') {
      const c = (tgt._arrowCount || 0) + 1;
      tgt._arrowCount = c;
    }
  }
  if (u.kind === 'hero' && u.stealth) { removeBuff(u, 'stealth'); }
  return true;
}

export function faceTo(u, pos) {
  u.yaw = Math.atan2(pos.x - u.pos.x, pos.z - u.pos.z);
  if (u.model) u.model.group.rotation.y = u.yaw;
}

// ---------------- projectiles ----------------

export function spawnProjectile(cfg) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(cfg.size || 0.3, 10, 8),
    new THREE.MeshBasicMaterial({
      color: cfg.color || 0xffffff, transparent: true, opacity: 0.72,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }),
  );
  mesh.position.copy(cfg.pos);
  S.scene.add(mesh);
  const glow = new THREE.Mesh(new THREE.SphereGeometry((cfg.size || 0.3) * 2.2, 10, 8), new THREE.MeshBasicMaterial({
    color: cfg.color || 0xffffff, transparent: true, opacity: 0.14,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  mesh.add(glow);

  const p = {
    ...cfg,
    mesh,
    life: cfg.life || 2.2,
    traveled: 0,
    hitSet: new Set(),
    pierce: cfg.pierce || 0,
    dir: cfg.dir.clone().normalize(),
    trailColor: cfg.color || 0xffffff,
  };
  S.projectiles.push(p);
  return p;
}

export function updateProjectiles(dt) {
  for (let i = S.projectiles.length - 1; i >= 0; i--) {
    const p = S.projectiles[i];
    p.life -= dt;
    const step = p.speed * dt;
    p.pos.addScaledVector(p.dir, step);
    p.traveled += step;
    p.mesh.position.copy(p.pos);
    p.mesh.rotation.y += dt * 12;

    if (Math.random() < 0.7) {
      FX.spawnParticles(p.pos, {
        count: 1, color: p.trailColor, speed: 0.8, size: (p.size || 0.3) * 1.5,
        lifeTime: 0.25, gravity: 0, dragCoef: 4, yOff: 0,
      });
    }

    let hit = null;
    for (const o of S.units) {
      if (!o.alive || o.team === p.team || o.stealth) continue;
      if (p.hitSet.has(o.id)) continue;
      if (Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z) > o.radius + (p.radius || 0.4)) continue;
      if (o.isStructure && p.hitSet.has(o.id)) continue;
      hit = o;
      break;
    }

    if (hit) {
      p.hitSet.add(hit.id);
      if (p.onHit) p.onHit(hit);
      if (p.explode) {
        explodeAt(p, hit.pos);
        removeProjectile(i);
        continue;
      }
      if (p.pierce > 0) {
        p.pierce--;
      } else {
        FX.hitFX(hit.pos, p.trailColor, false);
        removeProjectile(i);
        continue;
      }
    }

    if (p.life <= 0 || p.traveled > (p.range || 30)) {
      if (p.explode) explodeAt(p, p.pos);
      removeProjectile(i);
    }
  }
}

function explodeAt(p, pos) {
  FX.ringPulse(pos, { color: p.trailColor, radius: p.explode, duration: 0.45, filled: true, opacity: 0.5 });
  FX.spawnParticles(pos, { count: 24, color: p.trailColor, speed: 9, size: 0.55, lifeTime: 0.55, yOff: 0.6 });
  for (const o of enemiesInRadius(p.team, pos, p.explode, false)) {
    const dmg = p.explodeDmg + (p.explodeRatio ? (p.owner ? p.owner.atk * p.explodeRatio : 0) : 0);
    applyDamage(p.owner, o, dmg, p.magic ? 'magic' : 'physical', { big: true });
  }
}

function removeProjectile(i) {
  const p = S.projectiles[i];
  S.scene.remove(p.mesh);
  p.mesh.traverse((o) => { if (o.material) o.material.dispose(); if (o.geometry) o.geometry.dispose(); });
  S.projectiles.splice(i, 1);
}

// ---------------- misc ----------------

export function resolveCollisions() {
  const movers = S.units.filter((u) => u.alive && !u.isStructure);
  for (let i = 0; i < movers.length; i++) {
    for (let j = i + 1; j < movers.length; j++) {
      const a = movers[i], b = movers[j];
      let dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
      let d = Math.hypot(dx, dz);
      const minD = a.radius + b.radius;
      if (d < minD && d > 0.0001) {
        const push = (minD - d) * 0.5;
        dx /= d; dz /= d;
        const aStatic = a.kind === 'hero' ? 0.6 : 1;
        const bStatic = b.kind === 'hero' ? 0.6 : 1;
        a.pos.x -= dx * push * aStatic; a.pos.z -= dz * push * aStatic;
        b.pos.x += dx * push * bStatic; b.pos.z += dz * push * bStatic;
      }
    }
  }
  const bd = S.world.bounds;
  for (const u of movers) {
    u.pos.x = Math.max(bd.minX, Math.min(bd.maxX, u.pos.x));
    u.pos.z = Math.max(bd.minZ, Math.min(bd.maxZ, u.pos.z));
    if (u.model) u.model.group.position.set(u.pos.x, u.model.group.position.y, u.pos.z);
  }
}

export function updateUnitVisual(u, dt) {
  if (!u.model || u.kind === 'crystal') return;
  const m = u.model;
  const moving = u._moveSpeed > 0.4;
  u.anim.walk += dt * (moving ? 9 : 0);
  u.anim.atk = Math.max(0, u.anim.atk - dt);
  u.anim.cast = Math.max(0, u.anim.cast - dt * 1.6);

  if (m.legL && m.legR) {
    const s = Math.sin(u.anim.walk) * (moving ? 0.75 : 0);
    m.legL.rotation.x = s;
    m.legR.rotation.x = -s;
  }
  if (m.armL) {
    const s = Math.sin(u.anim.walk) * (moving ? 0.45 : 0);
    m.armL.rotation.x = -s - u.anim.cast * 1.8;
    if (m.armR) m.armR.rotation.x = s - u.anim.atk * 3.2 - u.anim.cast * 1.2;
  }
  if (m.body) {
    m.body.position.y = moving ? Math.abs(Math.sin(u.anim.walk)) * 0.05 : 0;
    m.body.rotation.z = 0;
  }
  if (m.cape) m.cape.rotation.x = 0.12 + (moving ? 0.38 : 0) + Math.sin(S.time * 3 + u.id) * 0.05;
  if (m.ringMat) m.ringMat.opacity = 0.45 + Math.sin(S.time * 4 + u.id) * 0.12;

  if (u.hitFlash > 0) {
    u.hitFlash -= dt;
    const k = Math.max(0, u.hitFlash / 0.14);
    if (m.torso) m.torso.material.emissive.setRGB(k * 0.9, k * 0.2, k * 0.1);
  }
  if (m.torso) m.torso.material.emissiveIntensity = 1;
  if (u.kind === 'hero') m.group.position.y = 0;

  if (u.kind === 'tower' && m.core) {
    m.core.rotation.y += dt * 1.4;
    m.core.position.y = 5.5 + Math.sin(S.time * 2) * 0.12;
    if (m.ring) m.ring.rotation.z += dt * 1.1;
    if (m.ring2) m.ring2.rotation.z -= dt * 0.8;
  }
}

export function updateCrystalVisual(u, dt) {
  if (!u.model) return;
  const m = u.model;
  m.core.rotation.y += dt * 0.6;
  m.core.position.y = 3.3 + Math.sin(S.time * 1.5) * 0.14;
  m.ringA.rotation.z += dt * 0.8;
  if (m.shieldMat) {
    m.shieldMat.opacity = u.protected ? 0.03 + Math.sin(S.time * 3) * 0.012 : 0.008;
    m.shield.scale.setScalar(1 + Math.sin(S.time * 2) * 0.02);
  }
  if (u.hp / u.maxHp < 0.4) {
    m.coreMat.emissiveIntensity = 1.3 + Math.sin(S.time * 6) * 0.5;
  }
}
