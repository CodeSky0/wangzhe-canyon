// 占位权重：将由 tools/sim/train-model.mjs 训练后覆盖为真实线性打分器权重。
// 特征：[bias, 等级差, 击杀差, 塔差, 血量差, 存活人数差]
export const WINPROB_W = [0, 0.25, 0.18, 0.5, 0.12, 0.15];
export const WINPROB_FEAT = ['bias', 'lvlDiff', 'killDiff', 'towerDiff', 'hpDiff', 'aliveDiff'];
