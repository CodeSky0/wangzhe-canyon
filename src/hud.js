import { S } from './state.js';
import { HEROES, MAP, TEAM_COLOR } from './data.js';
import { SFX, setMuted, isMuted, initAudio } from './audio.js';
import { isHiddenFrom } from './units.js';

const $ = (id) => document.getElementById(id);
const iconPos = (i) => `${(i % 4) * 33.333}% ${Math.floor(i / 4) * 33.333}%`;
const isTouch = () => document.documentElement.classList.contains('touch');

export const HUD = {
  onPick: null,
  onStart: null,
  onSkill: null,
  onAttack: null,
  onPlayerDeath: null,
};

let selected = HEROES[0];
let bars = new Map();
let annTimer = null;
let petalsRAF = 0;
let minimapCtx = null;
let playerRef = null;
let selVisible = true;
let lastHudUpdate = 0;
let skillBtns = [];
let sbAvatars = [];
let mmAcc = 0;

// ---------------- 载入 ----------------
export function hideLoading() {
  const el = $('loading');
  if (!el) return;
  el.style.opacity = '0';
  setTimeout(() => el.classList.add('hidden'), 750);
}

// ---------------- 选将 ----------------
export function initSelect(onStart) {
  $('select').classList.remove('hidden');
  $('select').style.opacity = '1';
  const grid = $('hero-grid');
  grid.innerHTML = '';
  HEROES.forEach((h) => {
    const card = document.createElement('button');
    card.className = 'hero-card';
    card.dataset.id = h.id;
    card.innerHTML = `
      <img src="${h.portrait}" alt="${h.name}" draggable="false" />
      <div class="hc-shade"></div>
      <span class="hc-lane">${h.role}</span>
      <div class="hc-meta"><span class="hc-name">${h.name}</span><span class="hc-role">${h.title}</span></div>`;
    card.addEventListener('click', () => {
      SFX.select && SFX.select();
      selectHero(h);
    });
    card.addEventListener('mouseenter', () => { SFX.ui && SFX.ui(); });
    grid.appendChild(card);
  });

  selectHero(HEROES[Math.floor(Math.random() * HEROES.length)]);

  $('btn-start').addEventListener('click', () => {
    initAudio();
    SFX.select && SFX.select();
    if (onStart) onStart(selected.id);
  });

  const snd = $('btn-sound');
  snd.addEventListener('click', () => {
    initAudio();
    setMuted(!isMuted());
    snd.textContent = isMuted() ? '音效 关' : '音效 开';
  });

  startPetals();
  requestAnimationFrame(() => hideLoading());
}

function selectHero(h) {
  selected = h;
  document.querySelectorAll('.hero-card').forEach((c) => {
    c.classList.toggle('active', c.dataset.id === h.id);
  });
  $('sel-portrait').src = h.portrait;
  $('sel-name').textContent = h.name;
  $('sel-title').textContent = h.title;
  $('sel-role').textContent = `${h.role} · ${h.roleTag.split('·')[1]?.trim() || ''}`;
  $('sel-desc').textContent = h.desc;
  const stats = [
    ['生存', h.stats.hp / 3500],
    ['输出', h.stats.ad / 150],
    ['护甲', h.stats.armor / 70],
    ['机动', h.stats.speed / 10],
  ];
  $('sel-stats').innerHTML = stats.map(([n, v]) => `
    <div class="stat"><b>${n}</b><i><s style="width:${Math.min(100, Math.round(v * 100))}%"></s></i></div>`).join('');
  $('sel-skills').innerHTML = h.skills.map((sk) => `
    <div class="sel-skill">
      <div class="ico" style="background-position:${iconPos(sk.icon)}"></div>
      <div class="txt"><b>${sk.name}</b><p>${sk.desc}</p></div>
    </div>`).join('');
  if (HUD.onPick) HUD.onPick(h);
}

export function setTeamPreview(allies, enemies) {
  const mk = (list, cls) => list.map((h) => `
    <div class="tp-avatar ${cls}" title="${h.name}"><img src="${h.portrait}" alt="${h.name}" /></div>`).join('');
  $('tp-allies').innerHTML = mk(allies, 'blue');
  $('tp-enemies').innerHTML = mk(enemies, 'red');
}

