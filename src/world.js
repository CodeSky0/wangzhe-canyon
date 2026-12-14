import * as THREE from 'three';
import { MAP } from './data.js';
import { S } from './state.js';
import { TEX } from './textures.js';

const MAX_ANISO = 4;
let waterMat, skyMat, uTime = { value: 0 };
let bushGroups = [];
let ground, group;

// ---------- 工具 ----------
export function distToLane(x, z) {
  let best = 1e9;
  for (const lane of MAP.lanes) {
    for (let i = 0; i < lane.points.length - 1; i++) {
      const a = lane.points[i], b = lane.points[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z;
      const l2 = dx * dx + dz * dz;
      let t = l2 ? ((x - a.x) * dx + (z - a.z) * dz) / l2 : 0;
      t = Math.max(0, Math.min(1, t));
      const px = a.x + dx * t, pz = a.z + dz * t;
      best = Math.min(best, Math.hypot(x - px, z - pz));
    }
  }
  return best;
}

export function riverDist(x, z) {
  return Math.abs(x - z) / Math.SQRT2;
}

export function inBush(x, z) {
  for (const b of MAP.bushes) {
    if ((x - b.x) ** 2 + (z - b.z) ** 2 < (b.r + 0.6) ** 2) return true;
  }
  return false;
}

function loadTex(path, repeat = 1, mirror = true) {
  const t = new THREE.TextureLoader().load(path);
  t.wrapS = t.wrapT = mirror ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = MAX_ANISO;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- 地面 ----------
function buildGround(scene) {
  const g = new THREE.PlaneGeometry(240, 240, 1, 1);
  const tex = loadTex(TEX.grass, 46);
  const mat = new THREE.MeshStandardMaterial({
    map: tex, color: 0x6f9256, roughness: 0.96, metalness: 0.0,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  scene.add(mesh);

  // 大尺度色斑，打破平铺感
  const macro = canvasTex(256, (ctx, size) => {
    ctx.clearRect(0, 0, size, size);
    for (let i = 0; i < 46; i++) {
      const x = Math.random() * size, y = Math.random() * size;
      const r = 12 + Math.random() * 52;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      const dark = Math.random() < 0.55;
      grad.addColorStop(0, dark ? 'rgba(24,46,26,0.30)' : 'rgba(168,196,110,0.22)');
      grad.addColorStop(1, 'rgba(40,70,40,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
  macro.wrapS = macro.wrapT = THREE.MirroredRepeatWrapping;
  macro.repeat.set(5, 5);
  const overlay = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240),
    new THREE.MeshBasicMaterial({ map: macro, transparent: true, opacity: 0.9, depthWrite: false }),
  );
  overlay.rotation.x = -Math.PI / 2;
  overlay.position.y = 0.006;
  scene.add(overlay);
  return mesh;
}

// ---------- 兵线石道 ----------
function buildLanes(scene) {
  const tex = loadTex(TEX.stone, 1);
  const mat = new THREE.MeshStandardMaterial({
    map: tex, color: 0xb9c6bd, roughness: 0.88, metalness: 0.02,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide,
  });
  const w = MAP.laneWidth;
  for (const lane of MAP.lanes) {
    const verts = [], uvs = [], idx = [];
    let vcount = 0, along = 0;
    for (let i = 0; i < lane.points.length - 1; i++) {
      const a = lane.points[i], b = lane.points[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      const nx = -dz / len, nz = dx / len;
      const u0 = along / 4, u1 = (along + len) / 4;
      const base = vcount;
      verts.push(
        a.x + nx * w / 2, 0.02, a.z + nz * w / 2,
        a.x - nx * w / 2, 0.02, a.z - nz * w / 2,
        b.x + nx * w / 2, 0.02, b.z + nz * w / 2,
        b.x - nx * w / 2, 0.02, b.z - nz * w / 2,
      );
      uvs.push(0, u0, w / 4, u0, 0, u1, w / 4, u1);
      idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      vcount += 4;
      along += len;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    scene.add(mesh);

    // 转角补面
    for (let i = 1; i < lane.points.length - 1; i++) {
      const p = lane.points[i];
      const disc = new THREE.Mesh(new THREE.CircleGeometry(w / 2 + 0.3, 28), mat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(p.x, 0.021, p.z);
      disc.receiveShadow = true;
      scene.add(disc);
    }
  }

  // 兵线两侧淡金色描边，增强可读性
  const edgeMat = new THREE.MeshBasicMaterial({
    color: 0xffe0a8, transparent: true, opacity: 0.06,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  for (const lane of MAP.lanes) {
    for (let i = 0; i < lane.points.length - 1; i++) {
      const a = lane.points[i], b = lane.points[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      const nx = -dz / len, nz = dx / len;
      for (const s of [-1, 1]) {
        const geo = new THREE.PlaneGeometry(0.28, len);
        const m = new THREE.Mesh(geo, edgeMat);
        m.rotation.x = -Math.PI / 2;
        m.rotation.z = -Math.atan2(dx, dz);
        m.position.set((a.x + b.x) / 2 + nx * s * (w / 2 + 0.15), 0.03, (a.z + b.z) / 2 + nz * s * (w / 2 + 0.15));
        m.receiveShadow = false;
        scene.add(m);
      }
    }
  }
}

// ---------- 河道 ----------
function buildFords(scene) {
  const tex = loadTex(TEX.stone, 3);
  const mat = new THREE.MeshStandardMaterial({
    map: tex, color: 0x66746f, roughness: 0.94, metalness: 0.02,
  });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x525d57, roughness: 0.95 });
  const spots = [
    { x: 0, z: 0, r: 6.6 },
    { x: -38, z: -38, r: 5.8 },
    { x: 38, z: 38, r: 5.8 },
  ];
  for (const s of spots) {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(s.r, 44), mat);
    disc.rotation.x = -Math.PI / 2;
    disc.rotation.z = Math.PI / 4;
    disc.position.set(s.x, 0.068, s.z);
    disc.receiveShadow = true;
    scene.add(disc);
    const curb = new THREE.Mesh(new THREE.TorusGeometry(s.r, 0.14, 6, 52), curbMat);
    curb.rotation.x = Math.PI / 2;
    curb.position.set(s.x, 0.1, s.z);
    scene.add(curb);
  }
}
const waterVert = `
  varying vec2 vUv; varying vec3 vWorld;
  uniform float uTime;
  void main(){
    vUv = uv;
    vec3 p = position;
    p.z += sin(p.x * 0.35 + uTime * 0.9) * 0.05 + cos(p.y * 0.2 + uTime * 0.6) * 0.04;
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
const waterFrag = `
  uniform sampler2D uMap; uniform float uTime;
  uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSky;
  varying vec2 vUv; varying vec3 vWorld;
  void main(){
    vec2 uv1 = vUv * vec2(1.6, 5.0) + vec2(uTime * 0.020, uTime * 0.012);
    vec2 uv2 = vUv * vec2(2.6, 7.0) + vec2(-uTime * 0.013, uTime * 0.024);
    float a = texture2D(uMap, uv1).r;
    float b = texture2D(uMap, uv2).g;
    float ripple = (a + b) * 0.5;
    vec3 col = mix(uDeep, uShallow, smoothstep(0.15, 0.85, ripple));
    vec3 vd = normalize(cameraPosition - vWorld);
    float fres = pow(1.0 - clamp(vd.y, 0.0, 1.0), 2.2);
    col = mix(col, uSky, fres * 0.35);
    float sp = smoothstep(0.72, 0.92, ripple);
    col += vec3(1.0, 0.94, 0.78) * sp * 0.18;
    float across = vUv.y;
    float edge = smoothstep(0.0, 0.10, across) * smoothstep(1.0, 0.90, across);
    float foam = (smoothstep(0.10, 0.035, across) + smoothstep(0.90, 0.965, across)) * (0.35 + 0.35 * sin(uTime * 1.6 + across * 40.0));
    col += vec3(0.85, 0.97, 1.0) * foam * 0.22;
    gl_FragColor = vec4(col, 0.9 * edge + foam * 0.25);
  }`;

function buildRiver(scene) {
  const tex = loadTex(TEX.water, 1);
  // 河床
  const bedMat = new THREE.MeshStandardMaterial({ color: 0x1c3b3c, roughness: 1, metalness: 0 });
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(160, 17), bedMat);
  bed.rotation.x = -Math.PI / 2;
  bed.rotation.z = -Math.PI / 4;
  bed.position.set(0, 0.015, 0);
  scene.add(bed);

  // 沙岸
  const bankMat = new THREE.MeshStandardMaterial({ color: 0x8f9a63, roughness: 1 });
  const bankGeoTex = loadTex(TEX.grass, 6);
  bankMat.map = bankGeoTex;
  const sandMat = new THREE.MeshStandardMaterial({ color: 0xc3b98c, roughness: 1 });
  for (const side of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(158, 7.0), bankMat);
    b.rotation.x = -Math.PI / 2;
    b.rotation.z = -Math.PI / 4;
    b.position.set(side * 3.6 * Math.SQRT1_2, 0.018, -side * 3.6 * Math.SQRT1_2);
    scene.add(b);
    // 靠近水面的湿沙带
    const s = new THREE.Mesh(new THREE.PlaneGeometry(158, 2.2), sandMat);
    s.rotation.x = -Math.PI / 2;
    s.rotation.z = -Math.PI / 4;
    s.position.set(side * 5.1 * Math.SQRT1_2, 0.022, -side * 5.1 * Math.SQRT1_2);
    scene.add(s);
  }

  const geo = new THREE.PlaneGeometry(160, 11.6, 80, 8);
  waterMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: tex },
      uTime,
      uDeep: { value: new THREE.Color(0x0b3038) },
      uShallow: { value: new THREE.Color(0x266a72) },
      uSky: { value: new THREE.Color(0xbfe9e4) },
    },
    vertexShader: waterVert,
    fragmentShader: waterFrag,
    transparent: true,
    depthWrite: false,
  });
  const water = new THREE.Mesh(geo, waterMat);
  water.rotation.x = -Math.PI / 2;
  water.rotation.z = -Math.PI / 4;
  water.position.set(0, 0.06, 0);
  water.renderOrder = 2;
  scene.add(water);

  // 河面反光由水面着色器的高光与泡沫完成，避免额外面片穿帮
  return water;
}

// ---------- 天空 ----------
function buildSky(scene) {
  const geo = new THREE.SphereGeometry(320, 32, 24);
  skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uSun: { value: new THREE.Vector3(-0.55, 0.28, 0.62).normalize() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir; uniform float uTime; uniform vec3 uSun;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float noise(vec2 p){
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.0-2.0*f);
        float a = hash(i), b = hash(i+vec2(1.0,0.0)), c = hash(i+vec2(0.0,1.0)), d = hash(i+vec2(1.0,1.0));
        return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
      }
      float fbm(vec2 p){
        float v = 0.0, a = 0.5;
        for(int i=0;i<5;i++){ v += a * noise(p); p *= 2.03; a *= 0.5; }
        return v;
      }
      void main(){
        vec3 d = normalize(vDir);
        vec3 top = vec3(0.06, 0.15, 0.30);
        vec3 mid = vec3(0.30, 0.52, 0.66);
        vec3 hor = vec3(0.98, 0.76, 0.50);
        float h = clamp(d.y * 1.5 + 0.12, 0.0, 1.0);
        vec3 col = mix(hor, mid, smoothstep(0.0, 0.32, h));
        col = mix(col, top, smoothstep(0.28, 0.95, h));
        float sd = max(dot(d, uSun), 0.0);
        col += vec3(1.0, 0.80, 0.50) * pow(sd, 90.0) * 3.2;
        col += vec3(1.0, 0.72, 0.42) * pow(sd, 10.0) * 0.42;
        vec2 cp = d.xz / max(0.10, d.y + 0.12) * 1.5;
        float cl = fbm(cp * 0.75 + vec2(uTime * 0.006, uTime * 0.003));
        cl = smoothstep(0.48, 0.86, cl) * smoothstep(0.0, 0.32, d.y);
        col = mix(col, vec3(1.0, 0.92, 0.82), cl * 0.52);
        float cl2 = fbm(cp * 1.7 - vec2(uTime * 0.004, uTime * 0.002));
        col = mix(col, vec3(0.72, 0.78, 0.80), smoothstep(0.66, 0.94, cl2) * smoothstep(0.02, 0.5, d.y) * 0.24);
        gl_FragColor = vec4(col, 1.0);
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const sky = new THREE.Mesh(geo, skyMat);
  sky.frustumCulled = false;
  scene.add(sky);
}

// ---------- 草丛 / 草叶 / 花 ----------
function buildBushes(scene) {
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x3d8558, roughness: 0.82, metalness: 0.0, flatShading: true,
  });
  const leafMatHi = new THREE.MeshStandardMaterial({
    color: 0x59a86c, roughness: 0.78, metalness: 0.0, flatShading: true,
  });
  const geo = new THREE.IcosahedronGeometry(1, 1);
  for (const b of MAP.bushes) {
    const grp = new THREE.Group();
    grp.position.set(b.x, 0, b.z);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(geo, i === 3 ? leafMatHi : leafMat);
      const a = (i / 6) * Math.PI * 2;
      const r = i === 0 ? 0 : b.r * 0.5;
      m.position.set(Math.cos(a) * r, 0.58 + Math.random() * 0.4, Math.sin(a) * r);
      const s = b.r * (0.6 + Math.random() * 0.22);
      m.scale.set(s, s * 0.74, s);
      m.rotation.y = Math.random() * 3;
      m.castShadow = true;
      m.receiveShadow = true;
      grp.add(m);
    }
    grp.userData.ph = Math.random() * 10;
    scene.add(grp);
    bushGroups.push(grp);
  }
}

function buildGrass(scene) {
  const bladeTex = canvasTex(64, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    for (let i = 0; i < 7; i++) {
      const x = 8 + i * 7 + Math.random() * 4;
      const h = s * (0.5 + Math.random() * 0.48);
      const g = ctx.createLinearGradient(0, s, 0, s - h);
      g.addColorStop(0, 'rgba(46,86,36,1)');
      g.addColorStop(0.5, 'rgba(96,146,62,1)');
      g.addColorStop(1, 'rgba(168,200,96,1)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 2.4 + Math.random() * 1.6;
      ctx.beginPath();
      ctx.moveTo(x, s);
      ctx.quadraticCurveTo(x + (Math.random() - 0.5) * 12, s - h * 0.55, x + (Math.random() - 0.5) * 20, s - h);
      ctx.stroke();
    }
  });
  const geo = new THREE.PlaneGeometry(0.62, 0.76);
  geo.translate(0, 0.38, 0);
  const mat = new THREE.MeshStandardMaterial({
    map: bladeTex, transparent: false, alphaTest: 0.42, side: THREE.DoubleSide,
    roughness: 0.88, color: 0xd2eca4, depthWrite: true,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec3 ip = instanceMatrix[3].xyz;
        float w = sin(uTime * 1.7 + ip.x * 0.5 + ip.z * 0.41) * 0.16 + sin(uTime * 3.3 + ip.z * 0.9) * 0.06;
        transformed.x += w * uv.y * uv.y * 2.2;
        transformed.z += w * 0.7 * uv.y * uv.y;
      `);
  };
  const N = 3200;
  const inst = new THREE.InstancedMesh(geo, mat, N);
  inst.frustumCulled = false;
  const dummy = new THREE.Object3D();
  let n = 0, guard = 0;
  while (n < N && guard < N * 8) {
    guard++;
    const x = (Math.random() - 0.5) * 102;
    const z = (Math.random() - 0.5) * 102;
    if (Math.abs(x) > 50 || Math.abs(z) > 50) continue;
    if (distToLane(x, z) < MAP.laneWidth / 2 + 0.8) continue;
    if (riverDist(x, z) < 8.2) continue;
    if (Math.hypot(x - MAP.blueBase.x, z - MAP.blueBase.z) < 15) continue;
    if (Math.hypot(x - MAP.redBase.x, z - MAP.redBase.z) < 15) continue;
    dummy.position.set(x, 0, z);
    dummy.rotation.y = Math.random() * Math.PI;
    const s = 0.75 + Math.random() * 0.85;
    dummy.scale.set(s, s * (0.8 + Math.random() * 0.6), s);
    dummy.updateMatrix();
    inst.setMatrixAt(n++, dummy.matrix);
  }
  inst.count = n;
  scene.add(inst);

  // 小花
  const flowerTex = canvasTex(32, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(s / 2 + Math.cos(a) * 6, s / 2 + Math.sin(a) * 6, 5, 3.2, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, 3.4, 0, Math.PI * 2);
    ctx.fill();
  });
  const fGeo = new THREE.PlaneGeometry(0.28, 0.28);
  const fMat = new THREE.MeshBasicMaterial({ map: flowerTex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide });
  const FN = 900;
  const finst = new THREE.InstancedMesh(fGeo, fMat, FN);
  let fn = 0; guard = 0;
  const colors = [0xffd1e8, 0xfff3b0, 0xd7c8ff, 0xffffff, 0xffb0b0];
  while (fn < FN && guard < FN * 8) {
    guard++;
    const x = (Math.random() - 0.5) * 96;
    const z = (Math.random() - 0.5) * 96;
    if (Math.abs(x) > 47 || Math.abs(z) > 47) continue;
    if (distToLane(x, z) < MAP.laneWidth / 2 + 1.2) continue;
    if (riverDist(x, z) < 8.4) continue;
    if (Math.hypot(x - MAP.blueBase.x, z - MAP.blueBase.z) < 14) continue;
    if (Math.hypot(x - MAP.redBase.x, z - MAP.redBase.z) < 14) continue;
    dummy.position.set(x, 0.16 + Math.random() * 0.08, z);
    dummy.rotation.set(-0.5, Math.random() * 3, 0);
    dummy.scale.setScalar(0.7 + Math.random() * 0.7);
    dummy.updateMatrix();
    finst.setMatrixAt(fn, dummy.matrix);
    finst.setColorAt(fn, new THREE.Color(colors[Math.floor(Math.random() * colors.length)]));
    fn++;
  }
  finst.count = fn;
  finst.frustumCulled = false;
  scene.add(finst);
}

// ---------- 树木与岩石 ----------
function makeRockGeo() {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + Math.sin(x * 3.7 + z * 2.1) * 0.18 + Math.cos(y * 4.3 + x) * 0.14;
    p.setXYZ(i, x * n, Math.max(-0.2, y * n), z * n);
  }
  g.computeVertexNormals();
  return g;
}

function buildTrees(scene) {
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.42, 1, 6);
  trunkGeo.translate(0, 0.5, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3a28, roughness: 0.95 });
  const canopyGeo = makeRockGeo();
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.9, flatShading: true, metalness: 0,
  });
  const spots = [];
  let guard = 0;
  while (spots.length < 54 && guard < 3000) {
    guard++;
    const x = (Math.random() - 0.5) * 96;
    const z = (Math.random() - 0.5) * 96;
    if (Math.abs(x) > 48 || Math.abs(z) > 48) continue;
    if (distToLane(x, z) < MAP.laneWidth / 2 + 5.5) continue;
    if (riverDist(x, z) < 10.5) continue;
    if (Math.hypot(x - MAP.blueBase.x, z - MAP.blueBase.z) < 17) continue;
    if (Math.hypot(x - MAP.redBase.x, z - MAP.redBase.z) < 17) continue;
    let ok = true;
    for (const s of spots) if (Math.hypot(s.x - x, s.z - z) < 6) { ok = false; break; }
    if (!ok) continue;
    spots.push({ x, z, s: 0.62 + Math.random() * 0.5 });
  }
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, spots.length * 2);
  const dummy = new THREE.Object3D();
  const palette = [0x2f7b48, 0x3a8c52, 0x2a6f42, 0x479758, 0x357f4b];
  let ci = 0;
  spots.forEach((sp, i) => {
    const h = 2.5 * sp.s;
    dummy.position.set(sp.x, 0, sp.z);
    dummy.rotation.set(0, Math.random() * 6, 0);
    dummy.scale.set(sp.s, h, sp.s);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    for (let k = 0; k < 2; k++) {
      dummy.position.set(sp.x + (Math.random() - 0.5) * 1.6, h + (k ? 1.15 : 0.35) * sp.s, sp.z + (Math.random() - 0.5) * 1.6);
      dummy.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      const cs = (1.45 + Math.random() * 0.6) * sp.s * (k ? 0.82 : 1);
      dummy.scale.set(cs, cs * 0.78, cs);
      dummy.updateMatrix();
      canopies.setMatrixAt(ci, dummy.matrix);
      canopies.setColorAt(ci, new THREE.Color(palette[(i + k) % palette.length]));
      ci++;
    }
  });
  canopies.count = ci;
  trunks.castShadow = canopies.castShadow = true;
  trunks.receiveShadow = canopies.receiveShadow = true;
  scene.add(trunks, canopies);

  // 散石
  const rockMat = new THREE.MeshStandardMaterial({
    map: loadTex(TEX.cliff, 1), color: 0xb6c4bb, roughness: 0.93, flatShading: true,
  });
  const rocks = new THREE.InstancedMesh(makeRockGeo(), rockMat, 46);
  let rn = 0; guard = 0;
  while (rn < 46 && guard < 1500) {
    guard++;
    const x = (Math.random() - 0.5) * 98;
    const z = (Math.random() - 0.5) * 98;
    if (Math.abs(x) > 48 || Math.abs(z) > 48) continue;
    if (distToLane(x, z) < MAP.laneWidth / 2 + 2.4) continue;
    if (riverDist(x, z) < 8.6) continue;
    if (Math.hypot(x - MAP.blueBase.x, z - MAP.blueBase.z) < 15) continue;
    if (Math.hypot(x - MAP.redBase.x, z - MAP.redBase.z) < 15) continue;
    dummy.position.set(x, 0.05, z);
    dummy.rotation.set((Math.random() - 0.5) * 0.5, Math.random() * 6, (Math.random() - 0.5) * 0.5);
    dummy.scale.set(0.55 + Math.random() * 0.95, 0.42 + Math.random() * 0.55, 0.55 + Math.random() * 0.95);
    dummy.updateMatrix();
    rocks.setMatrixAt(rn++, dummy.matrix);
  }
  rocks.count = rn;
  rocks.castShadow = rocks.receiveShadow = true;
  scene.add(rocks);
}

