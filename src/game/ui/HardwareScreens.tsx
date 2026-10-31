// Steering wheel / pedals / H-shifter calibration and the live hardware diagnostic screen.
import { getPadOptions } from "./controlsStore";
import { useEffect, useReducer, useRef, useState } from "react";
import { Activity, Gauge, RotateCcw, TriangleAlert, Info, Crosshair, X } from "lucide-react";
import { Panel } from "./Screens";
import {
  SHIFTER_SLOTS,
  STEERING_RANGES,
  WHEEL_ACTIONS,
  defaultHardwareConfig,
  detectAxis,
  detectButton,
  looksLikeWheel,
  pedalValue,
  readAxis,
  resolveInput,
  wheelAngle,
  wheelSteer,
  type HardwareConfig,
  type PedalCal,
  type RawDevice,
  type ShifterSlot,
  type WheelAction,
} from "../input/hardware";
import { gamepadApiProvider, getHardwareConfig, listDevices, onHardwareConfig, setHardwareConfig } from "./hardwareStore";

type PedalKey = "throttle" | "brake" | "clutch";
type Target = { kind: "steer" } | { kind: "pedal"; pedal: PedalKey } | { kind: "shifter"; slot: ShifterSlot } | { kind: "action"; action: WheelAction };

const PEDAL_LABEL: Record<PedalKey, string> = { throttle: "Acelerador", brake: "Freno", clutch: "Embrague" };
const ACTION_LABEL: Record<WheelAction, string> = {
  shiftUp: "Subir marcha (levas / secuencial)",
  shiftDown: "Bajar marcha (levas / secuencial)",
  handbrake: "Freno de mano",
  indicatorLeft: "Intermitente izquierdo",
  indicatorRight: "Intermitente derecho",
  camera: "Cambiar cámara",
  headlights: "Luces",
  hazard: "Luces de emergencia",
  pause: "Pausa",
};
const SLOT_LABEL: Record<ShifterSlot, string> = { "1": "1ª", "2": "2ª", "3": "3ª", "4": "4ª", "5": "5ª", "6": "6ª", R: "R" };

function useTick(ms: number) {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    const id = window.setInterval(force, ms);
    return () => window.clearInterval(id);
  }, [ms]);
}

function useHardwareConfig(): [HardwareConfig, (c: HardwareConfig) => void] {
  const [cfg, setCfg] = useState<HardwareConfig>(() => getHardwareConfig());
  useEffect(() => onHardwareConfig(setCfg), []);
  return [cfg, setHardwareConfig];
}

const shortId = (id: string) => (id.length > 60 ? `${id.slice(0, 57)}…` : id);

function deviceLabel(devices: RawDevice[], id: string | undefined) {
  if (!id) return null;
  const d = devices.find((x) => x.id === id);
  return d ? d.name : `${shortId(id)} (desconectado)`;
}

function Bar({ value, min = 0, max = 1, center = false }: { value: number; min?: number; max?: number; center?: boolean }) {
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return (
    <div className="relative h-3 w-full overflow-hidden rounded-full bg-muted">
      {center ? (
        <div className="absolute top-0 h-full bg-primary" style={{ left: `${Math.min(t, 0.5) * 100}%`, width: `${Math.abs(t - 0.5) * 100}%` }} />
      ) : (
        <div className="h-full bg-primary" style={{ width: `${t * 100}%` }} />
      )}
      {center && <div className="absolute left-1/2 top-0 h-full w-px bg-foreground/60" />}
    </div>
  );
}

