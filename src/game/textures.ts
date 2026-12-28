import * as THREE from 'three';

export interface ProceduralTextureSet {
  roadAlbedo: THREE.CanvasTexture;
  roadWetAlbedo: THREE.CanvasTexture;
  roadSnowAlbedo: THREE.CanvasTexture;
  roadBump: THREE.CanvasTexture;
  barkAlbedo: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  logEndAlbedo: THREE.CanvasTexture;
  woodDeckAlbedo: THREE.CanvasTexture;
  diamondPlateBump: THREE.CanvasTexture;
  tireTreadBump: THREE.CanvasTexture;
  terrainGrassAlbedo: THREE.CanvasTexture;
  terrainSnowAlbedo: THREE.CanvasTexture;
  rockAlbedo: THREE.CanvasTexture;
  rockBump: THREE.CanvasTexture;
  waterRipple: THREE.CanvasTexture;
  lensFlare: THREE.CanvasTexture;
  softCircle: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function drawRoadTexture(mode: 'dry' | 'wet' | 'snow'): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(512, 512);
  const rand = seededRand(mode === 'dry' ? 11 : mode === 'wet' ? 22 : 33);

  // Base mountain road asphalt / packed gravel
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  if (mode === 'dry') {
    grad.addColorStop(0.0, '#6e5c45');
    grad.addColorStop(0.08, '#4a4642');
    grad.addColorStop(0.14, '#36393c');
    grad.addColorStop(0.5, '#3b3e42');
    grad.addColorStop(0.86, '#36393c');
    grad.addColorStop(0.92, '#4a4642');
    grad.addColorStop(1.0, '#6e5c45');
  } else if (mode === 'wet') {
    grad.addColorStop(0.0, '#443c32');
    grad.addColorStop(0.09, '#2b2e33');
    grad.addColorStop(0.5, '#202429');
    grad.addColorStop(0.91, '#2b2e33');
    grad.addColorStop(1.0, '#443c32');
  } else {
    grad.addColorStop(0.0, '#cfd9e2');
    grad.addColorStop(0.12, '#aebbc7');
    grad.addColorStop(0.28, '#555d66');
    grad.addColorStop(0.45, '#8695a3');
    grad.addColorStop(0.55, '#8695a3');
    grad.addColorStop(0.72, '#555d66');
    grad.addColorStop(0.88, '#aebbc7');
    grad.addColorStop(1.0, '#cfd9e2');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Aggregate speckles
  for (let i = 0; i < 6500; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const s = 1 + rand() * 2.2;
    const shade = Math.floor(40 + rand() * 85);
    const alpha = mode === 'snow' ? 0.14 : 0.18;
    ctx.fillStyle = `rgba(${shade},${shade},${shade + 4},${alpha})`;
    ctx.fillRect(x, y, s, s);
  }

  // Subtle tire wear ruts
  const rutPositions = [155, 200, 312, 357];
  for (const rx of rutPositions) {
    const rGrad = ctx.createLinearGradient(rx - 22, 0, rx + 22, 0);
    const col = mode === 'wet' ? 'rgba(10,14,18,0.45)' : mode === 'snow' ? 'rgba(42,48,56,0.42)' : 'rgba(22,24,26,0.34)';
    rGrad.addColorStop(0, 'rgba(0,0,0,0)');
    rGrad.addColorStop(0.5, col);
    rGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rGrad;
    ctx.fillRect(rx - 22, 0, 44, 512);
  }

  // Shoulder gravel edge lines
  ctx.fillStyle = mode === 'snow' ? 'rgba(225,235,245,0.6)' : 'rgba(220,214,200,0.45)';
  ctx.fillRect(46, 0, 6, 512);
  ctx.fillRect(460, 0, 6, 512);

  // Center dashed amber highway line (mountain logging pass style)
  ctx.fillStyle = mode === 'snow' ? 'rgba(218,165,58,0.55)' : '#d99a2e';
  for (let y = 16; y < 512; y += 128) {
    ctx.fillRect(251, y, 10, 68);
  }

  // Subtle snow drifts on edges
  if (mode === 'snow') {
    for (let i = 0; i < 180; i++) {
      const side = rand() > 0.5 ? rand() * 95 : 417 + rand() * 95;
      const y = rand() * 512;
      const r = 8 + rand() * 20;
      ctx.fillStyle = `rgba(232,240,248,${0.18 + rand() * 0.25})`;
      ctx.beginPath();
      ctx.arc(side, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Wet puddle sheen streaks
  if (mode === 'wet') {
    for (let i = 0; i < 40; i++) {
      const x = 60 + rand() * 392;
      const y = rand() * 512;
      ctx.fillStyle = 'rgba(130,150,175,0.08)';
      ctx.fillRect(x, y, 14 + rand() * 28, 30 + rand() * 80);
    }
  }

  return c;
}

function drawRoadBump(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(256, 256);
  const rand = seededRand(77);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8000; i++) {
    const v = Math.floor(80 + rand() * 110);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(rand() * 256, rand() * 256, 1.5, 1.5);
  }
  return c;
}

function drawBarkTexture(): { albedo: HTMLCanvasElement; bump: HTMLCanvasElement } {
  const [c, ctx] = makeCanvas(256, 256);
  const [b, bctx] = makeCanvas(256, 256);
  const rand = seededRand(99);

  ctx.fillStyle = '#4e3524';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#707070';
  bctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 240; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const w = 2 + rand() * 7;
    const h = 18 + rand() * 58;
    const dark = rand() > 0.45;
    ctx.fillStyle = dark ? `rgba(38,24,15,${0.4 + rand() * 0.4})` : `rgba(104,74,50,${0.35 + rand() * 0.3})`;
    ctx.fillRect(x, y, w, h);

    const bv = dark ? 35 : 185;
    bctx.fillStyle = `rgba(${bv},${bv},${bv},0.45)`;
    bctx.fillRect(x, y, w, h);
  }
  // Subtle moss flecks
  for (let i = 0; i < 28; i++) {
    ctx.fillStyle = 'rgba(72,88,52,0.22)';
    ctx.beginPath();
    ctx.ellipse(rand() * 256, rand() * 256, 4 + rand() * 6, 8 + rand() * 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return { albedo: c, bump: b };
}

function drawLogEndTexture(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(256, 256);
  const cx = 128;
  const cy = 128;
  ctx.fillStyle = '#3d2818';
  ctx.fillRect(0, 0, 256, 256);

  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 118);
  grad.addColorStop(0, '#9a6e43');
  grad.addColorStop(0.6, '#c79b68');
  grad.addColorStop(0.88, '#d9b583');
  grad.addColorStop(0.94, '#5a3a22');
  grad.addColorStop(1, '#3b2516');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 122, 0, Math.PI * 2);
  ctx.fill();

  // Concentric growth rings
  for (let r = 8; r < 112; r += 6) {
    ctx.strokeStyle = `rgba(92,58,28,${0.18 + ((r / 6) % 2) * 0.14})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx + Math.sin(r * 0.3) * 1.5, cy + Math.cos(r * 0.25) * 1.5, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Radial drying cracks
  ctx.strokeStyle = 'rgba(55,34,16,0.45)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + 0.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * (42 + i * 10), cy + Math.sin(a) * (42 + i * 10));
    ctx.stroke();
  }
  return c;
}

function drawWoodDeckTexture(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(256, 256);
  const rand = seededRand(131);
  ctx.fillStyle = '#5c4129';
  ctx.fillRect(0, 0, 256, 256);
  for (let p = 0; p < 8; p++) {
    const y = p * 32;
    const tone = 72 + Math.floor(rand() * 28);
    ctx.fillStyle = `rgb(${tone + 18},${tone - 4},${tone - 26})`;
    ctx.fillRect(0, y + 1, 256, 30);
    ctx.fillStyle = 'rgba(20,12,6,0.65)';
    ctx.fillRect(0, y, 256, 2);
    for (let g = 0; g < 16; g++) {
      ctx.fillStyle = `rgba(38,24,14,${0.08 + rand() * 0.14})`;
      ctx.fillRect(0, y + 2 + rand() * 26, 256, 1.5);
    }
  }
  return c;
}

function drawDiamondPlateBump(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = '#606060';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#e0e0e0';
  for (let y = 8; y < 128; y += 16) {
    for (let x = 8; x < 128; x += 16) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(((x + y) / 16) % 2 === 0 ? Math.PI / 4 : -Math.PI / 4);
      ctx.fillRect(-5, -1.6, 10, 3.2);
      ctx.restore();
    }
  }
  return c;
}

function drawTireTreadBump(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(128, 256);
  ctx.fillStyle = '#2c2c2c';
  ctx.fillRect(0, 0, 128, 256);
  ctx.fillStyle = '#d8d8d8';
  for (let y = 0; y < 256; y += 24) {
    ctx.beginPath();
    ctx.moveTo(10, y + 4);
    ctx.lineTo(54, y + 14);
    ctx.lineTo(54, y + 22);
    ctx.lineTo(10, y + 12);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(118, y + 4);
    ctx.lineTo(74, y + 14);
    ctx.lineTo(74, y + 22);
    ctx.lineTo(118, y + 12);
    ctx.closePath();
    ctx.fill();
  }
  return c;
}

function drawTerrainTexture(snow: boolean): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(256, 256);
  const rand = seededRand(snow ? 505 : 404);
  ctx.fillStyle = snow ? '#cbd5de' : '#3a4b32';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const s = 1 + rand() * 4;
    if (snow) {
      const v = 185 + Math.floor(rand() * 55);
      ctx.fillStyle = `rgba(${v},${v + 5},${Math.min(255, v + 12)},0.32)`;
    } else {
      const r = 38 + Math.floor(rand() * 48);
      const g = 55 + Math.floor(rand() * 48);
      const b = 30 + Math.floor(rand() * 26);
      ctx.fillStyle = `rgba(${r},${g},${b},0.35)`;
    }
    ctx.fillRect(x, y, s, s);
  }
  return c;
}

function drawRockTexture(): { albedo: HTMLCanvasElement; bump: HTMLCanvasElement } {
  const [c, ctx] = makeCanvas(256, 256);
  const [b, bctx] = makeCanvas(256, 256);
  const rand = seededRand(717);
  ctx.fillStyle = '#5c6064';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 200; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 6 + rand() * 22;
    const shade = 55 + Math.floor(rand() * 75);
    ctx.fillStyle = `rgba(${shade + 4},${shade + 2},${shade - 2},0.35)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    bctx.fillStyle = `rgba(${shade * 1.8},${shade * 1.8},${shade * 1.8},0.3)`;
    bctx.beginPath();
    bctx.arc(x, y, r, 0, Math.PI * 2);
    bctx.fill();
  }
  return { albedo: c, bump: b };
}

function drawWaterRipple(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  const rand = seededRand(909);
  for (let i = 0; i < 160; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const w = 18 + rand() * 52;
    const h = 3 + rand() * 6;
    const v = rand() > 0.5 ? 215 : 45;
    ctx.fillStyle = `rgba(${v},${v},${v},0.22)`;
    ctx.beginPath();
    ctx.ellipse(x, y, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

function drawLensFlare(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(256, 256);
  const grad = ctx.createRadialGradient(128, 128, 2, 128, 128, 128);
  grad.addColorStop(0.0, 'rgba(255,250,235,1.0)');
  grad.addColorStop(0.14, 'rgba(255,220,165,0.85)');
  grad.addColorStop(0.35, 'rgba(255,175,90,0.28)');
  grad.addColorStop(1.0, 'rgba(255,150,60,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle horizontal anamorphic streak
  const streak = ctx.createLinearGradient(0, 128, 256, 128);
  streak.addColorStop(0, 'rgba(255,210,140,0)');
  streak.addColorStop(0.5, 'rgba(255,235,190,0.55)');
  streak.addColorStop(1, 'rgba(255,210,140,0)');
  ctx.fillStyle = streak;
  ctx.fillRect(0, 121, 256, 14);
  return c;
}

function drawSoftCircle(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(64, 64);
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return c;
}

function drawContactShadow(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(256, 256);
  const grad = ctx.createRadialGradient(128, 128, 20, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0,0,0,0.62)');
  grad.addColorStop(0.65, 'rgba(0,0,0,0.34)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return c;
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureSet {
  const aniso = Math.min(16, renderer.capabilities.getMaxAnisotropy() || 4);
  const bark = drawBarkTexture();
  const rock = drawRockTexture();

  const roadAlbedo = finalizeTexture(drawRoadTexture('dry'), true, aniso, 1, 1);
  const roadWetAlbedo = finalizeTexture(drawRoadTexture('wet'), true, aniso, 1, 1);
  const roadSnowAlbedo = finalizeTexture(drawRoadTexture('snow'), true, aniso, 1, 1);
  const roadBump = finalizeTexture(drawRoadBump(), false, aniso, 1, 1);
  const barkAlbedo = finalizeTexture(bark.albedo, true, aniso, 1, 2);
  const barkBump = finalizeTexture(bark.bump, false, aniso, 1, 2);
  const logEndAlbedo = finalizeTexture(drawLogEndTexture(), true, aniso, 1, 1);
  const woodDeckAlbedo = finalizeTexture(drawWoodDeckTexture(), true, aniso, 2, 2);
  const diamondPlateBump = finalizeTexture(drawDiamondPlateBump(), false, aniso, 4, 8);
  const tireTreadBump = finalizeTexture(drawTireTreadBump(), false, aniso, 1, 2);
  const terrainGrassAlbedo = finalizeTexture(drawTerrainTexture(false), true, aniso, 1, 1);
  const terrainSnowAlbedo = finalizeTexture(drawTerrainTexture(true), true, aniso, 1, 1);
  const rockAlbedo = finalizeTexture(rock.albedo, true, aniso, 1, 1);
  const rockBump = finalizeTexture(rock.bump, false, aniso, 1, 1);
  const waterRipple = finalizeTexture(drawWaterRipple(), false, aniso, 3, 18);
  const lensFlare = finalizeTexture(drawLensFlare(), true, 1, 1, 1);
  lensFlare.wrapS = THREE.ClampToEdgeWrapping;
  lensFlare.wrapT = THREE.ClampToEdgeWrapping;
  const softCircle = finalizeTexture(drawSoftCircle(), true, 1, 1, 1);
  softCircle.wrapS = THREE.ClampToEdgeWrapping;
  softCircle.wrapT = THREE.ClampToEdgeWrapping;
  const contactShadow = finalizeTexture(drawContactShadow(), true, 1, 1, 1);
  contactShadow.wrapS = THREE.ClampToEdgeWrapping;
  contactShadow.wrapT = THREE.ClampToEdgeWrapping;

  const all: THREE.Texture[] = [
    roadAlbedo,
    roadWetAlbedo,
    roadSnowAlbedo,
    roadBump,
    barkAlbedo,
    barkBump,
    logEndAlbedo,
    woodDeckAlbedo,
    diamondPlateBump,
    tireTreadBump,
    terrainGrassAlbedo,
    terrainSnowAlbedo,
    rockAlbedo,
    rockBump,
    waterRipple,
    lensFlare,
    softCircle,
    contactShadow,
  ];

  return {
    roadAlbedo,
    roadWetAlbedo,
    roadSnowAlbedo,
    roadBump,
    barkAlbedo,
    barkBump,
    logEndAlbedo,
    woodDeckAlbedo,
    diamondPlateBump,
    tireTreadBump,
    terrainGrassAlbedo,
    terrainSnowAlbedo,
    rockAlbedo,
    rockBump,
    waterRipple,
    lensFlare,
    softCircle,
    contactShadow,
    dispose: () => all.forEach((t) => t.dispose()),
  };
}
