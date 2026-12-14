import * as THREE from 'three';
import { S } from './state.js';

// ---------- 工具 ----------
const rnd = (a = 0, b = 1) => a + Math.random() * (b - a);
const rndi = (a, b) => Math.floor(rnd(a, b + 1));
const TMP = new THREE.Vector3();

function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  draw(ctx, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const softTex = canvasTex(64, (ctx, s) => {
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.7)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
});

const petalTex = canvasTex(64, (ctx, s) => {
  ctx.translate(s / 2, s / 2);
  ctx.rotate(0.6);
  const g = ctx.createLinearGradient(-s / 2, 0, s / 2, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.4, 'rgba(255,235,245,0.95)');
  g.addColorStop(1, 'rgba(255,205,225,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, s * 0.44, s * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
});

const crackTex = canvasTex(256, (ctx, s) => {
  ctx.clearRect(0, 0, s, s);
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineCap = 'round';
  const cx = s / 2, cy = s / 2;
  for (let i = 0; i < 9; i++) {
    let a = (i / 9) * Math.PI * 2 + rnd(-0.2, 0.2);
    let x = cx, y = cy, len = rnd(0.5, 1) * s * 0.48;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const seg = 4;
    for (let j = 0; j < seg; j++) {
      a += rnd(-0.3, 0.3);
      x += Math.cos(a) * (len / seg);
      y += Math.sin(a) * (len / seg);
      ctx.lineTo(x, y);
    }
    ctx.lineWidth = rnd(1.5, 4) * (1 - i / 14);
    ctx.stroke();
  }
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, s * 0.3);
  g.addColorStop(0, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.3, 0, Math.PI * 2);
  ctx.fill();
});

// ---------- 粒子 ----------
const MAXP = 3800;
let pGeo, pMat, pPoints;
const P = {
  pos: new Float32Array(MAXP * 3),
  vel: new Float32Array(MAXP * 3),
  col: new Float32Array(MAXP * 3),
  size: new Float32Array(MAXP),
  size0: new Float32Array(MAXP),
  life: new Float32Array(MAXP),
  max: new Float32Array(MAXP),
  grav: new Float32Array(MAXP),
  drag: new Float32Array(MAXP),
  alpha: new Float32Array(MAXP),
  floor: new Float32Array(MAXP),
  cursor: 0,
};
let sceneRef = null;