function startPetals() {
  const c = $('sel-petals');
  if (!c) return;
  const ctx = c.getContext('2d');
  const petals = [];
  const resize = () => { c.width = window.innerWidth; c.height = window.innerHeight; };
  resize();
  window.addEventListener('resize', resize);
  for (let i = 0; i < 26; i++) {
    petals.push({
      x: Math.random() * c.width, y: Math.random() * c.height,
      s: 4 + Math.random() * 6, vx: -0.2 - Math.random() * 0.5, vy: 0.15 + Math.random() * 0.4,
      a: Math.random() * Math.PI * 2, va: (Math.random() - 0.5) * 0.03, o: 0.15 + Math.random() * 0.35,
    });
  }
  const draw = () => {
    if (!selVisible) return;
    ctx.clearRect(0, 0, c.width, c.height);
    for (const p of petals) {
      p.x += p.vx; p.y += p.vy; p.a += p.va;
      if (p.y > c.height + 12) { p.y = -12; p.x = Math.random() * c.width; }
      if (p.x < -12) p.x = c.width + 12;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.a);
      ctx.globalAlpha = p.o;
      ctx.fillStyle = '#ffd9e6';
      ctx.beginPath();
      ctx.ellipse(0, 0, p.s, p.s * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    petalsRAF = requestAnimationFrame(draw);
  };
  draw();
}

export function showGame() {
  selVisible = false;
  cancelAnimationFrame(petalsRAF);
  const sel = $('select');
  sel.style.transition = 'opacity .55s ease';
  sel.style.opacity = '0';
  setTimeout(() => sel.classList.add('hidden'), 600);
  $('game').classList.remove('hidden');
}

// ---------------- 游戏 HUD ----------------
export function initGameHud(player) {
  playerRef = player;
  S.time = 0;
  $('pp-portrait-img').src = player.def.portrait;
  $('pp-name').textContent = `${player.def.name} · ${player.def.title}`;

  const sbBlue = $('sb-blue');
  const sbRed = $('sb-red');
  sbBlue.innerHTML = '';
  sbRed.innerHTML = '';
  for (const team of [0, 1]) {
    const wrap = team === 0 ? sbBlue : sbRed;
    for (const h of S.heroes.filter((x) => x.team === team)) {
      const d = document.createElement('div');
      d.className = `sb-av ${team === 0 ? 'blue' : 'red'}`;
      d.dataset.id = h.id;
      d.title = h.def.name;
      d.innerHTML = `<img src="${h.def.portrait}" alt="" />`;
      wrap.appendChild(d);
    }
  }

  document.querySelectorAll('#skills .skill-btn').forEach((btn) => {
    const i = +btn.dataset.i;
    const sk = player.def.skills[i];
    if (!sk) return;
    btn.querySelector('.sk-icon').style.backgroundPosition = iconPos(sk.icon);
    btn.title = `${sk.name} · ${sk.desc}`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      HUD.onSkill && HUD.onSkill(i);
    });
  });
  skillBtns = Array.from(document.querySelectorAll('#skills .skill-btn'));
  sbAvatars = Array.from(document.querySelectorAll('.sb-av'));
  if (isTouch()) {
    const atk = $('qa-attack');
    if (atk) atk.querySelector('span').textContent = '攻';
    const rec = $('qa-recall');
    if (rec) rec.querySelector('span').textContent = '回';
  }
  $('qa-attack').addEventListener('click', () => HUD.onAttack && HUD.onAttack());
  $('qa-recall').addEventListener('click', () => S.hud.onRecall && S.hud.onRecall());
  const pauseBtn = $('btn-pause');
  if (pauseBtn) pauseBtn.addEventListener('click', () => {
    if (S.over) return;
    S.paused = !S.paused;
    togglePause(S.paused);
  });
  $('btn-restart').addEventListener('click', () => location.reload());
  $('btn-restart-pause').addEventListener('click', () => location.reload());
  $('btn-resume').addEventListener('click', () => {
    S.paused = false;
    togglePause(false);
  });

  // 单位血条
  const layer = $('unit-bars');
  layer.innerHTML = '';
  bars.clear();
  for (const u of S.units) {
    if (u.kind === 'hero' || u.kind === 'tower' || u.kind === 'crystal' || u.kind === 'boss') {
      const el = document.createElement('div');
      el.className = `ubar ${u.kind === 'hero' ? 'hero' : ''}`;
      const nm = u.kind === 'hero' ? `<span class="nm">${u.def.name}</span>` : '';
      el.innerHTML = `${nm}<div class="fill ${u.team === 0 ? 'blue' : u.team === 1 ? 'red' : 'neutral'}"></div>`;
      layer.appendChild(el);
      bars.set(u.id, { el, fill: el.querySelector('.fill') });
    }
  }

  minimapCtx = $('minimap').getContext('2d');
  $('result-overlay').classList.add('hidden');
  $('pause-overlay').classList.add('hidden');
  $('death-overlay').classList.add('hidden');
}

