// 单局探针：观察 AI 动态
// 用法: node tools/sim/probe.mjs [blueVer] [redVer] [seed] [maxTime]
import { playGame } from './engine.mjs';

const blueVer = Number(process.argv[2] || 3);
const redVer = Number(process.argv[3] || 1);
const seed = Number(process.argv[4] || 1000);
const maxTime = Number(process.argv[5] || 500);

const r = await playGame({ seed, blueVer, redVer, maxTime, trace: true });
console.log('=== 结果 ===');
console.log(JSON.stringify(r, null, 2));
