// Player settings: remap keyboard keys and gamepad buttons, tune steering sensitivity.
import { useEffect, useRef, useState } from "react";
import { Disc3, Gamepad2, Keyboard, RotateCcw, SlidersHorizontal, X } from "lucide-react";

import {
  KEY_GROUPS,
  PAD_ACTIONS,
  PAUSE_KEY,
  RESERVED_PAD_BUTTONS,
  STEERING_LIMITS,
  assignKey,
  assignPadButton,
  clearKey,
  defaultControls,
  keyLabel,
  padTuning,
  type ControlsConfig,
  type KeyAction,
  type SteeringSettings,
} from "../input/controls";
import { BUTTON_LABELS, stickToSteer, type PadAction, type PadFamily } from "../input/gamepad";
import { getControls, onControls, setControls } from "./controlsStore";
import { listDevices } from "./hardwareStore";
import { Range } from "./HardwareScreens";
import { PadStatus, Panel } from "./Screens";
import type { PadInfo } from "./useGamepads";

export const PAD_ACTION_LABELS: Record<PadAction, string> = {
  clutch: "Embrague (manual, mantener)",
  shiftUp: "Subir marcha",
  shiftDown: "Bajar marcha",
  camera: "Cambiar cámara",
  handbrake: "Freno de mano",
  indicatorLeft: "Intermitente izquierdo",
  indicatorRight: "Intermitente derecho",
  headlights: "Luces",
  hazard: "Luces de emergencia",
  pause: "Pausa",
};

const ACTION_LABEL: Record<KeyAction, string> = Object.fromEntries(
  KEY_GROUPS.flatMap((g) => g.actions.map((a) => [a.action, a.label])),
) as Record<KeyAction, string>;

type Listen = { kind: "key"; action: KeyAction; slot: 0 | 1 } | { kind: "pad"; action: PadAction } | null;

const x = (v: number) => `${v.toFixed(2)}×`;
const pct = (v: number) => `${Math.round(v * 100)}%`;

export function useControls(): ControlsConfig {
  const [c, setC] = useState(() => getControls());
  useEffect(() => onControls(setC), []);
  return c;
}

