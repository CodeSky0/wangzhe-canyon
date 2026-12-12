import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { S } from './state.js';
import { HEROES, TEAM_COLOR } from './data.js';
import { createWorld } from './world.js';
import { initFX, updateFX, ringPulse, spawnParticles, addText, RING_GEO } from './fx.js';
import {
  spawnHero, spawnMinion, spawnTower, spawnCrystal, updateProjectiles, resolveCollisions,
  updateUnitVisual, updateCrystalVisual, moveSpeedOf, attackTarget, isStunned,
  nearestEnemy, unitDistance, removeBuff, grantXp, faceTo,
} from './units.js';
import { castSkill, updateZones, skillReady, updateBuffs } from './skills.js';
import { updateHeroAI, updateMinionAI, updateTowerAI } from './ai.js';
import { initAudio } from './audio.js';
import { initSelect, initGameHud, updateHud, setTeamPreview, togglePause, announce, HUD, showResult, addFeed } from './hud.js';

let renderer, camera, composer, clock;
const keys = new Set();
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const mouseNdc = new THREE.Vector2();
const tmp = new THREE.Vector3();
let aimRing;
let frame = 0;
let lowFpsTimer = 0;

const canvasEl = () => document.getElementById('gl');

function boot() {
  renderer = new THREE.WebGLRenderer({
    canvas: canvasEl(), antialias: true, powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  S.scene = scene;

  camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.5, 600);
  camera.position.set(0, 32, 34);
  camera.lookAt(0, 0, 0);
  S.camera = camera;

  S.world = createWorld(scene);
  initFX(scene);

  clock = new THREE.Clock();

  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.24, 0.4, 1.05);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  aimRing = new THREE.Mesh(RING_GEO, new THREE.MeshBasicMaterial({
    color: 0xffe6a8, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  }));
  aimRing.rotation.x = -Math.PI / 2;
  aimRing.visible = false;
  scene.add(aimRing);

  window.addEventListener('resize', onResize);
  bindInput();
  window.__S = S;
  window.__HUD = HUD;
  window.__step = (n, dt = 0.033) => { for (let i = 0; i < n; i++) tick(dt); };

  initSelect((heroId) => startGame(heroId));
  HUD.onPick = (hero) => {
    const others = HEROES.filter((h) => h.id !== hero.id);
    const shuffled = others.slice().sort(() => Math.random() - 0.5);
    setTeamPreview(shuffled.slice(0, 1), shuffled.slice(1));
  };
  S.hud = { addFeed, showResult };
  requestAnimationFrame(idleLoop);
}

let idle = true;
function idleLoop() {
  if (idle) {
    renderer.clear();
    requestAnimationFrame(idleLoop);
  }
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (composer) composer.setSize(window.innerWidth, window.innerHeight);
}

function bindInput() {
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'q', 'e', 'r', 'b', ' '].includes(k)) e.preventDefault();
    keys.add(k);
    if (S.paused) {
      if (k === 'escape') { S.paused = false; togglePause(false); }
      return;
    }
    if (k === 'escape' && S.started && !S.over) {
      S.paused = true; togglePause(true); return;
    }
    if (!S.started || S.over || !S.player) return;
    const p = S.player;
    if (!p.alive) return;
    if (k === 'q') tryCast(p, 0);
    if (k === 'w') tryCast(p, 1);
    if (k === 'e') tryCast(p, 2);
    if (k === 'r') tryCast(p, 3);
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
    if (e.button !== 0 || !S.started || S.over || !S.player) return;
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
  if (!p.alive) return;
  let best = null, bestD = 46;
  for (const o of S.units) {
    if (!o.alive || o.team === p.team) continue;
    tmp.set(o.pos.x, o.kind === 'tower' ? 3.4 : 1.6, o.pos.z).project(camera);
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
    ringPulse(best.pos, { color: 0xff6a4d, radius: 2.2, duration: 0.5, opacity: 0.8 });
    p.yaw = Math.atan2(best.pos.x - p.pos.x, best.pos.z - p.pos.z);
  }
}

