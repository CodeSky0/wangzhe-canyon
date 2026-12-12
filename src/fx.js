import * as THREE from 'three';
import { S } from './state.js';

const MAX = 2200;
let points, geo, mat;
let px, py, pz, vx, vy, vz, life, maxLife, psize, pr, pg, pb, grav, drag;
let head = 0;
const effects = [];

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.75)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.18)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const RING_GEO = new THREE.RingGeometry(0.86, 1, 72);
export const DISC_GEO = new THREE.CircleGeometry(1, 48);
export const PLANE_GEO = new THREE.PlaneGeometry(1, 1);

export function initFX(scene) {
  px = new Float32Array(MAX); py = new Float32Array(MAX); pz = new Float32Array(MAX);
  vx = new Float32Array(MAX); vy = new Float32Array(MAX); vz = new Float32Array(MAX);
  life = new Float32Array(MAX); maxLife = new Float32Array(MAX);
  psize = new Float32Array(MAX); pr = new Float32Array(MAX);
  pg = new Float32Array(MAX); pb = new Float32Array(MAX);
  grav = new Float32Array(MAX); drag = new Float32Array(MAX);

  geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(MAX), 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(MAX), 1));

  mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: glowTexture() } },
    vertexShader: `
      attribute float aSize; attribute float aAlpha;
      varying float vAlpha; varying vec3 vColor;
      void main(){
        vColor = color; vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * (420.0 / max(1.0, -mv.z));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D uMap; varying float vAlpha; varying vec3 vColor;
      void main(){
        vec4 t = texture2D(uMap, gl_PointCoord);
        gl_FragColor = vec4(vColor, t.a * vAlpha);
        if (gl_FragColor.a < 0.01) discard;
      }`,
    transparent: true,
    depthWrite: false,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
  });

  points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 5;
  scene.add(points);
}

const tmpColor = new THREE.Color();

export function spawnParticles(pos, opts = {}) {
  const {
    count = 12, color = 0xffffff, speed = 5, spread = 1, size = 0.5, lifeTime = 0.6,
    gravity = 8, dragCoef = 2.2, up = 1, dir = null, sizeJitter = 0.4,
  } = opts;
  tmpColor.set(color);
  for (let i = 0; i < count; i++) {
    const k = head; head = (head + 1) % MAX;
    px[k] = pos.x; py[k] = pos.y + (opts.yOff || 0.7); pz[k] = pos.z;
    let dx = (Math.random() - 0.5) * 2, dy = Math.random(), dz = (Math.random() - 0.5) * 2;
    if (dir) { dx = dir.x + (Math.random() - 0.5) * spread; dy = (dir.y || 0.4) + Math.random() * 0.6; dz = dir.z + (Math.random() - 0.5) * spread; }
    const len = Math.hypot(dx, dy, dz) || 1;
    const sp = speed * (0.45 + Math.random() * 0.9);
    vx[k] = (dx / len) * sp;
    vy[k] = (dy / len) * sp * up;
    vz[k] = (dz / len) * sp;
    maxLife[k] = life[k] = lifeTime * (0.65 + Math.random() * 0.7);
    psize[k] = size * (1 - sizeJitter + Math.random() * sizeJitter * 2);
    pr[k] = tmpColor.r; pg[k] = tmpColor.g; pb[k] = tmpColor.b;
    grav[k] = gravity; drag[k] = dragCoef;
  }
}

export function addEffect(mesh, duration, update, opts = {}) {
  S.scene.add(mesh);
  effects.push({ mesh, duration, t: 0, update, fade: opts.fade !== false });
  return mesh;
}

export function ringPulse(pos, opts = {}) {
  const { color = 0xffffff, radius = 4, duration = 0.5, y = 0.08, opacity = 0.9, filled = false, delay = 0 } = opts;
  const m = new THREE.Mesh(filled ? DISC_GEO : RING_GEO, new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(pos.x, y, pos.z);
  const startScale = filled ? 0.1 : 0.2;
  m.scale.setScalar(radius * startScale);
  addEffect(m, duration + delay, (e, p) => {
    if (p < delay / (duration + delay)) { m.material.opacity = 0; return; }
    const q = Math.min(1, Math.max(0, (p - delay / (duration + delay)) / (1 - delay / (duration + delay))));
    const s = radius * (startScale + (1 - startScale) * (1 - Math.pow(1 - q, 2)));
    m.scale.setScalar(s);
    m.material.opacity = opacity * (1 - q);
  });
  return m;
}

export function telegraph(pos, radius, duration, color = 0xff6a4d) {
  const disc = new THREE.Mesh(DISC_GEO, new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.055, depthWrite: false, side: THREE.DoubleSide,
  }));
  disc.rotation.x = -Math.PI / 2;
  disc.position.set(pos.x, 0.09, pos.z);
  disc.scale.setScalar(radius);
  const edge = new THREE.Mesh(RING_GEO, new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  }));
  edge.rotation.x = -Math.PI / 2;
  edge.position.copy(disc.position).setY(0.1);
  edge.scale.setScalar(radius);
  const group = new THREE.Group();
  group.add(disc); group.add(edge);
  addEffect(group, duration, (e, p) => {
    edge.material.opacity = 0.14 + 0.18 * Math.abs(Math.sin(p * Math.PI * 3));
    disc.material.opacity = 0.03 + 0.04 * p;
  });
  return group;
}