export function ControlSettingsScreen({ pads, padSupported, onBack, onWheel }: { pads: PadInfo[]; padSupported: boolean; onBack: () => void; onWheel: () => void }) {
  const cfg = useControls();
  const [listen, setListen] = useState<Listen>(null);
  const [note, setNote] = useState<string | null>(null);
  const family: PadFamily = pads.find((p) => p.standard && !p.wheel)?.family ?? "playstation";

  // keyboard capture
  useEffect(() => {
    if (listen?.kind !== "key") return;
    const down = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === PAUSE_KEY) {
        setListen(null);
        return;
      }
      const r = assignKey(getControls(), listen.action, listen.slot, e.code);
      setControls(r.cfg);
      setNote(r.displaced ? `La tecla ${keyLabel(e.code)} ya no hace «${ACTION_LABEL[r.displaced]}».` : null);
      setListen(null);
    };
    window.addEventListener("keydown", down, true);
    return () => window.removeEventListener("keydown", down, true);
  }, [listen]);

  // gamepad capture: first newly pressed button on a standard pad
  const baseline = useRef<boolean[]>([]);
  useEffect(() => {
    if (listen?.kind !== "pad") return;
    const pressedNow = () => {
      const d = listDevices().find((p) => p.mapping === "standard");
      return d ? d.buttons.map((b) => b.pressed) : [];
    };
    baseline.current = pressedNow();
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const now = pressedNow();
      const i = now.findIndex((p, idx) => p && !baseline.current[idx] && !RESERVED_PAD_BUTTONS.has(idx));
      baseline.current = now;
      if (i < 0) return;
      const r = assignPadButton(getControls(), listen.action, i);
      setControls(r.cfg);
      const lbl = BUTTON_LABELS[family][i] ?? `Botón ${i}`;
      setNote(r.swapped ? `${lbl} ahora es «${PAD_ACTION_LABELS[listen.action]}»; «${PAD_ACTION_LABELS[r.swapped]}» pasa al botón que tenía antes.` : null);
      setListen(null);
    };
    raf = requestAnimationFrame(loop);
    const esc = (e: KeyboardEvent) => {
      if (e.code === PAUSE_KEY) setListen(null);
    };
    window.addEventListener("keydown", esc);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", esc);
    };
  }, [listen, family]);

  const setSteering = (k: keyof SteeringSettings, v: number) => setControls({ ...cfg, steering: { ...cfg.steering, [k]: v } });
  const resetSteering = () => setControls({ ...cfg, steering: defaultControls().steering });
  const resetKeys = () => {
    setControls({ ...cfg, keys: defaultControls().keys });
    setNote(null);
  };
  const resetPad = () => {
    setControls({ ...cfg, pad: defaultControls().pad });
    setNote(null);
  };

  const isListening = (l: NonNullable<Listen>) =>
    listen?.kind === l.kind && listen.action === l.action && (l.kind === "pad" || (listen.kind === "key" && listen.slot === l.slot));

  return (
    <Panel title="Ajustes de controles" onBack={onBack}>
      <p className="-mt-2 mb-6 text-lg text-muted-foreground">Los cambios se guardan al momento y se recuerdan para la próxima vez.</p>

      {note && (
        <div role="status" className="hud-panel sticky top-2 z-10 mb-4 flex items-start justify-between gap-3 border-l-4 border-l-warning p-3 text-sm">
          <span>{note}</span>
          <button className="text-muted-foreground hover:text-foreground" onClick={() => setNote(null)} aria-label="Cerrar aviso">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ---------- steering ---------- */}
      <SectionTitle icon={<SlidersHorizontal className="h-6 w-6" />} title="Dirección" onReset={resetSteering} />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="hud-panel flex flex-col gap-4 p-5">
          <h4 className="font-display text-lg font-bold uppercase text-primary">Teclado</h4>
          <Range label="Velocidad de giro" {...lim("keyboardSpeed")} value={cfg.steering.keyboardSpeed} onChange={(v) => setSteering("keyboardSpeed", v)} format={x} />
          <p className="-mt-2 text-xs text-muted-foreground">Más alto: las ruedas giran más rápido mientras mantienes la tecla.</p>
          <Range label="Vuelta al centro (teclado y mando)" {...lim("returnSpeed")} value={cfg.steering.returnSpeed} onChange={(v) => setSteering("returnSpeed", v)} format={x} />
          <p className="-mt-2 text-xs text-muted-foreground">Más alto: el volante se endereza antes al soltar.</p>
        </div>
        <div className="hud-panel flex flex-col gap-4 p-5">
          <h4 className="font-display text-lg font-bold uppercase text-primary">Mando (joystick)</h4>
          <Range label="Sensibilidad" {...lim("padSensitivity")} value={cfg.steering.padSensitivity} onChange={(v) => setSteering("padSensitivity", v)} format={x} />
          <Range label="Zona muerta" {...lim("padDeadzone")} value={cfg.steering.padDeadzone} onChange={(v) => setSteering("padDeadzone", v)} format={pct} />
          <Range label="Curva de respuesta" {...lim("padCurve")} value={cfg.steering.padCurve} onChange={(v) => setSteering("padCurve", v)} format={(v) => (v <= 1.05 ? "Lineal" : v.toFixed(1))} />
          <StickPreview steering={cfg.steering} />
        </div>
      </div>
      <button className="btn btn-ghost mt-3 px-4 py-2 text-sm" onClick={onWheel}>
        <Disc3 className="h-4 w-4" /> Volante: grados de giro y sensibilidad en «Volante y pedales»
      </button>

      {/* ---------- keyboard ---------- */}
      <SectionTitle icon={<Keyboard className="h-6 w-6" />} title="Teclado" onReset={resetKeys} />
      <p className="-mt-1 mb-3 text-sm text-muted-foreground">
        Pulsa una casilla y después la tecla que quieras. Cada tecla solo puede hacer una cosa. Esc cancela y siempre sirve para pausar.
      </p>
      <div className="flex flex-col gap-4">
        {KEY_GROUPS.map((g) => (
          <div key={g.title} className="hud-panel overflow-hidden">
            <h4 className="border-b border-border px-5 py-2.5 font-display text-lg font-bold uppercase text-primary">{g.title}</h4>
            <div className="divide-y divide-border/50">
              {g.actions.map(({ action, label }) => (
                <div key={action} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2">
                  <span>{label}</span>
                  <span className="flex gap-2">
                    {([0, 1] as const).map((slot) => {
                      const code = cfg.keys[action][slot];
                      const locked = action === "pause" && slot === 0;
                      const active = isListening({ kind: "key", action, slot });
                      return (
                        <span key={slot} className="relative">
                          <button
                            className={`kbd min-w-24 justify-center ${active ? "ring-2 ring-primary" : ""} ${locked ? "cursor-default opacity-70" : "hover:bg-secondary"}`}
                            onClick={() => !locked && setListen(active ? null : { kind: "key", action, slot })}
                            disabled={locked}
                            aria-label={`${label}: ${locked ? "Esc (fija)" : code ? keyLabel(code) : "sin asignar"}`}
                          >
                            {active ? "Pulsa una tecla…" : keyLabel(code)}
                          </button>
                          {code && !locked && !active && (
                            <button
                              className="absolute -right-1.5 -top-1.5 rounded-full bg-muted p-0.5 text-muted-foreground hover:text-foreground"
                              onClick={() => setControls(clearKey(cfg, action, slot))}
                              aria-label={`Quitar ${keyLabel(code)} de ${label}`}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </span>
                      );
                    })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* ---------- gamepad ---------- */}
      <SectionTitle icon={<Gamepad2 className="h-6 w-6" />} title="Mando PlayStation / Xbox" onReset={resetPad} />
      <PadStatus pads={pads} supported={padSupported} />
      <p className="mb-3 mt-3 text-sm text-muted-foreground">
        El joystick izquierdo, R2 / RT y L2 / LT siempre son dirección, acelerador y freno. Pulsa una casilla y después el botón del mando; si ya
        estaba en uso, los dos botones se intercambian.
      </p>
      <div className="hud-panel divide-y divide-border/50 overflow-hidden">
        {PAD_ACTIONS.map((a) => {
          const active = isListening({ kind: "pad", action: a });
          const b = cfg.pad[a];
          return (
            <div key={a} className="flex items-center justify-between gap-2 px-5 py-2">
              <span>{PAD_ACTION_LABELS[a]}</span>
              <button
                className={`kbd min-w-36 justify-center hover:bg-secondary ${active ? "ring-2 ring-primary" : ""}`}
                onClick={() => setListen(active ? null : { kind: "pad", action: a })}
                aria-label={`${PAD_ACTION_LABELS[a]}: ${BUTTON_LABELS.playstation[b] ?? b} / ${BUTTON_LABELS.xbox[b] ?? b}`}
              >
                {active ? "Pulsa un botón…" : `${BUTTON_LABELS.playstation[b] ?? `Botón ${b}`} · ${BUTTON_LABELS.xbox[b] ?? `Botón ${b}`}`}
              </button>
            </div>
          );
        })}
      </div>
      <div className="h-12" />
    </Panel>
  );
}

function lim(k: keyof SteeringSettings) {
  const { min, max, step } = STEERING_LIMITS[k];
  return { min, max, step };
}

function SectionTitle({ icon, title, onReset }: { icon: React.ReactNode; title: string; onReset: () => void }) {
  return (
    <div className="mb-3 mt-10 flex items-center justify-between gap-3 first:mt-0">
      <h3 className="flex items-center gap-2 font-display text-3xl font-bold uppercase">
        <span className="text-primary">{icon}</span>
        {title}
      </h3>
      <button className="btn btn-ghost px-3 py-1.5 text-sm" onClick={onReset}>
        <RotateCcw className="h-4 w-4" /> Restablecer
      </button>
    </div>
  );
}

/** Response curve (stick travel → steering) plus the live stick position when a pad is connected. */
function StickPreview({ steering }: { steering: SteeringSettings }) {
  const t = padTuning(steering);
  const [live, setLive] = useState<number | null>(null);
  useEffect(() => {
    const id = window.setInterval(() => {
      const d = listDevices().find((p) => p.mapping === "standard");
      setLive(d ? (d.axes[0] ?? 0) : null);
    }, 50);
    return () => window.clearInterval(id);
  }, []);
  const W = 200;
  const H = 90;
  const pts = Array.from({ length: 41 }, (_, i) => {
    const sx = i / 40;
    const out = Math.abs(stickToSteer(sx, t));
    return `${(sx * W).toFixed(1)},${(H - out * H).toFixed(1)}`;
  }).join(" ");
  const liveOut = live === null ? null : Math.abs(stickToSteer(live, t));
  return (
    <div className="flex items-end gap-4">
      <svg viewBox={`-4 -4 ${W + 8} ${H + 8}`} className="h-24 w-48 text-primary" role="img" aria-label="Curva de respuesta del joystick">
        <rect x={0} y={0} width={W} height={H} className="fill-muted/40" />
        <line x1={0} y1={H} x2={W} y2={0} className="stroke-muted-foreground/40" strokeDasharray="4 4" />
        <polyline points={pts} fill="none" stroke="currentColor" strokeWidth={3} />
        {live !== null && liveOut !== null && <circle cx={Math.min(1, Math.abs(live)) * W} cy={H - liveOut * H} r={5} className="fill-foreground" />}
      </svg>
      <div className="text-xs text-muted-foreground">
        <div>Horizontal: recorrido del joystick</div>
        <div>Vertical: giro de las ruedas</div>
        {liveOut !== null && <div className="mt-1 font-semibold text-foreground">Ahora: {Math.round(liveOut * 100)}% de giro</div>}
      </div>
    </div>
  );
}
