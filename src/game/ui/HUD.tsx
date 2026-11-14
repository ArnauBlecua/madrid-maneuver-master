import { useEffect, useReducer, useRef, useState } from "react";
import { ArrowBigLeft, ArrowBigRight, CornerUpLeft, CornerUpRight, RotateCcw, Camera, Compass, Flag, Pause, Volume2, VolumeX, CircleParking, UserRound, KeyRound, Lightbulb, TriangleAlert } from "lucide-react";
import { GEARBOX, clutchEngagement } from "../sim/transmission";
import type { Game } from "../sim/game";
import { EVALUATION_CONFIG } from "../sim/rules-config";
import { BAYS, EXT, ROADS, RW, R_IN, R_OUT } from "../sim/world";
import { networkFor } from "../sim/maps";
import { fmtTime, isMuted, setMuted } from "./services";
import { BigMap } from "./BigMap";
import { PARKING_LABEL } from "../sim/parking";
import { PARKING_CONFIG } from "../sim/rules-config";
import type { Cue } from "../sim/route";

const EXIT_WORD = ["1ª", "2ª", "3ª", "4ª", "5ª", "6ª"];
function cueTitle(cue: Cue) {
  if (cue.kind === "left") return "Gire a la izquierda";
  if (cue.kind === "right") return "Gire a la derecha";
  if (cue.kind === "roundabout") return `Rotonda · ${EXIT_WORD[(cue.exit ?? 1) - 1] ?? `${cue.exit}ª`} salida`;
  return "Pare junto a la acera";
}

/** Next manoeuvre of the exam: arrow, distance and street. */
function CueCard({ game }: { game: Game }) {
  const next = game.nextCue;
  if (!next) return null;
  const { cue, dist } = next;
  const Icon = cue.kind === "left" ? CornerUpLeft : cue.kind === "right" ? CornerUpRight : cue.kind === "roundabout" ? RotateCcw : CircleParking;
  const soon = dist < 30;
  const label = soon ? "Ahora" : `En ${dist < 200 ? Math.round(dist / 10) * 10 : Math.round(dist / 50) * 50} m`;
  return (
    <div className={`hud-panel flex items-center gap-3 px-4 py-2.5 ${soon ? "border-l-4 border-l-primary" : ""}`} aria-live="polite">
      <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <Icon className="h-8 w-8" strokeWidth={2.6} />
        {cue.kind === "roundabout" && (
          <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-foreground font-display text-xs font-bold text-background">{cue.exit ?? 1}</span>
        )}
      </div>
      <div className="min-w-0">
        <div className="font-display text-2xl font-bold leading-none tabular-nums">{label}</div>
        <div className="mt-0.5 font-display text-sm font-semibold uppercase tracking-wide">{cueTitle(cue)}</div>
        {cue.street && <div className="truncate text-sm text-muted-foreground">{cue.street}</div>}
      </div>
    </div>
  );
}

function useTicker(ms: number) {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    const id = window.setInterval(force, ms);
    return () => window.clearInterval(id);
  }, [ms]);
}

function Speedometer({ kmh, limit, gear }: { kmh: number; limit: number; gear: string }) {
  const max = 140;
  const a0 = -125;
  const a1 = 125;
  const ang = (v: number) => a0 + (Math.min(v, max) / max) * (a1 - a0);
  const pt = (deg: number, r: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return [80 + Math.cos(rad) * r, 80 + Math.sin(rad) * r] as const;
  };
  const arc = (from: number, to: number, r: number) => {
    const [x0, y0] = pt(from, r);
    const [x1, y1] = pt(to, r);
    return `M ${x0} ${y0} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1} ${y1}`;
  };
  const over = kmh > limit + EVALUATION_CONFIG.speedTolerance;
  return (
    <svg viewBox="0 0 160 160" className="h-40 w-40">
      <path d={arc(a0, a1, 64)} className="stroke-muted" strokeWidth={10} fill="none" strokeLinecap="round" />
      <path d={arc(a0, Math.max(a0 + 0.1, ang(kmh)), 64)} className={over ? "stroke-destructive" : "stroke-primary"} strokeWidth={10} fill="none" strokeLinecap="round" />
      {Array.from({ length: 8 }, (_, i) => i * 20).map((v) => {
        const [x, y] = pt(ang(v), 47);
        return (
          <text key={v} x={x} y={y + 3} textAnchor="middle" className="fill-muted-foreground font-display text-[9px] font-semibold">
            {v}
          </text>
        );
      })}
      {(() => {
        const [x, y] = pt(ang(limit), 64);
        return <circle cx={x} cy={y} r={4} className="fill-destructive stroke-foreground" strokeWidth={1.5} />;
      })()}
      <text x="80" y="88" textAnchor="middle" className="fill-foreground font-display text-[38px] font-bold">
        {Math.round(kmh)}
      </text>
      <text x="80" y="104" textAnchor="middle" className="fill-muted-foreground font-display text-[10px] tracking-widest">
        KM/H
      </text>
      <text x="80" y="136" textAnchor="middle" className={`font-display text-[20px] font-bold ${gear === "R" ? "fill-warning" : "fill-primary"}`}>
        {gear}
      </text>
    </svg>
  );
}

