// Player-remappable driving controls (pure TypeScript: no React / three / DOM).
// Keyboard: up to two keys per action. Gamepad: one standard-layout button per action.
// Steering: keyboard steering speed / self-centring and gamepad stick response.
import { BTN, DEFAULT_BINDINGS, PAD_TUNING, type PadAction, type PadTuning } from "./gamepad";

export type KeyAction =
  | "throttle"
  | "brake"
  | "left"
  | "right"
  | "handbrake"
  | "clutch"
  | "gear1"
  | "gear2"
  | "gear3"
  | "gear4"
  | "gear5"
  | "gear6"
  | "neutral"
  | "reverse"
  | "park"
  | "restartEngine"
  | "indicatorLeft"
  | "indicatorRight"
  | "headlights"
  | "hazard"
  | "horn"
  | "camera"
  | "restart"
  | "pause";

export type KeySlots = [string | null, string | null];

/** Escape always pauses (and cancels key capture); it can never be bound to another action. */
export const PAUSE_KEY = "Escape";

export const KEY_GROUPS: { title: string; actions: { action: KeyAction; label: string }[] }[] = [
  {
    title: "Conducción",
    actions: [
      { action: "throttle", label: "Acelerar" },
      { action: "brake", label: "Frenar" },
      { action: "left", label: "Girar a la izquierda" },
      { action: "right", label: "Girar a la derecha" },
      { action: "handbrake", label: "Freno de mano" },
      { action: "clutch", label: "Embrague (mantener pisado)" },
    ],
  },
  {
    title: "Marchas",
    actions: [
      { action: "gear1", label: "Primera (automático: D)" },
      { action: "gear2", label: "Segunda" },
      { action: "gear3", label: "Tercera" },
      { action: "gear4", label: "Cuarta" },
      { action: "gear5", label: "Quinta" },
      { action: "gear6", label: "Sexta (caja de 6)" },
      { action: "neutral", label: "Punto muerto (N)" },
      { action: "reverse", label: "Marcha atrás (R)" },
      { action: "park", label: "Parking (P, automático)" },
      { action: "restartEngine", label: "Arrancar el motor" },
    ],
  },
  {
    title: "Luces y señales",
    actions: [
      { action: "indicatorLeft", label: "Intermitente izquierdo" },
      { action: "indicatorRight", label: "Intermitente derecho" },
      { action: "headlights", label: "Luces" },
      { action: "hazard", label: "Luces de emergencia" },
      { action: "horn", label: "Claxon (mantener)" },
    ],
  },
  {
    title: "Otros",
    actions: [
      { action: "camera", label: "Cambiar cámara" },
      { action: "restart", label: "Reiniciar" },
      { action: "pause", label: "Pausa" },
    ],
  },
];

export const KEY_ACTIONS: KeyAction[] = KEY_GROUPS.flatMap((g) => g.actions.map((a) => a.action));

export const DEFAULT_KEYS: Record<KeyAction, KeySlots> = {
  throttle: ["KeyW", "ArrowUp"],
  brake: ["KeyS", "ArrowDown"],
  left: ["KeyA", "ArrowLeft"],
  right: ["KeyD", "ArrowRight"],
  handbrake: ["Space", null],
  clutch: ["ShiftLeft", "ShiftRight"],
  gear1: ["Digit1", "Numpad1"],
  gear2: ["Digit2", "Numpad2"],
  gear3: ["Digit3", "Numpad3"],
  gear4: ["Digit4", "Numpad4"],
  gear5: ["Digit5", "Numpad5"],
  gear6: ["Digit6", "Numpad6"],
  neutral: ["Digit0", "Numpad0"],
  reverse: ["KeyX", null],
  park: ["KeyP", null],
  restartEngine: ["KeyK", null],
  indicatorLeft: ["KeyQ", null],
  indicatorRight: ["KeyE", null],
  headlights: ["KeyL", null],
  hazard: ["KeyH", null],
  horn: ["KeyB", null],
  camera: ["KeyC", null],
  restart: ["KeyR", null],
  pause: [PAUSE_KEY, null],
};

