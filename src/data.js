// 英雄、技能与地图数据（纯数据层，不依赖 three）

export const TEAM_COLOR = [0x4fc3ff, 0xff6a5a];
export const TEAM_GLOW = [0x9fe8ff, 0xffb0a0];

export const HEROES = [
  {
    id: 'changfeng', name: '长风', title: '青锋剑客', role: '战士', roleTag: '近战 · 爆发',
    color: 0x3f7dff, accent: 0x9fe8ff, hair: 0x1b2333, cloth: 0x2b4c8c, skin: 0xf0c8a8,
    weapon: 'sword', cape: true, scale: 1.0,
    portrait: 'assets/heroes/changfeng_p.jpg',
    stats: { hp: 2350, mp: 420, ad: 112, armor: 34, speed: 9.2, range: 2.4, atk: 0.95 },
    desc: '剑气纵横三万里，一剑光寒十九州。',
    skills: [
      { name: '破风斩', type: 'line', icon: 5, cd: 6, mp: 50, range: 13, radius: 2.2, speed: 26, dmg: 190, color: 0x7fc4ff, desc: '挥出一道剑气，穿透路径上的敌人。' },
      { name: '疾影步', type: 'dash', icon: 2, cd: 9, mp: 45, range: 9, radius: 0, dmg: 110, color: 0x9fe8ff, desc: '向指定方向突进，落点造成伤害。' },
      { name: '剑气护体', type: 'buff', icon: 6, cd: 14, mp: 60, dur: 4, shield: 420, haste: 0.35, color: 0x9fe8ff, desc: '获得护盾与移速，持续 4 秒。' },
      { name: '万剑归宗', type: 'nova', icon: 14, cd: 42, mp: 130, radius: 8.5, dmg: 520, hits: 3, color: 0xbfe6ff, ult: true, desc: '召唤剑阵，对周围敌人造成三段伤害。' },
    ],
  },
  {
    id: 'xuanji', name: '玄机', title: '观星术士', role: '法师', roleTag: '远程 · 控制',
    color: 0x8a5cff, accent: 0xd9b3ff, hair: 0x2a1b3d, cloth: 0x3b2a63, skin: 0xf2cdb2,
    weapon: 'staff', cape: true, scale: 1.0,
    portrait: 'assets/heroes/xuanji_p.jpg',
    stats: { hp: 1900, mp: 620, ad: 78, armor: 22, speed: 8.8, range: 9.5, atk: 1.15 },
    desc: '星移斗转，命数尽在掌中。',
    skills: [
      { name: '星火', type: 'arc', icon: 14, cd: 5, mp: 55, range: 14, radius: 3.2, speed: 24, dmg: 200, color: 0xc9a3ff, desc: '掷出星火，命中后爆炸。' },
      { name: '星阵', type: 'zone', icon: 13, cd: 10, mp: 70, range: 12, radius: 5, dur: 4, dmg: 62, slow: 0.35, color: 0x9a6bff, desc: '在指定区域布下星阵，持续伤害并减速。' },
      { name: '星移', type: 'dash', icon: 2, cd: 13, mp: 50, range: 8, radius: 0, dmg: 0, shield: 260, color: 0xd9b3ff, desc: '瞬移一段距离并获得护盾。' },
      { name: '天罚', type: 'nova', icon: 7, cd: 40, mp: 140, range: 13, radius: 6.5, dmg: 620, delay: 0.8, color: 0xe0c2ff, ult: true, desc: '在指定位置降下星罚，短暂延迟后爆发。' },
    ],
  },
  {
    id: 'zhuyue', name: '朱月', title: '落霞弓手', role: '射手', roleTag: '远程 · 持续',
    color: 0xff8a4d, accent: 0xffd9a8, hair: 0x6b2b2b, cloth: 0x8a3b2a, skin: 0xf3cfae,
    weapon: 'bow', cape: false, scale: 0.98,
    portrait: 'assets/heroes/zhuyue_p.jpg',
    stats: { hp: 1850, mp: 400, ad: 128, armor: 20, speed: 9.0, range: 10.5, atk: 0.78 },
    desc: '箭出如落霞，一矢定山河。',
    skills: [
      { name: '穿云箭', type: 'line', icon: 8, cd: 5, mp: 40, range: 18, radius: 1.5, speed: 34, dmg: 210, pierce: true, color: 0xffc27a, desc: '射出贯穿箭矢，命中多个敌人。' },
      { name: '箭雨', type: 'zone', icon: 12, cd: 9, mp: 65, range: 13, radius: 5.2, dur: 3.5, dmg: 58, slow: 0.3, color: 0xffb066, desc: '在指定区域落下箭雨，持续伤害。' },
      { name: '疾风', type: 'buff', icon: 2, cd: 12, mp: 45, dur: 5, haste: 0.28, aspd: 0.35, color: 0xffd9a8, desc: '提升移速与攻速，持续 5 秒。' },
      { name: '逐日', type: 'beam', icon: 3, cd: 38, mp: 120, range: 22, radius: 1.8, dmg: 680, color: 0xffb066, ult: true, desc: '射出贯穿全场的一箭，造成巨额伤害。' },
    ],
  },
  {
    id: 'wuhen', name: '无痕', title: '暗影刺客', role: '刺客', roleTag: '近战 · 刺杀',
    color: 0x7b4dff, accent: 0xc9b3ff, hair: 0x14121c, cloth: 0x231f36, skin: 0xe8c3a6,
    weapon: 'dagger', cape: true, scale: 0.94,
    portrait: 'assets/heroes/wuhen_p.jpg',
    stats: { hp: 2050, mp: 380, ad: 142, armor: 26, speed: 9.8, range: 2.2, atk: 0.82 },
    desc: '来去无痕，只留一地残影。',
    skills: [
      { name: '暗影突袭', type: 'dash', icon: 5, cd: 7, mp: 45, range: 8.5, radius: 2.6, dmg: 210, color: 0xa98bff, desc: '突进到目标位置并造成伤害。' },
      { name: '毒刃', type: 'line', icon: 4, cd: 6, mp: 40, range: 11, radius: 1.6, speed: 30, dmg: 150, slow: 0.3, color: 0x8affb0, desc: '投出毒刃，减速命中的敌人。' },
      { name: '影遁', type: 'buff', icon: 11, cd: 15, mp: 55, dur: 3.2, haste: 0.45, stealth: true, shield: 180, color: 0x9b7bff, desc: '隐入暗影并提升移速，持续 3.2 秒。' },
      { name: '影杀', type: 'nova', icon: 15, cd: 36, mp: 120, range: 10, radius: 5.5, dmg: 760, color: 0xc9b3ff, ult: true, desc: '瞬身至目标区域，爆发暗影之力。' },
    ],
  },
  {
    id: 'shanhe', name: '山河', title: '镇岳将军', role: '坦克', roleTag: '近战 · 承伤',
    color: 0xd8a24a, accent: 0xffe0a8, hair: 0x2b2016, cloth: 0x4a4030, skin: 0xe8c09c,
    weapon: 'shield', cape: true, scale: 1.16,
    portrait: 'assets/heroes/shanhe_p.jpg',
    stats: { hp: 3250, mp: 420, ad: 96, armor: 58, speed: 8.4, range: 2.5, atk: 1.1 },
    desc: '此身如山，可镇山河。',
    skills: [
      { name: '山崩', type: 'nova', icon: 11, cd: 6, mp: 45, radius: 4.5, dmg: 170, slow: 0.3, color: 0xffcf8a, desc: '震击地面，对周围敌人造成伤害并减速。' },
      { name: '磐石', type: 'buff', icon: 6, cd: 14, mp: 55, dur: 4.5, shield: 700, color: 0xffe0a8, desc: '获得大量护盾，持续 4.5 秒。' },
      { name: '撼地冲撞', type: 'dash', icon: 13, cd: 11, mp: 50, range: 9, radius: 3.4, dmg: 190, stun: 0.6, color: 0xffcf8a, desc: '冲撞并眩晕路径上的敌人。' },
      { name: '大地裂变', type: 'nova', icon: 3, cd: 45, mp: 130, radius: 9, dmg: 540, stun: 0.8, shock: true, color: 0xffd28a, ult: true, desc: '引发大地裂变，范围眩晕与重创。' },
    ],
  },
  {
    id: 'mobai', name: '墨白', title: '杏林墨客', role: '辅助', roleTag: '远程 · 治疗',
    color: 0x4fd6a8, accent: 0xd8fff0, hair: 0x1a2430, cloth: 0xe6eef2, skin: 0xf5d2b4,
    weapon: 'brush', cape: true, scale: 1.0,
    portrait: 'assets/heroes/mobai_p.jpg',
    stats: { hp: 2050, mp: 640, ad: 82, armor: 24, speed: 9.0, range: 9.0, atk: 1.1 },
    desc: '一笔春生，一笔枯荣。',
    skills: [
      { name: '墨痕', type: 'line', icon: 10, cd: 5, mp: 45, range: 13, radius: 2.0, speed: 28, dmg: 160, slow: 0.35, color: 0x8ff0c8, desc: '泼出墨痕，减速命中的敌人。' },
      { name: '回春', type: 'heal', icon: 9, cd: 11, mp: 70, radius: 7, heal: 300, dur: 0.6, color: 0x8fffc0, desc: '为周围友军恢复生命。' },
      { name: '灵盾', type: 'buff', icon: 6, cd: 13, mp: 55, dur: 4, shield: 380, haste: 0.2, ally: true, color: 0xb8ffe0, desc: '为自己与最近友军施加护盾。' },
      { name: '生生不息', type: 'heal', icon: 4, cd: 40, mp: 140, radius: 11, heal: 620, haste: 0.3, color: 0xc8ffe8, ult: true, desc: '大范围治疗友军并提升移速。' },
    ],
  },
  {
    id: 'chixiao', name: '赤霄', title: '焚天战魂', role: '战士', roleTag: '近战 · 范围',
    color: 0xff5a3c, accent: 0xffcf6a, hair: 0x3b1a12, cloth: 0x6b1f16, skin: 0xe8b48c,
    weapon: 'greatsword', cape: true, scale: 1.08,
    portrait: 'assets/heroes/chixiao_p.jpg',
    stats: { hp: 2650, mp: 420, ad: 118, armor: 40, speed: 9.0, range: 2.8, atk: 1.0 },
    desc: '焚尽八荒，唯我独狂。',
    skills: [
      { name: '烈焰斩', type: 'arc', icon: 0, cd: 5, mp: 45, range: 10, radius: 2.4, speed: 22, dmg: 200, color: 0xff8a4d, desc: '挥出火焰剑气，命中后爆燃。' },
      { name: '焚身', type: 'zone', icon: 0, cd: 12, mp: 60, radius: 4.2, dur: 4, dmg: 70, slow: 0.2, color: 0xff6a3c, desc: '周身燃起烈焰，灼烧附近敌人。' },
      { name: '烈焰冲锋', type: 'dash', icon: 2, cd: 10, mp: 50, range: 10, radius: 2.8, dmg: 220, color: 0xff9a5a, desc: '化身烈焰冲锋，撞击敌人。' },
      { name: '天火', type: 'nova', icon: 14, cd: 40, mp: 130, range: 12, radius: 7.5, dmg: 660, delay: 0.5, color: 0xffa04d, ult: true, desc: '召唤天火坠落，造成范围重创。' },
    ],
  },
  {
    id: 'qingluan', name: '青鸾', title: '御风羽仙', role: '法师', roleTag: '远程 · 消耗',
    color: 0x2fd6b0, accent: 0xc8fff0, hair: 0x14232a, cloth: 0x1f6b5c, skin: 0xf3d2b8,
    weapon: 'fan', cape: true, scale: 1.0,
    portrait: 'assets/heroes/qingluan_p.jpg',
    stats: { hp: 1850, mp: 660, ad: 76, armor: 20, speed: 9.2, range: 10.0, atk: 1.1 },
    desc: '扶摇直上，羽化青鸾。',
    skills: [
      { name: '风刃', type: 'line', icon: 2, cd: 4.5, mp: 45, range: 15, radius: 1.8, speed: 32, dmg: 175, pierce: true, color: 0x7fffd8, desc: '射出锐利风刃，可穿透敌人。' },
      { name: '旋风', type: 'zone', icon: 13, cd: 10, mp: 65, range: 12, radius: 5.0, dur: 3.5, dmg: 66, slow: 0.45, color: 0x5ff0c8, desc: '制造旋风领域，持续伤害并大幅减速。' },
      { name: '羽盾', type: 'buff', icon: 12, cd: 13, mp: 50, dur: 4, shield: 320, haste: 0.25, color: 0xb8ffe8, desc: '羽翼护体，获得护盾与移速。' },
      { name: '飓风领域', type: 'zone', icon: 2, cd: 38, mp: 140, range: 12, radius: 8.0, dur: 5, dmg: 120, slow: 0.5, color: 0xa8ffe8, ult: true, desc: '召唤巨大飓风，持续撕裂区域内敌人。' },
    ],
  },
  {
    id: 'bailu', name: '白露', title: '霜华猎手', role: '射手', roleTag: '远程 · 减速',
    color: 0x74c8ff, accent: 0xe8f8ff, hair: 0xdfeaf5, cloth: 0x2f5b8c, skin: 0xf6dcc4,
    weapon: 'crossbow', cape: false, scale: 0.98,
    portrait: 'assets/heroes/bailu_p.jpg',
    stats: { hp: 1820, mp: 420, ad: 130, armor: 20, speed: 9.0, range: 10.8, atk: 0.8 },
    desc: '霜落无声，白露为箭。',
    skills: [
      { name: '霜箭', type: 'line', icon: 1, cd: 5, mp: 40, range: 17, radius: 1.6, speed: 36, dmg: 205, slow: 0.4, color: 0xbfe8ff, desc: '射出寒冰箭，减速命中的敌人。' },
      { name: '冰霜陷阱', type: 'zone', icon: 1, cd: 10, mp: 60, range: 12, radius: 4.8, dur: 4, dmg: 74, slow: 0.55, color: 0x9fdcff, desc: '布下冰霜陷阱，持续伤害与减速。' },
      { name: '雪影', type: 'buff', icon: 12, cd: 12, mp: 45, dur: 5, haste: 0.3, aspd: 0.4, color: 0xdff2ff, desc: '踏雪而行，提升移速与攻速。' },
      { name: '极寒之矢', type: 'beam', icon: 1, cd: 36, mp: 125, range: 24, radius: 2.0, dmg: 700, slow: 0.6, color: 0x9fdcff, ult: true, desc: '射出贯穿战场的极寒之矢。' },
    ],
  },
  {
    id: 'xuanwu', name: '玄武', title: '玄甲镇海', role: '坦克', roleTag: '近战 · 护盾',
    color: 0x7fbf6a, accent: 0xd8ffb0, hair: 0x2a2a1c, cloth: 0x3b4a2a, skin: 0xd8b08c,
    weapon: 'bulwark', cape: true, scale: 1.2,
    portrait: 'assets/heroes/xuanwu_p.jpg',
    stats: { hp: 3450, mp: 440, ad: 92, armor: 66, speed: 8.2, range: 2.6, atk: 1.15 },
    desc: '玄甲如山，镇海平波。',
    skills: [
      { name: '盾击', type: 'nova', icon: 6, cd: 6, mp: 45, radius: 4.0, dmg: 180, slow: 0.35, color: 0xd8ffb0, desc: '盾击地面，伤害并减速周围敌人。' },
      { name: '龟甲', type: 'buff', icon: 11, cd: 14, mp: 55, dur: 5, shield: 820, color: 0xc8ffa8, desc: '展开龟甲护盾，吸收大量伤害。' },
      { name: '地脉', type: 'zone', icon: 13, cd: 11, mp: 60, range: 9, radius: 5.5, dur: 4, dmg: 68, slow: 0.45, color: 0xbfe88a, desc: '引动地脉，持续伤害并减速。' },
      { name: '玄武真身', type: 'buff', icon: 11, cd: 44, mp: 130, dur: 6, shield: 1200, haste: 0.15, nova: 320, radius: 7, color: 0xe8ffb0, ult: true, desc: '化身玄武，获得巨盾并震退周围敌人。' },
    ],
  },
];

