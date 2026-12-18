// 构建时由 esbuild 以 dataurl 内联，保证 file:// 直接打开也能加载 WebGL 贴图
import grass from '../assets/tex/grass_512.jpg';
import stone from '../assets/tex/stone_512.jpg';
import water from '../assets/tex/water_512.jpg';
import cliff from '../assets/tex/cliff_512.jpg';
import cloth from '../assets/tex/cloth_512.jpg';
import armor from '../assets/tex/armor_512.jpg';
import skin from '../assets/tex/skin_512.jpg';
import gold from '../assets/tex/gold_512.jpg';
import jade from '../assets/tex/jade_512.jpg';
import stonecarve from '../assets/tex/stonecarve_512.jpg';
import steel from '../assets/tex/steel_512.jpg';
import wood from '../assets/tex/wood_512.jpg';
import roof from '../assets/tex/roof_512.jpg';
import runes from '../assets/tex/runes_512.jpg';

export const TEX = {
  grass, stone, water, cliff, cloth, armor, skin, gold, jade, stonecarve, steel, wood, roof, runes,
};
