import { useEffect, useState } from 'react';
import type { LevelConfig, TruckSpec } from '../game/types';
import { formatDistance, timeLabel, weatherLabel } from '../game/levels';

interface LoadingScreenProps {
  mode: 'initial' | 'level';
  durationMs: number;
  level?: LevelConfig;
  truck?: TruckSpec;
  onComplete: () => void;
}

const TIPS = [
  'Ease off the throttle before sharp mountain hairpins to keep logs steady.',
  'Wet rain and snow reduce tire grip. Start braking earlier on steep descents.',
  'Hold Brake/Reverse to stop completely, then hold again to shift into Reverse.',
  'Switch to Driver View using the camera button for tight cliffside ledges.',
];

export function LoadingScreen({ mode, durationMs, level, truck, onComplete }: LoadingScreenProps) {
  const [progress, setProgress] = useState(0);
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);

  useEffect(() => {
    const start = performance.now();
    let raf = 0;

    const frame = () => {
      const elapsed = performance.now() - start;
      const pct = Math.min(1, elapsed / durationMs);
      // Smooth ease-in-out curve
      const eased = pct < 0.5 ? 2 * pct * pct : 1 - Math.pow(-2 * pct + 2, 2) / 2;
      setProgress(Math.round(eased * 100));
      if (pct < 1) {
        raf = requestAnimationFrame(frame);
      } else {
        onComplete();
      }
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [durationMs, onComplete]);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-between px-6 py-10 text-slate-100"
      style={{
        background:
          'linear-gradient(180deg, rgba(10,15,20,0.92) 0%, rgba(16,24,30,0.96) 55%, rgba(10,14,18,0.99) 100%)',
      }}
    >
      <div className="h-4" />

      <div className="flex flex-col items-center text-center max-w-2xl">
        <div className="text-xs font-medium tracking-[0.26em] text-amber-400/90 uppercase mb-3">
          {mode === 'initial' ? 'Heavy Alpine Transport' : `Level ${level?.id ?? 1} · ${truck?.name ?? ''}`}
        </div>

        <h1 className="font-display font-extrabold text-5xl sm:text-7xl md:text-8xl tracking-[0.04em] leading-[0.92] text-white uppercase drop-shadow-lg">
          {mode === 'initial' ? (
            <>
              Mountain <span className="text-amber-500">Log</span> Hauler
            </>
          ) : (
            level?.name || 'Preparing Route'
          )}
        </h1>

        {mode === 'level' && level && (
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm text-slate-300 font-mono-num">
            <span>{formatDistance(level.lengthMeters)}</span>
            <span className="text-slate-600">/</span>
            <span>{timeLabel(level.timeOfDay)}</span>
            <span className="text-slate-600">/</span>
            <span>{weatherLabel(level.weather)}</span>
            {level.bridgeCount > 0 && (
              <>
                <span className="text-slate-600">/</span>
                <span>{level.bridgeCount} Bridge{level.bridgeCount > 1 ? 's' : ''}</span>
              </>
            )}
          </div>
        )}
      </div>

      <div className="w-full max-w-xl flex flex-col gap-3">
        <div className="flex items-center justify-between text-xs text-slate-300">
          <span className="tracking-wide uppercase">
            {mode === 'initial'
              ? progress < 40
                ? 'Preparing mountain terrain'
                : progress < 78
                  ? 'Building logging trucks & audio'
                  : 'Ready to haul'
              : progress < 45
                ? 'Generating alpine road & bridges'
                : progress < 82
                  ? 'Loading timber cargo'
                  : 'Starting engine'}
          </span>
          <span className="font-mono-num text-amber-400 font-semibold">{progress}%</span>
        </div>

        <div className="w-full h-2.5 bg-white/10 overflow-hidden rounded-xs border border-white/10">
          <div
            className="h-full bg-amber-500 transition-[width] duration-75"
            style={{ width: `${progress}%` }}
          />
        </div>

        <p className="text-xs text-slate-400 text-center mt-1">{tip}</p>
      </div>
    </div>
  );
}
