export const TEAM_BLUE = 0;
export const TEAM_RED = 1;
export const TEAM_COLOR = { 0: 0x3fb6ff, 1: 0xff6a4d };
export const TEAM_CSS = { 0: '#3fb6ff', 1: '#ff6a4d' };
export const TEAM_NAME = { 0: '蓝方', 1: '红方' };

export const XP_TABLE = [0, 190, 440, 760, 1150, 1620, 2180, 2820, 3550];

export const HEROES = [
  {
    id: 'changfeng',
    name: '长风',
    title: '剑影随风',
    role: '战士',
    roleEn: 'FIGHTER',
    tags: ['近战', '突进'],
    portrait: 'assets/heroes/changfeng.jpg',
    colors: {
      cloth: 0xe9eff8, armor: 0x1e3f7c, trim: 0xd7ae63, hair: 0x121a26,
      skin: 0xf3cfb0, accent: 0x4fe3ff, weapon: 0xbfe9ff,
    },
    weapon: 'sword',
    stats: {
      hp: 1250, hpReg: 11, mp: 380, mpReg: 9, atk: 78, armor: 42, magicRes: 32,
      speed: 8.4, range: 2.7, atkInterval: 0.82, hpGrow: 118, atkGrow: 8.5,
    },
    ratings: { survive: 3, damage: 4, mobility: 4, difficulty: 2 },
    passive: { name: '风痕', desc: '每第 3 次普攻附带 60(+40%攻击) 真实伤害' },
    skills: [
      { key: 'Q', name: '破风斩', icon: '斩', cd: 7, cost: 40, type: 'dash',
        dist: 7.5, width: 2.3, dmg: 130, ratio: 0.75, slow: 0.25, slowTime: 1.2,
        desc: '向前突进，斩击路径上所有敌人并减速' },
      { key: 'W', name: '回风剑阵', icon: '阵', cd: 9, cost: 45, type: 'ring',
        radius: 4.6, dmg: 115, ratio: 0.8, slow: 0.3, slowTime: 1.6,
        desc: '以自身为中心爆发剑气，伤害并减速周围敌人' },
      { key: 'E', name: '勇者之心', icon: '勇', cd: 15, cost: 50, type: 'shield',
        shield: 200, shieldRatio: 4, atkSpeed: 0.35, speed: 0.12, duration: 4,
        desc: '获得护盾，并提升攻速与移速 4 秒' },
      { key: 'R', name: '万剑归一', icon: '归', cd: 42, cost: 100, type: 'rain',
        radius: 5.6, duration: 3.6, tick: 0.45, dmg: 52, ratio: 0.35, aim: 'point',
        desc: '在指定区域召唤五段剑雨，持续造成伤害' },
    ],
  },
  {
    id: 'xuanji',
    name: '玄机',
    title: '紫焰星盘',
    role: '法师',
    roleEn: 'MAGE',
    tags: ['远程', '爆发'],
    portrait: 'assets/heroes/xuanji.jpg',
    colors: {
      cloth: 0x3a1f63, armor: 0x6a3fa0, trim: 0xd9b25c, hair: 0x171323,
      skin: 0xf6d6bb, accent: 0xb45cff, weapon: 0xf0c46a,
    },
    weapon: 'staff',
    stats: {
      hp: 1000, hpReg: 7, mp: 620, mpReg: 15, atk: 62, armor: 26, magicRes: 30,
      speed: 7.8, range: 9.6, atkInterval: 1.05, hpGrow: 88, atkGrow: 9.5,
    },
    ratings: { survive: 2, damage: 5, mobility: 3, difficulty: 3 },
    passive: { name: '紫焰', desc: '技能命中敌人叠加星纹，每 3 层触发一次额外法术伤害' },
    skills: [
      { key: 'Q', name: '炎爆', icon: '炎', cd: 6, cost: 55, type: 'projectile',
        speed: 24, radius: 0.95, dmg: 150, ratio: 0.6, magic: true,
        explode: 2.6, explodeDmg: 105, explodeRatio: 0.45,
        desc: '发射火球，命中后爆炸造成范围法术伤害' },
      { key: 'W', name: '霜华禁域', icon: '霜', cd: 10, cost: 65, type: 'ground',
        radius: 3.6, delay: 0.45, dmg: 110, ratio: 0.55, magic: true,
        slow: 0.45, slowTime: 2, aim: 'point',
        desc: '在指定位置降下寒霜，伤害并大幅减速' },
      { key: 'E', name: '灵风步', icon: '灵', cd: 12, cost: 40, type: 'blink',
        dist: 6.5, speed: 0.28, duration: 2, desc: '瞬移一段距离并提升移速' },
      { key: 'R', name: '陨星天罚', icon: '陨', cd: 48, cost: 120, type: 'rain',
        radius: 6, duration: 3, tick: 0.55, dmg: 92, ratio: 0.5, magic: true,
        slow: 0.3, slowTime: 1, aim: 'point',
        desc: '在指定区域召唤陨星风暴，持续造成法伤' },
    ],
  },
  {
    id: 'zhuyue',
    name: '逐月',
    title: '银弓映月',
    role: '射手',
    roleEn: 'MARKSMAN',
    tags: ['远程', '持续'],
    portrait: 'assets/heroes/zhuyue.jpg',
    colors: {
      cloth: 0x123a6b, armor: 0x1d5a9e, trim: 0xdbe6f5, hair: 0xe6edf7,
      skin: 0xf7d8c2, accent: 0x8fe4ff, weapon: 0xd7f2ff,
    },
    weapon: 'bow',
    stats: {
      hp: 1030, hpReg: 6, mp: 420, mpReg: 9, atk: 88, armor: 24, magicRes: 24,
      speed: 8.0, range: 10.5, atkInterval: 0.78, hpGrow: 92, atkGrow: 11,
    },
    ratings: { survive: 2, damage: 5, mobility: 3, difficulty: 2 },
    passive: { name: '逐月之矢', desc: '对同一目标连续普攻 3 次，额外造成目标 6% 最大生命的伤害' },
    skills: [
      { key: 'Q', name: '追星箭', icon: '星', cd: 5, cost: 40, type: 'projectile',
        speed: 32, radius: 0.7, dmg: 145, ratio: 0.85, pierce: 3,
        desc: '射出可穿透多个敌人的强弓之箭' },
      { key: 'W', name: '月华箭雨', icon: '雨', cd: 11, cost: 60, type: 'rain',
        radius: 4.6, duration: 3, tick: 0.5, dmg: 42, ratio: 0.3, aim: 'point',
        slow: 0.2, slowTime: 0.8, desc: '在指定区域持续落下箭雨' },
      { key: 'E', name: '疾影步', icon: '疾', cd: 12, cost: 40, type: 'dash',
        dist: 5.5, width: 1.2, dmg: 0, ratio: 0, atkSpeed: 0.3, duration: 3,
        desc: '向前翻滚位移，并获得攻速加成' },
      { key: 'R', name: '满月之矢', icon: '月', cd: 44, cost: 110, type: 'beam',
        range: 22, width: 2.8, dmg: 320, ratio: 1.6,
        desc: '射出贯穿一切的满月巨矢，造成巨额伤害' },
    ],
  },
  {
    id: 'wuhen',
    name: '无痕',
    title: '暗影无痕',
    role: '刺客',
    roleEn: 'ASSASSIN',
    tags: ['近战', '收割'],
    portrait: 'assets/heroes/wuhen.jpg',
    colors: {
      cloth: 0x14121c, armor: 0x2a2140, trim: 0x7b4fd6, hair: 0x0b0912,
      skin: 0xe8c3a6, accent: 0xa855ff, weapon: 0xc07bff,
    },
    weapon: 'daggers',
    stats: {
      hp: 1120, hpReg: 8, mp: 400, mpReg: 9, atk: 92, armor: 28, magicRes: 26,
      speed: 8.9, range: 2.5, atkInterval: 0.75, hpGrow: 102, atkGrow: 11.5,
    },
    ratings: { survive: 2, damage: 5, mobility: 5, difficulty: 4 },
    passive: { name: '影痕', desc: '击杀单位后 3 秒内攻速提升 40%' },
    skills: [
      { key: 'Q', name: '影袭', icon: '袭', cd: 6, cost: 40, type: 'dash',
        dist: 8, width: 1.9, dmg: 135, ratio: 0.7, slow: 0.2, slowTime: 1,
        desc: '化为暗影突进，撕裂路径上的敌人' },
      { key: 'W', name: '毒刃回旋', icon: '毒', cd: 8, cost: 45, type: 'cone',
        count: 3, spread: 0.5, speed: 21, radius: 0.6, dmg: 72, ratio: 0.35,
        poison: 26, poisonTime: 3,
        desc: '掷出三枚淬毒飞刃，造成持续伤害' },
      { key: 'E', name: '隐遁', icon: '隐', cd: 16, cost: 50, type: 'stealth',
        duration: 3, speed: 0.35, desc: '潜入暗影，短时间内隐身并加速' },
      { key: 'R', name: '绝影杀', icon: '绝', cd: 46, cost: 110, type: 'execute',
        range: 16, dmg: 360, ratio: 1.5, bonus: 1.6,
        desc: '瞬移至最近的敌方英雄身后，斩杀残血目标' },
    ],
  },
  {
    id: 'shanhe',
    name: '山河',
    title: '撼地重锤',
    role: '坦克',
    roleEn: 'TANK',
    tags: ['近战', '控制'],
    portrait: 'assets/heroes/shanhe.jpg',
    colors: {
      cloth: 0x2a2118, armor: 0x1d1b1a, trim: 0xc99a3f, hair: 0x1a1614,
      skin: 0xd9a681, accent: 0xffb03a, weapon: 0x8b8073,
    },
    weapon: 'hammer',
    stats: {
      hp: 1620, hpReg: 15, mp: 480, mpReg: 10, atk: 70, armor: 62, magicRes: 40,
      speed: 7.6, range: 2.9, atkInterval: 0.95, hpGrow: 156, atkGrow: 7.5,
    },
    ratings: { survive: 5, damage: 3, mobility: 2, difficulty: 2 },
    passive: { name: '山岳之躯', desc: '生命低于 55% 时获得 16% 伤害减免' },
    skills: [
      { key: 'Q', name: '山河震', icon: '震', cd: 7, cost: 40, type: 'cleave',
        range: 4.2, width: 3, dmg: 150, ratio: 0.8, knockback: 2.6, slow: 0.3, slowTime: 1.2,
        desc: '向前重击，击退并减速命中的敌人' },
      { key: 'W', name: '铁壁', icon: '壁', cd: 15, cost: 55, type: 'aoeShield',
        radius: 8, shield: 220, shieldRatio: 4.5, duration: 4,
        desc: '为自己与附近友军提供护盾' },
      { key: 'E', name: '撼地战吼', icon: '吼', cd: 13, cost: 50, type: 'taunt',
        radius: 6.5, duration: 1.8, slow: 0.25, slowTime: 1.8,
        desc: '战吼嘲讽周围敌人，迫使其攻击自己' },
      { key: 'R', name: '地裂', icon: '裂', cd: 50, cost: 120, type: 'ground',
        radius: 7, delay: 0.65, dmg: 260, ratio: 1.2, knockup: 0.8, slow: 0.4, slowTime: 2, aim: 'point',
        desc: '砸裂大地，对范围内敌人造成重创与击飞' },
    ],
  },
];

export const HERO_BY_ID = Object.fromEntries(HEROES.map((h) => [h.id, h]));

export const MINION_TYPES = {
  melee: {
    hp: 330, atk: 24, armor: 22, magicRes: 10, speed: 4.7, range: 2.3,
    atkInterval: 1.05, radius: 0.5, xp: 48, bounty: 1,
  },
  ranged: {
    hp: 250, atk: 22, armor: 8, magicRes: 10, speed: 4.6, range: 7.2,
    atkInterval: 1.35, radius: 0.48, xp: 52, bounty: 1,
  },
};

export const TOWER_STATS = {
  hp: 4200, atk: 145, armor: 80, magicRes: 70, range: 12.5, atkInterval: 1.15, radius: 1.7,
};

export const CRYSTAL_STATS = { hp: 7200, armor: 56, magicRes: 56, radius: 3.1 };

export const PLAYER_SETTINGS = {
  cameraOffset: { y: 30, z: 27 },
  dmgNumberColors: { physical: '#ffdf6b', magic: '#c891ff', true: '#ffffff', heal: '#63e58a' },
};