function manualAttack() {
  const p = S.player;
  const t = p.manualTarget && p.manualTarget.alive ? p.manualTarget : nearestEnemy(p, p.range + 3);
  if (t) attackTarget(p, t);
}

function tryCast(p, i) {
  const sk = p.def.skills[i];
  if (!sk) return;
  if (!skillReady(p, i)) {
    if (p.skillCds[i] > 0) return;
  }
  const aim = new THREE.Vector3(S.mouseWorld.x, 0, S.mouseWorld.z);
  const ok = castSkill(p, i, aim);
  if (ok) {
    const el = sk._el;
    if (el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
  }
}

let recallT = 0;
function startRecall(p) {
  if (p.atBase) return;
  recallT = 3.2;
  p.recallT = recallT;
  ringPulse(p.pos, { color: 0x8fd8ff, radius: 2.4, duration: 3.2, opacity: 0.6 });
  addText(p.pos, '回城引导中…', '#8fd8ff', { yOff: 3, size: 1.1, life: 1.2 });
}

function startGame(heroId) {
  initAudio();
  idle = false;
  S.started = true;
  S.time = 0;

  spawnCrystal(0); spawnCrystal(1);
  spawnTower(0); spawnTower(1);

  const hero = HEROES.find((h) => h.id === heroId);
  const others = HEROES.filter((h) => h.id !== heroId).sort(() => Math.random() - 0.5);
  const playerHero = spawnHero(hero, 0, true);
  spawnHero(others[0], 0, false);
  spawnHero(others[1], 1, false);
  spawnHero(others[2], 1, false);

  S.player = playerHero;
  playerHero.retreatThreshold = 0.3;

  initGameHud(playerHero);

  HUD.onSkill = (i) => {
    if (!S.player || !S.player.alive) return;
    tryCast(S.player, i);
  };
  HUD.onAttack = () => { if (S.player && S.player.alive) manualAttack(); };

  camera.position.set(playerHero.pos.x, 32, playerHero.pos.z + 30);
  S.waveTimer = 5;
  S.waveCount = 0;
  clock.start();
  requestAnimationFrame(loop);
}

function spawnWave() {
  S.waveCount++;
  for (const team of [0, 1]) {
    for (let i = 0; i < 3; i++) spawnMinion(team, 'melee');
    spawnMinion(team, 'ranged');
  }
  if (S.waveCount === 1) announce('全军出击', 2200);
}

function updateCamera(dt) {
  const p = S.player;
  const target = p ? p.pos : new THREE.Vector3(0, 0, 0);
  const desired = tmp.set(
    target.x,
    19.5 + (S.player && !S.player.alive ? 2.5 : 0),
    target.z + 17.5,
  );
  const k = 1 - Math.exp(-dt * 6);
  camera.position.lerp(desired, k);
  camera.lookAt(target.x, 1.4, target.z + 1.2);
}

function updatePlayer(dt) {
  const p = S.player;
  if (!p || !p.alive) return;
  p.atBase = Math.hypot(p.pos.x - p.homePos.x, p.pos.z - p.homePos.z) < 6.5;

  if (recallT > 0) {
    recallT -= dt;
    p.recallT = recallT;
    p._moveSpeed = 0;
    if (recallT <= 0) {
      p.pos.copy(p.homePos);
      p.model.group.position.copy(p.pos);
      ringPulse(p.pos, { color: 0x8fd8ff, radius: 3.2, duration: 0.6 });
      spawnParticles(p.pos, { count: 26, color: 0x8fd8ff, speed: 4, size: 0.5, lifeTime: 0.7, yOff: 1 });
    }
  }

  if (isStunned(p)) { p._moveSpeed = 0; return; }
  if (!S.paused && recallT > 0) return;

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
    p._moveSpeed = sp;
  } else {
    p._moveSpeed = 0;
  }

  const aimYaw = Math.atan2(S.mouseWorld.x - p.pos.x, S.mouseWorld.z - p.pos.z);
  if (p.anim.atk <= 0.02 && p.anim.cast <= 0.02) p.yaw = aimYaw;
  p.model.group.rotation.y = p.yaw;

  // auto attack
  const tgt = p.manualTarget && p.manualTarget.alive ? p.manualTarget : nearestEnemy(p, p.range + 0.6);
  if (tgt) {
    const d = unitDistance(p, tgt);
    if (d <= p.range + tgt.radius) {
      faceTo(p, tgt.pos);
      attackTarget(p, tgt);
    } else if (p.manualTarget === tgt) {
      p.manualTarget = null;
    }
  }

  aimRing.visible = true;
  aimRing.position.set(S.mouseWorld.x, 0.06, S.mouseWorld.z);
  aimRing.scale.setScalar(0.75 + Math.sin(S.time * 4) * 0.05);
  aimRing.material.opacity = 0.28;
}