export function updateHud(dt) {
  const p = playerRef;
  if (!p) return;

  // 计时
  const t = Math.floor(S.time);
  const mm = String(Math.floor(t / 60)).padStart(2, '0');
  const ss = String(t % 60).padStart(2, '0');
  $('game-timer').textContent = `${mm}:${ss}`;
  $('score-blue').textContent = S.kills[0];
  $('score-red').textContent = S.kills[1];

  const enemyCrystal = S.structures.find((s) => s.kind === 'crystal' && s.team === 1);
  const obj = $('obj-info');
  if (enemyCrystal) {
    obj.textContent = enemyCrystal.shielded
      ? `敌方水晶护盾 · 推平一路解锁`
      : `敌方水晶暴露 · 发起总攻`;
    obj.style.color = enemyCrystal.shielded ? '#a9bcc4' : '#ffd27a';
  }

  // 玩家状态
  const hpPct = Math.max(0, p.hp / p.maxHp);
  const mpPct = Math.max(0, p.mp / p.maxMp);
  $('pp-hp').style.width = `${hpPct * 100}%`;
  $('pp-mp').style.width = `${mpPct * 100}%`;
  $('pp-hp-text').textContent = `${Math.ceil(p.hp)} / ${Math.round(p.maxHp)}`;
  $('pp-mp-text').textContent = `${Math.ceil(p.mp)} / ${Math.round(p.maxMp)}`;
  $('pp-level').textContent = p.level;
  const need = [180, 420, 700, 1020, 1380, 1780, 2220, 2700, 3220, 3780, 4380, 5020, 5700, 6420][Math.min(13, p.level - 1)] || 1;
  $('pp-xp').style.width = `${Math.min(100, (p.xp / need) * 100)}%`;

  // 经济：金币与已购装备
  const goldEl = $('pp-gold');
  if (goldEl) goldEl.textContent = Math.floor(p.gold || 0);
  const itemsEl = $('pp-items');
  if (itemsEl) itemsEl.textContent = `${(p.items || []).length}/6`;

  // 技能
  skillBtns.forEach((btn) => {
    const i = +btn.dataset.i;
    const cd = p.skillCds[i] || 0;
    const sk = p.def.skills[i];
    const cdEl = btn.querySelector('.sk-cd');
    const txt = btn.querySelector('.sk-txt');
    const pct = Math.max(0, Math.min(1, cd / (sk.cd || 1)));
    cdEl.style.height = `${pct * 100}%`;
    txt.textContent = cd > 0.15 ? Math.ceil(cd) : '';
    btn.classList.toggle('disabled', cd > 0.05 || p.mp < sk.mp || !p.alive);
  });

  // 计分板死亡态
  sbAvatars.forEach((el) => {
    const u = S.heroes.find((h) => h.id === +el.dataset.id);
    if (u) el.classList.toggle('dead', !u.alive);
  });

  // 死亡遮罩
  const death = $('death-overlay');
  if (!p.alive) {
    death.classList.remove('hidden');
    $('respawn-timer').textContent = Math.max(0, Math.ceil(p.respawnT));
  } else {
    death.classList.add('hidden');
  }

  updateUnitBars();
  mmAcc += dt;
  if (mmAcc > 0.08) { mmAcc = 0; drawMinimap(); }
}