function Tachometer({ rpm, on }: { rpm: number; on: boolean }) {
  const max = 7000;
  const segs = 28;
  const lit = Math.round((Math.min(rpm, max) / max) * segs);
  const red = Math.round((GEARBOX.REDLINE_RPM / max) * segs) - 2;
  return (
    <div className="flex w-40 flex-col gap-1 px-2 py-1.5">
      <div className="flex items-baseline justify-between font-display text-[11px] uppercase tracking-widest text-muted-foreground">
        <span>RPM ×1000</span>
        <span className={`text-base font-bold tabular-nums ${on ? "text-foreground" : "text-destructive"}`}>{on ? (rpm / 1000).toFixed(1) : "OFF"}</span>
      </div>
      <div className="flex h-3 gap-[2px]">
        {Array.from({ length: segs }, (_, i) => (
          <div key={i} className={`flex-1 rounded-[1px] ${i < lit ? (i >= red ? "bg-destructive" : i >= red - 6 ? "bg-warning" : "bg-primary") : "bg-muted"}`} />
        ))}
      </div>
    </div>
  );
}

function ClutchBar({ pedal }: { pedal: number }) {
  const e = clutchEngagement(pedal);
  return (
    <div className="flex w-40 flex-col gap-1 px-2 pb-1.5">
      <div className="flex justify-between font-display text-[11px] uppercase tracking-widest text-muted-foreground">
        <span>Embrague {Math.round(pedal * 100)}%</span>
        <span>{pedal > 0.95 ? "Pisado" : e >= 1 ? "Suelto" : "Patinando"}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div className="h-full bg-warning" style={{ width: `${pedal * 100}%` }} />
      </div>
    </div>
  );
}

function LimitSign({ limit }: { limit: number }) {
  return (
    <div className="flex h-16 w-16 items-center justify-center rounded-full border-[7px] border-destructive bg-foreground">
      <span className="font-display text-2xl font-bold text-background">{limit}</span>
    </div>
  );
}

const MAP = 196;
const SCALE = MAP / 300;

