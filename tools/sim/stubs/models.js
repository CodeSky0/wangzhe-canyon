// 无头仿真专用 stub：不构建 three 网格，仅保留 AI/战斗需要的对象形状
const group = () => ({
  position: { copy: () => {}, set: () => {} },
  rotation: { set: () => {} },
  scale: { setScalar: () => {} },
  visible: true,
});

const heroModel = () => ({
  group: group(),
  body: group(),
  ring: { material: { color: { setHex: () => {} } }, scale: { setScalar: () => {} } },
  runeRing: { material: { color: { setHex: () => {} } }, scale: { setScalar: () => {} } },
  baseScale: 1,
});

export const makeHeroModel = heroModel;
export const makeMinionModel = () => ({ group: group() });
export const makeTowerModel = () => ({ group: group() });
export const makeCrystalModel = () => ({ group: group() });
export const makeMonsterModel = () => ({ group: group() });
export const updateModelVisual = () => {};
