import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';
import type { GraphicsQuality, LevelConfig } from './types';

export interface RoadSample {
  s: number;
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  pitch: number; // positive = uphill
  curvature: number;
  halfWidth: number;
  isBridge: boolean;
  guardLeft: boolean;
  guardRight: boolean;
  riverY: number;
  cliffSide: number; // -1 left drop, +1 right drop
}

export interface RoadObstacle {
  s: number;
  lateralOffset: number;
  radius: number;
  pos: THREE.Vector3;
}

export interface BuiltWorld {
  group: THREE.Group;
  samples: RoadSample[];
  sampleStep: number;
  totalLength: number;
  obstacles: RoadObstacle[];
  waterMeshes: THREE.Mesh[];
  skyMesh: THREE.Mesh;
  sunDirection: THREE.Vector3;
  sunFlare: THREE.Sprite;
  weatherPoints: THREE.Points | null;
  weatherMode: 'none' | 'rain' | 'snow';
  deliveryPos: THREE.Vector3;
  deliveryBeaconRing: THREE.Mesh;
  sampleAtS: (s: number) => RoadSample;
  getTerrainHeightApprox: (s: number, lateral: number) => number;
  update: (time: number, dt: number, cameraPos: THREE.Vector3, windStrength: number) => void;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function createSkyShader(timeOfDay: LevelConfig['timeOfDay'], weather: LevelConfig['weather']): {
  mesh: THREE.Mesh;
  sunDir: THREE.Vector3;
  fogColor: THREE.Color;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunColor: number;
  sunIntensity: number;
  isNight: boolean;
} {
  let topColor = new THREE.Color(0x2862a8);
  let horizonColor = new THREE.Color(0xc8dcf0);
  let bottomColor = new THREE.Color(0x6b7f8c);
  let sunColor = 0xfff3d8;
  let sunIntensity = 2.6;
  let hemiSky = 0x9ec5ef;
  let hemiGround = 0x4b4636;
  let hemiIntensity = 0.85;
  let sunDir = new THREE.Vector3(0.45, 0.52, 0.72).normalize();
  let isNight = false;
  let starStrength = 0.0;

  if (timeOfDay === 'morning') {
    topColor = new THREE.Color(0x3a6494);
    horizonColor = new THREE.Color(0xf0cba4);
    bottomColor = new THREE.Color(0x7c746c);
    sunColor = 0xffcfa0;
    sunIntensity = 2.35;
    hemiSky = 0xffd9b8;
    hemiGround = 0x49443a;
    hemiIntensity = 0.78;
    sunDir = new THREE.Vector3(0.68, 0.28, 0.68).normalize();
  } else if (timeOfDay === 'dusk') {
    topColor = new THREE.Color(0x1e2c4a);
    horizonColor = new THREE.Color(0xd97d48);
    bottomColor = new THREE.Color(0x41322e);
    sunColor = 0xff9d5c;
    sunIntensity = 1.95;
    hemiSky = 0xb57c6c;
    hemiGround = 0x2f2822;
    hemiIntensity = 0.62;
    sunDir = new THREE.Vector3(-0.7, 0.18, 0.68).normalize();
  } else if (timeOfDay === 'night') {
    topColor = new THREE.Color(0x040914);
    horizonColor = new THREE.Color(0x142238);
    bottomColor = new THREE.Color(0x0a101a);
    sunColor = 0x9fbce8;
    sunIntensity = 0.65;
    hemiSky = 0x2f4a73;
    hemiGround = 0x0f1620;
    hemiIntensity = 0.42;
    sunDir = new THREE.Vector3(-0.35, 0.6, 0.72).normalize();
    isNight = true;
    starStrength = weather === 'clear' ? 1.0 : 0.3;
  }

  // Overcast weather tints
  if (weather === 'rain') {
    topColor.lerp(new THREE.Color(0x28323b), 0.65);
    horizonColor.lerp(new THREE.Color(0x55626e), 0.7);
    sunIntensity *= 0.45;
    hemiIntensity *= 0.85;
  } else if (weather === 'fog') {
    topColor.lerp(new THREE.Color(0x8899a8), 0.55);
    horizonColor.lerp(new THREE.Color(0xb6c3cf), 0.65);
    sunIntensity *= 0.6;
  } else if (weather === 'snow' || weather === 'blizzard') {
    topColor.lerp(new THREE.Color(0x4c5d6e), isNight ? 0.4 : 0.68);
    horizonColor.lerp(new THREE.Color(isNight ? 0x2c3c4f : 0xc6d2dc), 0.75);
    sunIntensity *= weather === 'blizzard' ? 0.4 : 0.62;
  }

  const skyGeo = new THREE.SphereGeometry(2600, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: topColor },
      horizonColor: { value: horizonColor },
      bottomColor: { value: bottomColor },
      sunDir: { value: sunDir.clone() },
      sunGlowColor: { value: new THREE.Color(sunColor) },
      starStrength: { value: starStrength },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      uniform vec3 sunDir;
      uniform vec3 sunGlowColor;
      uniform float starStrength;
      varying vec3 vWorldDir;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = d.y;
        vec3 col;
        if (h >= 0.0) {
          col = mix(horizonColor, topColor, pow(h, 0.58));
        } else {
          col = mix(horizonColor, bottomColor, pow(-h, 0.45));
        }
        float sunAmt = max(dot(d, normalize(sunDir)), 0.0);
        col += sunGlowColor * pow(sunAmt, 12.0) * 0.25;
        col += sunGlowColor * smoothstep(0.996, 0.9992, sunAmt) * 1.1;

        if (starStrength > 0.01 && h > 0.05) {
          vec3 grid = floor(d * 210.0);
          float s = hash(grid);
          if (s > 0.9965) {
            col += vec3(0.9, 0.95, 1.0) * starStrength * smoothstep(0.05, 0.35, h) * 0.9;
          }
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(skyGeo, skyMat);
  return {
    mesh,
    sunDir,
    fogColor: horizonColor.clone(),
    hemiSky,
    hemiGround,
    hemiIntensity,
    sunColor,
    sunIntensity,
    isNight,
  };
}

function addPineForest(
  group: THREE.Group,
  samples: RoadSample[],
  isSnow: boolean,
  rand: () => number,
  quality: GraphicsQuality,
  disposables: { geos: THREE.BufferGeometry[]; mats: THREE.Material[] },
): void {
  const spacing = quality === 'low' ? 18 : quality === 'medium' ? 12 : quality === 'high' ? 8.5 : 7;
  const placements: { pos: THREE.Vector3; scale: number; rotY: number; tint: THREE.Color }[] = [];

  for (let i = 0; i < samples.length; i += Math.max(1, Math.round(spacing / 4))) {
    const smp = samples[i];
    if (smp.isBridge) continue;

    for (const side of [-1, 1]) {
      const treesHere = side === -smp.cliffSide ? 2 : 1;
      for (let t = 0; t < treesHere; t++) {
        if (rand() < 0.28) continue;
        const dist = smp.halfWidth + 4.8 + rand() * 58;
        const isCliff = side === smp.cliffSide;
        const localY = isCliff
          ? -Math.pow(dist - smp.halfWidth, 1.18) * 0.42 + (rand() - 0.5) * 1.5
          : Math.pow(dist - smp.halfWidth, 1.08) * 0.36 + (rand() - 0.5) * 2.0;

        // Avoid trees floating in deep cliff chasm
        if (isCliff && localY < -28) continue;

        const p = smp.pos
          .clone()
          .addScaledVector(smp.right, side * dist)
          .addScaledVector(smp.tangent, (rand() - 0.5) * 6);
        p.y = smp.pos.y + localY - 0.4;

        const scale = 0.78 + rand() * 0.62;
        const shade = 0.8 + rand() * 0.36;
        const tint = isSnow
          ? new THREE.Color(0.58 * shade, 0.72 * shade, 0.66 * shade)
          : new THREE.Color(0.22 * shade, 0.42 * shade, 0.24 * shade);

        placements.push({ pos: p, scale, rotY: rand() * Math.PI * 2, tint });
      }
    }
  }

  const maxTrees = quality === 'low' ? 600 : quality === 'medium' ? 1100 : quality === 'high' ? 1650 : 2200;
  const count = Math.min(placements.length, maxTrees);
  if (count === 0) return;

  // Composite pine tree: trunk + 3 stacked needle tiers (3 InstancedMeshes = super low draw calls!)
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.36, 3.6, 6);
  trunkGeo.translate(0, 1.8, 0);
  const cone1Geo = new THREE.ConeGeometry(2.6, 4.6, 7);
  cone1Geo.translate(0, 4.3, 0);
  const cone2Geo = new THREE.ConeGeometry(2.0, 4.0, 7);
  cone2Geo.translate(0, 6.5, 0);
  const cone3Geo = new THREE.ConeGeometry(1.3, 3.5, 7);
  cone3Geo.translate(0, 8.6, 0);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x453121, roughness: 0.94, metalness: 0.0 });
  const leafMat = new THREE.MeshStandardMaterial({
    color: isSnow ? 0x9bb2ad : 0xffffff,
    roughness: 0.86,
    metalness: 0.02,
  });

  disposables.geos.push(trunkGeo, cone1Geo, cone2Geo, cone3Geo);
  disposables.mats.push(trunkMat, leafMat);

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const c1 = new THREE.InstancedMesh(cone1Geo, leafMat, count);
  const c2 = new THREE.InstancedMesh(cone2Geo, leafMat, count);
  const c3 = new THREE.InstancedMesh(cone3Geo, leafMat, count);

  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const item = placements[i];
    dummy.position.copy(item.pos);
    dummy.rotation.set(0, item.rotY, 0);
    dummy.scale.setScalar(item.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    c1.setMatrixAt(i, dummy.matrix);
    c2.setMatrixAt(i, dummy.matrix);
    c3.setMatrixAt(i, dummy.matrix);

    c1.setColorAt(i, item.tint);
    c2.setColorAt(i, item.tint);
    const tipColor = isSnow ? new THREE.Color(0xcbd8e0) : item.tint;
    c3.setColorAt(i, tipColor);
  }

  [trunks, c1, c2, c3].forEach((m) => {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    m.castShadow = quality !== 'low';
    m.receiveShadow = true;
    group.add(m);
  });
}