// ---------- 崖壁围栏 ----------
function buildCliffs(scene) {
  const rockGeo = makeRockGeo();
  const mat = new THREE.MeshStandardMaterial({
    map: loadTex(TEX.cliff, 1), color: 0x8ea89a, roughness: 0.97, flatShading: true,
  });
  const count = 120;
  const inst = new THREE.InstancedMesh(rockGeo, mat, count);
  const dummy = new THREE.Object3D();
  let n = 0;
  const edges = [];
  for (let t = -68; t <= 68; t += 5) {
    edges.push([t, -66], [t, 66], [-66, t], [66, t]);
  }
  for (const [x, z] of edges) {
    if (n >= count) break;
    if (Math.random() < 0.18) continue;
    dummy.position.set(x + (Math.random() - 0.5) * 4, -2 + Math.random() * 0.4, z + (Math.random() - 0.5) * 4);
    dummy.rotation.set(Math.random() * 0.4, Math.random() * 6, Math.random() * 0.4);
    const s = 5 + Math.random() * 5;
    dummy.scale.set(s, 4 + Math.random() * 4, s);
    dummy.updateMatrix();
    inst.setMatrixAt(n++, dummy.matrix);
  }
  inst.count = n;
  inst.castShadow = true;
  inst.receiveShadow = true;
  scene.add(inst);
}

