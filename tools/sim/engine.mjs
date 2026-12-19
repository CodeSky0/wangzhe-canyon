// 王者峡谷 · 无头仿真器
// 用 esbuild 把游戏战斗核心（state/data/units/skills/ai）打包为 node 可运行版本，
// 渲染/音频层用 stub 替换，主循环复刻 main.js 的 simulate()。
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { threadId } from 'node:worker_threads';

const here = path.dirname(fileURLToPath(import.meta.url));
const stubDir = (m) => path.join(here, 'stubs', m);
const STUBS = {
  './fx.js': stubDir('fx.js'),
  './audio.js': stubDir('audio.js'),
  './models.js': stubDir('models.js'),
  './world.js': stubDir('world.js'),
  './heroArt.js': stubDir('heroArt.js'),
  './heroSkills.js': stubDir('heroSkills.js'),
};

const stubPlugin = {
  name: 'headless-stubs',
  setup(b) {
    b.onResolve({ filter: /^(\.\/)?(fx|audio|models|world|heroArt|heroSkills)\.js$/ }, (args) => {
      const key = './' + args.path.replace(/^\.\//, '');
      if (STUBS[key]) return { path: STUBS[key] };
      return null;
    });
  },
};

let modPromise = null;
function loadEngine() {
  if (!modPromise) {
    modPromise = build({
      stdin: {
        contents: `
export { S } from './src/state.js';
export { HEROES, MAP, lanePathFor, towersFor } from './src/data.js';
export {
  spawnHero, spawnMinion, spawnTower, spawnCrystal, spawnCamp, spawnBoss,
  updateUnits, updateCamps, cleanupUnits, attackTarget, isStunned,
  unitDistance, moveSpeedOf, levelUp, addBuff, updateCrystalShields,
  damage, isHiddenFrom, attackSpeedOf,
} from './src/units.js';
export { castSkill, skillReady, updateSkills, isCasting, clearSkillFX } from './src/skills.js';
export { updateAI, assignLane } from './src/ai.js';
export { setAiTune, aiTune, setAiTuneV3, aiTuneV3 } from './src/ai.js';
`,
        resolveDir: path.join(here, '..', '..'),
      },
      bundle: true,
      platform: 'node',
      format: 'esm',
      write: false,
      plugins: [stubPlugin],
    }).then(async (r) => {
      // 每个进程/线程写独立文件，避免多 worker 并发写同一文件导致损坏
      const out = path.join(here, `.engine.${process.pid}_${threadId}.mjs`);
      const fs = await import('node:fs');
      fs.writeFileSync(out, r.outputFiles[0].contents);
      try {
        return await import(out);
      } finally {
        try { fs.unlinkSync(out); } catch { /* 忽略清理失败 */ }
      }
    });
  }
  return modPromise;
}

// canvas stub（skills.js 的 makeRuneTex 需要 document）
function installCanvasStub() {
  if (globalThis.document) return;
  const ctxStub = () => new Proxy({}, {
    get: (t, p) => {
      if (p === 'canvas') return null;
      return typeof p === 'string' ? (() => {}) : undefined;
    },
    set: () => true,
  });
  globalThis.document = {
    createElement: () => ({ width: 0, height: 0, getContext: ctxStub }),
  };
}

export async function getEngine() {
  installCanvasStub();
  return loadEngine();
}

// 转发 AI 调参接口（引擎懒加载构建后可用）
export async function setAiTune(partial) {
  const E = await getEngine();
  return E.setAiTune(partial);
}

export async function aiTune() {
  const E = await getEngine();
  return E.aiTune();
}

// ---------------- 一局对弈 ----------------
// 步长 1/24（原 1/30）：约提速 25%，用于训练提速；已做回归确认对局形态与胜负分布无异常。
const DT = 1 / 24;
const MAX_GAME_TIME = 20 * 60;

export async function playGame(opts = {}) {
  const seed = (opts.seed ?? 1) >>> 0;
  const _orig = Math.random;
  // 用 seed 派生的伪随机替换全局 Math.random：同 seed 完全可复现，便于配对评估
  Math.random = mulberry32((seed * 2654435761) >>> 0);
  try {
    return await _playGame(opts);
  } finally {
    Math.random = _orig;
  }
}

async function _playGame({ seed = 1, blueVer = 1, redVer = 1, maxTime = MAX_GAME_TIME, trace = false, collect = false, collectLocal = false } = {}) {
  const E = await getEngine();
  const { S, HEROES, spawnCrystal, spawnTower, spawnHero, spawnCamp, spawnBoss } = E;
  const { assignLane } = E;
  const { MAP } = E;
  const { updateAI, updateUnits, updateSkills, updateCamps, cleanupUnits } = E;

  // 重置状态（保持引用不变）
  for (const k of ['units', 'heroes', 'minions', 'structures', 'neutrals', 'projectiles', 'zones', 'floaters']) S[k] = [];
  S.started = true; S.over = false; S.paused = false;
  S.time = 0; S.waveTimer = 7; S.waveCount = 0;
  S.boss = null; S.bossSpawned = false; S.nextCampSpawn = 0;
  S.kills = [0, 0]; S.towersDown = [0, 0]; S.towersTotal = [6, 6];
  S.shake = 0; S.hitStop = 0; S.player = null;
  S.dangers = [];
  S.scene = { add: () => {}, remove: () => {} };
  S.hud = {};
  // 清理技能层模块级残留（pending/zones/shots），避免跨局污染导致不可复现
  if (E.clearSkillFX) E.clearSkillFX();
  // 注入按 seed 的游戏随机流：所有战斗逻辑经 rnd() 走它，与 three 内部随机解耦
  S.rng = mulberry32(((seed >>> 0) ^ 0xC0FFEE) >>> 0);

  spawnCrystal(0); spawnCrystal(1);
  for (const lane of MAP.lanes) {
    for (const tw of lane.towers) spawnTower(tw.team, lane.id, tw.tier, tw.x, tw.z);
  }

  const rng = mulberry32(seed);
  // 双方阵容：打乱英雄顺序保证公平
  const pool = shuffle(HEROES.slice(), rng);
  const blue = pool.slice(0, 5);
  const red = pool.slice(5);

  const usedA = [], usedB = [];
  for (const h of blue) {
    const u = spawnHero(h, 0, false, assignLane(h, 0, usedA));
    u.aiVer = blueVer;
  }
  for (const h of red) {
    const u = spawnHero(h, 1, false, assignLane(h, 1, usedB));
    u.aiVer = redVer;
  }

  for (const c of MAP.camps) spawnCamp(c, c.count);

  const stats = { killsByVer: { 1: 0, 2: 0 }, towersByVer: { 1: 0, 2: 0 }, time: 0 };
  let winner = null; // 0 蓝胜 / 1 红胜 / null 超时
  const samples = []; let lastSample = -1e9;
  const localPending = []; const localSamples = []; let localTimer = 0;

  let steps = Math.floor(maxTime / DT);
  let traceTimer = 0;
  while (steps-- > 0) {
    const dt = DT;
    S.time += dt;

    S.waveTimer -= dt;
    if (S.waveTimer <= 0) {
      S.waveCount++;
      spawnWaveSim(S, E);
      S.waveTimer = 26;
    }
    if (!S.bossSpawned && S.time > 55) spawnBoss();

    updateAI(dt);
    updateUnits(dt);
    updateSkills(dt);
    updateCamps(dt);
    cleanupUnits();
    if (S.dangers) S.dangers = S.dangers.filter((d) => d.t > S.time);

    if (collect && S.time - lastSample >= 2) {
      lastSample = S.time;
      samples.push({ f0: featVec(S, 0), f1: featVec(S, 1) });
    }
    if (collectLocal) {
      localTimer -= dt;
      if (localTimer <= 0) { localTimer = 1.5; sampleLocal(S, localPending); }
      resolveLocal(S, localPending, localSamples);
    }

    if (trace) {
      traceTimer -= dt;
      if (traceTimer <= 0) {
        traceTimer = 20;
        const dump = (team, ver) => {
          const heroes = S.heroes.filter((h) => h.team === team)
            .map((h) => `${h.name}[${h.aiState}@${Math.round(h.pos.x)},${Math.round(h.pos.z)} L${h.level} ${Math.round(h.hp / h.maxHp * 100)}%]`)
            .join(' ');
          return `v${ver}: ${heroes} | K${S.kills[team]} 塔推${S.towersDown[1 - team]}`;
        };
        console.log(`--- t=${Math.round(S.time)}s`);
        console.log(`蓝 ${dump(0, blueVer)}`);
        console.log(`红 ${dump(1, redVer)}`);
      }
    }

    if (S.over) {
      const cr = S.structures.find((s) => s.kind === 'crystal' && !s.alive);
      winner = cr ? 1 - cr.team : null;
      break;
    }
  }

  const aliveCrystals = S.structures.filter((s) => s.kind === 'crystal' && s.alive);
  if (winner === null) {
    if (aliveCrystals.length === 1) winner = aliveCrystals[0].team;
    else winner = -1; // 平局（双水晶同存，按塔与击杀判）
  }

  stats.time = Math.round(S.time);
  const towers = { 0: S.towersDown[0], 1: S.towersDown[1] };
  const deaths = { 0: 0, 1: 0 };
  for (const h of S.heroes) deaths[h.team] += h.deaths || 0;
  return {
    winner,                    // 0 = 蓝( blueVer )胜, 1 = 红( redVer )胜, -1 = 平
    blueKills: S.kills[0], redKills: S.kills[1],
    blueDeaths: deaths[0], redDeaths: deaths[1],
    blueTowers: S.towersDown[1], redTowers: S.towersDown[0],
    duration: stats.time,
    samples: collect ? samples : undefined,
    localSamples: collectLocal ? localSamples : undefined,
  };
}

function featVec(S, team) {
  const opp = 1 - team;
  let lvl = 0, hp = 0, alive = 0, olvl = 0, ohp = 0, oalive = 0;
  for (const h of S.heroes) {
    if (h.team === team) { lvl += h.level; if (h.alive) { alive++; hp += h.hp / h.maxHp; } }
    else if (h.team === opp) { olvl += h.level; if (h.alive) { oalive++; ohp += h.hp / h.maxHp; } }
  }
  const towersAdv = (S.towersDown[opp] || 0) - (S.towersDown[team] || 0);
  const killAdv = (S.kills[team] || 0) - (S.kills[opp] || 0);
  return [1, (lvl - olvl) / 10, killAdv / 5, towersAdv / 3, (hp - ohp) / 5, alive - oalive];
}

// 局部交战采样：每个英雄，半径内存在敌人时记录局部特征/单位集合/初始血量差
function sampleLocal(S, pend) {
  const R = 10;
  for (const u of S.heroes) {
    if (!u.alive) continue;
    const enemies = S.heroes.filter((h) => h.alive && h.team !== u.team
      && Math.hypot(h.pos.x - u.pos.x, h.pos.z - u.pos.z) <= R);
    if (!enemies.length) continue;
    const allies = S.heroes.filter((h) => h.alive && h.team === u.team
      && Math.hypot(h.pos.x - u.pos.x, h.pos.z - u.pos.z) <= R);
    const ah = allies.reduce((s, h) => s + h.hp / h.maxHp, 0);
    const eh = enemies.reduce((s, h) => s + h.hp / h.maxHp, 0);
    const adps = allies.reduce((s, h) => s + (h.ad || 0) * (h.atkSpeed || 1), 0);
    const edps = enemies.reduce((s, h) => s + (h.ad || 0) * (h.atkSpeed || 1), 0);
    const eLvl = enemies.reduce((s, h) => s + h.level, 0) / enemies.length;
    let underTower = 0;
    for (const s of S.structures) {
      if (!s.alive || s.kind !== 'tower' || s.team === u.team) continue;
      if (Math.hypot(s.pos.x - u.pos.x, s.pos.z - u.pos.z) < s.range + 1.5) {
        const cov = S.minions.some((m) => m.alive && m.team === u.team
          && Math.hypot(m.pos.x - s.pos.x, m.pos.z - s.pos.z) < s.range + 1);
        if (!cov) underTower = 1;
      }
    }
    const dpsRatio = Math.max(-1, Math.min(1, adps / (edps + 1) - 1));
    const x = [1, u.hp / u.maxHp - 0.5, ah - eh, (allies.length - enemies.length) / 3,
      dpsRatio, underTower, (u.level - eLvl) / 5];
    pend.push({ allyIds: allies.map((h) => h.id), enemyIds: enemies.map((h) => h.id),
      x, ref: ah - eh, due: S.time + 6 });
  }
}

// 到期样本：用同一批单位 6 秒后的血量差变化，作为「这波局部对峙是否赚」的标签
function resolveLocal(S, pend, out) {
  if (!pend.length) return;
  const map = new Map(S.heroes.map((h) => [h.id, h]));
  const hpOf = (ids) => ids.reduce((s, id) => {
    const h = map.get(id);
    return s + (h && h.alive ? h.hp / h.maxHp : 0);
  }, 0);
  for (let i = pend.length - 1; i >= 0; i--) {
    const p = pend[i];
    if (S.time < p.due) continue;
    const delta = hpOf(p.allyIds) - hpOf(p.enemyIds);
    out.push({ x: p.x, y: delta > p.ref ? 1 : 0 });
    pend.splice(i, 1);
  }
}

function spawnWaveSim(S, E) {
  const { spawnMinion } = E;
  const { MAP } = E;
  for (const lane of MAP.lanes) {
    for (const team of [0, 1]) {
      for (let i = 0; i < 3; i++) spawnMinion(team, lane.id, 'melee', S.waveCount);
      spawnMinion(team, lane.id, 'ranged', S.waveCount);
      if (S.waveCount % 4 === 0) spawnMinion(team, lane.id, 'siege', S.waveCount);
      const laneOpen = !S.structures.some(
        (s) => s.kind === 'tower' && s.team === 1 - team && s.lane === lane.id && s.alive,
      );
      if (laneOpen) spawnMinion(team, lane.id, 'siege', S.waveCount + 14);
    }
  }
}

// ---------------- 工具 ----------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
