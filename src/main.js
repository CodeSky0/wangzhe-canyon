import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { S } from './state.js';
import { HEROES, MAP, TEAM_COLOR } from './data.js';
import { createWorld, updateWorld, inBush } from './world.js';
import { initFX, updateFX, ringPulse, spawnParticles } from './fx.js';
import {
  spawnHero, spawnMinion, spawnTower, spawnCrystal, spawnCamp, spawnBoss,
  updateUnits, updateCamps, cleanupUnits, nearestEnemy, attackTarget, isStunned,
  unitDistance, moveSpeedOf, faceTo,
} from './units.js';
import { castSkill, updateSkills, skillReady } from './skills.js';
import { updateAI, assignLane } from './ai.js';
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

const canvasEl = () => document.getElementById('gl');

function boot() {
  renderer = new THREE.WebGLRenderer({
    canvas: canvasEl(), antialias: true, powerPreference: 'high-performance', alpha: false,
  });
  renderer.setPixelRatio(Math.min(1.6, window.devicePixelRatio || 1));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  S.scene = scene;
  camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.5, 700);
  camera.position.set(-70, 60, 90);
  camera.lookAt(0, 0, 0);
  S.camera = camera;

  S.world = createWorld(scene);
  initFX(scene);
  clock = new THREE.Clock();

  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.2, 0.5, 1.15);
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

  window.addEventListener('resize', onResize);
  bindInput();

  S.hud = { addFeed, announce, showResult, onRecall: () => startRecall(S.player) };
  window.__S = S;
  window.__HUD = HUD;
  window.__step = (n, dt = 0.033) => { for (let i = 0; i < n; i++) tick(dt); };
  window.__sim = (n, dt = 0.05) => { for (let i = 0; i < n; i++) simulate(dt); };

  HUD.onPick = (hero) => {
    const others = HEROES.filter((h) => h.id !== hero.id).slice().sort(() => Math.random() - 0.5);
    previewAllies = others.slice(0, 4);
    previewEnemies = others.slice(4);
    setTeamPreview(previewAllies, previewEnemies);
  };
  initSelect((id) => startGame(id));
  HUD.onSkill = (i) => {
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
}

// ---------------- 输入 ----------------
function bindInput() {
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'q', 'e', 'r', 'b', ' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
    keys.add(k);
    if (!started) return;
    if (k === 'escape') {
      if (S.over) return;
      S.paused = !S.paused;
      togglePause(S.paused);
      return;
    }
    if (S.paused || S.over) return;
    const p = S.player;
    if (!p || !p.alive) return;
    if (k === 'q') doCast(p, 0);
    if (k === 'w') doCast(p, 1);
    if (k === 'e') doCast(p, 2);
    if (k === 'r') doCast(p, 3);
    if (k === ' ') manualAttack();
    if (k === 'b') startRecall(p);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  window.addEventListener('mousemove', (e) => {
    mouseNdc.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouseNdc.y = -(e.clientY / window.innerHeight) * 2 + 1;
  });
  window.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !started || S.paused || S.over) return;
    if (e.target.closest && e.target.closest('#skills,#minimap-wrap,#player-panel,#topbar,#quick-actions')) return;
    pickTarget();
  });
  window.addEventListener('contextmenu', (e) => e.preventDefault());
}

function updateMouseWorld() {
  raycaster.setFromCamera(mouseNdc, camera);
  const p = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(groundPlane, p)) {
    S.mouseWorld.x = p.x;
    S.mouseWorld.z = p.z;
  }
}

function pickTarget() {
  const p = S.player;
  if (!p || !p.alive) return;
  let best = null, bestD = 60;
  for (const o of S.units) {
    if (!o.alive || o.team === p.team) continue;
    tmp.set(o.pos.x, o.kind === 'tower' ? 4.5 : 1.5, o.pos.z).project(camera);
    if (tmp.z > 1) continue;
    const sx = (tmp.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-tmp.y * 0.5 + 0.5) * window.innerHeight;
    const mx = (mouseNdc.x * 0.5 + 0.5) * window.innerWidth;
    const my = (-mouseNdc.y * 0.5 + 0.5) * window.innerHeight;
    const d = Math.hypot(sx - mx, sy - my);
    if (d < bestD) { bestD = d; best = o; }
  }
  p.manualTarget = best;
  if (best) {
    ringPulse(best.pos, { color: 0xff8a6a, radius: 2.4, duration: 0.5, opacity: 0.9 });
    faceTo(p, best.pos);
  }
}

