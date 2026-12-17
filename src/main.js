import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { S } from './state.js';
import { HEROES, MAP, TEAM_COLOR } from './data.js';
import { createWorld, updateWorld, inBush } from './world.js';
import { initFX, updateFX, ringPulse, spawnParticles, addSlash } from './fx.js';
import {
  spawnHero, spawnMinion, spawnTower, spawnCrystal, spawnCamp, spawnBoss,
  updateUnits, updateCamps, cleanupUnits, nearestEnemy, attackTarget, isStunned,
  unitDistance, moveSpeedOf, faceTo, isHiddenFrom,
} from './units.js';
import { castSkill, updateSkills, skillReady } from './skills.js';
import { updateAI, assignLane } from './ai.js';
import { WINPROB_W } from './winprobModel.js';
import { initAudio, SFX } from './audio.js';
import {
  initSelect, initGameHud, updateHud, setTeamPreview, togglePause, announce, HUD,
  showGame, addFeed, showResult,
} from './hud.js';

let renderer, camera, composer, bloomPass, clock;
let aimRing;
const keys = new Set();
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const mouseNdc = new THREE.Vector2();
const tmp = new THREE.Vector3();
const camFwd = new THREE.Vector3();
const camTarget = new THREE.Vector3();
const camDesired = new THREE.Vector3();
const introFrom = new THREE.Vector3();

let previewAllies = [];
let previewEnemies = [];
let recallT = 0;
let introT = 0;
let lowFpsTime = 0;
let frames = 0, fpsAcc = 0;
let started = false;
let skillClickBlockUntil = 0;

// 全局 AI 版本：3 = v3 强化决策层（集火/风筝拉扯/交战筛选/协防/推进/水晶收官）
const AI_VERSION = 3;

// 动态难度（DDA）：遇强则强、遇弱则弱。AI 队伍落后时强度上升、领先时收力；
// 并结合玩家 KDA 微调对手强度；带轻微噪声，保持对局趣味与变数。
const DDA_ENABLED = true;
const DDA_MIN = 0.75;
const DDA_MAX = 1.3;
const ddaState = [1, 1];
let ddaTimer = 0;

function teamStrength(team) {
  let lvl = 0;
  for (const h of S.heroes) if (h.alive && h.team === team) lvl += h.level;
  const towersDone = S.towersDown[1 - team] || 0; // 本队推掉的敌塔数
  return lvl + (S.kills[team] || 0) * 1.2 + towersDone * 3.0;
}

// 线性胜率打分器：输入团队状态特征 → 预测该队胜率（真实游戏用于 DDA 力度）
function winProb(team) {
  if (!WINPROB_W || WINPROB_W.length !== 6) return 0.5;
  const opp = 1 - team;
  let lvl = 0, hp = 0, alive = 0, olvl = 0, ohp = 0, oalive = 0;
  for (const h of S.heroes) {
    if (h.team === team) { lvl += h.level; if (h.alive) { alive++; hp += h.hp / h.maxHp; } }
    else if (h.team === opp) { olvl += h.level; if (h.alive) { oalive++; ohp += h.hp / h.maxHp; } }
  }
  const towersAdv = (S.towersDown[opp] || 0) - (S.towersDown[team] || 0);
  const killAdv = (S.kills[team] || 0) - (S.kills[opp] || 0);
  const f = [1, (lvl - olvl) / 10, killAdv / 5, towersAdv / 3, (hp - ohp) / 5, alive - oalive];
  let z = 0;
  for (let i = 0; i < 6; i++) z += WINPROB_W[i] * f[i];
  return 1 / (1 + Math.exp(-z));
}

function updateDDA(dt) {
  if (!DDA_ENABLED) return;
  const clamp = (v) => Math.max(DDA_MIN, Math.min(DDA_MAX, v));
  let t0, t1;
  const useModel = WINPROB_W && WINPROB_W.some((x) => Math.abs(x) > 1e-6);
  if (useModel) {
    // 用训练好的线性胜率打分器：预测胜率低=落后→强度上升（橡皮筋）
    const p0 = winProb(0), p1 = winProb(1);
    t0 = 1 + 1.2 * (0.5 - p0);
    t1 = 1 + 1.2 * (0.5 - p1);
  } else {
    const s0 = teamStrength(0), s1 = teamStrength(1);
    t0 = 1 + 0.006 * (s1 - s0);
    t1 = 1 + 0.006 * (s0 - s1);
  }
  // 玩家（team0）越强，敌方(team1)越强：遇强则强、遇弱则弱
  if (S.player) {
    const kda = (S.player.kills + 1) / (S.player.deaths + 1);
    t1 += 0.09 * Math.max(-1, Math.min(2, kda - 1));
  }
  t0 = clamp(t0); t1 = clamp(t1);
  // 平滑过渡 + 轻微随机波动（趣味）
  const k = Math.min(1, dt * 0.8);
  ddaState[0] += (t0 - ddaState[0]) * k;
  ddaState[1] += (t1 - ddaState[1]) * k;
  ddaTimer -= dt;
  if (ddaTimer <= 0) {
    ddaTimer = 1.5;
    ddaState[0] = clamp(ddaState[0] + (Math.random() - 0.5) * 0.06);
    ddaState[1] = clamp(ddaState[1] + (Math.random() - 0.5) * 0.06);
  }
  S.aiDDA = [ddaState[0], ddaState[1]];
}

