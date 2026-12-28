import { Star, RotateCcw, Home, ArrowRight } from 'lucide-react';
import type { DeliveryResult, FailResult } from '../game/types';
import { formatDistance, formatTime } from '../game/levels';

export function DeliveryOverlay({
  result,
  onNextLevel,
  onRestart,
  onMainMenu,
}: {
  result: DeliveryResult;
  onNextLevel: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ background: 'rgba(8, 12, 16, 0.85)' }}
    >
      <div className="w-full max-w-md bg-[#11181f] border border-amber-500/40 rounded-sm p-6 text-center flex flex-col items-center gap-5 shadow-2xl">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">
            Level {result.levelId} Complete
          </div>
          <h2 className="font-display font-extrabold text-4xl sm:text-5xl uppercase tracking-wide text-white mt-1">
            Cargo Delivered
          </h2>
        </div>

        {/* Earned Stars */}
        <div className="flex items-center justify-center gap-3">
          {[1, 2, 3].map((n) => (
            <Star
              key={n}
              className={`w-11 h-11 ${
                n <= result.stars ? 'text-amber-400 fill-amber-400' : 'text-slate-700'
              }`}
            />
          ))}
        </div>

        {/* Summary Stats */}
        <div className="w-full grid grid-cols-3 gap-2 text-center border-y border-white/10 py-3">
          <div>
            <div className="text-[11px] uppercase text-slate-400">Logs</div>
            <div className="font-mono-num text-lg font-bold text-white">
              {result.logsRemaining}/{result.logsTotal}
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase text-slate-400">Condition</div>
            <div className="font-mono-num text-lg font-bold text-emerald-400">
              {result.cargoCondition}%
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase text-slate-400">Time</div>
            <div className="font-mono-num text-lg font-bold text-white">
              {formatTime(result.elapsedSec)}
            </div>
          </div>
        </div>

        <div className="w-full flex flex-col gap-2.5">
          {result.unlockedNext && (
            <button
              onClick={onNextLevel}
              className="w-full py-3 px-4 bg-amber-500 hover:bg-amber-400 text-[#0d1216] font-display font-bold text-xl uppercase tracking-[0.08em] rounded-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Next Level</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={onRestart}
              className="py-2.5 px-3 bg-[#1a242d] hover:bg-[#24323f] border border-white/15 text-white text-xs font-semibold uppercase tracking-wide rounded-sm flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Restart</span>
            </button>
            <button
              onClick={onMainMenu}
              className="py-2.5 px-3 bg-[#1a242d] hover:bg-[#24323f] border border-white/15 text-white text-xs font-semibold uppercase tracking-wide rounded-sm flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Home className="w-4 h-4" />
              <span>Main Menu</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function FailOverlay({
  result,
  onRestart,
  onMainMenu,
}: {
  result: FailResult;
  onRestart: () => void;
  onMainMenu: () => void;
}) {
  const title =
    result.reason === 'cargo'
      ? 'All Logs Lost'
      : result.reason === 'river'
        ? 'Fell Into River'
        : result.reason === 'flip'
          ? 'Truck Flipped'
          : 'Off The Cliff';

  const msg =
    result.reason === 'cargo'
      ? 'Slow down on turns and boulders to keep your load secured.'
      : `Left ${formatDistance(result.distanceLeftMeters)} before the timber yard.`;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ background: 'rgba(8, 12, 16, 0.86)' }}
    >
      <div className="w-full max-w-md bg-[#11181f] border border-red-500/40 rounded-sm p-6 text-center flex flex-col items-center gap-5 shadow-2xl">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.2em] text-red-400">
            Delivery Failed
          </div>
          <h2 className="font-display font-extrabold text-4xl sm:text-5xl uppercase tracking-wide text-white mt-1">
            {title}
          </h2>
          <p className="text-sm text-slate-300 mt-2">{msg}</p>
        </div>

        <div className="w-full grid grid-cols-2 gap-2.5">
          <button
            onClick={onRestart}
            className="py-3 px-4 bg-amber-500 hover:bg-amber-400 text-[#0d1216] font-display font-bold text-lg uppercase tracking-[0.06em] rounded-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Restart</span>
          </button>
          <button
            onClick={onMainMenu}
            className="py-3 px-4 bg-[#1a242d] hover:bg-[#24323f] border border-white/15 text-white font-display font-bold text-lg uppercase tracking-[0.06em] rounded-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>Main Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function ThanksScreen({ onReturn }: { onReturn: () => void }) {
  return (
    <div className="fixed inset-0 z-50 bg-[#0d1216] flex flex-col items-center justify-center p-6 text-center gap-5">
      <div className="text-xs uppercase tracking-[0.24em] text-amber-400">Mountain Log Hauler</div>
      <h1 className="font-display font-extrabold text-5xl sm:text-6xl uppercase tracking-wide text-white">
        Thanks For Playing
      </h1>
      <p className="text-sm text-slate-400 max-w-sm">
        Your unlocked routes, stars, truck selection, and settings are saved on this device.
      </p>
      <button
        onClick={onReturn}
        className="mt-2 py-2.5 px-6 bg-amber-500 hover:bg-amber-400 text-[#0d1216] font-display font-bold text-lg uppercase tracking-[0.08em] rounded-sm cursor-pointer"
      >
        Return To Menu
      </button>
    </div>
  );
}
