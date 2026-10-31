// Hardware input abstraction (pure TypeScript, no React / three / DOM).
//
// Every physical device (browser gamepad, steering wheel, pedals, H-shifter, or a future
// native bridge) is reduced to a RawDevice snapshot: a stable id plus axes and buttons.
// A HardwareConfig maps those raw channels to driver controls, so keyboard, PlayStation /
// Xbox pads and steering wheels all feed the same Game.pad → vehicle physics path.
//
// Future native bridge (desktop app / USB helper for devices browsers cannot see): it only
// has to implement RawDeviceProvider and emit RawDevice snapshots with source "bridge",
// e.g. over a localhost WebSocket sending
//   { "devices": [{ "id": "...", "name": "...", "axes": [..], "buttons": [{ "pressed": true, "value": 1 }] }] }
// Calibration, bindings and the diagnostic screen then work unchanged.

import { readPad, justPressed, isHeld, type PadAction, type PadTuning } from "./gamepad";
import type { HardwareInput } from "../sim/game";

export interface RawButton {
  pressed: boolean;
  value: number;
}

export interface RawDevice {
  /** Stable identifier (Gamepad.id for the browser; bridge-provided otherwise). */
  id: string;
  index: number;
  name: string;
  mapping: string; // "standard" when the browser recognises a gamepad layout
  source: "gamepad-api" | "bridge";
  axes: readonly number[];
  buttons: readonly RawButton[];
}

export interface RawDeviceProvider {
  readonly name: string;
  available(): boolean;
  list(): RawDevice[];
}

// ---------- configuration ----------

export interface AxisBinding {
  device: string;
  axis: number;
}

export interface ButtonBinding {
  device: string;
  button: number;
}

export interface PedalCal {
  binding: AxisBinding | null;
  /** Raw value with the pedal released. */
  rest: number;
  /** Raw value with the pedal fully pressed. */
  full: number;
  deadzone: number; // 0..0.3 of travel ignored at the top
  sensitivity: number; // 0.5..2, response curve (1 = linear, >1 = more response early)
}

export type SteeringRange = 180 | 540 | 900;
export const STEERING_RANGES: SteeringRange[] = [180, 540, 900];

export interface SteeringCal {
  binding: AxisBinding | null;
  center: number;
  /** True when turning the wheel left increases the raw value. */
  invert: boolean;
  /** Physical lock-to-lock rotation the device is set to (match the wheel's driver setting). */
  rotation: SteeringRange;
  deadzone: number; // 0..0.2
  sensitivity: number; // 0.5..2 (1 = linear, 1:1 with the road wheels)
}

export type ShifterSlot = "1" | "2" | "3" | "4" | "5" | "6" | "R";
export const SHIFTER_SLOTS: ShifterSlot[] = ["1", "2", "3", "4", "5", "6", "R"];

export type WheelAction = Exclude<PadAction, "clutch">;
export const WHEEL_ACTIONS: WheelAction[] = ["shiftUp", "shiftDown", "handbrake", "indicatorLeft", "indicatorRight", "camera", "headlights", "hazard", "pause"];

export interface HardwareConfig {
  version: 1;
  /** Use the steering wheel / pedals / shifter mapping when its devices are connected. */
  enabled: boolean;
  steering: SteeringCal;
  throttle: PedalCal;
  brake: PedalCal;
  clutch: PedalCal;
  shifter: Record<ShifterSlot, ButtonBinding | null>;
  buttons: Record<WheelAction, ButtonBinding | null>;
}

const emptyPedal = (): PedalCal => ({ binding: null, rest: 0, full: 1, deadzone: 0.03, sensitivity: 1 });

export function defaultHardwareConfig(): HardwareConfig {
  return {
    version: 1,
    enabled: true,
    steering: { binding: null, center: 0, invert: false, rotation: 900, deadzone: 0.01, sensitivity: 1 },
    throttle: emptyPedal(),
    brake: emptyPedal(),
    clutch: emptyPedal(),
    shifter: { "1": null, "2": null, "3": null, "4": null, "5": null, "6": null, R: null },
    buttons: { shiftUp: null, shiftDown: null, handbrake: null, indicatorLeft: null, indicatorRight: null, camera: null, headlights: null, hazard: null, pause: null },
  };
}

