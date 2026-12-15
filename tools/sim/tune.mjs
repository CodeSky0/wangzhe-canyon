// 自动调参训练：随机搜索 T2 参数，目标 = v2 对 v1 的双向平均胜率
// 用法: node tools/sim/tune.mjs [trials] [gamesPerTrial]
import { playGame, getEngine } from './engine.mjs';

const trials = Number(process.argv[2] || 12);
const gamesPer = Number(process.argv[3] || 8); // 每方向局数
const seedBase = 5000;

const E = await getEngine();
const { setAiTune, aiTune } = E;

const DEFAULT = { ...aiTune() };

const SPACE = {
  thinkMin: [0.08, 0.24],
  thinkVar: [0.04, 0.2],
  retreatHp: [0.22, 0.36],
  retreatHpFight: [0.14, 0.26],
  recallHp: [0.2, 0.34],
  kiteKeep: [0.6, 0.85],
  diveHp: [0.5, 0.75],
  heroEngage: [0.32, 0.5],
  roamTime: [120, 280],
  bossJoinHp: [0.3, 0.55],
  ultHpMul: [1.0, 2.2],
};

async function evaluate(cfg, tag) {
  setAiTune({ ...DEFAULT, ...cfg });
  let win = 0, total = 0;
  for (let i = 0; i < gamesPer; i++) {
    const s = seedBase + i * 97;
    const r1 = await playGame({ seed: s, blueVer: 2, redVer: 1 });
    if (r1.winner === 0) win++;
    total++;
    const r2 = await playGame({ seed: s + 1, blueVer: 1, redVer: 2 });
    if (r2.winner === 1) win++;
    total++;
  }
  const wr = win / total;
  console.log(`${tag}: ${(wr * 100).toFixed(1)}% (${win}/${total}) ${JSON.stringify(cfg)}`);
  return wr;
}

// 基准
const baseWr = await evaluate({}, '基线   ');

// 随机搜索
let best = { wr: baseWr, cfg: {} };
const rand = (a, b) => a + Math.random() * (b - a);
for (let t = 0; t < trials; t++) {
  const cfg = {};
  for (const k of Object.keys(SPACE)) cfg[k] = +rand(...SPACE[k]).toFixed(3);
  const wr = await evaluate(cfg, `试验${String(t + 1).padStart(2)}`);
  if (wr > best.wr) best = { wr, cfg };
}

console.log('———————————————————————————————');
console.log(`最优配置 (v2 vs v1 双向 ${(best.wr * 100).toFixed(1)}%, 基线 ${(baseWr * 100).toFixed(1)}%):`);
console.log(JSON.stringify(best.cfg, null, 2));

// 恢复默认
setAiTune(DEFAULT);
