import { ClipboardCheck, Car, Keyboard, History, ArrowLeft, Trash2, TrendingDown, TrendingUp, Minus, RotateCcw, Home, Settings2, Play, Check } from "lucide-react";
import type { ExamResult } from "../sim/game";
import { EVALUATION_CONFIG } from "../sim/rules-config";
import { clearHistory, fmtTime, type HistoryEntry, type Settings } from "./services";

const TRANSMISSION_LABEL = { manual: "Manual", automatic: "Automático" } as const;
const CAMERA_LABEL = { first: "Primera persona", third: "Tercera persona" } as const;

export function MainMenu({ settings, onExam, onPractice, onCar, onControls, onHistory }: { settings: Settings; onExam: () => void; onPractice: () => void; onCar: () => void; onControls: () => void; onHistory: () => void }) {
  return (
    <div className="menu-backdrop absolute inset-0 flex items-center">
      <div className="ml-[6vw] max-w-xl">
        <div className="road-stripe mb-6 h-1.5 w-56 rounded-full" />
        <h1 className="font-display text-7xl font-extrabold uppercase leading-none tracking-tight md:text-8xl">
          Autoescuela <span className="text-primary">3D</span>
        </h1>
        <p className="mt-4 font-display text-xl font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          Prepárate para el examen práctico de conducir
        </p>
        <div className="mt-10 flex flex-col gap-3">
          <button className="btn btn-primary px-7 py-4 text-2xl" onClick={onExam}>
            <ClipboardCheck className="h-7 w-7" /> Empezar examen
          </button>
          <button className="btn btn-ghost px-7 py-3.5 text-xl" onClick={onPractice}>
            <Car className="h-6 w-6" /> Modo práctica
          </button>
          <button className="btn btn-ghost px-7 py-3 text-lg" onClick={onCar}>
            <Settings2 className="h-5 w-5" /> Seleccionar coche
            <span className="ml-auto text-sm font-medium normal-case tracking-normal text-muted-foreground">
              {TRANSMISSION_LABEL[settings.transmission]} · {CAMERA_LABEL[settings.camera]}
            </span>
          </button>
          <div className="grid grid-cols-2 gap-3">
            <button className="btn btn-ghost justify-center px-5 py-3 text-lg" onClick={onControls}>
              <Keyboard className="h-5 w-5" /> Controles
            </button>
            <button className="btn btn-ghost justify-center px-5 py-3 text-lg" onClick={onHistory}>
              <History className="h-5 w-5" /> Mis resultados
            </button>
          </div>
        </div>
        <p className="mt-8 max-w-md text-sm text-muted-foreground">
          Examen práctico del permiso B: circulación por la derecha, semáforos, STOP, rotondas, pasos de peatones y
          estacionamiento final. Criterios de evaluación provisionales, no oficiales de la DGT.
        </p>
      </div>
    </div>
  );
}

function Panel({ title, onBack, children }: { title: string; onBack: () => void; children: React.ReactNode }) {
  return (
    <div className="menu-backdrop absolute inset-0 overflow-y-auto">
      <div className="mx-auto my-10 max-w-3xl px-6">
        <button className="btn btn-ghost mb-6 px-4 py-2 text-base" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" /> Volver
        </button>
        <h2 className="font-display text-5xl font-extrabold uppercase tracking-tight">{title}</h2>
        <div className="road-stripe mb-8 mt-3 h-1 w-40 rounded-full" />
        {children}
      </div>
    </div>
  );
}

const CONTROLS: [string[], string][] = [
  [["W", "↑"], "Acelerar"],
  [["S", "↓"], "Frenar (automático: mantener parado para marcha atrás)"],
  [["A", "←"], "Girar a la izquierda"],
  [["D", "→"], "Girar a la derecha"],
  [["Q"], "Intermitente izquierdo"],
  [["E"], "Intermitente derecho"],
  [["Espacio"], "Freno de mano"],
  [["C"], "Cambiar cámara (primera / tercera persona)"],
  [["Ratón"], "Arrastrar para mirar alrededor (primera persona)"],
  [["R"], "Reiniciar examen"],
  [["Esc"], "Pausa"],
];

const GEAR_CONTROLS_MANUAL: [string[], string][] = [
  [["Shift"], "Embrague (mantener pisado)"],
  [["1", "2", "3", "4", "5"], "Primera a quinta"],
  [["0"], "Punto muerto (N)"],
  [["X"], "Marcha atrás (R), con el coche parado"],
  [["K"], "Arrancar el motor si se ha calado"],
];