/** Accepts anything (e.g. parsed localStorage) and returns a valid config. */
export function sanitizeConfig(raw: unknown): HardwareConfig {
  const d = defaultHardwareConfig();
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Partial<HardwareConfig>;
  const num = (v: unknown, def: number, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def);
  const axis = (b: unknown): AxisBinding | null => {
    const x = b as AxisBinding | null;
    return x && typeof x.device === "string" && Number.isInteger(x.axis) && x.axis >= 0 ? { device: x.device, axis: x.axis } : null;
  };
  const btn = (b: unknown): ButtonBinding | null => {
    const x = b as ButtonBinding | null;
    return x && typeof x.device === "string" && Number.isInteger(x.button) && x.button >= 0 ? { device: x.device, button: x.button } : null;
  };
  const pedal = (p: unknown): PedalCal => {
    const x = (p ?? {}) as Partial<PedalCal>;
    const e = emptyPedal();
    return {
      binding: axis(x.binding),
      rest: num(x.rest, e.rest, -1, 1),
      full: num(x.full, e.full, -1, 1),
      deadzone: num(x.deadzone, e.deadzone, 0, 0.3),
      sensitivity: num(x.sensitivity, e.sensitivity, 0.5, 2),
    };
  };
  const s = (r.steering ?? {}) as Partial<SteeringCal>;
  const shifter = { ...d.shifter };
  for (const k of SHIFTER_SLOTS) shifter[k] = btn(r.shifter?.[k]);
  const buttons = { ...d.buttons };
  for (const k of WHEEL_ACTIONS) buttons[k] = btn(r.buttons?.[k]);
  return {
    version: 1,
    enabled: typeof r.enabled === "boolean" ? r.enabled : d.enabled,
    steering: {
      binding: axis(s.binding),
      center: num(s.center, 0, -1, 1),
      invert: !!s.invert,
      rotation: STEERING_RANGES.includes(s.rotation as SteeringRange) ? (s.rotation as SteeringRange) : 900,
      deadzone: num(s.deadzone, d.steering.deadzone, 0, 0.2),
      sensitivity: num(s.sensitivity, 1, 0.5, 2),
    },
    throttle: pedal(r.throttle),
    brake: pedal(r.brake),
    clutch: pedal(r.clutch),
    shifter,
    buttons,
  };
}

// ---------- mapping ----------

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Raw axis → pedal travel 0..1 using the calibrated rest / full values. */
export function pedalValue(raw: number, cal: PedalCal): number {
  const span = cal.full - cal.rest;
  if (Math.abs(span) < 0.05) return 0; // not calibrated
  const t = clamp((raw - cal.rest) / span, 0, 1);
  if (t <= cal.deadzone) return 0;
  const u = (t - cal.deadzone) / (1 - cal.deadzone);
  return clamp(Math.pow(u, 1 / cal.sensitivity), 0, 1);
}

/** Raw axis → physical wheel angle in degrees (left positive). */
export function wheelAngle(raw: number, cal: SteeringCal): number {
  const n = clamp(raw - cal.center, -1, 1);
  const left = cal.invert ? n : -n;
  return left * (cal.rotation / 2);
}

/**
 * Raw axis → game steer (-1 right .. 1 left). The full device range maps to full lock,
 * so a 900° wheel reaches full lock at 450° (real-car ratio) and a 180° wheel at 90°.
 */
export function wheelSteer(raw: number, cal: SteeringCal): number {
  const n = clamp(raw - cal.center, -1, 1);
  const a = Math.abs(n);
  if (a <= cal.deadzone) return 0;
  const u = (a - cal.deadzone) / (1 - cal.deadzone);
  const shaped = Math.pow(u, 1 / cal.sensitivity);
  const left = cal.invert ? Math.sign(n) : -Math.sign(n);
  return clamp(left * shaped, -1, 1);
}

function findDevice(devices: readonly RawDevice[], id: string | undefined) {
  return id === undefined ? undefined : devices.find((d) => d.id === id);
}

export function readAxis(devices: readonly RawDevice[], b: AxisBinding | null): number | null {
  if (!b) return null;
  const d = findDevice(devices, b.device);
  const v = d?.axes[b.axis];
  return typeof v === "number" ? v : null;
}

export function readButton(devices: readonly RawDevice[], b: ButtonBinding | null): boolean {
  if (!b) return false;
  return !!findDevice(devices, b.device)?.buttons[b.button]?.pressed;
}

/** H-shifter lever → gear (-1 R, 0 N, 1..6), or null when no shifter is mapped / connected. */
export function shifterGear(devices: readonly RawDevice[], cfg: HardwareConfig): number | null {
  const bound = SHIFTER_SLOTS.filter((s) => cfg.shifter[s]);
  if (!bound.length) return null;
  if (!bound.some((s) => findDevice(devices, cfg.shifter[s]!.device))) return null;
  for (const s of bound) if (readButton(devices, cfg.shifter[s])) return s === "R" ? -1 : Number(s);
  return 0;
}

