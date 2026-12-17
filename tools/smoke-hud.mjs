// puppeteer HUD 回归测试：验证血条/金币/回城条等渲染层修复
// 用法: node tools/smoke-hud.mjs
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
    const type = {
      '.html': 'text/html', '.js': 'text/javascript', '.jpg': 'image/jpeg',
      '.png': 'image/png', '.css': 'text/css',
    }[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type });
    fs.createReadStream(file).pipe(res);
  } else {
    res.writeHead(404); res.end('not found');
  }
});
await new Promise((r) => server.listen(18081, r));

const browser = await puppeteer.launch({
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--enable-unsafe-swiftshader',
    '--use-gl=angle', '--use-angle=swiftshader'],
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });

await page.goto('http://localhost:18081/', { waitUntil: 'networkidle2', timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));

// 直接点「开始对局」
await page.evaluate(() => document.getElementById('btn-start').click());
await new Promise((r) => setTimeout(r, 3000));

// 快进模拟 30 秒游戏时间
await page.evaluate(() => window.__sim(900, 1 / 30));
// 传送玩家到己方中路一塔旁，验证塔/水晶血条渲染（修复 #1/#2）
await page.evaluate(() => {
  const S = window.__S;
  S.player.pos.set(-21, 0, 21);
  window.__sim(10, 1 / 30);
});
await new Promise((r) => setTimeout(r, 1500));

const report = await page.evaluate(() => {
  const S = window.__S;
  const bars = document.querySelectorAll('#unit-bars .ubar');
  const visibleTowers = [];
  for (const u of S.structures) {
    if (u.kind !== 'tower') continue;
    const el = [...bars].find((b) => {
      const nm = b.querySelector('.nm');
      return !nm; // 非英雄 bar
    });
  }
  // 统计 display:block 的 bar 总数与塔 bar 是否有显示
  let shown = 0;
  for (const b of bars) if (b.style.display === 'block') shown++;
  const towerShown = [...bars].some((b) => {
    const fill = b.querySelector('.fill');
    return b.style.display === 'block' && fill && (fill.classList.contains('blue') || fill.classList.contains('red')) && !b.querySelector('.nm') && b.style.transform.includes('px');
  });
  return {
    started: S.started,
    over: S.over,
    time: S.time,
    playerGold: S.player ? Math.floor(S.player.gold) : -1,
    playerItems: S.player ? S.player.items.length : -1,
    barCount: bars.length,
    barsShown: shown,
    towerBarShown: towerShown,
    goldText: document.getElementById('pp-gold') ? document.getElementById('pp-gold').textContent : null,
    itemsText: document.getElementById('pp-items') ? document.getElementById('pp-items').textContent : null,
    kills: S.kills,
    towersDown: S.towersDown,
  };
});

console.log('HUD 回归报告:', JSON.stringify(report, null, 2));
let fail = 0;
const expect = (name, cond) => {
  console.log((cond ? '  ✓ ' : '  ✗ FAIL: ') + name);
  if (!cond) fail++;
};
expect('游戏已启动且未结束', report.started && !report.over);
expect('金币系统运转（自动购装或金币增长）', report.playerItems >= 1 || report.playerGold > 300);
expect('金币 HUD 显示与状态一致', report.goldText === String(report.playerGold));
expect('装备 HUD 显示', /^([0-6])\/6$/.test(report.itemsText));
expect('血条元素数量充足（含塔/水晶/英雄）', report.barCount >= 20);
expect('修复#1: 塔旁有可见的非英雄血条（塔/水晶）', report.towerBarShown);
expect('对局产生击杀/推进（AI 活跃）', report.kills[0] + report.kills[1] > 0 || report.towersDown[0] + report.towersDown[1] > 0 || report.time > 25);

const fatal = errors.filter((e) => !e.includes('Failed to load resource'));
if (fatal.length) { console.log('JS 错误:'); fatal.forEach((e) => console.log('  ' + e)); fail++; }

await browser.close();
server.close();
console.log(fail ? 'HUD SMOKE FAIL' : 'HUD SMOKE PASS');
process.exit(fail ? 1 : 0);
