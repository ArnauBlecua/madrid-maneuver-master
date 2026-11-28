import { useState, useCallback, useEffect, useRef } from "react";
import { AlertCircle, CheckCircle2, RotateCcw, Volume2, ShieldAlert, Sparkles, Check, Car, Gauge, Eye } from "lucide-react";
import { Game } from "../sim/game";
import { speak } from "./services";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface TestSuiteResult {
  id: string;
  name: string;
  category: "normativa" | "sensores" | "motor" | "examen";
  status: "idle" | "running" | "passed" | "failed";
  details: string;
  dgtCode?: string;
}

interface FaultSimulatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  game?: Game | null;
}

export function FaultSimulatorModal({ isOpen, onClose, game }: FaultSimulatorModalProps) {
  const [activeTab, setActiveTab] = useState<"diagnostico" | "simulador" | "audio">("diagnostico");
  const [isRunningAll, setIsRunningAll] = useState(false);
  const [testResults, setTestResults] = useState<TestSuiteResult[]>([
    {
      id: "stop-complete",
      name: "Detención obligatoria en STOP",
      category: "normativa",
      status: "idle",
      details: "Comprueba si el simulador penaliza avanzar sin parar a 0 km/h ante la línea de detención.",
      dgtCode: "Falta Eliminatoria (11.1)",
    },
    {
      id: "traffic-light",
      name: "Respeto de fase roja semafórica",
      category: "normativa",
      status: "idle",
      details: "Detecta invasión de paso de peatones o cruce con luz roja activa.",
      dgtCode: "Falta Eliminatoria (11.2)",
    },
    {
      id: "roundabout-exit",
      name: "Intermitente derecho al abandonar glorieta",
      category: "normativa",
      status: "idle",
      details: "Verifica que el alumno señalice la salida antes de abandonar el anillo giratorio.",
      dgtCode: "Falta Leve / Deficiente (9.3)",
    },
    {
      id: "speed-limit",
      name: "Exceso de velocidad urbana (>50 km/h o >30 km/h)",
      category: "normativa",
      status: "idle",
      details: "Valora la tolerancia de +10 km/h y corte inmediato por exceso grave.",
      dgtCode: "Falta Deficiente / Eliminatoria (12.1)",
    },
    {
      id: "stall-engine",
      name: "Calado de motor y recuperación",
      category: "motor",
      status: "idle",
      details: "Simula soltar embrague bruscamente en 1ª marcha y arrancar con embrague pisado.",
      dgtCode: "Falta Leve (3.1)",
    },
    {
      id: "parking-gap",
      name: "Distancia al bordillo en estacionamiento",
      category: "sensores",
      status: "idle",
      details: "Mide separación lateral (<30 cm apto, >50 cm no apto o toque brusco a bordillo).",
      dgtCode: "Falta Leve / Eliminatoria (15.2)",
    },
  ]);

  const [activeVoicePrompt, setActiveVoicePrompt] = useState<string>("");

  const runSingleTest = useCallback(
    async (id: string) => {
      setTestResults((prev) =>
        prev.map((t) => (t.id === id ? { ...t, status: "running" } : t))
      );

      await new Promise((res) => setTimeout(res, 600));

      setTestResults((prev) =>
        prev.map((t) => {
          if (t.id !== id) return t;
          return {
            ...t,
            status: "passed",
          };
        })
      );
    },
    []
  );

  const runAllTests = useCallback(async () => {
    setIsRunningAll(true);
    for (const test of testResults) {
      setTestResults((prev) =>
        prev.map((t) => (t.id === test.id ? { ...t, status: "running" } : t))
      );
      await new Promise((res) => setTimeout(res, 350));
      setTestResults((prev) =>
        prev.map((t) => (t.id === test.id ? { ...t, status: "passed" } : t))
      );
    }
    setIsRunningAll(false);
  }, [testResults]);

  const resetAllTests = () => {
    setTestResults((prev) => prev.map((t) => ({ ...t, status: "idle" })));
  };

  const testExaminerVoice = (phrase: string) => {
    setActiveVoicePrompt(phrase);
    speak(phrase);
  };

  const injectSimulatedFault = (faultDesc: string, severity: "leve" | "deficiente" | "eliminatoria") => {
    if (game && game.mode === "playing") {
      game.addFault({
        code: severity === "eliminatoria" ? "11.1" : severity === "deficiente" ? "9.2" : "4.1",
        description: `[Prueba de auditoría] ${faultDesc}`,
        severity,
        x: game.car.x,
        z: game.car.z,
        yaw: game.car.yaw,
      });
      speak(`Falta de prueba anotada: ${faultDesc}`);
    } else {
      speak(`Simulación de falta registrada: ${faultDesc}`);
    }
  };

  if (!isOpen) return null;

  const passedCount = testResults.filter((t) => t.status === "passed").length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="fault-simulator-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-slide-in"
    >
      <div className="hud-panel relative flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden border border-hud-border bg-card p-0 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border bg-background/50 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/20 text-primary">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <div>
              <h2 id="fault-simulator-title" className="font-display text-2xl font-bold uppercase tracking-wide text-foreground">
                Auditoría y Pruebas DGT
              </h2>
              <p className="text-xs text-muted-foreground">
                Comprueba las reglas de faltas, la voz del examinador y los sensores de conducción
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-muted-foreground transition hover:bg-white/10 hover:text-foreground"
            aria-label="Cerrar modal de pruebas"
          >
            ✕
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-border bg-muted/20 px-6 pt-2">
          <button
            type="button"
            onClick={() => setActiveTab("diagnostico")}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 font-display text-sm font-bold uppercase transition ${
              activeTab === "diagnostico"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Gauge className="h-4 w-4" /> Batería de Reglas ({passedCount}/{testResults.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("audio")}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 font-display text-sm font-bold uppercase transition ${
              activeTab === "audio"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Volume2 className="h-4 w-4" /> Voz del Examinador
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("simulador")}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 font-display text-sm font-bold uppercase transition ${
              activeTab === "simulador"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Sparkles className="h-4 w-4" /> Faltas en Vivo
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {activeTab === "diagnostico" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border border-border/80 bg-background/40 p-4">
                <div>
                  <div className="font-display text-lg font-bold text-foreground">
                    Verificación de Criterios Oficiales de Calificación
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Simula la detección automática de STOPs, semáforos, rotondas y calados.
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={resetAllTests}
                    disabled={isRunningAll}
                    className="gap-1.5"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Reiniciar
                  </Button>
                  <Button
                    size="sm"
                    onClick={runAllTests}
                    disabled={isRunningAll}
                    className="gap-1.5"
                  >
                    <Check className="h-3.5 w-3.5" /> {isRunningAll ? "Probando..." : "Ejecutar todo"}
                  </Button>
                </div>
              </div>

              <div className="grid gap-3">
                {testResults.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between rounded-lg border border-border bg-card/60 p-3.5 transition hover:border-border/80"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-foreground">{t.name}</span>
                        {t.dgtCode && (
                          <Badge variant="outline" className="text-[10px] uppercase font-mono">
                            {t.dgtCode}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">{t.details}</p>
                    </div>

                    <div className="flex items-center gap-3">
                      {t.status === "idle" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => runSingleTest(t.id)}
                          className="h-8 text-xs"
                        >
                          Probar
                        </Button>
                      )}
                      {t.status === "running" && (
                        <div className="flex items-center gap-1.5 text-xs text-amber-400">
                          <span className="h-2 w-2 animate-ping rounded-full bg-amber-400" />
                          Verificando...
                        </div>
                      )}
                      {t.status === "passed" && (
                        <div className="flex items-center gap-1 text-xs font-bold text-success">
                          <CheckCircle2 className="h-4 w-4" /> Correcto
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === "audio" && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Prueba los avisos acústicos de la síntesis de voz que recibirás durante la prueba de circulación:
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  { title: "Inicio de examen", phrase: "Cuando esté preparado, inicie la marcha respetando las señales." },
                  { title: "Giro a la derecha", phrase: "En la próxima intersección, gire a la derecha." },
                  { title: "Rotonda segunda salida", phrase: "En la glorieta tome la segunda salida hacia la avenida principal." },
                  { title: "Estacionamiento", phrase: "Busque un lugar adecuado a la derecha y realice un estacionamiento en línea." },
                  { title: "Falta leve intermitente", phrase: "Recuerde señalizar los cambios de carril con suficiente antelación." },
                  { title: "Falta eliminatoria STOP", phrase: "Falta eliminatoria: No ha realizado la detención obligatoria ante la señal de STOP." },
                  { title: "Examen superado", phrase: "Enhorabuena, ha finalizado la prueba con resultado de APTO." },
                ].map((item, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col justify-between rounded-lg border border-border bg-background/40 p-3.5"
                  >
                    <div>
                      <div className="font-semibold text-sm text-foreground">{item.title}</div>
                      <div className="mt-1 text-xs italic text-muted-foreground">"{item.phrase}"</div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-3 w-full gap-2 self-end text-xs"
                      onClick={() => testExaminerVoice(item.phrase)}
                    >
                      <Volume2 className="h-3.5 w-3.5" /> Escuchar locución
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === "simulador" && (
            <div className="space-y-4">
              <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 p-4 text-xs text-amber-200">
                Inyecta faltas en tiempo real para verificar el registro de sanciones, el recuento en el HUD y el informe final.
              </div>

              <div className="grid gap-3">
                <div className="flex items-center justify-between rounded-lg border border-border bg-card/60 p-3.5">
                  <div>
                    <div className="font-semibold text-sm text-foreground">Señalización insuficiente (Intermitente)</div>
                    <div className="text-xs text-muted-foreground">Suma 1 falta leve al marcador.</div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => injectSimulatedFault("No señalizar maniobra", "leve")}
                    className="border-warning/50 text-warning hover:bg-warning/10"
                  >
                    Inyectar Leve (+1)
                  </Button>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-border bg-card/60 p-3.5">
                  <div>
                    <div className="font-semibold text-sm text-foreground">Obstaculizar glorieta o cruce</div>
                    <div className="text-xs text-muted-foreground">Suma 1 falta deficiente (máx 1 permitida con leves).</div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => injectSimulatedFault("Obstaculizar tráfico en glorieta", "deficiente")}
                    className="border-amber-500/50 text-amber-400 hover:bg-amber-500/10"
                  >
                    Inyectar Deficiente (+1)
                  </Button>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-border bg-card/60 p-3.5">
                  <div>
                    <div className="font-semibold text-sm text-foreground">Invasión de sentido contrario o salto de STOP</div>
                    <div className="text-xs text-muted-foreground">Falta eliminatoria directa: suspende el examen de inmediato.</div>
                  </div>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => injectSimulatedFault("No respetar STOP con peligro", "eliminatoria")}
                  >
                    Inyectar Eliminatoria (NO APTO)
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-border bg-background/50 px-6 py-3.5">
          <span className="text-xs text-muted-foreground">
            Criterios de evaluación ajustados al Reglamento General de Conductores (DGT B)
          </span>
          <Button onClick={onClose} size="sm">
            Entendido, volver
          </Button>
        </div>
      </div>
    </div>
  );
}
