// 批量对弈统计：node tools/sim/arena.mjs [games] [blueVer] [redVer] [seedBase]
import { playGame } from './engine.mjs';

const games = Number(process.argv[2] || 10);
const blueVer = Number(process.argv[3] || 2);
const redVer = Number(process.argv[4] || 1);
const seedBase = Number(process.argv[5] || 1000);

let blueWin = 0, redWin = 0, draw = 0;
let sumTime = 0, blueKills = 0, redKills = 0, blueTowers = 0, redTowers = 0;
let blueDeaths = 0, redDeaths = 0;

const t0 = Date.now();
for (let i = 0; i < games; i++) {
  const r = await playGame({ seed: seedBase + i * 97, blueVer, redVer });
  if (r.winner === 0) blueWin++;
  else if (r.winner === 1) redWin++;
  else draw++;
  sumTime += r.duration;
  blueKills += r.blueKills; redKills += r.redKills;
  blueTowers += r.blueTowers; redTowers += r.redTowers;
  blueDeaths += r.blueDeaths || 0; redDeaths += r.redDeaths || 0;
  const tag = r.winner === 0 ? '蓝胜' : r.winner === 1 ? '红胜' : '平局';
  console.log(`局${i + 1}: ${tag} | 蓝K${r.blueKills}/D${r.blueDeaths} T${r.blueTowers} vs 红K${r.redKills}/D${r.redDeaths} T${r.redTowers} | ${r.duration}s`);
}
const dt = (Date.now() - t0) / 1000;

console.log('———————————————————————————————');
console.log(`蓝方 v${blueVer} 胜率: ${(blueWin / games * 100).toFixed(1)}%  (${blueWin}胜 ${redWin}负 ${draw}平)`);
console.log(`场均: 时长${(sumTime / games).toFixed(0)}s | 蓝 K${(blueKills / games).toFixed(1)}/D${(blueDeaths / games).toFixed(1)} T${(blueTowers / games).toFixed(1)} vs 红 K${(redKills / games).toFixed(1)}/D${(redDeaths / games).toFixed(1)} T${(redTowers / games).toFixed(1)}`);
console.log(`总耗时 ${dt.toFixed(1)}s (${(dt / games).toFixed(2)}s/局)`);
