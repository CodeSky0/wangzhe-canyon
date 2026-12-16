// 镜像配对评测（双核并行，可复现）：node tools/sim/match.mjs [A] [B] [pairs] [seedBase] [--tune3 JSON]
// 每个 seed 打两局（A蓝B红 + B蓝A红，同 seed 同阵容），得到与阵营/阵容无关的净胜率与得分差。
import { Worker } from 'node:worker_threads';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv;
const A = Number(argv[2] || 3);
const B = Number(argv[3] || 2);
const pairs = Number(argv[4] || 8);
const seedBase = Number(argv[5] || 7000);
let tune3 = null;
const ti = argv.indexOf('--tune3');
if (ti >= 0) tune3 = JSON.parse(argv[ti + 1]);

const seeds = [];
for (let i = 0; i < pairs; i++) seeds.push(seedBase + i * 131);

const chunks = [[], []];
seeds.forEach((s, i) => chunks[i % 2].push(s));

const runWorker = (ch) => new Promise((resolve, reject) => {
  const w = new Worker(new URL('./matchWorker.mjs', import.meta.url), {
    workerData: { versionA: A, versionB: B, seeds: ch, tune3 },
  });
  w.on('message', (m) => { resolve(m); w.terminate(); });
  w.on('error', reject);
});

const t0 = Date.now();
const parts = await Promise.all(chunks.map(runWorker));

let aWin = 0, bWin = 0, draw = 0, aK = 0, bK = 0, aT = 0, bT = 0, aD = 0, bD = 0, dur = 0, n = 0;
for (const p of parts) {
  aWin += p.aWin; bWin += p.bWin; draw += p.draw;
  aK += p.aK; bK += p.bK; aT += p.aT; bT += p.bT; aD += p.aD; bD += p.bD; dur += p.dur; n += p.n;
}

const mean = (aWin - bWin) / n;
const e2 = (aWin + bWin) / n;
const std = Math.sqrt(Math.max(0, e2 - mean * mean));
const ci = 1.96 * (std / Math.sqrt(n));
// 得分型适应度（与胜负强相关、但更平滑）
const score = (50 * (aWin - bWin) + 8 * (aT - bT) + 1.5 * (aK - bK) - 1.5 * (aD - bD)) / n;

console.log('———————————————————————————————');
console.log(`镜像评测 v${A} vs v${B}: ${n} 局（${pairs} 对）`);
console.log(`  A胜 ${aWin} / B胜 ${bWin} / 平 ${draw}`);
console.log(`  v${A} 净胜率: ${(mean * 100).toFixed(1)}%  (95%CI ±${(ci * 100).toFixed(1)}%)  得分差: ${score.toFixed(1)}`);
console.log(`  场均(同色对比): v${A} K${(aK / n).toFixed(1)} D${(aD / n).toFixed(1)} T${(aT / n).toFixed(1)}`
  + ` vs v${B} K${(bK / n).toFixed(1)} D${(bD / n).toFixed(1)} T${(bT / n).toFixed(1)}`);
console.log(`  场均时长 ${(dur / n).toFixed(0)}s | 耗时 ${((Date.now() - t0) / 1000).toFixed(0)}s`);
