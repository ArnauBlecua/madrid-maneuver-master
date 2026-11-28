import { QUALITY_LABEL, type Quality } from "../graphics";
import { useMemo, useState } from "react";
import { MAP_ATTRIBUTION } from "../sim/maps";
import { PARKING_LABEL } from "../sim/parking";
import { ResultsMap } from "./ResultsMap";
import { BookOpen, ClipboardCheck, Car, Compass, ParkingSquare, Keyboard, History, Disc3, Activity, ArrowLeft, Trash2, TrendingDown, TrendingUp, Minus, RotateCcw, Home, Settings2, Play, Check, Gamepad2, TriangleAlert, Sparkles, SlidersHorizontal } from "lucide-react";
import { BUTTON_LABELS, DEFAULT_BINDINGS, type PadAction } from "../input/gamepad";
import type { PadInfo } from "./useGamepads";
import type { ExamResult, Mode } from "../sim/game";
import { santCugatMap } from "../sim/maps";
import { parkingSpots } from "../sim/parking";
import type { ParkingKind } from "../sim/rules-config";
import { EVALUATION_CONFIG } from "../sim/rules-config";
import { DEFAULT_KEYS, keysFor, type ControlsConfig, type KeyAction } from "../input/controls";
import { useControls } from "./controlsStore";
import { clearHistory, fmtTime, type HistoryEntry, type Settings } from "./services";

const TRANSMISSION_LABEL = { manual: "Manual", automatic: "Automático" } as const;
const CAMERA_LABEL = { first: "Primera persona", third: "Tercera persona" } as const;

