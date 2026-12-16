// 镜像对局评测 worker：对给定 seeds 跑「A蓝B红」与「B蓝A红」两局，统计 A 视角胜负。
import { parentPort, workerData } from 'node:worker_threads';
import { playGame, getEngine } from './engine.mjs';

const { versionA, versionB, seeds, tune3 } = workerData;
const E = await getEngine();
if (tune3) E.setAiTuneV3(tune3);

let aWin = 0, bWin = 0, draw = 0;
let aK = 0, bK = 0, aT = 0, bT = 0, dur = 0, n = 0;

for (const s of seeds) {
  const g1 = await playGame({ seed: s, blueVer: versionA, redVer: versionB });
  const g2 = await playGame({ seed: s, blueVer: versionB, redVer: versionA });
  for (const [g, aIsBlue] of [[g1, true], [g2, false]]) {
    n++;
    dur += g.duration;
    aK += aIsBlue ? g.blueKills : g.redKills;
    bK += aIsBlue ? g.redKills : g.blueKills;
    aT += aIsBlue ? g.blueTowers : g.redTowers;
    bT += aIsBlue ? g.redTowers : g.blueTowers;
    if (g.winner === -1) draw++;
    else if ((g.winner === 0) === aIsBlue) aWin++;
    else bWin++;
  }
}

parentPort.postMessage({ aWin, bWin, draw, aK, bK, aT, bT, dur, n });
