import { useRef, type PointerEvent } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Settings,
  Volume2,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import type { ControlInput, HudState, LevelConfig } from '../game/types';
import { formatDistance } from '../game/levels';

interface GameHUDProps {
  level: LevelConfig;
  hud: HudState;
  onInputChange: (next: Partial<ControlInput>) => void;
  onHornChange: (on: boolean) => void;
  onToggleCamera: () => void;
  onRestart: () => void;
  onPauseSettings: () => void;
}

export function GameHUD({
  level,
  hud,
  onInputChange,
  onHornChange,
  onToggleCamera,
  onRestart,
  onPauseSettings,
}: GameHUDProps) {
  // Multi-touch pointer tracking maps so steering + throttle work simultaneously on Android!
  const activePointers = useRef<Map<number, keyof ControlInput>>(new Map());

  const syncPointers = () => {
    const state: ControlInput = { left: false, right: false, throttle: false, brakeReverse: false };
    activePointers.current.forEach((key) => {
      state[key] = true;
    });
    onInputChange(state);
  };

  const bindControl = (key: keyof ControlInput) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      activePointers.current.set(e.pointerId, key);
      syncPointers();
    },
    onPointerUp: (e: PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      activePointers.current.delete(e.pointerId);
      syncPointers();
    },
    onPointerCancel: (e: PointerEvent<HTMLButtonElement>) => {
      activePointers.current.delete(e.pointerId);
      syncPointers();
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  // Analog speedometer dial needle angle (-125 deg at 0 km/h to +125 deg at 120 km/h)
  const clampedSpeed = Math.max(0, Math.min(120, hud.speedKmh));
  const needleAngle = -125 + (clampedSpeed / 120) * 250;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-4">
      {/* Subtle Top Route Progress Bar */}
      <div className="fixed top-0 left-0 right-0 h-1 bg-black/40">
        <div
          className="h-full bg-amber-500 transition-[width] duration-150"
          style={{ width: `${Math.round(hud.progress * 100)}%` }}
        />
      </div>

      {/* Top HUD Row */}
      <div className="flex items-start justify-between gap-2 pt-1">
        {/* Top-Left: Distance Left & Cargo Condition */}
        <div className="bg-[#0d1216]/82 border border-white/12 rounded-sm px-3 py-2 flex flex-col gap-1.5 min-w-[162px]">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[11px] uppercase tracking-wider text-slate-400">
              L{level.id} Distance
            </span>
            <span className="font-mono-num text-base font-bold text-white leading-none">
              {formatDistance(hud.distanceLeftMeters)}
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400 uppercase tracking-wide">Cargo</span>
              <span
                className={`font-mono-num font-semibold ${
                  hud.cargoCondition > 60
                    ? 'text-emerald-400'
                    : hud.cargoCondition > 30
                      ? 'text-amber-400'
                      : 'text-red-400'
                }`}
              >
                {hud.logsRemaining}/{hud.logsTotal} · {hud.cargoCondition}%
              </span>
            </div>
            <div className="w-full h-1.5 bg-white/12 rounded-xs overflow-hidden">
              <div
                className={`h-full transition-[width] duration-150 ${
                  hud.cargoCondition > 60
                    ? 'bg-emerald-500'
                    : hud.cargoCondition > 30
                      ? 'bg-amber-500'
                      : 'bg-red-500'
                }`}
                style={{ width: `${hud.cargoCondition}%` }}
              />
            </div>
          </div>

          {hud.offRoadWarning && (
            <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">
              Road Edge
            </div>
          )}
        </div>

        {/* Top-Right: Camera, Horn, Restart, Settings/Pause */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
          <button
            onClick={onToggleCamera}
            aria-label="Toggle camera view"
            className="h-10 px-2.5 sm:px-3 bg-[#0d1216]/82 hover:bg-[#19232c] border border-white/15 rounded-sm text-white flex items-center gap-1.5 text-xs font-semibold uppercase cursor-pointer"
          >
            <Camera className="w-4 h-4 text-amber-400" />
            <span className="hidden sm:inline">{hud.cameraMode === 'driver' ? 'Cab' : 'Chase'}</span>
          </button>

          <button
            onPointerDown={(e) => {
              e.preventDefault();
              onHornChange(true);
            }}
            onPointerUp={() => onHornChange(false)}
            onPointerLeave={() => onHornChange(false)}
            onPointerCancel={() => onHornChange(false)}
            aria-label="Horn"
            className="h-10 w-10 bg-[#0d1216]/82 hover:bg-[#19232c] active:bg-amber-500 active:text-[#0d1216] border border-white/15 rounded-sm text-white flex items-center justify-center cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
          </button>

          <button
            onClick={onRestart}
            aria-label="Restart level"
            className="h-10 w-10 bg-[#0d1216]/82 hover:bg-[#19232c] border border-white/15 rounded-sm text-white flex items-center justify-center cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            onClick={onPauseSettings}
            aria-label="Pause and settings"
            className="h-10 w-10 bg-[#0d1216]/82 hover:bg-[#19232c] border border-white/15 rounded-sm text-white flex items-center justify-center cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Bottom Row: Left Steer Touch Buttons | Center Speedometer Dial | Right Pedals */}
      <div className="flex items-end justify-between gap-2">
        {/* Left side: LEFT & RIGHT multi-touch steering */}
        <div className="pointer-events-auto flex items-center gap-2 sm:gap-2.5 pb-1">
          <button
            {...bindControl('left')}
            aria-label="Steer Left"
            className="w-16 h-16 sm:w-[74px] sm:h-[74px] rounded-sm bg-[#0d1216]/72 active:bg-amber-500 active:text-[#0d1216] border border-white/22 text-white flex items-center justify-center touch-none cursor-pointer"
          >
            <ChevronLeft className="w-9 h-9" />
          </button>
          <button
            {...bindControl('right')}
            aria-label="Steer Right"
            className="w-16 h-16 sm:w-[74px] sm:h-[74px] rounded-sm bg-[#0d1216]/72 active:bg-amber-500 active:text-[#0d1216] border border-white/22 text-white flex items-center justify-center touch-none cursor-pointer"
          >
            <ChevronRight className="w-9 h-9" />
          </button>
        </div>

        {/* Center: Analog Speedometer Dial with moving needle + Gear D/R */}
        <div className="flex flex-col items-center">
          <div className="relative w-[108px] h-[108px] sm:w-[124px] sm:h-[124px] bg-[#0d1216]/85 border border-white/15 rounded-full flex items-center justify-center shadow-xl">
            <svg viewBox="0 0 120 120" className="w-full h-full">
              {/* Outer dial arc */}
              <circle
                cx="60"
                cy="60"
                r="52"
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="5"
                strokeDasharray="226 110"
                strokeDashoffset="-55"
                transform="rotate(90 60 60)"
              />
              {/* Speed zone ticks */}
              {[0, 20, 40, 60, 80, 100, 120].map((val) => {
                const a = ((-125 + (val / 120) * 250 - 90) * Math.PI) / 180;
                const x1 = 60 + Math.cos(a) * 43;
                const y1 = 60 + Math.sin(a) * 43;
                const x2 = 60 + Math.cos(a) * 51;
                const y2 = 60 + Math.sin(a) * 51;
                return (
                  <line
                    key={val}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={val >= 100 ? '#ef4444' : '#e2e8f0'}
                    strokeWidth="2.2"
                  />
                );
              })}

              {/* Moving needle */}
              <g transform={`rotate(${needleAngle} 60 60)`}>
                <polygon points="58,62 62,62 60,14" fill="#e68a2e" />
                <circle cx="60" cy="60" r="6" fill="#1e293b" stroke="#e68a2e" strokeWidth="2" />
              </g>
            </svg>

            {/* Digital km/h readout + Gear D/R */}
            <div className="absolute bottom-3.5 inset-x-0 flex flex-col items-center leading-none">
              <div className="flex items-baseline gap-1">
                <span className="font-mono-num text-lg sm:text-xl font-bold text-white">
                  {Math.round(hud.speedKmh)}
                </span>
                <span className="text-[9px] text-slate-400 uppercase">km/h</span>
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-[11px] font-mono-num font-bold">
                <span className={hud.gear === 'D' ? 'text-amber-400' : 'text-slate-600'}>D</span>
                <span className="text-slate-600">/</span>
                <span className={hud.gear === 'R' ? 'text-red-400' : 'text-slate-600'}>R</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right side: BRAKE/REVERSE & FORWARD pedals */}
        <div className="pointer-events-auto flex items-end gap-2 sm:gap-2.5 pb-1">
          <button
            {...bindControl('brakeReverse')}
            aria-label="Brake and Reverse"
            className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-sm bg-[#2b1414]/82 active:bg-red-600 border border-red-400/35 text-red-100 flex flex-col items-center justify-center gap-0.5 touch-none cursor-pointer"
          >
            <ArrowDown className="w-6 h-6" />
            <span className="text-[9px] font-bold uppercase tracking-wider">Brake</span>
          </button>

          <button
            {...bindControl('throttle')}
            aria-label="Accelerate Forward"
            className="w-16 h-20 sm:w-[74px] sm:h-[92px] rounded-sm bg-[#16291d]/82 active:bg-emerald-500 active:text-[#0d1216] border border-emerald-400/40 text-emerald-100 flex flex-col items-center justify-center gap-0.5 touch-none cursor-pointer"
          >
            <ArrowUp className="w-7 h-7" />
            <span className="text-[9px] font-bold uppercase tracking-wider">Gas</span>
          </button>
        </div>
      </div>
    </div>
  );
}