const canvasEl = () => document.getElementById('gl');

// ---------------- 设备与触屏 ----------------
const IS_TOUCH = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const IS_PHONE = IS_TOUCH;
const MAX_PR = IS_PHONE ? 1.3 : 1.6;
const CAM_Y = IS_PHONE ? 19.6 : 21.6;
const CAM_Z = IS_PHONE ? 18.0 : 19.6;

if (IS_TOUCH) document.documentElement.classList.add('touch');
S.mobile = IS_PHONE;

const touch = {
  joy: { x: 0, z: 0, active: false, id: null, cx: 0, cy: 0, max: 44 },
  aim: {
    active: false, id: null, i: -1, moved: false, sx: 0, sy: 0,
    x: 0, z: 0, range: 6, radius: 3, btn: null, selfCentered: false,
    dirX: 0, dirZ: 1, reach: 4,
  },
};

function haptic(ms = 8) {
  if (IS_PHONE && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) {} }
}

function boot() {
  renderer = new THREE.WebGLRenderer({
    canvas: canvasEl(), antialias: true, powerPreference: 'high-performance', alpha: false,
  });
  renderer.setPixelRatio(Math.min(MAX_PR, window.devicePixelRatio || 1));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = IS_PHONE ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  S.scene = scene;
  camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.5, 700);
  camera.position.set(-70, 60, 90);
  camera.lookAt(0, 0, 0);
  S.camera = camera;

  S.world = createWorld(scene, { mobile: IS_PHONE });
  initFX(scene);
  clock = new THREE.Clock();

  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth * (IS_PHONE ? 0.5 : 1), window.innerHeight * (IS_PHONE ? 0.5 : 1)),
    0.2, 0.5, 1.15,
  );
  composer.addPass(bloomPass);
  composer.addPass(new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uAspect: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv;
      void main(){
        vec2 uv = vUv;
        float d = length(uv - 0.5);
        vec3 col;
        col.r = texture2D(tDiffuse, uv + vec2(0.0009 * d, 0.0)).r;
        col.g = texture2D(tDiffuse, uv).g;
        col.b = texture2D(tDiffuse, uv - vec2(0.0009 * d, 0.0)).b;
        float l = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(vec3(l), col, 1.04);
        col = (col - 0.5) * 1.09 + 0.5;
        col.rgb += vec3(0.010, 0.020, 0.030) * (1.0 - l);
        float vig = smoothstep(0.42, 0.92, d);
        col = mix(col, vec3(0.035, 0.055, 0.065), vig * 0.55);
        float g = fract(sin(dot(uv + uTime * 0.0007, vec2(12.9898, 78.233))) * 43758.5453);
        col += (g - 0.5) * 0.010;
        gl_FragColor = vec4(col, 1.0);
      }`,
  }));
  composer.addPass(new OutputPass());

  // 鼠标落点指示
  aimRing = new THREE.Mesh(
    new THREE.RingGeometry(0.72, 1.0, 48),
    new THREE.MeshBasicMaterial({
      color: 0xffe6a8, transparent: true, opacity: 0.32,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }),
  );
  aimRing.rotation.x = -Math.PI / 2;
  aimRing.position.y = 0.07;
  aimRing.visible = false;
  scene.add(aimRing);

  window.addEventListener('resize', onResizeSoon);
  window.addEventListener('orientationchange', onResizeSoon);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', onResizeSoon);
  const portraitMq = window.matchMedia('(orientation: portrait)');
  const onOrientation = () => {
    onResizeSoon();
    if (IS_TOUCH && portraitMq.matches && started && !S.paused && !S.over) {
      S.paused = true;
      togglePause(true);
      resetJoystick();
    }
  };
  if (portraitMq.addEventListener) portraitMq.addEventListener('change', onOrientation);
  else if (portraitMq.addListener) portraitMq.addListener(onOrientation);
  bindInput();

  S.hud = { addFeed, announce, showResult, onRecall: () => startRecall(S.player) };
  window.__S = S;
  window.__HUD = HUD;
  window.__touch = touch;
  window.__aimRing = aimRing;
  window.__step = (n, dt = 0.033) => { for (let i = 0; i < n; i++) tick(dt); };
  window.__sim = (n, dt = 0.05) => { for (let i = 0; i < n; i++) simulate(dt); };
  window.__cast = (heroIndex, skillIndex, x, z) => {
    const h = S.heroes[heroIndex] || S.player;
    if (!h) return false;
    h.level = Math.max(h.level || 1, 15);
    h.mp = 9999;
    h.stunT = 0;
    h.silenced = 0;
    h.anim.cast = 0;
    if (h.skillCds) h.skillCds[skillIndex] = 0;
    h.anim.cast = 0;
    return castSkill(h, skillIndex, { x, z }, { silent: true });
  };

  HUD.onPick = (hero) => {
    const others = HEROES.filter((h) => h.id !== hero.id).slice().sort(() => Math.random() - 0.5);
    previewAllies = others.slice(0, 4);
    previewEnemies = others.slice(4);
    setTeamPreview(previewAllies, previewEnemies);
  };
  initSelect((id) => startGame(id));
  HUD.onSkill = (i) => {
    if (performance.now() < skillClickBlockUntil) return;
    if (!S.player || !S.player.alive) return;
    doCast(S.player, i);
  };
  HUD.onAttack = () => { if (S.player && S.player.alive) manualAttack(); };
  HUD.onPlayerDeath = () => { if (S.player) S.shake = Math.max(S.shake, 0.5); };

  requestAnimationFrame(idleLoop);
}

function idleLoop() {
  if (!started) {
    requestAnimationFrame(idleLoop);
  }
}

function onResize() {
  if (!camera) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (composer) composer.setSize(window.innerWidth, window.innerHeight);
  if (bloomPass) {
    bloomPass.setSize(
      window.innerWidth * (IS_PHONE ? 0.5 : 1),
      window.innerHeight * (IS_PHONE ? 0.5 : 1),
    );
  }
  if (IS_TOUCH && started && !S.paused && !S.over && window.innerHeight > window.innerWidth) {
    S.paused = true;
    togglePause(true);
    resetJoystick();
  }
}

let resizeTimer = 0;
function onResizeSoon() {
  onResize();
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(onResize, 260);
}

function enterImmersive() {
  if (!IS_TOUCH) return;
  try {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) {
      const p = el.requestFullscreen({ navigationUI: 'hide' });
      if (p && p.catch) p.catch(() => {});
    }
  } catch (e) {}
  try {
    if (screen.orientation && screen.orientation.lock) {
      const p = screen.orientation.lock('landscape');
      if (p && p.catch) p.catch(() => {});
    }
  } catch (e) {}
}

// ---------------- 输入 ----------------
function bindInput() {
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'q', 'e', 'r', 'f', 'b', ' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
    keys.add(k);
    if (!started) return;
    if (k === 'escape') {
      if (S.over) return;
      S.paused = !S.paused;
      togglePause(S.paused);
      resetJoystick();
      return;
    }
    if (S.paused || S.over) return;
    const p = S.player;
    if (!p || !p.alive) return;
    // 技能键 QERF：W 保留给移动（修复 W 键既移动又施法的冲突）
    if (k === 'q') doCast(p, 0);
    if (k === 'e') doCast(p, 1);
    if (k === 'r') doCast(p, 2);
    if (k === 'f') doCast(p, 3);
    if (k === ' ') manualAttack();
    if (k === 'b') startRecall(p);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => { keys.clear(); resetJoystick(); });

  window.addEventListener('mousemove', (e) => {
    if (IS_TOUCH) return;
    mouseNdc.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouseNdc.y = -(e.clientY / window.innerHeight) * 2 + 1;
  });
  window.addEventListener('mousedown', (e) => {
    if (IS_TOUCH || e.button !== 0 || !started || S.paused || S.over) return;
    if (e.target.closest && e.target.closest('#skills,#minimap-wrap,#player-panel,#topbar,#quick-actions,#btn-pause')) return;
    pickTarget(e.clientX, e.clientY);
  });
  window.addEventListener('pointerdown', (e) => {
    if (!IS_TOUCH || e.pointerType === 'mouse' || !started || S.paused || S.over) return;
    if (e.target.closest && e.target.closest('#skills,#minimap-wrap,#player-panel,#topbar,#quick-actions,#btn-pause,#joystick')) return;
    if (e.clientX > window.innerWidth - 280 && e.clientY > window.innerHeight - 230) return;
    pickTarget(e.clientX, e.clientY);
  }, { passive: true });
  window.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

  bindJoystick();
  bindSkillTouch();
}

// ---------------- 触屏：摇杆 ----------------
function bindJoystick() {
  const base = document.getElementById('joystick');
  const knob = document.getElementById('js-knob');
  if (!base || !knob) return;

  const apply = (clientX, clientY) => {
    let dx = clientX - touch.joy.cx;
    let dy = clientY - touch.joy.cy;
    const len = Math.hypot(dx, dy);
    const max = touch.joy.max;
    if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
    knob.style.transform = `translate3d(${dx}px,${dy}px,0)`;
    const nx = dx / max, ny = dy / max;
    const m = Math.hypot(nx, ny);
    if (m < 0.16) {
      touch.joy.x = 0; touch.joy.z = 0;
    } else {
      touch.joy.x = nx; touch.joy.z = ny;
    }
  };

  base.addEventListener('pointerdown', (e) => {
    if (!started || S.paused || S.over) return;
    e.preventDefault();
    e.stopPropagation();
    const r = base.getBoundingClientRect();
    touch.joy.cx = r.left + r.width / 2;
    touch.joy.cy = r.top + r.height / 2;
    touch.joy.max = r.width * 0.32;
    touch.joy.id = e.pointerId;
    touch.joy.active = true;
    try { base.setPointerCapture(e.pointerId); } catch (err) {}
    apply(e.clientX, e.clientY);
  }, { passive: false });

  base.addEventListener('pointermove', (e) => {
    if (touch.joy.id !== e.pointerId) return;
    e.preventDefault();
    apply(e.clientX, e.clientY);
  }, { passive: false });

  const end = (e) => {
    if (touch.joy.id !== e.pointerId) return;
    touch.joy.id = null;
    touch.joy.active = false;
    touch.joy.x = 0; touch.joy.z = 0;
    knob.style.transform = 'translate3d(0,0,0)';
  };
  base.addEventListener('pointerup', end);
  base.addEventListener('pointercancel', end);
}

function resetJoystick() {
  touch.joy.id = null;
  touch.joy.active = false;
  touch.joy.x = 0; touch.joy.z = 0;
  const knob = document.getElementById('js-knob');
  if (knob) knob.style.transform = 'translate3d(0,0,0)';
}

// ---------------- 触屏：技能拖动瞄准 ----------------
function bindSkillTouch() {
  document.querySelectorAll('#skills .skill-btn').forEach((btn) => {
    btn.addEventListener('pointerdown', (e) => {
      if (!IS_TOUCH || !started || S.paused || S.over) return;
      const p = S.player;
      if (!p || !p.alive) return;
      e.preventDefault();
      e.stopPropagation();
      const i = +btn.dataset.i;
      const sk = p.def.skills[i];
      if (!sk) return;
      const a = touch.aim;
      a.active = true;
      a.id = e.pointerId;
      a.i = i;
      a.btn = btn;
      a.moved = false;
      a.sx = e.clientX;
      a.sy = e.clientY;
      a.range = sk.range || Math.max(4, (sk.radius || 3) * 1.6);
      a.radius = Math.max(2, sk.radius || 2.6);
      a.selfCentered = !sk.range && ['nova', 'zone', 'buff', 'heal'].includes(sk.type);
      a.x = p.pos.x + Math.sin(p.facing || 0) * a.range * 0.7;
      a.z = p.pos.z + Math.cos(p.facing || 0) * a.range * 0.7;
      btn.classList.add('aiming');
      try { btn.setPointerCapture(e.pointerId); } catch (err) {}
      updateAimDrag(e.clientX, e.clientY);
    }, { passive: false });

    btn.addEventListener('pointermove', (e) => {
      if (touch.aim.id !== e.pointerId) return;
      e.preventDefault();
      updateAimDrag(e.clientX, e.clientY);
    }, { passive: false });

    const finish = (e) => {
      const a = touch.aim;
      if (a.id !== e.pointerId) return;
      const i = a.i;
      if (a.btn) a.btn.classList.remove('aiming');
      a.active = false; a.id = null; a.btn = null;
      const p = S.player;
      if (!p || !p.alive || S.paused || S.over) return;
      if (a.selfCentered) { a.x = p.pos.x; a.z = p.pos.z; }
      else if (!a.moved) autoAimFor(p, i);
      else { a.x = p.pos.x + a.dirX * a.reach; a.z = p.pos.z + a.dirZ * a.reach; }
      const point = { x: a.x, z: a.z };
      const ok = castSkill(p, i, point);
      skillClickBlockUntil = performance.now() + 600;
      if (ok) {
        const el = document.querySelector(`#skills .skill-btn[data-i="${i}"]`);
        if (el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
        haptic(10);
      }
    };
    const cancel = () => {
      const a = touch.aim;
      if (a.btn) a.btn.classList.remove('aiming');
      a.active = false; a.id = null; a.btn = null;
      skillClickBlockUntil = performance.now() + 600;
    };
    btn.addEventListener('pointerup', finish);
    btn.addEventListener('pointercancel', cancel);
  });
}

