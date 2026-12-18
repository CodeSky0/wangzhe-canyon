import { build } from 'esbuild';
import fs from 'node:fs';

await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  minify: true,
  target: ['es2020'],
  outfile: 'dist/game.js',
  loader: { '.jpg': 'dataurl', '.png': 'dataurl' },
  logLevel: 'info',
});

const js = fs.readFileSync('dist/game.js', 'utf8').replace(/<\/script/gi, '<\\/script');
const css = fs.readFileSync('src/style.css', 'utf8');
let html = fs.readFileSync('src/index.html', 'utf8');

html = html.replace('<link rel="stylesheet" href="style.css" />', () => `<style>\n${css}\n</style>`);
html = html.replace('<script src="game.js"></script>', () => `<script>\n${js}\n</script>`);

fs.writeFileSync('index.html', html);
// Vercel 静态部署要求输出目录，额外产出一份到 public/，并复制运行时引用的图片资源
fs.mkdirSync('public', { recursive: true });
fs.writeFileSync('public/index.html', html);
for (const dir of ['heroes', 'ui']) {
  fs.cpSync(`assets/${dir}`, `public/assets/${dir}`, { recursive: true });
}
const kb = (Buffer.byteLength(html) / 1024).toFixed(0);
console.log(`built index.html + public/index.html (${kb} KB) with assets/heroes, assets/ui`);