function Minimap({ game }: { game: Game }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const cv = ref.current;
      const g = cv?.getContext("2d");
      if (cv && g) {
        const css = getComputedStyle(cv);
        const road = css.getPropertyValue("--muted-foreground") || "#999";
        const primary = css.getPropertyValue("--primary") || "#3c3";
        const fg = css.getPropertyValue("--foreground") || "#fff";
        g.clearRect(0, 0, MAP, MAP);
        const net = game.map.id !== "circuito";
        // real-street maps are large: keep the car in the centre
        const ox = net ? game.car.x : 0;
        const oz = net ? game.car.z : 0;
        const toMap = (x: number, z: number) => [MAP / 2 + (x - ox) * SCALE, MAP / 2 + (z - oz) * SCALE] as const;
        g.lineCap = "square";
        g.strokeStyle = road;
        g.globalAlpha = 0.55;
        g.lineWidth = RW * 2 * SCALE;
        if (net) {
          g.lineCap = "round";
          const view = 170;
          for (const sg of networkFor(game.map.id)!.segs) {
            if (Math.abs(sg.ax - ox) > view && Math.abs(sg.bx - ox) > view) continue;
            if (Math.abs(sg.az - oz) > view && Math.abs(sg.bz - oz) > view) continue;
            g.lineWidth = Math.max(1.5, sg.road.hw * 2 * SCALE);
            g.beginPath();
            g.moveTo(...toMap(sg.ax, sg.az));
            g.lineTo(...toMap(sg.bx, sg.bz));
            g.stroke();
          }
        } else for (const r of ROADS) {
          g.beginPath();
          if (r.axis === "v") {
            g.moveTo(...toMap(r.c, -EXT));
            g.lineTo(...toMap(r.c, EXT));
          } else {
            g.moveTo(...toMap(-EXT, r.c));
            g.lineTo(...toMap(EXT, r.c));
          }
          g.stroke();
        }
        g.fillStyle = road;
        if (!net) {
          for (const b of BAYS) {
            const [x0, z0] = toMap(b.x0, b.z0);
            g.fillRect(x0, z0, (b.x1 - b.x0) * SCALE, (b.z1 - b.z0) * SCALE);
          }
          g.beginPath();
          g.arc(MAP / 2, MAP / 2, ((R_OUT + R_IN) / 2) * SCALE, 0, Math.PI * 2);
          g.lineWidth = (R_OUT - R_IN) * SCALE;
          g.stroke();
        }
        g.globalAlpha = 1;
        g.fillStyle = fg;
        g.globalAlpha = 0.6;
        for (const a of game.ai) {
          const [x, y] = toMap(a.x, a.z);
          g.fillRect(x - 1.5, y - 1.5, 3, 3);
        }
        g.globalAlpha = 1;
        const pk = game.parking;
        if (pk && !game.finished) {
          const [x, y] = toMap(pk.spot.x, pk.spot.z);
          g.strokeStyle = primary;
          g.lineWidth = 2;
          g.strokeRect(x - 4, y - 4, 8, 8);
        }
        const leg = game.currentLeg;
        if (leg && !game.finished) {
          // the rest of the exam route ahead of the car
          const ahead = game.route.slice(game.legIndex).flatMap((l) => l.path);
          let k0 = 0;
          let bd = Infinity;
          for (let k = 0; k < Math.min(ahead.length, leg.path.length); k++) {
            const d = Math.hypot(ahead[k]!.x - game.car.x, ahead[k]!.z - game.car.z);
            if (d < bd) {
              bd = d;
              k0 = k;
            }
          }
          g.strokeStyle = primary;
          g.globalAlpha = 0.9;
          g.lineWidth = 3.5;
          g.lineJoin = "round";
          g.lineCap = "round";
          g.beginPath();
          g.moveTo(...toMap(game.car.x, game.car.z));
          for (let k = k0; k < ahead.length; k++) {
            const p = ahead[k]!;
            if (Math.abs(p.x - ox) > 400 || Math.abs(p.z - oz) > 400) break;
            g.lineTo(...toMap(p.x, p.z));
          }
          g.stroke();
          g.globalAlpha = 1;
          const [x, y] = toMap(leg.target.x, leg.target.z);
          const pulse = 4 + Math.sin(performance.now() / 200) * 1.5;
          g.fillStyle = primary;
          g.beginPath();
          g.arc(x, y, pulse, 0, Math.PI * 2);
          g.fill();
        }
        const c = game.car;
        const [px, py] = toMap(c.x, c.z);
        g.save();
        g.translate(px, py);
        g.rotate(-c.yaw);
        g.fillStyle = fg;
        g.beginPath();
        g.moveTo(0, 6);
        g.lineTo(4, -4);
        g.lineTo(-4, -4);
        g.closePath();
        g.fill();
        g.restore();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [game]);
  return <canvas ref={ref} width={MAP} height={MAP} className="block" />;
}

