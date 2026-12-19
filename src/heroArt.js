// 逐英雄美术与动画：每个英雄拥有独立的体态、待机、走位、普攻、施法、受击、阵亡表现
// 只负责“表现层”，战斗数值仍由 units / skills 决定
import * as THREE from 'three';
import { spawnParticles, ringPulse, groundCrack } from './fx.js';

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - Math.pow(1 - clamp(t), 3);
const easeIn = (t) => Math.pow(clamp(t), 3);
const smooth = (t) => {
  const x = clamp(t);
  return x * x * (3 - 2 * x);
};
const TAU = Math.PI * 2;

// ---------------------------------------------------------------
// 英雄美术配置
// model: 模型构造参数（models.js 使用）
// stance: 静态持械姿态
// gait: 走跑节奏
// attack: 普攻动作风格
// casts: 四个技能的施法动作
// death: 阵亡风格
// sig: 待机/移动签名特效
// ---------------------------------------------------------------
export const HERO_ART = {
  changfeng: {
    model: {
      weaponHand: 1, build: 'warrior', robe: 'split', robeLen: 0.78, robeR: 0.56,
      torsoW: 0.96, pad: 0.88, headScale: 1.18, headgear: 'headband', tassel: true,
      weaponScale: 0.96, weaponPose: [0.3, 0, -0.45],
    },
    stance: { armL: [0.25, 0, -0.16], armR: [0.0, 0, 0.22], foreL: [-0.55, 0, 0], foreR: [-0.18, 0, 0] },
    gait: { stride: 0.86, bounce: 0.075, lean: 0.17, armSwing: 0.5, phase: 10.6 },
    attack: { style: 'swordCombo', dur: 0.42 },
    casts: ['swordWave', 'blinkStep', 'auraSpin', 'swordRain'],
    death: 'kneel',
    sig: 'wind',
  },
  xuanji: {
    model: {
      weaponHand: 1, build: 'mage', robe: 'long', robeLen: 1.22, robeR: 0.72,
      torsoW: 0.92, pad: 0.9, headgear: 'halo', weaponPose: [0.15, 0, -0.55],
    },
    stance: { armL: [-0.5, 0, -0.25], armR: [-0.05, 0, 0.24], foreL: [-0.85, 0, 0], foreR: [-0.15, 0, 0] },
    gait: { stride: 0.6, bounce: 0.045, lean: 0.07, armSwing: 0.22, phase: 9.0, glide: 0.55 },
    attack: { style: 'staffCast', dur: 0.44 },
    casts: ['starPush', 'starZone', 'blink', 'starFall'],
    death: 'dissolve',
    sig: 'stars',
  },
  zhuyue: {
    model: {
      weaponHand: 0, build: 'ranger', robe: 'short', robeLen: 0.62, robeR: 0.5,
      torsoW: 0.92, pad: 0.95, headgear: 'ponytail', scarf: true, quiver: true, weaponPose: [0.15, 0, 0.2],
    },
    stance: { armL: [-0.05, 0, -0.28], armR: [0.2, 0, 0.2], foreL: [-0.12, 0, 0], foreR: [-0.4, 0, 0] },
    gait: { stride: 0.92, bounce: 0.07, lean: 0.15, armSwing: 0.4, phase: 11.2 },
    attack: { style: 'bowShot', dur: 0.4 },
    casts: ['bowCharge', 'arrowRain', 'windBuff', 'sunShot'],
    death: 'topple',
    sig: 'sunset',
  },
  wuhen: {
    model: {
      weaponHand: 1, build: 'assassin', robe: 'short', robeLen: 0.52, robeR: 0.44,
      torsoW: 0.88, pad: 0.8, headgear: 'hood', mask: true, scarf: true, twinBlade: true, weaponPose: [2.15, 0, 0.35],
    },
    stance: { armL: [0.05, 0, -0.3], armR: [-0.05, 0, 0.28], foreL: [-0.55, 0, 0], foreR: [-0.6, 0, 0] },
    gait: { stride: 1.02, bounce: 0.05, lean: 0.24, armSwing: 0.36, phase: 12.4 },
    attack: { style: 'daggerCombo', dur: 0.34 },
    casts: ['shadowDash', 'throw', 'vanish', 'shadowKill'],
    death: 'shadow',
    sig: 'shadow',
  },
  shanhe: {
    model: {
      weaponHand: 0, build: 'tank', robe: 'armor', robeLen: 0.78, robeR: 0.66,
      torsoW: 1.16, pad: 1.4, headgear: 'plume', banner: true, weaponPose: [0.35, 0, 0.1],
    },
    stance: { armL: [-0.45, 0, -0.25], armR: [0.1, 0, 0.26], foreL: [-0.9, 0, 0], foreR: [-0.35, 0, 0] },
    gait: { stride: 0.58, bounce: 0.085, lean: 0.11, armSwing: 0.18, phase: 8.2, heavy: 1 },
    attack: { style: 'shieldBash', dur: 0.52 },
    casts: ['shieldSlam', 'brace', 'charge', 'earthShatter'],
    death: 'topple',
    sig: 'mountain',
  },
  mobai: {
    model: {
      weaponHand: 1, build: 'scholar', robe: 'long', robeLen: 1.12, robeR: 0.68,
      torsoW: 0.95, pad: 0.85, headgear: 'scarf', scroll: true, ink: true, weaponPose: [0.3, 0, -0.55],
    },
    stance: { armL: [0.15, 0, -0.2], armR: [-0.3, 0, 0.26], foreL: [-0.45, 0, 0], foreR: [-0.5, 0, 0] },
    gait: { stride: 0.62, bounce: 0.04, lean: 0.08, armSwing: 0.2, phase: 9.2, glide: 0.42 },
    attack: { style: 'brushCast', dur: 0.44 },
    casts: ['brushStroke', 'healField', 'ward', 'bloom'],
    death: 'ink',
    sig: 'ink',
  },
  chixiao: {
    model: {
      weaponHand: 1, build: 'berserker', robe: 'armor', robeLen: 0.7, robeR: 0.6,
      torsoW: 1.1, pad: 1.32, headgear: 'horns', capeTatter: true, weaponPose: [0.35, 0, -0.65],
    },
    stance: { armL: [0.2, 0, -0.25], armR: [0.05, 0, 0.35], foreL: [-0.4, 0, 0], foreR: [-0.15, 0, 0] },
    gait: { stride: 0.78, bounce: 0.09, lean: 0.2, armSwing: 0.28, phase: 9.6, heavy: 1 },
    attack: { style: 'heavySlash', dur: 0.54 },
    casts: ['fireSlash', 'flameAura', 'fireCharge', 'meteor'],
    death: 'embers',
    sig: 'ember',
  },
  qingluan: {
    model: {
      weaponHand: 1, build: 'dancer', robe: 'long', robeLen: 1.0, robeR: 0.66,
      torsoW: 0.9, pad: 0.85, headgear: 'crown', wings: true, ribbons: true, weaponPose: [0.65, -0.25, -0.35],
    },
    stance: { armL: [0.0, 0, -0.5], armR: [-0.3, 0, 0.35], foreL: [-0.3, 0, 0], foreR: [-0.45, 0, 0] },
    gait: { stride: 0.66, bounce: 0.05, lean: 0.1, armSwing: 0.26, phase: 9.4, glide: 0.5 },
    attack: { style: 'fanCast', dur: 0.4 },
    casts: ['fanWave', 'vortex', 'wingGuard', 'tempest'],
    death: 'feathers',
    sig: 'feather',
  },
  bailu: {
    model: {
      weaponHand: 1, build: 'hunter', robe: 'short', robeLen: 0.58, robeR: 0.48,
      torsoW: 0.9, pad: 0.95, headgear: 'fur', snow: true, weaponPose: [0.35, 0.75, 0.1],
    },
    stance: { armL: [-0.4, 0, -0.2], armR: [-0.15, 0, 0.24], foreL: [-0.9, 0, 0], foreR: [-0.35, 0, 0] },
    gait: { stride: 0.9, bounce: 0.06, lean: 0.14, armSwing: 0.34, phase: 11.0 },
    attack: { style: 'crossbowShot', dur: 0.4 },
    casts: ['frostShot', 'trap', 'snowCloak', 'iceBeam'],
    death: 'shatter',
    sig: 'frost',
  },
  xuanwu: {
    model: {
      weaponHand: 0, build: 'guardian', robe: 'armor', robeLen: 0.84, robeR: 0.72,
      torsoW: 1.22, pad: 1.5, headgear: 'helm', shell: true, weaponPose: [0.35, 0, 0.1],
    },
    stance: { armL: [-0.4, 0, -0.3], armR: [0.1, 0, 0.3], foreL: [-0.95, 0, 0], foreR: [-0.4, 0, 0] },
    gait: { stride: 0.5, bounce: 0.08, lean: 0.09, armSwing: 0.14, phase: 7.8, heavy: 1 },
    attack: { style: 'shieldBash', dur: 0.56 },
    casts: ['shieldSlam', 'shell', 'quake', 'avatar'],
    death: 'sink',
    sig: 'shell',
  },
};

