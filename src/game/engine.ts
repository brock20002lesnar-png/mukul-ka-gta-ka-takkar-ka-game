import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import { buildTruck, type BuiltTruck } from './truckBuilder';
import { buildLevelWorld, buildShowcaseWorld, type BuiltWorld } from './worldBuilder';
import { GameAudioEngine } from './audio';
import { LEVELS } from './levels';
import {
  TRUCKS,
  type AudioSettings,
  type CameraMode,
  type ControlInput,
  type DeliveryResult,
  type FailReason,
  type FailResult,
  type GearMode,
  type GraphicsQuality,
  type HudState,
  type LevelConfig,
  type TruckSpec,
} from './types';

// Custom cinematic color grading + subtle vignette + very light chromatic aberration
const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    chromaticAmount: { value: 0.0014 },
    vignetteStrength: { value: 0.24 },
    saturation: { value: 1.08 },
    contrast: { value: 1.06 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float chromaticAmount;
    uniform float vignetteStrength;
    uniform float saturation;
    uniform float contrast;
    varying vec2 vUv;

    void main() {
      vec2 dir = vUv - 0.5;
      float dist = length(dir);

      // Keep center road crisp; apply ultra-light chromatic aberration only near edges
      float ca = chromaticAmount * smoothstep(0.18, 0.72, dist);
      float r = texture2D(tDiffuse, vUv - dir * ca).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv + dir * ca).b;
      vec3 col = vec3(r, g, b);

      // Subtle cinematic S-curve contrast & saturation lift
      col = (col - 0.5) * contrast + 0.5;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, saturation);

      // Slight warm-highlight / cool-shadow split tone
      col += vec3(0.014, 0.006, -0.01) * smoothstep(0.45, 0.95, luma);
      col += vec3(-0.008, 0.0, 0.014) * (1.0 - smoothstep(0.05, 0.45, luma));

      // Gentle vignette
      float vig = 1.0 - vignetteStrength * smoothstep(0.42, 0.98, dist);
      col *= vig;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

export interface EngineCallbacks {
  onHudUpdate: (hud: HudState) => void;
  onDelivered: (result: DeliveryResult) => void;
  onFailed: (result: FailResult) => void;
}

type SceneMode = 'showcase' | 'trucks' | 'level';

