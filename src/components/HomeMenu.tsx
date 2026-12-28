import { Play, Map, Truck, Settings } from 'lucide-react';
import type { LevelConfig, TruckSpec } from '../game/types';
import { formatDistance } from '../game/levels';

interface HomeMenuProps {
  selectedLevel: LevelConfig;
  selectedTruck: TruckSpec;
  unlockedLevel: number;
  totalStars: number;
  onStart: () => void;
  onLevels: () => void;
  onTrucks: () => void;
  onSettings: () => void;
}

export function HomeMenu({
  selectedLevel,
  selectedTruck,
  unlockedLevel,
  totalStars,
  onStart,
  onLevels,
  onTrucks,
  onSettings,
}: HomeMenuProps) {
  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-5 sm:p-8">
      {/* Subtle scrim on left & bottom so text stays crisp over live 3D rotating truck */}
      <div
        className="fixed inset-0 -z-10 pointer-events-none"
        style={{
          background:
            'linear-gradient(100deg, rgba(9,14,19,0.72) 0%, rgba(9,14,19,0.28) 42%, rgba(9,14,19,0.06) 100%)',
        }}
      />

      {/* Top Brand Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-5xl sm:text-6xl md:text-7xl tracking-[0.04em] leading-[0.9] text-white uppercase drop-shadow-[0_3px_14px_rgba(0,0,0,0.65)]">
            Mountain <span className="text-amber-500">Log</span> Hauler
          </h1>
          <div className="mt-2 flex items-center gap-2.5 text-xs sm:text-sm text-slate-200 font-medium drop-shadow">
            <span>Level {selectedLevel.id} · {selectedLevel.name}</span>
            <span className="text-slate-400">·</span>
            <span className="font-mono-num">{formatDistance(selectedLevel.lengthMeters)}</span>
            <span className="text-slate-400">·</span>
            <span>{selectedTruck.name}</span>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-3 text-xs text-slate-200 font-mono-num bg-[#0d1216]/75 border border-white/10 px-3.5 py-2 rounded-sm">
          <span>Unlocked {unlockedLevel}/20</span>
          <span className="text-slate-500">·</span>
          <span className="text-amber-400">{totalStars}/60 Stars</span>
        </div>
      </div>

      {/* Primary Action Stack (Bottom-Left so the 3D truck center viewport stays wide open!) */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="pointer-events-auto flex flex-col gap-2.5 w-full max-w-[270px]">
          <button
            onClick={onStart}
            className="flex items-center justify-center gap-2.5 w-full py-3.5 px-5 bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-[#0d1216] font-display font-bold text-xl tracking-[0.08em] uppercase rounded-sm transition cursor-pointer shadow-lg"
          >
            <Play className="w-5 h-5 fill-current" />
            <span>Start Game</span>
          </button>

          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={onLevels}
              className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 bg-[#0d1216]/85 hover:bg-[#19232c] active:scale-[0.97] text-slate-100 border border-white/15 rounded-sm transition cursor-pointer text-[11px] font-semibold uppercase tracking-wide"
            >
              <Map className="w-4 h-4 text-amber-400" />
              <span>Levels</span>
            </button>
            <button
              onClick={onTrucks}
              className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 bg-[#0d1216]/85 hover:bg-[#19232c] active:scale-[0.97] text-slate-100 border border-white/15 rounded-sm transition cursor-pointer text-[11px] font-semibold uppercase tracking-wide"
            >
              <Truck className="w-4 h-4 text-amber-400" />
              <span>Trucks</span>
            </button>
            <button
              onClick={onSettings}
              className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 bg-[#0d1216]/85 hover:bg-[#19232c] active:scale-[0.97] text-slate-100 border border-white/15 rounded-sm transition cursor-pointer text-[11px] font-semibold uppercase tracking-wide"
            >
              <Settings className="w-4 h-4 text-amber-400" />
              <span>Settings</span>
            </button>
          </div>
        </div>

        <div className="hidden md:block text-xs text-slate-300/90 drop-shadow bg-[#0d1216]/60 px-3 py-1.5 rounded-sm border border-white/10">
          Arrow Keys / WASD to drive · H Horn · C Camera · Esc Pause
        </div>
      </div>
    </div>
  );
}