function updateAimDrag(cx, cy) {
  const a = touch.aim;
  const p = S.player;
  if (!p) return;
  if (a.selfCentered) {
    a.x = p.pos.x;
    a.z = p.pos.z;
    return;
  }
  const dx = cx - a.sx;
  const dy = cy - a.sy;
  const dist = Math.hypot(dx, dy);
  if (dist > 7) a.moved = true;
  if (!a.moved) { autoAimFor(p, a.i); return; }

  const right = tmp.setFromMatrixColumn(camera.matrixWorld, 0);
  camera.getWorldDirection(camFwd);
  let wx = right.x * dx - camFwd.x * dy;
  let wz = right.z * dx - camFwd.z * dy;
  const l = Math.hypot(wx, wz) || 1;
  wx /= l; wz /= l;
  const t = Math.min(1, dist / 120);
  const reach = a.range * (0.4 + 0.6 * t);
  a.dirX = wx;
  a.dirZ = wz;
  a.reach = reach;
  a.x = p.pos.x + wx * reach;
  a.z = p.pos.z + wz * reach;
}

function autoAimFor(p, i) {
  const a = touch.aim;
  const sk = p.def.skills[i];
  const range = Math.max(6, (sk && (sk.range || sk.radius * 1.6)) || 8);
  const t = nearestEnemy(p, range + 2.5);
  let tx, tz;
  if (t) {
    tx = t.pos.x; tz = t.pos.z;
  } else {
    const yaw = p.facing || 0;
    tx = p.pos.x + Math.sin(yaw) * range * 0.75;
    tz = p.pos.z + Math.cos(yaw) * range * 0.75;
  }
  const dx = tx - p.pos.x, dz = tz - p.pos.z;
  const d = Math.hypot(dx, dz) || 1;
  a.dirX = dx / d;
  a.dirZ = dz / d;
  a.reach = Math.min(range, d);
  a.x = tx;
  a.z = tz;
}

