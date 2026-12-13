// 构建时由 esbuild 以 dataurl 内联，保证 file:// 直接打开也能加载 WebGL 贴图
import grass from '../assets/tex/grass_512.jpg';
import stone from '../assets/tex/stone_512.jpg';
import water from '../assets/tex/water_512.jpg';
import cliff from '../assets/tex/cliff_512.jpg';

export const TEX = { grass, stone, water, cliff };