export const DEFAULT_ART = {
  model: { weaponHand: 1, build: 'warrior', robe: 'short', robeLen: 0.7, robeR: 0.55, torsoW: 1, pad: 1, weaponPose: [0.2, 0, 0] },
  stance: { armL: [0.1, 0, -0.2], armR: [0.1, 0, 0.2], foreL: [-0.3, 0, 0], foreR: [-0.25, 0, 0] },
  gait: { stride: 0.82, bounce: 0.06, lean: 0.14, armSwing: 0.4, phase: 10.4 },
  attack: { style: 'swordCombo', dur: 0.42 },
  casts: ['swordWave', 'blinkStep', 'auraSpin', 'swordRain'],
  death: 'kneel',
  sig: null,
};

export function artOf(u) {
  return (u && u.def && HERO_ART[u.def.id]) || DEFAULT_ART;
}

export function attackAnimDuration(u) {
  const art = artOf(u);
  return art.attack ? art.attack.dur : 0.42;
}

// ---------------------------------------------------------------
// 主更新
// ---------------------------------------------------------------
export function updateHeroVisual(u, dt) {
  const m = u.model;
  if (!m) return;
  const art = artOf(u);
  const a = u.anim;
  a.t = (a.t || 0) + dt;
  const t = a.t;
  a.run = a.run || 0;
  a.atk = a.atk || 0;
  a.cast = a.cast || 0;
  a.dead = a.dead || 0;
  a.hitT = a.hitT || 0;
  a.spawnT = a.spawnT ?? 1;

  // 朝向平滑（冲刺与攻击时更快）
  const targetYaw = u.facing || 0;
  const yawRate = a.dashT > 0 ? 26 : 15;
  m.visualYaw = approachAngle(m.visualYaw ?? targetYaw, targetYaw, 1 - Math.exp(-dt * yawRate));
  m.group.rotation.y = m.visualYaw;

  if (!u.alive) {
    animateDeath(u, m, art, dt);
    updateCommon(u, m, art, dt);
    return;
  }

  // 计时
  a.run = lerp(a.run, (u._moveSpeed || 0) > 0.1 ? 1 : 0, Math.min(1, dt * 9));
  a.atk = Math.max(0, a.atk - dt);
  a.cast = Math.max(0, a.cast - dt);
  a.hitT = Math.max(0, a.hitT - dt);
  a.dashT = Math.max(0, (a.dashT || 0) - dt);

  const pose = basePose(art);
  applyIdle(u, m, art, pose, t, dt);

  const spawnP = a.spawnT < 1 ? a.spawnT : 1;
  if (spawnP < 1) {
    applySpawn(u, m, art, pose, spawnP);
  } else if (u.stunT > 0) {
    applyStun(u, m, art, pose, t, dt);
  } else if (u.recallT > 0) {
    applyRecall(u, m, art, pose, t, dt);
  } else {
    applyLocomotion(u, m, art, pose, t);
    if (a.hitT > 0) applyHit(u, m, art, pose, a);
    if (a.atk > 0) applyAttack(u, m, art, pose, a, t);
    if (a.cast > 0) applyCast(u, m, art, pose, a, t);
  }

  applyPose(u, m, art, pose, t, dt);
  applySignature(u, m, art, t, dt);
  updateCommon(u, m, art, dt);
}

// ---------------------------------------------------------------
// 基础姿态
// ---------------------------------------------------------------
function basePose(art) {
  const st = art.stance || DEFAULT_ART.stance;
  return {
    bodyY: 0, bodyX: 0, bodyZ: 0, bodyYaw: 0, bodyRoll: 0, bodyPitch: 0,
    hipL: [0, 0, 0], hipR: [0, 0, 0], kneeL: 0.06, kneeR: 0.06,
    shL: st.armL.slice(), shR: st.armR.slice(),
    foreL: st.foreL.slice(), foreR: st.foreR.slice(),
    headX: 0, headY: 0, headZ: 0,
    weaponX: 0, weaponY: 0, weaponZ: 0,
    headScale: 1,
  };
}

function applyIdle(u, m, art, p, t, dt) {
  const breathe = Math.sin(t * 1.65 + u.id * 0.7);
  p.bodyY += breathe * 0.014;
  p.bodyRoll += Math.sin(t * 0.9 + u.id) * 0.012;
  p.headY += Math.sin(t * 0.8 + u.id * 1.7) * 0.14;
  p.headX += Math.sin(t * 1.2 + u.id) * 0.02;
  p.shL[2] += breathe * 0.015;
  p.shR[2] -= breathe * 0.015;
}

