// 无头仿真专用 stub：技能演出全部屏蔽，数值判定仍在 skills.js 内完成
import * as THREE from 'three';

const noop = () => {};
export const buildSkillShot = () => ({ position: new THREE.Vector3(), rotation: {} });
export const shotTrail = noop;
export const shotImpact = noop;
export const castSigil = noop;
export const presentSkill = noop;
export const updateHeroSkillFx = noop;
export const clearHeroSkillFx = noop;
export const addAfterimage = noop;
