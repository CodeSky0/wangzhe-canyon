// 无头仿真专用 stub：草丛判定使用与 world.js 相同的数据规则（隐藏逻辑在仿真中同样生效）
import { MAP } from '../../../src/data.js';

export function inBush(x, z) {
  for (const b of MAP.bushes) {
    if (Math.hypot(x - b.x, z - b.z) < b.r) return true;
  }
  return false;
}

export const createWorld = () => ({});
export const updateWorld = () => {};