function updateAimWorld() {
  if (!IS_TOUCH) {
    raycaster.setFromCamera(mouseNdc, camera);
    const p = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(groundPlane, p)) {
      S.mouseWorld.x = p.x;
      S.mouseWorld.z = p.z;
    }
    return;
  }
  const p = S.player;
  if (!p) return;
  if (touch.aim.active) {
    S.mouseWorld.x = touch.aim.x;
    S.mouseWorld.z = touch.aim.z;
    return;
  }
  const jm = Math.hypot(touch.joy.x, touch.joy.z);
  if (jm > 0.18) {
    S.mouseWorld.x = p.pos.x + (touch.joy.x / jm) * 8;
    S.mouseWorld.z = p.pos.z + (touch.joy.z / jm) * 8;
    return;
  }
  if (p.manualTarget && p.manualTarget.alive) {
    S.mouseWorld.x = p.manualTarget.pos.x;
    S.mouseWorld.z = p.manualTarget.pos.z;
    return;
  }
  const t = nearestEnemy(p, 12);
  if (t) {
    S.mouseWorld.x = t.pos.x;
    S.mouseWorld.z = t.pos.z;
  } else {
    const yaw = p.facing || 0;
    S.mouseWorld.x = p.pos.x + Math.sin(yaw) * 8;
    S.mouseWorld.z = p.pos.z + Math.cos(yaw) * 8;
  }
}

