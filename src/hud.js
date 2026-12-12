import * as THREE from 'three';
import { S } from './state.js';
import { HEROES, TEAM_CSS, XP_TABLE } from './data.js';
import { SFX, setMuted, isMuted } from './audio.js';

const $ = (id) => document.getElementById(id);
const tmpV = new THREE.Vector3();

const overlay = () => $('overlay');
let ovCtx, ovW = 0, ovH = 0;

export const HUD = {
  selected: null,
  onStart: null,
  onSkill: null,
  onAttack: null,
  onLock: null,
};

export function initSelect(onStart) {
  HUD.onStart = onStart;
  const ab = $('audio-btn');
  if (ab) ab.addEventListener('click', () => { setMuted(!isMuted()); ab.textContent = isMuted() ? '音效 关' : '音效 开'; SFX.ui(); });
  const grid = $('hero-grid');
  grid.innerHTML = '';
  HEROES.forEach((h) => {
    const card = document.createElement('div');
    card.className = 'hero-card';
    card.dataset.id = h.id;
    card.innerHTML = `
      <img src="${h.portrait}" alt="${h.name}" draggable="false" />
      <div class="hc-corner"></div>
      <div class="hc-meta">
        <div class="hc-role">${h.roleEn} · ${h.role}</div>
        <div class="hc-name">${h.name}</div>
        <div class="hc-title">${h.title}</div>
        <div class="hc-tags">${h.tags.map((t) => `<span>${t}</span>`).join('')}</div>
      </div>`;
    card.addEventListener('click', () => selectHero(h.id));
    card.addEventListener('mouseenter', () => showDetail(h));
    grid.appendChild(card);
  });

  $('start-btn').addEventListener('click', () => {
    if (!HUD.selected) return;
    SFX.ui();
    $('select-screen').classList.add('hidden');
    $('game-screen').classList.remove('hidden');
    HUD.onStart(HUD.selected);
  });
}

function selectHero(id) {
  HUD.selected = id;
  SFX.select();
  document.querySelectorAll('.hero-card').forEach((c) => c.classList.toggle('selected', c.dataset.id === id));
  $('start-btn').disabled = false;
  const h = HEROES.find((x) => x.id === id);
  showDetail(h);
  if (HUD.onPick) HUD.onPick(h);
}

function pips(n) {
  let s = '';
  for (let i = 0; i < 5; i++) s += `<i class="${i < n ? 'on' : ''}"></i>`;
  return `<div class="pips">${s}</div>`;
}

function showDetail(h) {
  const el = $('hero-detail');
  const labels = [['survive', '生存'], ['damage', '输出'], ['mobility', '机动'], ['difficulty', '难度']];
  el.innerHTML = `
    <div class="detail-hero">
      <h3>${h.name} · ${h.title}</h3>
      <p>${h.role} · ${h.tags.join(' / ')} · 被动【${h.passive.name}】${h.passive.desc}</p>
    </div>
    <div class="detail-stats">
      ${labels.map(([k, name]) => `<div class="dstat"><span>${name}</span>${pips(h.ratings[k])}</div>`).join('')}
    </div>
    <div class="detail-skills">
      ${h.skills.map((s) => `<div class="dskill"><div class="k">${s.key} · ${s.cd}s</div><div class="n">${s.name}</div><div class="d">${s.desc}</div></div>`).join('')}
    </div>`;
}

export function setTeamPreview(allies, enemies) {
  $('team-preview').innerHTML = `
    <div>我方 NPC：<b>${allies.map((h) => h.name).join(' · ')}</b></div>
    <div>敌方 NPC：<b>${enemies.map((h) => h.name).join(' · ')}</b></div>`;
}

