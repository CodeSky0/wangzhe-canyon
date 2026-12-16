export const S = {
  scene: null,
  camera: null,
  renderer: null,
  composer: null,

  started: false,
  over: false,
  paused: false,
  time: 0,
  introT: 0,

  units: [],
  heroes: [],
  minions: [],
  structures: [],
  neutrals: [],
  projectiles: [],
  zones: [],
  floaters: [],
  dangers: [], // 敌方延迟爆发/持续伤害区的预警登记，供 AI 预判躲避

  player: null,
  mouseWorld: { x: 0, z: 0 },
  keys: new Set(),

  waveTimer: 6,
  waveCount: 0,
  nextCampSpawn: 0,
  boss: null,
  bossSpawned: false,

  kills: [0, 0],
  towersDown: [0, 0],
  towersTotal: [6, 6],

  shake: 0,
  hitStop: 0,
  quality: 1,
  fps: 60,
  lowFx: false,
  mobile: false,

  hud: {},
  ui: {},
  fx: {},

  lastKill: null,

  // 可复现随机源：仿真训练时由引擎按 seed 注入 mulberry32；
  // 真实游戏保持 null，rnd() 回落到 Math.random（保留天然随机性/趣味）。
  rng: null,
};

// 游戏逻辑统一随机入口：优先用注入的种子随机流，否则用 Math.random
export function rnd() {
  return S.rng ? S.rng() : Math.random();
}