function ensureBar(u) {
  let b = bars.get(u.id);
  if (!b) {
    const el = document.createElement('div');
    el.className = `ubar ${u.kind === 'hero' ? 'hero' : ''}`;
    const nm = u.kind === 'hero' ? `<span class="nm">${u.def.name}</span>` : '';
    el.innerHTML = `${nm}<div class="fill ${u.team === 0 ? 'blue' : u.team === 1 ? 'red' : 'neutral'}"></div>`;
    $('unit-bars').appendChild(el);
    b = { el, fill: el.querySelector('.fill') };
    bars.set(u.id, b);
  }
  return b;
}

function updateUnitBars() {
  const p = playerRef;
  if (!p) return;
  const w = window.innerWidth, h = window.innerHeight;
  const cam = S.camera;
  for (const u of S.units) {
    if (u.kind !== 'hero' && u.kind !== 'tower' && u.kind !== 'crystal' && u.kind !== 'boss') continue;
    const b = ensureBar(u);
    if (!u.alive) { b.el.style.display = 'none'; continue; }
    // 敌方隐身/草丛单位不显示血条（无视野）
    if (u.kind === 'hero' && u.team !== p.team && isHiddenFrom(u, p)) { b.el.style.display = 'none'; continue; }
    // 只有英雄血条按视距衰减；塔/水晶/暴君常显
    if (u.kind === 'hero') {
      const d = Math.hypot(u.pos.x - p.pos.x, u.pos.z - p.pos.z);
      if (d > 58) { b.el.style.display = 'none'; continue; }
    }
    const y = u.kind === 'tower' ? 9.6 : u.kind === 'crystal' ? 7.2 : u.kind === 'boss' ? 5.6 : 2.9;
    const v = { x: u.pos.x, y, z: u.pos.z };
    const sp = new THREE_VEC().copy(v).project(cam);
    if (sp.z > 1) { b.el.style.display = 'none'; continue; }
    const sx = (sp.x * 0.5 + 0.5) * w;
    const sy = (-sp.y * 0.5 + 0.5) * h;
    if (sx < -40 || sx > w + 40 || sy < -20 || sy > h + 20) { b.el.style.display = 'none'; continue; }
    b.el.style.display = 'block';
    b.el.style.transform = `translate3d(${sx}px,${sy}px,0)`;
    b.fill.style.width = `${Math.max(0, u.hp / u.maxHp) * 100}%`;
  }
}

// 轻量向量，避免每帧 new THREE.Vector3 依赖
class THREE_VEC {
  constructor() { this.x = 0; this.y = 0; this.z = 0; this.w = 1; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; this.w = 1; return this; }
  applyMatrix4(m) {
    const { x, y, z, w } = this;
    const e = m.elements;
    const cw = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
    this.x = (e[0] * x + e[4] * y + e[8] * z + e[12]) * cw;
    this.y = (e[1] * x + e[5] * y + e[9] * z + e[13]) * cw;
    this.z = (e[2] * x + e[6] * y + e[10] * z + e[14]) * cw;
    return this;
  }
  project(camera) {
    this.applyMatrix4(camera.matrixWorldInverse);
    this.applyMatrix4(camera.projectionMatrix);
    return this;
  }
}