function pickTarget(cx, cy) {
  const p = S.player;
  if (!p || !p.alive) return;
  let best = null, bestD = IS_TOUCH ? 78 : 60;
  for (const o of S.units) {
    if (!o.alive || o.team === p.team) continue;
    tmp.set(o.pos.x, o.kind === 'tower' ? 4.5 : 1.5, o.pos.z).project(camera);
    if (tmp.z > 1) continue;
    const sx = (tmp.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-tmp.y * 0.5 + 0.5) * window.innerHeight;
    const d = Math.hypot(sx - cx, sy - cy);
    if (d < bestD) { bestD = d; best = o; }
  }
  p.manualTarget = best;
  if (best) {
    ringPulse(best.pos, { color: 0xff8a6a, radius: 2.4, duration: 0.5, opacity: 0.9 });
    faceTo(p, best.pos);
    if (IS_TOUCH) haptic(6);
  }
}

function manualAttack() {
  const p = S.player;
  if (!p || !p.alive) return;
  const t = p.manualTarget && p.manualTarget.alive ? p.manualTarget : nearestEnemy(p, p.range + 3);
  if (t) {
    attackTarget(p, t);
  } else if (p.atkTimer <= 0 && !isStunned(p)) {
    p.atkTimer = 0.22;
    p.anim.atk = 0.3;
    addSlash(p.pos, p.facing, p.def.accent || 0xffffff, { radius: p.range > 3 ? 2.8 : 2.2, duration: 0.2 });
    SFX.cast('slash');
  }
}

