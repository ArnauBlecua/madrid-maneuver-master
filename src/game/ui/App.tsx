import { useCallback, useEffect, useRef, useState } from "react";
import { Game, type ExamResult } from "../sim/game";
import { GameCanvas } from "../scene/GameCanvas";
import { HUD } from "./HUD";
import { DiagnosticScreen, HardwareScreen } from "./HardwareScreens";
import { CoachScreen } from "./CoachScreen";
import { ControlsScreen, HistoryScreen, MainMenu, PauseMenu, ResultsScreen, SetupScreen } from "./Screens";
import { gamepadSupported, useGamepads, type PadInfo } from "./useGamepads";
import type { PadAction } from "../input/gamepad";
import { loadHistory, loadSettings, saveResult, saveSettings, speak, tick, type HistoryEntry, type Settings } from "./services";

type Screen = "menu" | "setup" | "controls" | "history" | "playing" | "results" | "hardware" | "diagnostic" | "coach";
type PlayMode = "exam" | "practice";

const DRIVE_KEYS: Record<string, "up" | "down" | "left" | "right" | "space" | "clutch"> = {
  KeyW: "up",
  ArrowUp: "up",
  KeyS: "down",
  ArrowDown: "down",
  KeyA: "left",
  ArrowLeft: "left",
  KeyD: "right",
  ArrowRight: "right",
  Space: "space",
  ShiftLeft: "clutch",
  ShiftRight: "clutch",
};

const GEAR_KEYS: Record<string, number> = {
  Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, Digit5: 5, Digit6: 6, Digit0: 0,
  Numpad1: 1, Numpad2: 2, Numpad3: 3, Numpad4: 4, Numpad5: 5, Numpad6: 6, Numpad0: 0,
  KeyX: -1,
};