function applyLocomotion(u, m, art, p, t) {
  const g = art.gait || DEFAULT_ART.gait;
  const run = u.anim.run;
  const glide = g.glide || 0;
  const heavy = g.heavy || 0;
  const ph = t * g.phase + (u.id % 7) * 0.9;
  const s = Math.sin(ph);

  p.bodyY += Math.abs(s) * g.bounce * run;
  p.bodyPitch += g.lean * run;
  p.bodyRoll += -s * 0.035 * run;
  p.bodyZ += (1 - glide) * 0.04 * run;

  p.hipL[0] = s * g.stride * run * (1 - glide * 0.85);
  p.hipR[0] = -s * g.stride * run * (1 - glide * 0.85);
  p.kneeL = 0.06 + Math.max(0, -s) * (0.75 + heavy * 0.2) * run * (1 - glide);
  p.kneeR = 0.06 + Math.max(0, s) * (0.8 + heavy * 0.2) * run * (1 - glide);
  p.hipL[2] = s * 0.03 * run;
  p.hipR[2] = -s * 0.03 * run;

  const swing = g.armSwing * run;
  p.shL[0] -= s * swing;
  p.shR[0] += s * swing * (heavy ? 0.7 : 0.9);
  p.shL[2] += 0.04 * run;
  p.shR[2] -= 0.04 * run;

  // 法师/羽仙：漂浮而非走路
  if (glide > 0) {
    p.bodyY += 0.06 + Math.sin(t * 1.4 + u.id) * 0.03;
    p.bodyPitch += 0.03;
  }
}

// ---------------------------------------------------------------
// 普攻动作
// ---------------------------------------------------------------
function applyAttack(u, m, art, p, a, t) {
  const dur = a.atkMax || art.attack.dur || 0.42;
  const prog = clamp(1 - a.atk / dur);
  const style = art.attack.style;
  const wh = (art.model && art.model.weaponHand) || 0;
  const wSh = wh === 0 ? p.shL : p.shR;
  const wFore = wh === 0 ? p.foreL : p.foreR;
  const oSh = wh === 0 ? p.shR : p.shL;
  const oFore = wh === 0 ? p.foreR : p.foreL;
  const wind = smooth(prog / 0.38);
  const strike = smooth((prog - 0.28) / 0.3);
  const rec = smooth((prog - 0.68) / 0.32);
  const swing = Math.sin(clamp(prog / 0.85) * Math.PI);

  const step = style === 'daggerCombo' ? 0.14 : style === 'shieldBash' ? 0.2 : 0.16;
  p.bodyZ += step * strike * (1 - rec);
  p.bodyPitch += 0.08 * strike * (1 - rec);

  switch (style) {
    case 'swordCombo': {
      const variant = (u.anim.combo || 0) % 3;
      const dir = variant === 1 ? -1 : 1;
      const twist = (-0.55 * wind + 1.05 * strike - 0.5 * rec) * dir;
      p.bodyYaw += twist;
      p.bodyRoll += 0.12 * strike * dir;
      wSh[0] = -0.3 - 1.75 * wind + 2.2 * strike;
      wSh[2] = (wh ? -0.18 : 0.18) - 0.5 * wind + 0.85 * strike;
      wFore[0] = -0.42 - 0.95 * wind + 0.55 * strike;
      wFore[2] = -0.2 * strike * dir;
      p.weaponX += -0.9 * wind + 1.5 * strike;
      p.weaponZ += (0.9 * wind - 2.1 * strike) * dir;
      oSh[0] += 0.35 * wind - 0.55 * strike;
      oSh[2] += 0.25 * strike;
      oFore[0] -= 0.4 * strike;
      p.headY += 0.18 * strike * dir;
      break;
    }
    case 'heavySlash': {
      p.bodyYaw += -0.7 * wind + 1.15 * strike - 0.45 * rec;
      p.bodyPitch += 0.16 * wind - 0.1 * strike;
      wSh[0] = -0.7 - 2.1 * wind + 1.0 * strike;
      wSh[2] = -0.3 + 0.55 * strike;
      wFore[0] = -1.75 - 0.4 * wind + 1.5 * strike;
      p.weaponX += -0.6 * wind + 2.5 * strike;
      p.weaponZ += -0.6 * strike;
      oSh[0] = -0.75 * wind - 0.15;
      oSh[2] = 0.38;
      oFore[0] = -1.3 * wind;
      p.headX += 0.1 * strike;
      break;
    }
    case 'daggerCombo': {
      const alt = (u.anim.combo || 0) % 2;
      const arm = alt ? p.shR : p.shL;
      const fore = alt ? p.foreR : p.foreL;
      const oh = alt ? p.shL : p.shR;
      const ohn = alt ? p.foreL : p.foreR;
      p.bodyYaw += (-0.35 * wind + 0.7 * strike) * (alt ? -1 : 1);
      arm[0] = -0.3 - 1.5 * wind + 1.9 * strike;
      arm[2] = (alt ? -0.3 : 0.3) - 0.25 * wind;
      fore[0] = -1.0 - 0.5 * wind + 1.0 * strike;
      oh[0] += 0.4 * wind;
      ohn[0] -= 0.3 * strike;
      p.weaponX += -0.5 * wind + 0.9 * strike;
      p.bodyPitch += 0.1;
      break;
    }
    case 'thrust': {
      p.bodyYaw += -0.2 * wind + 0.35 * strike;
      wSh[0] = -0.3 - 0.8 * wind - 1.0 * strike;
      wFore[0] = -0.6 + 0.5 * strike;
      p.weaponX += 1.0 * wind - 1.35 * strike;
      oSh[0] = 0.4 * wind;
      break;
    }
    case 'bowShot': {
      // 持弓手前伸，另手拉弦
      wSh[0] = -0.25 - 1.15 * wind;
      wSh[2] = (wh ? -0.2 : 0.2) - 0.12 * wind;
      wFore[0] = -0.3 + 0.12 * wind;
      oSh[0] = -0.2 - 1.5 * wind;
      oSh[2] = (wh ? 0.18 : -0.18) - 0.25 * wind;
      oFore[0] = -0.4 - 1.55 * wind;
      p.bodyYaw += -0.32 * wind + 0.4 * strike;
      p.bodyPitch += -0.05 * wind + 0.06 * strike;
      p.weaponX += 0.06 * strike;
      if (prog > 0.72) {
        oSh[0] = -1.3;
        oSh[2] = (wh ? 0.18 : -0.18) + 0.5 * strike;
        oFore[0] = -0.25;
      }
      break;
    }
    case 'crossbowShot': {
      wSh[0] = -0.45 - 0.9 * wind + 1.35 * strike;
      wFore[0] = -0.55 + 0.35 * strike;
      oSh[0] = -0.5 - 0.9 * wind + 1.2 * strike;
      oSh[2] = (wh ? 0.25 : -0.25);
      oFore[0] = -1.0 + 0.5 * strike;
      p.bodyPitch += -0.12 * strike;
      p.bodyZ -= 0.07 * strike;
      p.weaponX += -0.2 * strike;
      break;
    }
    case 'staffCast': {
      wSh[0] = -0.3 - 0.7 * wind - 1.0 * strike;
      wSh[2] = -0.1;
      wFore[0] = -0.4 + 0.35 * strike;
      oSh[0] = -0.55 - 0.55 * wind;
      oSh[2] = 0.35;
      p.bodyYaw += -0.12 * wind + 0.18 * strike;
      p.weaponX += -0.15 * wind + 0.3 * strike;
      break;
    }
    case 'brushCast': {
      p.bodyYaw += -0.45 * wind + 0.85 * strike - 0.35 * rec;
      wSh[0] = -0.4 - 0.75 * wind + 0.15 * strike;
      wSh[2] = -0.2 - 0.55 * wind + 0.9 * strike;
      wFore[0] = -0.75 - 0.5 * wind;
      oSh[0] += 0.2 * wind;
      p.weaponZ += 1.2 * strike;
      break;
    }
    case 'fanCast': {
      p.bodyYaw += -0.35 * wind + 0.85 * strike - 0.4 * rec;
      wSh[0] = -0.7 - 0.55 * wind + 0.3 * strike;
      wSh[2] = -0.2 - 0.85 * wind + 1.35 * strike;
      wFore[0] = -0.9 - 0.3 * wind;
      p.weaponZ += 1.5 * strike;
      oSh[2] = 0.55 * strike;
      p.bodyRoll += 0.1 * strike;
      break;
    }
    case 'shieldBash':
    default: {
      p.bodyYaw += -0.3 * wind + 0.55 * strike;
      wSh[0] = -0.65 - 0.45 * wind - 0.55 * strike;
      wSh[2] = (wh ? -0.3 : 0.3) - 0.15 * wind;
      wFore[0] = -1.15 + 0.35 * strike;
      p.weaponX += -0.25 * wind + 0.45 * strike;
      oSh[0] += 0.25 * wind - 0.2 * strike;
      p.bodyPitch += 0.05 * strike;
      break;
    }
  }

  // 普攻残影/斩击由调用方生成；此处给一点点挤压
  if (prog > 0.3 && prog < 0.62) {
    p.bodyY -= 0.02;
    p.headScale = 1.02;
  }
}

