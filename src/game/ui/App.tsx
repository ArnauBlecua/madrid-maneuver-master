import { useCallback, useEffect, useRef, useState } from "react";
import { Game, type ExamResult } from "../sim/game";
import { MAP_BADGES, MAP_DESCRIPTIONS, MAP_LANDMARKS, MAPS, type MapId, type MapLandmark } from "../sim/maps";
import { GameCanvas } from "../scene/GameCanvas";
import { HUD } from "./HUD";
import { DiagnosticScreen, HardwareScreen } from "./HardwareScreens";
import { CoachScreen } from "./CoachScreen";
import { TheoryScreen } from "./TheoryScreen";
import { ControlsScreen, HistoryScreen, MainMenu, PauseMenu, ResultsScreen, SetupScreen } from "./Screens";
import { FaultSimulatorModal } from "./FaultSimulatorModal";
import { PerfTelemetryBadge, updatePerfMetrics } from "./PerfTelemetry";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { gamepadSupported, useGamepads, type PadInfo } from "./useGamepads";
import type { PadAction } from "../input/gamepad";
import { buildKeyMap, type ControlsConfig, type KeyAction } from "../input/controls";
import { getControls, onControls } from "./controlsStore";
import { ControlSettingsScreen } from "./ControlSettingsScreen";
import { DEFAULT_SETTINGS, loadHistory, loadSettings, saveResult, saveSettings, speak, tick, type HistoryEntry, type Settings } from "./services";

type Screen = "menu" | "setup" | "controls" | "history" | "playing" | "results" | "hardware" | "diagnostic" | "coach" | "settings" | "theory";
type PlayMode = "exam" | "practice" | "free" | "parking";

type WeatherPreset = "clear" | "overcast" | "sunset" | "night" | "rain";

interface WeatherOption {
  id: WeatherPreset;
  name: string;
  icon: string;
  desc: string;
  timeOfDay: number; // 0..24
  filterStyle: string;
  wetness: number; // 0..1
}

const WEATHER_PRESETS: WeatherOption[] = [
  { id: "clear", name: "Día despejado", icon: "☀️", desc: "Visibilidad óptima con sol directo y contrastes nítidos", timeOfDay: 12, filterStyle: "none", wetness: 0 },
  { id: "overcast", name: "Nublado", icon: "☁️", desc: "Luz suave y difusa sin sombras marcadas", timeOfDay: 15, filterStyle: "saturate(0.85) contrast(0.95)", wetness: 0 },
  { id: "sunset", name: "Atardecer", icon: "🌅", desc: "Rasante dorado cálido y baja visibilidad solar", timeOfDay: 19.5, filterStyle: "sepia(0.2) saturate(1.2) hue-rotate(-10deg)", wetness: 0 },
  { id: "night", name: "Noche urbana", icon: "🌙", desc: "Conducción con alumbrado de cruce y farolas encendidas", timeOfDay: 22.5, filterStyle: "brightness(0.72) contrast(1.2) hue-rotate(185deg) saturate(1.1)", wetness: 0.1 },
  { id: "rain", name: "Lluvia & Asfalto mojado", icon: "🌧️", desc: "Reflejos de calzada húmeda, adherencia comprometida", timeOfDay: 16, filterStyle: "brightness(0.82) contrast(1.1) saturate(0.75)", wetness: 0.8 },
];

const SCREEN_TITLES: Record<Screen, string> = {
  menu: "Menú principal",
  setup: "Preparar partida",
  controls: "Controles",
  history: "Historial de exámenes",
  playing: "Conducción en curso",
  results: "Resultados",
  hardware: "Volante y dispositivos",
  diagnostic: "Diagnóstico de dispositivos",
  coach: "Plan de práctica",
  settings: "Configuración de controles",
  theory: "Examen teórico",
};

const HELD_KEYS: Partial<Record<KeyAction, "up" | "down" | "left" | "right" | "space" | "clutch">> = {
  throttle: "up",
  brake: "down",
  left: "left",
  right: "right",
  handbrake: "space",
  clutch: "clutch",
};