export function HUD({ game, onPause, onToggleCamera }: { game: Game; onPause: () => void; onToggleCamera: () => void }) {
  useTicker(100);
  const [bigMap, setBigMap] = useState(false);
  const pt = game.pt;
  const manual = pt.type === "manual";
  const hint =
    manual && pt.engineOn && pt.gear === 0 && game.speedKmh < 1
      ? "Pisa el embrague (Shift) y mete primera (1)"
      : manual && pt.engineOn && pt.gear !== 0 && pt.clutch > 0.9 && game.speedKmh < 1
        ? "Mantén W y suelta Shift poco a poco"
        : !manual && pt.selector === "P"
          ? "Pulsa W para salir (cambia a D)"
          : null;
  const exam = game.mode === "exam";
  const free = game.mode === "free";
  const parking = game.mode === "parking" ? game.parking : null;
  const coach = parking ? game.coach : null;
  const kmh = game.speedKmh;
  const muted = isMuted();
  return (
    <div className="pointer-events-none absolute inset-0 select-none font-sans">
      {/* Examiner / instructor (free driving: just where you are) */}
      {free ? (
        <div className="absolute left-4 top-4 hud-panel flex items-center gap-3 px-4 py-2.5">
          <Compass className="h-6 w-6 text-primary" />
          <div>
            <div className="font-display text-xs font-semibold uppercase tracking-[0.2em] text-primary">Conducción libre · sin examinador</div>
            <div className="font-display text-xl font-bold">{game.map.locationName(game.car.x, game.car.z, game.carY)}</div>
          </div>
        </div>
      ) : (
        <div className={`absolute left-4 top-4 flex flex-col items-start gap-2 ${parking ? "max-w-[min(28rem,calc(100vw-23rem))]" : "max-w-xl"}`}>
        <div className={`flex items-start gap-3 hud-panel p-4 ${coach?.done ? "border-l-4 border-l-success" : ""}`}>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent">
            <UserRound className="h-6 w-6 text-accent-foreground" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-display text-xs font-semibold uppercase tracking-[0.2em] text-primary">
              <span>{exam ? "Examinador · examen simulado" : parking ? `Profesor · ${PARKING_LABEL[parking.spot.kind]}` : "Profesor · Modo práctica"}</span>
              {coach && (
                <span className="flex items-center gap-1.5 tracking-widest">
                  Paso {coach.n} de {coach.total}
                  {Array.from({ length: coach.total }, (_, i) => (
                    <span key={i} className={`h-1.5 w-3 rounded-full ${i < coach.n ? "bg-primary" : "bg-muted"}`} />
                  ))}
                </span>
              )}
            </div>
            <p className="mt-1 text-lg leading-snug">{coach ? coach.text : game.instruction}</p>
          </div>
        </div>
        {exam && <CueCard game={game} />}
        </div>
      )}
      {parking && (
        <div className="absolute right-[4.25rem] top-4">
          <ParkingPanel game={game} />
        </div>
      )}

      {/* Timer + controls */}
      <div className="absolute right-4 top-4 flex items-start gap-2">
        {exam && (
          <div className="hud-panel px-4 py-2 text-right">
            <div className="font-display text-xs uppercase tracking-[0.2em] text-muted-foreground">Tiempo de examen</div>
            <div className="font-display text-3xl font-bold tabular-nums">{fmtTime(game.examTime)}</div>
            <div className="text-xs text-muted-foreground">Duración prevista {fmtTime(game.examTarget)}</div>
          </div>
        )}
        {game.mode === "practice" && (
          <div className="hud-panel px-4 py-2 text-right">
            <div className="font-display text-xs uppercase tracking-[0.2em] text-muted-foreground">Errores</div>
            <div className="font-display text-3xl font-bold tabular-nums">{game.violations.length}</div>
          </div>
        )}
        <div className="pointer-events-auto flex flex-col gap-2">
          <button className="hud-panel p-2.5 hover:bg-secondary" onClick={onPause} aria-label="Pausa">
            <Pause className="h-5 w-5" />
          </button>
          <button className="hud-panel p-2.5 hover:bg-secondary" onClick={() => setMuted(!muted)} aria-label="Sonido y voz del examinador" title="Sonido y voz">
            {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>
          <button className="hud-panel p-2.5 hover:bg-secondary" onClick={onToggleCamera} aria-label="Cambiar cámara">
            <Camera className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Practice warnings */}
      {(game.mode === "practice" || parking) && (
        <div className="absolute left-1/2 top-28 flex w-[min(560px,90vw)] -translate-x-1/2 flex-col gap-2">
          {game.warnings.slice(-3).map((w) => (
            <div key={w.id} className="hud-panel animate-slide-in border-l-4 border-l-warning p-3">
              <div className={`font-display text-lg font-bold uppercase tracking-wide sev-${w.severity}`}>
                ⚠ {w.title} <span className="text-xs opacity-80">· falta {w.severity}</span>
              </div>
              <p className="text-sm text-muted-foreground">{w.text}</p>
            </div>
          ))}
        </div>
      )}

      {/* Engine / gearbox messages */}
      <div className="absolute left-1/2 top-[38%] flex -translate-x-1/2 flex-col items-center gap-3">
        {!pt.engineOn && (
          <div className="hud-panel pointer-events-auto flex flex-col items-center gap-3 border-l-4 border-l-destructive px-6 py-4 text-center">
            <div className="font-display text-3xl font-extrabold uppercase text-destructive">Motor calado</div>
            <button className="btn btn-primary px-5 py-2.5 text-lg" onClick={() => game.restartEngine()}>
              <KeyRound className="h-5 w-5" /> Arrancar motor <span className="kbd ml-1">K</span>
            </button>
            <div className="text-sm text-muted-foreground">Pisa el embrague (Shift) o pon punto muerto (0) antes de arrancar.</div>
          </div>
        )}
        {game.notice && pt.engineOn && (
          <div className="hud-panel animate-slide-in px-5 py-2.5 text-center text-lg">{game.notice.text}</div>
        )}
      </div>

      {/* Minimap */}
      <button
        className="pointer-events-auto absolute bottom-4 left-4 hud-panel cursor-zoom-in p-2 text-left hover:bg-secondary"
        onClick={() => setBigMap(true)}
        aria-label="Abrir el mapa grande"
        title="Ver dónde estás en el mapa grande"
      >
        <Minimap game={game} />
        <div className="mt-1 text-center font-display text-[11px] uppercase tracking-widest text-muted-foreground">
          {exam ? "Línea verde: tu recorrido · " : game.map.id === "santcugat" ? "Sant Cugat · " : game.map.id === "barcelona" ? "Barcelona · " : game.map.id === "madrid" ? "Madrid · " : ""}Pulsa para ampliar
        </div>
      </button>
      {bigMap && <BigMap game={game} onClose={() => setBigMap(false)} />}

      {/* Dashboard */}
      <div className="absolute bottom-4 right-4 flex items-end gap-3">
        <div className="flex flex-col items-center gap-2">
          <LimitSign limit={game.speedLimit} />
          <div className="hud-panel flex items-center gap-1 px-2 py-1">
            <ArrowBigLeft className={`h-7 w-7 ${game.indicator === "left" || game.hazard ? "animate-blink fill-primary text-primary" : "text-muted"}`} />
            <CircleParking className={`h-6 w-6 ${game.handbrakeOn ? "text-destructive" : "text-muted"}`} />
            <Lightbulb className={`h-5 w-5 ${game.headlights ? "text-primary" : "text-muted"}`} aria-label="Luces" />
            <TriangleAlert className={`h-5 w-5 ${game.hazard ? "animate-blink text-destructive" : "text-muted"}`} aria-label="Emergencia" />
            <ArrowBigRight className={`h-7 w-7 ${game.indicator === "right" || game.hazard ? "animate-blink fill-primary text-primary" : "text-muted"}`} />
          </div>
        </div>
        <div className="hud-panel flex flex-col items-center p-1">
          <Speedometer kmh={kmh} limit={game.speedLimit} gear={game.gearLabel} />
          <Tachometer rpm={pt.rpm} on={pt.engineOn} />
          {game.gearHint && (
            <div className="rounded bg-primary/90 px-2 py-1 text-center font-display text-sm font-bold uppercase text-primary-foreground">
              {game.gearHint === "up" ? "▲ Sube de marcha" : "▼ Reduce marcha"}
            </div>
          )}
          {manual && <ClutchBar pedal={pt.clutch} />}
          {!manual && (
            <div className="flex gap-2 pb-1.5 font-display text-lg font-bold">
              {(["P", "R", "N", "D"] as const).map((s) => (
                <span key={s} className={pt.selector === s ? "text-primary" : "text-muted"}>{s}</span>
              ))}
            </div>
          )}
          {hint && <div className="max-w-40 px-2 pb-1.5 text-center text-xs text-warning">{hint}</div>}
        </div>
      </div>

      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 text-center font-display text-xs uppercase tracking-widest text-foreground/70">
        {manual ? "Manual" : "Automático"} · Cámara: {game.cameraMode === "first" ? "primera persona (arrastra para mirar)" : "tercera persona (arrastra para girar)"} · C cambia · Esc pausa
      </div>
    </div>
  );
}

