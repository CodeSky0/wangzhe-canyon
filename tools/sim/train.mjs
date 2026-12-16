// 自对弈「训练」：以镜像对战为适应度，用坐标下降 + 双核并行搜索 v3 策略参数（T3）。
// 适应度 = v3(候选参数) 对 固定对手(默认 v2) 的镜像净胜率。
// 用法: node tools/sim/train.mjs [pairsPerEval] [opponentVer] [outFile]
// 产出: tools/sim/tuned_v3.json（相对默认值的参数覆盖，可直接 setAiTuneV3 加载）
import { Worker } from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const pairs = Number(process.argv[2] || 10);       // 每次评估的对数（*2 局）
const oppVer = Number(process.argv[3] || 2);       // 对手版本
const outFile = process.argv[4] || path.join(here, 'tuned_v3.json');

const SEED_BASE = 11000;

// 单次评估：候选覆盖 cfg 对 v<oppVer> 的镜像净胜率（双 worker 并行）
async function evaluate(cfg, seedBase = SEED_BASE) {
  const seeds = [];
  for (let i = 0; i < pairs; i++) seeds.push(seedBase + i * 131);
  const chunks = [[], []];
  seeds.forEach((s, i) => chunks[i % 2].push(s));
  const run = (ch) => new Promise((resolve, reject) => {
    const w = new Worker(new URL('./matchWorker.mjs', import.meta.url), {
      workerData: { versionA: 3, versionB: oppVer, seeds: ch, tune3: cfg },
    });
    w.on('message', (m) => { resolve(m); w.terminate(); });
    w.on('error', reject);
  });
  const parts = await Promise.all(chunks.map(run));
  let a = 0, b = 0, n = 0, d = 0;
  for (const p of parts) { a += p.aWin; b += p.bWin; d += p.draw; n += p.n; }
  return { wr: (a - b) / n, a, b, d, n };
}

// 搜索空间：围绕默认值的关键决策参数（低值 / 高值）
const SPACE = {
  engageHp: [0.34, 0.5],
  outnumRatio: [0.74, 0.9],
  kiteKeep: [0.72, 0.9],
  focusCarry: [10, 34],
  diveHp: [0.55, 0.72],
};

const t0 = Date.now();
console.log(`[train] 对手=v${oppVer} 每评估=${pairs}对/${pairs * 2}局 参数=${Object.keys(SPACE).length}个`);

const base = await evaluate({});
console.log(`[基线] 净胜率 ${(base.wr * 100).toFixed(1)}% `
  + `(${base.a}胜 ${base.b}负 ${base.d}平) 耗时${((Date.now() - t0) / 1000).toFixed(0)}s`);

let best = {};
let bestScore = base.wr;

// 坐标下降（单轮）：逐参数尝试低/高值，命中更优则采纳
for (const [k, [lo, hi]] of Object.entries(SPACE)) {
  for (const v of [lo, hi]) {
    const cfg = { ...best, [k]: v };
    const s = await evaluate(cfg);
    const flag = s.wr > bestScore ? ' ★采纳' : '';
    console.log(`[试验] ${k}=${v} → ${(s.wr * 100).toFixed(1)}% (${s.a}-${s.b}-${s.d})${flag} 累计${((Date.now() - t0) / 1000).toFixed(0)}s`);
    if (s.wr > bestScore) { bestScore = s.wr; best = cfg; }
  }
}

console.log('———————————————————————————————');
console.log(`[结果] 最优相对默认覆盖: ${JSON.stringify(best)}`);
console.log(`[结果] 基线 ${(base.wr * 100).toFixed(1)}% → 训练后 ${(bestScore * 100).toFixed(1)}%`);

fs.writeFileSync(outFile, JSON.stringify(best, null, 2));
console.log(`[保存] 已写入 ${outFile}（如优于默认，可用 setAiTuneV3(require(json)) 载入并固化）`);