const GEAR_ACTIONS: Partial<Record<KeyAction, number>> = { gear1: 1, gear2: 2, gear3: 3, gear4: 4, gear5: 5, gear6: 6, neutral: 0, reverse: -1 };

export function App() {
  const [game] = useState(() => new Game());
  const [screen, setScreen] = useState<Screen>("menu");
  const [paused, setPaused] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [mapId, setMapId] = useState<MapId>(game.map.id);
  const [settingsFrom, setSettingsFrom] = useState<Screen>("menu");
  const [pending, setPending] = useState<PlayMode | null>(null);
  const [result, setResult] = useState<{ r: ExamResult; prev: HistoryEntry | null } | null>(null);
  const [padWarning, setPadWarning] = useState<string | null>(null);
  const [padToast, setPadToast] = useState<string | null>(null);
  const [padOk, setPadOk] = useState(false);
  const [isTestAuditOpen, setIsTestAuditOpen] = useState(false);
  const [showTelemetry, setShowTelemetry] = useState(true);
  const [showQuickHelp, setShowQuickHelp] = useState(false);
  const [showMapSelector, setShowMapSelector] = useState(false);
  const [showWeatherSelector, setShowWeatherSelector] = useState(false);
  const [currentWeather, setCurrentWeather] = useState<WeatherPreset>("clear");
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);
  const screenRef = useRef(screen);
  const resultTimer = useRef<number | null>(null);
  const padToastTimer = useRef<number | null>(null);
  screenRef.current = screen;

  useEffect(() => {
    document.title = `${SCREEN_TITLES[screen]} · AUTOESCUELA 3D`;
  }, [screen]);

  // Medición optimizada de FPS y latencia de ciclo para rendimiento constante
  useEffect(() => {
    let frameCount = 0;
    let lastTime = performance.now();
    let animId: number;

    const measure = (now: number) => {
      frameCount++;
      const elapsed = now - lastTime;
      if (elapsed >= 500) {
        const fps = Math.round((frameCount * 1000) / elapsed);
        const frameTimeMs = elapsed / frameCount;
        updatePerfMetrics({ fps, frameTimeMs });
        frameCount = 0;
        lastTime = now;
      }
      animId = requestAnimationFrame(measure);
    };

    animId = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(animId);
  }, []);

  const clearResultTimer = useCallback(() => {
    if (resultTimer.current !== null) {
      window.clearTimeout(resultTimer.current);
      resultTimer.current = null;
    }
  }, []);

  useEffect(() => {
    setHistory(loadHistory());
    const saved = loadSettings();
    setSettings(saved);
    if (game.mode === "menu" && game.mapId !== saved.map) {
      game.mapId = saved.map;
      game.start("menu");
      setMapId(game.map.id);
    }
    game.onSpeak = (t) => speak(t);
    game.onFinish = (r) => {
      clearResultTimer();
      // only exams go to the history (practice, free driving and parking just show their summary)
      const prev = r.kind === "exam" ? (loadHistory()[0] ?? null) : null;
      if (r.kind === "exam") setHistory(saveResult(r));
      setResult({ r, prev });
      resultTimer.current = window.setTimeout(() => {
        resultTimer.current = null;
        setScreen("results");
      }, r.kind === "exam" || r.kind === "parking" ? 1200 : 0);
    };
    if (import.meta.env.DEV) (window as unknown as { __game: Game }).__game = game;
    return () => {
      clearResultTimer();
      if (padToastTimer.current !== null) {
        window.clearTimeout(padToastTimer.current);
        padToastTimer.current = null;
      }
      game.onSpeak = null;
      game.onFinish = null;
    };
  }, [game, clearResultTimer]);

  const updateSettings = useCallback(
    (s: Settings) => {
      setSettings(s);
      saveSettings(s);
      // preview the chosen area behind the menus
      if (game.mode === "menu" && s.map !== game.mapId) {
        game.mapId = s.map;
        game.start("menu");
        setMapId(game.map.id);
      }
    },
    [game],
  );

  const setPause = useCallback(
    (p: boolean) => {
      if (p) {
        game.horn = false;
        game.keys = { up: false, down: false, left: false, right: false, space: false, clutch: false };
      }
      game.paused = p;
      setPaused(p);
    },
    [game],
  );

  const start = useCallback(
    (mode: PlayMode, s: Settings) => {
      clearResultTimer();
      game.transmission = s.transmission;
      game.forwardGears = s.forwardGears;
      game.cameraMode = s.camera;
      game.mapId = s.map;
      game.parkingChoice = { kind: s.parkingKind, index: s.parkingSpot, guides: s.parkingGuides };
      game.start(mode);
      setMapId(game.map.id);
      setPause(false);
      setScreen("playing");
    },
    [game, setPause, clearResultTimer],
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
        if (screenRef.current !== "playing") return;
        setPause(!game.paused);
        if (game.paused === false) setPadWarning(null);
        return;
      }
      if (game.paused) return;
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
    if (padToastTimer.current !== null) window.clearTimeout(padToastTimer.current);
    setPadToast(t);
    padToastTimer.current = window.setTimeout(() => {
      padToastTimer.current = null;
      setPadToast(null);
    }, 4000);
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
    clearResultTimer();
    game.start("menu");
    setMapId(game.map.id);
    setPause(false);
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    setScreen("menu");
  }, [game, setPause, clearResultTimer]);

  // keyboard (bindings come from the player's saved controls)
  useEffect(() => {
    let keyMap = buildKeyMap(getControls());
    const applySteering = (c: ControlsConfig) => {
      game.steerTuning = { keyRate: c.steering.keyboardSpeed, returnRate: c.steering.returnSpeed };
    };
    applySteering(getControls());
    const off = onControls((c) => {
      keyMap = buildKeyMap(c);
      applySteering(c);
    });
    const down = (e: KeyboardEvent) => {
      if (screenRef.current !== "playing") {
        if (e.code === "Escape" && screenRef.current !== "menu") {
          e.preventDefault();
          toMenu();
        }
        return;
      }
      const action = keyMap.get(e.code);
      if (!action) return;
      if (game.paused) {
        // Recognized driving keys must not scroll the page or trigger browser shortcuts while paused.
        e.preventDefault();
        if (action === "pause" && !e.repeat) {
          setPause(false);
          setPadWarning(null);
        }
        return;
      }
      e.preventDefault();
      if (action === "horn") {
        game.horn = true;
        return;
      }
      const held = HELD_KEYS[action];
      if (held) {
        game.keys[held] = true;
        return;
      }
      if (e.repeat) return;
      const gear = GEAR_ACTIONS[action];
      if (gear !== undefined) {
        if (game.pt.type === "manual") game.shift(gear);
        else game.select(gear < 0 ? "R" : gear === 0 ? "N" : "D");
        return;
      }
      if (action === "park") game.select("P");
      else if (action === "restartEngine") game.restartEngine();
      else if (action === "headlights") game.toggleHeadlights();
      else if (action === "hazard") game.toggleHazard();
      else if (action === "indicatorLeft") game.toggleIndicator("left");
      else if (action === "indicatorRight") game.toggleIndicator("right");
      else if (action === "camera") toggleCamera();
      else if (action === "restart") {
        game.restart();
        setPause(false);
      } else if (action === "pause") setPause(!game.paused);
    };
    const up = (e: KeyboardEvent) => {
      const action = keyMap.get(e.code);
      if (action === "horn") game.horn = false;
      const held = action && HELD_KEYS[action];
      if (held) game.keys[held] = false;
    };
    const blur = () => {
      game.horn = false;
      game.keys = { up: false, down: false, left: false, right: false, space: false, clutch: false };
      if (screenRef.current === "playing" && !game.paused && !game.finished) {
        setPause(true);
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") blur();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      off();
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [game, setPause, toggleCamera, toMenu]);

  // Sonido de intermitentes: se activa solo durante la conducción no pausada para ahorrar timers y ciclos inútiles.
  useEffect(() => {
    if (screen !== "playing" || paused) return;
    let last = false;
    const id = window.setInterval(() => {
      if (game.indicator === "none" && !game.hazard) {
        last = false;
        return;
      }
      const on = game.t % 0.75 < 0.375;
      if (on !== last) tick(on);
      last = on;
    }, 100);
    return () => window.clearInterval(id);
  }, [game, screen, paused]);

  const openSetup = (mode: PlayMode | null) => {
    setPending(mode);
    setScreen("setup");
  };
  const openControlSettings = (from: Screen) => {
    setSettingsFrom(from);
    setScreen("settings");
  };
  const openCoach = () => {
    setHistory(loadHistory());
    setScreen("coach");
  };

  const handleSelectMap = (id: MapId) => {
    updateSettings({ ...settings, map: id });
  };

  const handleTeleportToLandmark = (landmark: MapLandmark) => {
    if (game.mode === "free" || game.mode === "practice") {
      const surfaceY = game.map.heightAt ? game.map.heightAt(landmark.x, landmark.z, 0) : 0;
      game.teleport(landmark.x, landmark.z, 0, surfaceY);
      showToast(`Teletransportado a: ${landmark.name}`);
      setShowMapSelector(false);
    }
  };

  const activeWeather = WEATHER_PRESETS.find((w) => w.id === currentWeather) ?? WEATHER_PRESETS[0];

  return (
    <div className="fixed inset-0 overflow-hidden bg-background">
      <div
        className="w-full h-full transition-all duration-700 ease-in-out"
        style={{ filter: activeWeather.filterStyle }}
      >
        <GameCanvas game={game} mapId={mapId} quality={settings.quality} />
      </div>

      {/* Efecto de lluvia y atmósfera climática */}
      {currentWeather === "rain" && (
        <div aria-hidden="true" className="weather-rain-layer pointer-events-none" />
      )}

      {/* Cinematic subtle vignette overlay for depth and focus */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgba(0,0,0,0.38)_100%)]"
      />
      {/* Barra superior de navegación unificada */}
      <header
        aria-label="Barra de herramientas y accesos del simulador"
        className="absolute top-3 inset-x-3 z-40 flex items-center justify-between pointer-events-none"
      >
        <div className="flex items-center gap-2 pointer-events-auto">
          {screen !== "menu" && (
            <button
              type="button"
              onClick={() => {
                if (screen === "playing") setConfirmExitOpen(true);
                else toMenu();
              }}
              className="hud-panel flex items-center gap-2 px-3 py-1.5 text-xs font-display font-bold uppercase tracking-wider text-foreground hover:border-primary/50 hover:text-primary transition cursor-pointer"
              title="Volver al menú principal"
            >
              <span>‹</span>
              <span>Menú</span>
            </button>
          )}
          {screen === "playing" && (
            <div className="hud-panel px-3 py-1.5 flex items-center gap-2 text-xs font-mono">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-muted-foreground uppercase font-semibold">
                {game.mode === "exam" ? "Modo Examen" : game.mode === "practice" ? "Práctica" : game.mode === "parking" ? "Estacionamiento" : "Conducción libre"}
              </span>
            </div>
          )}
        </div>

        <nav aria-label="Accesos rápidos" className="flex items-center gap-2 pointer-events-auto">
          {showTelemetry && <PerfTelemetryBadge />}
          <button
            type="button"
            onClick={() => setShowTelemetry((v) => !v)}
            className="hud-panel p-2 text-xs text-muted-foreground hover:text-foreground transition cursor-pointer"
            title="Alternar indicador de rendimiento"
            aria-label="Alternar telemetría de rendimiento"
          >
            {showTelemetry ? "FPS" : "⚡"}
          </button>
          <button
            type="button"
            onClick={() => setShowWeatherSelector((v) => !v)}
            className="hud-panel flex items-center gap-1.5 px-3 py-1.5 text-xs font-display font-bold uppercase tracking-wider text-foreground hover:border-primary/50 transition cursor-pointer"
            title="Cambiar condiciones meteorológicas e iluminación de la calzada"
            aria-expanded={showWeatherSelector}
          >
            <span className="text-sm">{activeWeather.icon}</span>
            <span className="hidden sm:inline">{activeWeather.name}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowMapSelector((v) => !v)}
            className="hud-panel flex items-center gap-1.5 px-3 py-1.5 text-xs font-display font-bold uppercase tracking-wider text-foreground hover:border-primary/50 transition cursor-pointer"
            title="Cambiar escenario de conducción o explorar hitos"
            aria-expanded={showMapSelector}
          >
            <span className="text-primary text-sm">{MAP_BADGES[settings.map]?.icon ?? "📍"}</span>
            <span>{MAPS.find((m) => m.id === settings.map)?.name.split(" · ")[0] ?? "Mapa"}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowQuickHelp((v) => !v)}
            className="hud-panel p-2 text-xs font-bold text-muted-foreground hover:text-foreground transition cursor-pointer"
            title="Guía rápida de mandos y atajos"
            aria-label="Guía rápida de controles"
            aria-expanded={showQuickHelp}
          >
            ⌨
          </button>
          <button
            type="button"
            onClick={() => setIsTestAuditOpen(true)}
            className="hud-panel flex items-center gap-2 px-3.5 py-1.5 font-display text-xs font-bold uppercase tracking-wider text-primary border-primary/40 hover:bg-primary/20 transition shadow-lg cursor-pointer"
            title="Abrir auditoría y pruebas de fallos de autoescuela"
          >
            <span className="h-2 w-2 rounded-full bg-primary animate-pulse" />
            Test DGT & Faltas
          </button>
        </nav>
      </header>

      {/* Selector de Clima e Iluminación */}
      {showWeatherSelector && (
        <aside
          role="dialog"
          aria-label="Condiciones climáticas y ambientales"
          className="hud-panel absolute top-16 right-4 z-40 w-80 p-4 animate-slide-in shadow-2xl border border-primary/30"
        >
          <div className="flex items-center justify-between pb-2 border-b border-border">
            <span className="font-display font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
              <span>🌦️</span> Clima & Iluminación
            </span>
            <button
              type="button"
              onClick={() => setShowWeatherSelector(false)}
              className="text-muted-foreground hover:text-foreground font-mono cursor-pointer"
            >
              ✕
            </button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
            Ajusta la visibilidad y el ambiente para simular examen práctico en diferentes horas y condiciones.
          </p>
          <div className="mt-3 space-y-2">
            {WEATHER_PRESETS.map((w) => {
              const active = currentWeather === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    setCurrentWeather(w.id);
                    if (w.id === "night" && !game.headlights) {
                      game.toggleHeadlights();
                    }
                    showToast(`Clima cambiado: ${w.name}`);
                  }}
                  className={`w-full text-left p-2.5 rounded border transition-all flex items-start gap-2.5 cursor-pointer ${
                    active
                      ? "bg-primary/20 border-primary text-foreground shadow-sm"
                      : "bg-muted/30 border-transparent hover:border-white/20 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span className="text-xl shrink-0 mt-0.5">{w.icon}</span>
                  <div className="flex flex-col">
                    <div className="flex items-center gap-2">
                      <span className="font-display font-bold uppercase tracking-wide text-xs text-foreground">
                        {w.name}
                      </span>
                      {active && (
                        <span className="text-[9px] bg-primary text-primary-foreground font-bold px-1.5 py-0.2 rounded">
                          ACTIVO
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-muted-foreground leading-snug mt-0.5">
                      {w.desc}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>
      )}

      {showQuickHelp && (
        <aside
          role="dialog"
          aria-label="Atajos de teclado y conducción"
          className="hud-panel absolute top-16 right-4 z-40 w-80 p-4 text-xs animate-slide-in shadow-2xl border border-white/20"
        >
          <div className="flex items-center justify-between pb-2 border-b border-border">
            <span className="font-display font-bold uppercase tracking-wider text-primary">Atajos de conducción</span>
            <button
              type="button"
              onClick={() => setShowQuickHelp(false)}
              className="text-muted-foreground hover:text-foreground font-mono cursor-pointer"
            >
              ✕
            </button>
          </div>
          <div className="mt-3 space-y-1.5 font-mono text-[11px]">
            <div className="flex justify-between items-center"><span className="text-muted-foreground">Acelerar / Frenar</span><span className="kbd text-[10px]">W / S · ↑ / ↓</span></div>
            <div className="flex justify-between items-center"><span className="text-muted-foreground">Dirección</span><span className="kbd text-[10px]">A / D · ← / →</span></div>
            <div className="flex justify-between items-center"><span className="text-muted-foreground">Freno de mano</span><span className="kbd text-[10px]">Espacio</span></div>
            <div className="flex justify-between items-center"><span className="text-muted-foreground">Intermitentes</span><span className="kbd text-[10px]">Q / E</span></div>
            <div className="flex justify-between items-center"><span className="text-muted-foreground">Cámara</span><span className="kbd text-[10px]">C</span></div>
            <div className="flex justify-between items-center"><span className="text-muted-foreground">Claxon / Luces</span><span className="kbd text-[10px]">H / L</span></div>
            <div className="flex justify-between items-center"><span className="text-muted-foreground">Pausar</span><span className="kbd text-[10px]">P / Esc</span></div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-border flex items-center justify-between">
            <span className="text-[10px] text-muted-foreground">¿Quieres reasignar teclas?</span>
            <button
              type="button"
              onClick={() => {
                setShowQuickHelp(false);
                openControlSettings(screen);
              }}
              className="text-xs font-display font-bold uppercase tracking-wider text-primary hover:underline cursor-pointer"
            >
              Configurar →
            </button>
          </div>
        </aside>
      )}

      {/* Panel flotante Selector de Mapas y Ciudades con Puntos de Interés */}
      {showMapSelector && (
        <aside
          role="dialog"
          aria-label="Seleccionar mapa de conducción"
          className="hud-panel absolute top-16 right-4 z-40 w-84 max-h-[82vh] overflow-y-auto p-4 animate-slide-in shadow-2xl border border-primary/30"
        >
          <div className="flex items-center justify-between pb-2 border-b border-border">
            <span className="font-display font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
              <span>📍</span> Escenario de conducción
            </span>
            <button
              type="button"
              onClick={() => setShowMapSelector(false)}
              className="text-muted-foreground hover:text-foreground font-mono cursor-pointer"
            >
              ✕
            </button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
            Elige la ciudad o circuito para el modo libre, examen y prácticas con sus puntos de interés reales.
          </p>
          <div className="mt-3 space-y-2.5">
            {MAPS.map((m) => {
              const active = settings.map === m.id;
              const desc = MAP_DESCRIPTIONS[m.id];
              const landmarks = MAP_LANDMARKS[m.id];
              const badge = MAP_BADGES[m.id];
              return (
                <div
                  key={m.id}
                  className={`rounded-md transition-all flex flex-col gap-1.5 border p-2.5 ${
                    active
                      ? "bg-primary/20 border-primary text-foreground shadow-sm"
                      : "bg-muted/30 border-transparent hover:border-white/20 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectMap(m.id)}
                    className="w-full text-left cursor-pointer flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="text-base">{badge?.icon ?? "📍"}</span>
                        <span className="font-display font-bold tracking-wide text-sm text-foreground">
                          {m.name}
                        </span>
                      </div>
                      {active ? (
                        <span className="text-[10px] bg-primary text-primary-foreground font-bold px-1.5 py-0.5 rounded">
                          ACTIVO
                        </span>
                      ) : badge?.tag ? (
                        <span className={`text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded border ${badge.bg}`}>
                          {badge.tag}
                        </span>
                      ) : null}
                    </div>
                    <span className="text-[11px] leading-snug">
                      {desc}
                    </span>
                  </button>

                  {/* Puntos destacados / Hitos del mapa para el carnet */}
                  {landmarks && landmarks.length > 0 && (
                    <div className="mt-1 pt-1.5 border-t border-border/50">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] uppercase font-mono font-bold tracking-wider text-primary/90">
                          Puntos de interés:
                        </span>
                        {active && (screen === "playing" && (game.mode === "free" || game.mode === "practice")) && (
                          <span className="text-[9px] text-muted-foreground">Clic para viajar</span>
                        )}
                      </div>
                      <ul className="mt-1 space-y-1">
                        {landmarks.slice(0, 3).map((lm) => {
                          const canTeleport = active && screen === "playing" && (game.mode === "free" || game.mode === "practice");
                          return (
                            <li key={lm.name} className="flex items-start justify-between gap-1 text-[10px]">
                              <div className="flex items-start gap-1 flex-1">
                                <span className="text-primary font-mono">•</span>
                                <span className="font-medium text-foreground">{lm.name}:</span>
                                <span className="text-muted-foreground line-clamp-1">{lm.description}</span>
                              </div>
                              {canTeleport && (
                                <button
                                  type="button"
                                  onClick={() => handleTeleportToLandmark(lm)}
                                  className="text-[9px] text-primary hover:underline font-mono ml-1 whitespace-nowrap cursor-pointer"
                                >
                                  [Ir]
                                </button>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </aside>
      )}

      <FaultSimulatorModal
        isOpen={isTestAuditOpen}
        onClose={() => setIsTestAuditOpen(false)}
        game={game}
      />

      <AlertDialog open={confirmExitOpen} onOpenChange={setConfirmExitOpen}>
        <AlertDialogContent className="hud-panel border-primary/30">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-xl uppercase tracking-wider text-destructive">
              ¿Abandonar sesión actual?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground text-sm">
              Si sales ahora al menú principal se perderá el progreso de la prueba o maniobra en curso.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4">
            <AlertDialogCancel className="btn-ghost">Continuar conduciendo</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmExitOpen(false);
                toMenu();
              }}
              className="btn-primary bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Salir al menú
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {screen === "playing" && <HUD game={game} onPause={() => setPause(true)} onToggleCamera={toggleCamera} />}
      {screen === "playing" && paused && (
        <PauseMenu
          mode={game.mode}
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
            if (game.mode === "exam") game.finish(false);
            else if (game.mode === "parking") game.finishParking();
            else game.endSession();
          }}
          onMenu={() => setConfirmExitOpen(true)}
          onSettings={() => openControlSettings("playing")}
          quality={settings.quality}
          onQuality={(quality) => updateSettings({ ...settings, quality })}
        />
      )}
      {screen === "menu" && (
        <MainMenu
          settings={settings}
          onQuality={(quality) => updateSettings({ ...settings, quality })}
          pads={pads}
          padSupported={padOk}
          onExam={() => openSetup("exam")}
          onPractice={() => openSetup("practice")}
          onFree={() => openSetup("free")}
          onParking={() => openSetup("parking")}
          onCar={() => openSetup(null)}
          onControls={() => setScreen("controls")}
          onSettings={() => openControlSettings("menu")}
          onHardware={() => setScreen("hardware")}
          onDiagnostic={() => setScreen("diagnostic")}
          onHistory={() => {
            setHistory(loadHistory());
            setScreen("history");
          }}
          onCoach={openCoach}
          onTheory={() => setScreen("theory")}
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
      {screen === "controls" && <ControlsScreen onBack={() => setScreen("menu")} pads={pads} padSupported={padOk} onSettings={() => openControlSettings("controls")} />}
      {screen === "settings" && <ControlSettingsScreen pads={pads} padSupported={padOk} onBack={() => setScreen(settingsFrom)} onWheel={() => setScreen("hardware")} />}
      {screen === "theory" && <TheoryScreen onBack={() => setScreen("menu")} />}
      {screen === "coach" && <CoachScreen history={history} onBack={() => setScreen("menu")} onPractice={() => openSetup("practice")} onExam={() => openSetup("exam")} />}
      {screen === "history" && <HistoryScreen history={history} onBack={() => setScreen("menu")} onCleared={() => setHistory([])} />}
      {screen === "results" && result && (
        <ResultsScreen result={result.r} previous={result.prev} onRetry={() => start(result.r.kind, settings)} onMenu={toMenu} onCoach={() => { toMenu(); openCoach(); }} />
      )}
    </div>
  );
}