const GEAR_CONTROLS_AUTO: [string[], string][] = [
  [["P"], "Parking (con el coche parado)"],
  [["X"], "Marcha atrás (R)"],
  [["0"], "Punto muerto (N)"],
  [["1"], "Conducción (D)"],
];

function ControlRow({ keys, label }: { keys: string[]; label: string }) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 py-3">
      <span className="text-lg">{label}</span>
      <span className="flex flex-wrap justify-end gap-1.5">
        {keys.map((k) => (
          <span key={k} className="kbd">{k}</span>
        ))}
      </span>
    </div>
  );
}

function Choice({ label, desc, selected, onClick }: { label: string; desc: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`hud-panel relative flex flex-col items-start gap-1 p-5 text-left transition-colors ${selected ? "border-primary ring-2 ring-primary" : "hover:bg-secondary"}`}
    >
      {selected && <Check className="absolute right-4 top-4 h-5 w-5 text-primary" />}
      <span className="font-display text-2xl font-bold uppercase">{label}</span>
      <span className="text-sm text-muted-foreground">{desc}</span>
    </button>
  );
}

export function SetupScreen({ mode, settings, onChange, onStart, onBack }: { mode: "exam" | "practice" | null; settings: Settings; onChange: (s: Settings) => void; onStart: () => void; onBack: () => void }) {
  const title = mode === "exam" ? "Preparar examen" : mode === "practice" ? "Preparar práctica" : "Seleccionar coche";
  return (
    <Panel title={title} onBack={onBack}>
      <h3 className="font-display text-sm font-semibold uppercase tracking-[0.25em] text-muted-foreground">Transmisión</h3>
      <div className="mt-2 grid gap-3 md:grid-cols-2">
        <Choice label="Manual" desc="Embrague (Shift), cinco marchas y marcha atrás. El motor se puede calar." selected={settings.transmission === "manual"} onClick={() => onChange({ ...settings, transmission: "manual" })} />
        <Choice label="Automático" desc="P · R · N · D. Solo acelerar, frenar y girar; las marchas cambian solas." selected={settings.transmission === "automatic"} onClick={() => onChange({ ...settings, transmission: "automatic" })} />
      </div>
      <h3 className="mt-8 font-display text-sm font-semibold uppercase tracking-[0.25em] text-muted-foreground">Cámara</h3>
      <div className="mt-2 grid gap-3 md:grid-cols-2">
        <Choice label="Primera persona" desc="Desde el asiento del conductor: volante, cuadro, espejos. Arrastra el ratón para mirar." selected={settings.camera === "first"} onClick={() => onChange({ ...settings, camera: "first" })} />
        <Choice label="Tercera persona" desc="Detrás y por encima del coche, siguiéndolo con suavidad." selected={settings.camera === "third"} onClick={() => onChange({ ...settings, camera: "third" })} />
      </div>
      <p className="mt-4 text-sm text-muted-foreground">Puedes cambiar de cámara en cualquier momento con la tecla C. Recordaremos tu elección.</p>
      <button className="btn btn-primary mt-8 px-7 py-4 text-2xl" onClick={onStart}>
        {mode ? (
          <>
            <Play className="h-6 w-6" /> Empezar
          </>
        ) : (
          <>
            <Check className="h-6 w-6" /> Guardar
          </>
        )}
      </button>
    </Panel>
  );
}