function buildGantryArch(
  group: THREE.Group,
  pos: THREE.Vector3,
  tangent: THREE.Vector3,
  right: THREE.Vector3,
  halfWidth: number,
  isDelivery: boolean,
  textures: ProceduralTextureSet,
  disposables: { geos: THREE.BufferGeometry[]; mats: THREE.Material[] },
): THREE.Mesh {
  const arch = new THREE.Group();
  arch.position.copy(pos);
  const yaw = Math.atan2(tangent.x, tangent.z);
  arch.rotation.y = yaw;

  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.woodDeckAlbedo,
    roughness: 0.88,
    color: 0x8f6b47,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: isDelivery ? 0xe68a2e : 0x3b4852,
    roughness: 0.45,
    metalness: 0.55,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: isDelivery ? 0xffb347 : 0x67e8f9,
    emissive: isDelivery ? 0xff9426 : 0x22d3ee,
    emissiveIntensity: 1.9,
    roughness: 0.2,
  });

  disposables.mats.push(woodMat, steelMat, glowMat);

  const postGeo = new THREE.BoxGeometry(0.6, 8.2, 0.6);
  const beamGeo = new THREE.BoxGeometry(halfWidth * 2 + 2.4, 1.05, 0.75);
  const lampGeo = new THREE.BoxGeometry(0.95, 0.28, 0.35);
  const pileLogGeo = new THREE.CylinderGeometry(0.32, 0.34, 6.2, 10);
  pileLogGeo.rotateZ(Math.PI / 2);

  disposables.geos.push(postGeo, beamGeo, lampGeo, pileLogGeo);

  const pL = new THREE.Mesh(postGeo, woodMat);
  pL.position.set(halfWidth + 0.8, 4.1, 0);
  pL.castShadow = true;
  const pR = pL.clone();
  pR.position.x = -(halfWidth + 0.8);
  arch.add(pL, pR);

  const beam = new THREE.Mesh(beamGeo, steelMat);
  beam.position.set(0, 8.2, 0);
  beam.castShadow = true;
  arch.add(beam);

  for (const lx of [-halfWidth * 0.55, 0, halfWidth * 0.55]) {
    const lamp = new THREE.Mesh(lampGeo, glowMat);
    lamp.position.set(lx, 7.62, 0);
    arch.add(lamp);
  }

  // Stacked timber log piles beside sawmill/yard
  const logMat = new THREE.MeshStandardMaterial({
    map: textures.barkAlbedo,
    roughness: 0.92,
  });
  disposables.mats.push(logMat);
  for (const side of [-1, 1]) {
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3 - row; col++) {
        const lg = new THREE.Mesh(pileLogGeo, logMat);
        lg.position.set(
          side * (halfWidth + 4.4),
          0.32 + row * 0.58,
          (col - (2 - row) * 0.5) * 0.72,
        );
        lg.castShadow = true;
        arch.add(lg);
      }
    }
  }

  // Glowing ground delivery zone ring
  const ringGeo = new THREE.RingGeometry(halfWidth * 0.62, halfWidth * 0.78, 36);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: isDelivery ? 0xffb347 : 0x67e8f9,
    transparent: true,
    opacity: isDelivery ? 0.8 : 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  disposables.geos.push(ringGeo);
  disposables.mats.push(ringMat);
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.set(0, 0.09, isDelivery ? 0 : 0);
  arch.add(ring);

  // Delivery zone floodlight
  if (isDelivery) {
    const dl = new THREE.PointLight(0xffb554, 45, 38, 1.5);
    dl.position.set(0, 6.8, 0);
    arch.add(dl);
    // Floating vertical beacon pillar so delivery point is clear even in fog/night!
    const pillarGeo = new THREE.CylinderGeometry(1.1, 2.2, 34, 16, 1, true);
    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0xffa63a,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    disposables.geos.push(pillarGeo);
    disposables.mats.push(pillarMat);
    const pillar = new THREE.Mesh(pillarGeo, pillarMat);
    pillar.position.set(0, 17, 0);
    arch.add(pillar);
  }

  // Ground reference flush check using right vector (avoid unused lint warning)
  void right;
  group.add(arch);
  return ring;
}