export function initGameHud(player) {
  const p = player;
  $('p-portrait').src = p.def.portrait;
  $('p-name').textContent = p.def.name;
  $('p-role').textContent = p.def.role;

  const bar = $('skill-bar');
  bar.innerHTML = '';
  p.def.skills.forEach((sk, i) => {
    const b = document.createElement('div');
    b.className = `skill-btn${i === 3 ? ' ult' : ''}`;
    b.dataset.idx = i;
    b.innerHTML = `
      <span class="key">${sk.key}</span>
      <span class="glyph">${sk.icon}</span>
      <span class="cd"></span>
      <span class="cost">${sk.cost}</span>`;
    b.addEventListener('click', () => HUD.onSkill && HUD.onSkill(i));
    bar.appendChild(b);
    sk._el = b;
    sk._cdEl = b.querySelector('.cd');
    b._cdEl = sk._cdEl;
  });

  const atk = document.createElement('div');
  atk.className = 'attack-btn';
  atk.innerHTML = '<div><b>攻</b>普攻</div>';
  atk.addEventListener('click', () => HUD.onAttack && HUD.onAttack());
  bar.insertBefore(atk, bar.firstChild);

  sizeOverlay();
  window.addEventListener('resize', sizeOverlay);
  announce('敌军还有 5 秒到达战场', 2200);
}

export function sizeOverlay() {
  const c = overlay();
  if (!c) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  ovW = window.innerWidth; ovH = window.innerHeight;
  c.width = ovW * dpr; c.height = ovH * dpr;
  ovCtx = c.getContext('2d');
  ovCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

export function announce(text, ms = 1800) {
  const el = $('announce');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), ms);
}

export function addFeed(text, team) {
  const el = $('feed');
  if (!el) return;
  const d = document.createElement('div');
  d.className = `feed-item ${team === 0 ? 'blue' : 'red'}`;
  d.textContent = text;
  el.appendChild(d);
  setTimeout(() => { d.style.transition = 'opacity .5s'; d.style.opacity = '0'; }, 5200);
  setTimeout(() => d.remove(), 5900);
  while (el.children.length > 6) el.removeChild(el.firstChild);
}

export function updateHud(dt) {
  if (!S.player) return;
  const p = S.player;
  const hpPct = Math.max(0, p.hp / p.maxHp) * 100;
  $('p-hp-fill').style.width = hpPct + '%';
  $('p-shield-fill').style.width = Math.min(100, (p.shield / p.maxHp) * 100) + '%';
  $('p-hp-text').textContent = `${Math.max(0, Math.ceil(p.hp))} / ${p.maxHp}`;
  $('p-mp-fill').style.width = Math.max(0, (p.mp / p.maxMp) * 100) + '%';
  $('p-mp-text').textContent = `${Math.ceil(p.mp)} / ${p.maxMp}`;
  $('p-level').textContent = p.level;

  const nextXp = p.level < 8 ? XP_TABLE[p.level] : XP_TABLE[7];
  const prevXp = XP_TABLE[p.level - 1] || 0;
  const pct = p.level >= 8 ? 100 : Math.min(100, ((p.xp - prevXp) / Math.max(1, nextXp - prevXp)) * 100);
  $('p-xp-fill').style.width = pct + '%';

  $('score-blue').textContent = S.kills[0];
  $('score-red').textContent = S.kills[1];
  const t = Math.floor(S.time);
  $('timer').textContent = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;

  const enemyTower = S.towers.find((x) => x.team === 1 && x.alive);
  const myTower = S.towers.find((x) => x.team === 0 && x.alive);
  $('obj-blue').textContent = enemyTower ? `${Math.ceil((enemyTower.hp / enemyTower.maxHp) * 100)}%` : '已摧毁';
  $('obj-red').textContent = myTower ? `${Math.ceil((myTower.hp / myTower.maxHp) * 100)}%` : '已摧毁';

  p.def.skills.forEach((sk, i) => {
    const el = sk._el;
    if (!el) return;
    const cd = Math.max(0, p.skillCds[i]);
    const frac = cd > 0 ? cd / sk.cd : 0;
    if (cd > 0) {
      el._cdEl.style.background = `conic-gradient(rgba(3,8,14,.86) ${frac * 360}deg, rgba(3,8,14,0) ${frac * 360}deg)`;
      el._cdEl.textContent = cd > 1 ? Math.ceil(cd) : cd.toFixed(1);
    } else {
      el._cdEl.style.background = 'none';
      el._cdEl.textContent = '';
    }
    el.classList.toggle('no-mana', p.mp < sk.cost && cd <= 0);
    el.classList.toggle('ready', cd <= 0 && p.mp >= sk.cost);
  });

  const rEl = $('respawn');
  if (!p.alive) {
    rEl.classList.add('show');
    rEl.textContent = `复活倒计时 ${Math.ceil(Math.max(0, p.respawnTimer))} 秒`;
  } else rEl.classList.remove('show');

  drawOverlay();
  drawMinimap();
}

