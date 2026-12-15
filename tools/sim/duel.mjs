// 镜像配对评估：同一 seed 同阵容，蓝 v2/红 v1 与 蓝 v1/红 v2 各打一局，
// 差分即纯 AI 版本效应（阵容相同）。
// 用法: node tools/sim/duel.mjs [pairs] [seedBase] [--tuned]
import { playGame } from './engine.mjs';

const pairs = Number(process.argv[2] || 20);
const seedBase = Number(process.argv[3] || 7000);

let v2win = 0, v1win = 0, draw = 0;
let stats = { k: [0, 0], t: [0, 0] };
const t0 = Date.now();
for (let i = 0; i < pairs; i++) {
  const s = seedBase + i * 131;
  const a = await playGame({ seed: s, blueVer: 2, redVer: 1 }); // v2 蓝
  const b = await playGame({ seed: s, blueVer: 1, redVer: 2 }); // v1 蓝（同阵容镜像）
  const v2IsA = true;
  for (const r of [a, b]) {
    if (r.winner === -1) draw++;
    else if ((r.winner === 0) === v2IsA) v2win++;
    else v1win++;
  }
  // a 局蓝=v2，b 局蓝=v1：蓝方视角统计（同阵容同色对比）
  stats.k[0] += a.blueKills; stats.k[1] += b.blueKills;
  stats.t[0] += a.blueTowers; stats.t[1] += b.blueTowers;
  const mark = (r) => r.winner === -1 ? '平' : (r.winner === 0 ? '蓝' : '红');
  if (process.argv.includes('-v')) {
    console.log(`对${i + 1}: 镜像结果 ${mark(a)}(蓝v2) / ${mark(b)}(蓝v1) | v2K${a.blueKills}T${a.blueTowers} vs v1K${b.blueKills}T${b.blueTowers}`);
  }
}
const dt = (Date.now() - t0) / 1000;
console.log('———————————————————————————————');
console.log(`镜像配对 ${pairs} 对（${pairs * 2} 局）: v2 胜 ${v2win} / v1 胜 ${v1win} / 平 ${draw}`);
console.log(`v2 净胜率: ${((v2win - v1win) / (pairs * 2) * 100).toFixed(1)}%`);
console.log(`同阵容同色场均: v2 K${(stats.k[0] / pairs).toFixed(1)} T${(stats.t[0] / pairs).toFixed(1)} vs v1 K${(stats.k[1] / pairs).toFixed(1)} T${(stats.t[1] / pairs).toFixed(1)}`);
console.log(`耗时 ${dt.toFixed(0)}s`);