// ---------------------------------------------------------------
// 施法动作
// ---------------------------------------------------------------
function applyCast(u, m, art, p, a, t) {
  const dur = a.castMax || 0.55;
  const prog = clamp(1 - a.cast / dur);
  const style = (art.casts && art.casts[a.castSkill || 0]) || 'swordWave';
  const wind = smooth(prog / 0.42);
  const release = smooth((prog - 0.34) / 0.3);
  const rec = smooth((prog - 0.72) / 0.28);
  const wh = (art.model && art.model.weaponHand) || 0;
  const wSh = wh === 0 ? p.shL : p.shR;
  const wFore = wh === 0 ? p.foreL : p.foreR;
  const oSh = wh === 0 ? p.shR : p.shL;
  const oFore = wh === 0 ? p.foreR : p.foreL;

  // 起手整体后仰 / 蓄力
  p.bodyPitch += -0.12 * wind + 0.18 * release;
  p.bodyY -= 0.04 * wind;

  switch (style) {
    case 'swordWave':
    case 'fireSlash': {
      p.bodyYaw += -0.6 * wind + 1.15 * release - 0.5 * rec;
      wSh[0] = -0.35 - 2.0 * wind + 1.1 * release;
      wSh[2] = -0.2 - 0.55 * wind + 1.15 * release;
      wFore[0] = -0.5 - 0.9 * wind + 0.5 * release;
      p.weaponX += -1.0 * wind + 1.8 * release;
      p.weaponZ += 1.5 * wind - 2.4 * release;
      oSh[0] += 0.45 * wind - 0.6 * release;
      p.headY += 0.25 * release;
      break;
    }
    case 'blinkStep':
    case 'shadowDash':
    case 'fireCharge':
    case 'charge': {
      p.bodyPitch += 0.22 * wind;
      p.bodyY -= 0.08 * wind;
      p.hipL[0] += 0.45 * wind;
      p.hipR[0] -= 0.35 * wind;
      p.kneeL += 0.55 * wind;
      wSh[0] = 0.5 * wind - 0.8 * release;
      oSh[0] = 0.6 * wind;
      p.bodyZ += 0.18 * release;
      break;
    }
    case 'auraSpin':
    case 'vortex':
    case 'tempest': {
      p.bodyY += 0.16 * Math.sin(prog * Math.PI);
      p.bodyYaw += TAU * (0.6 * release + 0.35 * rec);
      wSh[0] = -0.4 - 1.5 * wind;
      wSh[2] = -0.2 - 1.1 * wind;
      wFore[0] = -0.6 - 0.8 * wind;
      oSh[0] = -0.2 - 1.25 * wind;
      oSh[2] = 0.9 * wind;
      p.weaponX += 1.2 * wind;
      p.headZ += 0.2 * release;
      break;
    }
    case 'swordRain':
    case 'meteor':
    case 'starFall':
    case 'avatar': {
      p.bodyY += 0.28 * easeOut(prog) * (1 - rec * 0.5);
      p.bodyPitch += -0.22 * wind;
      wSh[0] = -0.4 - 2.5 * wind;
      wSh[2] = -0.3;
      wFore[0] = -0.5;
      oSh[0] = -0.3 - 2.3 * wind;
      oSh[2] = 0.4;
      oFore[0] = -0.6;
      p.headX -= 0.25 * wind;
      p.weaponX += 1.6 * wind;
      p.bodyYaw += 0.4 * rec;
      break;
    }
    case 'starPush':
    case 'iceBeam': {
      p.bodyPitch += -0.15 * wind + 0.2 * release;
      wSh[0] = -0.4 - 1.4 * wind - 1.1 * release;
      wSh[2] = -0.12;
      wFore[0] = -0.5 + 0.35 * release;
      oSh[0] = -0.55 - 1.25 * wind - 1.0 * release;
      oSh[2] = 0.28;
      oFore[0] = -0.8 + 0.4 * release;
      p.bodyZ -= 0.08 * release;
      p.weaponX += 0.3 * release;
      break;
    }
    case 'starZone':
    case 'ward':
    case 'healField': {
      p.bodyY += 0.03;
      wSh[0] = -0.5 - 0.9 * wind;
      wSh[2] = -0.2 - 0.9 * wind;
      wFore[0] = -1.1;
      oSh[0] = -0.4 - 0.9 * wind;
      oSh[2] = 0.5 + 0.5 * wind;
      oFore[0] = -1.2;
      p.headX += 0.1 * wind;
      p.weaponZ += 1.8 * release;
      break;
    }
    case 'blink':
    case 'vanish':
    case 'snowCloak':
    case 'wingGuard':
    case 'brace':
    case 'shell': {
      p.bodyY -= 0.06 * wind;
      p.bodyPitch += 0.1 * wind;
      p.hipL[0] += 0.25 * wind;
      p.hipR[0] -= 0.2 * wind;
      p.kneeL += 0.4 * wind;
      wSh[0] = -0.5 - 0.9 * wind;
      wSh[2] = (wh ? -0.3 : 0.3) - 0.2 * wind;
      oSh[0] = -0.4 - 0.8 * wind;
      oSh[2] = (wh ? 0.3 : -0.3) + 0.2 * wind;
      wFore[0] = -1.2;
      oFore[0] = -1.0;
      break;
    }
    case 'bowCharge':
    case 'sunShot': {
      wSh[0] = -0.3 - 1.35 * wind;
      wSh[2] = (wh ? -0.2 : 0.2);
      wFore[0] = -0.3;
      oSh[0] = -0.3 - 1.7 * wind;
      oSh[2] = (wh ? 0.2 : -0.2) - 0.3 * wind;
      oFore[0] = -0.5 - 1.7 * wind;
      p.bodyYaw += -0.4 * wind + 0.55 * release;
      p.bodyPitch += -0.1 * wind + 0.12 * release;
      if (prog > 0.7) {
        oSh[0] = -1.2;
        oSh[2] = (wh ? 0.2 : -0.2) + 0.6 * release;
        oFore[0] = -0.2;
      }
      break;
    }
    case 'arrowRain': {
      wSh[0] = -0.2 - 2.2 * wind;
      wSh[2] = (wh ? -0.25 : 0.25);
      wFore[0] = -0.4;
      oSh[0] = -0.2 - 2.0 * wind;
      oSh[2] = (wh ? 0.25 : -0.25);
      p.bodyPitch += -0.28 * wind;
      p.headX -= 0.3 * wind;
      break;
    }
    case 'windBuff': {
      p.bodyY += 0.1 * smooth(prog);
      p.bodyYaw += 0.6 * release;
      wSh[0] = -0.4 - 1.3 * wind;
      wSh[2] = -0.3 - 0.9 * wind;
      oSh[0] = -0.2 - 1.5 * wind;
      oSh[2] = 0.9 * wind;
      p.headX -= 0.15 * wind;
      break;
    }
    case 'shadowKill': {
      p.bodyPitch += 0.28 * wind;
      p.bodyY -= 0.1 * wind;
      p.bodyYaw += -0.8 * wind + 1.7 * release;
      wSh[0] = 0.2 - 1.8 * release;
      wSh[2] = -0.5;
      wFore[0] = -1.2 + 0.8 * release;
      oSh[0] = -1.6 * release;
      p.weaponX += -1.2 * release;
      break;
    }
    case 'throw': {
      p.bodyYaw += -0.6 * wind + 0.9 * release;
      wSh[0] = -0.3 - 1.5 * wind + 0.6 * release;
      wSh[2] = -0.4 - 0.4 * wind;
      wFore[0] = -0.8 - 1.1 * wind + 1.6 * release;
      oSh[0] += 0.3 * wind;
      p.weaponX += 1.2 * release;
      break;
    }
    case 'shieldSlam':
    case 'quake':
    case 'earthShatter': {
      const leap = style === 'earthShatter' ? Math.sin(clamp(prog / 0.6) * Math.PI) : 0;
      p.bodyY += leap * 0.45;
      p.bodyPitch += -0.18 * wind + 0.35 * release;
      wSh[0] = -0.7 - 1.35 * wind + 0.4 * release;
      wSh[2] = (wh ? -0.3 : 0.3) - 0.2 * wind;
      wFore[0] = -1.2 - 0.5 * wind + 0.55 * release;
      p.weaponX += -0.4 * wind + 1.1 * release;
      oSh[0] += 0.2 * wind - 0.3 * release;
      p.hipL[0] += 0.25 * release;
      p.hipR[0] += 0.25 * release;
      p.kneeL += 0.35 * release;
      p.kneeR += 0.35 * release;
      break;
    }
    case 'brushStroke': {
      p.bodyYaw += -0.7 * wind + 1.35 * release - 0.6 * rec;
      wSh[0] = -0.3 - 1.1 * wind + 0.45 * release;
      wSh[2] = -0.2 - 0.8 * wind + 1.4 * release;
      wFore[0] = -0.7 - 0.7 * wind;
      oSh[0] += 0.3 * wind - 0.4 * release;
      p.weaponZ += 2.0 * release;
      p.bodyRoll += 0.12 * release;
      break;
    }
    case 'bloom':
    case 'flameAura': {
      p.bodyY += 0.12 * smooth(prog);
      p.bodyYaw += 0.3 * release;
      p.bodyPitch += -0.1 * wind;
      p.shL[0] = -0.3 - 1.9 * wind;
      p.shL[2] = 0.8 * wind;
      p.shR[0] = -0.3 - 1.9 * wind;
      p.shR[2] = -0.8 * wind;
      p.foreL[0] = -0.4;
      p.foreR[0] = -0.4;
      break;
    }
    case 'fanWave': {
      p.bodyYaw += -0.5 * wind + 1.2 * release - 0.5 * rec;
      wSh[0] = -0.7 - 0.8 * wind + 0.2 * release;
      wSh[2] = -0.2 - 1.1 * wind + 1.6 * release;
      wFore[0] = -0.9;
      p.weaponZ += 2.0 * release;
      oSh[2] = 0.8 * release;
      p.bodyRoll += 0.14 * release;
      break;
    }
    case 'frostShot':
    case 'trap': {
      if (style === 'trap') {
        p.bodyY -= 0.12 * wind;
        p.kneeL += 0.6 * wind;
        p.kneeR += 0.45 * wind;
        p.hipL[0] += 0.35 * wind;
        p.hipR[0] += 0.3 * wind;
        wSh[0] = -0.4 - 0.9 * wind;
        wFore[0] = -1.2;
      } else {
        p.bodyYaw += -0.25 * wind + 0.35 * release;
        wSh[0] = -0.45 - 1.2 * wind + 1.2 * release;
        wFore[0] = -0.6 + 0.2 * release;
        oSh[0] = -0.5 - 1.0 * wind + 1.0 * release;
        p.bodyPitch += -0.08 * wind;
      }
      break;
    }
    default: {
      p.bodyYaw += -0.3 * wind + 0.6 * release;
      wSh[0] = -0.4 - 1.3 * wind + 0.8 * release;
      wFore[0] = -0.6 - 0.4 * wind;
      p.weaponX += 0.5 * release;
      break;
    }
  }

  // 终极技能的浮空与光环
  if (a.castSkill === 3) {
    p.bodyY += 0.1 * easeOut(prog);
  }
}

