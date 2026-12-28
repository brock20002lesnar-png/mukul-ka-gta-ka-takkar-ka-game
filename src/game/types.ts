export type ScreenMode =
  | 'initial-loading'
  | 'home'
  | 'levels'
  | 'trucks'
  | 'settings'
  | 'level-loading'
  | 'playing'
  | 'paused'
  | 'delivered'
  | 'failed'
  | 'quit';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export type CameraMode = 'chase' | 'driver';

export type GearMode = 'D' | 'R';

export type TimeOfDay = 'morning' | 'day' | 'dusk' | 'night';

export type WeatherType = 'clear' | 'fog' | 'rain' | 'snow' | 'blizzard';

export type FailReason = 'cliff' | 'flip' | 'cargo' | 'river';

export interface TruckSpec {
  id: string;
  name: string;
  tagline: string;
  style: 'cabover' | 'conventional' | 'armored' | 'heavy8x8';
  primaryColor: number;
  secondaryColor: number;
  accentColor: number;
  chromeLevel: number;
  wheelConfig: '4x4' | '6x4' | '6x6' | '8x8';
  axleOffsets: number[];
  maxSpeedKmh: number;
  engineForce: number;
  brakeForce: number;
  massKg: number;
  gripBonus: number;
  cargoStability: number;
  logCount: number;
  statSpeed: number; // 0-100 display bar
  statPower: number;
  statBraking: number;
  statStability: number;
  width: number;
  length: number;
}

export const TRUCKS: TruckSpec[] = [
  {
    id: 'boreal-4x4',
    name: 'Boreal 4x4',
    tagline: 'Agile cab-over forestry utility truck',
    style: 'cabover',
    primaryColor: 0x3b5241,
    secondaryColor: 0xd8cdb8,
    accentColor: 0xe68a2e,
    chromeLevel: 0.45,
    wheelConfig: '4x4',
    axleOffsets: [2.5, -2.4],
    maxSpeedKmh: 76,
    engineForce: 46000,
    brakeForce: 62000,
    massKg: 9800,
    gripBonus: 1.0,
    cargoStability: 1.0,
    logCount: 7,
    statSpeed: 64,
    statPower: 60,
    statBraking: 70,
    statStability: 68,
    width: 2.5,
    length: 8.6,
  },
  {
    id: 'cascade-6x4',
    name: 'Cascade 6x4',
    tagline: 'Long-nose highway timber hauler',
    style: 'conventional',
    primaryColor: 0xc25921,
    secondaryColor: 0x1d2329,
    accentColor: 0xf4c430,
    chromeLevel: 0.85,
    wheelConfig: '6x4',
    axleOffsets: [3.3, -1.6, -3.15],
    maxSpeedKmh: 86,
    engineForce: 60000,
    brakeForce: 72000,
    massKg: 11800,
    gripBonus: 1.08,
    cargoStability: 1.12,
    logCount: 8,
    statSpeed: 76,
    statPower: 78,
    statBraking: 76,
    statStability: 78,
    width: 2.58,
    length: 9.8,
  },
  {
    id: 'summit-6x6',
    name: 'Summit 6x6',
    tagline: 'All-wheel armored ridge climber',
    style: 'armored',
    primaryColor: 0x2f3b47,
    secondaryColor: 0x181f26,
    accentColor: 0xf0b429,
    chromeLevel: 0.65,
    wheelConfig: '6x6',
    axleOffsets: [3.1, -1.5, -3.1],
    maxSpeedKmh: 92,
    engineForce: 74000,
    brakeForce: 88000,
    massKg: 13200,
    gripBonus: 1.24,
    cargoStability: 1.24,
    logCount: 9,
    statSpeed: 82,
    statPower: 88,
    statBraking: 86,
    statStability: 88,
    width: 2.66,
    length: 10.2,
  },
  {
    id: 'ironwood-8x8',
    name: 'Ironwood 8x8',
    tagline: 'Twin-steer mountain heavy titan',
    style: 'heavy8x8',
    primaryColor: 0x992424,
    secondaryColor: 0x1c2026,
    accentColor: 0xe5e7eb,
    chromeLevel: 0.95,
    wheelConfig: '8x8',
    axleOffsets: [3.55, 1.95, -1.65, -3.25],
    maxSpeedKmh: 102,
    engineForce: 92000,
    brakeForce: 108000,
    massKg: 15200,
    gripBonus: 1.38,
    cargoStability: 1.36,
    logCount: 10,
    statSpeed: 94,
    statPower: 96,
    statBraking: 94,
    statStability: 95,
    width: 2.74,
    length: 11.2,
  },
];