export function buildShowcaseWorld(
  textures: ProceduralTextureSet,
  quality: GraphicsQuality,
): {
  group: THREE.Group;
  skyInfo: ReturnType<typeof createSkyShader>;
  sunFlare: THREE.Sprite;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const skyInfo = createSkyShader('morning', 'clear');
  group.add(skyInfo.mesh);

  // Sun flare sprite
  const flareMat = new THREE.SpriteMaterial({
    map: textures.lensFlare,
    color: 0xffdfa8,
    transparent: true,
    opacity: 0.65,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  mats.push(flareMat);
  const sunFlare = new THREE.Sprite(flareMat);
  sunFlare.scale.set(160, 160, 1);
  sunFlare.position.copy(skyInfo.sunDir).multiplyScalar(850);
  group.add(sunFlare);

  // Scenic mountain overlook platform where the truck rotates
  const deckGeo = new THREE.CylinderGeometry(11.5, 13.0, 2.2, 32);
  deckGeo.translate(0, -1.1, 0);
  const deckMat = new THREE.MeshStandardMaterial({
    map: textures.roadAlbedo,
    bumpMap: textures.roadBump,
    bumpScale: 0.04,
    roughness: 0.86,
  });
  geos.push(deckGeo);
  mats.push(deckMat);
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.receiveShadow = true;
  group.add(deck);

  // Sweeping alpine terrain valley around overlook
  const terrainGeo = new THREE.PlaneGeometry(520, 520, 72, 72);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const dist = Math.hypot(x, z);
    let y = -1.6;
    if (dist > 14) {
      const ridge =
        Math.sin(x * 0.024) * Math.cos(z * 0.022) * 28 +
        Math.sin(x * 0.06 + z * 0.04) * 10 +
        Math.max(0, dist - 55) * 0.24;
      y = -2.2 + Math.max(-22, ridge * Math.min(1, (dist - 14) / 40));
    }
    posAttr.setY(i, y);

    const snowMix = THREE.MathUtils.clamp((y - 24) / 18, 0, 1);
    const rockMix = THREE.MathUtils.clamp((y - 6) / 14, 0, 1);
    const c = new THREE.Color(0x2d4227)
      .lerp(new THREE.Color(0x5a5d60), rockMix * 0.65)
      .lerp(new THREE.Color(0xcfd8e0), snowMix * 0.88);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
  });
  geos.push(terrainGeo);
  mats.push(terrainMat);
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  group.add(terrain);

  // Timber guardrail posts around overlook rim
  const railPostGeo = new THREE.BoxGeometry(0.24, 1.05, 0.24);
  const railMat = new THREE.MeshStandardMaterial({ map: textures.woodDeckAlbedo, roughness: 0.88 });
  geos.push(railPostGeo);
  mats.push(railMat);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const p = new THREE.Mesh(railPostGeo, railMat);
    p.position.set(Math.cos(a) * 11.1, 0.48, Math.sin(a) * 11.1);
    p.castShadow = true;
    group.add(p);
  }

  // Ring of pine trees framing background mountains
  const rand = seededRand(888);
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.36, 3.6, 6);
  trunkGeo.translate(0, 1.8, 0);
  const coneGeo = new THREE.ConeGeometry(2.5, 6.8, 7);
  coneGeo.translate(0, 5.2, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x453121, roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
  geos.push(trunkGeo, coneGeo);
  mats.push(trunkMat, leafMat);
  const treeCount = quality === 'low' ? 75 : 150;
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const cones = new THREE.InstancedMesh(coneGeo, leafMat, treeCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < treeCount; i++) {
    const a = rand() * Math.PI * 2;
    const d = 19 + rand() * 72;
    const tx = Math.cos(a) * d;
    const tz = Math.sin(a) * d;
    const ty =
      Math.sin(tx * 0.024) * Math.cos(tz * 0.022) * 28 +
      Math.sin(tx * 0.06 + tz * 0.04) * 10 +
      Math.max(0, d - 55) * 0.24 -
      2.6;
    dummy.position.set(tx, Math.max(-18, ty), tz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.setScalar(0.85 + rand() * 0.75);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    cones.setMatrixAt(i, dummy.matrix);
    const s = 0.75 + rand() * 0.45;
    cones.setColorAt(i, new THREE.Color(0.2 * s, 0.36 * s, 0.21 * s));
  }
  trunks.instanceMatrix.needsUpdate = true;
  cones.instanceMatrix.needsUpdate = true;
  if (cones.instanceColor) cones.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  cones.computeBoundingSphere();
  group.add(trunks, cones);

  // Stacked decorative log pile beside overlook
  const logGeo = new THREE.CylinderGeometry(0.32, 0.34, 5.2, 10);
  logGeo.rotateZ(Math.PI / 2);
  const logMat = new THREE.MeshStandardMaterial({ map: textures.barkAlbedo, roughness: 0.92 });
  geos.push(logGeo);
  mats.push(logMat);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3 - r; c++) {
      const m = new THREE.Mesh(logGeo, logMat);
      m.position.set(-6.5, 0.32 + r * 0.56, -6.2 + (c - (1 - r) * 0.5) * 0.7);
      m.rotation.y = 0.5;
      m.castShadow = true;
      group.add(m);
    }
  }

  return {
    group,
    skyInfo,
    sunFlare,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      skyInfo.mesh.geometry.dispose();
      (skyInfo.mesh.material as THREE.Material).dispose();
    },
  };
}