function initParticles(scene) {
  pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(P.pos, 3));
  pGeo.setAttribute('aColor', new THREE.BufferAttribute(P.col, 3));
  pGeo.setAttribute('aSize', new THREE.BufferAttribute(P.size, 1));
  pGeo.setAttribute('aAlpha', new THREE.BufferAttribute(P.alpha, 1));
  pMat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: softTex }, uScale: { value: window.innerHeight * 0.5 } },
    vertexShader: `
      attribute vec3 aColor; attribute float aSize; attribute float aAlpha;
      varying vec3 vColor; varying float vAlpha;
      uniform float uScale;
      void main(){
        vColor = aColor; vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uScale / max(0.001, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D uMap; varying vec3 vColor; varying float vAlpha;
      void main(){
        vec4 t = texture2D(uMap, gl_PointCoord);
        gl_FragColor = vec4(vColor, 1.0) * t * vAlpha;
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  pPoints = new THREE.Points(pGeo, pMat);
  pPoints.frustumCulled = false;
  scene.add(pPoints);
}

export function spawnParticles(pos, opts = {}) {
  const {
    count = 12, color = 0xffffff, speed = 3, spread = 1, size = 0.4, sizeVar = 0.5,
    lifeTime = 0.6, lifeVar = 0.4, yOff = 0.6, gravity = -3, drag = 2.2,
    dir = null, cone = 0.6, floor = true, up = 1,
  } = opts;
  const scale = S.lowFx ? 0.45 : (S.mobile ? 0.72 : 1);
  const total = Math.max(3, Math.round(count * scale));
  const c = new THREE.Color(color);
  for (let i = 0; i < total; i++) {
    const k = P.cursor;
    P.cursor = (P.cursor + 1) % MAXP;
    let dx, dy, dz;
    if (dir) {
      const jitter = cone;
      dx = dir.x + rnd(-jitter, jitter);
      dy = dir.y + rnd(-jitter, jitter) * 0.6 + up * 0.15;
      dz = dir.z + rnd(-jitter, jitter);
    } else {
      const a = rnd(0, Math.PI * 2), r = rnd(0, 1);
      dx = Math.cos(a) * r; dy = rnd(0.1, 1) * up; dz = Math.sin(a) * r;
    }
    const sp = speed * rnd(0.45, 1.15);
    P.pos[k * 3] = pos.x + rnd(-spread, spread) * 0.5;
    P.pos[k * 3 + 1] = pos.y + yOff + rnd(-0.2, 0.3);
    P.pos[k * 3 + 2] = pos.z + rnd(-spread, spread) * 0.5;
    P.vel[k * 3] = dx * sp;
    P.vel[k * 3 + 1] = dy * sp;
    P.vel[k * 3 + 2] = dz * sp;
    const tint = rnd(0.82, 1.12);
    P.col[k * 3] = Math.min(1, c.r * tint);
    P.col[k * 3 + 1] = Math.min(1, c.g * tint);
    P.col[k * 3 + 2] = Math.min(1, c.b * tint);
    const s = size * rnd(1 - sizeVar * 0.5, 1 + sizeVar);
    P.size0[k] = s; P.size[k] = s;
    P.max[k] = lifeTime * rnd(1 - lifeVar, 1 + lifeVar);
    P.life[k] = P.max[k];
    P.grav[k] = gravity;
    P.drag[k] = drag;
    P.alpha[k] = 1;
    P.floor[k] = floor ? 0.06 : -999;
  }
}

// ---------- 地面光环 / 冲击波 ----------
const ringPool = [];
function makeRingMesh() {
  const g = new THREE.RingGeometry(0.88, 1, 72);
  const m = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide,
    depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.visible = false;
  mesh.frustumCulled = false;
  return mesh;
}

export function ringPulse(pos, opts = {}) {
  const {
    color = 0xffffff, radius = 4, duration = 0.6, opacity = 0.55,
    from = 0.25, width = 0.18, y = 0.08, follow = null,
  } = opts;
  let r = ringPool.find((o) => !o.active);
  if (!r) {
    const mesh = makeRingMesh();
    sceneRef.add(mesh);
    r = { mesh, active: false };
    ringPool.push(r);
  }
  r.active = true;
  r.t = 0; r.dur = duration; r.r0 = radius * from; r.r1 = radius;
  r.op = opacity; r.follow = follow; r.y = y; r.width = width;
  r.mesh.visible = true;
  r.mesh.position.set(pos.x, y, pos.z);
  r.mesh.scale.setScalar(r.r0);
  r.mesh.material.color.setHex(color);
  r.mesh.material.opacity = opacity;
}

export function addShockwave(pos, color = 0xffffff, radius = 8, duration = 0.55) {
  ringPulse(pos, { color, radius, duration, opacity: 0.55, from: 0.6 });
  ringPulse(pos, { color: 0xffffff, radius: radius * 0.72, duration: duration * 0.8, opacity: 0.35, from: 0.4 });
  spawnParticles(pos, { count: 26, color, speed: 9, lifeTime: 0.5, size: 0.5, yOff: 0.15, gravity: -8, drag: 3, floor: true });
}

// ---------- 斩击弧光 ----------
const slashPool = [];
const slashGeo = new THREE.RingGeometry(0.35, 1, 40, 1, -0.9, 1.8);
function makeSlash() {
  const m = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide,
    depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(slashGeo, m);
  mesh.visible = false;
  mesh.frustumCulled = false;
  return mesh;
}

export function addSlash(pos, yaw, color = 0x9fe8ff, opts = {}) {
  const { radius = 2.6, duration = 0.26, y = 1.4, tilt = 0.9, flip = 1 } = opts;
  let s = slashPool.find((o) => !o.active);
  if (!s) {
    const mesh = makeSlash();
    sceneRef.add(mesh);
    s = { mesh, active: false };
    slashPool.push(s);
  }
  s.active = true; s.t = 0; s.dur = duration;
  s.mesh.visible = true;
  s.mesh.position.set(pos.x, y, pos.z);
  s.mesh.scale.setScalar(radius);
  s.mesh.rotation.set(-Math.PI / 2 + 0.35, yaw, 0);
  s.mesh.rotation.z = rnd(-0.4, 0.4);
  if (flip < 0) s.mesh.scale.x = -radius;
  s.mesh.material.color.setHex(color);
  s.mesh.material.opacity = 0.95;
}

// ---------- 光束 ----------
const beams = [];
const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
export function addBeam(from, to, color = 0xffffff, width = 0.35, life = 0.35) {
  const mat = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.95, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(beamGeo, mat);
  const a = new THREE.Vector3(from.x, from.y ?? 1.1, from.z);
  const b = new THREE.Vector3(to.x, to.y ?? 1.1, to.z);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const len = a.distanceTo(b);
  mesh.position.copy(mid);
  mesh.scale.set(width, len, width);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  mesh.frustumCulled = false;
  sceneRef.add(mesh);
  beams.push({ mesh, t: 0, dur: life, w: width });
  spawnParticles(a, { count: 10, color, speed: 5, lifeTime: 0.4, size: 0.5, yOff: 0, gravity: 0 });
  spawnParticles(b, { count: 18, color, speed: 8, lifeTime: 0.5, size: 0.55, yOff: 0.2, gravity: -2 });
}

// ---------- 闪电 ----------
const bolts = [];
export function addLightning(from, to, color = 0xaef0ff, life = 0.3) {
  const pts = [];
  const a = new THREE.Vector3(from.x, from.y ?? 1.4, from.z);
  const b = new THREE.Vector3(to.x, to.y ?? 1.4, to.z);
  const seg = 10;
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const p = a.clone().lerp(b, t);
    if (i > 0 && i < seg) {
      p.x += rnd(-0.7, 0.7);
      p.y += rnd(-0.35, 0.35);
      p.z += rnd(-0.7, 0.7);
    }
    pts.push(p);
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({
    color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const line = new THREE.Line(geo, mat);
  line.frustumCulled = false;
  sceneRef.add(line);
  bolts.push({ line, t: 0, dur: life });
  spawnParticles(b, { count: 14, color, speed: 7, lifeTime: 0.35, size: 0.45, yOff: 0, gravity: 0 });
}

// ---------- 地裂 ----------
const decals = [];
export function groundCrack(pos, color = 0xffc27a, radius = 5, life = 2.4) {
  const mat = new THREE.MeshBasicMaterial({
    map: crackTex, color, transparent: true, opacity: 0.85, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.z = rnd(0, Math.PI * 2);
  mesh.position.set(pos.x, 0.07, pos.z);
  mesh.scale.setScalar(radius * 2);
  mesh.frustumCulled = false;
  sceneRef.add(mesh);
  decals.push({ mesh, t: 0, dur: life });
}

// ---------- 漂浮文字 ----------
let floatLayer = null;
const texts = [];
export function addText(pos, text, color = '#fff', opts = {}) {
  if (!floatLayer) floatLayer = document.getElementById('world-text');
  if (!floatLayer) return;
  const el = document.createElement('div');
  el.className = 'wtext';
  el.textContent = text;
  el.style.color = color;
  if (opts.big) el.style.fontSize = '26px';
  else if (opts.size) el.style.fontSize = `${Math.round(13 + opts.size * 4)}px`;
  floatLayer.appendChild(el);
  texts.push({
    el, t: 0, dur: opts.life || 1.1, yOff: opts.yOff ?? 2.4,
    pos: new THREE.Vector3(pos.x, 0, pos.z), rise: opts.rise ?? 1.5,
  });
}

// ---------- 光柱 / 冲击 ----------
export function spawnLightPillar(pos, color = 0x9fe8ff, height = 9, dur = 1.0) {
  const g = new THREE.CylinderGeometry(0.5, 1.4, height, 12, 1, true);
  const m = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.3, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(pos.x, height / 2, pos.z);
  sceneRef.add(mesh);
  beams.push({ mesh, t: 0, dur, w: 1, pillar: true });
  ringPulse(pos, { color, radius: 4.5, duration: dur, opacity: 0.8 });
  spawnParticles(pos, { count: 30, color, speed: 6, lifeTime: 0.9, size: 0.55, yOff: 0.2, gravity: 4, dir: new THREE.Vector3(0, 1, 0), cone: 0.35 });
}

// ---------- 场景氛围 ----------
let fireflies, petals, mists = [], shafts = [];
let ambientT = 0;

function makePointsCloud(scene, count, color, size, opacity, tex = softTex) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const ph = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = rnd(-50, 50);
    pos[i * 3 + 1] = rnd(0.4, 7);
    pos[i * 3 + 2] = rnd(-50, 50);
    ph[i] = rnd(0, 100);
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: tex }, uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uScale: { value: window.innerHeight * 0.5 } },
    vertexShader: `
      attribute float aPhase; uniform float uTime; uniform float uScale;
      varying float vA;
      void main(){
        vec3 p = position;
        p.x += sin(uTime * 0.35 + aPhase) * 1.6;
        p.y += sin(uTime * 0.6 + aPhase * 1.7) * 0.45;
        p.z += cos(uTime * 0.28 + aPhase * 1.3) * 1.6;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = 0.14 * uScale / max(0.001, -mv.z);
        vA = 0.55 + 0.45 * sin(uTime * 1.8 + aPhase);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D uMap; uniform vec3 uColor; varying float vA;
      void main(){ vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(uColor, 1.0) * t * vA; }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  scene.add(pts);
  return pts;
}