export function App() {
  const [game] = useState(() => new Game());
  const [screen, setScreen] = useState<Screen>("menu");
  const [paused, setPaused] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [settings, setSettings] = useState<Settings>({ transmission: "manual", camera: "third", forwardGears: 5 });
  const [pending, setPending] = useState<PlayMode | null>(null);
  const [result, setResult] = useState<{ r: ExamResult; prev: HistoryEntry | null } | null>(null);
  const [padWarning, setPadWarning] = useState<string | null>(null);
  const [padToast, setPadToast] = useState<string | null>(null);
  const [padOk, setPadOk] = useState(false);
  const screenRef = useRef(screen);
  screenRef.current = screen;

  useEffect(() => {
    setHistory(loadHistory());
    setSettings(loadSettings());
    game.onSpeak = (t) => speak(t);
    game.onFinish = (r) => {
      const prev = loadHistory()[0] ?? null;
      setHistory(saveResult(r));
      setResult({ r, prev });
      window.setTimeout(() => setScreen("results"), 1200);
    };
    if (import.meta.env.DEV) (window as unknown as { __game: Game }).__game = game;
    return () => {
      game.onSpeak = null;
      game.onFinish = null;
    };
  }, [game]);

  const updateSettings = useCallback((s: Settings) => {
    setSettings(s);
    saveSettings(s);
  }, []);

  const setPause = useCallback(
    (p: boolean) => {
      game.paused = p;
      setPaused(p);
    },
    [game],
  );

  const start = useCallback(
    (mode: PlayMode, s: Settings) => {
      game.transmission = s.transmission;
      game.forwardGears = s.forwardGears;
      game.cameraMode = s.camera;
      game.start(mode);
      setPause(false);
      setScreen("playing");
    },
    [game, setPause],
  );

  const toggleCamera = useCallback(() => {
    game.toggleCamera();
    setSettings((prev) => {
      const next = { ...prev, camera: game.cameraMode };
      saveSettings(next);
      return next;
    });
  }, [game]);

  const onPadAction = useCallback(
    (a: PadAction) => {
      if (a === "pause") {
        setPause(!game.paused);
        if (game.paused === false) setPadWarning(null);
        return;
      }
      if (a === "shiftUp") game.shiftUp();
      else if (a === "shiftDown") game.shiftDown();
      else if (a === "camera") toggleCamera();
      else if (a === "indicatorLeft") game.toggleIndicator("left");
      else if (a === "indicatorRight") game.toggleIndicator("right");
      else if (a === "headlights") game.toggleHeadlights();
      else if (a === "hazard") game.toggleHazard();
    },
    [game, setPause, toggleCamera],
  );

  const showToast = useCallback((t: string) => {
    setPadToast(t);
    window.setTimeout(() => setPadToast((cur) => (cur === t ? null : cur)), 4000);
  }, []);

  const pads = useGamepads({
    game,
    playing: () => screenRef.current === "playing",
    onAction: onPadAction,
    onConnect: (p: PadInfo) => {
      showToast(`${p.wheel ? "Volante conectado" : "Mando conectado"} · ${p.name}`);
      setPadWarning(null);
    },
    onDisconnect: (p: PadInfo, wasInUse: boolean) => {
      showToast(`${p.wheel ? "Volante desconectado" : "Mando desconectado"} · ${p.name}`);
      if (wasInUse && screenRef.current === "playing" && !game.finished) {
        setPause(true);
        setPadWarning(`Se ha desconectado ${p.wheel ? "el volante" : "el mando"} (${p.name}). Vuelve a conectarlo y pulsa Continuar, o sigue con el teclado.`);
      }
    },
  });

  useEffect(() => setPadOk(gamepadSupported()), []);

  const toMenu = useCallback(() => {
    game.start("menu");
    setPause(false);
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    setScreen("menu");
  }, [game, setPause]);

  // keyboard
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (screenRef.current !== "playing") return;
      const k = DRIVE_KEYS[e.code];
      if (k) {
        e.preventDefault();
        game.keys[k] = true;
        return;
      }
      if (e.repeat) return;
      const gear = GEAR_KEYS[e.code];
      if (gear !== undefined) {
        e.preventDefault();
        if (game.pt.type === "manual") game.shift(gear);
        else game.select(gear < 0 ? "R" : gear === 0 ? "N" : "D");
        return;
      }
      if (e.code === "KeyP") game.select("P");
      else if (e.code === "KeyK") game.restartEngine();
      else if (e.code === "KeyL") game.toggleHeadlights();
      else if (e.code === "KeyH") game.toggleHazard();
      else if (e.code === "KeyQ") game.toggleIndicator("left");
      else if (e.code === "KeyE") game.toggleIndicator("right");
      else if (e.code === "KeyC") toggleCamera();
      else if (e.code === "KeyR") {
        game.restart();
        setPause(false);
      } else if (e.code === "Escape") setPause(!game.paused);
    };
    const up = (e: KeyboardEvent) => {
      const k = DRIVE_KEYS[e.code];
      if (k) game.keys[k] = false;
    };
    const blur = () => {
      game.keys = { up: false, down: false, left: false, right: false, space: false, clutch: false };
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [game, setPause, toggleCamera]);

  // indicator tick sound
  useEffect(() => {
    let last = false;
    const id = window.setInterval(() => {
      if ((game.indicator === "none" && !game.hazard) || game.paused || screenRef.current !== "playing") return;
      const on = game.t % 0.75 < 0.375;
      if (on !== last) tick(on);
      last = on;
    }, 40);
    return () => window.clearInterval(id);
  }, [game]);

  const openSetup = (mode: PlayMode | null) => {
    setPending(mode);
    setScreen("setup");
  };
  const openCoach = () => {
    setHistory(loadHistory());
    setScreen("coach");
  };

  return (
    <div className="fixed inset-0 overflow-hidden bg-background">
      <GameCanvas game={game} />
      {screen === "playing" && <HUD game={game} onPause={() => setPause(true)} onToggleCamera={toggleCamera} />}
      {screen === "playing" && paused && (
        <PauseMenu
          exam={game.mode === "exam"}
          warning={padWarning}
          onResume={() => {
            setPadWarning(null);
            setPause(false);
          }}
          onRestart={() => {
            game.restart();
            setPause(false);
          }}
          onFinish={() => {
            setPause(false);
            game.finish(false);
          }}
          onMenu={toMenu}
        />
      )}
      {screen === "menu" && (
        <MainMenu
          settings={settings}
          pads={pads}
          padSupported={padOk}
          onExam={() => openSetup("exam")}
          onPractice={() => openSetup("practice")}
          onCar={() => openSetup(null)}
          onControls={() => setScreen("controls")}
          onHardware={() => setScreen("hardware")}
          onDiagnostic={() => setScreen("diagnostic")}
          onHistory={() => {
            setHistory(loadHistory());
            setScreen("history");
          }}
          onCoach={openCoach}
        />
      )}
      {screen === "setup" && (
        <SetupScreen
          mode={pending}
          settings={settings}
          onChange={updateSettings}
          onStart={() => (pending ? start(pending, settings) : setScreen("menu"))}
          onBack={() => setScreen("menu")}
        />
      )}
      {padToast && (
        <div className="pointer-events-none absolute bottom-24 left-1/2 z-50 -translate-x-1/2">
          <div className="hud-panel animate-slide-in flex items-center gap-2 border-l-4 border-l-primary px-5 py-2.5 font-display text-lg font-bold uppercase tracking-wide">
            {padToast}
          </div>
        </div>
      )}
      {screen === "hardware" && <HardwareScreen onBack={() => setScreen("menu")} onDiagnostic={() => setScreen("diagnostic")} />}
      {screen === "diagnostic" && <DiagnosticScreen onBack={() => setScreen("menu")} onCalibrate={() => setScreen("hardware")} />}
      {screen === "controls" && <ControlsScreen onBack={() => setScreen("menu")} pads={pads} padSupported={padOk} />}
      {screen === "coach" && <CoachScreen history={history} onBack={() => setScreen("menu")} onPractice={() => openSetup("practice")} onExam={() => openSetup("exam")} />}
      {screen === "history" && <HistoryScreen history={history} onBack={() => setScreen("menu")} onCleared={() => setHistory([])} />}
      {screen === "results" && result && (
        <ResultsScreen result={result.r} previous={result.prev} onRetry={() => start("exam", settings)} onMenu={toMenu} onCoach={() => { toMenu(); openCoach(); }} />
      )}
    </div>
  );
}