// ---------------------------------------------------------------
// 受击 / 眩晕 / 回城 / 出生 / 阵亡
// ---------------------------------------------------------------
function applyHit(u, m, art, p, a) {
  const max = a.hitMax || 0.24;
  const e = 1 - clamp(a.hitT / max);
  const heavy = (art.gait && art.gait.heavy) || 0;
  const k = Math.sin(e * Math.PI) * (1 - e * 0.35) * (1 - heavy * 0.3);
  const dir = a.hitDir || 0;
  p.bodyPitch -= 0.16 * k * Math.cos(dir);
  p.bodyRoll += 0.12 * k * Math.sin(dir);
  p.bodyY += 0.03 * k;
  p.headX -= 0.18 * k;
  p.headZ += 0.12 * k * Math.sin(dir);
  p.shL[0] += 0.25 * k;
  p.shR[0] += 0.25 * k;
  p.shL[2] += 0.12 * k;
  p.shR[2] -= 0.12 * k;
  p.headScale = 1 + 0.03 * k;
}

function applyStun(u, m, art, p, t, dt) {
  const heavy = (art.gait && art.gait.heavy) || 0;
  const glide = (art.gait && art.gait.glide) || 0;
  const w = Math.sin(t * 14) * (0.12 - heavy * 0.035);
  p.bodyY += glide * 0.08;
  p.bodyRoll += w;
  p.bodyYaw += Math.sin(t * 8.4) * 0.08;
  p.bodyPitch += 0.08;
  p.headZ += Math.sin(t * 11) * 0.18;
  p.headX += 0.15;
  p.shL[0] += 0.3;
  p.shR[0] += 0.3;
  p.kneeL += 0.2;
  p.kneeR += 0.2;
  if (Math.random() < dt * 5) {
    spawnParticles(u.pos, {
      count: 1, color: 0xffe08a, speed: 0.7, lifeTime: 0.6, size: 0.28,
      yOff: 2.5, gravity: 0.6, spread: 0.4, floor: false,
    });
  }
}

