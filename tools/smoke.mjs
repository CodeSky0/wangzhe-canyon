// puppeteer 烟雾测试：加载游戏页面，检查 JS 错误与游戏可启动
import puppeteer from 'puppeteer';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const server = http.createServer((req, res) => {
  const url = req.url === '/' ? '/index.html' : req.url;
  const file = path.join(root, url.split('?')[0]);
  if (fs.existsSync(file)) {
    const ext = path.extname(file);
    const type = { '.html': 'text/html', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.png': 'image/png', '.css': 'text/css' }[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type });
    fs.createReadStream(file).pipe(res);
  } else {
    res.writeHead(404); res.end('not found');
  }
});
await new Promise((r) => server.listen(18080, r));

const browser = await puppeteer.launch({
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--enable-unsafe-swiftshader',
    '--use-gl=angle', '--use-angle=swiftshader'],
});
const page = await browser.newPage();
const errors = [];
const notFound = [];
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
page.on('response', (r) => {
  if (r.status() === 404 && !r.url().includes('favicon')) notFound.push(r.url());
});

await page.goto('http://localhost:18080/', { waitUntil: 'networkidle2', timeout: 30000 });
await new Promise((r) => setTimeout(r, 2500));

// 页面应该显示英雄选择界面，点击开始
const clicked = await page.evaluate(() => {
  const btn = document.querySelector('#hero-grid .hero-card, .hero-card, [data-hero], #start, button');
  if (btn) { btn.click(); return btn.className || btn.id || 'button'; }
  return null;
});
console.log('点击元素:', clicked);
await new Promise((r) => setTimeout(r, 6000));

const state = await page.evaluate(() => ({
  hasCanvas: !!document.getElementById('gl'),
  bodyChildren: document.body.children.length,
  title: document.title,
}));
const fatal = errors.filter((e) => !e.includes('Failed to load resource'));
console.log('页面状态:', JSON.stringify(state));
if (notFound.length) console.log('404 资源:', notFound.join(', '));
console.log('JS 错误数:', fatal.length);
fatal.slice(0, 10).forEach((e) => console.log('  ' + e));

await browser.close();
server.close();
if (fatal.length > 0) { console.log('SMOKE FAIL'); process.exit(1); }
console.log('SMOKE PASS');