function doCast(p, i, point) {
  const sk = p.def.skills[i];
  if (!sk) return;
  const target = point || S.mouseWorld;
  const ok = castSkill(p, i, { x: target.x, z: target.z });
  if (ok) {
    const el = document.querySelector(`#skills .skill-btn[data-i="${i}"]`);
    if (el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
    haptic(8);
  }
}

function startRecall(p) {
  if (!p || !p.alive || p.atBase || recallT > 0) return;
  recallT = 3.2;
  p.recallT = recallT;
  ringPulse(p.pos, { color: 0x8fd8ff, radius: 2.6, duration: 3.2, opacity: 0.7 });
  spawnParticles(p.pos, { count: 18, color: 0x8fd8ff, speed: 1.2, lifeTime: 1.2, size: 0.35, yOff: 0.2, gravity: 1.2 });
}

// ---------------- 开局 ----------------
function startGame(heroId) {
  initAudio();
  enterImmersive();
  resetJoystick();
  started = true;
  S.started = true;
  S.time = 0;
  S.introT = 2.6;
  introT = 2.6;
  S.over = false;
  S.paused = false;

  spawnCrystal(0); spawnCrystal(1);
  for (const lane of MAP.lanes) {
    for (const tw of lane.towers) {
      spawnTower(tw.team, lane.id, tw.tier, tw.x, tw.z);
    }
  }

  const hero = HEROES.find((h) => h.id === heroId) || HEROES[0];
  const playerHero = spawnHero(hero, 0, true, 'mid');

  const allies = previewAllies.length ? previewAllies : HEROES.filter((h) => h.id !== hero.id).slice(0, 4);
  const enemies = previewEnemies.length ? previewEnemies : HEROES.filter((h) => h.id !== hero.id).slice(4);

  const usedA = [];
  for (const h of allies) {
    const lane = assignLane(h, 0, usedA);
    const u = spawnHero(h, 0, false, lane);
    u.aiVer = AI_VERSION;
    u.aiPersona = { aggr: 0.85 + Math.random() * 0.3, risk: Math.random() };
  }
  const usedB = [];
  for (const h of enemies) {
    const lane = assignLane(h, 1, usedB);
    const u = spawnHero(h, 1, false, lane);
    u.aiVer = AI_VERSION;
    u.aiPersona = { aggr: 0.85 + Math.random() * 0.3, risk: Math.random() };
    u.aiState = 'lane';
  }

  S.player = playerHero;
  playerHero.homePos.set(MAP.blueBase.x + 6.4, 0, MAP.blueBase.z - 6.4);
  playerHero.pos.copy(playerHero.homePos);
  playerHero.model.group.position.copy(playerHero.pos);

  // 野区
  for (const c of MAP.camps) spawnCamp(c, c.count);

  initGameHud(playerHero);
  showGame();

  camera.position.set(playerHero.pos.x - 26, 46, playerHero.pos.z + 40);
  introFrom.copy(camera.position);

  S.waveTimer = 7;
  S.waveCount = 0;
  clock.start();
  announce('欢迎来到王者峡谷', 1800);
  setTimeout(() => announce('5V5 · 全军出击', 2200), 1200);
  if (IS_TOUCH) setTimeout(() => announce('左侧摇杆移动 · 拖动技能瞄准', 2800), 3000);
  checkLowFps();
  requestAnimationFrame(loop);
}

function spawnWave() {
  S.waveCount++;
  for (const lane of MAP.lanes) {
    for (const team of [0, 1]) {
      for (let i = 0; i < 3; i++) spawnMinion(team, lane.id, 'melee', S.waveCount);
      spawnMinion(team, lane.id, 'ranged', S.waveCount);
      if (S.waveCount % 4 === 0) spawnMinion(team, lane.id, 'siege', S.waveCount);
      // 推掉一路双塔后，该路刷新超级兵
      const laneOpen = !S.structures.some(
        (s) => s.kind === 'tower' && s.team === 1 - team && s.lane === lane.id && s.alive,
      );
      if (laneOpen) spawnMinion(team, lane.id, 'siege', S.waveCount + 14);
    }
  }
  if (S.waveCount === 1) announce('兵线已出发', 1600);
}

// ---------------- 主循环 ----------------
const MAX_DT = 0.05;
let acc = 0;

function loop() {
  if (!started) return;
  const dt = Math.min(MAX_DT, clock.getDelta());
  tick(dt);
  requestAnimationFrame(loop);
}

function simulate(dt) {
  if (S.paused || S.over) return;
  // 命中顿帧：大招命中时短暂放慢世界，强化打击感
  if (S.hitStop > 0) {
    S.hitStop = Math.max(0, S.hitStop - dt);
    dt *= 0.16;
  }
  S.time += dt;
  updateWorld(dt);
  updateAimWorld();
  updatePlayer(dt);
  updateDDA(dt);
  updateAI(dt);
  updateUnits(dt);
  updateSkills(dt);
  updateFX(dt);
  updateCamera(dt);

  S.waveTimer -= dt;
  if (S.waveTimer <= 0) {
    spawnWave();
    S.waveTimer = 26;
  }
  if (!S.bossSpawned && S.time > 55) spawnBoss();
  updateCamps(dt);
  cleanupUnits();

  S.shake = Math.max(0, S.shake - dt * 2.2);
}

function tick(dt) {
  if (IS_TOUCH && started && !S.paused && !S.over && window.innerHeight > window.innerWidth) {
    S.paused = true;
    togglePause(true);
    resetJoystick();
  }
  simulate(dt);

  // 相机微抖
  if (S.shake > 0.001) {
    camera.position.x += (Math.random() - 0.5) * S.shake * 0.55;
    camera.position.y += (Math.random() - 0.5) * S.shake * 0.4;
    camera.position.z += (Math.random() - 0.5) * S.shake * 0.55;
  }

  updateHud(dt);
  if (bloomPass) bloomPass.enabled = !S.lowFx;
  composer.render();

  // 帧率自适应
  frames++;
  fpsAcc += dt;
  if (fpsAcc > 2) {
    S.fps = frames / fpsAcc;
    frames = 0; fpsAcc = 0;
    if (S.fps < 38 && !S.lowFx) {
      lowFpsTime += 2;
      if (lowFpsTime >= 6) {
        S.lowFx = true;
        renderer.setPixelRatio(IS_PHONE ? 0.85 : 1);
        composer.setSize(window.innerWidth, window.innerHeight);
      }
    } else if (S.fps > 52) {
      lowFpsTime = Math.max(0, lowFpsTime - 1);
    }
  }
}

function checkLowFps() {
  // 无操作，占位：首帧后由 tick 统计
}

function updatePlayer(dt) {
  const p = S.player;
  if (!p || !p.alive) { recallT = 0; return; }

  if (recallT > 0) {
    const movingKeys = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].some((k) => keys.has(k));
    const stick = Math.hypot(touch.joy.x, touch.joy.z) > 0.2;
    if (movingKeys || stick || p.lastHitT > 4) { recallT = 0; p.recallT = 0; announce('回城被打断', 900); }
    else {
      recallT -= dt;
      if (recallT <= 0) {
        p.pos.copy(p.homePos);
        p.model.group.position.copy(p.pos);
        ringPulse(p.pos, { color: 0x8fd8ff, radius: 3.4, duration: 0.7, opacity: 0.9 });
        spawnParticles(p.pos, { count: 30, color: 0x8fd8ff, speed: 4, lifeTime: 0.8, size: 0.5, yOff: 1 });
        announce('已回到泉水', 900);
      }
    }
    // 回城读条（王者式进度提示）
    const rb = document.getElementById('recall-bar');
    if (rb) {
      if (recallT > 0) {
        rb.classList.remove('hidden');
        const fill = document.getElementById('recall-fill');
        if (fill) fill.style.width = `${Math.min(100, (1 - recallT / 3.2) * 100)}%`;
      } else {
        rb.classList.add('hidden');
      }
    }
    if (recallT > 0) { p._moveSpeed = 0; return; }
  } else {
    const rb = document.getElementById('recall-bar');
    if (rb && !rb.classList.contains('hidden')) rb.classList.add('hidden');
  }

  if (isStunned(p)) { p._moveSpeed = 0; return; }

  let dx = 0, dz = 0;
  if (keys.has('w') || keys.has('arrowup')) dz -= 1;
  if (keys.has('s') || keys.has('arrowdown')) dz += 1;
  if (keys.has('a') || keys.has('arrowleft')) dx -= 1;
  if (keys.has('d') || keys.has('arrowright')) dx += 1;
  if (IS_TOUCH) { dx += touch.joy.x; dz += touch.joy.z; }
  const len = Math.hypot(dx, dz);
  if (len > 0.02) {
    const mag = Math.min(1, len);
    const sp = moveSpeedOf(p);
    p.pos.x += (dx / len) * sp * mag * dt;
    p.pos.z += (dz / len) * sp * mag * dt;
    // 与单位统一边界（BOUND 49.5 - 半径 1.0）
    p.pos.x = Math.max(-48.5, Math.min(48.5, p.pos.x));
    p.pos.z = Math.max(-48.5, Math.min(48.5, p.pos.z));
    p._moveSpeed = sp * mag;
    recallT = 0;
  } else {
    p._moveSpeed = 0;
  }
  p.inBush = inBush(p.pos.x, p.pos.z);
  p.model.group.position.set(p.pos.x, 0, p.pos.z);

  // 朝向瞄准点
  const aimYaw = Math.atan2(S.mouseWorld.x - p.pos.x, S.mouseWorld.z - p.pos.z);
  if (p.anim.atk <= 0.02 && p.anim.cast <= 0.02) p.facing = aimYaw;
  p.model.group.rotation.y = p.facing;

  // 自动普攻（手动锁定的目标进草丛/隐身后自动失效）
  const manualOk = p.manualTarget && p.manualTarget.alive && !isHiddenFrom(p.manualTarget, p);
  const tgt = manualOk ? p.manualTarget : nearestEnemy(p, p.range + 1.4);
  if (tgt) {
    const d = unitDistance(p, tgt);
    if (d <= p.range + tgt.radius + 0.2) attackTarget(p, tgt);
    else if (p.manualTarget === tgt && d > p.range + 4) p.manualTarget = null;
  }

  // 瞄准指示环
  if (IS_TOUCH) {
    const a = touch.aim;
    aimRing.visible = a.active;
    if (a.active) {
      if (a.selfCentered) { a.x = p.pos.x; a.z = p.pos.z; }
      else { a.x = p.pos.x + a.dirX * a.reach; a.z = p.pos.z + a.dirZ * a.reach; }
      aimRing.position.set(a.x, 0.07, a.z);
      const pulse = 1 + Math.sin(S.time * 6) * 0.04;
      aimRing.scale.setScalar(Math.max(1.6, a.radius) * pulse);
      aimRing.material.color.setHex(p.def.accent || 0xffe6a8);
      aimRing.material.opacity = 0.52;
    } else {
      aimRing.material.opacity = 0.32;
    }
  } else {
    aimRing.visible = true;
    aimRing.position.set(S.mouseWorld.x, 0.07, S.mouseWorld.z);
    const pulse = 1 + Math.sin(S.time * 4) * 0.06;
    aimRing.scale.setScalar(pulse);
    aimRing.material.color.setHex(p.def.accent || 0xffe6a8);
  }
}