function makePetalField(scene, count) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const ph = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = rnd(-50, 50);
    pos[i * 3 + 1] = rnd(1, 16);
    pos[i * 3 + 2] = rnd(-50, 50);
    ph[i] = rnd(0, 100);
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: petalTex }, uTime: { value: 0 }, uScale: { value: window.innerHeight * 0.5 } },
    vertexShader: `
      attribute float aPhase; uniform float uTime; uniform float uScale;
      varying float vA;
      void main(){
        vec3 p = position;
        float t = uTime * 0.5 + aPhase;
        p.x += sin(t * 0.7) * 5.0;
        p.z += cos(t * 0.5) * 4.0;
        p.y += sin(t * 0.9) * 1.2;
        p.y = mod(p.y + uTime * 0.55 + aPhase, 18.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = 0.22 * uScale / max(0.001, -mv.z);
        vA = 0.35 + 0.4 * sin(t * 2.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D uMap; uniform vec3 uTint; varying float vA;
      void main(){ vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(1.0, 0.86, 0.92, 1.0) * t * vA; }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  scene.add(pts);
  return pts;
}

function makeMist(scene) {
  const tex = canvasTex(128, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(210,235,235,0.55)');
    g.addColorStop(0.6, 'rgba(190,225,225,0.22)');
    g.addColorStop(1, 'rgba(180,215,215,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
  for (let i = 0; i < 7; i++) {
    const m = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, opacity: rnd(0.05, 0.09), depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
    const along = rnd(-40, 40);
    mesh.position.set(along * 0.7 + rnd(-6, 6), rnd(3, 6), -along * 0.7 + rnd(-6, 6));
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.PI / 4;
    mesh.scale.setScalar(rnd(8, 14));
    mesh.frustumCulled = false;
    scene.add(mesh);
    mists.push({ mesh, ph: rnd(0, 10), sp: rnd(0.15, 0.4) });
  }
}

function makeShafts(scene) {
  const tex = canvasTex(64, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, 'rgba(255,235,190,0.55)');
    g.addColorStop(1, 'rgba(255,235,190,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
  for (let i = 0; i < 6; i++) {
    const m = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, opacity: 0.1, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(9, 34), m);
    mesh.position.set(rnd(-42, 42), 15, rnd(-42, 42));
    mesh.rotation.set(-0.75, rnd(0, Math.PI), 0.32);
    mesh.frustumCulled = false;
    scene.add(mesh);
    shafts.push({ mesh, ph: rnd(0, 6) });
  }
}

export function initFX(scene) {
  sceneRef = scene;
  initParticles(scene);
  fireflies = makePointsCloud(scene, 150, 0xffe9a8, 0.14, 0.8);
  petals = makePetalField(scene, 110);
  makeMist(scene);
  makeShafts(scene);
}

export function updateFX(dt) {
  ambientT += dt;

  // 粒子
  const pos = P.pos, vel = P.vel, life = P.life;
  for (let i = 0; i < MAXP; i++) {
    if (life[i] <= 0) { if (P.alpha[i] !== 0) P.alpha[i] = 0; continue; }
    life[i] -= dt;
    const k = i * 3;
    const drag = Math.max(0, 1 - P.drag[i] * dt);
    vel[k] *= drag; vel[k + 2] *= drag;
    vel[k + 1] = vel[k + 1] * drag + P.grav[i] * dt;
    pos[k] += vel[k] * dt;
    pos[k + 1] += vel[k + 1] * dt;
    pos[k + 2] += vel[k + 2] * dt;
    if (pos[k + 1] < P.floor[i]) { pos[k + 1] = P.floor[i]; vel[k + 1] *= -0.25; }
    const lt = Math.max(0, life[i] / Math.max(0.0001, P.max[i]));
    P.alpha[i] = lt > 0.7 ? (1 - lt) / 0.3 : lt / 0.7;
    P.size[i] = P.size0[i] * (0.5 + lt * 0.6);
  }
  if (pGeo) {
    pGeo.attributes.position.needsUpdate = true;
    pGeo.attributes.aColor.needsUpdate = true;
    pGeo.attributes.aSize.needsUpdate = true;
    pGeo.attributes.aAlpha.needsUpdate = true;
    pMat.uniforms.uScale.value = window.innerHeight * 0.5;
  }

  // 光环
  for (const r of ringPool) {
    if (!r.active) continue;
    r.t += dt;
    const t = Math.min(1, r.t / r.dur);
    const e = 1 - Math.pow(1 - t, 3);
    const rad = r.r0 + (r.r1 - r.r0) * e;
    r.mesh.scale.setScalar(Math.max(0.01, rad));
    r.mesh.material.opacity = r.op * (1 - t);
    if (r.follow) r.mesh.position.set(r.follow.x, r.y, r.follow.z);
    if (t >= 1) { r.active = false; r.mesh.visible = false; }
  }

  // 斩击
  for (const s of slashPool) {
    if (!s.active) continue;
    s.t += dt;
    const t = Math.min(1, s.t / s.dur);
    s.mesh.rotation.y += dt * 6.5;
    s.mesh.material.opacity = 0.95 * (1 - t) * (1 - t);
    s.mesh.scale.multiplyScalar(1 + dt * 0.9);
    if (t >= 1) { s.active = false; s.mesh.visible = false; }
  }

  // 光束
  for (let i = beams.length - 1; i >= 0; i--) {
    const b = beams[i];
    b.t += dt;
    const t = Math.min(1, b.t / b.dur);
    b.mesh.material.opacity = (1 - t) * 0.9;
    if (b.pillar) b.mesh.scale.x = b.mesh.scale.z = 1 + t * 1.6;
    else b.mesh.scale.x = b.mesh.scale.z = b.w * (1 - t * 0.6);
    if (t >= 1) {
      sceneRef.remove(b.mesh);
      b.mesh.material.dispose();
      beams.splice(i, 1);
    }
  }

  // 闪电
  for (let i = bolts.length - 1; i >= 0; i--) {
    const b = bolts[i];
    b.t += dt;
    const t = Math.min(1, b.t / b.dur);
    b.line.material.opacity = 1 - t;
    if (t >= 1) {
      sceneRef.remove(b.line);
      b.line.geometry.dispose();
      b.line.material.dispose();
      bolts.splice(i, 1);
    }
  }

  // 地裂贴花
  for (let i = decals.length - 1; i >= 0; i--) {
    const d = decals[i];
    d.t += dt;
    const t = Math.min(1, d.t / d.dur);
    d.mesh.material.opacity = 0.85 * (1 - t);
    if (t >= 1) {
      sceneRef.remove(d.mesh);
      d.mesh.geometry.dispose();
      d.mesh.material.dispose();
      decals.splice(i, 1);
    }
  }

  // 漂浮文字
  for (let i = texts.length - 1; i >= 0; i--) {
    const f = texts[i];
    f.t += dt;
    const t = Math.min(1, f.t / f.dur);
    TMP.set(f.pos.x, f.pos.y + f.yOff + f.rise * t, f.pos.z).project(S.camera);
    if (TMP.z > 1) { f.el.style.opacity = 0; }
    else {
      const x = (TMP.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-TMP.y * 0.5 + 0.5) * window.innerHeight;
      f.el.style.transform = `translate(-50%,-50%) translate(${x}px,${y}px)`;
      f.el.style.opacity = String(t < 0.75 ? 1 : (1 - (t - 0.75) / 0.25));
    }
    if (t >= 1) {
      f.el.remove();
      texts.splice(i, 1);
    }
  }

  // 氛围
  if (fireflies) {
    fireflies.material.uniforms.uTime.value = ambientT;
    fireflies.material.uniforms.uScale.value = window.innerHeight * 0.5;
  }
  if (petals) {
    petals.material.uniforms.uTime.value = ambientT;
    petals.material.uniforms.uScale.value = window.innerHeight * 0.5;
  }
  for (const m of mists) {
    m.mesh.position.x += Math.sin(ambientT * 0.1 + m.ph) * dt * m.sp;
    m.mesh.position.z += Math.cos(ambientT * 0.08 + m.ph) * dt * m.sp;
    m.mesh.material.opacity = 0.055 + Math.sin(ambientT * 0.25 + m.ph) * 0.025;
  }
  for (const s of shafts) {
    s.mesh.material.opacity = 0.07 + Math.sin(ambientT * 0.18 + s.ph) * 0.035;
  }
}

// 技能特效组合
export function fxExplosion(pos, color, radius = 4, power = 1) {
  ringPulse(pos, { color, radius, duration: 0.55, opacity: 0.42, width: 0.09 });
  spawnParticles(pos, {
    count: Math.round(20 * power), color, speed: 7 * power, lifeTime: 0.65,
    size: 0.55, yOff: 0.5, gravity: -6, drag: 2.6,
  });
  spawnParticles(pos, {
    count: Math.round(10 * power), color: 0xffffff, speed: 4 * power, lifeTime: 0.35,
    size: 0.8, yOff: 0.6, gravity: 1, drag: 3,
  });
  const c = new THREE.Color(color);
  S.scene && (S.shake = Math.max(S.shake, 0.18 * power));
  return c;
}

export function fxHit(pos, color = 0xffd27a, crit = false) {
  spawnParticles(pos, {
    count: crit ? 16 : 8, color, speed: crit ? 6 : 4, lifeTime: 0.36,
    size: crit ? 0.5 : 0.34, yOff: 1.1, gravity: -7, drag: 2.4,
  });
  if (crit) ringPulse(pos, { color, radius: 1.8, duration: 0.3, opacity: 0.8, y: 1.0 });
}

export function fxLevelUp(pos, color) {
  spawnLightPillar(pos, color, 7, 0.9);
  spawnParticles(pos, { count: 24, color, speed: 5, lifeTime: 0.9, size: 0.4, yOff: 0.2, gravity: 2 });
}