export function buildLevelWorld(
  level: LevelConfig,
  textures: ProceduralTextureSet,
  quality: GraphicsQuality,
): { world: BuiltWorld; skyInfo: ReturnType<typeof createSkyShader> } {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const rand = seededRand(level.seed);

  const skyInfo = createSkyShader(level.timeOfDay, level.weather);
  group.add(skyInfo.mesh);

  // Sun / moon lens flare sprite
  const flareMat = new THREE.SpriteMaterial({
    map: textures.lensFlare,
    color: skyInfo.isNight ? 0x99bce8 : 0xffe2ad,
    transparent: true,
    opacity: skyInfo.isNight ? 0.28 : level.weather === 'clear' ? 0.72 : 0.2,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  mats.push(flareMat);
  const sunFlare = new THREE.Sprite(flareMat);
  sunFlare.scale.set(170, 170, 1);
  group.add(sunFlare);

  // 1. Generate smooth deterministic mountain road spline samples
  const sampleStep = 4;
  const totalLength = level.lengthMeters;
  const numSamples = Math.floor(totalLength / sampleStep) + 1;
  const samples: RoadSample[] = [];

  // Plan bridge spans cleanly spaced along the route
  const bridgeRanges: [number, number][] = [];
  if (level.bridgeCount > 0) {
    const gap = totalLength / (level.bridgeCount + 1);
    for (let b = 0; b < level.bridgeCount; b++) {
      const center = gap * (b + 1);
      const halfSpan = 26 + rand() * 14;
      bridgeRanges.push([center - halfSpan, center + halfSpan]);
    }
  }

  let heading = 0;
  let curX = 0;
  let curY = 12;
  let curZ = 0;
  const phase1 = rand() * Math.PI * 2;
  const phase2 = rand() * Math.PI * 2;
  const cliffSide = rand() > 0.5 ? 1 : -1;

  for (let i = 0; i < numSamples; i++) {
    const s = i * sampleStep;
    const u = s / totalLength;
    // Gentle straight launch & finish zones so sawmill & delivery yard sit flat
    const ease = Math.min(1, s / 42) * Math.min(1, (totalLength - s) / 48);

    const turnWave =
      Math.sin(s * level.turnFrequency + phase1) * 0.68 +
      Math.sin(s * level.turnFrequency * 2.15 + phase2) * 0.32;
    const curvature = turnWave * level.turnStrength * 0.0155 * ease;

    heading += curvature * sampleStep;
    // Keep overall heading sweeping forward without self-intersection
    heading = THREE.MathUtils.clamp(heading, -1.18, 1.18);

    const isBridge = bridgeRanges.some(([a, b]) => s >= a && s <= b);
    const slopeWave = Math.sin(s * 0.0052 + phase2) * 0.6 + 0.4 * Math.sin(u * Math.PI * 2.4);
    const rawSlope = isBridge ? 0 : slopeWave * level.maxSlope * ease;

    const dirX = Math.sin(heading);
    const dirZ = Math.cos(heading);
    const tangent = new THREE.Vector3(dirX, rawSlope, dirZ).normalize();
    const right = new THREE.Vector3(-Math.cos(heading), 0, Math.sin(heading)).normalize();

    const cliffGapRoll = Math.sin(s * 0.025 + phase1);
    const guardLeft = isBridge || (cliffSide === -1 ? cliffGapRoll > -0.3 + level.cliffRisk * 0.95 : true);
    const guardRight = isBridge || (cliffSide === 1 ? cliffGapRoll > -0.3 + level.cliffRisk * 0.95 : true);

    samples.push({
      s,
      pos: new THREE.Vector3(curX, curY, curZ),
      tangent,
      right,
      pitch: Math.asin(THREE.MathUtils.clamp(tangent.y, -0.5, 0.5)),
      curvature,
      halfWidth: level.roadWidth * 0.5,
      isBridge,
      guardLeft,
      guardRight,
      riverY: curY - 12.5,
      cliffSide,
    });

    curX += tangent.x * sampleStep;
    curY += tangent.y * sampleStep;
    curZ += tangent.z * sampleStep;
  }

  // 2. Build continuous Road Ribbon geometry
  const roadVerts: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];

  for (let i = 0; i < samples.length; i++) {
    const smp = samples[i];
    const pL = smp.pos.clone().addScaledVector(smp.right, -smp.halfWidth);
    const pR = smp.pos.clone().addScaledVector(smp.right, smp.halfWidth);
    roadVerts.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z);
    roadUvs.push(0, smp.s / 11, 1, smp.s / 11);
    if (i < samples.length - 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      roadIndices.push(a, b, c, b, d, c);
    }
  }
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadVerts, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIndices);
  roadGeo.computeVertexNormals();

  const isSnow = level.weather === 'snow' || level.weather === 'blizzard';
  const isWet = level.weather === 'rain';
  const roadTex = isSnow ? textures.roadSnowAlbedo : isWet ? textures.roadWetAlbedo : textures.roadAlbedo;
  const roadMat = new THREE.MeshStandardMaterial({
    map: roadTex,
    bumpMap: textures.roadBump,
    bumpScale: 0.045,
    roughness: isWet ? 0.28 : isSnow ? 0.72 : 0.84,
    metalness: isWet ? 0.18 : 0.04,
  });
  geos.push(roadGeo);
  mats.push(roadMat);
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // 3. Flanking Mountain Terrain Ribbon stitched seamlessly to road shoulders
  const tVerts: number[] = [];
  const tCols: number[] = [];
  const tUvs: number[] = [];
  const tIndices: number[] = [];
  const latOffsets = [-125, -62, -26, -11, 0];
  const rightLatOffsets = [0, 11, 26, 62, 125];
  const profileCols = latOffsets.length + rightLatOffsets.length;

  for (let i = 0; i < samples.length; i++) {
    const smp = samples[i];
    const buildSide = (offsets: number[], side: number) => {
      for (const rawOff of offsets) {
        const dist = Math.abs(rawOff);
        const signed = side * (smp.halfWidth + dist);
        const isCliff = side === smp.cliffSide;
        let dy = -0.18;
        if (smp.isBridge) {
          // Carve deep canyon beneath bridges so river flows naturally!
          dy = -14.5 - Math.max(0, dist - 22) * (isCliff ? 0.18 : -0.25);
        } else if (dist > 0.5) {
          const ridgeNoise =
            Math.sin(smp.s * 0.032 + dist * 0.08) * 3.8 +
            Math.cos(smp.s * 0.07 - dist * 0.04) * 2.1;
          if (isCliff) {
            dy = -Math.pow(dist, 1.15) * 0.48 - 0.6 + ridgeNoise * 0.55;
          } else {
            dy = Math.pow(dist, 1.1) * 0.44 - 0.35 + ridgeNoise * 0.9;
          }
        }
        const wp = smp.pos.clone().addScaledVector(smp.right, signed);
        wp.y = smp.pos.y + dy;
        tVerts.push(wp.x, wp.y, wp.z);
        tUvs.push(signed / 20, smp.s / 20);

        const c = new THREE.Color();
        if (isSnow) {
          const rock = THREE.MathUtils.clamp((Math.abs(dy) - 8) / 28, 0, 1);
          c.setHex(0xd4dde5).lerp(new THREE.Color(0x636b73), rock * 0.55);
        } else if (isCliff && dist > 3) {
          c.setHex(0x4c4c47).lerp(new THREE.Color(0x3a4931), Math.max(0, 1 - dist / 30));
        } else if (dist > 28) {
          c.setHex(0x3b4d32).lerp(new THREE.Color(0x5c5b55), Math.min(1, (dist - 28) / 70));
        } else {
          c.setHex(0x4b4636).lerp(new THREE.Color(0x3b4d32), Math.min(1, dist / 14));
        }
        tCols.push(c.r, c.g, c.b);
      }
    };

    buildSide(latOffsets, -1);
    buildSide(rightLatOffsets, 1);

    if (i < samples.length - 1) {
      for (let col = 0; col < profileCols - 1; col++) {
        // Leave exact road strip gap open between col 4 and col 5
        if (col === latOffsets.length - 1) continue;
        const a = i * profileCols + col;
        const b = a + 1;
        const c = a + profileCols;
        const d = c + 1;
        tIndices.push(a, b, c, b, d, c);
      }
    }
  }

  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(tVerts, 3));
  terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(tCols, 3));
  terrainGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tUvs, 2));
  terrainGeo.setIndex(tIndices);
  terrainGeo.computeVertexNormals();
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  geos.push(terrainGeo);
  mats.push(terrainMat);
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 4. Bridges & Rivers across canyon spans
  const waterMeshes: THREE.Mesh[] = [];
  const timberMat = new THREE.MeshStandardMaterial({
    map: textures.woodDeckAlbedo,
    roughness: 0.85,
    color: 0x7d5a3b,
  });
  const bridgeSteelMat = new THREE.MeshStandardMaterial({
    color: 0x3b4248,
    roughness: 0.52,
    metalness: 0.72,
  });
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: skyInfo.isNight ? 0x10283f : isSnow ? 0x2f5a75 : 0x1f6282,
    roughness: 0.14,
    metalness: 0.15,
    bumpMap: textures.waterRipple,
    bumpScale: 0.18,
    transparent: true,
    opacity: 0.86,
  });
  mats.push(timberMat, bridgeSteelMat, waterMat);

  const pierGeo = new THREE.BoxGeometry(0.95, 16, 0.95);
  const bridgeRailGeo = new THREE.BoxGeometry(0.32, 1.15, sampleStep + 0.1);
  const waterGeo = new THREE.PlaneGeometry(240, 88);
  waterGeo.rotateX(-Math.PI / 2);
  geos.push(pierGeo, bridgeRailGeo, waterGeo);

  for (const [bStart, bEnd] of bridgeRanges) {
    const midS = (bStart + bEnd) * 0.5;
    const midIdx = Math.min(samples.length - 1, Math.max(0, Math.round(midS / sampleStep)));
    const midSmp = samples[midIdx];

    // River plane crossing under the bridge canyon
    const wMesh = new THREE.Mesh(waterGeo, waterMat);
    wMesh.position.set(midSmp.pos.x, midSmp.riverY, midSmp.pos.z);
    wMesh.rotation.y = Math.atan2(midSmp.tangent.x, midSmp.tangent.z);
    group.add(wMesh);
    waterMeshes.push(wMesh);

    // Bridge piers & timber deck side rails
    for (let s = bStart; s <= bEnd; s += sampleStep) {
      const idx = Math.min(samples.length - 1, Math.max(0, Math.round(s / sampleStep)));
      const smp = samples[idx];
      const yaw = Math.atan2(smp.tangent.x, smp.tangent.z);

      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(bridgeRailGeo, bridgeSteelMat);
        rail.position.copy(smp.pos).addScaledVector(smp.right, side * (smp.halfWidth + 0.16));
        rail.position.y += 0.62;
        rail.rotation.y = yaw;
        rail.castShadow = true;
        group.add(rail);
      }

      if (Math.round(s) % 12 < sampleStep) {
        for (const side of [-1, 1]) {
          const pier = new THREE.Mesh(pierGeo, timberMat);
          pier.position.copy(smp.pos).addScaledVector(smp.right, side * (smp.halfWidth - 0.5));
          pier.position.y -= 8.0;
          group.add(pier);
        }
      }
    }
  }

  // 5. Highway Guardrails along outer mountain curves (InstancedMesh)
  const postPositions: THREE.Matrix4[] = [];
  const railPositions: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (let i = 1; i < samples.length - 1; i++) {
    const smp = samples[i];
    if (smp.isBridge) continue;
    const yaw = Math.atan2(smp.tangent.x, smp.tangent.z);

    const addGuard = (side: number) => {
      const p = smp.pos.clone().addScaledVector(smp.right, side * (smp.halfWidth + 0.15));
      dummy.position.set(p.x, p.y + 0.48, p.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postPositions.push(dummy.matrix.clone());

      dummy.position.set(p.x, p.y + 0.68, p.z);
      dummy.rotation.set(-smp.pitch, yaw, 0);
      dummy.updateMatrix();
      railPositions.push(dummy.matrix.clone());
    };

    if (smp.guardLeft && smp.cliffSide === -1) addGuard(-1);
    if (smp.guardRight && smp.cliffSide === 1) addGuard(1);
    // Light reflectors on uphill shoulder every few segments
    if (i % 4 === 0 && smp.cliffSide === 1 && smp.guardLeft) addGuard(-1);
    if (i % 4 === 0 && smp.cliffSide === -1 && smp.guardRight) addGuard(1);
  }

  if (postPositions.length > 0) {
    const gpGeo = new THREE.BoxGeometry(0.14, 0.96, 0.14);
    const grGeo = new THREE.BoxGeometry(0.1, 0.28, sampleStep + 0.25);
    const guardMat = new THREE.MeshStandardMaterial({
      color: 0xb9c2c9,
      metalness: 0.72,
      roughness: 0.42,
    });
    geos.push(gpGeo, grGeo);
    mats.push(guardMat);

    const posts = new THREE.InstancedMesh(gpGeo, guardMat, postPositions.length);
    const rails = new THREE.InstancedMesh(grGeo, guardMat, railPositions.length);
    postPositions.forEach((m, idx) => posts.setMatrixAt(idx, m));
    railPositions.forEach((m, idx) => rails.setMatrixAt(idx, m));
    posts.instanceMatrix.needsUpdate = true;
    rails.instanceMatrix.needsUpdate = true;
    posts.computeBoundingSphere();
    rails.computeBoundingSphere();
    group.add(posts, rails);
  }

  // 6. Pine Forests via InstancedMesh
  addPineForest(group, samples, isSnow, rand, quality, { geos, mats });

  // 7. Roadside Boulders & On-Road Hazard Rocks
  const obstacles: RoadObstacle[] = [];
  const rockGeo = new THREE.DodecahedronGeometry(1.0, 1);
  const rockMat = new THREE.MeshStandardMaterial({
    map: textures.rockAlbedo,
    bumpMap: textures.rockBump,
    bumpScale: 0.08,
    roughness: 0.92,
    color: isSnow ? 0x9aa4ad : 0x7b7d7c,
  });
  geos.push(rockGeo);
  mats.push(rockMat);

  const scenicRockMatrices: THREE.Matrix4[] = [];
  for (let i = 10; i < samples.length - 12; i++) {
    const smp = samples[i];
    if (smp.isBridge) continue;

    // Scenic boulders on uphill mountain shoulder
    if (rand() < 0.28) {
      const dist = smp.halfWidth + 2.2 + rand() * 8;
      const p = smp.pos.clone().addScaledVector(smp.right, -smp.cliffSide * dist);
      p.y += Math.pow(dist - smp.halfWidth, 1.05) * 0.34 - 0.1;
      dummy.position.copy(p);
      dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      dummy.scale.set(1.1 + rand() * 2.1, 0.7 + rand() * 1.4, 1.1 + rand() * 1.9);
      dummy.updateMatrix();
      scenicRockMatrices.push(dummy.matrix.clone());
    }

    // Drivable-around on-road rockfall obstacle hazards
    if (level.boulderDensity > 0 && rand() < level.boulderDensity * 0.022) {
      const side = rand() > 0.5 ? 1 : -1;
      const lat = side * (smp.halfWidth * (0.36 + rand() * 0.28));
      const radius = 0.62 + rand() * 0.36;
      const p = smp.pos.clone().addScaledVector(smp.right, lat);
      p.y += radius * 0.42;
      const rock = new THREE.Mesh(rockGeo, rockMat);
      rock.position.copy(p);
      rock.scale.set(radius * 1.15, radius * 0.85, radius);
      rock.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      rock.castShadow = true;
      rock.receiveShadow = true;
      group.add(rock);

      obstacles.push({
        s: smp.s,
        lateralOffset: lat,
        radius: radius * 0.92,
        pos: p.clone(),
      });
    }
  }

  if (scenicRockMatrices.length > 0) {
    const instRocks = new THREE.InstancedMesh(rockGeo, rockMat, scenicRockMatrices.length);
    scenicRockMatrices.forEach((m, i) => instRocks.setMatrixAt(i, m));
    instRocks.instanceMatrix.needsUpdate = true;
    instRocks.computeBoundingSphere();
    instRocks.receiveShadow = true;
    group.add(instRocks);
  }

  // 8. Distant Alpine Mountain Peaks framing the horizon
  const peakGeo = new THREE.ConeGeometry(160, 240, 7);
  const peakMat = new THREE.MeshStandardMaterial({
    color: isSnow ? 0xb5c2cd : 0x566470,
    roughness: 0.96,
    metalness: 0.0,
    flatShading: true,
  });
  geos.push(peakGeo);
  mats.push(peakMat);
  const peakCount = 24;
  const peaks = new THREE.InstancedMesh(peakGeo, peakMat, peakCount);
  const midWorld = samples[Math.floor(samples.length * 0.5)].pos;
  for (let i = 0; i < peakCount; i++) {
    const a = (i / peakCount) * Math.PI * 2;
    const rad = Math.max(700, totalLength * 0.58) + rand() * 480;
    const px = midWorld.x + Math.cos(a) * rad;
    const pz = midWorld.z + Math.sin(a) * rad;
    const sc = 0.85 + rand() * 1.45;
    dummy.position.set(px, midWorld.y + 42 * sc - 40, pz);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    dummy.scale.set(sc * 1.4, sc, sc * 1.3);
    dummy.updateMatrix();
    peaks.setMatrixAt(i, dummy.matrix);
  }
  peaks.instanceMatrix.needsUpdate = true;
  peaks.computeBoundingSphere();
  group.add(peaks);

  // 9. Start Sawmill Gate & Delivery Timber Yard Archway
  const startSmp = samples[0];
  buildGantryArch(group, startSmp.pos, startSmp.tangent, startSmp.right, startSmp.halfWidth, false, textures, {
    geos,
    mats,
  });

  const endSmp = samples[samples.length - 1];
  const deliveryBeaconRing = buildGantryArch(
    group,
    endSmp.pos,
    endSmp.tangent,
    endSmp.right,
    endSmp.halfWidth,
    true,
    textures,
    { geos, mats },
  );

  // 10. Dynamic Weather Particles (rain streaks or snowflakes orbiting camera)
  let weatherPoints: THREE.Points | null = null;
  let weatherMode: 'none' | 'rain' | 'snow' = 'none';
  if (level.weather === 'rain' || level.weather === 'snow' || level.weather === 'blizzard') {
    weatherMode = level.weather === 'rain' ? 'rain' : 'snow';
    const baseCount = weatherMode === 'rain' ? 950 : level.weather === 'blizzard' ? 1300 : 750;
    const mult = quality === 'low' ? 0.45 : quality === 'medium' ? 0.72 : 1.0;
    const pCount = Math.floor(baseCount * mult);
    const pArr = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      pArr[i * 3] = (rand() - 0.5) * 68;
      pArr[i * 3 + 1] = (rand() - 0.5) * 34;
      pArr[i * 3 + 2] = (rand() - 0.5) * 68;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
    const pMat = new THREE.PointsMaterial({
      color: weatherMode === 'rain' ? 0xbad3eb : 0xf2f7fc,
      map: textures.softCircle,
      size: weatherMode === 'rain' ? 0.24 : 0.42,
      transparent: true,
      opacity: weatherMode === 'rain' ? 0.58 : 0.85,
      depthWrite: false,
    });
    geos.push(pGeo);
    mats.push(pMat);
    weatherPoints = new THREE.Points(pGeo, pMat);
    weatherPoints.frustumCulled = false;
    group.add(weatherPoints);
  }

  // Helper lookup
  const sampleAtS = (s: number): RoadSample => {
    const clamped = THREE.MathUtils.clamp(s, 0, totalLength);
    const f = clamped / sampleStep;
    const i0 = Math.min(samples.length - 1, Math.floor(f));
    const i1 = Math.min(samples.length - 1, i0 + 1);
    const t = f - i0;
    const a = samples[i0];
    const b = samples[i1];
    return {
      s: clamped,
      pos: new THREE.Vector3().lerpVectors(a.pos, b.pos, t),
      tangent: new THREE.Vector3().lerpVectors(a.tangent, b.tangent, t).normalize(),
      right: new THREE.Vector3().lerpVectors(a.right, b.right, t).normalize(),
      pitch: THREE.MathUtils.lerp(a.pitch, b.pitch, t),
      curvature: THREE.MathUtils.lerp(a.curvature, b.curvature, t),
      halfWidth: THREE.MathUtils.lerp(a.halfWidth, b.halfWidth, t),
      isBridge: a.isBridge || b.isBridge,
      guardLeft: a.guardLeft && b.guardLeft,
      guardRight: a.guardRight && b.guardRight,
      riverY: THREE.MathUtils.lerp(a.riverY, b.riverY, t),
      cliffSide: a.cliffSide,
    };
  };

  const getTerrainHeightApprox = (s: number, lateral: number): number => {
    const smp = sampleAtS(s);
    const absLat = Math.abs(lateral);
    if (absLat <= smp.halfWidth + 0.5) return smp.pos.y;
    if (smp.isBridge) return smp.riverY;
    const dist = absLat - smp.halfWidth;
    const isCliff = Math.sign(lateral) === smp.cliffSide;
    return isCliff
      ? smp.pos.y - Math.pow(dist, 1.15) * 0.48 - 0.6
      : smp.pos.y + Math.pow(dist, 1.1) * 0.44 - 0.35;
  };

  const update = (time: number, dt: number, cameraPos: THREE.Vector3, windStrength: number) => {
    // Animate river ripple texture flow
    textures.waterRipple.offset.x = (time * 0.14) % 1;
    textures.waterRipple.offset.y = (time * 0.04) % 1;

    // Gentle delivery ring pulse (scale & opacity)
    const pulse = 1 + Math.sin(time * 3.0) * 0.08;
    deliveryBeaconRing.scale.set(pulse, 1, pulse);

    // Keep sun flare anchored relative to camera
    sunFlare.position.copy(cameraPos).addScaledVector(skyInfo.sunDir, 820);

    // Keep weather volume wrapped around active camera
    if (weatherPoints) {
      const attr = weatherPoints.geometry.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const fallSpeed = weatherMode === 'rain' ? 28 : 4.2 + windStrength * 3.5;
      const driftX = (weatherMode === 'rain' ? 2.5 : 5.5 + windStrength * 9.0) * dt;
      for (let i = 0; i < attr.count; i++) {
        let px = arr[i * 3] + driftX;
        let py = arr[i * 3 + 1] - fallSpeed * dt;
        let pz = arr[i * 3 + 2];
        if (py < -17) py += 34;
        if (px > 34) px -= 68;
        if (px < -34) px += 68;
        if (pz > 34) pz -= 68;
        if (pz < -34) pz += 68;
        arr[i * 3] = px;
        arr[i * 3 + 1] = py;
        arr[i * 3 + 2] = pz;
      }
      attr.needsUpdate = true;
      weatherPoints.position.copy(cameraPos);
    }
  };

  const dispose = () => {
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    skyInfo.mesh.geometry.dispose();
    (skyInfo.mesh.material as THREE.Material).dispose();
  };

  return {
    world: {
      group,
      samples,
      sampleStep,
      totalLength,
      obstacles,
      waterMeshes,
      skyMesh: skyInfo.mesh,
      sunDirection: skyInfo.sunDir,
      sunFlare,
      weatherPoints,
      weatherMode,
      deliveryPos: endSmp.pos.clone(),
      deliveryBeaconRing,
      sampleAtS,
      getTerrainHeightApprox,
      update,
      dispose,
    },
    skyInfo,
  };
}