const m2 = (v: number) => `${v.toFixed(2).replace(".", ",")} m`;

/** Parking exercise: timer, movements, touches and (with guides) live distances. Polled by the HUD ticker. */
/** Parking sensors: four segments per bumper, more and redder as the gap closes. */
function SensorBars({ front, rear, reverse }: { front: number | null; rear: number | null; reverse: boolean }) {
  const row = (label: string, d: number | null, active: boolean) => {
    const lit = d === null ? 0 : d < 0.3 ? 4 : d < 0.8 ? 3 : d < 1.5 ? 2 : 1;
    const tone = lit >= 4 ? "bg-destructive" : lit === 3 ? "bg-warning" : "bg-success";
    return (
      <div className={`flex items-center gap-2 ${active ? "" : "opacity-60"}`}>
        <span className="w-14 font-display text-[11px] uppercase tracking-widest text-muted-foreground">{label}</span>
        <span className="flex flex-1 gap-1">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={`h-2.5 flex-1 rounded-sm ${i < lit ? tone : "bg-muted"}`} />
          ))}
        </span>
        <span className="w-12 text-right font-display text-sm font-bold tabular-nums">{d === null ? "—" : d < 0.3 ? "STOP" : `${d.toFixed(1).replace(".", ",")} m`}</span>
      </div>
    );
  };
  return (
    <div className="mb-3 space-y-1 border-b border-border pb-3">
      <div className="font-display text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">Sensores de aparcamiento</div>
      {row("Delante", front, !reverse)}
      {row("Detrás", rear, reverse)}
    </div>
  );
}

