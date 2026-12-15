// 消融实验：逐项关闭 v2 增强，定位净伤害项
import { playGame, setAiTune, aiTune } from './engine.mjs';

const pairs = Number(process.argv[2] || 12);
const seedBase = 7000;
const DEFAULT = await aiTune();

// T2 加消融开关（默认全开）
setAiTune({ useExecMove: true, useSkillV2: true, useRecall: true });

async function duel(overrides, tag) {
  setAiTune({ ...DEFAULT, ...overrides });
  let v2win = 0, v1win = 0, draw = 0;
  for (let i = 0; i < pairs; i++) {
    const s = seedBase + i * 131;
    const a = await playGame({ seed: s, blueVer: 2, redVer: 1 }); // 蓝=v2
    const b = await playGame({ seed: s, blueVer: 1, redVer: 2 }); // 蓝=v1（同阵容镜像）
    // a 局蓝方是 v2，b 局蓝方是 v1
    for (const [r, blueIsV2] of [[a, true], [b, false]]) {
      if (r.winner === -1) draw++;
      else if (r.winner === 0) { blueIsV2 ? v2win++ : v1win++; }
      else { blueIsV2 ? v1win++ : v2win++; }
    }
  }
  const net = (v2win - v1win) / (pairs * 2) * 100;
  console.log(`${tag}: v2胜${v2win} v1胜${v1win} 平${draw} → 净${net.toFixed(1)}%`);
  return net;
}

await duel({}, '全开基线        ');
await duel({ useExecMove: false }, '关闭 execMove   ');
await duel({ useSkillV2: false }, '关闭技能层v2    ');
await duel({ useRecall: false }, '关闭回城        ');
await duel({ useExecMove: false, useSkillV2: false, useRecall: false }, '全部关闭(≈v1)   ');