export const ROLE_LANES = { 战士: 'top', 刺客: 'top', 法师: 'mid', 射手: 'bot', 辅助: 'bot', 坦克: 'top' };

// ---------------- 5v5 三路地图 ----------------
// 蓝方基地 (-44, 44)，红方基地 (44, -44)（屏幕左下 / 右上）
export const MAP = {
  size: 54,
  blueBase: { x: -44, z: 44 },
  redBase: { x: 44, z: -44 },
  baseRadius: 12,

  lanes: [
    {
      id: 'top', name: '上路',
      points: [{ x: -38, z: 38 }, { x: -38, z: -38 }, { x: 38, z: -38 }],
      towers: [
        { team: 0, x: -38, z: 16, tier: 0 }, { team: 0, x: -38, z: -4, tier: 1 },
        { team: 1, x: 16, z: -38, tier: 0 }, { team: 1, x: -4, z: -38, tier: 1 },
      ],
    },
    {
      id: 'mid', name: '中路',
      points: [{ x: -38, z: 38 }, { x: 38, z: -38 }],
      towers: [
        { team: 0, x: -24, z: 24, tier: 0 }, { team: 0, x: -11, z: 11, tier: 1 },
        { team: 1, x: 24, z: -24, tier: 0 }, { team: 1, x: 11, z: -11, tier: 1 },
      ],
    },
    {
      id: 'bot', name: '下路',
      points: [{ x: -38, z: 38 }, { x: 38, z: 38 }, { x: 38, z: -38 }],
      towers: [
        { team: 0, x: 16, z: 38, tier: 0 }, { team: 0, x: -4, z: 38, tier: 1 },
        { team: 1, x: 38, z: -16, tier: 0 }, { team: 1, x: 38, z: 4, tier: 1 },
      ],
    },
  ],

  // 河道：沿 x+z=0 的斜带
  river: { x1: -52, z1: 52, x2: 52, z2: -52, width: 13 },

  // 野区：4 个野怪营地 + 河道之灵
  camps: [
    { id: 'wolf', name: '影狼', x: -25, z: -6, kind: 'wolf', count: 2, buff: 'atk', color: 0x9f7fff },
    { id: 'golem', name: '岩灵', x: -6, z: -25, kind: 'golem', count: 1, buff: 'shield', color: 0xc8a85a },
    { id: 'hawk', name: '青羽', x: 25, z: 6, kind: 'hawk', count: 2, buff: 'haste', color: 0x5fd6ff },
    { id: 'boar', name: '赤鬃', x: 6, z: 25, kind: 'boar', count: 1, buff: 'atk', color: 0xff8a5a },
  ],
  boss: { id: 'tyrant', name: '暴君', x: 0, z: 0, hp: 7200, spawnAt: 55 },

  bushes: [
    { x: -33, z: 26, r: 3.6 }, { x: -33, z: -12, r: 3.6 }, { x: -26, z: -33, r: 3.4 },
    { x: -12, z: -33, r: 3.2 }, { x: 33, z: -26, r: 3.6 }, { x: 33, z: 12, r: 3.6 },
    { x: 26, z: 33, r: 3.4 }, { x: 12, z: 33, r: 3.2 },
    { x: 9, z: 9, r: 3.2 }, { x: -9, z: -9, r: 3.2 },
    { x: 20, z: -8, r: 3.0 }, { x: -20, z: 8, r: 3.0 },
  ],

  laneWidth: 7.2,
};