export const PAD_ACTIONS: PadAction[] = Object.keys(DEFAULT_BINDINGS) as PadAction[];

export interface SteeringSettings {
  /** Keyboard: how fast the wheels turn while a steering key is held (× default). */
  keyboardSpeed: number;
  /** Keyboard and pad: how fast the wheels return to centre when you let go (× default). */
  returnSpeed: number;
  /** Pad stick: more lock for the same stick travel (× default). */
  padSensitivity: number;
  /** Pad stick dead zone (0..0.4 of stick travel). */
  padDeadzone: number;
  /** Pad stick response curve exponent (1 = linear, higher = finer near centre). */
  padCurve: number;
}

export const STEERING_LIMITS: Record<keyof SteeringSettings, { min: number; max: number; step: number; def: number }> = {
  keyboardSpeed: { min: 0.4, max: 2, step: 0.05, def: 1 },
  returnSpeed: { min: 0.4, max: 2, step: 0.05, def: 1 },
  padSensitivity: { min: 0.5, max: 2, step: 0.05, def: PAD_TUNING.steerSensitivity },
  padDeadzone: { min: 0, max: 0.4, step: 0.01, def: PAD_TUNING.steerDeadzone },
  padCurve: { min: 1, max: 3, step: 0.1, def: PAD_TUNING.steerCurve },
};

export interface ControlsConfig {
  version: 1;
  keys: Record<KeyAction, KeySlots>;
  pad: Record<PadAction, number>;
  steering: SteeringSettings;
}

const steeringDefaults = (): SteeringSettings =>
  Object.fromEntries(Object.entries(STEERING_LIMITS).map(([k, v]) => [k, v.def])) as unknown as SteeringSettings;

