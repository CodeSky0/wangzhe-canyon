// 自对弈「训练」：进化搜索（μ+λ）+ 得分型适应度 + 常驻双核 worker 池。
// 适应度 = v3(候选参数) 对 固定对手(默认 v2) 的镜像「得分差」（与胜负强相关且更平滑）。
// 用固定训练 seed 集评估、独立验证 seed 集验收，避免过拟合。
// 用法: node tools/sim/train.mjs [POP] [GENS] [TRAIN_PAIRS] [VAL_PAIRS] [OPP_VER] [OUT_JSON]
import { Worker } from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getEngine } from './engine.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv;
const POP = Number(argv[2] || 5);
const GENS = Number(argv[3] || 2);
const TRAIN_PAIRS = Number(argv[4] || 8);
const VAL_PAIRS = Number(argv[5] || 16);
const OPP = Number(argv[6] || 2);
const outFile = argv[7] || path.join(here, 'tuned_v3.json');

// 当前默认参数（作为基准与搜索中心）
const E = await getEngine();
const DEF = { ...E.aiTuneV3() };

// ---- 常驻 worker 池（2 核）----
const workers = [0, 1].map(() => new Worker(new URL('./matchWorker.mjs', import.meta.url), { workerData: {} }));
let jobId = 0;
const pending = new Map();
for (const w of workers) {
  w.on('message', (m) => {
    const { id, ...rest } = m;
    const cb = pending.get(id);
    if (cb) { pending.delete(id); cb(rest); }
  });
}
let rr = 0;
function run(wi, job) {
  return new Promise((res) => {
    const id = ++jobId;
    pending.set(id, res);
    workers[wi].postMessage({ ...job, id });
  });
}

// ---- 评估：候选(完整参数) 对 v<OPP> 的镜像得分 ----
function scoreOf(p) {
  return (50 * (p.aWin - p.bWin) + 8 * (p.aT - p.bT) + 1.5 * (p.aK - p.bK) - 1.5 * (p.aD - p.bD)) / p.n;
}
async function evaluate(cfgFull, seeds) {
  const chunks = [[], []];
  seeds.forEach((s, i) => chunks[i % 2].push(s));
  // 轮换起点，避免固定 worker 偏向
  const [a, b] = rr++ % 2 ? [1, 0] : [0, 1];
  const parts = await Promise.all([
    run(a, { versionA: 3, versionB: OPP, seeds: chunks[0], tune3: cfgFull }),
    run(b, { versionA: 3, versionB: OPP, seeds: chunks[1], tune3: cfgFull }),
  ]);
  const p = { aWin: 0, bWin: 0, draw: 0, aK: 0, bK: 0, aT: 0, bT: 0, aD: 0, bD: 0, n: 0 };
  for (const q of parts) for (const k of Object.keys(p)) p[k] += q[k];
  p.score = scoreOf(p);
  p.winrate = (p.aWin - p.bWin) / p.n;
  return p;
}

// ---- 搜索空间（围绕默认值的合理区间）----
const SPACE = {
  engageHp: [0.32, 0.5],
  outnumRatio: [0.72, 0.9],
  kiteKeep: [0.72, 0.9],
  diveHp: [0.55, 0.72],
  focusCarry: [8, 36],
  advRatio: [0.9, 1.15],
  retreatHp: [0.2, 0.32],
};
const KEYS = Object.keys(SPACE);
function mutate(base, strength = 1) {
  const c = { ...base };
  const nMut = 1 + Math.floor(Math.random() * Math.ceil(KEYS.length / 2));
  for (let i = 0; i < nMut; i++) {
    const k = KEYS[Math.floor(Math.random() * KEYS.length)];
    const [lo, hi] = SPACE[k];
    const span = hi - lo;
    const cur = typeof c[k] === 'number' ? c[k] : (lo + hi) / 2;
    let v = cur + (Math.random() - 0.5) * span * 0.6 * strength;
    v = Math.max(lo, Math.min(hi, v));
    c[k] = +v.toFixed(3);
  }
  return c;
}
const range = (pairs, base) => Array.from({ length: pairs }, (_, i) => base + i * 131);

const TRAIN_SEEDS = range(TRAIN_PAIRS, 21000);
const VAL_SEEDS = range(VAL_PAIRS, 41000); // 独立验证集

const t0 = Date.now();
console.log(`[train] 对手=v${OPP} 种群=${POP} 代数=${GENS} 训练=${TRAIN_PAIRS}对 验证=${VAL_PAIRS}对`);
console.log(`[train] 默认参数基线评估中...`);

const baseEval = await evaluate(DEF, TRAIN_SEEDS);
console.log(`[基线] 得分 ${baseEval.score.toFixed(1)} | 净胜率 ${(baseEval.winrate * 100).toFixed(1)}% | ${((Date.now() - t0) / 1000).toFixed(0)}s`);

let pop = [DEF];
while (pop.length < POP) pop.push(mutate(DEF));
let best = DEF, bestScore = baseEval.score;
let lastScored = [];

for (let g = 0; g < GENS; g++) {
  lastScored = [];
  for (let i = 0; i < pop.length; i++) {
    const r = i === 0 && pop[i] === DEF ? baseEval : await evaluate(pop[i], TRAIN_SEEDS);
    lastScored.push({ cfg: pop[i], r });
    if (r.score > bestScore) { bestScore = r.score; best = pop[i]; }
    console.log(`[代${g} 个体${i}] 得分 ${r.score.toFixed(1)} | 净胜率 ${(r.winrate * 100).toFixed(1)}% | 用时${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  lastScored.sort((x, y) => y.r.score - x.r.score);
  const eliteN = Math.max(2, Math.ceil(POP / 2));
  const elite = lastScored.slice(0, eliteN).map((s) => s.cfg);
  pop = [...elite];
  while (pop.length < POP) pop.push(mutate(elite[Math.floor(Math.random() * elite.length)]));
}

// ---- 独立验证：默认 vs 训练最优 ----
console.log('[验证] 独立验证集上对比默认与最优...');
const defVal = await evaluate(DEF, VAL_SEEDS);
const bestVal = await evaluate(best, VAL_SEEDS);
console.log('———————————————————————————————');
console.log(`[验证] 默认   得分 ${defVal.score.toFixed(1)} 净胜率 ${(defVal.winrate * 100).toFixed(1)}%`);
console.log(`[验证] 训练最优 得分 ${bestVal.score.toFixed(1)} 净胜率 ${(bestVal.winrate * 100).toFixed(1)}%`);

const diff = {};
for (const k of KEYS) if (best[k] !== DEF[k]) diff[k] = best[k];
console.log(`[结果] 相对默认的参数覆盖: ${JSON.stringify(diff)}`);

fs.writeFileSync(outFile, JSON.stringify(diff, null, 2));
console.log(`[保存] 已写入 ${outFile}（若验证更优可固化到 T3 默认）`);

for (const w of workers) await w.terminate();
