import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MountainLogHaulerEngine } from './game/engine';
import { LEVELS } from './game/levels';
import {
  TRUCKS,
  loadSaveData,
  persistSaveData,
  type AudioSettings,
  type ControlInput,
  type DeliveryResult,
  type FailResult,
  type GraphicsQuality,
  type HudState,
  type SaveData,
  type ScreenMode,
  type TruckSpec,
} from './game/types';
import { LoadingScreen } from './components/LoadingScreen';
import { HomeMenu } from './components/HomeMenu';
import { TruckSelector } from './components/TruckSelector';
import { LevelSelector } from './components/LevelSelector';
import { GameHUD } from './components/GameHUD';
import { SettingsModal } from './components/SettingsModal';
import { DeliveryOverlay, FailOverlay, ThanksScreen } from './components/EndOverlay';

const INITIAL_HUD: HudState = {
  speedKmh: 0,
  gear: 'D',
  rpmRatio: 0.1,
  distanceLeftMeters: 500,
  totalDistanceMeters: 500,
  progress: 0,
  cargoCondition: 100,
  logsRemaining: 7,
  logsTotal: 7,
  elapsedSec: 0,
  cameraMode: 'chase',
  isSkidding: false,
  isBraking: false,
  offRoadWarning: false,
  slopePercent: 0,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MountainLogHaulerEngine | null>(null);

  const [save, setSave] = useState<SaveData>(() => loadSaveData());
  const [screen, setScreen] = useState<ScreenMode>('initial-loading');
  const [previewTruckId, setPreviewTruckId] = useState<string>(() => loadSaveData().selectedTruckId);
  const [hud, setHud] = useState<HudState>(INITIAL_HUD);
  const [deliveryResult, setDeliveryResult] = useState<DeliveryResult | null>(null);
  const [failResult, setFailResult] = useState<FailResult | null>(null);
  const [pausedFromGame, setPausedFromGame] = useState(false);

  const screenRef = useRef<ScreenMode>(screen);
  screenRef.current = screen;

  const selectedTruck = useMemo(
    () => TRUCKS.find((t) => t.id === save.selectedTruckId) || TRUCKS[0],
    [save.selectedTruckId],
  );
  const selectedLevel = useMemo(
    () => LEVELS.find((l) => l.id === save.selectedLevelId) || LEVELS[0],
    [save.selectedLevelId],
  );
  const totalStars = useMemo(
    () => Object.values(save.stars).reduce((a, b) => a + b, 0),
    [save.stars],
  );

  const updateSave = useCallback((updater: (prev: SaveData) => SaveData) => {
    setSave((prev) => {
      const next = updater(prev);
      persistSaveData(next);
      return next;
    });
  }, []);

  // Initialize persistent 3D engine once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const initialSave = loadSaveData();
    const engine = new MountainLogHaulerEngine(
      container,
      initialSave.graphics,
      initialSave.audio,
      {
        onHudUpdate: (nextHud) => setHud(nextHud),
        onDelivered: (res) => {
          setDeliveryResult(res);
          setScreen('delivered');
          updateSave((prev) => {
            const prevStars = prev.stars[res.levelId] || 0;
            const prevTime = prev.bestTimes[res.levelId];
            return {
              ...prev,
              unlockedLevel: Math.min(20, Math.max(prev.unlockedLevel, res.levelId + 1)),
              stars: {
                ...prev.stars,
                [res.levelId]: Math.max(prevStars, res.stars),
              },
              bestTimes: {
                ...prev.bestTimes,
                [res.levelId]: prevTime ? Math.min(prevTime, res.elapsedSec) : res.elapsedSec,
              },
            };
          });
        },
        onFailed: (res) => {
          setFailResult(res);
          setScreen('failed');
        },
      },
    );

    const startTruck = TRUCKS.find((t) => t.id === initialSave.selectedTruckId) || TRUCKS[0];
    engine.setShowcaseTruck(startTruck);
    engine.enterShowcaseMode(false);
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [updateSave]);

  // Unlock Web Audio on first user interaction anywhere in the window
  useEffect(() => {
    const unlock = () => engineRef.current?.unlockAudio();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // PC Keyboard controls (WASD / Arrow keys, H horn, C camera, R restart, Esc pause)
  useEffect(() => {
    const held = new Set<string>();

    const syncKeys = () => {
      const engine = engineRef.current;
      if (!engine || screenRef.current !== 'playing') return;
      engine.setInput({
        left: held.has('ArrowLeft') || held.has('KeyA'),
        right: held.has('ArrowRight') || held.has('KeyD'),
        throttle: held.has('ArrowUp') || held.has('KeyW'),
        brakeReverse: held.has('ArrowDown') || held.has('KeyS'),
      });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.repeat) return;

      if (e.code === 'Escape') {
        if (screenRef.current === 'playing') {
          engineRef.current?.setPaused(true);
          setPausedFromGame(true);
          setScreen('paused');
        } else if (screenRef.current === 'paused') {
          engineRef.current?.setPaused(false);
          setScreen('playing');
        } else if (screenRef.current === 'settings' || screenRef.current === 'levels' || screenRef.current === 'trucks') {
          engineRef.current?.enterShowcaseMode(false);
          setScreen('home');
        }
        return;
      }

      if (screenRef.current !== 'playing') return;

      if (e.code === 'KeyH') {
        engineRef.current?.setHorn(true);
        return;
      }
      if (e.code === 'KeyC') {
        const mode = engineRef.current?.toggleCamera();
        if (mode) setHud((prev) => ({ ...prev, cameraMode: mode }));
        return;
      }
      if (e.code === 'KeyR') {
        engineRef.current?.restartLevel();
        return;
      }

      held.add(e.code);
      syncKeys();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') {
        engineRef.current?.setHorn(false);
        return;
      }
      held.delete(e.code);
      syncKeys();
    };

    const onBlur = () => {
      held.clear();
      engineRef.current?.clearInput();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Navigation & Action Handlers
  const clickSfx = useCallback(() => engineRef.current?.playClick(), []);

  const handleInitialLoadDone = useCallback(() => {
    setScreen('home');
  }, []);

  const handleStartLevel = useCallback(
    (levelId?: number) => {
      clickSfx();
      const targetId = levelId ?? save.selectedLevelId;
      const lvl = LEVELS.find((l) => l.id === targetId) || LEVELS[0];
      updateSave((prev) => ({ ...prev, selectedLevelId: lvl.id }));
      setDeliveryResult(null);
      setFailResult(null);
      setHud({
        ...INITIAL_HUD,
        distanceLeftMeters: lvl.lengthMeters,
        totalDistanceMeters: lvl.lengthMeters,
        logsRemaining: selectedTruck.logCount,
        logsTotal: selectedTruck.logCount,
      });
      // Begin building the 3D mountain world while the 5s level loading screen displays
      engineRef.current?.loadLevel(lvl, selectedTruck);
      setScreen('level-loading');
    },
    [clickSfx, save.selectedLevelId, selectedTruck, updateSave],
  );

  const handleLevelLoadDone = useCallback(() => {
    engineRef.current?.startDriving();
    setScreen('playing');
  }, []);

  const handleOpenLevels = useCallback(() => {
    clickSfx();
    setScreen('levels');
  }, [clickSfx]);

  const handleOpenTrucks = useCallback(() => {
    clickSfx();
    setPreviewTruckId(save.selectedTruckId);
    engineRef.current?.setShowcaseTruck(selectedTruck);
    engineRef.current?.enterShowcaseMode(true);
    setScreen('trucks');
  }, [clickSfx, save.selectedTruckId, selectedTruck]);

  const handlePreviewTruck = useCallback(
    (truck: TruckSpec) => {
      clickSfx();
      setPreviewTruckId(truck.id);
      engineRef.current?.setShowcaseTruck(truck);
    },
    [clickSfx],
  );

  const handleSelectTruck = useCallback(
    (truck: TruckSpec) => {
      clickSfx();
      updateSave((prev) => ({ ...prev, selectedTruckId: truck.id }));
    },
    [clickSfx, updateSave],
  );

  const handleBackToHome = useCallback(() => {
    clickSfx();
    engineRef.current?.setShowcaseTruck(selectedTruck);
    engineRef.current?.enterShowcaseMode(false);
    setPausedFromGame(false);
    setScreen('home');
  }, [clickSfx, selectedTruck]);

  const handleOpenSettings = useCallback(() => {
    clickSfx();
    setPausedFromGame(false);
    setScreen('settings');
  }, [clickSfx]);

  const handlePauseSettings = useCallback(() => {
    clickSfx();
    engineRef.current?.setPaused(true);
    setPausedFromGame(true);
    setScreen('paused');
  }, [clickSfx]);

  const handleResumeOrCloseSettings = useCallback(() => {
    clickSfx();
    if (pausedFromGame) {
      engineRef.current?.setPaused(false);
      setPausedFromGame(false);
      setScreen('playing');
    } else {
      setScreen('home');
    }
  }, [clickSfx, pausedFromGame]);

  const handleRestartLevel = useCallback(() => {
    clickSfx();
    setDeliveryResult(null);
    setFailResult(null);
    engineRef.current?.restartLevel();
    setPausedFromGame(false);
    setScreen('playing');
  }, [clickSfx]);

  const handleNextLevel = useCallback(() => {
    const nextId = Math.min(20, (deliveryResult?.levelId ?? save.selectedLevelId) + 1);
    handleStartLevel(nextId);
  }, [deliveryResult?.levelId, handleStartLevel, save.selectedLevelId]);

  const handleChangeGraphics = useCallback(
    (q: GraphicsQuality) => {
      clickSfx();
      updateSave((prev) => ({ ...prev, graphics: q }));
      engineRef.current?.applyGraphicsQuality(q);
    },
    [clickSfx, updateSave],
  );

  const handleChangeAudio = useCallback(
    (next: AudioSettings) => {
      updateSave((prev) => ({ ...prev, audio: next }));
      engineRef.current?.updateAudioSettings(next);
    },
    [updateSave],
  );

  const handleInputChange = useCallback((next: Partial<ControlInput>) => {
    engineRef.current?.setInput(next);
  }, []);

  const handleHornChange = useCallback((on: boolean) => {
    engineRef.current?.setHorn(on);
  }, []);

  const handleToggleCamera = useCallback(() => {
    const mode = engineRef.current?.toggleCamera();
    if (mode) setHud((prev) => ({ ...prev, cameraMode: mode }));
  }, []);

  const handleQuitGame = useCallback(() => {
    clickSfx();
    engineRef.current?.setPaused(true);
    setScreen('quit');
  }, [clickSfx]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0d1216]">
      {/* Isolated persistent WebGL canvas container */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full z-0" />

      {screen === 'initial-loading' && (
        <LoadingScreen mode="initial" durationMs={5500} onComplete={handleInitialLoadDone} />
      )}

      {screen === 'level-loading' && (
        <LoadingScreen
          mode="level"
          durationMs={5000}
          level={selectedLevel}
          truck={selectedTruck}
          onComplete={handleLevelLoadDone}
        />
      )}

      {screen === 'home' && (
        <HomeMenu
          selectedLevel={selectedLevel}
          selectedTruck={selectedTruck}
          unlockedLevel={save.unlockedLevel}
          totalStars={totalStars}
          onStart={() => handleStartLevel(save.selectedLevelId)}
          onLevels={handleOpenLevels}
          onTrucks={handleOpenTrucks}
          onSettings={handleOpenSettings}
        />
      )}

      {screen === 'trucks' && (
        <TruckSelector
          previewTruckId={previewTruckId}
          selectedTruckId={save.selectedTruckId}
          onPreview={handlePreviewTruck}
          onSelect={handleSelectTruck}
          onBack={handleBackToHome}
        />
      )}

      {screen === 'levels' && (
        <LevelSelector
          unlockedLevel={save.unlockedLevel}
          selectedLevelId={save.selectedLevelId}
          stars={save.stars}
          onPickLevel={(id) => updateSave((prev) => ({ ...prev, selectedLevelId: id }))}
          onStartLevel={(id) => handleStartLevel(id)}
          onBack={handleBackToHome}
        />
      )}

      {(screen === 'playing' || screen === 'paused') && (
        <GameHUD
          level={selectedLevel}
          hud={hud}
          onInputChange={handleInputChange}
          onHornChange={handleHornChange}
          onToggleCamera={handleToggleCamera}
          onRestart={handleRestartLevel}
          onPauseSettings={handlePauseSettings}
        />
      )}

      {(screen === 'settings' || screen === 'paused') && (
        <SettingsModal
          isPausedFromGame={pausedFromGame}
          graphics={save.graphics}
          audio={save.audio}
          onChangeGraphics={handleChangeGraphics}
          onChangeAudio={handleChangeAudio}
          onResumeOrClose={handleResumeOrCloseSettings}
          onRestartLevel={handleRestartLevel}
          onMainMenu={handleBackToHome}
          onQuitGame={handleQuitGame}
        />
      )}

      {screen === 'delivered' && deliveryResult && (
        <DeliveryOverlay
          result={deliveryResult}
          onNextLevel={handleNextLevel}
          onRestart={handleRestartLevel}
          onMainMenu={handleBackToHome}
        />
      )}

      {screen === 'failed' && failResult && (
        <FailOverlay
          result={failResult}
          onRestart={handleRestartLevel}
          onMainMenu={handleBackToHome}
        />
      )}

      {screen === 'quit' && <ThanksScreen onReturn={handleBackToHome} />}
    </div>
  );
}