export interface LevelConfig {
  id: number;
  name: string;
  lengthMeters: number;
  roadWidth: number;
  turnStrength: number;
  turnFrequency: number;
  maxSlope: number;
  cliffRisk: number; // 0 to 1 (controls guardrail gaps and drop depth)
  boulderDensity: number; // obstacle boulders on road
  bridgeCount: number;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  fogDensity: number;
  gripMultiplier: number; // 1.0 dry, 0.72 rain, 0.62 snow, 0.54 blizzard
  seed: number;
  targetTimeSec: number;
  description: string;
}

export interface AudioSettings {
  enabled: boolean;
  masterVolume: number; // 0-1
  engineVolume: number; // 0-1
  effectsVolume: number; // 0-1
  ambienceVolume: number; // 0-1
}

export interface SaveData {
  unlockedLevel: number; // 1..20
  stars: Record<number, number>;
  bestTimes: Record<number, number>;
  selectedTruckId: string;
  selectedLevelId: number;
  graphics: GraphicsQuality;
  audio: AudioSettings;
}

export interface HudState {
  speedKmh: number;
  gear: GearMode;
  rpmRatio: number;
  distanceLeftMeters: number;
  totalDistanceMeters: number;
  progress: number; // 0..1
  cargoCondition: number; // 0..100
  logsRemaining: number;
  logsTotal: number;
  elapsedSec: number;
  cameraMode: CameraMode;
  isSkidding: boolean;
  isBraking: boolean;
  offRoadWarning: boolean;
  slopePercent: number;
}

export interface DeliveryResult {
  levelId: number;
  stars: number;
  logsRemaining: number;
  logsTotal: number;
  cargoCondition: number;
  elapsedSec: number;
  targetTimeSec: number;
  isNewBest: boolean;
  unlockedNext: boolean;
}

export interface FailResult {
  levelId: number;
  reason: FailReason;
  distanceLeftMeters: number;
  cargoCondition: number;
}

export interface ControlInput {
  left: boolean;
  right: boolean;
  throttle: boolean;
  brakeReverse: boolean;
}

export function detectIsMobile(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (window.innerWidth <= 920 && 'ontouchstart' in window);
}

export const DEFAULT_SAVE: SaveData = {
  unlockedLevel: 1,
  stars: {},
  bestTimes: {},
  selectedTruckId: 'boreal-4x4',
  selectedLevelId: 1,
  graphics: detectIsMobile() ? 'medium' : 'high',
  audio: {
    enabled: true,
    masterVolume: 0.78,
    engineVolume: 0.75,
    effectsVolume: 0.85,
    ambienceVolume: 0.55,
  },
};

const STORAGE_KEY = 'mountain_log_hauler_save_v1';

export function loadSaveData(): SaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, audio: { ...DEFAULT_SAVE.audio } };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      unlockedLevel: Math.max(1, Math.min(20, Number(parsed.unlockedLevel) || 1)),
      stars: parsed.stars && typeof parsed.stars === 'object' ? parsed.stars : {},
      bestTimes: parsed.bestTimes && typeof parsed.bestTimes === 'object' ? parsed.bestTimes : {},
      selectedTruckId: TRUCKS.some((t) => t.id === parsed.selectedTruckId)
        ? String(parsed.selectedTruckId)
        : DEFAULT_SAVE.selectedTruckId,
      selectedLevelId: Math.max(1, Math.min(20, Number(parsed.selectedLevelId) || 1)),
      graphics: ['low', 'medium', 'high', 'ultra'].includes(String(parsed.graphics))
        ? (parsed.graphics as GraphicsQuality)
        : DEFAULT_SAVE.graphics,
      audio: {
        enabled: parsed.audio?.enabled !== undefined ? Boolean(parsed.audio.enabled) : true,
        masterVolume: typeof parsed.audio?.masterVolume === 'number' ? parsed.audio.masterVolume : DEFAULT_SAVE.audio.masterVolume,
        engineVolume: typeof parsed.audio?.engineVolume === 'number' ? parsed.audio.engineVolume : DEFAULT_SAVE.audio.engineVolume,
        effectsVolume: typeof parsed.audio?.effectsVolume === 'number' ? parsed.audio.effectsVolume : DEFAULT_SAVE.audio.effectsVolume,
        ambienceVolume: typeof parsed.audio?.ambienceVolume === 'number' ? parsed.audio.ambienceVolume : DEFAULT_SAVE.audio.ambienceVolume,
      },
    };
  } catch {
    return { ...DEFAULT_SAVE, audio: { ...DEFAULT_SAVE.audio } };
  }
}

export function persistSaveData(save: SaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors cleanly
  }
}
