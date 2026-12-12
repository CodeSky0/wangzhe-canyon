import * as THREE from 'three';
import { TEAM_COLOR } from './data.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function canvasTex(size, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  return t;
}

function grassTexture() {
  const rand = rng(7);
  return canvasTex(512, (g, s) => {
    g.fillStyle = '#417b4d';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 1400; i++) {
      const x = rand() * s, y = rand() * s, r = 6 + rand() * 26;
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      const shade = rand() > 0.5 ? '63,124,72' : '48,98,58';
      rg.addColorStop(0, `rgba(${shade},${0.10 + rand() * 0.18})`);
      rg.addColorStop(1, `rgba(${shade},0)`);
      g.fillStyle = rg;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 3600; i++) {
      const x = rand() * s, y = rand() * s;
      const h = 3 + rand() * 9;
      g.strokeStyle = `rgba(${70 + rand() * 60 | 0},${150 + rand() * 70 | 0},${80 + rand() * 50 | 0},${0.2 + rand() * 0.3})`;
      g.lineWidth = 1 + rand() * 1.4;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rand() - 0.5) * 4, y - h);
      g.stroke();
    }
  }, [18, 14]);
}

function stoneTexture() {
  const rand = rng(19);
  return canvasTex(512, (g) => {
    g.fillStyle = '#71757a';
    g.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 4; x++) {
        const w = 128, h = 64;
        const off = (y % 2) * 64;
        g.fillStyle = `rgb(${108 + rand() * 22 | 0},${111 + rand() * 22 | 0},${114 + rand() * 22 | 0})`;
        g.fillRect(x * w + off - 64, y * h, w - 4, h - 4);
        g.strokeStyle = 'rgba(52,55,60,0.45)';
        g.lineWidth = 3;
        g.strokeRect(x * w + off - 64, y * h, w - 4, h - 4);
      }
    }
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${50 + rand() * 40 | 0},${52 + rand() * 40 | 0},${56 + rand() * 40 | 0},${rand() * 0.3})`;
      const r = rand() * 3;
      g.beginPath(); g.arc(rand() * 512, rand() * 512, r, 0, Math.PI * 2); g.fill();
    }
  }, [8, 3]);
}

function waterTexture() {
  const rand = rng(31);
  return canvasTex(256, (g) => {
    g.fillStyle = '#1d5f80';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 160; i++) {
      const y = rand() * 256;
      g.strokeStyle = `rgba(${120 + rand() * 90 | 0},${200 + rand() * 55 | 0},${235},${0.06 + rand() * 0.16})`;
      g.lineWidth = 1 + rand() * 2;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(64, y + (rand() - 0.5) * 12, 160, y + (rand() - 0.5) * 12, 256, y);
      g.stroke();
    }
  }, [1, 1]);
}

export function createWorld(scene) {
  const group = new THREE.Group();
  scene.add(group);

  scene.fog = new THREE.FogExp2(0x2a4a5c, 0.0052);

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(420, 32, 18),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        top: { value: new THREE.Color(0x0d2238) },
        mid: { value: new THREE.Color(0x2f6285) },
        bottom: { value: new THREE.Color(0x92a58f) },
      },
      vertexShader: `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 mid; uniform vec3 bottom;
        varying vec3 vPos;
        void main(){
          float h = normalize(vPos).y;
          vec3 c = h > 0.12 ? mix(mid, top, clamp((h - 0.12) / 0.7, 0.0, 1.0))
                            : mix(bottom, mid, clamp((h + 0.25) / 0.4, 0.0, 1.0));
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  scene.add(sky);

  // ---- lights ----
  const hemi = new THREE.HemisphereLight(0xb2d2ff, 0x47663f, 0.9);
  scene.add(hemi);
  const amb = new THREE.AmbientLight(0x55667c, 0.46);
  scene.add(amb);

  const sun = new THREE.DirectionalLight(0xffe8cb, 2.9);
  sun.position.set(-38, 62, 34);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -80;
  sun.shadow.camera.right = 80;
  sun.shadow.camera.top = 70;
  sun.shadow.camera.bottom = -70;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 220;
  sun.shadow.bias = -0.0007;
  sun.shadow.normalBias = 0.035;
  scene.add(sun);
  scene.add(sun.target);

  const rim = new THREE.DirectionalLight(0x7cc0ff, 1.5);
  rim.position.set(40, 30, -40);
  scene.add(rim);

  const blueLight = new THREE.PointLight(TEAM_COLOR[0], 260, 42, 2);
  blueLight.position.set(-58, 7, 0);
  scene.add(blueLight);
  const redLight = new THREE.PointLight(TEAM_COLOR[1], 260, 42, 2);
  redLight.position.set(58, 7, 0);
  scene.add(redLight);

  // ---- ground ----
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(190, 140, 1, 1),
    new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 0.96, metalness: 0.02 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  const mottleTex = canvasTex(256, (g, s) => {
    const rr = rng(77);
    for (let i = 0; i < 90; i++) {
      const x = rr() * s, y = rr() * s, r = 20 + rr() * 70;
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, `rgba(255,255,255,${0.12 + rr() * 0.3})`);
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = rg;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
  }, [3, 2]);
  const mottle = new THREE.Mesh(
    new THREE.PlaneGeometry(190, 140),
    new THREE.MeshBasicMaterial({
      map: mottleTex, color: 0x23422a, transparent: true, opacity: 0.42, depthWrite: false,
    }),
  );
  mottle.rotation.x = -Math.PI / 2;
  mottle.position.y = 0.012;
  group.add(mottle);

  // ---- lane ----
  const laneTex = stoneTexture();
  const lane = new THREE.Mesh(
    new THREE.PlaneGeometry(124, 11.5),
    new THREE.MeshStandardMaterial({ map: laneTex, roughness: 0.82, metalness: 0.06 }),
  );
  lane.rotation.x = -Math.PI / 2;
  lane.position.y = 0.02;
  lane.receiveShadow = true;
  group.add(lane);

  for (const z of [-5.85, 5.85]) {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(124, 0.16, 0.5), new THREE.MeshStandardMaterial({
      color: 0x6d6759, roughness: 0.9,
    }));
    trim.position.set(0, 0.07, z);
    trim.castShadow = true;
    trim.receiveShadow = true;
    group.add(trim);
  }

  // ---- river (分流在河道两侧，中间为浅滩石路) ----
  const riverTex = waterTexture();
  riverTex.repeat.set(1, 4);
  const riverMat = new THREE.MeshStandardMaterial({
    map: riverTex, color: 0x6fc6e8, transparent: true, opacity: 0.78,
    roughness: 0.06, metalness: 0.55, emissive: 0x0b3448, emissiveIntensity: 1.2,
  });
  for (const side of [-1, 1]) {
    const river = new THREE.Mesh(new THREE.PlaneGeometry(9, 68), riverMat);
    river.rotation.x = -Math.PI / 2;
    river.position.set(0, 0.03, side * (5.9 + 34));
    group.add(river);
  }

  const riverGlow = new THREE.Mesh(new THREE.PlaneGeometry(10.4, 140), new THREE.MeshBasicMaterial({
    color: 0x5fd0ff, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  riverGlow.rotation.x = -Math.PI / 2;
  riverGlow.position.set(0, 0.045, 0);
  group.add(riverGlow);

  // 浅滩：横穿中路的浅水
  const ford = new THREE.Mesh(
    new THREE.PlaneGeometry(9.2, 11.4),
    new THREE.MeshStandardMaterial({
      color: 0x69c3e2, transparent: true, opacity: 0.4, roughness: 0.1,
      metalness: 0.4, emissive: 0x0e3a52, emissiveIntensity: 0.9,
    }),
  );
  ford.rotation.x = -Math.PI / 2;
  ford.position.set(0, 0.035, 0);
  group.add(ford);

  for (const z of [-5.9, 5.9]) {
    const bank = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.26, 0.7), new THREE.MeshStandardMaterial({
      color: 0x5b5d57, roughness: 0.95,
    }));
    bank.position.set(0, 0.08, z);
    bank.castShadow = true;
    group.add(bank);
  }

  const fordRockGeo = new THREE.DodecahedronGeometry(0.5, 0);
  const fordRockMat = new THREE.MeshStandardMaterial({ color: 0x6f7168, roughness: 0.9, flatShading: true });
  for (let i = 0; i < 12; i++) {
    const r = new THREE.Mesh(fordRockGeo, fordRockMat);
    r.position.set((Math.random() - 0.5) * 8, 0.1, (Math.random() - 0.5) * 10);
    r.rotation.set(Math.random(), Math.random(), Math.random());
    r.scale.set(0.6 + Math.random() * 0.7, 0.5 + Math.random() * 0.4, 0.6 + Math.random() * 0.7);
    r.castShadow = true;
    group.add(r);
  }

  // ---- torches along the lane ----
  const torchPole = new THREE.CylinderGeometry(0.07, 0.1, 1.7, 6);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x33302a, roughness: 0.9 });
  const flameGeo = new THREE.ConeGeometry(0.16, 0.42, 7);
  const flameMat = new THREE.MeshStandardMaterial({
    color: 0xffb347, emissive: 0xff8a2a, emissiveIntensity: 2.4, roughness: 0.4,
  });
  for (let x = -56; x <= 56; x += 14) {
    if (Math.abs(x) < 8) continue;
    for (const z of [-7.6, 7.6]) {
      const pole = new THREE.Mesh(torchPole, poleMat);
      pole.position.set(x, 0.85, z);
      pole.castShadow = true;
      group.add(pole);
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(x, 1.85, z);
      group.add(flame);
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), new THREE.MeshBasicMaterial({
        color: 0xffa64d, transparent: true, opacity: 0.16,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      halo.position.set(x, 1.9, z);
      group.add(halo);
    }
  }

  // ---- props (instanced) ----
  const rand = rng(1234);
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.6, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1d, roughness: 0.95 });
  const leafGeo = new THREE.ConeGeometry(1.15, 2.2, 7);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x27563a, roughness: 0.9, flatShading: true });
  const leafGeo2 = new THREE.ConeGeometry(0.85, 1.7, 7);
  const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x336b45, roughness: 0.9, flatShading: true });

  const trees = [];
  for (let i = 0; i < 64; i++) {
    let x, z;
    if (i < 40) {
      x = -82 + rand() * 164;
      z = (rand() > 0.5 ? 1 : -1) * (15 + rand() * 32);
    } else {
      x = -88 + rand() * 176;
      z = (rand() > 0.5 ? 1 : -1) * (7 + rand() * 6);
      if (Math.abs(x) < 66 && Math.abs(z) < 12) continue;
    }
    if (Math.abs(x) < 12) continue;
    if (Math.abs(x) > 52 && Math.abs(z) < 9) continue;
    trees.push([x, z, 0.8 + rand() * 0.9]);
  }

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, trees.length);
  const leaf2Inst = new THREE.InstancedMesh(leafGeo2, leafMat2, trees.length);
  trunkInst.castShadow = leafInst.castShadow = leaf2Inst.castShadow = true;
  trunkInst.receiveShadow = leafInst.receiveShadow = true;
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  trees.forEach(([x, z, s], i) => {
    const rot = rand() * Math.PI * 2;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot);
    sc.set(s, s, s);
    m4.compose(new THREE.Vector3(x, 0.8 * s, z), q, sc);
    trunkInst.setMatrixAt(i, m4);
    m4.compose(new THREE.Vector3(x, 2.0 * s, z), q, sc);
    leafInst.setMatrixAt(i, m4);
    m4.compose(new THREE.Vector3(x, 3.1 * s, z), q, sc);
    leaf2Inst.setMatrixAt(i, m4);
  });
  group.add(trunkInst, leafInst, leaf2Inst);

  // rocks along borders
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x4a4a48, roughness: 0.95, flatShading: true });
  const rocks = [];
  for (let i = 0; i < 90; i++) {
    const edge = rand();
    let x, z;
    if (edge < 0.5) {
      x = -92 + rand() * 184;
      z = (rand() > 0.5 ? 1 : -1) * (34 + rand() * 14);
    } else {
      x = (rand() > 0.5 ? 1 : -1) * (72 + rand() * 14);
      z = -62 + rand() * 124;
    }
    rocks.push([x, z, 0.6 + rand() * 1.6, rand() * Math.PI]);
  }
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
  rockInst.castShadow = rockInst.receiveShadow = true;
  rocks.forEach(([x, z, s, r], i) => {
    q.setFromAxisAngle(new THREE.Vector3(0.2, 1, 0.1).normalize(), r);
    m4.compose(new THREE.Vector3(x, s * 0.4, z), q, new THREE.Vector3(s, s * 0.85, s));
    rockInst.setMatrixAt(i, m4);
  });
  group.add(rockInst);

  // bushes near lane
  const bushGeo = new THREE.SphereGeometry(1, 8, 6);
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x2c5c36, roughness: 0.95, flatShading: true });
  const bushZones = [[-40, 10], [-40, -10], [-16, 11], [-16, -11], [16, 11], [16, -11], [40, 10], [40, -10]];
  const bushList = [];
  bushZones.forEach(([bx, bz]) => {
    for (let i = 0; i < 7; i++) {
      bushList.push([bx + (rand() - 0.5) * 5, bz + (rand() - 0.5) * 3.4, 0.55 + rand() * 0.55]);
    }
  });
  const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushList.length);
  bushInst.castShadow = bushInst.receiveShadow = true;
  bushList.forEach(([x, z, s], i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI);
    m4.compose(new THREE.Vector3(x, s * 0.5, z), q, new THREE.Vector3(s * 1.25, s * 0.8, s * 1.25));
    bushInst.setMatrixAt(i, m4);
  });
  group.add(bushInst);

  // small glowing crystals as scenery
  for (let i = 0; i < 14; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = -50 + rand() * 100;
    const z = side * (8 + rand() * 26);
    if (Math.abs(x) < 10) continue;
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.3 + rand() * 0.4, 0), new THREE.MeshStandardMaterial({
      color: 0x7fe6ff, emissive: 0x3fc8ff, emissiveIntensity: 1.6, roughness: 0.2, transparent: true, opacity: 0.9,
    }));
    crystal.position.set(x, 0.7, z);
    crystal.castShadow = true;
    group.add(crystal);
  }

  // ambient motes
  const moteCount = 260;
  const moteGeo = new THREE.BufferGeometry();
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = -80 + Math.random() * 160;
    motePos[i * 3 + 1] = 0.5 + Math.random() * 14;
    motePos[i * 3 + 2] = -60 + Math.random() * 120;
  }
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({
    color: 0xbfe9ff, size: 0.22, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false, map: null, sizeAttenuation: true,
  }));
  group.add(motes);

  const world = {
    group,
    blueBase: new THREE.Vector3(-58, 0, 0),
    redBase: new THREE.Vector3(58, 0, 0),
    blueSpawn: new THREE.Vector3(-62, 0, 2.5),
    redSpawn: new THREE.Vector3(62, 0, -2.5),
    blueTower: new THREE.Vector3(-30, 0, 0),
    redTower: new THREE.Vector3(30, 0, 0),
    blueFountain: new THREE.Vector3(-58, 0, 0),
    redFountain: new THREE.Vector3(58, 0, 0),
    laneHalfWidth: 5.7,
    bounds: { minX: -68, maxX: 68, minZ: -16, maxZ: 16 },
    update(dt, t) {
      riverTex.offset.y = (t * 0.045) % 1;
      motes.rotation.y = t * 0.005;
      const arr = moteGeo.attributes.position.array;
      for (let i = 0; i < moteCount; i++) {
        arr[i * 3 + 1] += Math.sin(t * 0.7 + i) * 0.0025;
      }
      moteGeo.attributes.position.needsUpdate = true;
      riverGlow.material.opacity = 0.1 + Math.sin(t * 1.3) * 0.03;
      blueLight.intensity = 240 + Math.sin(t * 2) * 40;
      redLight.intensity = 240 + Math.cos(t * 2) * 40;
    },
  };

  // fountain rings
  for (const [team, base] of [[0, world.blueBase], [1, world.redBase]]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(4.6, 5.2, 48), new THREE.MeshBasicMaterial({
      color: TEAM_COLOR[team], transparent: true, opacity: 0.35,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(base).setY(0.92);
    group.add(ring);
  }

  return world;
}