function applyRecall(u, m, art, p, t, dt) {
  p.bodyY += 0.16;
  p.bodyPitch += -0.06;
  p.headX += -0.12;
  p.hipL[0] += 0.35;
  p.hipR[0] += 0.28;
  p.kneeL += 0.85;
  p.kneeR += 0.7;
  p.shL[0] -= 0.5;
  p.shR[0] -= 0.35;
  p.shL[2] += 0.3;
  p.shR[2] -= 0.2;
  if (Math.random() < dt * 10) {
    spawnParticles(u.pos, {
      count: 1, color: u.def.accent, speed: 1.2, lifeTime: 1.0, size: 0.32,
      yOff: 0.3 + Math.random() * 1.8, gravity: 1.4, spread: 0.5, floor: false,
    });
  }
}

function applySpawn(u, m, art, p, s) {
  const e = easeOut(s);
  p.bodyY += (1 - e) * -0.15;
  p.bodyPitch += (1 - e) * 0.35;
  p.kneeL += (1 - e) * 1.1;
  p.kneeR += (1 - e) * 0.9;
  p.hipL[0] += (1 - e) * 0.35;
  p.hipR[0] += (1 - e) * 0.3;
  p.shL[0] += (1 - e) * 0.6;
  p.shR[0] += (1 - e) * 0.55;
  p.headX += (1 - e) * 0.25;
  if (s < 0.15 && !u.anim._spawnFx) {
    u.anim._spawnFx = true;
  }
}

function animateDeath(u, m, art, dt) {
  const a = u.anim;
  a.dead = Math.min(1, (a.dead || 0) + dt * 2.0);
  const e = easeOut(a.dead);
  const style = art.death || 'kneel';
  const p = basePose(art);

  switch (style) {
    case 'dissolve': {
      p.bodyY += 0.25 * e;
      p.bodyPitch += -0.5 * e;
      p.bodyYaw += 0.5 * e;
      p.hipL[0] += 0.5 * e;
      p.kneeL += 1.2 * e;
      m.body.scale.setScalar(Math.max(0.01, 1 - e * 0.85));
      break;
    }
    case 'embers': {
      p.bodyY += 0.1 * e;
      p.bodyPitch += -0.7 * e;
      p.bodyYaw += 0.3 * e;
      m.body.scale.setScalar(Math.max(0.01, 1 - e * 0.75));
      break;
    }
    case 'feathers': {
      p.bodyY += 0.7 * e;
      p.bodyPitch += -0.35 * e;
      p.bodyRoll += 0.5 * e;
      m.body.scale.setScalar(Math.max(0.01, 1 - e * 0.5));
      break;
    }
    case 'shadow':
    case 'ink':
    case 'sink': {
      p.bodyY -= 0.65 * e;
      p.bodyPitch += 0.45 * e;
      p.kneeL += 0.8 * e;
      p.kneeR += 0.6 * e;
      m.body.scale.setScalar(Math.max(0.01, 1 - e * 0.35));
      break;
    }
    case 'shatter': {
      if (e < 0.55) {
        p.bodyPitch += 0.1;
        p.bodyRoll += Math.sin(a.t * 30) * 0.06;
      } else {
        p.bodyPitch += 0.9 * ((e - 0.55) / 0.45);
        m.body.scale.setScalar(Math.max(0.01, 1 - (e - 0.55) * 2));
      }
      break;
    }
    case 'topple': {
      p.bodyPitch += -1.4 * e;
      p.bodyRoll += 0.3 * e;
      p.hipL[0] += 0.4 * e;
      p.hipR[0] += 0.2 * e;
      p.kneeL += 0.9 * e;
      break;
    }
    case 'kneel':
    default: {
      if (e < 0.55) {
        p.kneeL += 1.2 * e;
        p.kneeR += 0.9 * e;
        p.bodyY -= 0.25 * e;
        p.bodyPitch += 0.3 * e;
        p.headX += 0.3 * e;
      } else {
        const e2 = (e - 0.55) / 0.45;
        p.kneeL += 1.2;
        p.kneeR += 0.9;
        p.bodyY -= 0.25 + 0.3 * e2;
        p.bodyPitch += 0.3 - 1.5 * e2;
        p.headX += 0.3 + 0.4 * e2;
      }
      break;
    }
  }

  applyPose(u, m, art, p, a.t, dt, true);
  deathBurst(u, m, art, a, e, style);
}

function deathBurst(u, m, art, a, e, style) {
  const flags = a._deathFx || (a._deathFx = {});
  const color = u.def.accent || u.def.color || 0xffffff;
  if (!flags.a && e > 0.1) {
    flags.a = true;
    const map = {
      dissolve: 0xb9a6ff, embers: 0xff8a4d, feathers: 0x9fffe6, shadow: 0x8a6bff,
      ink: 0x3a5f5a, sink: 0xbfe88a, shatter: 0xbfe8ff, topple: 0xc8a46a,
    };
    const c = map[style] || color;
    spawnParticles(u.pos, { count: 26, color: c, speed: 3.2, lifeTime: 1.0, size: 0.4, yOff: 1.0, gravity: style === 'feathers' ? 0.8 : -4, spread: 1.0 });
    ringPulse(u.pos, { color: c, radius: 3.4, duration: 0.8, opacity: 0.5 });
  }
  if (!flags.b && e > 0.55) {
    flags.b = true;
    if (style === 'embers' || style === 'feathers') {
      spawnParticles(u.pos, { count: 20, color, speed: 5, lifeTime: 0.9, size: 0.35, yOff: 1.2, gravity: 2.0, spread: 0.8 });
    } else if (style === 'shatter') {
      spawnParticles(u.pos, { count: 28, color: 0xdff4ff, speed: 6, lifeTime: 0.7, size: 0.3, yOff: 1.2, gravity: -7, spread: 1.0 });
    } else if (style === 'topple' || style === 'kneel') {
      groundCrack(u.pos, color, 2.6, 1.6);
      spawnParticles(u.pos, { count: 14, color: 0xffffff, speed: 3, lifeTime: 0.5, size: 0.35, yOff: 0.15, gravity: -5, spread: 0.9 });
    }
  }
}