// ---------------- 小地图 ----------------
function drawMinimap() {
  if (!minimapCtx) return;
  const ctx = minimapCtx;
  const W = 232, H = 232;
  const s = W / 112;
  const px = (x) => (x + 56) * s;
  const py = (z) => (z + 56) * s;

  ctx.clearRect(0, 0, W, H);
  // 底色
  const bg = ctx.createRadialGradient(W / 2, H / 2, 8, W / 2, H / 2, W * 0.72);
  bg.addColorStop(0, '#16261f');
  bg.addColorStop(1, '#0a1411');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 河道
  ctx.strokeStyle = 'rgba(58, 150, 150, .38)';
  ctx.lineWidth = 11 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(px(-54), py(-54));
  ctx.lineTo(px(54), py(54));
  ctx.stroke();

  // 兵线
  for (const lane of MAP.lanes) {
    ctx.strokeStyle = 'rgba(214, 226, 200, .42)';
    ctx.lineWidth = 6.4 * s;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    lane.points.forEach((pt, i) => {
      if (i === 0) ctx.moveTo(px(pt.x), py(pt.z));
      else ctx.lineTo(px(pt.x), py(pt.z));
    });
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 226, 170, .12)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // 防御塔
  for (const st of S.structures) {
    if (st.kind !== 'tower') continue;
    ctx.fillStyle = st.alive
      ? (st.team === 0 ? 'rgba(110, 205, 255, .95)' : 'rgba(255, 120, 100, .95)')
      : 'rgba(90, 100, 104, .55)';
    const r = 4.2;
    ctx.fillRect(px(st.pos.x) - r / 2, py(st.pos.z) - r / 2, r, r);
  }

  // 水晶
  for (const st of S.structures) {
    if (st.kind !== 'crystal') continue;
    ctx.beginPath();
    ctx.fillStyle = st.team === 0 ? 'rgba(110, 205, 255, .95)' : 'rgba(255, 120, 100, .95)';
    ctx.arc(px(st.pos.x), py(st.pos.z), 7, 0, Math.PI * 2);
    ctx.fill();
    if (st.shielded) {
      ctx.strokeStyle = 'rgba(190, 235, 255, .8)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(px(st.pos.x), py(st.pos.z), 9.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 野怪
  for (const c of MAP.camps) {
    ctx.beginPath();
    ctx.fillStyle = (c.aliveCount || 0) > 0 ? 'rgba(255, 200, 120, .8)' : 'rgba(120, 120, 120, .35)';
    ctx.arc(px(c.x), py(c.z), 3, 0, Math.PI * 2);
    ctx.fill();
  }
  if (S.boss && S.boss.alive) {
    ctx.beginPath();
    ctx.fillStyle = 'rgba(255, 150, 80, .95)';
    ctx.arc(px(0), py(0), 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 210, 150, .8)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // 英雄（敌方隐身/草丛蹲伏单位在小地图上不可见——视野机制）
  const myTeam = S.player ? S.player.team : 0;
  for (const h of S.heroes) {
    if (!h.alive) continue;
    if (h.team !== myTeam && isHiddenFrom(h, S.player)) continue;
    const isP = h.isPlayer;
    ctx.beginPath();
    ctx.fillStyle = h.team === 0 ? '#6fd0ff' : '#ff8a78';
    ctx.arc(px(h.pos.x), py(h.pos.z), isP ? 4.6 : 3.6, 0, Math.PI * 2);
    ctx.fill();
    if (isP) {
      ctx.strokeStyle = '#ffe6a8';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  // 边框
  ctx.strokeStyle = 'rgba(232, 192, 122, .3)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
}

// ---------------- 播报 ----------------
export function announce(text, ms = 1800) {
  const el = $('announce');
  if (!el) return;
  el.textContent = text;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  el.style.animationDuration = `${ms}ms`;
  if (annTimer) clearTimeout(annTimer);
  annTimer = setTimeout(() => el.classList.remove('show'), ms);
}

export function addFeed(killer, victim) {
  const feed = $('feed');
  if (!feed) return;
  const div = document.createElement('div');
  div.className = 'feed-item';
  div.innerHTML = `<span class="k">${killer.def.name}</span><span class="ki">击杀了</span><span class="v">${victim.def.name}</span>`;
  feed.prepend(div);
  while (feed.children.length > 5) feed.lastChild.remove();
  setTimeout(() => div.remove(), 6500);
}

export function togglePause(on) {
  $('pause-overlay').classList.toggle('hidden', !on);
}

export function showResult(kind) {
  const win = kind === 'victory';
  const card = document.querySelector('.result-card');
  card.classList.toggle('lose', !win);
  $('result-seal').textContent = win ? '胜' : '败';
  $('result-title').textContent = win ? '胜 利' : '失 败';
  $('result-sub').textContent = win ? '敌方水晶已被摧毁，峡谷归你所有' : '我方水晶被摧毁，再整旗鼓';
  const p = playerRef;
  const t = Math.floor(S.time);
  $('result-stats').innerHTML = p ? `
    <div><b>${p.kills}/${p.deaths}/${p.assists || 0}</b> KDA</div>
    <div><b>${p.level}</b>等级</div>
    <div><b>${Math.floor(p.gold || 0)}</b>金币</div>
    <div><b>${(p.items || []).length}/6</b>装备</div>
    <div><b>${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}</b>时长</div>` : '';
  $('result-overlay').classList.remove('hidden');
}

export function showSelect() {
  selVisible = true;
  $('select').classList.remove('hidden');
  $('game').classList.add('hidden');
  startPetals();
}
