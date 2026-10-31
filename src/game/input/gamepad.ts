// Gamepad API mapping (pure functions; no React / three). Uses the W3C "standard" layout,
// which Chrome, Edge, Firefox and Safari expose for DualSense, DualShock 4 and Xbox pads.

export type PadFamily = "playstation" | "xbox" | "generic";

/** Standard-mapping button indices. */
export const BTN = {
  SOUTH: 0, // Cross / A
  EAST: 1, // Circle / B
  WEST: 2, // Square / X
  NORTH: 3, // Triangle / Y
  L1: 4,
  R1: 5,
  L2: 6,
  R2: 7,
  SELECT: 8, // Create-Share / View
  START: 9, // Options / Menu
  L3: 10,
  R3: 11,
  UP: 12,
  DOWN: 13,
  LEFT: 14,
  RIGHT: 15,
  HOME: 16,
} as const;

export type PadAction =
  | "clutch"
  | "shiftUp"
  | "shiftDown"
  | "camera"
  | "handbrake"
  | "indicatorLeft"
  | "indicatorRight"
  | "headlights"
  | "hazard"
  | "pause";

/** Default bindings (button index per action). Customisation comes in a later phase. */
export const DEFAULT_BINDINGS: Record<PadAction, number> = {
  clutch: BTN.L1,
  shiftUp: BTN.R1,
  shiftDown: BTN.WEST,
  camera: BTN.NORTH,
  handbrake: BTN.EAST,
  indicatorLeft: BTN.LEFT,
  indicatorRight: BTN.RIGHT,
  headlights: BTN.UP,
  hazard: BTN.DOWN,
  pause: BTN.START,
};

/** Analog tuning — kept here so a settings screen can override it later. */
export const PAD_TUNING = {
  steerDeadzone: 0.12,
  steerSensitivity: 1.0, // >1 = more lock for the same stick travel
  steerCurve: 1.6, // exponent: finer control near the centre
  triggerDeadzone: 0.04,
  throttleSensitivity: 1.0,
  brakeSensitivity: 1.0,
};
export type PadTuning = typeof PAD_TUNING;

export interface PadSnapshot {
  id: string;
  index: number;
  mapping: string;
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value: number }[];
}

export interface PadState {
  steer: number; // -1 right .. 1 left (game convention)
  throttle: number; // 0..1
  brake: number; // 0..1
  pressed: boolean[];
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function padFamily(id: string): PadFamily {
  const s = id.toLowerCase();
  if (/xbox|xinput|045e|microsoft/.test(s)) return "xbox";
  if (/dualsense|dualshock|wireless controller|playstation|sony|054c/.test(s)) return "playstation";
  return "generic";
}

export function padDisplayName(id: string): string {
  const fam = padFamily(id);
  const s = id.toLowerCase();
  if (s.includes("dualsense")) return "DualSense (PlayStation 5)";
  if (fam === "playstation" && /dualshock|09cc|05c4/.test(s)) return "DualShock 4 (PlayStation 4)";
  if (fam === "playstation") return "Mando PlayStation";
  if (fam === "xbox") return "Mando Xbox";
  const clean = id.replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim();
  return clean || "Mando genérico";
}

/** Rescales |v| past the dead zone to 0..1, keeping the sign. */
export function applyDeadzone(v: number, dz: number): number {
  const a = Math.abs(v);
  if (a <= dz) return 0;
  return Math.sign(v) * Math.min(1, (a - dz) / (1 - dz));
}

/** Stick X (-1 left .. 1 right) → game steer (-1 right .. 1 left), with dead zone and response curve. */
export function stickToSteer(x: number, t: PadTuning = PAD_TUNING): number {
  const d = applyDeadzone(x, t.steerDeadzone);
  const shaped = Math.sign(d) * Math.pow(Math.abs(d), t.steerCurve);
  return shaped === 0 ? 0 : clamp(-shaped * t.steerSensitivity, -1, 1);
}

export function triggerValue(v: number, sensitivity: number, t: PadTuning = PAD_TUNING): number {
  return clamp(applyDeadzone(clamp(v, 0, 1), t.triggerDeadzone) * sensitivity, 0, 1);
}

export function readPad(p: PadSnapshot, t: PadTuning = PAD_TUNING): PadState {
  const btn = (i: number) => p.buttons[i];
  return {
    steer: stickToSteer(p.axes[0] ?? 0, t),
    throttle: triggerValue(btn(BTN.R2)?.value ?? 0, t.throttleSensitivity, t),
    brake: triggerValue(btn(BTN.L2)?.value ?? 0, t.brakeSensitivity, t),
    pressed: p.buttons.map((b) => b.pressed),
  };
}

/** Actions whose button went down since the previous frame. */
export function justPressed(prev: boolean[], now: boolean[], bindings: Record<PadAction, number> = DEFAULT_BINDINGS): PadAction[] {
  const out: PadAction[] = [];
  for (const [action, idx] of Object.entries(bindings) as [PadAction, number][]) {
    if (now[idx] && !prev[idx]) out.push(action);
  }
  return out;
}

export function isHeld(now: boolean[], action: PadAction, bindings: Record<PadAction, number> = DEFAULT_BINDINGS) {
  return !!now[bindings[action]];
}

/** Button labels per family, for on-screen help. */
export const BUTTON_LABELS: Record<PadFamily, Partial<Record<number, string>>> = {
  playstation: { 0: "✕", 1: "○", 2: "□", 3: "△", 4: "L1", 5: "R1", 6: "L2", 7: "R2", 8: "Create", 9: "Options", 10: "L3", 11: "R3", 12: "↑", 13: "↓", 14: "←", 15: "→", 16: "PS" },
  xbox: { 0: "A", 1: "B", 2: "X", 3: "Y", 4: "LB", 5: "RB", 6: "LT", 7: "RT", 8: "View", 9: "Menú", 10: "LS", 11: "RS", 12: "↑", 13: "↓", 14: "←", 15: "→", 16: "Xbox" },
  generic: { 0: "Botón 0", 1: "Botón 1", 2: "Botón 2", 3: "Botón 3", 4: "L1", 5: "R1", 6: "L2", 7: "R2", 8: "Select", 9: "Start", 10: "L3", 11: "R3", 12: "↑", 13: "↓", 14: "←", 15: "→", 16: "Home" },
};
