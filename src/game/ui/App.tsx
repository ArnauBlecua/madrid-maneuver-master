import { useCallback, useEffect, useRef, useState } from "react";
import { Game, type ExamResult } from "../sim/game";
import { GameCanvas } from "../scene/GameCanvas";
import { HUD } from "./HUD";
import { ControlsScreen, HistoryScreen, MainMenu, PauseMenu, ResultsScreen, SetupScreen } from "./Screens";
import { loadHistory, loadSettings, saveResult, saveSettings, speak, tick, type HistoryEntry, type Settings } from "./services";

type Screen = "menu" | "setup" | "controls" | "history" | "playing" | "results";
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
  Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, Digit5: 5, Digit0: 0,
  Numpad1: 1, Numpad2: 2, Numpad3: 3, Numpad4: 4, Numpad5: 5, Numpad0: 0,
  KeyX: -1,
};

export function App() {
  const [game] = useState(() => new Game());
  const [screen, setScreen] = useState<Screen>("menu");
  const [paused, setPaused] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [settings, setSettings] = useState<Settings>({ transmission: "manual", camera: "third" });
  const [pending, setPending] = useState<PlayMode | null>(null);
  const [result, setResult] = useState<{ r: ExamResult; prev: HistoryEntry | null } | null>(null);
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
      if (game.indicator === "none" || game.paused || screenRef.current !== "playing") return;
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

  return (
    <div className="fixed inset-0 overflow-hidden bg-background">
      <GameCanvas game={game} />
      {screen === "playing" && <HUD game={game} onPause={() => setPause(true)} onToggleCamera={toggleCamera} />}
      {screen === "playing" && paused && (
        <PauseMenu
          exam={game.mode === "exam"}
          onResume={() => setPause(false)}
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
          onExam={() => openSetup("exam")}
          onPractice={() => openSetup("practice")}
          onCar={() => openSetup(null)}
          onControls={() => setScreen("controls")}
          onHistory={() => {
            setHistory(loadHistory());
            setScreen("history");
          }}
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
      {screen === "controls" && <ControlsScreen onBack={() => setScreen("menu")} />}
      {screen === "history" && <HistoryScreen history={history} onBack={() => setScreen("menu")} onCleared={() => setHistory([])} />}
      {screen === "results" && result && (
        <ResultsScreen result={result.r} previous={result.prev} onRetry={() => start("exam", settings)} onMenu={toMenu} />
      )}
    </div>
  );
}