export function Range({ label, value, min, max, step, onChange, format }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; format: (v: number) => string }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="flex justify-between text-muted-foreground">
        <span>{label}</span>
        <span className="tabular-nums text-foreground">{format(value)}</span>
      </span>
      <input type="range" className="accent-primary" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function CompatibilityNotes({ devices }: { devices: RawDevice[] }) {
  const api = gamepadApiProvider.available();
  const hasWheel = devices.some((d) => looksLikeWheel(d.id));
  return (
    <div className="flex flex-col gap-2">
      {!api && (
        <div className="hud-panel flex items-start gap-3 border-l-4 border-l-destructive p-3 text-sm">
          <TriangleAlert className="h-5 w-5 shrink-0 text-destructive" />
          <span>Este navegador no permite leer volantes, pedales ni mandos (Gamepad API). Usa Chrome o Edge actualizados en un ordenador.</span>
        </div>
      )}
      {api && devices.length === 0 && (
        <div className="hud-panel flex items-start gap-3 border-l-4 border-l-warning p-3 text-sm">
          <TriangleAlert className="h-5 w-5 shrink-0 text-warning" />
          <span>
            No se detecta ningún dispositivo. Conéctalo por USB y gira el volante o pulsa un pedal o botón: el navegador solo lo muestra tras la primera interacción.
            Algunos volantes y cambios en H no son visibles para el navegador (depende del modelo, su modo y el sistema); en ese caso no se pueden usar aquí.
          </span>
        </div>
      )}
      {api && devices.length > 0 && !hasWheel && (
        <div className="hud-panel flex items-start gap-3 p-3 text-sm text-muted-foreground">
          <Info className="h-5 w-5 shrink-0" />
          <span>No reconocemos ningún volante por su nombre. Si tu volante aparece en la lista con otro nombre, asígnalo igualmente con «Asignar».</span>
        </div>
      )}
      <div className="hud-panel flex items-start gap-3 p-3 text-sm text-muted-foreground">
        <Info className="h-5 w-5 shrink-0" />
        <span>
          Force feedback: no disponible. El navegador no ofrece control de fuerza del volante y esta función no está implementada. Los dispositivos
          que el navegador no ve podrán añadirse en el futuro mediante una aplicación puente de escritorio.
        </span>
      </div>
    </div>
  );
}

function DeviceList({ devices }: { devices: RawDevice[] }) {
  if (!devices.length) return null;
  return (
    <div className="flex flex-col gap-2">
      {devices.map((d) => (
        <div key={`${d.index}${d.id}`} className="hud-panel flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5 text-sm">
          <span className="font-display text-base font-bold uppercase tracking-wide">
            {looksLikeWheel(d.id) ? "Volante" : d.mapping === "standard" ? "Mando" : "Dispositivo"} · {d.name}
          </span>
          <span className="text-xs text-muted-foreground">
            {d.axes.length} ejes · {d.buttons.length} botones · {d.mapping === "standard" ? "distribución estándar" : "distribución propia"}
          </span>
        </div>
      ))}
    </div>
  );
}

// ---------- calibration ----------

interface Listen {
  target: Target;
  started: number;
  baseline: Map<string, { axes: number[]; buttons: { pressed: boolean; value: number }[] }>;
  phase: "wait" | "press";
  device?: string;
  axis?: number;
  base?: number;
  extreme?: number;
  last?: number;
  stableSince?: number;
}

const PROMPT: Record<Target["kind"], string> = {
  steer: "Gira el volante hacia la IZQUIERDA…",
  pedal: "Pisa el pedal a fondo y suéltalo…",
  shifter: "Mete la palanca en esa marcha…",
  action: "Pulsa el botón que quieras usar…",
};