function updateCamera(dt) {
  const p = S.player;
  if (!p) return;

  const pausePull = (!p.alive ? 3.5 : 0) + (S.over ? 12 : 0);
  const leadX = touch.aim.active ? (touch.aim.x - p.pos.x) * 0.04 : touch.joy.x * 2.4;
  const mx = IS_TOUCH
    ? Math.max(-2.6, Math.min(2.6, leadX))
    : Math.max(-3, Math.min(3, (S.mouseWorld.x - p.pos.x) * 0.12));
  camDesired.set(p.pos.x + mx, CAM_Y + pausePull, p.pos.z + CAM_Z + pausePull * 0.6);

  if (introT > 0) {
    introT -= dt;
    const t = 1 - Math.max(0, introT) / 2.6;
    const e = 1 - Math.pow(1 - t, 3);
    camera.position.lerpVectors(introFrom, camDesired, e);
    camTarget.set(p.pos.x, 1.2, p.pos.z + 1.2);
    camera.lookAt(camTarget);
  } else {
    const k = 1 - Math.exp(-dt * 5.5);
    camera.position.lerp(camDesired, k);
    camTarget.lerp(
      tmp.set(p.pos.x + mx * 0.7, 1.4, p.pos.z + 1.4),
      Math.min(1, dt * 7),
    );
    camera.lookAt(camTarget);
  }
}

boot();
