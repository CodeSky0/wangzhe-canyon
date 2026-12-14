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
};