export function defaultControls(): ControlsConfig {
  return {
    version: 1,
    keys: Object.fromEntries(KEY_ACTIONS.map((a) => [a, [...DEFAULT_KEYS[a]]])) as Record<KeyAction, KeySlots>,
    pad: { ...DEFAULT_BINDINGS },
    steering: steeringDefaults(),
  };
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const isCode = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length < 40;

/** Accepts anything (e.g. corrupted localStorage) and returns a valid, conflict-free config. */
export function sanitizeControls(raw: unknown): ControlsConfig {
  const out = defaultControls();
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Partial<ControlsConfig>;
  if (r.keys && typeof r.keys === "object") {
    const used = new Set<string>([PAUSE_KEY]);
    for (const a of KEY_ACTIONS) {
      const slots = (r.keys as Partial<Record<KeyAction, unknown>>)[a];
      if (!Array.isArray(slots)) {
        // keep defaults that are still free
        out.keys[a] = out.keys[a].map((k) => (k && (a === "pause" && k === PAUSE_KEY ? true : !used.has(k)) ? k : null)) as KeySlots;
      } else {
        out.keys[a] = [0, 1].map((i) => {
          const k = slots[i];
          return isCode(k) && !used.has(k) ? k : null;
        }) as KeySlots;
        if (a === "pause") out.keys.pause[0] = PAUSE_KEY;
      }
      for (const k of out.keys[a]) if (k) used.add(k);
    }
  }
  if (r.pad && typeof r.pad === "object") {
    for (const a of PAD_ACTIONS) {
      const b = (r.pad as Partial<Record<PadAction, unknown>>)[a];
      if (typeof b === "number" && Number.isInteger(b) && b >= 0 && b <= BTN.HOME) out.pad[a] = b;
    }
  }
  if (r.steering && typeof r.steering === "object") {
    for (const [k, lim] of Object.entries(STEERING_LIMITS) as [keyof SteeringSettings, (typeof STEERING_LIMITS)[keyof SteeringSettings]][]) {
      const v = (r.steering as Partial<SteeringSettings>)[k];
      if (typeof v === "number" && Number.isFinite(v)) out.steering[k] = clamp(v, lim.min, lim.max);
    }
  }
  return out;
}

/** key code → action lookup used by the keyboard handler. */
export function buildKeyMap(cfg: ControlsConfig): Map<string, KeyAction> {
  const m = new Map<string, KeyAction>();
  for (const a of KEY_ACTIONS) for (const k of cfg.keys[a]) if (k && !m.has(k)) m.set(k, a);
  m.set(PAUSE_KEY, "pause");
  return m;
}

/**
 * Binds `code` to `action` in `slot`. A key can only do one thing, so it is removed from any
 * other action. Returns the new config and the action that lost the key (if any).
 */
export function assignKey(cfg: ControlsConfig, action: KeyAction, slot: 0 | 1, code: string): { cfg: ControlsConfig; displaced: KeyAction | null } {
  if (code === PAUSE_KEY || (action === "pause" && slot === 0)) return { cfg, displaced: null };
  const keys = Object.fromEntries(KEY_ACTIONS.map((a) => [a, [...cfg.keys[a]]])) as Record<KeyAction, KeySlots>;
  let displaced: KeyAction | null = null;
  for (const a of KEY_ACTIONS)
    keys[a] = keys[a].map((k, i) => {
      if (k !== code || (a === action && i === slot)) return k;
      if (a !== action) displaced = a;
      return null;
    }) as KeySlots;
  keys[action][slot] = code;
  return { cfg: { ...cfg, keys }, displaced };
}

export function clearKey(cfg: ControlsConfig, action: KeyAction, slot: 0 | 1): ControlsConfig {
  if (action === "pause" && slot === 0) return cfg;
  const slots = [...cfg.keys[action]] as KeySlots;
  slots[slot] = null;
  return { ...cfg, keys: { ...cfg.keys, [action]: slots } };
}

/** Binds a pad button to an action; if another action used it, the two swap buttons. */
export function assignPadButton(cfg: ControlsConfig, action: PadAction, button: number): { cfg: ControlsConfig; swapped: PadAction | null } {
  const pad = { ...cfg.pad };
  const other = PAD_ACTIONS.find((a) => a !== action && pad[a] === button) ?? null;
  if (other) pad[other] = pad[action];
  pad[action] = button;
  return { cfg: { ...cfg, pad }, swapped: other };
}

/** Pad buttons reserved for analog driving (triggers), never offered for actions. */
export const RESERVED_PAD_BUTTONS = new Set<number>([BTN.L2, BTN.R2]);

/** Pad analog tuning derived from the player's steering settings. */
export function padTuning(s: SteeringSettings): PadTuning {
  return { ...PAD_TUNING, steerSensitivity: s.padSensitivity, steerDeadzone: s.padDeadzone, steerCurve: s.padCurve };
}

const KEY_NAMES: Record<string, string> = {
  Space: "Espacio",
  ShiftLeft: "Shift izq.",
  ShiftRight: "Shift der.",
  ControlLeft: "Ctrl izq.",
  ControlRight: "Ctrl der.",
  AltLeft: "Alt",
  AltRight: "Alt Gr",
  MetaLeft: "Win",
  MetaRight: "Win der.",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Escape: "Esc",
  Enter: "Intro",
  NumpadEnter: "Intro (num.)",
  Backspace: "Retroceso",
  Tab: "Tab",
  CapsLock: "Bloq Mayús",
  Semicolon: "Ñ",
  Comma: ",",
  Period: ".",
  Slash: "-",
  Minus: "'",
  Equal: "¡",
  BracketLeft: "`",
  BracketRight: "+",
  Quote: "´",
  Backslash: "Ç",
  IntlBackslash: "<",
  Backquote: "º",
  Insert: "Insert",
  Delete: "Supr",
  Home: "Inicio",
  End: "Fin",
  PageUp: "Re Pág",
  PageDown: "Av Pág",
};

/** Human label for a KeyboardEvent.code (Spanish keyboard layout). */
export function keyLabel(code: string | null): string {
  if (!code) return "—";
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return `Num ${code.slice(6).replace("Add", "+").replace("Subtract", "-").replace("Multiply", "*").replace("Divide", "/").replace("Decimal", ".")}`;
  return code;
}

/** Labels of the keys bound to an action (for on-screen hints). */
export function keysFor(cfg: ControlsConfig, action: KeyAction): string[] {
  return cfg.keys[action].filter((k): k is string => !!k).map(keyLabel);
}
