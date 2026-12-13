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
const kb = (Buffer.byteLength(html) / 1024).toFixed(0);
console.log(`built index.html (${kb} KB)`);
