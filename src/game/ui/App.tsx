import { useCallback, useEffect, useRef, useState } from "react";
import { Game, type ExamResult } from "../sim/game";
import { GameCanvas } from "../scene/GameCanvas";
import { HUD } from "./HUD";
import { ControlsScreen, HistoryScreen, MainMenu, PauseMenu, ResultsScreen } from "./Screens";
import { loadHistory, saveResult, speak, tick, type HistoryEntry } from "./services";

type Screen = "menu" | "controls" | "history" | "playing" | "results";

const DRIVE_KEYS: Record<string, "up" | "down" | "left" | "right" | "space"> = {
  KeyW: "up",
  ArrowUp: "up",
  KeyS: "down",
  ArrowDown: "down",
  KeyA: "left",
  ArrowLeft: "left",
  KeyD: "right",
  ArrowRight: "right",
  Space: "space",
};

export function App() {
  const [game] = useState(() => new Game());
  const [screen, setScreen] = useState<Screen>("menu");
  const [paused, setPaused] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [result, setResult] = useState<{ r: ExamResult; prev: HistoryEntry | null } | null>(null);
  const screenRef = useRef(screen);
  screenRef.current = screen;

  useEffect(() => {
    setHistory(loadHistory());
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

  const setPause = useCallback(
    (p: boolean) => {
      game.paused = p;
      setPaused(p);
    },
    [game],
  );

  const start = useCallback(
    (mode: "exam" | "practice") => {
      game.start(mode);
      setPause(false);
      setScreen("playing");
    },
    [game, setPause],
  );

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
      if (e.code === "KeyQ") game.toggleIndicator("left");
      else if (e.code === "KeyE") game.toggleIndicator("right");
      else if (e.code === "KeyC") game.toggleCamera();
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
      game.keys = { up: false, down: false, left: false, right: false, space: false };
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [game, setPause]);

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

  return (
    <div className="fixed inset-0 overflow-hidden bg-background">
      <GameCanvas game={game} />
      {screen === "playing" && <HUD game={game} onPause={() => setPause(true)} />}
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
          onExam={() => start("exam")}
          onPractice={() => start("practice")}
          onControls={() => setScreen("controls")}
          onHistory={() => {
            setHistory(loadHistory());
            setScreen("history");
          }}
        />
      )}
      {screen === "controls" && <ControlsScreen onBack={() => setScreen("menu")} />}
      {screen === "history" && <HistoryScreen history={history} onBack={() => setScreen("menu")} onCleared={() => setHistory([])} />}
      {screen === "results" && result && (
        <ResultsScreen
          result={result.r}
          previous={result.prev}
          onRetry={() => start("exam")}
          onMenu={toMenu}
        />
      )}
    </div>
  );
}