export function HardwareScreen({ onBack, onDiagnostic }: { onBack: () => void; onDiagnostic: () => void }) {
  useTick(60);
  const [cfg, save] = useHardwareConfig();
  const [listen, setListen] = useState<Listen | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const listenRef = useRef<Listen | null>(null);
  listenRef.current = listen;
  const devices = listDevices();

  const start = (target: Target) => {
    const baseline = new Map<string, { axes: number[]; buttons: { pressed: boolean; value: number }[] }>();
    for (const d of listDevices()) baseline.set(d.id, { axes: [...d.axes], buttons: d.buttons.map((b) => ({ ...b })) });
    setMsg(null);
    setListen({ target, started: performance.now(), baseline, phase: "wait" });
  };

  // assignment state machine
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const l = listenRef.current;
      if (!l) return;
      const now = performance.now();
      if (now - l.started > 20000) {
        setListen(null);
        setMsg("No se ha detectado ningún movimiento. Comprueba que el dispositivo aparece en la lista y vuelve a intentarlo.");
        return;
      }
      const devs = listDevices();
      const c = getHardwareConfig();
      const t = l.target;
      if (t.kind === "shifter" || t.kind === "action") {
        for (const d of devs) {
          const base = l.baseline.get(d.id)?.buttons ?? [];
          const b = detectButton(base, d.buttons);
          if (b !== null) {
            const binding = { device: d.id, button: b };
            if (t.kind === "shifter") save({ ...c, shifter: { ...c.shifter, [t.slot]: binding } });
            else save({ ...c, buttons: { ...c.buttons, [t.action]: binding } });
            setListen(null);
            setMsg(`Asignado: botón ${b} de ${d.name}.`);
            return;
          }
        }
        return;
      }
      if (l.phase === "wait") {
        let best: { device: RawDevice; axis: number; delta: number } | null = null;
        for (const d of devs) {
          const base = l.baseline.get(d.id)?.axes ?? d.axes.map(() => 0);
          // when assigning pedals, ignore the steering axis
          const masked = d.axes.map((v, i) => (t.kind === "pedal" && c.steering.binding?.device === d.id && c.steering.binding.axis === i ? (base[i] ?? 0) : v));
          const hit = detectAxis(base, masked, 0.3);
          if (hit && (!best || Math.abs(hit.delta) > Math.abs(best.delta))) best = { device: d, ...hit };
        }
        if (!best) return;
        const base = l.baseline.get(best.device.id)?.axes[best.axis] ?? 0;
        if (t.kind === "steer") {
          // turning LEFT moved the axis by `delta`: positive means left increases the raw value
          save({ ...c, steering: { ...c.steering, binding: { device: best.device.id, axis: best.axis }, center: base, invert: best.delta > 0 } });
          setListen(null);
          setMsg(`Dirección asignada al eje ${best.axis} de ${best.device.name}. Centra el volante y pulsa «Centrar».`);
          return;
        }
        const v = best.device.axes[best.axis] ?? 0;
        listenRef.current = { ...l, phase: "press", device: best.device.id, axis: best.axis, base, extreme: v, last: v, stableSince: now };
        setListen(listenRef.current);
        return;
      }
      // pedal: track the deepest point, finish once released and steady
      const d = devs.find((x) => x.id === l.device);
      if (!d || l.axis === undefined || l.base === undefined || l.extreme === undefined) return;
      const v = d.axes[l.axis] ?? 0;
      let extreme = l.extreme;
      if (Math.abs(v - l.base) > Math.abs(extreme - l.base)) extreme = v;
      const travel = Math.abs(extreme - l.base);
      const released = Math.abs(v - extreme) > travel * 0.6;
      const steady = Math.abs(v - (l.last ?? v)) < 0.02;
      const stableSince = steady ? (l.stableSince ?? now) : now;
      if (released && now - stableSince > 400 && t.kind === "pedal") {
        const p: PedalCal = { ...c[t.pedal], binding: { device: d.id, axis: l.axis }, rest: v, full: extreme };
        save({ ...c, [t.pedal]: p });
        setListen(null);
        setMsg(`${PEDAL_LABEL[t.pedal]} asignado al eje ${l.axis} de ${d.name}.`);
        return;
      }
      listenRef.current = { ...l, extreme, last: v, stableSince };
      setListen(listenRef.current);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [save]);

  const steerRaw = readAxis(devices, cfg.steering.binding);
  const resolved = resolveInput(devices, cfg, getPadOptions());
  const isListening = (t: Target) => !!listen && JSON.stringify(listen.target) === JSON.stringify(t);

  const assignButton = (target: Target, compact = false) => {
    const size = compact ? "w-full justify-center px-1 py-1 text-xs" : "px-3 py-1.5 text-sm";
    return isListening(target) ? (
      <button className={`btn btn-primary ${size}`} onClick={() => setListen(null)}>
        <X className="h-4 w-4" /> {compact ? "" : "Cancelar"}
      </button>
    ) : (
      <button className={`btn btn-ghost ${size}`} onClick={() => start(target)} disabled={!!listen} aria-label="Asignar">
        <Crosshair className="h-4 w-4" /> {compact ? "" : "Asignar"}
      </button>
    );
  };

  const pedalRow = (k: PedalKey) => {
    const p = cfg[k];
    const raw = readAxis(devices, p.binding);
    const val = raw === null ? 0 : pedalValue(raw, p);
    return (
      <div key={k} className="hud-panel flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-display text-xl font-bold uppercase">{PEDAL_LABEL[k]}</div>
            <div className="text-xs text-muted-foreground">
              {p.binding ? `Eje ${p.binding.axis} · ${deviceLabel(devices, p.binding.device)}` : "Sin asignar"}
              {raw !== null && ` · bruto ${raw.toFixed(2)}`}
            </div>
          </div>
          <div className="flex gap-2">
            {p.binding && (
              <button className="btn btn-ghost px-3 py-1.5 text-sm" onClick={() => save({ ...cfg, [k]: { ...p, rest: p.full, full: p.rest } })}>
                Invertir
              </button>
            )}
            {assignButton({ kind: "pedal", pedal: k })}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Bar value={val} />
          <span className="w-12 text-right font-display text-lg font-bold tabular-nums">{Math.round(val * 100)}%</span>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Range label="Zona muerta" value={p.deadzone} min={0} max={0.3} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => save({ ...cfg, [k]: { ...p, deadzone: v } })} />
          <Range label="Sensibilidad" value={p.sensitivity} min={0.5} max={2} step={0.05} format={(v) => v.toFixed(2)} onChange={(v) => save({ ...cfg, [k]: { ...p, sensitivity: v } })} />
        </div>
        {k === "clutch" && p.binding && (
          <div className="text-xs text-muted-foreground">
            Punto de mordida del embrague: empieza a agarrar al levantar el pie por debajo del 75 % del recorrido y queda totalmente embragado por debajo del 20 %.
          </div>
        )}
      </div>
    );
  };

  return (
    <Panel title="Volante y pedales" onBack={onBack}>
      <div className="flex flex-col gap-3">
        <DeviceList devices={devices} />
        <CompatibilityNotes devices={devices} />
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <label className="hud-panel flex cursor-pointer items-center gap-3 px-4 py-2.5">
          <input type="checkbox" className="h-5 w-5 accent-primary" checked={cfg.enabled} onChange={(e) => save({ ...cfg, enabled: e.target.checked })} />
          <span className="font-display text-lg font-bold uppercase">Usar volante y pedales</span>
        </label>
        <button className="btn btn-ghost px-4 py-2.5" onClick={onDiagnostic}>
          <Activity className="h-5 w-5" /> Diagnóstico en tiempo real
        </button>
        <button
          className="btn btn-ghost px-4 py-2.5"
          onClick={() => {
            if (window.confirm("¿Borrar toda la configuración del volante, pedales y cambio?")) save(defaultHardwareConfig());
          }}
        >
          <RotateCcw className="h-5 w-5" /> Restablecer
        </button>
      </div>

      {(listen || msg) && (
        <div className={`hud-panel mt-4 border-l-4 p-3 text-lg ${listen ? "animate-pulse border-l-warning" : "border-l-primary"}`}>{listen ? PROMPT[listen.target.kind] : msg}</div>
      )}

      {/* steering */}
      <h3 className="mt-8 font-display text-2xl font-bold uppercase">Dirección</h3>
      <div className="hud-panel mt-2 flex flex-col gap-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm text-muted-foreground">
            {cfg.steering.binding ? `Eje ${cfg.steering.binding.axis} · ${deviceLabel(devices, cfg.steering.binding.device)}` : "Sin asignar"}
            {steerRaw !== null && ` · bruto ${steerRaw.toFixed(3)}`}
          </div>
          <div className="flex gap-2">
            {cfg.steering.binding && steerRaw !== null && (
              <button className="btn btn-ghost px-3 py-1.5 text-sm" onClick={() => save({ ...cfg, steering: { ...cfg.steering, center: steerRaw } })}>
                <Gauge className="h-4 w-4" /> Centrar
              </button>
            )}
            {cfg.steering.binding && (
              <button className="btn btn-ghost px-3 py-1.5 text-sm" onClick={() => save({ ...cfg, steering: { ...cfg.steering, invert: !cfg.steering.invert } })}>
                Invertir
              </button>
            )}
            {assignButton({ kind: "steer" })}
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full border-4 border-foreground/70" style={{ transform: `rotate(${-(steerRaw === null ? 0 : wheelAngle(steerRaw, cfg.steering))}deg)` }}>
            <div className="h-1 w-full bg-foreground/70" />
          </div>
          <div className="flex w-full flex-col gap-2">
            <Bar value={steerRaw === null ? 0 : -wheelSteer(steerRaw, cfg.steering)} min={-1} max={1} center />
            <div className="flex justify-between text-sm text-muted-foreground">
              <span>Izquierda</span>
              <span className="font-display text-lg font-bold tabular-nums text-foreground">
                {steerRaw === null ? "—" : `${Math.round(wheelAngle(steerRaw, cfg.steering))}°`}
              </span>
              <span>Derecha</span>
            </div>
          </div>
        </div>
        <div>
          <div className="mb-1 text-sm text-muted-foreground">Grados de giro (igual que en el software del volante)</div>
          <div className="flex gap-2">
            {STEERING_RANGES.map((r) => (
              <button key={r} className={`btn px-4 py-2 ${cfg.steering.rotation === r ? "btn-primary" : "btn-ghost"}`} onClick={() => save({ ...cfg, steering: { ...cfg.steering, rotation: r } })}>
                {r}°
              </button>
            ))}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            Todo el recorrido del volante corresponde al giro máximo de las ruedas: con 900° se llega al tope a 450° por lado, como en un turismo real.
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Range label="Zona muerta" value={cfg.steering.deadzone} min={0} max={0.2} step={0.005} format={(v) => `${(v * 100).toFixed(1)}%`} onChange={(v) => save({ ...cfg, steering: { ...cfg.steering, deadzone: v } })} />
          <Range label="Sensibilidad" value={cfg.steering.sensitivity} min={0.5} max={2} step={0.05} format={(v) => v.toFixed(2)} onChange={(v) => save({ ...cfg, steering: { ...cfg.steering, sensitivity: v } })} />
        </div>
      </div>

      {/* pedals */}
      <h3 className="mt-8 font-display text-2xl font-bold uppercase">Pedales</h3>
      <p className="mb-2 text-sm text-muted-foreground">Pulsa «Asignar», pisa el pedal a fondo y suéltalo: se guardan el eje y el recorrido completo.</p>
      <div className="flex flex-col gap-3">{(["clutch", "brake", "throttle"] as PedalKey[]).map(pedalRow)}</div>

      {/* shifter */}
      <h3 className="mt-8 font-display text-2xl font-bold uppercase">Cambio en H</h3>
      <p className="mb-2 text-sm text-muted-foreground">
        Asigna cada posición. Sin ninguna marcha metida, el coche queda en punto muerto. Con el cambio manual hay que pisar el embrague para meter marcha.
      </p>
      <div className="hud-panel grid grid-cols-2 gap-2 p-4 sm:grid-cols-4 md:grid-cols-7">
        {SHIFTER_SLOTS.map((s) => {
          const b = cfg.shifter[s];
          const active = resolved.input.shifterGear === (s === "R" ? -1 : Number(s));
          return (
            <div key={s} className={`flex flex-col items-center gap-2 rounded-md border p-2 ${active ? "border-primary bg-primary/15" : "border-border"}`}>
              <span className="font-display text-3xl font-extrabold">{SLOT_LABEL[s]}</span>
              <span className="text-center text-[11px] text-muted-foreground">{b ? `Botón ${b.button}` : "—"}</span>
              {assignButton({ kind: "shifter", slot: s }, true)}
            </div>
          );
        })}
      </div>
      <div className="mt-2 text-sm">
        Posición actual:{" "}
        <span className="font-display text-xl font-bold text-primary">
          {resolved.input.shifterGear == null ? "sin cambio asignado" : resolved.input.shifterGear === 0 ? "N" : resolved.input.shifterGear === -1 ? "R" : resolved.input.shifterGear}
        </span>
      </div>

      {/* buttons */}
      <h3 className="mt-8 font-display text-2xl font-bold uppercase">Botones del volante</h3>
      <div className="hud-panel mt-2 divide-y divide-border">
        {WHEEL_ACTIONS.map((a) => {
          const b = cfg.buttons[a];
          return (
            <div key={a} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
              <span className={resolved.held.has(a) ? "font-bold text-primary" : ""}>{ACTION_LABEL[a]}</span>
              <span className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">{b ? `Botón ${b.button} · ${deviceLabel(devices, b.device)}` : "Sin asignar"}</span>
                {b && (
                  <button className="btn btn-ghost px-2 py-1 text-xs" onClick={() => save({ ...cfg, buttons: { ...cfg.buttons, [a]: null } })} aria-label="Quitar">
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                {assignButton({ kind: "action", action: a })}
              </span>
            </div>
          );
        })}
      </div>
      <p className="mb-10 mt-6 text-sm text-muted-foreground">La configuración se guarda automáticamente en este navegador.</p>
    </Panel>
  );
}

// ---------- diagnostics ----------

export function DiagnosticScreen({ onBack, onCalibrate }: { onBack: () => void; onCalibrate: () => void }) {
  useTick(50);
  const [cfg] = useHardwareConfig();
  const devices = listDevices();
  const r = resolveInput(devices, cfg, getPadOptions());
  const i = r.input;
  const gear = i.shifterGear == null ? "—" : i.shifterGear === 0 ? "N" : i.shifterGear === -1 ? "R" : String(i.shifterGear);
  const stat = (label: string, value: string, bar?: number, center?: boolean) => (
    <div className="hud-panel flex flex-col gap-2 p-3">
      <div className="flex items-baseline justify-between">
        <span className="font-display text-xs uppercase tracking-widest text-muted-foreground">{label}</span>
        <span className="font-display text-2xl font-bold tabular-nums">{value}</span>
      </div>
      {bar !== undefined && <Bar value={bar} min={center ? -1 : 0} max={1} center={!!center} />}
    </div>
  );
  return (
    <Panel title="Diagnóstico" onBack={onBack}>
      <div className="mb-4 flex flex-wrap gap-3">
        <button className="btn btn-ghost px-4 py-2.5" onClick={onCalibrate}>
          <Gauge className="h-5 w-5" /> Calibrar volante y pedales
        </button>
      </div>
      <h3 className="font-display text-2xl font-bold uppercase">Lo que recibe el coche</h3>
      <div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-3">
        {stat("Dirección", i.steer === 0 ? "0%" : `${Math.round(Math.abs(i.steer) * 100)}% ${i.steer > 0 ? "izq." : "der."}`, -i.steer, true)}
        {stat("Ángulo volante", i.wheelAngleDeg == null ? "—" : `${Math.round(i.wheelAngleDeg)}°`)}
        {stat("Acelerador", `${Math.round(i.throttle * 100)}%`, i.throttle)}
        {stat("Freno", `${Math.round(i.brake * 100)}%`, i.brake)}
        {stat("Embrague", i.clutchPedal == null ? (i.clutch ? "Pisado" : "—") : `${Math.round(i.clutchPedal * 100)}%`, i.clutchPedal ?? (i.clutch ? 1 : 0))}
        {stat("Cambio en H", gear)}
      </div>
      <div className="hud-panel mt-3 p-3 text-sm">
        <span className="text-muted-foreground">Botones activos: </span>
        {r.held.size || i.handbrake ? [...new Set([...r.held, ...(i.handbrake ? ["handbrake"] : [])])].join(", ") : "ninguno"}
        <span className="ml-4 text-muted-foreground">Fuente de dirección: </span>
        {r.wheelActive ? "volante" : r.padIndex !== null ? "mando" : "teclado"}
      </div>

      <h3 className="mt-8 font-display text-2xl font-bold uppercase">Dispositivos conectados</h3>
      <div className="mt-2 flex flex-col gap-3">
        <CompatibilityNotes devices={devices} />
        {devices.map((d) => (
          <div key={`${d.index}${d.id}`} className="hud-panel p-4">
            <div className="font-display text-lg font-bold uppercase">{d.name}</div>
            <div className="break-all text-xs text-muted-foreground">
              #{d.index} · {d.id} · {d.mapping === "standard" ? "estándar" : "sin distribución estándar"} · {d.source === "bridge" ? "puente nativo" : "Gamepad API"}
            </div>
            <div className="mt-3 grid gap-2 md:grid-cols-2">
              {d.axes.map((v, k) => (
                <div key={k} className="flex items-center gap-2 text-sm">
                  <span className="w-14 shrink-0 text-muted-foreground">Eje {k}</span>
                  <Bar value={v} min={-1} max={1} center />
                  <span className="w-14 shrink-0 text-right tabular-nums">{v.toFixed(2)}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {d.buttons.map((b, k) => (
                <span
                  key={k}
                  className={`min-w-9 rounded border px-1.5 py-0.5 text-center text-xs tabular-nums ${b.pressed ? "border-primary bg-primary text-primary-foreground" : b.value > 0.02 ? "border-warning text-warning" : "border-border text-muted-foreground"}`}
                  title={`Botón ${k}: ${b.value.toFixed(2)}`}
                >
                  {k}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="mb-10 mt-6 text-sm text-muted-foreground">Mueve cada eje y pulsa cada botón para comprobar que el navegador los recibe antes de conducir.</p>
    </Panel>
  );
}