// Reusable module-level math scratch objects (zero per-frame GC)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _lookTarget = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _quat1 = new THREE.Quaternion();
const _quat2 = new THREE.Quaternion();

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class MountainLogHaulerEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private bokehPass: BokehPass | null = null;
  private gradePass: ShaderPass | null = null;
  private textures: ProceduralTextureSet;
  private audio: GameAudioEngine;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;

  private quality: GraphicsQuality;
  private sceneMode: SceneMode = 'showcase';
  private paused = false;
  private isPlaying = false;
  private gameEnded = false;

  // Lights
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;

  // Active objects
  private showcase: ReturnType<typeof buildShowcaseWorld> | null = null;
  private activeWorld: BuiltWorld | null = null;
  private activeTruck: BuiltTruck | null = null;
  private currentTruckSpec: TruckSpec = TRUCKS[0];
  private currentLevel: LevelConfig = LEVELS[0];
  private fallenLogWorldGroup: THREE.Group;

  // Physics state
  private input: ControlInput = { left: false, right: false, throttle: false, brakeReverse: false };
  private cameraMode: CameraMode = 'chase';
  private sPos = 14;
  private lateral = 0;
  private yawOffset = 0;
  private speed = 0; // signed m/s (+ forward, - reverse)
  private lateralVel = 0;
  private steerAngle = 0;
  private wheelSpin = 0;
  private gear: GearMode = 'D';
  private reverseHoldTimer = 0;
  private chassisPitch = 0;
  private chassisRoll = 0;
  private suspBounce = 0;
  private suspVel = 0;
  private elapsedSec = 0;
  private isSkidding = false;
  private isBraking = false;
  private offRoadWarning = false;
  private cameraShake = 0;
  private hitCooldown = 0;

  // Free-fall state (when driving off cliff / flipping)
  private falling = false;
  private fallPos = new THREE.Vector3();
  private fallVel = new THREE.Vector3();
  private fallRotVel = new THREE.Vector3();
  private fallTimer = 0;

  // Loop & timing
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private totalTime = 0;
  private menuOrbitAngle = 0.65;
  private lastHudEmit = 0;
  private camSmoothedPos = new THREE.Vector3(10, 6, 12);
  private camSmoothedTarget = new THREE.Vector3(0, 2, 0);
  private boundResize: () => void;

  constructor(
    container: HTMLElement,
    initialQuality: GraphicsQuality,
    initialAudio: AudioSettings,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.quality = initialQuality;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.audio = new GameAudioEngine(initialAudio);

    // 1. Renderer setup with software WebGL guard
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && initialQuality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    // Handle WebGL context loss safely
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    // 2. Scene, Camera & Environment Map (RoomEnvironment for rich PBR chrome/glass)
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xc8dcf0, 0.0022);
    this.fallenLogWorldGroup = new THREE.Group();
    this.scene.add(this.fallenLogWorldGroup);

    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.15, 3200);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // 3. Three-point outdoor lighting rig
    this.hemiLight = new THREE.HemisphereLight(0x9ec5ef, 0x4b4636, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.4);
    this.sunLight.position.set(42, 62, 34);
    this.sunLight.castShadow = !this.isSoftwareGl && initialQuality !== 'low';
    this.sunLight.shadow.mapSize.set(initialQuality === 'medium' ? 1024 : 2048, initialQuality === 'medium' ? 1024 : 2048);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 220;
    const sd = 48;
    this.sunLight.shadow.camera.left = -sd;
    this.sunLight.shadow.camera.right = sd;
    this.sunLight.shadow.camera.top = sd;
    this.sunLight.shadow.camera.bottom = -sd;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight, this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x88b4e6, 0.55);
    this.rimLight.position.set(-40, 28, -32);
    this.scene.add(this.rimLight);

    // 4. Procedural PBR Textures
    this.textures = createProceduralTextures(this.renderer);

    // 5. Post-processing setup
    this.setupComposer();
    this.applyGraphicsQuality(initialQuality);

    // 6. Initialize scenic showcase with starting truck
    this.setShowcaseTruck(TRUCKS[0]);
    this.enterShowcaseMode();

    this.boundResize = () => this.onResize();
    window.addEventListener('resize', this.boundResize);

    // Pre-warm shaders once on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Start main render loop
    this.lastTime = performance.now();
    this.tick();
  }

  private setupComposer(): void {
    if (this.isSoftwareGl) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w * 0.5, h * 0.5), 0.34, 0.45, 0.86);
    composer.addPass(this.bloomPass);

    // Soft depth of field (active ONLY in menu/garage on High/Ultra)
    this.bokehPass = new BokehPass(this.scene, this.camera, {
      focus: 13.5,
      aperture: 0.00028,
      maxblur: 0.0045,
    });
    this.bokehPass.enabled = false;
    composer.addPass(this.bokehPass);

    this.gradePass = new ShaderPass(CinematicGradeShader);
    composer.addPass(this.gradePass);

    this.composer = composer;
  }

  public applyGraphicsQuality(q: GraphicsQuality): void {
    this.quality = q;
    const dpr = window.devicePixelRatio || 1;
    let targetRatio = 1;
    if (this.isSoftwareGl) {
      targetRatio = 1;
    } else if (q === 'low') {
      targetRatio = Math.min(1.0, dpr * 0.85);
    } else if (q === 'medium') {
      targetRatio = Math.min(1.25, dpr);
    } else if (q === 'high') {
      targetRatio = Math.min(1.6, dpr);
    } else {
      // Ultra: full native resolution!
      targetRatio = Math.min(2.5, dpr);
    }

    this.renderer.setPixelRatio(targetRatio);
    const shadowsOn = !this.isSoftwareGl && q !== 'low';
    this.renderer.shadowMap.enabled = shadowsOn;
    this.sunLight.castShadow = shadowsOn;
    const smSize = q === 'medium' ? 1024 : 2048;
    if (this.sunLight.shadow.mapSize.x !== smSize) {
      this.sunLight.shadow.mapSize.set(smSize, smSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }

    this.updatePostProcessingFlags();
    this.onResize();
  }

  private updatePostProcessingFlags(): void {
    const useComposer = !this.isSoftwareGl && this.quality !== 'low' && Boolean(this.composer);
    if (useComposer && this.bokehPass) {
      const inMenu = this.sceneMode === 'showcase' || this.sceneMode === 'trucks';
      this.bokehPass.enabled = inMenu && (this.quality === 'high' || this.quality === 'ultra');
    }
    if (useComposer && this.bloomPass) {
      this.bloomPass.strength = this.quality === 'ultra' ? 0.38 : this.quality === 'high' ? 0.32 : 0.22;
    }
  }

  public unlockAudio(): void {
    this.audio.unlock();
  }

  public updateAudioSettings(next: AudioSettings): void {
    this.audio.updateSettings(next);
  }

  public playClick(): void {
    this.audio.playClick();
  }

  public setInput(next: Partial<ControlInput>): void {
    Object.assign(this.input, next);
  }

  public clearInput(): void {
    this.input.left = false;
    this.input.right = false;
    this.input.throttle = false;
    this.input.brakeReverse = false;
    this.audio.setHorn(false);
  }

  public setHorn(on: boolean): void {
    if (on) this.audio.unlock();
    this.audio.setHorn(on);
  }

  public toggleCamera(): CameraMode {
    this.cameraMode = this.cameraMode === 'chase' ? 'driver' : 'chase';
    this.audio.playClick();
    return this.cameraMode;
  }

  public setPaused(p: boolean): void {
    this.paused = p;
    if (p) {
      this.clearInput();
      this.audio.updateDriving(false, 0, 0, 0, false, false, false, 0, 0.2);
    }
  }

  private clearFallenLogs(): void {
    while (this.fallenLogWorldGroup.children.length > 0) {
      this.fallenLogWorldGroup.remove(this.fallenLogWorldGroup.children[0]);
    }
  }

  private disposeActiveWorld(): void {
    if (this.activeWorld) {
      this.scene.remove(this.activeWorld.group);
      this.activeWorld.dispose();
      this.activeWorld = null;
    }
  }

  private disposeShowcase(): void {
    if (this.showcase) {
      this.scene.remove(this.showcase.group);
      this.showcase.dispose();
      this.showcase = null;
    }
  }

  public setShowcaseTruck(spec: TruckSpec): void {
    this.currentTruckSpec = spec;
    if (this.activeTruck) {
      this.scene.remove(this.activeTruck.root);
      this.activeTruck.dispose();
      this.activeTruck = null;
    }
    this.clearFallenLogs();
    this.activeTruck = buildTruck(spec, this.textures, this.isSoftwareGl);
    this.scene.add(this.activeTruck.root);
    this.activeTruck.root.position.set(0, 0, 0);
    this.activeTruck.root.rotation.set(0, 0, 0);
    this.activeTruck.setLights(this.currentLevel.timeOfDay === 'night' || this.currentLevel.timeOfDay === 'dusk', false, false);
  }

  public enterShowcaseMode(forTrucksGarage = false): void {
    this.isPlaying = false;
    this.gameEnded = false;
    this.paused = false;
    this.clearInput();
    this.clearFallenLogs();
    this.disposeActiveWorld();

    if (!this.showcase) {
      this.showcase = buildShowcaseWorld(this.textures, this.quality);
      this.scene.add(this.showcase.group);
    }

    const sky = this.showcase.skyInfo;
    this.scene.fog = new THREE.FogExp2(sky.fogColor.getHex(), 0.0022);
    this.hemiLight.color.setHex(sky.hemiSky);
    this.hemiLight.groundColor.setHex(sky.hemiGround);
    this.hemiLight.intensity = sky.hemiIntensity;
    this.sunLight.color.setHex(sky.sunColor);
    this.sunLight.intensity = sky.sunIntensity;
    this.sunLight.position.copy(sky.sunDir).multiplyScalar(90);
    this.sunLight.target.position.set(0, 0, 0);

    if (this.activeTruck) {
      this.activeTruck.root.position.set(0, 0, 0);
      this.activeTruck.root.rotation.set(0, 0.35, 0);
      this.activeTruck.bodyGroup.rotation.set(0, 0, 0);
      this.activeTruck.resetLogs();
      this.activeTruck.setLights(false, false, false);
    }

    this.sceneMode = forTrucksGarage ? 'trucks' : 'showcase';
    this.cameraMode = 'chase';
    this.updatePostProcessingFlags();
    this.audio.updateDriving(false, 0, 0, 0, false, false, false, 0, 0.15);
  }

  public loadLevel(level: LevelConfig, truckSpec: TruckSpec): void {
    this.currentLevel = level;
    this.currentTruckSpec = truckSpec;
    this.isPlaying = false;
    this.gameEnded = false;
    this.paused = false;
    this.clearInput();
    this.clearFallenLogs();
    this.disposeShowcase();
    this.disposeActiveWorld();

    // Build full procedural 3D mountain level
    const built = buildLevelWorld(level, this.textures, this.quality);
    this.activeWorld = built.world;
    this.scene.add(built.world.group);

    // Apply atmospheric fog & lighting matching time-of-day + weather
    const sky = built.skyInfo;
    this.scene.fog = new THREE.FogExp2(sky.fogColor.getHex(), level.fogDensity);
    this.hemiLight.color.setHex(sky.hemiSky);
    this.hemiLight.groundColor.setHex(sky.hemiGround);
    this.hemiLight.intensity = sky.hemiIntensity;
    this.sunLight.color.setHex(sky.sunColor);
    this.sunLight.intensity = sky.sunIntensity;

    // Build selected truck fresh
    this.setShowcaseTruck(truckSpec);
    this.resetLevelPhysics();

    this.sceneMode = 'level';
    this.updatePostProcessingFlags();
  }

  public startDriving(): void {
    this.isPlaying = true;
    this.paused = false;
    this.gameEnded = false;
    this.elapsedSec = 0;
    this.audio.unlock();
  }

  public restartLevel(): void {
    this.clearFallenLogs();
    this.resetLevelPhysics();
    this.isPlaying = true;
    this.paused = false;
    this.gameEnded = false;
    this.clearInput();
  }

  private resetLevelPhysics(): void {
    this.sPos = 14;
    this.lateral = 0;
    this.yawOffset = 0;
    this.speed = 0;
    this.lateralVel = 0;
    this.steerAngle = 0;
    this.wheelSpin = 0;
    this.gear = 'D';
    this.reverseHoldTimer = 0;
    this.chassisPitch = 0;
    this.chassisRoll = 0;
    this.suspBounce = 0;
    this.suspVel = 0;
    this.elapsedSec = 0;
    this.isSkidding = false;
    this.isBraking = false;
    this.offRoadWarning = false;
    this.falling = false;
    this.fallTimer = 0;
    this.cameraShake = 0;
    this.hitCooldown = 0;

    if (this.activeTruck) {
      this.activeTruck.resetLogs();
      const nightOn = this.currentLevel.timeOfDay === 'night' || this.currentLevel.timeOfDay === 'dusk' || this.currentLevel.weather === 'fog';
      this.activeTruck.setLights(nightOn, false, false);
    }
    this.placeTruckOnRoad();
    this.snapCameraBehindTruck();
  }

  private placeTruckOnRoad(): void {
    if (!this.activeWorld || !this.activeTruck) return;
    const smp = this.activeWorld.sampleAtS(this.sPos);
    const pos = _v1.copy(smp.pos).addScaledVector(smp.right, this.lateral);
    this.activeTruck.root.position.copy(pos);

    const roadYaw = Math.atan2(smp.tangent.x, smp.tangent.z);
    this.activeTruck.root.rotation.order = 'YXZ';
    this.activeTruck.root.rotation.set(-smp.pitch, roadYaw + this.yawOffset, 0);
  }

  private snapCameraBehindTruck(): void {
    if (!this.activeTruck) return;
    const back = _v1.set(0, 0, -1).applyQuaternion(this.activeTruck.root.quaternion);
    this.camSmoothedPos.copy(this.activeTruck.root.position).addScaledVector(back, 14.5).add(_v2.set(0, 5.4, 0));
    this.camSmoothedTarget.copy(this.activeTruck.root.position).add(_v2.set(0, 2.2, 0));
    this.camera.position.copy(this.camSmoothedPos);
    this.camera.lookAt(this.camSmoothedTarget);
  }

  private stepPhysics(dt: number): void {
    if (!this.activeWorld || !this.activeTruck || !this.isPlaying || this.paused || this.gameEnded) return;

    this.elapsedSec += dt;
    if (this.hitCooldown > 0) this.hitCooldown -= dt;

    const spec = this.currentTruckSpec;
    const lvl = this.currentLevel;

    // Free-fall physics after driving off mountain cliff or flipping
    if (this.falling) {
      this.fallTimer += dt;
      this.fallVel.y -= 18.0 * dt;
      this.fallPos.addScaledVector(this.fallVel, dt);
      this.activeTruck.root.position.copy(this.fallPos);
      this.activeTruck.root.rotation.x += this.fallRotVel.x * dt;
      this.activeTruck.root.rotation.y += this.fallRotVel.y * dt;
      this.activeTruck.root.rotation.z += this.fallRotVel.z * dt;

      // Update already-fallen logs too
      this.updateFallenLogs(dt);

      if (this.fallTimer > 2.15) {
        const smp = this.activeWorld.sampleAtS(this.sPos);
        const reason: FailReason = smp.isBridge ? 'river' : Math.abs(this.activeTruck.root.rotation.z) > 1.2 ? 'flip' : 'cliff';
        this.triggerFail(reason);
      }
      return;
    }

    const smp = this.activeWorld.sampleAtS(this.sPos);
    const maxSpeedMs = spec.maxSpeedKmh / 3.6;
    const maxRevMs = 22 / 3.6;

    // Effective grip (drops realistically on rain/snow/blizzard & gravel shoulders)
    const onShoulder = Math.abs(this.lateral) > smp.halfWidth - 1.1;
    const grip = THREE.MathUtils.clamp(lvl.gripMultiplier * spec.gripBonus * (onShoulder ? 0.8 : 1.0), 0.42, 1.35);

    // Smart Brake-Before-Reverse gear state machine
    let driveForce = 0;
    let brakeDrag = 0;
    this.isBraking = false;
    let throttleActive = 0;

    if (this.gear === 'D') {
      if (this.input.throttle) {
        throttleActive = 1;
        const speedRatio = Math.max(0, this.speed / maxSpeedMs);
        const torqueCurve = Math.max(0.18, 1.0 - speedRatio * 0.78);
        driveForce = spec.engineForce * torqueCurve * Math.min(1.05, grip + 0.15);
      }
      if (this.input.brakeReverse) {
        if (this.speed > 0.55) {
          this.isBraking = true;
          brakeDrag = spec.brakeForce * Math.min(1.1, grip + 0.18);
          this.reverseHoldTimer = 0;
        } else {
          this.speed = Math.max(0, this.speed - 4.0 * dt);
          this.reverseHoldTimer += dt;
          if (this.reverseHoldTimer > 0.28) {
            this.gear = 'R';
            this.reverseHoldTimer = 0;
          }
        }
      } else {
        this.reverseHoldTimer = 0;
      }
    } else {
      // Gear === 'R'
      if (this.input.brakeReverse) {
        throttleActive = 0.8;
        const revRatio = Math.max(0, -this.speed / maxRevMs);
        driveForce = -spec.engineForce * 0.55 * Math.max(0.15, 1.0 - revRatio);
      }
      if (this.input.throttle) {
        if (this.speed < -0.5) {
          this.isBraking = true;
          brakeDrag = spec.brakeForce;
        } else {
          this.speed = 0;
          this.gear = 'D';
        }
      }
    }

    // Slope gravity force (uphill slows heavy trucks, downhill accelerates them!)
    const gravitySlope = -spec.massKg * 9.81 * Math.sin(smp.pitch);
    const aeroDrag = 0.5 * 1.2 * 6.5 * this.speed * Math.abs(this.speed);
    const rollResist = this.speed * (onShoulder ? 2200 : 620);

    let netForce = driveForce + gravitySlope - aeroDrag - rollResist;
    if (brakeDrag > 0) {
      netForce -= Math.sign(this.speed) * brakeDrag;
    }

    const prevSpeed = this.speed;
    this.speed += (netForce / spec.massKg) * dt;
    // Prevent braking from oscillating across zero
    if (this.isBraking && Math.sign(this.speed) !== Math.sign(prevSpeed) && prevSpeed !== 0) {
      this.speed = 0;
    }
    this.speed = THREE.MathUtils.clamp(this.speed, -maxRevMs, maxSpeedMs * 1.12);

    // Steering response with weight & speed sensitivity
    const steerInput = (this.input.left ? 1 : 0) - (this.input.right ? 1 : 0);
    const maxSteer = 0.52;
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, steerInput * maxSteer, 7.5, dt);

    const turnRate = (this.speed / 6.8) * Math.tan(this.steerAngle);
    this.yawOffset += turnRate * dt;
    // Curve naturally rotates road beneath truck
    this.yawOffset -= smp.curvature * this.speed * dt;
    this.yawOffset = THREE.MathUtils.clamp(this.yawOffset, -1.25, 1.25);

    // Lateral velocity & realistic skidding on wet/icy roads
    const desiredLat = -Math.sin(this.yawOffset) * this.speed;
    const latDamp = Math.max(2.2, grip * 8.2);
    this.lateralVel = THREE.MathUtils.damp(this.lateralVel, desiredLat, latDamp, dt);
    const slipSpeed = Math.abs(desiredLat - this.lateralVel);
    this.isSkidding = (slipSpeed > 1.35 || (this.isBraking && grip < 0.72 && Math.abs(this.speed) > 9)) && Math.abs(this.speed) > 4;

    // Advance along road spline
    const ds = Math.cos(this.yawOffset) * this.speed * dt;
    this.sPos = Math.max(4, this.sPos + ds);
    this.lateral += this.lateralVel * dt;

    // Gently pull nose back when steering straight & moving forward
    if (steerInput === 0 && Math.abs(this.speed) > 2) {
      this.yawOffset = THREE.MathUtils.damp(this.yawOffset, 0, 1.45, dt);
    }

    // Check road edges, guardrails, and cliff drops!
    const safeHalf = smp.halfWidth - spec.width * 0.42;
    this.offRoadWarning = Math.abs(this.lateral) > safeHalf - 0.35;

    const hitLeftEdge = this.lateral < -safeHalf - 0.6;
    const hitRightEdge = this.lateral > safeHalf + 0.6;

    if (hitLeftEdge || hitRightEdge) {
      const side = hitRightEdge ? 1 : -1;
      const hasGuard = side === -1 ? smp.guardLeft : smp.guardRight;
      if (hasGuard || side !== smp.cliffSide) {
        // Scrape/bounce off guardrail or mountain wall
        this.lateral = THREE.MathUtils.clamp(this.lateral, -safeHalf - 0.45, safeHalf + 0.45);
        this.yawOffset *= 0.45;
        this.lateralVel = -side * 1.6;
        if (Math.abs(this.speed) > 4.5 && this.hitCooldown <= 0) {
          this.hitCooldown = 0.45;
          this.speed *= 0.68;
          this.cameraShake = 0.42;
          this.audio.playCrash(Math.min(1, Math.abs(this.speed) / 22));
          this.joltLogs(1.65, side * 1.4);
        }
      } else {
        // Unguarded cliff drop! Trigger dramatic mountain tumble
        this.startCliffFall(side);
        return;
      }
    }

    // Check on-road boulder obstacle collisions
    if (this.hitCooldown <= 0) {
      for (const obs of this.activeWorld.obstacles) {
        if (Math.abs(obs.s - this.sPos) < 3.6) {
          const dLat = Math.abs(obs.lateralOffset - this.lateral);
          if (dLat < obs.radius + spec.width * 0.46) {
            this.hitCooldown = 0.65;
            const impact = Math.max(0.4, Math.abs(this.speed) / 14);
            this.speed *= 0.35;
            this.suspVel += 2.6 * impact;
            this.cameraShake = 0.62;
            this.audio.playCrash(Math.min(1, impact));
            this.joltLogs(2.4 * impact, (this.lateral < obs.lateralOffset ? -1 : 1) * 1.9);
            // Push truck slightly away from boulder center
            this.lateral += (this.lateral < obs.lateralOffset ? -1 : 1) * 0.55;
            break;
          }
        }
      }
    }

    // Suspension bounce & body pitch/roll kinematics
    const longAccel = (this.speed - prevSpeed) / Math.max(0.001, dt);
    const roadBumpForce =
      (onShoulder ? 2.4 : 0.65) *
      Math.min(1.5, Math.abs(this.speed) / 14) *
      (Math.sin(this.sPos * 1.8) * 0.6 + Math.cos(this.sPos * 4.1) * 0.4);
    this.suspVel += (roadBumpForce - this.suspBounce * 32 - this.suspVel * 6.5) * dt;
    this.suspBounce = THREE.MathUtils.clamp(this.suspBounce + this.suspVel * dt, -0.18, 0.18);

    const targetPitch = THREE.MathUtils.clamp(-longAccel * 0.012, -0.09, 0.09);
    const latG = (this.speed * this.steerAngle * 0.55) / 9.81;
    const targetRoll = THREE.MathUtils.clamp(-latG * 0.48, -0.22, 0.22);
    this.chassisPitch = THREE.MathUtils.damp(this.chassisPitch, targetPitch, 7, dt);
    this.chassisRoll = THREE.MathUtils.damp(this.chassisRoll, targetRoll, 7, dt);

    // Update wheel spin & steering visual pivots
    const wheelR = spec.style === 'heavy8x8' ? 0.64 : spec.style === 'armored' ? 0.62 : 0.58;
    this.wheelSpin += (this.speed / wheelR) * dt;
    this.activeTruck.wheels.forEach((w) => {
      w.rotation.x = this.wheelSpin;
    });
    this.activeTruck.steerPivots.forEach((p) => {
      p.rotation.y = this.steerAngle;
    });
    this.activeTruck.steeringWheelMesh.rotation.z = -this.steerAngle * 3.8;

    // Position truck & animate suspended body
    this.placeTruckOnRoad();
    this.activeTruck.bodyGroup.position.y = this.suspBounce;
    this.activeTruck.bodyGroup.rotation.set(this.chassisPitch, 0, this.chassisRoll);

    // Update headlights / brake lights / reverse lights
    const nightOn = lvl.timeOfDay === 'night' || lvl.timeOfDay === 'dusk' || lvl.weather === 'fog';
    this.activeTruck.setLights(nightOn, this.isBraking, this.gear === 'R');

    // Update dynamic log cargo physics
    const cornerForce = -latG * 3.6 + (this.isSkidding ? Math.sin(this.totalTime * 19) * 1.4 : 0);
    const bumpForce = Math.abs(roadBumpForce) * 0.8 + (this.isBraking ? 1.5 : 0);
    this.stepLogs(dt, cornerForce, bumpForce);
    this.updateFallenLogs(dt);

    // Update sound engine
    const speedKmh = Math.abs(this.speed) * 3.6;
    const rpmRatio = THREE.MathUtils.clamp((speedKmh % 26) / 26 * 0.65 + (speedKmh / spec.maxSpeedKmh) * 0.35, 0.08, 1.0);
    const rainAmt = lvl.weather === 'rain' ? 1 : 0;
    const windAmt = lvl.weather === 'blizzard' ? 1 : lvl.weather === 'snow' ? 0.6 : lvl.weather === 'rain' ? 0.55 : 0.25;
    this.audio.updateDriving(
      true,
      speedKmh,
      throttleActive,
      rpmRatio,
      this.gear === 'R' && this.speed < -0.2,
      this.isBraking,
      this.isSkidding,
      rainAmt,
      windAmt,
    );

    // Check Delivery completion!
    if (this.sPos >= this.activeWorld.totalLength - 10) {
      this.triggerDelivered();
    }
  }

  private joltLogs(verticalImpulse: number, lateralImpulse: number): void {
    if (!this.activeTruck) return;
    const stab = this.currentTruckSpec.cargoStability;
    for (const log of this.activeTruck.logs) {
      if (log.fallen) continue;
      const heightFactor = 0.65 + (log.baseLocalPos.y - 1.2) * 0.48;
      log.velX += (lateralImpulse / stab) * heightFactor * (0.75 + Math.random() * 0.5);
      log.velY += (verticalImpulse / stab) * heightFactor * (0.7 + Math.random() * 0.6);
      log.integrity = Math.max(0, log.integrity - 0.14 * (verticalImpulse / stab));
    }
    this.audio.playLogRattle(Math.min(1, verticalImpulse / 2));
  }

  private stepLogs(dt: number, lateralForce: number, bumpForce: number): void {
    if (!this.activeTruck) return;
    const stab = this.currentTruckSpec.cargoStability;
    let remaining = 0;

    for (const log of this.activeTruck.logs) {
      if (log.fallen) continue;
      remaining++;

      const rowFactor = 0.55 + Math.max(0, log.baseLocalPos.y - 1.35) * 0.65;
      const accelX = (lateralForce / stab) * rowFactor - log.shakeX * 26 - log.velX * 4.5;
      const accelY =
        (Math.sin(this.totalTime * 17 + log.baseLocalPos.x * 5) * bumpForce * 0.55) / stab -
        log.shakeY * 34 -
        log.velY * 5.2;

      log.velX += accelX * dt;
      log.velY += accelY * dt;
      log.shakeX += log.velX * dt;
      log.shakeY += log.velY * dt;
      log.tiltZ = THREE.MathUtils.clamp(log.shakeX * 0.35, -0.4, 0.4);
      log.tiltX = THREE.MathUtils.clamp(log.velY * 0.08, -0.22, 0.22);

      // Apply visual rattle transform
      log.mesh.position.set(
        log.baseLocalPos.x + log.shakeX,
        log.baseLocalPos.y + Math.max(-0.04, log.shakeY),
        log.baseLocalPos.z,
      );
      log.mesh.rotation.x = log.tiltX;
      log.mesh.rotation.y = log.tiltZ * 0.25;

      // Occasional wooden rattle audio
      const shakeMag = Math.abs(log.shakeX) + Math.abs(log.shakeY);
      if (shakeMag > 0.14 && Math.random() < 0.08) {
        this.audio.playLogRattle(Math.min(1, shakeMag * 2.2));
      }

      // Eject log if it slips violently out of stanchion cradle!
      if (Math.abs(log.shakeX) > 0.52 || log.integrity <= 0.02) {
        this.ejectLog(log, Math.sign(log.shakeX || lateralForce || 1));
        remaining--;
      }
    }

    if (remaining === 0 && !this.gameEnded) {
      this.triggerFail('cargo');
    }
  }

  private ejectLog(log: BuiltTruck['logs'][number], side: number): void {
    if (!this.activeTruck || log.fallen) return;
    log.fallen = true;
    log.integrity = 0;

    // Transfer log seamlessly into world space
    log.mesh.getWorldPosition(log.worldPos);
    log.mesh.getWorldQuaternion(_quat1);
    this.fallenLogWorldGroup.add(log.mesh);
    log.mesh.position.copy(log.worldPos);
    log.mesh.quaternion.copy(_quat1);

    // Give outward tumble velocity matching truck momentum
    const fwd = _v2.set(0, 0, 1).applyQuaternion(this.activeTruck.root.quaternion);
    const rgt = _v3.set(1, 0, 0).applyQuaternion(this.activeTruck.root.quaternion);
    log.worldVel
      .copy(fwd)
      .multiplyScalar(this.speed * 0.55)
      .addScaledVector(rgt, side * (2.6 + Math.random() * 2.2));
    log.worldVel.y = 2.6 + Math.random() * 1.4;
    log.worldRotVel.set(
      (Math.random() - 0.5) * 3.5,
      (Math.random() - 0.5) * 2.0,
      side * (2.8 + Math.random() * 2.0),
    );
    this.audio.playLogFall();
  }

  private updateFallenLogs(dt: number): void {
    if (!this.activeTruck || !this.activeWorld) return;
    for (const log of this.activeTruck.logs) {
      if (!log.fallen) continue;
      if (log.worldPos.y < -120) continue;

      log.worldVel.y -= 15.0 * dt;
      log.worldPos.addScaledVector(log.worldVel, dt);
      log.mesh.position.copy(log.worldPos);
      log.mesh.rotation.x += log.worldRotVel.x * dt;
      log.mesh.rotation.y += log.worldRotVel.y * dt;
      log.mesh.rotation.z += log.worldRotVel.z * dt;

      const groundY = this.activeWorld.sampleAtS(this.sPos).pos.y - 0.4;
      if (log.worldPos.y < groundY && Math.abs(this.lateral) < 10) {
        log.worldPos.y = groundY;
        log.worldVel.y *= -0.32;
        log.worldVel.x *= 0.78;
        log.worldVel.z *= 0.78;
        log.worldRotVel.multiplyScalar(0.82);
      }
    }
  }

  private startCliffFall(side: number): void {
    if (!this.activeTruck) return;
    this.falling = true;
    this.fallTimer = 0;
    this.fallPos.copy(this.activeTruck.root.position);
    const fwd = _v2.set(0, 0, 1).applyQuaternion(this.activeTruck.root.quaternion);
    const rgt = _v3.set(1, 0, 0).applyQuaternion(this.activeTruck.root.quaternion);
    this.fallVel
      .copy(fwd)
      .multiplyScalar(Math.max(4, Math.abs(this.speed)))
      .addScaledVector(rgt, side * 5.2);
    this.fallVel.y = 1.6;
    this.fallRotVel.set(0.65, side * 0.45, -side * 1.9);
    this.cameraShake = 0.85;
    this.audio.playCrash(1.0);
    this.joltLogs(3.5, side * 3.0);
  }

  private getCargoStats(): { remaining: number; total: number; condition: number } {
    if (!this.activeTruck) return { remaining: 0, total: 1, condition: 0 };
    const total = this.activeTruck.logs.length;
    let remaining = 0;
    let sumInt = 0;
    for (const log of this.activeTruck.logs) {
      if (!log.fallen) {
        remaining++;
        sumInt += log.integrity;
      }
    }
    return {
      remaining,
      total,
      condition: Math.round((sumInt / Math.max(1, total)) * 100),
    };
  }

  private triggerDelivered(): void {
    if (this.gameEnded) return;
    this.gameEnded = true;
    this.isPlaying = false;
    this.clearInput();
    this.audio.playDeliverySuccess();

    const cargo = this.getCargoStats();
    let stars = 1;
    if (cargo.remaining >= Math.ceil(cargo.total * 0.65)) stars = 2;
    if (cargo.remaining >= cargo.total - 1 && this.elapsedSec <= this.currentLevel.targetTimeSec * 1.2) {
      stars = 3;
    }

    this.callbacks.onDelivered({
      levelId: this.currentLevel.id,
      stars,
      logsRemaining: cargo.remaining,
      logsTotal: cargo.total,
      cargoCondition: cargo.condition,
      elapsedSec: this.elapsedSec,
      targetTimeSec: this.currentLevel.targetTimeSec,
      isNewBest: false,
      unlockedNext: this.currentLevel.id < 20,
    });
  }

  private triggerFail(reason: FailReason): void {
    if (this.gameEnded) return;
    this.gameEnded = true;
    this.isPlaying = false;
    this.clearInput();
    this.audio.playCrash(0.85);

    const cargo = this.getCargoStats();
    const distLeft = this.activeWorld ? Math.max(0, this.activeWorld.totalLength - this.sPos) : 0;
    this.callbacks.onFailed({
      levelId: this.currentLevel.id,
      reason,
      distanceLeftMeters: distLeft,
      cargoCondition: cargo.condition,
    });
  }

  private updateCamera(dt: number): void {
    if (this.sceneMode === 'showcase' || this.sceneMode === 'trucks') {
      // Smooth slow orbit around showcase truck
      this.menuOrbitAngle += dt * (this.sceneMode === 'trucks' ? 0.34 : 0.22);
      const radius = this.sceneMode === 'trucks' ? 12.6 : 13.8;
      const height = this.sceneMode === 'trucks' ? 4.1 : 4.6;
      const targetOffsetX = this.sceneMode === 'trucks' ? -1.4 : 0;
      const camX = Math.sin(this.menuOrbitAngle) * radius;
      const camZ = Math.cos(this.menuOrbitAngle) * radius;
      _desiredCamPos.set(camX, height, camZ);
      _lookTarget.set(targetOffsetX, 1.9, 0.3);
      this.camera.position.lerp(_desiredCamPos, 1 - Math.exp(-5 * dt));
      this.camera.lookAt(_lookTarget);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 46, 5, dt);
      this.camera.updateProjectionMatrix();
      if (this.showcase) {
        this.showcase.sunFlare.position.copy(this.camera.position).addScaledVector(this.showcase.skyInfo.sunDir, 800);
      }
      return;
    }

    if (!this.activeTruck || !this.activeWorld) return;

    if (this.cameraMode === 'driver' && !this.falling) {
      // First-person cab driver camera
      this.activeTruck.driverCamAnchor.getWorldPosition(_desiredCamPos);
      _quat2.copy(this.activeTruck.root.quaternion);
      this.camera.position.copy(_desiredCamPos);
      const fwd = _v1.set(0, -0.05, 22).applyQuaternion(_quat2);
      _lookTarget.copy(_desiredCamPos).add(fwd);
      this.camera.lookAt(_lookTarget);
      const targetFov = 64 + Math.min(8, Math.abs(this.speed) * 0.28);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    // Dynamic behind-truck chase camera
    const speedRatio = Math.min(1, Math.abs(this.speed) / 26);
    const back = _v1.set(0, 0, -1).applyQuaternion(this.activeTruck.root.quaternion);
    const chaseDist = 14.2 + speedRatio * 2.2;
    const chaseHeight = 5.4 + speedRatio * 0.6;
    _desiredCamPos.copy(this.activeTruck.root.position).addScaledVector(back, chaseDist);
    _desiredCamPos.y += chaseHeight;

    // Gentle camera shake on boulder impacts / rough terrain
    if (this.cameraShake > 0.01) {
      _desiredCamPos.x += (Math.random() - 0.5) * this.cameraShake * 0.7;
      _desiredCamPos.y += (Math.random() - 0.5) * this.cameraShake * 0.5;
      this.cameraShake *= Math.exp(-8 * dt);
    }

    const fwdTarget = _v2.set(0, 0, 1).applyQuaternion(this.activeTruck.root.quaternion);
    _lookTarget.copy(this.activeTruck.root.position).addScaledVector(fwdTarget, 4.5);
    _lookTarget.y += 2.1;

    this.camSmoothedPos.lerp(_desiredCamPos, 1 - Math.exp(-7.5 * dt));
    this.camSmoothedTarget.lerp(_lookTarget, 1 - Math.exp(-10 * dt));
    this.camera.position.copy(this.camSmoothedPos);
    this.camera.lookAt(this.camSmoothedTarget);

    // Subtle dynamic FOV widening at speed
    const targetFov = 58 + speedRatio * 10;
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
    this.camera.updateProjectionMatrix();

    // Keep shadow frustum tightly centered around the truck for razor-sharp shadows across 5km!
    this.sunLight.position
      .copy(this.activeTruck.root.position)
      .addScaledVector(this.activeWorld.sunDirection, 68);
    this.sunLight.target.position.copy(this.activeTruck.root.position);
  }

  private emitHud(): void {
    if (!this.activeWorld || !this.activeTruck) return;
    const now = performance.now();
    if (now - this.lastHudEmit < 60) return;
    this.lastHudEmit = now;

    const cargo = this.getCargoStats();
    const smp = this.activeWorld.sampleAtS(this.sPos);
    const total = this.activeWorld.totalLength;
    const left = Math.max(0, total - this.sPos);
    const speedKmh = Math.abs(this.speed) * 3.6;

    this.callbacks.onHudUpdate({
      speedKmh,
      gear: this.gear,
      rpmRatio: THREE.MathUtils.clamp(speedKmh / this.currentTruckSpec.maxSpeedKmh, 0.08, 1),
      distanceLeftMeters: left,
      totalDistanceMeters: total,
      progress: THREE.MathUtils.clamp(this.sPos / Math.max(1, total), 0, 1),
      cargoCondition: cargo.condition,
      logsRemaining: cargo.remaining,
      logsTotal: cargo.total,
      elapsedSec: this.elapsedSec,
      cameraMode: this.cameraMode,
      isSkidding: this.isSkidding,
      isBraking: this.isBraking,
      offRoadWarning: this.offRoadWarning,
      slopePercent: Math.round(Math.tan(smp.pitch) * 100),
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.totalTime += dt;

    if (this.sceneMode === 'level' && !this.paused) {
      // Sub-step physics for crisp slope/cargo stability
      const subSteps = 2;
      const sdt = dt / subSteps;
      for (let i = 0; i < subSteps; i++) {
        this.stepPhysics(sdt);
      }
      if (this.activeWorld) {
        const wind = this.currentLevel.weather === 'blizzard' ? 1.0 : this.currentLevel.weather === 'snow' ? 0.5 : 0.25;
        this.activeWorld.update(this.totalTime, dt, this.camera.position, wind);
      }
      this.emitHud();
    }

    this.updateCamera(dt);

    // Render using post-processing composer on GPU (Medium/High/Ultra), direct render on Low or software WebGL
    const useComposer = !this.isSoftwareGl && this.quality !== 'low' && this.composer;
    if (useComposer) {
      this.composer!.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private onResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(Math.max(1, w * 0.5), Math.max(1, h * 0.5));
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.boundResize);

    this.audio.dispose();
    this.clearFallenLogs();
    this.disposeShowcase();
    this.disposeActiveWorld();
    if (this.activeTruck) {
      this.activeTruck.dispose();
      this.activeTruck = null;
    }
    this.textures.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