function ParkingPanel({ game }: { game: Game }) {
  const pk = game.parking!;
  const pose = game.parkingPose!;
  const lim = PARKING_CONFIG.limits[pk.spot.kind];
  const st = pk.stats;
  const line = pk.spot.kind === "linea";
  const leave = pk.spot.kind === "salida";
  const tone = (ok: boolean) => (ok ? "text-success" : "text-warning");
  const sensors = game.sensors;
  return (
    <div className="pointer-events-auto hud-panel w-72 p-3.5">
      {sensors && <SensorBars front={sensors.front} rear={sensors.rear} reverse={game.inReverse} />}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div>
          <div className="font-display text-[11px] uppercase tracking-widest text-muted-foreground">Tiempo</div>
          <div className={`font-display text-2xl font-bold tabular-nums ${st.seconds > lim.seconds ? "text-destructive" : ""}`}>{Math.round(st.seconds)}s</div>
        </div>
        <div>
          <div className="font-display text-[11px] uppercase tracking-widest text-muted-foreground">Movim.</div>
          <div className={`font-display text-2xl font-bold tabular-nums ${st.moves > lim.moves ? "text-destructive" : ""}`}>{st.moves}/{lim.moves}</div>
        </div>
        <div>
          <div className="font-display text-[11px] uppercase tracking-widest text-muted-foreground">Toques</div>
          <div className={`font-display text-2xl font-bold tabular-nums ${st.touches + st.kerbs ? "text-destructive" : ""}`}>{st.touches + st.kerbs}</div>
        </div>
      </div>
      {pk.guides && !leave && (
        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-border pt-3 text-sm">
          <span className="text-muted-foreground">Dentro de la plaza</span>
          <span className={`text-right font-bold ${tone(pose.inside)}`}>{pose.inside ? "Sí" : "No"}</span>
          <span className="text-muted-foreground">Ángulo</span>
          <span className={`text-right font-bold tabular-nums ${tone(pose.angleDeg <= (line ? PARKING_CONFIG.lineMaxAngleDeg : PARKING_CONFIG.bayMaxAngleDeg))}`}>{Math.round(pose.angleDeg)}°</span>
          {line && pose.kerbGap !== null && (
            <>
              <span className="text-muted-foreground">Al bordillo</span>
              <span className={`text-right font-bold tabular-nums ${tone(pose.kerbGap <= PARKING_CONFIG.lineMaxKerbGap)}`}>{pose.dist < 12 ? m2(pose.kerbGap) : "—"}</span>
            </>
          )}
          <span className="text-muted-foreground">Delante / detrás</span>
          <span className="text-right font-bold tabular-nums">{pose.dist < 12 ? `${m2(Math.max(0, pose.frontGap))} / ${m2(Math.max(0, pose.rearGap))}` : "—"}</span>
        </div>
      )}
      {leave && (
        <div className="mt-3 border-t border-border pt-3 text-sm">
          Intermitente izquierdo: <span className={`font-bold ${tone(st.signalled || game.indicator === "left")}`}>{st.signalled || game.indicator === "left" ? "puesto" : "sin poner"}</span>
        </div>
      )}
      {!pk.guides && (
        <p className="mt-3 text-xs text-muted-foreground">
          {leave ? "Termina sola al llegar al carril." : "Para dentro de la plaza y pon el freno de mano para terminar."}
        </p>
      )}
      {!leave && (
        <button className="btn btn-ghost mt-2 w-full justify-center py-2 text-base" onClick={() => game.finishParking()}>
          <Flag className="h-4 w-4" /> Evaluar ahora
        </button>
      )}
    </div>
  );
}
