import { Volume2, VolumeX, X } from 'lucide-react';
import type { AudioSettings, GraphicsQuality } from '../game/types';

interface SettingsModalProps {
  isPausedFromGame: boolean;
  graphics: GraphicsQuality;
  audio: AudioSettings;
  onChangeGraphics: (q: GraphicsQuality) => void;
  onChangeAudio: (next: AudioSettings) => void;
  onResumeOrClose: () => void;
  onRestartLevel?: () => void;
  onMainMenu?: () => void;
  onQuitGame: () => void;
}

const QUALITY_OPTIONS: { id: GraphicsQuality; label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'ultra', label: 'Ultra' },
];

export function SettingsModal({
  isPausedFromGame,
  graphics,
  audio,
  onChangeGraphics,
  onChangeAudio,
  onResumeOrClose,
  onRestartLevel,
  onMainMenu,
  onQuitGame,
}: SettingsModalProps) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ background: 'rgba(8, 12, 16, 0.84)' }}
    >
      <div className="w-full max-w-md bg-[#11181f] border border-white/15 rounded-sm p-5 sm:p-6 shadow-2xl flex flex-col gap-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="font-display font-bold text-3xl uppercase tracking-[0.06em] text-white">
            {isPausedFromGame ? 'Paused' : 'Settings'}
          </h2>
          <button
            onClick={onResumeOrClose}
            aria-label="Close settings"
            className="w-9 h-9 flex items-center justify-center bg-white/5 hover:bg-white/15 border border-white/10 rounded-sm text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Graphics Quality */}
        <div className="flex flex-col gap-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Graphics Quality
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {QUALITY_OPTIONS.map((opt) => {
              const active = graphics === opt.id;
              return (
                <button
                  key={opt.id}
                  onClick={() => onChangeGraphics(opt.id)}
                  className={`py-2 px-2 text-xs font-semibold uppercase rounded-sm border transition cursor-pointer ${
                    active
                      ? 'bg-amber-500 border-amber-400 text-[#0d1216]'
                      : 'bg-[#18222b] border-white/10 text-slate-200 hover:border-white/30'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <div className="text-[11px] text-slate-400">
            {graphics === 'ultra'
              ? 'Full screen resolution, crisp shadows, bloom & menu depth of field.'
              : graphics === 'high'
                ? 'Balanced cinematic lighting, shadows & post-processing.'
                : graphics === 'medium'
                  ? 'Smooth performance tuned for Android & laptops.'
                  : 'Fastest frame rate with lightweight shaders.'}
          </div>
        </div>

        {/* Sound Toggle & Volume Sliders */}
        <div className="flex flex-col gap-3 pt-1 border-t border-white/10">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Sound
            </span>
            <button
              onClick={() => onChangeAudio({ ...audio, enabled: !audio.enabled })}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold uppercase rounded-sm border cursor-pointer ${
                audio.enabled
                  ? 'bg-emerald-700/80 border-emerald-500/40 text-white'
                  : 'bg-[#1c242b] border-white/12 text-slate-400'
              }`}
            >
              {audio.enabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{audio.enabled ? 'On' : 'Off'}</span>
            </button>
          </div>

          {(
            [
              ['Master Volume', 'masterVolume'],
              ['Engine', 'engineVolume'],
              ['Effects', 'effectsVolume'],
              ['Wind & Rain', 'ambienceVolume'],
            ] as const
          ).map(([label, key]) => (
            <label key={key} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>{label}</span>
                <span className="font-mono-num text-amber-400">{Math.round(audio[key] * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(audio[key] * 100)}
                disabled={!audio.enabled}
                onChange={(e) => onChangeAudio({ ...audio, [key]: Number(e.target.value) / 100 })}
                className="mlh-slider w-full disabled:opacity-40"
              />
            </label>
          ))}
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-2 pt-2 border-t border-white/10">
          <button
            onClick={onResumeOrClose}
            className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-[#0d1216] font-display font-bold text-lg uppercase tracking-[0.08em] rounded-sm cursor-pointer"
          >
            {isPausedFromGame ? 'Resume Game' : 'Done'}
          </button>

          {isPausedFromGame && (
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={onRestartLevel}
                className="py-2 px-3 bg-[#1a242d] hover:bg-[#23313d] border border-white/12 text-slate-100 text-xs font-semibold uppercase tracking-wide rounded-sm cursor-pointer"
              >
                Restart
              </button>
              <button
                onClick={onMainMenu}
                className="py-2 px-3 bg-[#1a242d] hover:bg-[#23313d] border border-white/12 text-slate-100 text-xs font-semibold uppercase tracking-wide rounded-sm cursor-pointer"
              >
                Main Menu
              </button>
            </div>
          )}

          <button
            onClick={onQuitGame}
            className="w-full py-2 px-3 bg-[#241616] hover:bg-[#331e1e] border border-red-500/25 text-red-200 text-xs font-semibold uppercase tracking-wide rounded-sm cursor-pointer"
          >
            Quit Game
          </button>
        </div>
      </div>
    </div>
  );
}