export function ControlsScreen({ onBack }: { onBack: () => void }) {
  return (
    <Panel title="Controles" onBack={onBack}>

      <div className="hud-panel divide-y divide-border">
        {CONTROLS.map(([keys, label]) => (
          <div key={label} className="flex items-center justify-between px-5 py-3">
            <span className="text-lg">{label}</span>
            <span className="flex gap-2">
              {keys.map((k) => (
                <span key={k} className="kbd">{k}</span>
              ))}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="hud-panel divide-y divide-border">
          <h3 className="px-5 pt-4 pb-2 font-display text-xl font-bold uppercase text-primary">Coche manual</h3>
          {GEAR_CONTROLS_MANUAL.map(([keys, label]) => (
            <ControlRow key={label} keys={keys} label={label} />
          ))}
        </div>
        <div className="hud-panel divide-y divide-border">
          <h3 className="px-5 pt-4 pb-2 font-display text-xl font-bold uppercase text-primary">Coche automático</h3>
          {GEAR_CONTROLS_AUTO.map(([keys, label]) => (
            <ControlRow key={label} keys={keys} label={label} />
          ))}
          <p className="px-5 py-3 text-sm text-muted-foreground">Las marchas suben y bajan solas. Pulsa W para salir de P.</p>
        </div>
      </div>
      <div className="mt-4 hud-panel p-5 text-muted-foreground">
        <span className="font-display font-bold uppercase text-foreground">Cómo salir con el manual: </span>
        pisa el embrague (mantén Shift), mete primera (1), mantén W y suelta Shift. Si sueltas el embrague sin dar gas, el motor
        se cala. Al frenar hasta parar, pisa también el embrague.
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="hud-panel p-5">
          <h3 className="font-display text-xl font-bold uppercase text-primary">Consejos</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            <li>Circula siempre por el carril derecho.</li>
            <li>En las rotondas se circula en sentido antihorario y se cede el paso a quien ya está dentro.</li>
            <li>Señaliza con el intermitente antes de girar y al salir de la rotonda.</li>
            <li>En un STOP hay que detenerse por completo.</li>
          </ul>
        </div>
        <div className="hud-panel p-5">
          <h3 className="font-display text-xl font-bold uppercase text-primary">Criterios provisionales</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            <li>{EVALUATION_CONFIG.maxEliminatorias} falta eliminatoria: NO APTO.</li>
            <li>{EVALUATION_CONFIG.maxDeficientes} faltas deficientes: NO APTO.</li>
            <li>1 deficiente + {EVALUATION_CONFIG.deficientesConLeves.leves} leves: NO APTO.</li>
            <li>{EVALUATION_CONFIG.maxLeves} faltas leves: NO APTO.</li>
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">Inspirados en el baremo de la DGT, pero no son los criterios oficiales.</p>
        </div>
      </div>
    </Panel>
  );
}

export function HistoryScreen({ history, onBack, onCleared }: { history: HistoryEntry[]; onBack: () => void; onCleared: () => void }) {
  const aptos = history.filter((h) => h.apto).length;
  return (
    <Panel title="Mis resultados" onBack={onBack}>
      {history.length === 0 ? (
        <div className="hud-panel p-8 text-center text-lg text-muted-foreground">Todavía no has hecho ningún examen. ¡Empieza el primero!</div>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-3 gap-3">
            <Stat label="Exámenes" value={history.length} />
            <Stat label="Aptos" value={aptos} />
            <Stat label="% de aprobados" value={`${Math.round((aptos / history.length) * 100)}%`} />
          </div>
          <div className="hud-panel overflow-hidden">
            <table className="w-full text-left">
              <thead className="font-display text-xs uppercase tracking-widest text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="px-4 py-3">Fecha</th>
                  <th className="px-4 py-3">Duración</th>
                  <th className="px-4 py-3">Resultado</th>
                  <th className="px-4 py-3">Faltas (L/D/E)</th>
                  <th className="px-4 py-3">Evolución</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h, i) => {
                  const prev = history[i + 1];
                  const diff = prev ? h.total - prev.total : null;
                  return (
                    <tr key={h.date} className="border-b border-border/50 last:border-0">
                      <td className="px-4 py-3">{new Date(h.date).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" })}</td>
                      <td className="px-4 py-3 tabular-nums">{fmtTime(h.durationSec)}</td>
                      <td className={`px-4 py-3 font-display text-lg font-bold ${h.apto ? "text-success" : "text-destructive"}`}>{h.apto ? "APTO" : "NO APTO"}</td>
                      <td className="px-4 py-3 tabular-nums">
                        {h.total} <span className="text-muted-foreground">({h.leve}/{h.deficiente}/{h.eliminatoria})</span>
                      </td>
                      <td className="px-4 py-3">
                        {diff === null ? (
                          <span className="text-muted-foreground">Primer intento</span>
                        ) : diff < 0 ? (
                          <span className="inline-flex items-center gap-1 text-success"><TrendingDown className="h-4 w-4" /> {Math.abs(diff)} faltas menos</span>
                        ) : diff > 0 ? (
                          <span className="inline-flex items-center gap-1 text-destructive"><TrendingUp className="h-4 w-4" /> {diff} faltas más</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-muted-foreground"><Minus className="h-4 w-4" /> Igual</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <button
            className="btn btn-ghost mt-4 px-4 py-2 text-sm"
            onClick={() => {
              clearHistory();
              onCleared();
            }}
          >
            <Trash2 className="h-4 w-4" /> Borrar historial
          </button>
        </>
      )}
    </Panel>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="hud-panel p-4">
      <div className="font-display text-xs uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className={`font-display font-bold ${typeof value === "string" && value.length > 8 ? "text-2xl leading-10" : "text-4xl"}`}>{value}</div>
    </div>
  );
}

export function ResultsScreen({ result, previous, onRetry, onMenu }: { result: ExamResult; previous: HistoryEntry | null; onRetry: () => void; onMenu: () => void }) {
  const total = result.violations.length;
  return (
    <div className="menu-backdrop absolute inset-0 overflow-y-auto">
      <div className="mx-auto my-10 max-w-4xl px-6">
        <div className="font-display text-sm font-semibold uppercase tracking-[0.3em] text-muted-foreground">Resultado del examen</div>
        <div className={`mt-2 font-display text-8xl font-extrabold uppercase leading-none ${result.apto ? "text-success" : "text-destructive"}`}>
          {result.apto ? "APTO" : "NO APTO"}
        </div>
        <p className="mt-3 text-lg text-muted-foreground">{result.reason}</p>
        {previous && (
          <p className="mt-1 text-sm text-muted-foreground">
            Intento anterior: {previous.apto ? "APTO" : "NO APTO"} con {previous.total} faltas
            {total < previous.total ? ` · has mejorado en ${previous.total - total}` : total > previous.total ? ` · ${total - previous.total} faltas más que la última vez` : " · mismo número de faltas"}.
          </p>
        )}

        <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Tiempo total" value={fmtTime(result.durationSec)} />
          <div className="hud-panel p-4">
            <div className="font-display text-xs uppercase tracking-widest text-muted-foreground">Faltas leves</div>
            <div className="sev-leve font-display text-4xl font-bold">{result.counts.leve}</div>
          </div>
          <div className="hud-panel p-4">
            <div className="font-display text-xs uppercase tracking-widest text-muted-foreground">Deficientes</div>
            <div className="sev-deficiente font-display text-4xl font-bold">{result.counts.deficiente}</div>
          </div>
          <div className="hud-panel p-4">
            <div className="font-display text-xs uppercase tracking-widest text-muted-foreground">Eliminatorias</div>
            <div className="sev-eliminatoria font-display text-4xl font-bold">{result.counts.eliminatoria}</div>
          </div>
        </div>

        <h3 className="mt-10 font-display text-3xl font-bold uppercase">Detalle de faltas</h3>
        {total === 0 ? (
          <div className="hud-panel mt-3 p-6 text-lg">Ninguna falta registrada. ¡Enhorabuena!</div>
        ) : (
          <div className="mt-3 flex flex-col gap-2">
            {result.violations.map((v) => (
              <div key={v.id} className="hud-panel p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="font-display text-xl font-bold">{v.title}</div>
                  <div className={`font-display text-sm font-bold uppercase tracking-widest sev-${v.severity}`}>Falta {v.severity}</div>
                </div>
                <div className="mt-1 text-sm text-muted-foreground">
                  {fmtTime(v.time)} · {v.location} · {v.detail}
                </div>
                <p className="mt-2">{v.explanation}</p>
              </div>
            ))}
          </div>
        )}

        <h3 className="mt-10 font-display text-3xl font-bold uppercase">Sugerencias de mejora</h3>
        <ul className="hud-panel mt-3 list-disc space-y-2 p-6 pl-10">
          {result.suggestions.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>

        <p className="mt-6 text-xs text-muted-foreground">
          Evaluación con criterios provisionales de este simulador. No sustituye a la valoración oficial de la DGT.
        </p>

        <div className="mt-8 flex flex-wrap gap-3 pb-10">
          <button className="btn btn-primary px-6 py-3 text-xl" onClick={onRetry}>
            <RotateCcw className="h-5 w-5" /> Repetir examen
          </button>
          <button className="btn btn-ghost px-6 py-3 text-xl" onClick={onMenu}>
            <Home className="h-5 w-5" /> Menú principal
          </button>
        </div>
      </div>
    </div>
  );
}

export function PauseMenu({ exam, onResume, onRestart, onFinish, onMenu }: { exam: boolean; onResume: () => void; onRestart: () => void; onFinish: () => void; onMenu: () => void }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-background/60 backdrop-blur-sm">
      <div className="hud-panel flex w-80 flex-col gap-3 p-6">
        <h2 className="mb-2 text-center font-display text-4xl font-extrabold uppercase">Pausa</h2>
        <button className="btn btn-primary justify-center py-3 text-lg" onClick={onResume}>Continuar</button>
        <button className="btn btn-ghost justify-center py-3 text-lg" onClick={onRestart}>{exam ? "Reiniciar examen" : "Reiniciar"}</button>
        {exam && <button className="btn btn-ghost justify-center py-3 text-lg" onClick={onFinish}>Terminar examen</button>}
        <button className="btn btn-ghost justify-center py-3 text-lg" onClick={onMenu}>Menú principal</button>
      </div>
    </div>
  );
}