export function slashFX(pos, angle, opts = {}) {
  const { color = 0x9fe8ff, radius = 2.6, duration = 0.28, arc = Math.PI * 0.9 } = opts;
  const geoA = new THREE.RingGeometry(radius * 0.55, radius, 32, 1, -arc / 2, arc);
  const m = new THREE.Mesh(geoA, new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  }));
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = -angle + Math.PI / 2;
  m.position.set(pos.x, 1.05, pos.z);
  addEffect(m, duration, (e, p) => {
    m.material.opacity = 0.95 * (1 - p);
    m.scale.setScalar(0.9 + p * 0.35);
  });
}

export function beamFX(from, dir, opts = {}) {
  const { length = 20, width = 2.4, color = 0xbfe9ff, duration = 0.45 } = opts;
  const m = new THREE.Mesh(PLANE_GEO, new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  }));
  m.scale.set(width, length, 1);
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = -Math.atan2(dir.z, dir.x) - Math.PI / 2;
  m.position.set(from.x + dir.x * length * 0.5, 1.0, from.z + dir.z * length * 0.5);
  addEffect(m, duration, (e, p) => {
    m.material.opacity = (1 - p) * 0.95;
    m.scale.x = width * (1 - p * 0.65);
  });
  spawnParticles(from, { count: 18, color, speed: 9, dir: { x: dir.x, y: 0.2, z: dir.z }, size: 0.6, lifeTime: 0.4, gravity: 1 });
}

export function hitFX(pos, color = 0xffd27a, big = false) {
  spawnParticles(pos, {
    count: big ? 22 : 8, color, speed: big ? 7.5 : 4.5, size: big ? 0.55 : 0.32,
    lifeTime: big ? 0.5 : 0.28, gravity: 4, yOff: 1,
  });
  const m = new THREE.Mesh(DISC_GEO, new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(pos.x, 0.12, pos.z);
  m.scale.setScalar(big ? 1.6 : 0.9);
  addEffect(m, 0.3, (e, p) => {
    m.material.opacity = 0.8 * (1 - p);
    m.scale.setScalar((big ? 1.6 : 0.9) * (1 + p * 2));
  });
}

export function colPulse(pos, color, radius) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 9, 24, 1, true), new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  }));
  m.position.set(pos.x, 4.5, pos.z);
  addEffect(m, 0.6, (e, p) => {
    m.material.opacity = 0.5 * (1 - p);
    m.scale.set(1 + p * 0.35, 1, 1 + p * 0.35);
  });
}

export function damageText(pos, text, color, size = 1) {
  S.texts.push({
    x: pos.x + (Math.random() - 0.5) * 1.5, y: (pos.y || 0) + 2.1 + Math.random() * 1.1,
    z: pos.z + (Math.random() - 0.5) * 1.5,
    text, color, life: 0.85, maxLife: 0.85, size,
  });
}

export function addText(pos, text, color, opts = {}) {
  S.texts.push({
    x: pos.x, y: (pos.y || 0) + (opts.yOff || 3),
    z: pos.z, text, color, life: opts.life || 1.4, maxLife: opts.life || 1.4,
    size: opts.size || 1.3,
  });
}

export function updateFX(dt) {
  const posAttr = geo.attributes.position;
  const colAttr = geo.attributes.color;
  const sizeAttr = geo.attributes.aSize;
  const alphaAttr = geo.attributes.aAlpha;

  for (let i = 0; i < MAX; i++) {
    if (life[i] <= 0) {
      alphaAttr.array[i] = 0;
      continue;
    }
    life[i] -= dt;
    const dr = Math.max(0, 1 - drag[i] * dt);
    vx[i] *= dr; vz[i] *= dr;
    vy[i] -= grav[i] * dt;
    px[i] += vx[i] * dt; py[i] += vy[i] * dt; pz[i] += vz[i] * dt;
    if (py[i] < 0.02) { py[i] = 0.02; vy[i] *= -0.25; vx[i] *= 0.7; vz[i] *= 0.7; }
    const t = Math.max(0, life[i] / maxLife[i]);
    posAttr.array[i * 3] = px[i];
    posAttr.array[i * 3 + 1] = py[i];
    posAttr.array[i * 3 + 2] = pz[i];
    colAttr.array[i * 3] = pr[i];
    colAttr.array[i * 3 + 1] = pg[i];
    colAttr.array[i * 3 + 2] = pb[i];
    sizeAttr.array[i] = psize[i] * (0.5 + t * 0.5);
    alphaAttr.array[i] = Math.min(1, t * 1.6);
  }
  posAttr.needsUpdate = true;
  colAttr.needsUpdate = true;
  sizeAttr.needsUpdate = true;
  alphaAttr.needsUpdate = true;

  for (let i = effects.length - 1; i >= 0; i--) {
    const e = effects[i];
    e.t += dt;
    const p = Math.min(1, e.t / e.duration);
    if (e.update) e.update(e, p);
    if (e.t >= e.duration) {
      S.scene.remove(e.mesh);
      e.mesh.traverse((o) => {
        if (o.material && o.material.dispose && !o.material.userData.shared) o.material.dispose();
        if (o.geometry && o.geometry.userData.owned) o.geometry.dispose();
      });
      effects.splice(i, 1);
    }
  }
}
