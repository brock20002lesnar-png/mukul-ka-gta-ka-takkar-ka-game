import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';
import type { TruckSpec } from './types';

export interface LogInstance {
  mesh: THREE.Mesh;
  baseLocalPos: THREE.Vector3;
  radius: number;
  length: number;
  // Dynamic local shake while on truck
  shakeX: number;
  shakeY: number;
  velX: number;
  velY: number;
  tiltZ: number;
  tiltX: number;
  integrity: number; // 1 = seated, 0 = dropped
  fallen: boolean;
  // World-space falling physics after ejection
  worldPos: THREE.Vector3;
  worldVel: THREE.Vector3;
  worldRotVel: THREE.Vector3;
}

export interface BuiltTruck {
  spec: TruckSpec;
  root: THREE.Group;
  bodyGroup: THREE.Group; // Suspends/rolls/pitches independently of wheels
  steerPivots: THREE.Group[];
  wheels: THREE.Object3D[];
  steeringWheelMesh: THREE.Group;
  driverCamAnchor: THREE.Object3D;
  brakeLightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  beaconMat: THREE.MeshStandardMaterial;
  headlightLeft: THREE.SpotLight;
  headlightRight: THREE.SpotLight;
  headlightTargetLeft: THREE.Object3D;
  headlightTargetRight: THREE.Object3D;
  cargoGroup: THREE.Group;
  logs: LogInstance[];
  contactShadow: THREE.Mesh;
  setLights: (nightMode: boolean, braking: boolean, reversing: boolean) => void;
  resetLogs: () => void;
  dispose: () => void;
}

function createWheel(
  radius: number,
  width: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  hubMat: THREE.Material,
  isFront: boolean,
): THREE.Group {
  const wheel = new THREE.Group();

  // Tire cylinder oriented along X axis
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  wheel.add(tire);

  // Sidewall rim dish
  const rimGeo = new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.03, 18);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  wheel.add(rim);

  // Hub cap & lug ring
  const hubGeo = new THREE.CylinderGeometry(radius * 0.25, radius * 0.28, width + 0.09, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, hubMat);
  wheel.add(hub);

  // Decorative lug bolts (helps visually sell wheel rotation!)
  const lugGeo = new THREE.BoxGeometry(0.06, 0.06, 0.06);
  const lugs = isFront ? 6 : 8;
  for (let i = 0; i < lugs; i++) {
    const a = (i / lugs) * Math.PI * 2;
    const lugL = new THREE.Mesh(lugGeo, hubMat);
    lugL.position.set(width * 0.5 + 0.02, Math.cos(a) * radius * 0.4, Math.sin(a) * radius * 0.4);
    const lugR = lugL.clone();
    lugR.position.x = -lugL.position.x;
    wheel.add(lugL, lugR);
  }

  return wheel;
}