function tick(dt) {
  S.time += dt;
  frame++;

  // waves
  S.waveTimer -= dt;
  if (S.waveTimer <= 0) {
    spawnWave();
    S.waveTimer = 24;
  }

  updateMouseWorld();
  updatePlayer(dt);

  for (const u of S.units) {
    if (!u.alive) continue;
    u.atkTimer -= dt;
    if (u.kind === 'hero') {
      for (let i = 0; i < 4; i++) if (u.skillCds[i] > 0) u.skillCds[i] -= dt;
      u.hp = Math.min(u.maxHp, u.hp + u.hpReg * dt);
      u.mp = Math.min(u.maxMp, u.mp + u.mpReg * dt);
      const atBase = Math.hypot(u.pos.x - u.homePos.x, u.pos.z - u.homePos.z) < 7;
      if (atBase) {
        u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.12 * dt);
        u.mp = Math.min(u.maxMp, u.mp + u.maxMp * 0.2 * dt);
        if (u === S.player && recallT > 0) recallT = 0;
      }
    }
    updateBuffs(u, dt);
    updateUnitVisual(u, dt);
    if (u.kind === 'crystal') updateCrystalVisual(u, dt);
  }

  for (const h of S.heroes) {
    if (!h.alive) {
      h.respawnTimer -= dt;
      if (h.respawnTimer <= 0) respawnHero(h);
      continue;
    }
    if (h.isPlayer) continue;
    updateHeroAI(h, dt);
  }

  for (let i = S.minions.length - 1; i >= 0; i--) {
    const m = S.minions[i];
    if (m.alive) updateMinionAI(m, dt);
  }
  for (const t of S.towers) updateTowerAI(t, dt);

  updateProjectiles(dt);
  updateZones(dt);
  resolveCollisions();

  if (S.player && !S.player.alive) {
    S.player.respawnTimer = Math.max(0, S.player.respawnTimer);
  }

  updateCamera(dt);
  if (S.world) S.world.update(dt, S.time);
  updateFX(dt);
  updateHud(dt);

  // auto recover quality
  if (S.quality) {
    lowFpsTimer += dt;
    if (lowFpsTimer > 3 && dt > 0.033) {
      S.quality = false;
    }
  }
}

function respawnHero(h) {
  h.alive = true;
  h.hp = h.maxHp;
  h.mp = h.maxMp;
  h.shield = 0;
  h.buffs = [];
  h.stealth = false;
  h.pos.copy(h.homePos);
  h.model.group.visible = true;
  h.model.group.position.copy(h.pos);
  h.manualTarget = null;
  ringPulse(h.pos, { color: TEAM_COLOR[h.team], radius: 4, duration: 0.9 });
  if (h === S.player) {
    recallT = 0;
    announce('重生', 900);
  }
}

function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, clock.getDelta());
  if (!S.paused && !S.over) tick(dt);
  else if (S.over) {
    updateFX(dt);
    updateCamera(dt);
    if (S.world) S.world.update(dt, S.time);
    updateHud(dt);
  }

  if (composer && S.quality) composer.render();
  else renderer.render(S.scene, camera);
}

boot();
