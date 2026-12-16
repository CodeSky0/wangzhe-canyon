// 镜像对局评测 worker：既支持一次性任务(workerData.seeds)，也支持常驻消息任务(供进化训练复用)。
// 对每个 seed 打两局（A蓝B红 + B蓝A红，同 seed 同阵容），统计 A 视角胜负与击杀/塔/死亡。
import { parentPort, workerData } from 'node:worker_threads';
import { playGame, getEngine } from './engine.mjs';

const E = await getEngine();

async function runJob(job) {
  const { versionA, versionB, seeds, tune3 } = job;
  if (tune3) E.setAiTuneV3(tune3);
  let aWin = 0, bWin = 0, draw = 0;
  let aK = 0, bK = 0, aT = 0, bT = 0, aD = 0, bD = 0, dur = 0, n = 0;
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
      aD += aIsBlue ? g.blueDeaths : g.redDeaths;
      bD += aIsBlue ? g.redDeaths : g.blueDeaths;
      if (g.winner === -1) draw++;
      else if ((g.winner === 0) === aIsBlue) aWin++;
      else bWin++;
    }
  }
  return { aWin, bWin, draw, aK, bK, aT, bT, aD, bD, dur, n };
}

if (workerData && workerData.seeds) {
  const r = await runJob(workerData);
  parentPort.postMessage(r);
}

parentPort.on('message', async (job) => {
  const r = await runJob(job);
  parentPort.postMessage({ id: job.id, ...r });
});