// ---------------- 王者风格自动出装 ----------------
// 金币达标后自动购买（成长感 + 保留原版六神装概念），坦克/辅助走防御系
export const ITEM_BUILDS = {
  物理: [
    { name: '疾步之靴', cost: 300, speed: 0.5 },
    { name: '暗影战斧', cost: 950, ad: 30, hp: 200 },
    { name: '泣血之刃', cost: 1100, ad: 40 },
    { name: '破军', cost: 1600, ad: 70 },
    { name: '名刀·司命', cost: 1500, ad: 40, hp: 250 },
    { name: '贤者的庇护', cost: 1800, hp: 400, armor: 30 },
  ],
  坦克: [
    { name: '影忍之足', cost: 300, armor: 15, speed: 0.5 },
    { name: '红莲斗篷', cost: 1000, hp: 400, armor: 20 },
    { name: '不祥征兆', cost: 1300, hp: 500, armor: 40 },
    { name: '魔女斗篷', cost: 1400, hp: 600, armor: 30 },
    { name: '霸者重装', cost: 1700, hp: 900 },
    { name: '贤者的庇护', cost: 1800, hp: 400, armor: 30 },
  ],
};

export function buildKeyFor(role) {
  return (role === '坦克' || role === '辅助') ? '坦克' : '物理';
}

export function lanePathFor(team, laneId) {
  const lane = MAP.lanes.find((l) => l.id === laneId);
  const pts = lane.points.map((p) => ({ x: p.x, z: p.z }));
  if (team === 1) pts.reverse();
  return pts;
}

// 每路每方的防御塔（2 座）
export function towersFor(team, laneId) {
  const lane = MAP.lanes.find((l) => l.id === laneId);
  return lane.towers.filter((t) => t.team === team);
}