// ---------------------------------------------------------------
// 姿态应用
// ---------------------------------------------------------------
function applyPose(u, m, art, p, t, dt, dead = false) {
  const body = m.body;
  body.position.set(0, p.bodyY, p.bodyZ);
  body.rotation.set(p.bodyPitch, p.bodyYaw, p.bodyRoll);

  if (m.legs && m.legs.length >= 2) {
    setRot(m.legs[0], p.hipL);
    setRot(m.legs[1], p.hipR);
    if (m.legs[0].children[1]) m.legs[0].children[1].rotation.x = -p.kneeL;
    if (m.legs[1].children[1]) m.legs[1].children[1].rotation.x = -p.kneeR;
  }

  if (m.arms && m.arms.length >= 2) {
    setRot(m.arms[0].shoulder, p.shL);
    setRot(m.arms[1].shoulder, p.shR);
    setRot(m.arms[0].fore, p.foreL);
    setRot(m.arms[1].fore, p.foreR);
  }

  if (m.head) {
    m.head.rotation.set(p.headX, p.headY, p.headZ);
    m.head.scale.setScalar(p.headScale);
  }

  if (m.weapon) {
    const base = m.weaponBase || [0.2, 0, 0];
    m.weapon.rotation.set(base[0] + p.weaponX, base[1] + p.weaponY, base[2] + p.weaponZ);
  }
  if (m.weapon2) {
    const base = m.weapon2Base || [0.2, 0, 0];
    m.weapon2.rotation.set(base[0] + p.weaponX, base[1] + p.weaponY, base[2] - p.weaponZ);
  }

  // 裙摆/披风基础摆动
  if (m.skirt) {
    m.skirt.rotation.x = (p.bodyPitch || 0) * 0.25 + (u.anim.run || 0) * 0.08;
    m.skirt.scale.y = 1 - Math.abs(p.bodyPitch || 0) * 0.06;
  }
  if (m.cape) {
    m.cape.rotation.x = 0.06 + (u.anim.run || 0) * 0.18 - (p.bodyPitch || 0) * 0.3;
    m.cape.rotation.z = Math.sin(t * 1.3 + u.id) * 0.03;
  }
  if (m.capeGeo) wavePlane(m.capeGeo, t, 0.055 + (u.anim.run || 0) * 0.14, u.anim.run || 0);
}

function setRot(obj, arr) {
  if (!obj) return;
  obj.rotation.set(arr[0], arr[1], arr[2]);
}

