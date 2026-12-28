import { ArrowLeft, Lock, Star } from 'lucide-react';
import { LEVELS, formatDistance, timeLabel, weatherLabel } from '../game/levels';

interface LevelSelectorProps {
  unlockedLevel: number;
  selectedLevelId: number;
  stars: Record<number, number>;
  onPickLevel: (levelId: number) => void;
  onStartLevel: (levelId: number) => void;
  onBack: () => void;
}

export function LevelSelector({
  unlockedLevel,
  selectedLevelId,
  stars,
  onPickLevel,
  onStartLevel,
  onBack,
}: LevelSelectorProps) {
  return (
    <div
      className="fixed inset-0 z-30 flex flex-col p-4 sm:p-6 overflow-hidden"
      style={{ background: 'rgba(10, 14, 18, 0.92)' }}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/10 shrink-0">
        <button
          onClick={onBack}
          className="flex items-center gap-2 px-3.5 py-2 bg-[#162028] hover:bg-[#1f2d38] border border-white/15 rounded-sm text-xs font-semibold uppercase tracking-wide text-slate-100 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        <h2 className="font-display font-bold text-3xl tracking-[0.06em] uppercase text-white">
          Mountain Routes
        </h2>

        <div className="text-xs font-mono-num text-slate-300">
          {unlockedLevel} / 20 Unlocked
        </div>
      </div>

      {/* Scrollable 20-level grid */}
      <div className="flex-1 overflow-y-auto pt-4 pb-4 pr-1">
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3 max-w-6xl mx-auto">
          {LEVELS.map((lvl) => {
            const locked = lvl.id > unlockedLevel;
            const earned = stars[lvl.id] || 0;
            const isSelected = lvl.id === selectedLevelId;

            return (
              <button
                key={lvl.id}
                disabled={locked}
                onClick={() => {
                  onPickLevel(lvl.id);
                  onStartLevel(lvl.id);
                }}
                className={`text-left p-3.5 rounded-sm border flex flex-col justify-between min-h-[118px] transition ${
                  locked
                    ? 'bg-[#10161b]/70 border-white/8 text-slate-500 cursor-not-allowed'
                    : isSelected
                      ? 'bg-[#1c2832] border-amber-500 text-white hover:bg-[#23323f] cursor-pointer'
                      : 'bg-[#141d24] border-white/12 text-slate-100 hover:border-amber-400/70 hover:bg-[#1c2832] cursor-pointer'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-display font-extrabold text-2xl leading-none">
                    {lvl.id}
                  </span>
                  {locked ? (
                    <Lock className="w-4 h-4 text-slate-600 shrink-0" />
                  ) : (
                    <div className="flex items-center gap-0.5 shrink-0">
                      {[1, 2, 3].map((n) => (
                        <Star
                          key={n}
                          className={`w-3.5 h-3.5 ${
                            n <= earned ? 'text-amber-400 fill-amber-400' : 'text-slate-600'
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-2">
                  <div className="text-xs font-semibold truncate">{lvl.name}</div>
                  <div className="text-[11px] font-mono-num text-slate-400 mt-1">
                    {formatDistance(lvl.lengthMeters)} · {weatherLabel(lvl.weather)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {timeLabel(lvl.timeOfDay)}
                    {lvl.bridgeCount > 0 ? ` · ${lvl.bridgeCount} br` : ''}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
