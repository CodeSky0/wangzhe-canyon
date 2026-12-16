// 训练「线性胜率打分器」（真正的小模型）：自对弈采集状态快照 → 逻辑回归 → 评估 → 导出权重。
// 特征：[bias, 等级差, 击杀差, 塔差, 血量差, 存活人数差]；标签：该队是否获胜。
// 用法: node tools/sim/train-model.mjs [games] [outJson] [outModule]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { playGame } from './engine.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const games = Number(process.argv[2] || 100);
const outJson = process.argv[3] || path.join(here, 'winprob_model.json');
const outModule = process.argv[4] || path.join(here, '..', '..', 'src', 'winprobModel.js');

const FEAT = ['bias', 'lvlDiff', 'killDiff', 'towerDiff', 'hpDiff', 'aliveDiff'];

// ---- 采集（v3 自对弈，按局切分训练/测试）----
const perGame = [];
console.log(`[collect] 采集 ${games} 局自对弈状态...`);
for (let g = 0; g < games; g++) {
  const r = await playGame({ seed: 50000 + g * 131, blueVer: 3, redVer: 3, maxTime: 900, collect: true });
  if (r.winner === -1 || !r.samples) continue;
  const rows = [];
  for (const s of r.samples) {
    rows.push({ x: s.f0, y: r.winner === 0 ? 1 : 0 });
    rows.push({ x: s.f1, y: r.winner === 1 ? 1 : 0 });
  }
  perGame.push(rows);
}
let nTrain = Math.floor(perGame.length * 0.8);
const train = perGame.slice(0, nTrain).flat();
const test = perGame.slice(nTrain).flat();
console.log(`[collect] 局数 ${perGame.length}，训练样本 ${train.length}，测试样本 ${test.length}`);

// ---- 逻辑回归（批量梯度下降 + L2）----
const D = FEAT.length;
const w = new Array(D).fill(0);
const sig = (z) => 1 / (1 + Math.exp(-z));
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const lr = 0.5, l2 = 1e-3, epochs = 600;
for (let ep = 0; ep < epochs; ep++) {
  const grad = new Array(D).fill(0);
  for (const { x, y } of train) {
    const err = sig(dot(w, x)) - y;
    for (let j = 0; j < D; j++) grad[j] += err * x[j];
  }
  for (let j = 0; j < D; j++) w[j] -= lr * (grad[j] / train.length + l2 * w[j]);
}

// ---- 评估 ----
function evalSet(rows) {
  let correct = 0, loss = 0;
  for (const { x, y } of rows) {
    const p = Math.min(1 - 1e-6, Math.max(1e-6, sig(dot(w, x))));
    if ((p >= 0.5 ? 1 : 0) === y) correct++;
    loss += -(y * Math.log(p) + (1 - y) * Math.log(1 - p));
  }
  return { acc: correct / rows.length, logloss: loss / rows.length };
}
function auc(rows) {
  const pos = rows.filter((r) => r.y === 1).map((r) => sig(dot(w, r.x)));
  const neg = rows.filter((r) => r.y === 0).map((r) => sig(dot(w, r.x)));
  if (!pos.length || !neg.length) return 0.5;
  let s = 0;
  for (const p of pos) for (const q of neg) s += p > q ? 1 : p === q ? 0.5 : 0;
  return s / (pos.length * neg.length);
}
const tr = evalSet(train), te = evalSet(test), au = auc(test);
console.log('———————————————————————————————');
console.log(`[权重] ${FEAT.map((f, i) => `${f}=${w[i].toFixed(3)}`).join(' ')}`);
console.log(`[训练集] 准确率 ${(tr.acc * 100).toFixed(1)}%  logloss ${tr.logloss.toFixed(3)}`);
console.log(`[测试集] 准确率 ${(te.acc * 100).toFixed(1)}%  logloss ${te.logloss.toFixed(3)}  AUC ${au.toFixed(3)}`);

const roundW = w.map((v) => +v.toFixed(4));
fs.writeFileSync(outJson, JSON.stringify({ w: roundW, feat: FEAT, acc: +te.acc.toFixed(4), auc: +au.toFixed(4) }, null, 2));
fs.writeFileSync(outModule,
  `// 自动生成：线性胜率打分器权重（tools/sim/train-model.mjs）\n`
  + `// 测试集准确率 ${(te.acc * 100).toFixed(1)}%，AUC ${au.toFixed(3)}\n`
  + `export const WINPROB_W = ${JSON.stringify(roundW)};\n`
  + `export const WINPROB_FEAT = ${JSON.stringify(FEAT)};\n`);
console.log(`[保存] ${outJson}`);
console.log(`[保存] ${outModule}`);