// ---------- 泉水平台与门楼 ----------
function buildBase(scene, team) {
  const isBlue = team === 0;
  const base = isBlue ? MAP.blueBase : MAP.redBase;
  const color = isBlue ? 0x4fc3ff : 0xff6a5a;
  const stone = new THREE.MeshStandardMaterial({
    map: loadTex(TEX.stone, 6), color: 0x5b6d70, roughness: 0.92,
  });
  const grp = new THREE.Group();
  grp.position.set(base.x, 0, base.z);
  grp.rotation.y = isBlue ? -Math.PI / 4 : Math.PI * 3 / 4;
  scene.add(grp);

  const plat = new THREE.Mesh(new THREE.CylinderGeometry(MAP.baseRadius - 2, MAP.baseRadius - 1.2, 0.9, 40), stone);
  plat.position.y = 0.55;
  plat.receiveShadow = true;
  grp.add(plat);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(MAP.baseRadius - 0.6, 0.16, 8, 60),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.95;
  grp.add(ring);

  // 门楼
  const gateZ = -13.6;
  const flagMat = new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: 0.3, side: THREE.DoubleSide, roughness: 0.72,
  });
  const pillarGeo = new THREE.BoxGeometry(0.9, 6.6, 0.9);
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(pillarGeo, stone);
    p.position.set(s * 4.4, 3.6, gateZ);
    p.castShadow = true;
    p.receiveShadow = true;
    grp.add(p);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.32, 1.3), stone);
    cap.position.set(s * 4.4, 7.0, gateZ);
    grp.add(cap);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffdca8 }));
    lamp.position.set(s * 4.4, 7.35, gateZ);
    grp.add(lamp);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 3.4, 1, 6), flagMat);
    flag.position.set(s * 4.4, 4.35, gateZ + 0.55);
    grp.add(flag);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.8, 1.1), stone);
  beam.position.set(0, 7.25, gateZ);
  beam.castShadow = true;
  grp.add(beam);
  const beam2 = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.42, 0.9), stone);
  beam2.position.set(0, 8.0, gateZ);
  grp.add(beam2);
  const plaque = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 1.1, 0.18),
    new THREE.MeshStandardMaterial({ color: 0x2a2420, emissive: color, emissiveIntensity: 0.3, roughness: 0.6 }),
  );
  plaque.position.set(0, 6.7, gateZ + 0.66);
  grp.add(plaque);

  // 灯柱
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffdca8 });
  for (const s of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 4.4, 6), new THREE.MeshStandardMaterial({ color: 0x3a3328, roughness: 0.8 }));
    pole.position.set(s * 8.2, 2.2, -4.2);
    grp.add(pole);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), lampMat);
    lamp.position.set(s * 8.2, 4.7, -4.2);
    grp.add(lamp);
    const l = new THREE.PointLight(0xffb066, 3.5, 16, 2);
    l.position.copy(lamp.position);
    grp.add(l);
  }

  return grp;
}