function manualAttack() {
  const p = S.player;
  if (!p || !p.alive) return;
  const t = p.manualTarget && p.manualTarget.alive ? p.manualTarget : nearestEnemy(p, p.range + 3);
  if (t) attackTarget(p, t);
}

function doCast(p, i) {
  const sk = p.def.skills[i];
  if (!sk) return;
  const ok = castSkill(p, i, { x: S.mouseWorld.x, z: S.mouseWorld.z });
  if (ok) {
    const el = document.querySelector(`#skills .skill-btn[data-i="${i}"]`);
    if (el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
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
    spawnHero(h, 0, false, lane);
  }
  const usedB = [];
  for (const h of enemies) {
    const lane = assignLane(h, 1, usedB);
    const u = spawnHero(h, 1, false, lane);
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
  S.time += dt;
  updateWorld(dt);
  updateMouseWorld();
  updatePlayer(dt);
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
  if (S.hitStop > 0) S.hitStop -= dt;
}

function tick(dt) {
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
        renderer.setPixelRatio(1);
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
    const moving = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].some((k) => keys.has(k));
    if (moving || p.lastHitT > 4) { recallT = 0; p.recallT = 0; announce('回城被打断', 900); }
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
    if (recallT > 0) { p._moveSpeed = 0; return; }
  }

  if (isStunned(p)) { p._moveSpeed = 0; return; }

  let dx = 0, dz = 0;
  if (keys.has('w') || keys.has('arrowup')) dz -= 1;
  if (keys.has('s') || keys.has('arrowdown')) dz += 1;
  if (keys.has('a') || keys.has('arrowleft')) dx -= 1;
  if (keys.has('d') || keys.has('arrowright')) dx += 1;
  if (dx || dz) {
    const len = Math.hypot(dx, dz);
    const sp = moveSpeedOf(p);
    p.pos.x += (dx / len) * sp * dt;
    p.pos.z += (dz / len) * sp * dt;
    p.pos.x = Math.max(-49, Math.min(49, p.pos.x));
    p.pos.z = Math.max(-49, Math.min(49, p.pos.z));
    p._moveSpeed = sp;
    recallT = 0;
  } else {
    p._moveSpeed = 0;
  }
  p.inBush = inBush(p.pos.x, p.pos.z);
  p.model.group.position.set(p.pos.x, 0, p.pos.z);

  // 朝向鼠标
  const aimYaw = Math.atan2(S.mouseWorld.x - p.pos.x, S.mouseWorld.z - p.pos.z);
  if (p.anim.atk <= 0.02 && p.anim.cast <= 0.02) p.facing = aimYaw;
  p.model.group.rotation.y = p.facing;

  // 自动普攻
  const tgt = p.manualTarget && p.manualTarget.alive ? p.manualTarget : nearestEnemy(p, p.range + 1.4);
  if (tgt) {
    const d = unitDistance(p, tgt);
    if (d <= p.range + tgt.radius + 0.2) attackTarget(p, tgt);
    else if (p.manualTarget === tgt && d > p.range + 4) p.manualTarget = null;
  }

  // 鼠标指示环
  aimRing.visible = true;
  aimRing.position.set(S.mouseWorld.x, 0.07, S.mouseWorld.z);
  const pulse = 1 + Math.sin(S.time * 4) * 0.06;
  aimRing.scale.setScalar(pulse);
  aimRing.material.color.setHex(p.def.accent || 0xffe6a8);
}

function updateCamera(dt) {
  const p = S.player;
  if (!p) return;

  const pausePull = (!p.alive ? 3.5 : 0) + (S.over ? 12 : 0);
  const mx = Math.max(-3, Math.min(3, (S.mouseWorld.x - p.pos.x) * 0.12));
  camDesired.set(p.pos.x + mx, 21.6 + pausePull, p.pos.z + 19.6 + pausePull * 0.6);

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