function drawOverlay() {
  if (!ovCtx) return;
  const ctx = ovCtx;
  ctx.clearRect(0, 0, ovW, ovH);
  const cam = S.camera;
  if (!cam) return;

  for (const u of S.units) {
    if (!u.alive || u.kind === 'crystal' && u.protected === false) { /* still draw */ }
    if (!u.alive) continue;
    if (u.kind === 'crystal') continue;
    tmpV.set(u.pos.x, u.kind === 'tower' ? 6.2 : (u.kind === 'minion' ? 1.85 : 2.62), u.pos.z).project(cam);
    if (tmpV.z > 1) continue;
    const x = (tmpV.x * 0.5 + 0.5) * ovW;
    const y = (-tmpV.y * 0.5 + 0.5) * ovH;
    if (x < -120 || x > ovW + 120 || y < -60 || y > ovH + 60) continue;

    const isHero = u.kind === 'hero';
    const isTower = u.kind === 'tower';
    const width = isTower ? 82 : isHero ? 64 : 26;
    const height = isTower ? 7 : isHero ? 7 : 4;
    const hpPct = Math.max(0, u.hp / u.maxHp);
    const col = TEAM_CSS[u.team];

    ctx.save();
    ctx.globalAlpha = 1;
    // frame
    ctx.fillStyle = 'rgba(3,7,12,.78)';
    ctx.fillRect(x - width / 2 - 1, y - 1, width + 2, height + 2);
    // fill
    const grad = ctx.createLinearGradient(x - width / 2, 0, x + width / 2, 0);
    if (isHero && u === S.player) {
      grad.addColorStop(0, '#4ce38a'); grad.addColorStop(1, '#a8ffd0');
    } else if (u.team === 0) {
      grad.addColorStop(0, '#1c7ed6'); grad.addColorStop(1, '#63c6ff');
    } else {
      grad.addColorStop(0, '#c0392b'); grad.addColorStop(1, '#ff8a6b');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(x - width / 2, y, width * hpPct, height);
    if (u.shield > 0) {
      const sp = Math.min(1, u.shield / u.maxHp);
      ctx.fillStyle = 'rgba(190,235,255,.9)';
      ctx.fillRect(x - width / 2, y, width * Math.min(1, hpPct + sp), 2.5);
    }
    // border
    ctx.strokeStyle = isHero ? col : 'rgba(255,255,255,.22)';
    ctx.lineWidth = isHero ? 1.2 : 0.8;
    ctx.strokeRect(x - width / 2 - 1, y - 1, width + 2, height + 2);

    if (isHero) {
      ctx.font = '600 11px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,.85)';
      ctx.fillStyle = u === S.player ? '#ffe6a8' : col;
      const label = `Lv.${u.level} ${u.def.name}`;
      ctx.strokeText(label, x, y - 6);
      ctx.fillText(label, x, y - 6);
      if (u.stealth) {
        ctx.fillStyle = 'rgba(180,120,255,.9)';
        ctx.font = '10px sans-serif';
        ctx.fillText('隐身', x, y + 20);
      }
    }
    ctx.restore();
  }

  // damage texts
  for (let i = S.texts.length - 1; i >= 0; i--) {
    const t = S.texts[i];
    t.life -= 1 / 60;
    if (t.life <= 0) { S.texts.splice(i, 1); continue; }
    tmpV.set(t.x, t.y + (1 - t.life / t.maxLife) * 1.6, t.z).project(cam);
    if (tmpV.z > 1) continue;
    const x = (tmpV.x * 0.5 + 0.5) * ovW;
    const y = (-tmpV.y * 0.5 + 0.5) * ovH;
    const a = Math.min(1, t.life / (t.maxLife * 0.55));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `700 ${13 * t.size}px "PingFang SC", sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3.4;
    ctx.strokeStyle = 'rgba(0,0,0,.9)';
    ctx.strokeText(t.text, x, y);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, x, y);
    ctx.restore();
  }
}

function drawMinimap() {
  const c = $('minimap');
  if (!c) return;
  const ctx = c.getContext('2d');
  const W = c.width, H = c.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#0a1219';
  ctx.fillRect(0, 0, W, H);

  const x0 = -72, x1 = 72, z0 = -26, z1 = 26;
  const mx = (x) => ((x - x0) / (x1 - x0)) * W;
  const mz = (z) => ((z - z0) / (z1 - z0)) * H;

  // grass tint
  ctx.fillStyle = 'rgba(45,90,58,.35)';
  ctx.fillRect(0, 0, W, H);
  // lane
  ctx.fillStyle = 'rgba(150,140,120,.45)';
  ctx.fillRect(mx(-62), mz(-5.7), mx(62) - mx(-62), mz(5.7) - mz(-5.7));
  // river
  ctx.fillStyle = 'rgba(80,180,230,.35)';
  ctx.fillRect(mx(-6), 0, mx(6) - mx(-6), H);

  // bases
  for (const [team, bx] of [[0, -58], [1, 58]]) {
    ctx.beginPath();
    ctx.moveTo(mx(bx), mz(0) - 9);
    ctx.lineTo(mx(bx) + 8, mz(0));
    ctx.lineTo(mx(bx), mz(0) + 9);
    ctx.lineTo(mx(bx) - 8, mz(0));
    ctx.closePath();
    ctx.fillStyle = TEAM_CSS[team];
    ctx.fill();
  }

  for (const t of S.towers) {
    ctx.fillStyle = t.alive ? TEAM_CSS[t.team] : '#47525f';
    ctx.fillRect(mx(t.pos.x) - 5, mz(t.pos.z) - 5, 10, 10);
    ctx.strokeStyle = 'rgba(255,255,255,.5)';
    ctx.lineWidth = 1;
    ctx.strokeRect(mx(t.pos.x) - 5, mz(t.pos.z) - 5, 10, 10);
  }

  for (const m of S.minions) {
    if (!m.alive) continue;
    ctx.fillStyle = TEAM_CSS[m.team];
    ctx.globalAlpha = 0.85;
    ctx.fillRect(mx(m.pos.x) - 1.5, mz(m.pos.z) - 1.5, 3, 3);
  }
  ctx.globalAlpha = 1;

  for (const h of S.heroes) {
    if (!h.alive) continue;
    const x = mx(h.pos.x), y = mz(h.pos.z);
    if (h === S.player) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(Math.cos(h.yaw), Math.sin(h.yaw)));
      ctx.beginPath();
      ctx.moveTo(8, 0); ctx.lineTo(-5, 5); ctx.lineTo(-5, -5);
      ctx.closePath();
      ctx.fillStyle = '#ffe6a8';
      ctx.shadowColor = '#ffcf6b';
      ctx.shadowBlur = 12;
      ctx.fill();
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = TEAM_CSS[h.team];
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
}

export function showResult(result) {
  const el = $('result-overlay');
  el.classList.remove('hidden');
  const title = $('result-title');
  title.textContent = result.playerWin ? '胜利' : '失败';
  title.classList.toggle('lose', !result.playerWin);
  $('result-sub').textContent = result.playerWin ? '敌方水晶已被摧毁 · VICTORY' : '我方水晶被摧毁 · DEFEAT';
  const p = S.player;
  $('result-stats').innerHTML = `
    <div><span>击杀</span><b>${p.kills}</b></div>
    <div><span>阵亡</span><b>${p.deaths}</b></div>
    <div><span>等级</span><b>${p.level}</b></div>`;
  $('again-btn').onclick = () => location.reload();
  if (result.playerWin) SFX.win(); else SFX.lose();
}

export function togglePause(show) {
  $('pause-overlay').classList.toggle('hidden', !show);
}