// ---------------------------------------------------------------
// 签名特效 / 配件动画
// ---------------------------------------------------------------
function applySignature(u, m, art, t, dt) {
  const ex = m.extras;
  if (!ex) return;
  const run = u.anim.run || 0;
  const color = u.def.accent || u.def.color || 0xffffff;

  // 通用：布料
  if (ex.ribbons) {
    ex.ribbons.forEach((r, i) => {
      if (r.geo) wavePlane(r.geo, t + i * 0.7, 0.045 + run * 0.08, run);
      if (r.mesh) {
        r.mesh.rotation.x = 0.1 + Math.sin(t * 2.2 + i) * 0.12 + run * 0.35;
        r.mesh.rotation.z = Math.sin(t * 1.6 + i * 1.3) * 0.12;
      }
    });
  }
  if (ex.scarf && ex.scarf.geo) wavePlane(ex.scarf.geo, t, 0.07 + run * 0.16, run);
  if (ex.bannerFlag && ex.bannerFlag.geo) wavePlane(ex.bannerFlag.geo, t * 1.4, 0.08 + run * 0.1, run, 2.2);

  switch (art.sig) {
    case 'stars': {
      if (ex.orbs) {
        ex.orbs.forEach((o, i) => {
          const a = t * (0.8 + i * 0.12) + (i * TAU) / 3;
          const r = 0.72 + Math.sin(t * 1.4 + i) * 0.08;
          o.group.position.set(Math.cos(a) * r, 1.15 + Math.sin(t * 1.8 + i * 2.1) * 0.22 + i * 0.12, Math.sin(a) * r);
          o.group.rotation.y = t * 1.6 + i;
          o.group.rotation.x = t * 0.9;
        });
      }
      if (ex.halo) ex.halo.rotation.z += dt * 0.8;
      if (ex.staffRings) ex.staffRings.forEach((r, i) => { r.rotation.z += dt * (i % 2 ? -1.4 : 1.1); });
      if (Math.random() < dt * 3) {
        spawnParticles(u.pos, { count: 1, color, speed: 0.5, lifeTime: 0.9, size: 0.2, yOff: 1.4 + Math.random() * 0.8, gravity: 0.5, spread: 0.7, floor: false });
      }
      break;
    }
    case 'wind': {
      if (ex.ribbons) {
        ex.ribbons.forEach((r, i) => {
          r.mesh && (r.mesh.rotation.z = Math.sin(t * 2.6 + i) * 0.2 + run * 0.5);
        });
      }
      if (Math.random() < dt * (run > 0.2 ? 8 : 1.6)) {
        spawnParticles(u.pos, {
          count: 1, color, speed: 1.2 + run * 1.5, lifeTime: 0.5, size: 0.24,
          yOff: 0.8 + Math.random() * 1.2, gravity: 0.4, spread: 0.5, dir: new THREE.Vector3(-Math.sin(u.facing || 0), 0.15, -Math.cos(u.facing || 0)), cone: 0.4, floor: false,
        });
      }
      break;
    }
    case 'sunset': {
      if (ex.ponytail) {
        ex.ponytail.rotation.x = 0.25 + Math.sin(t * 3.4) * 0.08 + run * 0.4;
        ex.ponytail.rotation.z = Math.sin(t * 2.1) * 0.1;
      }
      if (ex.scarf) ex.scarf.mesh && (ex.scarf.mesh.rotation.x = 0.2 + run * 0.5);
      if (Math.random() < dt * 1.2) {
        spawnParticles(u.pos, { count: 1, color: 0xffd9a8, speed: 0.5, lifeTime: 0.6, size: 0.18, yOff: 1.8, gravity: -0.2, spread: 0.4, floor: false });
      }
      break;
    }
    case 'shadow': {
      if (ex.scarf) ex.scarf.mesh && (ex.scarf.mesh.rotation.x = 0.3 + run * 0.55);
      if (Math.random() < dt * (run > 0.2 ? 10 : 2.4)) {
        spawnParticles(u.pos, {
          count: 1, color: 0x2a1b3d, speed: 0.8, lifeTime: 0.7, size: 0.3,
          yOff: 0.4 + Math.random() * 1.4, gravity: -0.5, spread: 0.5, floor: false,
        });
      }
      if (u.stealthT > 0 && Math.random() < dt * 8) {
        spawnParticles(u.pos, { count: 1, color: 0x8a6bff, speed: 1.2, lifeTime: 0.5, size: 0.3, yOff: 0.8, gravity: 0, spread: 0.6, floor: false });
      }
      break;
    }
    case 'mountain': {
      if (ex.bannerFlag) ex.bannerFlag.mesh && (ex.bannerFlag.mesh.rotation.z = -0.1 + Math.sin(t * 1.8) * 0.08);
      if (ex.shieldRune) {
        ex.shieldRune.rotation.z += dt * 0.7;
        ex.shieldRune.material.opacity = 0.3 + Math.sin(t * 2.2) * 0.12;
      }
      if (run > 0.4 && Math.random() < dt * 8) {
        spawnParticles(u.pos, { count: 1, color: 0xd8c8a8, speed: 0.7, lifeTime: 0.5, size: 0.4, yOff: 0.05, gravity: -1.5, spread: 0.7 });
      }
      break;
    }
    case 'ink': {
      if (ex.inkDrops) {
        ex.inkDrops.forEach((d, i) => {
          const a = t * 0.9 + (i * TAU) / 3;
          d.position.set(Math.cos(a) * 0.65, 1.35 + Math.sin(t * 1.7 + i * 2) * 0.25, Math.sin(a) * 0.65);
        });
      }
      if (Math.random() < dt * 3) {
        spawnParticles(u.pos, { count: 1, color: 0x9fffd8, speed: 0.6, lifeTime: 0.9, size: 0.22, yOff: 1.2 + Math.random() * 1.0, gravity: 0.4, spread: 0.5, floor: false });
      }
      break;
    }
    case 'ember': {
      if (Math.random() < dt * 14) {
        spawnParticles(u.pos, {
          count: 1, color: Math.random() < 0.5 ? 0xff8a4d : 0xffcf6a, speed: 0.8,
          lifeTime: 0.8, size: 0.3, yOff: 0.4 + Math.random() * 1.5, gravity: 1.6, spread: 0.6, floor: false,
        });
      }
      if (ex.emberGlow) ex.emberGlow.material.opacity = 0.5 + Math.sin(t * 5) * 0.2;
      break;
    }
    case 'feather': {
      if (ex.wings) {
        ex.wings.forEach((w, i) => {
          const flap = Math.sin(t * 2.4 + i * 0.5) * 0.18 + run * 0.25;
          w.rotation.z = (w.userData.side || 1) * (0.25 + flap);
          w.rotation.x = Math.sin(t * 1.6 + i) * 0.06;
        });
      }
      if (ex.ribbons) ex.ribbons.forEach((r, i) => { if (r.mesh) r.mesh.rotation.x = 0.2 + Math.sin(t * 2 + i) * 0.2 + run * 0.4; });
      if (Math.random() < dt * 4) {
        spawnParticles(u.pos, { count: 1, color: 0xb8ffe8, speed: 0.6, lifeTime: 1.1, size: 0.3, yOff: 1.2 + Math.random() * 1.2, gravity: -0.6, spread: 0.6, floor: false });
      }
      break;
    }
    case 'frost': {
      if (ex.snowflake) { ex.snowflake.rotation.y += dt * 1.1; ex.snowflake.rotation.z += dt * 0.5; }
      if (Math.random() < dt * 4) {
        spawnParticles(u.pos, {
          count: 1, color: 0xdff4ff, speed: 0.5, lifeTime: 1.0, size: 0.22,
          yOff: 0.6 + Math.random() * 1.6, gravity: -0.4, spread: 0.7, floor: false,
        });
      }
      break;
    }
    case 'shell': {
      if (ex.shell) ex.shell.rotation.y = Math.sin(t * 0.6) * 0.06;
      if (ex.shellRune) ex.shellRune.material.opacity = 0.22 + Math.sin(t * 1.7) * 0.1;
      if (run > 0.4 && Math.random() < dt * 6) {
        spawnParticles(u.pos, { count: 1, color: 0xbfe88a, speed: 0.6, lifeTime: 0.5, size: 0.36, yOff: 0.05, gravity: -1.2, spread: 0.7 });
      }
      break;
    }
    default:
      break;
  }
}

function wavePlane(geo, t, amp, run, speed = 3) {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const z = Math.sin(t * speed + y * 3.0 + x * 2.2) * amp
      + Math.sin(t * (speed * 1.7) + x * 5.0) * amp * 0.45
      + run * 0.16 * (0.5 - y);
    pos.setZ(i, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

// ---------------------------------------------------------------
// 通用视觉（光环、护盾、受击闪白）
// ---------------------------------------------------------------
function updateCommon(u, m, art, dt, fade = 0) {
  const t = u.anim.t || 0;
  const alive = u.alive ? 1 : 0;
  if (m.flash) {
    const hit = u.anim.hitT > 0 ? Math.min(1, u.anim.hitT / 0.18) : 0;
    m.flash.material.opacity = hit * 0.85 * (1 - fade);
    if (hit > 0) m.flash.scale.setScalar(1 + hit * 0.1);
  }
  if (m.ring) {
    const pulse = 0.9 + Math.sin(t * 2.4) * 0.12;
    m.ring.scale.setScalar(pulse);
    m.ring.material.opacity = (0.3 - fade * 0.2) * (0.8 + Math.sin(t * 1.8) * 0.2);
  }
  if (m.runeRing) {
    m.runeRing.rotation.z += dt * 0.9;
    m.runeRing.material.opacity = (0.15 - fade * 0.1) * (0.7 + Math.sin(t * 2) * 0.3);
  }
  if (m.shieldBubble) {
    const on = (u.shield || 0) > 0 && u.alive;
    const target = on ? 0.16 + Math.sin(t * 3.2) * 0.04 : 0;
    m.shieldBubble.material.opacity = lerp(m.shieldBubble.material.opacity, target, Math.min(1, dt * 8));
    if (on) {
      m.shieldBubble.rotation.y += dt * 0.5;
      m.shieldBubble.scale.setScalar(1 + Math.sin(t * 2.4) * 0.015);
    }
  }
  if (m.castAura) {
    m.castAura.rotation.z += dt * 1.2;
    const on = u.anim.cast > 0;
    m.castAura.material.opacity = lerp(m.castAura.material.opacity, on ? 0.5 : 0, Math.min(1, dt * 10));
  }
  if (m.auraLight) {
    m.auraLight.intensity = (u.anim.cast > 0 ? 1.4 : 0.5) + Math.sin(t * 2) * 0.15;
  }
}

function approachAngle(cur, target, k) {
  let d = ((target - cur + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return cur + d * k;
}
