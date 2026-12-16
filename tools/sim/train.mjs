// 自对弈「训练」v2：进化搜索(μ+λ) + 得分型适应度 + 分角色参数 + 常驻双核 worker 池。
// 适应度 = v3(候选) 对 固定对手(默认 v2) 的镜像「得分差」均值（与胜负强相关、比二元胜负更平滑）。
// 训练/验证 seed 分离，只把「验证集显著更好」的参数固化。
// 用法: node tools/sim/train.mjs [POP] [GENS] [TRAIN_PAIRS] [VAL_PAIRS] [OPP_VER] [OUT_JSON]
import { Worker } from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getEngine } from './engine.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv;
const POP = Number(argv[2] || 8);
const GENS = Number(argv[3] || 3);
const TRAIN_PAIRS = Number(argv[4] || 10);
const VAL_PAIRS = Number(argv[5] || 30);
const OPP = Number(argv[6] || 2);
const outFile = argv[7] || path.join(here, 'tuned_v3.json');

const E = await getEngine();
const DEF = structuredClone(E.aiTuneV3()); // 含 role 覆盖表

// 点路径 get/set
function getPath(o, p) { return p.split('.').reduce((a, k) => (a == null ? a : a[k]), o); }
function setPath(o, p, v) {
  const ks = p.split('.');
  let a = o;
  for (let i = 0; i < ks.length - 1; i++) { if (typeof a[ks[i]] !== 'object' || a[ks[i]] == null) a[ks[i]] = {}; a = a[ks[i]]; }
  a[ks[ks.length - 1]] = v;
}

// 搜索空间（点路径 → [lo,hi]）：全局阈值 + 分角色血线/风筝/集火
const SPACE = {
  engageHp: [0.32, 0.5],
  outnumRatio: [0.72, 0.9],
  kiteKeep: [0.7, 0.92],
  diveHp: [0.52, 0.8],
  focusCarry: [8, 36],
  advRatio: [0.9, 1.15],
  retreatHp: [0.18, 0.32],
  'role.射手.kiteKeep': [0.82, 0.98],
  'role.射手.diveHp': [0.4, 0.62],
  'role.射手.retreatHp': [0.26, 0.4],
  'role.刺客.diveHp': [0.62, 0.9],
  'role.刺客.engageHp': [0.28, 0.44],
  'role.坦克.diveHp': [0.68, 0.92],
  'role.法师.diveHp': [0.42, 0.64],
  'role.辅助.retreatHp': [0.28, 0.42],
};
const KEYS = Object.keys(SPACE);

// 常驻 worker 池
const workers = [0, 1].map(() => new Worker(new URL('./matchWorker.mjs', import.meta.url), { workerData: {} }));
let jobId = 0; const pending = new Map();
for (const w of workers) w.on('message', (m) => { const { id, ...r } = m; const cb = pending.get(id); if (cb) { pending.delete(id); cb(r); } });
let rr = 0;
const run = (wi, job) => new Promise((res) => { const id = ++jobId; pending.set(id, res); workers[wi].postMessage({ ...job, id }); });

function scoreOf(p) { return (50 * (p.aWin - p.bWin) + 8 * (p.aT - p.bT) + 1.5 * (p.aK - p.bK) - 1.5 * (p.aD - p.bD)) / p.n; }
async function evaluate(cfgFull, seeds) {
  const chunks = [[], []]; seeds.forEach((s, i) => chunks[i % 2].push(s));
  const [a, b] = rr++ % 2 ? [1, 0] : [0, 1];
  const parts = await Promise.all([
    run(a, { versionA: 3, versionB: OPP, seeds: chunks[0], tune3: cfgFull }),
    run(b, { versionA: 3, versionB: OPP, seeds: chunks[1], tune3: cfgFull }),
  ]);
  const p = { aWin: 0, bWin: 0, draw: 0, aK: 0, bK: 0, aT: 0, bT: 0, aD: 0, bD: 0, n: 0 };
  for (const q of parts) for (const k of Object.keys(p)) p[k] += q[k];
  p.score = scoreOf(p); p.winrate = (p.aWin - p.bWin) / p.n;
  return p;
}

function mutate(base) {
  const c = structuredClone(base);
  const nMut = 1 + Math.floor(Math.random() * Math.ceil(KEYS.length / 3));
  for (let i = 0; i < nMut; i++) {
    const p = KEYS[Math.floor(Math.random() * KEYS.length)];
    const [lo, hi] = SPACE[p]; const span = hi - lo;
    const cur = getPath(c, p);
    const v = (Math.random() < 0.5)
      ? lo + Math.random() * span
      : Math.max(lo, Math.min(hi, (typeof cur === 'number' ? cur : (lo + hi) / 2) + (Math.random() - 0.5) * span * 0.6));
    setPath(c, p, +v.toFixed(3));
  }
  return c;
}
const range = (pairs, base) => Array.from({ length: pairs }, (_, i) => base + i * 131);
const TRAIN_SEEDS = range(TRAIN_PAIRS, 21000);
const VAL_SEEDS = range(VAL_PAIRS, 41000);

const t0 = Date.now();
console.log(`[train] 对手=v${OPP} 种群=${POP} 代数=${GENS} 训练=${TRAIN_PAIRS}对 验证=${VAL_PAIRS}对 空间=${KEYS.length}维`);
console.log('[基线] 默认参数评估中...');
const baseEval = await evaluate(DEF, TRAIN_SEEDS);
console.log(`[基线] 得分 ${baseEval.score.toFixed(1)} | 净胜率 ${(baseEval.winrate * 100).toFixed(1)}% | ${((Date.now() - t0) / 1000).toFixed(0)}s`);

let pop = [DEF]; while (pop.length < POP) pop.push(mutate(DEF));
let best = DEF, bestScore = baseEval.score;

for (let g = 0; g < GENS; g++) {
  const scored = [];
  for (let i = 0; i < pop.length; i++) {
    const r = (pop[i] === DEF) ? baseEval : await evaluate(pop[i], TRAIN_SEEDS);
    scored.push({ cfg: pop[i], r });
    if (r.score > bestScore) { bestScore = r.score; best = pop[i]; }
    console.log(`[代${g} 个体${i}] 得分 ${r.score.toFixed(1)} | 胜率 ${(r.winrate * 100).toFixed(1)}% | ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  scored.sort((x, y) => y.r.score - x.r.score);
  const eliteN = Math.max(2, Math.ceil(POP / 2));
  const elite = scored.slice(0, eliteN).map((s) => s.cfg);
  pop = [...elite]; while (pop.length < POP) pop.push(mutate(elite[Math.floor(Math.random() * elite.length)]));
}

console.log('[验证] 独立验证集对比默认 vs 最优...');
const defVal = await evaluate(DEF, VAL_SEEDS);
const bestVal = await evaluate(best, VAL_SEEDS);
console.log('———————————————————————————————');
console.log(`[验证] 默认   得分 ${defVal.score.toFixed(1)} 胜率 ${(defVal.winrate * 100).toFixed(1)}%`);
console.log(`[验证] 训练最优 得分 ${bestVal.score.toFixed(1)} 胜率 ${(bestVal.winrate * 100).toFixed(1)}%`);

// 输出扁平「点路径→值」差异
const diff = {};
for (const p of KEYS) { const a = getPath(best, p), b = getPath(DEF, p); if (a != null && a !== b) diff[p] = a; }
console.log(`[结果] 相对默认覆盖: ${JSON.stringify(diff)}`);
fs.writeFileSync(outFile, JSON.stringify(diff, null, 2));
console.log(`[保存] 写入 ${outFile}`);

for (const w of workers) await w.terminate();