export function buildTruck(spec: TruckSpec, textures: ProceduralTextureSet, isSoftwareGl: boolean): BuiltTruck {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // Materials calibrated with distinct roughness & metalness contrast
  const paintMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: spec.primaryColor,
      metalness: 0.42,
      roughness: 0.34,
      clearcoat: 0.72,
      clearcoatRoughness: 0.2,
    }),
  );

  const secondaryMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: spec.secondaryColor,
      metalness: 0.25,
      roughness: 0.58,
    }),
  );

  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: spec.accentColor,
      metalness: 0.3,
      roughness: 0.42,
    }),
  );

  const chassisMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b1f23,
      metalness: 0.65,
      roughness: 0.58,
    }),
  );

  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9e1e8,
      metalness: 0.94,
      roughness: 0.14 + (1 - spec.chromeLevel) * 0.22,
    }),
  );

  const deckMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2f353b,
      metalness: 0.72,
      roughness: 0.54,
      bumpMap: textures.diamondPlateBump,
      bumpScale: 0.03,
    }),
  );

  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x15222d,
      metalness: 0.15,
      roughness: 0.08,
      transparent: true,
      opacity: isSoftwareGl ? 0.55 : 0.42,
      clearcoat: 1.0,
      depthWrite: false,
    }),
  );

  const tireMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e2022,
      metalness: 0.05,
      roughness: 0.88,
      bumpMap: textures.tireTreadBump,
      bumpScale: 0.05,
    }),
  );

  const rimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: spec.chromeLevel > 0.7 ? 0xcfd6dc : 0x767d84,
      metalness: 0.85,
      roughness: 0.26,
    }),
  );

  const hubMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: spec.accentColor,
      metalness: 0.5,
      roughness: 0.4,
    }),
  );

  const dashMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e2328,
      metalness: 0.12,
      roughness: 0.78,
    }),
  );

  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff3d4,
      emissive: 0xffebb8,
      emissiveIntensity: 1.0,
      roughness: 0.12,
      metalness: 0.1,
    }),
  );

  const brakeLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7a1212,
      emissive: 0xff281c,
      emissiveIntensity: 0.35,
      roughness: 0.25,
    }),
  );

  const reverseLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      emissive: 0xffffff,
      emissiveIntensity: 0.0,
      roughness: 0.25,
    }),
  );

  const beaconMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffa62b,
      emissive: 0xff8c1a,
      emissiveIntensity: 1.25,
      roughness: 0.2,
    }),
  );

  const logBarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.barkAlbedo,
      bumpMap: textures.barkBump,
      bumpScale: 0.08,
      roughness: 0.92,
      metalness: 0.02,
    }),
  );

  const logEndMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.logEndAlbedo,
      roughness: 0.82,
      metalness: 0.02,
    }),
  );

  // Dimensions — truck faces +Z
  const halfLen = spec.length * 0.5;
  const wheelRadius = spec.style === 'heavy8x8' ? 0.64 : spec.style === 'armored' ? 0.62 : 0.58;
  const wheelWidth = 0.42;
  const trackHalf = spec.width * 0.5 - 0.16;

  // Contact shadow grounding plane
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(spec.width * 1.6, spec.length * 1.28));
  shadowGeo.rotateX(-Math.PI / 2);
  const contactShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.52,
    }),
  );
  const contactShadow = new THREE.Mesh(shadowGeo, contactShadowMat);
  contactShadow.position.y = 0.04;
  root.add(contactShadow);

  // 1. Heavy twin chassis frame rails
  const railLen = spec.length - 0.4;
  const railGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.34, railLen));
  const railL = new THREE.Mesh(railGeo, chassisMat);
  railL.position.set(0.55, wheelRadius + 0.34, 0);
  railL.castShadow = true;
  railL.receiveShadow = true;
  const railR = railL.clone();
  railR.position.x = -0.55;
  bodyGroup.add(railL, railR);

  // Crossmembers
  const crossGeo = trackGeo(new THREE.BoxGeometry(1.15, 0.22, 0.22));
  for (let z = -halfLen + 0.8; z <= halfLen - 0.7; z += 1.45) {
    const cm = new THREE.Mesh(crossGeo, chassisMat);
    cm.position.set(0, wheelRadius + 0.3, z);
    bodyGroup.add(cm);
  }

  // Fuel tanks mounted on sides
  const tankGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 1.35, 16));
  tankGeo.rotateX(Math.PI / 2);
  const tankL = new THREE.Mesh(tankGeo, chromeMat);
  tankL.position.set(spec.width * 0.42, wheelRadius + 0.24, 0.45);
  tankL.castShadow = true;
  const tankR = tankL.clone();
  tankR.position.x = -tankL.position.x;
  bodyGroup.add(tankL, tankR);

  // 2. Cab assembly (varies cleanly across the 4 truck specs)
  const cabZ = halfLen - (spec.style === 'cabover' ? 1.45 : spec.style === 'conventional' ? 2.25 : 1.95);
  const cabY = wheelRadius + 0.56;
  const cabW = spec.width - 0.12;
  const cabH = spec.style === 'heavy8x8' ? 2.05 : 1.88;
  const cabLen = spec.style === 'cabover' ? 2.2 : 2.35;

  // Lower cab body
  const lowerCab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(cabW, cabH * 0.54, cabLen)), paintMat);
  lowerCab.position.set(0, cabY + cabH * 0.27, cabZ);
  lowerCab.castShadow = true;
  lowerCab.receiveShadow = true;
  bodyGroup.add(lowerCab);

  // Accent stripe along cab sides
  const stripe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(cabW + 0.04, 0.18, cabLen + 0.02)), accentMat);
  stripe.position.set(0, cabY + cabH * 0.42, cabZ);
  bodyGroup.add(stripe);

  // Upper cab roof + rear wall (open front for crisp Driver Cab View!)
  const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(cabW - 0.04, 0.18, cabLen - 0.1)), paintMat);
  roof.position.set(0, cabY + cabH + 0.02, cabZ - 0.04);
  roof.castShadow = true;
  bodyGroup.add(roof);

  const rearWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(cabW - 0.04, cabH * 0.48, 0.16)), secondaryMat);
  rearWall.position.set(0, cabY + cabH * 0.74, cabZ - cabLen * 0.5 + 0.08);
  rearWall.castShadow = true;
  bodyGroup.add(rearWall);

  // A-pillars & B-pillars framing the windshield
  const pillarGeo = trackGeo(new THREE.BoxGeometry(0.14, cabH * 0.48, 0.16));
  const pillarPositions: [number, number][] = [
    [cabW * 0.5 - 0.08, cabZ + cabLen * 0.5 - 0.08],
    [-cabW * 0.5 + 0.08, cabZ + cabLen * 0.5 - 0.08],
  ];
  for (const [px, pz] of pillarPositions) {
    const p = new THREE.Mesh(pillarGeo, secondaryMat);
    p.position.set(px, cabY + cabH * 0.74, pz);
    p.rotation.x = -0.14;
    p.castShadow = true;
    bodyGroup.add(p);
  }

  // Windshield glass
  const windshield = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(cabW - 0.28, cabH * 0.42)), glassMat);
  windshield.position.set(0, cabY + cabH * 0.74, cabZ + cabLen * 0.5 - 0.02);
  windshield.rotation.x = -0.14;
  bodyGroup.add(windshield);

  // Side windows
  const sideWinGeo = trackGeo(new THREE.PlaneGeometry(cabLen - 0.42, cabH * 0.4));
  const winL = new THREE.Mesh(sideWinGeo, glassMat);
  winL.position.set(cabW * 0.5 + 0.01, cabY + cabH * 0.74, cabZ);
  winL.rotation.y = Math.PI / 2;
  const winR = winL.clone();
  winR.position.x = -winL.position.x;
  winR.rotation.y = -Math.PI / 2;
  bodyGroup.add(winL, winR);

  // Sun visor
  const visor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(cabW + 0.08, 0.14, 0.42)), secondaryMat);
  visor.position.set(0, cabY + cabH - 0.05, cabZ + cabLen * 0.5 + 0.08);
  visor.rotation.x = 0.22;
  bodyGroup.add(visor);

  // Long engine hood for conventional / armored / heavy8x8 trucks
  let frontFaceZ = cabZ + cabLen * 0.5;
  if (spec.style !== 'cabover') {
    const hoodLen = spec.style === 'conventional' ? 1.55 : spec.style === 'armored' ? 1.25 : 1.38;
    const hoodW = cabW * 0.76;
    const hoodH = cabH * 0.54;
    const hood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(hoodW, hoodH, hoodLen)), paintMat);
    hood.position.set(0, cabY + hoodH * 0.48, frontFaceZ + hoodLen * 0.5 - 0.08);
    hood.castShadow = true;
    hood.receiveShadow = true;
    bodyGroup.add(hood);

    // Hood scoop / intake trim
    const scoop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(hoodW * 0.48, 0.1, hoodLen * 0.55)), secondaryMat);
    scoop.position.set(0, cabY + hoodH + 0.02, frontFaceZ + hoodLen * 0.42);
    bodyGroup.add(scoop);

    frontFaceZ = frontFaceZ + hoodLen - 0.08;
  }

  // Front radiator grille with horizontal chrome slats
  const grilleW = spec.style === 'cabover' ? cabW * 0.74 : cabW * 0.62;
  const grilleBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(grilleW, 0.78, 0.08)), chassisMat);
  grilleBack.position.set(0, cabY + 0.5, frontFaceZ + 0.02);
  bodyGroup.add(grilleBack);
  for (let i = 0; i < 5; i++) {
    const slat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(grilleW - 0.08, 0.06, 0.1)), chromeMat);
    slat.position.set(0, cabY + 0.22 + i * 0.14, frontFaceZ + 0.04);
    bodyGroup.add(slat);
  }

  // Heavy steel front bumper + bullbar
  const bumper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(spec.width + 0.08, 0.42, 0.34)), secondaryMat);
  bumper.position.set(0, wheelRadius + 0.42, frontFaceZ + 0.16);
  bumper.castShadow = true;
  bodyGroup.add(bumper);

  // Bullbar protective tubular guard
  const barMat = spec.style === 'armored' ? accentMat : chromeMat;
  const barH = spec.style === 'armored' ? 1.0 : 0.72;
  const barBot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(grilleW + 0.28, 0.08, 0.08)), barMat);
  barBot.position.set(0, wheelRadius + 0.62, frontFaceZ + 0.36);
  const barTop = barBot.clone();
  barTop.position.y = wheelRadius + 0.62 + barH;
  bodyGroup.add(barBot, barTop);
  for (const bx of [-0.55, 0.55]) {
    const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, barH + 0.1, 0.08)), barMat);
    post.position.set(bx, wheelRadius + 0.62 + barH * 0.5, frontFaceZ + 0.36);
    bodyGroup.add(post);
  }

  // Headlights (housing + glowing lens + SpotLights for night/fog)
  const hlGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.2, 0.08));
  const hlX = spec.width * 0.36;
  const hlL = new THREE.Mesh(hlGeo, headlightMat);
  hlL.position.set(hlX, cabY + 0.32, frontFaceZ + 0.04);
  const hlR = hlL.clone();
  hlR.position.x = -hlX;
  bodyGroup.add(hlL, hlR);

  // Amber roof warning beacons
  const beaconGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 0.16, 12));
  for (const bx of [-0.55, 0.55]) {
    const b = new THREE.Mesh(beaconGeo, beaconMat);
    b.position.set(bx, cabY + cabH + 0.18, cabZ + 0.2);
    bodyGroup.add(b);
  }

  // Twin vertical chrome exhaust stacks behind cab
  const exhaustGeo = trackGeo(new THREE.CylinderGeometry(0.085, 0.085, 2.35, 12));
  for (const ex of [-cabW * 0.5 + 0.1, cabW * 0.5 - 0.1]) {
    const stack = new THREE.Mesh(exhaustGeo, chromeMat);
    stack.position.set(ex, cabY + 1.15, cabZ - cabLen * 0.5 - 0.14);
    stack.castShadow = true;
    bodyGroup.add(stack);
  }

  // Side wing mirrors
  const mirrorArmGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.05, 0.05));
  const mirrorBoxGeo = trackGeo(new THREE.BoxGeometry(0.1, 0.38, 0.2));
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(mirrorArmGeo, chassisMat);
    arm.position.set(side * (cabW * 0.5 + 0.14), cabY + cabH * 0.72, cabZ + cabLen * 0.36);
    const box = new THREE.Mesh(mirrorBoxGeo, secondaryMat);
    box.position.set(side * (cabW * 0.5 + 0.28), cabY + cabH * 0.7, cabZ + cabLen * 0.36);
    bodyGroup.add(arm, box);
  }

  // 3. Interior dashboard + rotating steering wheel + driver cam anchor
  const dashboard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(cabW - 0.26, 0.42, 0.58)), dashMat);
  dashboard.position.set(0, cabY + cabH * 0.49, cabZ + cabLen * 0.5 - 0.4);
  bodyGroup.add(dashboard);

  const steeringWheelMesh = new THREE.Group();
  steeringWheelMesh.position.set(0.45, cabY + cabH * 0.62, cabZ + cabLen * 0.5 - 0.62);
  steeringWheelMesh.rotation.x = -0.35;
  const swRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.24, 0.03, 10, 20)), chassisMat);
  const swSpoke = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.04, 0.04)), chromeMat);
  const swSpoke2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.24, 0.04)), chromeMat);
  swSpoke2.position.y = -0.11;
  steeringWheelMesh.add(swRim, swSpoke, swSpoke2);
  bodyGroup.add(steeringWheelMesh);

  const driverCamAnchor = new THREE.Object3D();
  // Driver eye sits on left side (facing +Z, +X is truck's left side)
  driverCamAnchor.position.set(0.45, cabY + cabH * 0.78, cabZ + 0.08);
  bodyGroup.add(driverCamAnchor);

  // Real dynamic headlights (cast soft illumination onto road ahead)
  const headlightLeft = new THREE.SpotLight(0xfff1cc, 0, 120, Math.PI * 0.22, 0.55, 1.35);
  headlightLeft.position.set(hlX, cabY + 0.35, frontFaceZ + 0.12);
  const headlightTargetLeft = new THREE.Object3D();
  headlightTargetLeft.position.set(hlX * 0.5, -0.8, frontFaceZ + 32);
  bodyGroup.add(headlightLeft, headlightTargetLeft);
  headlightLeft.target = headlightTargetLeft;

  const headlightRight = new THREE.SpotLight(0xfff1cc, 0, 120, Math.PI * 0.22, 0.55, 1.35);
  headlightRight.position.set(-hlX, cabY + 0.35, frontFaceZ + 0.12);
  const headlightTargetRight = new THREE.Object3D();
  headlightTargetRight.position.set(-hlX * 0.5, -0.8, frontFaceZ + 32);
  bodyGroup.add(headlightRight, headlightTargetRight);
  headlightRight.target = headlightTargetRight;

  // 4. Timber flatbed & steel logging stanchion bunks
  const bedFrontZ = cabZ - cabLen * 0.5 - 0.32;
  const bedBackZ = -halfLen + 0.12;
  const bedLen = Math.max(4.4, bedFrontZ - bedBackZ);
  const bedCenterZ = (bedFrontZ + bedBackZ) * 0.5;
  const bedY = wheelRadius + 0.56;

  const bedMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(spec.width, 0.22, bedLen)), deckMat);
  bedMesh.position.set(0, bedY, bedCenterZ);
  bedMesh.castShadow = true;
  bedMesh.receiveShadow = true;
  bodyGroup.add(bedMesh);

  // Protective steel headache rack behind cab
  const rack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(spec.width - 0.06, 1.55, 0.14)), secondaryMat);
  rack.position.set(0, bedY + 0.88, bedFrontZ - 0.06);
  rack.castShadow = true;
  bodyGroup.add(rack);

  // Stanchion bunk stakes holding the wooden logs
  const stakeGeo = trackGeo(new THREE.BoxGeometry(0.14, 1.62, 0.18));
  const bunkCrossGeo = trackGeo(new THREE.BoxGeometry(spec.width + 0.06, 0.18, 0.22));
  const stakeZs = [bedFrontZ - 0.65, bedCenterZ, bedBackZ + 0.65];
  for (const sz of stakeZs) {
    const cross = new THREE.Mesh(bunkCrossGeo, accentMat);
    cross.position.set(0, bedY + 0.16, sz);
    bodyGroup.add(cross);
    for (const side of [-1, 1]) {
      const stake = new THREE.Mesh(stakeGeo, accentMat);
      stake.position.set(side * (spec.width * 0.5 - 0.06), bedY + 0.96, sz);
      stake.castShadow = true;
      bodyGroup.add(stake);
    }
  }

  // Rear tail / brake / reverse light bar
  const tailBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(spec.width - 0.2, 0.24, 0.14)), chassisMat);
  tailBar.position.set(0, bedY - 0.18, bedBackZ - 0.05);
  bodyGroup.add(tailBar);

  for (const side of [-1, 1]) {
    const bl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.14, 0.06)), brakeLightMat);
    bl.position.set(side * (spec.width * 0.36), bedY - 0.18, bedBackZ - 0.11);
    const rl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.12, 0.06)), reverseLightMat);
    rl.position.set(side * (spec.width * 0.2), bedY - 0.18, bedBackZ - 0.11);
    bodyGroup.add(bl, rl);
  }

  // Mudguards / fenders over rear axles
  const fenderGeo = trackGeo(new THREE.BoxGeometry(wheelWidth + 0.18, 0.1, wheelRadius * 2.1));
  for (const az of spec.axleOffsets.slice(1)) {
    for (const side of [-1, 1]) {
      const fender = new THREE.Mesh(fenderGeo, chassisMat);
      fender.position.set(side * trackHalf, wheelRadius * 2.0 + 0.08, az);
      bodyGroup.add(fender);
    }
  }

  // 5. Wheels & steerable front axles
  const steerPivots: THREE.Group[] = [];
  const wheels: THREE.Object3D[] = [];
  const numFrontSteer = spec.style === 'heavy8x8' ? 2 : 1;

  spec.axleOffsets.forEach((az, idx) => {
    const isFront = idx < numFrontSteer;
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * trackHalf, wheelRadius, az);
      const wMesh = createWheel(wheelRadius, wheelWidth, tireMat, rimMat, hubMat, isFront);
      pivot.add(wMesh);
      root.add(pivot);
      wheels.push(wMesh);
      if (isFront) steerPivots.push(pivot);
    }
  });

  // 6. Stacked wooden log cargo (individual dynamic logs!)
  const cargoGroup = new THREE.Group();
  bodyGroup.add(cargoGroup);

  const logs: LogInstance[] = [];
  const logLen = bedLen - 0.25;
  const logRadius = 0.28;
  // Build tidy pyramid stack fitting spec.logCount (7-10)
  const slots: [number, number][] = [
    [-0.78, 0],
    [-0.26, 0],
    [0.26, 0],
    [0.78, 0],
    [-0.52, 1],
    [0.0, 1],
    [0.52, 1],
    [-0.28, 2],
    [0.28, 2],
    [0.0, 3],
  ];

  const logGeo = trackGeo(new THREE.CylinderGeometry(logRadius * 0.96, logRadius, logLen, 14));
  logGeo.rotateX(Math.PI / 2);
  const logMaterials = [logBarkMat, logEndMat, logEndMat];

  const count = Math.min(spec.logCount, slots.length);
  for (let i = 0; i < count; i++) {
    const [sx, row] = slots[i];
    const mesh = new THREE.Mesh(logGeo, logMaterials);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const basePos = new THREE.Vector3(sx, bedY + 0.28 + logRadius + row * (logRadius * 1.72), bedCenterZ - 0.08);
    mesh.position.copy(basePos);
    // Subtle random roll so bark grain looks organic
    mesh.rotation.z = (i * 1.37) % Math.PI;
    cargoGroup.add(mesh);

    logs.push({
      mesh,
      baseLocalPos: basePos.clone(),
      radius: logRadius,
      length: logLen,
      shakeX: 0,
      shakeY: 0,
      velX: 0,
      velY: 0,
      tiltZ: 0,
      tiltX: 0,
      integrity: 1,
      fallen: false,
      worldPos: new THREE.Vector3(),
      worldVel: new THREE.Vector3(),
      worldRotVel: new THREE.Vector3(),
    });
  }

  const setLights = (nightMode: boolean, braking: boolean, reversing: boolean) => {
    headlightMat.emissiveIntensity = nightMode ? 2.6 : 0.85;
    headlightLeft.intensity = nightMode ? 65 : 0;
    headlightRight.intensity = nightMode ? 65 : 0;
    brakeLightMat.emissiveIntensity = braking ? 2.8 : nightMode ? 1.15 : 0.32;
    reverseLightMat.emissiveIntensity = reversing ? 2.4 : 0.0;
    beaconMat.emissiveIntensity = nightMode ? 2.2 : 1.1;
  };

  const resetLogs = () => {
    for (const log of logs) {
      if (log.mesh.parent !== cargoGroup) {
        cargoGroup.add(log.mesh);
      }
      log.mesh.position.copy(log.baseLocalPos);
      log.mesh.rotation.set(0, 0, (log.baseLocalPos.x * 2.3) % Math.PI);
      log.mesh.visible = true;
      log.shakeX = 0;
      log.shakeY = 0;
      log.velX = 0;
      log.velY = 0;
      log.tiltZ = 0;
      log.tiltX = 0;
      log.integrity = 1;
      log.fallen = false;
      log.worldPos.set(0, 0, 0);
      log.worldVel.set(0, 0, 0);
      log.worldRotVel.set(0, 0, 0);
    }
  };

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return {
    spec,
    root,
    bodyGroup,
    steerPivots,
    wheels,
    steeringWheelMesh,
    driverCamAnchor,
    brakeLightMat,
    reverseLightMat,
    headlightMat,
    beaconMat,
    headlightLeft,
    headlightRight,
    headlightTargetLeft,
    headlightTargetRight,
    cargoGroup,
    logs,
    contactShadow,
    setLights,
    resetLogs,
    dispose,
  };
}