/** Device ids referenced by the wheel configuration. */
export function boundDeviceIds(cfg: HardwareConfig): Set<string> {
  const ids = new Set<string>();
  for (const b of [cfg.steering.binding, cfg.throttle.binding, cfg.brake.binding, cfg.clutch.binding]) if (b) ids.add(b.device);
  for (const b of Object.values(cfg.shifter)) if (b) ids.add(b.device);
  for (const b of Object.values(cfg.buttons)) if (b) ids.add(b.device);
  return ids;
}

export interface ResolvedInput {
  input: HardwareInput;
  /** Logical buttons currently held (for edge detection and diagnostics). */
  held: Set<PadAction>;
  /** True when the steering wheel mapping is driving the car. */
  wheelActive: boolean;
  /** Index of the standard gamepad used, if any. */
  padIndex: number | null;
}

/**
 * Turns raw device snapshots into one HardwareInput. A configured steering wheel takes
 * over steering / pedals / shifter; a standard PlayStation / Xbox pad not used by the wheel
 * still works, and values are merged (max for pedals, wheel wins for steering).
 */
export interface PadOptions {
  bindings: Record<PadAction, number>;
  tuning: PadTuning;
}

export function resolveInput(devices: readonly RawDevice[], cfg: HardwareConfig, padOpts?: PadOptions): ResolvedInput {
  const input: HardwareInput = { steer: 0, throttle: 0, brake: 0, clutch: false, handbrake: false, clutchPedal: null, steerAbsolute: false, shifterGear: null, wheelAngleDeg: null };
  const held = new Set<PadAction>();
  const wheelIds = cfg.enabled ? boundDeviceIds(cfg) : new Set<string>();
  let wheelActive = false;
  let padIndex: number | null = null;

  // standard gamepad (first one not claimed by the wheel mapping)
  const pad = devices.find((d) => d.mapping === "standard" && !wheelIds.has(d.id));
  if (pad) {
    padIndex = pad.index;
    const s = readPad({ id: pad.id, index: pad.index, mapping: pad.mapping, axes: pad.axes, buttons: pad.buttons }, padOpts?.tuning);
    input.steer = s.steer;
    input.throttle = s.throttle;
    input.brake = s.brake;
    input.clutch = isHeld(s.pressed, "clutch", padOpts?.bindings);
    input.handbrake = isHeld(s.pressed, "handbrake", padOpts?.bindings);
    for (const a of justPressed([], s.pressed, padOpts?.bindings)) held.add(a);
  }

  if (cfg.enabled) {
    const steerRaw = readAxis(devices, cfg.steering.binding);
    if (steerRaw !== null) {
      wheelActive = true;
      input.steer = wheelSteer(steerRaw, cfg.steering);
      input.steerAbsolute = true;
      input.wheelAngleDeg = wheelAngle(steerRaw, cfg.steering);
    }
    const t = readAxis(devices, cfg.throttle.binding);
    if (t !== null) input.throttle = Math.max(input.throttle, pedalValue(t, cfg.throttle));
    const b = readAxis(devices, cfg.brake.binding);
    if (b !== null) input.brake = Math.max(input.brake, pedalValue(b, cfg.brake));
    const c = readAxis(devices, cfg.clutch.binding);
    if (c !== null) input.clutchPedal = pedalValue(c, cfg.clutch);
    input.shifterGear = shifterGear(devices, cfg);
    for (const a of WHEEL_ACTIONS) if (readButton(devices, cfg.buttons[a])) held.add(a);
    if (held.has("handbrake")) input.handbrake = true;
  }
  return { input, held, wheelActive, padIndex };
}


/** Actions that went down since the previous frame. */
export function newlyHeld(prev: Set<PadAction>, now: Set<PadAction>): PadAction[] {
  return [...now].filter((a) => !prev.has(a));
}

// ---------- calibration helpers ----------

/** Index of the axis that moved most from the baseline, if it moved more than `min`. */
export function detectAxis(baseline: readonly number[], axes: readonly number[], min = 0.35): { axis: number; delta: number } | null {
  let best: { axis: number; delta: number } | null = null;
  axes.forEach((v, i) => {
    const d = v - (baseline[i] ?? 0);
    if (Math.abs(d) >= min && (!best || Math.abs(d) > Math.abs(best.delta))) best = { axis: i, delta: d };
  });
  return best;
}

/** First button pressed now that was not pressed in the baseline. */
export function detectButton(baseline: readonly RawButton[], buttons: readonly RawButton[]): number | null {
  for (let i = 0; i < buttons.length; i++) if (buttons[i]?.pressed && !baseline[i]?.pressed) return i;
  return null;
}

/** Heuristic: does this device look like a steering wheel? */
export function looksLikeWheel(id: string): boolean {
  return /wheel|volante|racing|g29|g920|g923|g27|driving force|thrustmaster|t300|t150|tmx|t248|fanatec|moza|simagic|046d:c24f|046d:c262|046d:c266|044f/i.test(id);
}