// ---------- 灯光 ----------
function buildLights(scene, opts = {}) {
  const hemi = new THREE.HemisphereLight(0xb8e6ff, 0x4a5c38, 1.05);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffdcb0, 2.15);
  sun.position.set(-46, 58, 44);
  sun.castShadow = true;
  const shadowSize = opts.mobile ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 190;
  const d = 66;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  const rim = new THREE.DirectionalLight(0x88c8ff, 0.9);
  rim.position.set(40, 26, -48);
  scene.add(rim);

  const fill = new THREE.AmbientLight(0x86b0a0, 0.42);
  scene.add(fill);
}

// ---------- 入口 ----------
export function createWorld(scene, opts = {}) {
  group = new THREE.Group();
  scene.add(group);

  scene.fog = new THREE.FogExp2(0x9fc2bc, 0.0052);
  buildSky(scene);
  ground = buildGround(group);
  buildLanes(group);
  buildRiver(group);
  buildBushes(group);
  buildGrass(group);
  buildTrees(group);
  buildCliffs(group);
  buildBase(group, 0);
  buildBase(group, 1);
  buildLights(scene, opts);

  return { ground, group, water: waterMat };
}

export function updateWorld(dt) {
  uTime.value += dt;
  for (const b of bushGroups) {
    const p = b.userData.ph;
    b.rotation.z = Math.sin(uTime.value * 1.1 + p) * 0.02;
    b.rotation.x = Math.cos(uTime.value * 0.9 + p) * 0.02;
  }
}
