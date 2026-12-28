import { ArrowLeft, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { TRUCKS, type TruckSpec } from '../game/types';

interface TruckSelectorProps {
  previewTruckId: string;
  selectedTruckId: string;
  onPreview: (truck: TruckSpec) => void;
  onSelect: (truck: TruckSpec) => void;
  onBack: () => void;
}

function StatBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-300 uppercase tracking-wide">{label}</span>
        <span className="font-mono-num text-amber-400 font-semibold">{value}</span>
      </div>
      <div className="w-full h-2 bg-white/10 rounded-xs overflow-hidden">
        <div
          className="h-full bg-amber-500 transition-[width] duration-200"
          style={{ width: `${value}%` }}
        />
      </div>
    </div>
  );
}

export function TruckSelector({
  previewTruckId,
  selectedTruckId,
  onPreview,
  onSelect,
  onBack,
}: TruckSelectorProps) {
  const idx = Math.max(
    0,
    TRUCKS.findIndex((t) => t.id === previewTruckId),
  );
  const truck = TRUCKS[idx];
  const isEquipped = truck.id === selectedTruckId;

  const step = (dir: number) => {
    const nextIdx = (idx + dir + TRUCKS.length) % TRUCKS.length;
    onPreview(TRUCKS[nextIdx]);
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 sm:p-6">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-4 pointer-events-auto">
        <button
          onClick={onBack}
          className="flex items-center gap-2 px-3.5 py-2 bg-[#0d1216]/88 hover:bg-[#19232c] border border-white/15 rounded-sm text-xs font-semibold uppercase tracking-wide text-slate-100 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        <div className="font-display font-bold text-2xl sm:text-3xl tracking-[0.06em] uppercase text-white drop-shadow">
          Fleet Garage
        </div>

        <div className="text-xs font-mono-num text-slate-200 bg-[#0d1216]/75 border border-white/10 px-3 py-1.5 rounded-sm">
          {idx + 1} / {TRUCKS.length}
        </div>
      </div>

      {/* Right-anchored compact stat card leaving 3D rotating truck clearly visible on left/center */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        {/* Truck switcher arrows */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            onClick={() => step(-1)}
            aria-label="Previous truck"
            className="w-11 h-11 flex items-center justify-center bg-[#0d1216]/88 hover:bg-[#19232c] border border-white/15 rounded-sm text-white cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-1.5 px-2">
            {TRUCKS.map((t) => (
              <button
                key={t.id}
                onClick={() => onPreview(t)}
                className={`h-2 rounded-xs transition-all cursor-pointer ${
                  t.id === truck.id ? 'w-7 bg-amber-500' : 'w-2.5 bg-white/30 hover:bg-white/60'
                }`}
                aria-label={`Preview ${t.name}`}
              />
            ))}
          </div>
          <button
            onClick={() => step(1)}
            aria-label="Next truck"
            className="w-11 h-11 flex items-center justify-center bg-[#0d1216]/88 hover:bg-[#19232c] border border-white/15 rounded-sm text-white cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* Spec Panel */}
        <div className="pointer-events-auto w-full sm:w-[320px] bg-[#0d1216]/90 border border-white/15 rounded-sm p-4 sm:p-5 flex flex-col gap-3.5 shadow-2xl">
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display font-bold text-2xl uppercase tracking-wide text-white">
                {truck.name}
              </h2>
              <span className="text-xs font-mono-num text-slate-300">{truck.wheelConfig}</span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">{truck.tagline}</p>
            <div className="text-[11px] font-mono-num text-slate-400 mt-1.5">
              Max {truck.maxSpeedKmh} km/h · {truck.logCount} Logs · {(truck.massKg / 1000).toFixed(1)}t
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            <StatBar label="Speed" value={truck.statSpeed} />
            <StatBar label="Power" value={truck.statPower} />
            <StatBar label="Braking" value={truck.statBraking} />
            <StatBar label="Stability" value={truck.statStability} />
          </div>

          <button
            onClick={() => onSelect(truck)}
            className={`w-full py-2.5 px-4 font-display font-bold text-lg uppercase tracking-[0.08em] rounded-sm flex items-center justify-center gap-2 transition cursor-pointer ${
              isEquipped
                ? 'bg-emerald-700/90 text-white border border-emerald-500/40'
                : 'bg-amber-500 hover:bg-amber-400 text-[#0d1216]'
            }`}
          >
            {isEquipped && <Check className="w-4 h-4" />}
            <span>{isEquipped ? 'Selected' : 'Select Truck'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