export function PadStatus({ pads, supported }: { pads: PadInfo[]; supported: boolean }) {
  if (!supported)
    return (
      <div className="hud-panel flex items-start gap-3 border-l-4 border-l-warning p-3 text-sm">
        <TriangleAlert className="h-5 w-5 shrink-0 text-warning" />
        <span>Este navegador no permite usar mandos. Prueba con Chrome, Edge o Firefox actualizados.</span>
      </div>
    );
  if (pads.length === 0)
    return (
      <div className="hud-panel flex items-center gap-3 p-3 text-sm text-muted-foreground">
        <Gamepad2 className="h-5 w-5 shrink-0" />
        <span>Ningún mando detectado. Conecta un mando PlayStation o Xbox y pulsa cualquier botón.</span>
      </div>
    );
  return (
    <div className="flex flex-col gap-2">
      {pads.map((p) => (
        <div key={p.index} className={`hud-panel flex items-start gap-3 border-l-4 p-3 text-sm ${p.standard ? "border-l-primary" : "border-l-warning"}`}>
          <Gamepad2 className={`h-5 w-5 shrink-0 ${p.standard ? "text-primary" : "text-warning"}`} />
          <div>
            <div className="font-display text-base font-bold uppercase tracking-wide">{p.wheel ? "Volante conectado" : "Mando conectado"} · {p.name}</div>
            {!p.standard && (
              <div className={p.wheel ? "text-muted-foreground" : "text-warning"}>
                {p.wheel
                  ? "Asigna su dirección, pedales y botones en «Volante y pedales»."
                  : "El navegador no reconoce la distribución de este dispositivo: asígnalo en «Volante y pedales» o algunos controles no funcionarán."}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export function MainMenu({ settings, onQuality, pads, padSupported, onExam, onPractice, onFree, onParking, onCar, onControls, onHardware, onDiagnostic, onHistory, onCoach, onSettings, onTheory }: { settings: Settings; onQuality: (q: Quality) => void; pads: PadInfo[]; padSupported: boolean; onExam: () => void; onPractice: () => void; onFree: () => void; onParking: () => void; onCar: () => void; onControls: () => void; onHardware: () => void; onDiagnostic: () => void; onHistory: () => void; onCoach: () => void; onSettings: () => void; onTheory: () => void }) {
  return (
    <div className="menu-backdrop absolute inset-0 overflow-y-auto">
      <div className="mx-5 max-w-xl py-8 sm:ml-[6vw] sm:mr-8">
        <div className="road-stripe mb-6 h-1.5 w-56 rounded-full" />
        <h1 className="font-display text-5xl font-extrabold uppercase leading-none sm:text-7xl md:text-8xl">
          Autoescuela <span className="text-primary">3D</span>
        </h1>
        <p className="mt-4 font-display text-xl font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          Prepárate para el examen práctico de conducir
        </p>
        <div className="mt-10 flex flex-col gap-3">
          <button className="btn btn-primary px-7 py-4 text-2xl" onClick={onExam}>
            <ClipboardCheck className="h-7 w-7" /> Empezar examen
          </button>
          <div className="grid grid-cols-3 gap-3">
            <button className="btn btn-ghost flex-col justify-center gap-1 px-3 py-3 text-lg leading-tight" onClick={onPractice}>
              <Car className="h-6 w-6" /> Práctica con profesor
            </button>
            <button className="btn btn-ghost flex-col justify-center gap-1 px-3 py-3 text-lg leading-tight" onClick={onFree}>
              <Compass className="h-6 w-6" /> Conducción libre
            </button>
            <button className="btn btn-ghost flex-col justify-center gap-1 px-3 py-3 text-lg leading-tight" onClick={onParking}>
              <ParkingSquare className="h-6 w-6" /> Practicar aparcamiento
            </button>
          </div>
          <button className="btn btn-ghost px-7 py-3.5 text-xl" onClick={onTheory}>
            <BookOpen className="h-6 w-6" /> Examen teórico
          </button>
          <button className="btn btn-ghost px-7 py-3 text-lg" onClick={onCar}>
            <Settings2 className="h-5 w-5" /> Seleccionar coche
            <span className="ml-auto text-sm font-medium normal-case tracking-normal text-muted-foreground">
              {TRANSMISSION_LABEL[settings.transmission]} · {CAMERA_LABEL[settings.camera]}
            </span>
          </button>
          <button className="btn btn-ghost px-7 py-3 text-lg" onClick={onCoach}>
            <Sparkles className="h-5 w-5 text-primary" /> Plan de práctica con IA
          </button>
          <div className="grid grid-cols-2 gap-3">
            <button className="btn btn-ghost justify-center px-5 py-3 text-lg" onClick={onControls}>
              <Keyboard className="h-5 w-5" /> Controles
            </button>
            <button className="btn btn-ghost justify-center px-5 py-3 text-lg" onClick={onHistory}>
              <History className="h-5 w-5" /> Mis resultados
            </button>
            <button className="btn btn-ghost justify-center px-5 py-3 text-lg" onClick={onHardware}>
              <Disc3 className="h-5 w-5" /> Volante y pedales
            </button>
            <button className="btn btn-ghost justify-center px-5 py-3 text-lg" onClick={onSettings}>
              <SlidersHorizontal className="h-5 w-5" /> Ajustes
            </button>
            <button className="btn btn-ghost col-span-2 justify-center px-5 py-3 text-lg" onClick={onDiagnostic}>
              <Activity className="h-5 w-5" /> Diagnóstico
            </button>
          </div>
          <QualityPicker value={settings.quality} onChange={onQuality} />
          <PadStatus pads={pads} supported={padSupported} />
        </div>
        <p className="mt-8 max-w-md text-sm text-muted-foreground">
          Examen práctico del permiso B: circulación por la derecha, semáforos, STOP, rotondas, pasos de peatones y
          estacionamiento final. Criterios de evaluación provisionales, no oficiales de la DGT.
        </p>
      </div>
    </div>
  );
}

export function Panel({ title, onBack, children }: { title: string; onBack: () => void; children: React.ReactNode }) {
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

type Row = [KeyAction[] | string[], string];
const isActions = (r: KeyAction[] | string[]): r is KeyAction[] => r.length > 0 && (r as string[]).every((a) => a in DEFAULT_KEYS);

const CONTROLS: Row[] = [
  [["throttle"], "Acelerar"],
  [["brake"], "Frenar (automático: mantener parado para marcha atrás)"],
  [["left"], "Girar a la izquierda"],
  [["right"], "Girar a la derecha"],
  [["indicatorLeft"], "Intermitente izquierdo"],
  [["indicatorRight"], "Intermitente derecho"],
  [["handbrake"], "Freno de mano"],
  [["headlights"], "Luces"],
  [["hazard"], "Luces de emergencia"],
  [["horn"], "Claxon (mantener pulsado)"],
  [["camera"], "Cambiar cámara (primera / tercera persona)"],
  [["Ratón"], "Arrastrar para mirar alrededor (en tercera persona gira la cámara alrededor del coche)"],
  [["restart"], "Reiniciar examen"],
  [["pause"], "Pausa"],
];

const GEAR_CONTROLS_MANUAL: Row[] = [
  [["clutch"], "Embrague (mantener pisado)"],
  [["gear1", "gear2", "gear3", "gear4", "gear5", "gear6"], "Primera a sexta (6 solo en caja de 6)"],
  [["neutral"], "Punto muerto (N)"],
  [["reverse"], "Marcha atrás (R), con el coche parado"],
  [["restartEngine"], "Arrancar el motor si se ha calado"],
];

const GEAR_CONTROLS_AUTO: Row[] = [
  [["park"], "Parking (con el coche parado)"],
  [["reverse"], "Marcha atrás (R)"],
  [["neutral"], "Punto muerto (N)"],
  [["gear1"], "Conducción (D)"],
];

/** Key labels for a row: the first key of each action (gear rows), or every key (single action). */
function rowKeys(cfg: ControlsConfig, r: KeyAction[] | string[]): string[] {
  if (!isActions(r)) return r;
  if (r.length === 1) return keysFor(cfg, r[0]!).length ? keysFor(cfg, r[0]!) : ["—"];
  return r.map((a) => keysFor(cfg, a)[0] ?? "—");
}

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

function Choice({ label, desc, selected, onClick, disabled = false }: { label: string; desc: string; selected: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      disabled={disabled}
      className={`hud-panel relative flex flex-col items-start gap-1 p-5 text-left transition-colors ${selected ? "border-primary ring-2 ring-primary" : disabled ? "cursor-not-allowed opacity-50" : "hover:bg-secondary"}`}
    >
      {selected && <Check className="absolute right-4 top-4 h-5 w-5 text-primary" />}
      <span className="font-display text-2xl font-bold uppercase">{label}</span>
      <span className="text-sm text-muted-foreground">{desc}</span>
    </button>
  );
}

type SetupMode = "exam" | "practice" | "free" | "parking";

const PARKING_KINDS: { kind: ParkingKind; label: string; desc: string }[] = [
  { kind: "linea", label: "En línea", desc: "Marcha atrás entre dos coches aparcados en la calle, pegado al bordillo." },
  { kind: "bateria", label: "En batería", desc: "Marcha atrás en una plaza de aparcamiento, entre dos coches, recto entre las líneas." },
  { kind: "salida", label: "Salir del aparcamiento", desc: "Empiezas aparcado entre dos coches: intermitente, mirar y salir al carril sin tocar." },
];

function ParkingSetup({ settings, onChange }: { settings: Settings; onChange: (s: Settings) => void }) {
  const spots = useMemo(() => {
    const m = santCugatMap();
    return parkingSpots(m.network!, m.parked);
  }, []);
  const list = spots[settings.parkingKind];
  return (
    <>
      <h3 className="font-display text-sm font-semibold uppercase tracking-[0.25em] text-muted-foreground">Maniobra</h3>
      <div className="mt-2 grid gap-3 md:grid-cols-3">
        {PARKING_KINDS.map((k) => (
          <Choice key={k.kind} label={k.label} desc={k.desc} selected={settings.parkingKind === k.kind} onClick={() => onChange({ ...settings, parkingKind: k.kind, parkingSpot: 0 })} />
        ))}
      </div>
      <h3 className="mt-8 font-display text-sm font-semibold uppercase tracking-[0.25em] text-muted-foreground">Lugar (Sant Cugat)</h3>
      <div className="mt-2 grid gap-3 md:grid-cols-2">
        {list.map((sp, i) => (
          <Choice
            key={`${sp.place}-${i}`}
            label={sp.place}
            desc={sp.kind === "bateria" ? "Aparcamiento al aire libre con coches en las plazas de al lado." : "Calle con coches aparcados delante y detrás del hueco."}
            selected={Math.min(settings.parkingSpot, list.length - 1) === i}
            onClick={() => onChange({ ...settings, parkingSpot: i })}
          />
        ))}
      </div>
      <h3 className="mt-8 font-display text-sm font-semibold uppercase tracking-[0.25em] text-muted-foreground">Ayudas</h3>
      <div className="mt-2 grid gap-3 md:grid-cols-2">
        <Choice label="Con guías" desc="Plaza marcada en el suelo y distancias al bordillo y a los coches en pantalla." selected={settings.parkingGuides} onClick={() => onChange({ ...settings, parkingGuides: true })} />
        <Choice label="Sin guías" desc="Como en el examen: solo los retrovisores y tu vista." selected={!settings.parkingGuides} onClick={() => onChange({ ...settings, parkingGuides: false })} />
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        Los coches aparcados están en las calles y aparcamientos reales de Sant Cugat (la disposición de las plazas y los coches es simulada). Termina poniendo el freno de mano. Criterios provisionales, no oficiales de la DGT. {MAP_ATTRIBUTION}.
      </p>
      <div className="mt-8" />
    </>
  );
}

export function SetupScreen({ mode, settings, onChange, onStart, onBack }: { mode: SetupMode | null; settings: Settings; onChange: (s: Settings) => void; onStart: () => void; onBack: () => void }) {
  const title = mode === "exam" ? "Preparar examen" : mode === "practice" ? "Preparar práctica" : mode === "free" ? "Conducción libre" : mode === "parking" ? "Practicar aparcamiento" : "Seleccionar coche";
  return (
    <Panel title={title} onBack={onBack}>
      {mode === "free" && (
        <p className="-mt-4 mb-6 text-lg text-muted-foreground">
          Sin examinador ni profesor: conduces por donde quieras y nadie te interrumpe. Los errores se anotan en silencio y, al terminar (Pausa → Terminar y ver resumen), los verás marcados en el mapa.
        </p>
      )}
      {mode === "parking" && <ParkingSetup settings={settings} onChange={onChange} />}
      {mode !== null && mode !== "parking" && (
        <>
          <h3 className="font-display text-sm font-semibold uppercase tracking-[0.25em] text-muted-foreground">Zona</h3>
          <div className="mt-2 grid gap-3 md:grid-cols-2">
            <Choice label="Sant Cugat del Vallès" desc={mode === "exam" ? "Cada examen empieza en una calle distinta del centro y sigue otro recorrido (unos 2-3 km): cruces, semáforos, STOP, rotondas y parada final junto a la acera. Si te equivocas de calle, el examinador te lleva por otro camino." : "Unos 5,3 × 3,5 km de calles reales: el centro, Valldoreix, todo Mira-sol con el Hospital General de Catalunya, Volpelleres y las autopistas C-16, AP-7 y B-30 con sus enlaces."} selected={settings.map === "santcugat"} onClick={() => onChange({ ...settings, map: "santcugat" })} />
            {mode !== "exam" && (
              <Choice label="Barcelona · Eixample y Gràcia" desc="Unos 1,7 × 1,8 km de calles reales: la cuadrícula del Eixample con sus chaflanes, Passeig de Gràcia, Diagonal, Balmes, Via Augusta y las calles estrechas de Gràcia. Solo práctica y conducción libre." selected={settings.map === "barcelona"} onClick={() => onChange({ ...settings, map: "barcelona" })} />
            )}
            {mode !== "exam" && (
              <Choice label="Madrid · Retiro y Salamanca" desc="Unos 2,2 × 2,1 km de calles reales: el parque del Retiro, el Paseo del Prado, la Castellana, Alcalá, Velázquez, Serrano, Goya y O'Donnell. Solo práctica y conducción libre." selected={settings.map === "madrid"} onClick={() => onChange({ ...settings, map: "madrid" })} />
            )}
            <Choice label="Circuito de práctica" desc={mode === "exam" ? "El recorrido original por la ciudad de cuadrícula, con estacionamiento final en línea." : "La ciudad de cuadrícula original, con la rotonda central."} selected={settings.map === "circuito"} onClick={() => onChange({ ...settings, map: "circuito" })} />
            <Choice label="Zona residencial" desc="Próximamente." selected={false} disabled onClick={() => undefined} />
            <Choice label="Rotondas" desc="Próximamente." selected={false} disabled onClick={() => undefined} />
          </div>
          {settings.map === "barcelona" && mode !== "exam" && (
            <p className="mt-3 text-sm text-muted-foreground">
              Trazado, sentidos de circulación, semáforos, pasos de peatones y alturas de edificio etiquetadas según OpenStreetMap. Donde el mapa no indica la altura, el edificio tiene una altura simulada (unas 6 plantas, típica del Eixample). Tiempos de semáforo y límites no señalizados simulados. Por ahora no hay examen en Barcelona. {MAP_ATTRIBUTION}.
            </p>
          )}
          {settings.map === "madrid" && mode !== "exam" && (
            <p className="mt-3 text-sm text-muted-foreground">
              Trazado, sentidos de circulación, semáforos y pasos de peatones según OpenStreetMap. Casi ningún edificio de Madrid tiene la altura en el mapa, así que llevan una altura simulada (unas 7 plantas, típica del barrio de Salamanca). Tiempos de semáforo y límites no señalizados simulados. Por ahora no hay examen en Madrid. {MAP_ATTRIBUTION}.
            </p>
          )}
          {settings.map === "santcugat" && (
            <p className="mt-3 text-sm text-muted-foreground">
              Trazado, sentidos de circulación, semáforos, STOP, pasos de peatones y aparcamientos según OpenStreetMap; alturas de los edificios según el Catastro. Los
              tiempos de semáforo y los límites de velocidad no señalizados en el mapa (30 km/h en calles de un carril por sentido) son
              simulados.{mode === "exam" ? " El recorrido de examen está generado sobre calles reales; no es un recorrido oficial de la DGT." : ""} {MAP_ATTRIBUTION}.
            </p>
          )}
          <div className="mt-8" />
        </>
      )}
      <h3 className="font-display text-sm font-semibold uppercase tracking-[0.25em] text-muted-foreground">Transmisión</h3>
      <div className="mt-2 grid gap-3 md:grid-cols-2">
        <Choice label="Manual" desc="Embrague (Shift), cinco marchas y marcha atrás. El motor se puede calar." selected={settings.transmission === "manual"} onClick={() => onChange({ ...settings, transmission: "manual" })} />
        <Choice label="Automático" desc="P · R · N · D. Solo acelerar, frenar y girar; las marchas cambian solas." selected={settings.transmission === "automatic"} onClick={() => onChange({ ...settings, transmission: "automatic" })} />
      </div>
      {settings.transmission === "manual" && (
        <>
          <h3 className="mt-8 font-display text-sm font-semibold uppercase tracking-[0.25em] text-muted-foreground">Caja de cambios</h3>
          <div className="mt-2 grid gap-3 md:grid-cols-2">
            <Choice label="5 marchas" desc="La caja habitual en los coches de autoescuela." selected={settings.forwardGears === 5} onClick={() => onChange({ ...settings, forwardGears: 5 })} />
            <Choice label="6 marchas" desc="Sexta marcha larga para vías rápidas (tecla 6 o posición 6 del cambio en H)." selected={settings.forwardGears === 6} onClick={() => onChange({ ...settings, forwardGears: 6 })} />
          </div>
        </>
      )}
      <h3 className="mt-8 font-display text-sm font-semibold uppercase tracking-[0.25em] text-muted-foreground">Cámara</h3>
      <div className="mt-2 grid gap-3 md:grid-cols-2">
        <Choice label="Primera persona" desc="Desde el asiento del conductor: volante, cuadro, espejos. Arrastra el ratón para mirar." selected={settings.camera === "first"} onClick={() => onChange({ ...settings, camera: "first" })} />
        <Choice label="Tercera persona" desc="Detrás y por encima del coche (arrastra el ratón para girar la cámara), siguiéndolo con suavidad." selected={settings.camera === "third"} onClick={() => onChange({ ...settings, camera: "third" })} />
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


const PAD_ROWS: [string, string][] = [
  ["Joystick izquierdo", "Dirección (analógica)"],
  ["R2 / RT", "Acelerar (analógico)"],
  ["L2 / LT", "Frenar (analógico)"],
];
const PAD_ACTION_LABEL: Record<PadAction, string> = {
  clutch: "Embrague (manual)",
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

export function ControlsScreen({ onBack, pads, padSupported, onSettings }: { onBack: () => void; pads: PadInfo[]; padSupported: boolean; onSettings: () => void }) {
  const cfg = useControls();
  const k = (a: KeyAction) => keysFor(cfg, a)[0] ?? "—";
  return (
    <Panel title="Controles" onBack={onBack}>
      <button className="btn btn-primary -mt-2 mb-6 px-5 py-2.5 text-lg" onClick={onSettings}>
        <SlidersHorizontal className="h-5 w-5" /> Personalizar teclas, botones y dirección
      </button>
      <h3 className="mb-2 font-display text-2xl font-bold uppercase">Teclado</h3>

      <div className="hud-panel divide-y divide-border">
        {CONTROLS.map(([acts, label]) => (
          <div key={label} className="flex items-center justify-between px-5 py-3">
            <span className="text-lg">{label}</span>
            <span className="flex gap-2">
              {rowKeys(cfg, acts).map((k) => (
                <span key={k} className="kbd">{k}</span>
              ))}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="hud-panel divide-y divide-border">
          <h3 className="px-5 pt-4 pb-2 font-display text-xl font-bold uppercase text-primary">Coche manual</h3>
          {GEAR_CONTROLS_MANUAL.map(([acts, label]) => (
            <ControlRow key={label} keys={rowKeys(cfg, acts)} label={label} />
          ))}
        </div>
        <div className="hud-panel divide-y divide-border">
          <h3 className="px-5 pt-4 pb-2 font-display text-xl font-bold uppercase text-primary">Coche automático</h3>
          {GEAR_CONTROLS_AUTO.map(([acts, label]) => (
            <ControlRow key={label} keys={rowKeys(cfg, acts)} label={label} />
          ))}
          <p className="px-5 py-3 text-sm text-muted-foreground">Las marchas suben y bajan solas. Pulsa {k("throttle")} para salir de P.</p>
        </div>
      </div>
      <h3 className="mb-2 mt-10 font-display text-2xl font-bold uppercase">Mando PlayStation / Xbox</h3>
      <PadStatus pads={pads} supported={padSupported} />
      <div className="hud-panel mt-3 overflow-hidden">
        <table className="w-full text-left">
          <thead className="font-display text-xs uppercase tracking-widest text-muted-foreground">
            <tr className="border-b border-border">
              <th className="px-5 py-3">Acción</th>
              <th className="px-5 py-3">PlayStation</th>
              <th className="px-5 py-3">Xbox</th>
            </tr>
          </thead>
          <tbody>
            {PAD_ROWS.map(([ctl, label]) => (
              <tr key={label} className="border-b border-border/50">
                <td className="px-5 py-2.5">{label}</td>
                <td className="px-5 py-2.5" colSpan={2}><span className="kbd">{ctl}</span></td>
              </tr>
            ))}
            {(Object.keys(DEFAULT_BINDINGS) as PadAction[]).map((a) => (
              <tr key={a} className="border-b border-border/50 last:border-0">
                <td className="px-5 py-2.5">{PAD_ACTION_LABEL[a]}</td>
                <td className="px-5 py-2.5"><span className="kbd">{BUTTON_LABELS.playstation[cfg.pad[a]] ?? `Botón ${cfg.pad[a]}`}</span></td>
                <td className="px-5 py-2.5"><span className="kbd">{BUTTON_LABELS.xbox[cfg.pad[a]] ?? `Botón ${cfg.pad[a]}`}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Con el mando, las marchas se cambian en secuencia: manual R · N · 1-5 (pisa el embrague con {BUTTON_LABELS.playstation[cfg.pad.clutch] ?? "?"} / {BUTTON_LABELS.xbox[cfg.pad.clutch] ?? "?"}), automático P · R · N · D.
        Volantes, pedales y cambio en H se configuran en «Volante y pedales».
      </p>
      <div className="mt-4 hud-panel p-5 text-muted-foreground">
        <span className="font-display font-bold uppercase text-foreground">Cómo salir con el manual: </span>
        pisa el embrague (mantén {k("clutch")}), mete primera ({k("gear1")}), mantén {k("throttle")} y suelta {k("clutch")}. Si sueltas el embrague sin dar gas, el motor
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

const SESSION_TITLE = { exam: "Resultado del examen", practice: "Resumen de la práctica", free: "Resumen de la conducción libre", parking: "Práctica de aparcamiento" } as const;

const fmtM = (m: number) => `${m.toFixed(2).replace(".", ",")} m`;

export function ResultsScreen({ result, previous, onRetry, onMenu, onCoach }: { result: ExamResult; previous: HistoryEntry | null; onRetry: () => void; onMenu: () => void; onCoach: () => void }) {
  const total = result.violations.length;
  const [selected, setSelected] = useState<number | null>(null);
  const pk = result.parking;
  const exam = result.kind === "exam";
  const verdict = exam ? (result.apto ? "APTO" : "NO APTO") : pk ? (pk.correct ? "Aparcamiento correcto" : "Aparcamiento incorrecto") : total === 0 ? "Sin errores" : `${total} ${total === 1 ? "error" : "errores"}`;
  const good = exam || pk ? result.apto : total === 0;
  return (
    <div className="menu-backdrop absolute inset-0 overflow-y-auto">
      <div className="mx-auto my-10 max-w-4xl px-6">
        <div className="font-display text-sm font-semibold uppercase tracking-[0.3em] text-muted-foreground">
          {SESSION_TITLE[result.kind]}
          {pk ? ` · ${PARKING_LABEL[pk.kind]} · ${pk.place}` : ""}
        </div>
        <div className={`mt-2 font-display font-extrabold uppercase leading-none ${pk ? "text-6xl md:text-7xl" : "text-8xl"} ${good ? "text-success" : "text-destructive"}`}>{verdict}</div>
        <p className="mt-3 text-lg text-muted-foreground">{result.reason}</p>
        {exam && previous && (
          <p className="mt-1 text-sm text-muted-foreground">
            Intento anterior: {previous.apto ? "APTO" : "NO APTO"} con {previous.total} faltas
            {total < previous.total ? ` · has mejorado en ${previous.total - total}` : total > previous.total ? ` · ${total - previous.total} faltas más que la última vez` : " · mismo número de faltas"}.
          </p>
        )}

        {pk ? (
          <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Movimientos" value={`${pk.stats.moves} / ${pk.maxMoves}`} />
            <Stat label="Tiempo" value={`${Math.round(pk.stats.seconds)} s / ${pk.maxSeconds} s`} />
            <Stat label="Toques" value={pk.stats.touches + pk.stats.kerbs} />
            {pk.kind === "salida" ? (
              <Stat label="Intermitente" value={pk.stats.signalled ? "Sí" : "No"} />
            ) : pk.kind === "linea" ? (
              <Stat label="Al bordillo" value={pk.pose.kerbGap === null ? "—" : fmtM(pk.pose.kerbGap)} />
            ) : (
              <Stat label="Entrada" value={pk.pose.noseIn ? "De frente" : "Marcha atrás"} />
            )}
            {pk.kind !== "salida" && (
              <>
                <Stat label="Ángulo" value={`${Math.round(pk.pose.angleDeg)}°`} />
                <Stat label="Dentro de la plaza" value={pk.pose.inside ? "Sí" : "No"} />
                <Stat label="Hueco delante" value={fmtM(Math.max(0, pk.pose.frontGap))} />
                <Stat label="Hueco detrás" value={fmtM(Math.max(0, pk.pose.rearGap))} />
              </>
            )}
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label={exam ? "Tiempo total" : "Tiempo conduciendo"} value={fmtTime(result.durationSec)} />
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
        )}

        {pk && (
          <>
            <h3 className="mt-10 font-display text-3xl font-bold uppercase">Fallos de la maniobra</h3>
            {pk.mistakes.length === 0 ? (
              <div className="hud-panel mt-3 p-6 text-lg">Ningún fallo en la maniobra. ¡Bien hecho!</div>
            ) : (
              <div className="mt-3 flex flex-col gap-2">
                {pk.mistakes.map((m) => (
                  <div key={m.title} className="hud-panel border-l-4 border-l-destructive p-4">
                    <div className="font-display text-xl font-bold">{m.title}</div>
                    <p className="mt-1 text-muted-foreground">{m.text}</p>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        <h3 className="mt-10 font-display text-3xl font-bold uppercase">{pk ? "Dónde ha sido" : "Mapa del recorrido"}</h3>
        <p className="mb-3 mt-1 text-sm text-muted-foreground">
          {total ? "Cada número es un fallo: púlsalo en el mapa o en la lista para verlo." : pk ? "La línea verde es tu maniobra; el rectángulo discontinuo, la plaza." : "La línea verde es el recorrido que has hecho."}
        </p>
        <ResultsMap result={result} selected={selected} onSelect={setSelected} />

        <h3 className="mt-10 font-display text-3xl font-bold uppercase">{pk ? "Otras faltas durante la maniobra" : "Detalle de faltas"}</h3>
        {total === 0 ? (
          <div className="hud-panel mt-3 p-6 text-lg">Ninguna falta de circulación registrada.{exam ? " ¡Enhorabuena!" : ""}</div>
        ) : (
          <div className="mt-3 flex flex-col gap-2">
            {result.violations.map((v, i) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setSelected(v.id === selected ? null : v.id)}
                aria-pressed={v.id === selected}
                className={`hud-panel flex gap-4 p-4 text-left transition-colors hover:bg-secondary ${v.id === selected ? "ring-2 ring-primary" : ""}`}
              >
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-current font-display text-lg font-bold sev-${v.severity}`}>{i + 1}</span>
                <span className="flex-1">
                  <span className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-display text-xl font-bold">{v.title}</span>
                    <span className={`font-display text-sm font-bold uppercase tracking-widest sev-${v.severity}`}>Falta {v.severity}</span>
                  </span>
                  <span className="mt-1 block text-sm text-muted-foreground">
                    {fmtTime(v.time)} · {v.location} · {v.detail}
                  </span>
                  <span className="mt-2 block">{v.explanation}</span>
                </span>
              </button>
            ))}
          </div>
        )}

        <h3 className="mt-10 font-display text-3xl font-bold uppercase">{pk ? "Consejos" : "Sugerencias de mejora"}</h3>
        <ul className="hud-panel mt-3 list-disc space-y-2 p-6 pl-10">
          {result.suggestions.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>

        <p className="mt-6 text-xs text-muted-foreground">
          {pk ? "Criterios de aparcamiento provisionales de este simulador (movimientos, tiempo, distancia al bordillo y ángulo); no son los oficiales de la DGT." : "Evaluación con criterios provisionales de este simulador. No sustituye a la valoración oficial de la DGT."}
        </p>

        <div className="mt-8 flex flex-wrap gap-3 pb-10">
          <button className="btn btn-primary px-6 py-3 text-xl" onClick={onRetry}>
            <RotateCcw className="h-5 w-5" /> {exam ? "Repetir examen" : pk ? "Repetir maniobra" : "Volver a conducir"}
          </button>
          {exam && (
            <button className="btn btn-ghost px-6 py-3 text-xl" onClick={onCoach}>
              <Sparkles className="h-5 w-5 text-primary" /> Crear plan de práctica
            </button>
          )}
          <button className="btn btn-ghost px-6 py-3 text-xl" onClick={onMenu}>
            <Home className="h-5 w-5" /> Menú principal
          </button>
        </div>
      </div>
    </div>
  );
}

export function PauseMenu({ mode, warning, onResume, onRestart, onFinish, onMenu, onSettings, quality, onQuality }: { mode: Mode; warning?: string | null; quality: Quality; onQuality: (q: Quality) => void; onResume: () => void; onRestart: () => void; onFinish: () => void; onMenu: () => void; onSettings: () => void }) {
  const finishLabel = mode === "exam" ? "Terminar examen" : mode === "parking" ? "Terminar y evaluar la maniobra" : "Terminar y ver resumen";
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-background/60 backdrop-blur-sm">
      <div className="hud-panel flex w-80 flex-col gap-3 p-6">
        <h2 className="mb-2 text-center font-display text-4xl font-extrabold uppercase">Pausa</h2>
        {warning && (
          <div className="flex items-start gap-2 rounded-md border border-warning/60 bg-warning/10 p-3 text-sm">
            <TriangleAlert className="h-5 w-5 shrink-0 text-warning" />
            <span>{warning}</span>
          </div>
        )}
        <button className="btn btn-primary justify-center py-3 text-lg" onClick={onResume}>Continuar</button>
        <button className="btn btn-ghost justify-center py-3 text-lg" onClick={onRestart}>{mode === "exam" ? "Reiniciar examen" : mode === "parking" ? "Repetir maniobra" : "Reiniciar"}</button>
        <button className="btn btn-ghost justify-center py-3 text-lg" onClick={onFinish}>{finishLabel}</button>
        <button className="btn btn-ghost justify-center py-3 text-lg" onClick={onSettings}>Ajustes de controles</button>
        <QualityPicker value={quality} onChange={onQuality} />
        <button className="btn btn-ghost justify-center py-3 text-lg" onClick={onMenu}>Menú principal</button>
      </div>
    </div>
  );
}

/** Three-way graphics quality switch (saved with the settings). */
export function QualityPicker({ value, onChange }: { value: Quality; onChange: (q: Quality) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="font-display text-sm font-semibold uppercase tracking-wider text-muted-foreground">Calidad gráfica</span>
      <div className="ml-auto flex gap-1" role="radiogroup" aria-label="Calidad gráfica">
        {(["baja", "media", "alta"] as const).map((q) => (
          <button
            key={q}
            role="radio"
            aria-checked={value === q}
            className={`btn px-3 py-1.5 text-sm ${value === q ? "btn-primary" : "btn-ghost"}`}
            onClick={() => onChange(q)}
          >
            {QUALITY_LABEL[q]}
          </button>
        ))}
      </div>
    </div>
  );
}
