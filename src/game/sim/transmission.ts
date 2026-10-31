// Manual and automatic powertrain. Pure TypeScript: turns pedals + gear into a
// longitudinal engine acceleration (m/s²) that stepCar applies.

export type TransmissionType = "manual" | "automatic";
export type AutoSelector = "P" | "R" | "N" | "D";

/** Feel constants — tweak here. */
export const GEARBOX = {
  IDLE_RPM: 850,
  REDLINE_RPM: 6500,
  STALL_RPM: 420,
  REVERSE_LIMIT_RPM: 2000, // keeps reverse near walking pace
  RATIOS: [3.5, 2.0, 1.35, 1.0, 0.8, 0.67] as const, // gears 1..6 (6th only on six-speed boxes)
  REVERSE_RATIO: 3.4,
  FINAL_DRIVE: 3.9,
  WHEEL_RADIUS: 0.31,
  TORQUE_TO_ACCEL: 1.0, // m/s² per unit engine torque per unit gear ratio
  CLUTCH_PRESS_RATE: 10, // pedal travel per second while Shift is held
  CLUTCH_RELEASE_RATE: 2.2, // pedal travel per second after Shift is released
  BITE_START: 0.75, // pedal position where the clutch starts to grab
  BITE_FULL: 0.2, // pedal position where it is fully engaged
  CLUTCH_SLIP_RPM: 300,
  CLUTCH_CAPACITY: 1.5,
  ENGINE_RESPONSE: 2600, // rpm/s per unit of net torque
  ENGINE_FRICTION: 0.35,
  IDLE_TORQUE: 0.45, // idle governor strength
  IDLE_GOVERNOR_RPM: 400, // full idle torque this far below idle
  SHIFT_CLUTCH_MIN: 0.7, // pedal travel needed to change gear
  AUTO_UP_RPM: 2000,
  AUTO_UP_RPM_THROTTLE: 2500,
  AUTO_DOWN_RPM: 1150,
  AUTO_SHIFT_GAP: 0.6, // s between automatic shifts
  AUTO_STALL_SPEED_RPM: 1700, // converter stall speed added at full throttle
  AUTO_CREEP: 0.5, // m/s² idle creep in D / R
  AUTO_ENGINE_BRAKE: 0.15,
  AUTO_REVERSE_DELAY: 0.3, // s holding S at a standstill before R engages
};

export interface Powertrain {
  type: TransmissionType;
  /** -1 = R, 0 = N, 1..5. For automatic: the internal gear while in D. */
  gear: number;
  selector: AutoSelector;
  /** Clutch pedal travel 0 (released) .. 1 (fully pressed). */
  clutch: number;
  /** 5 or 6 forward gears (manual). */
  forwardGears: 5 | 6;
  engineOn: boolean;
  rpm: number;
  shiftTimer: number;
  revHold: number;
}

export interface PowertrainInput {
  throttle: number; // W
  brake: number; // S
  clutch: boolean; // Shift / digital button
  /** Analog clutch pedal travel 0..1 from real pedals; overrides the digital ramp when present. */
  clutchPedal?: number | null;
}

export interface PowertrainOutput {
  accel: number; // engine acceleration along the car (+ forward)
  brake: number; // service brake 0..1
  park: boolean;
  stalled: boolean; // engine stalled during this step
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function makePowertrain(type: TransmissionType, forwardGears: 5 | 6 = 5): Powertrain {
  return {
    type,
    forwardGears,
    gear: type === "manual" ? 0 : 1,
    selector: "P",
    clutch: 0,
    engineOn: true,
    rpm: GEARBOX.IDLE_RPM,
    shiftTimer: 0,
    revHold: 0,
  };
}

export function gearRatio(gear: number) {
  if (gear < 0) return GEARBOX.REVERSE_RATIO;
  if (gear === 0) return 0;
  return GEARBOX.RATIOS[Math.min(gear, GEARBOX.RATIOS.length) - 1]!;
}

/** Engine rpm the wheels would impose in this gear at this road speed. */
export function wheelRpm(speed: number, gear: number) {
  const dir = gear < 0 ? -1 : 1;
  return ((speed * dir) / (2 * Math.PI * GEARBOX.WHEEL_RADIUS)) * 60 * gearRatio(gear) * GEARBOX.FINAL_DRIVE;
}

/** Top speed (m/s) at the rev limiter in a gear. */
export function gearTopSpeed(gear: number) {
  const lim = gear < 0 ? GEARBOX.REVERSE_LIMIT_RPM : GEARBOX.REDLINE_RPM;
  return (lim / 60 / (gearRatio(gear) * GEARBOX.FINAL_DRIVE)) * 2 * Math.PI * GEARBOX.WHEEL_RADIUS;
}

/** Normalised engine torque curve (0..1). */
export function torqueCurve(rpm: number) {
  if (rpm <= 0) return 0;
  if (rpm < 1200) return 0.3 + 0.6 * (rpm / 1200);
  if (rpm < 4200) return 0.9 + 0.1 * ((rpm - 1200) / 3000);
  if (rpm < GEARBOX.REDLINE_RPM) return 1 - 0.35 * ((rpm - 4200) / (GEARBOX.REDLINE_RPM - 4200));
  return 0;
}

/** Clutch engagement 0 (open) .. 1 (fully closed) from pedal travel. */
export function clutchEngagement(pedal: number) {
  return clamp((GEARBOX.BITE_START - pedal) / (GEARBOX.BITE_START - GEARBOX.BITE_FULL), 0, 1);
}

export function gearLabel(p: Powertrain): string {
  if (p.type === "automatic") return p.selector === "D" ? `D${p.gear}` : p.selector;
  if (p.gear < 0) return "R";
  if (p.gear === 0) return "N";
  return String(p.gear);
}

export type ShiftResult = { ok: true } | { ok: false; reason: "sin_embrague" | "en_movimiento" | "no_existe" };

/** Manual gear request. Requires the clutch pressed; reverse only when nearly stopped. */
export function requestGear(p: Powertrain, gear: number, speed: number): ShiftResult {
  if (p.type !== "manual" || gear === p.gear) return { ok: true };
  if (gear > p.forwardGears) return { ok: false, reason: "no_existe" };
  if (p.clutch < GEARBOX.SHIFT_CLUTCH_MIN) return { ok: false, reason: "sin_embrague" };
  if ((gear < 0 && speed > 1) || (gear > 0 && speed < -1)) return { ok: false, reason: "en_movimiento" };
  p.gear = gear;
  return { ok: true };
}

/** Automatic selector request (P and R only when nearly stopped). */
export function requestSelector(p: Powertrain, sel: AutoSelector, speed: number): boolean {
  if (p.type !== "automatic") return false;
  if ((sel === "P" || sel === "R" || (sel === "D" && p.selector === "R")) && Math.abs(speed) > 1) return false;
  p.selector = sel;
  if (sel === "D") p.gear = 1;
  return true;
}

/** Restart a stalled engine. Needs neutral or the clutch pressed. */
export function restartEngine(p: Powertrain): boolean {
  if (p.engineOn) return true;
  if (p.type === "manual" && p.gear !== 0 && p.clutch < GEARBOX.SHIFT_CLUTCH_MIN) return false;
  p.engineOn = true;
  p.rpm = GEARBOX.IDLE_RPM;
  return true;
}

function stepManual(p: Powertrain, inp: PowertrainInput, speed: number, dt: number): PowertrainOutput {
  const G = GEARBOX;
  if (inp.clutchPedal != null && !inp.clutch) {
    // real pedal: follows the foot directly, so dumping it is possible (and stalls)
    p.clutch = Math.max(0, Math.min(1, inp.clutchPedal));
  } else {
    p.clutch = inp.clutch ? Math.min(1, p.clutch + G.CLUTCH_PRESS_RATE * dt) : Math.max(0, p.clutch - G.CLUTCH_RELEASE_RATE * dt);
  }
  const e = p.gear === 0 ? 0 : clutchEngagement(p.clutch);
  const wEq = p.gear === 0 ? 0 : wheelRpm(speed, p.gear);
  const cap = e * G.CLUTCH_CAPACITY;
  let stalled = false;
  let tc = 0;
  if (!p.engineOn) {
    p.rpm = Math.max(0, p.rpm - 3000 * dt);
    // a dead engine in gear resists the wheels
    if (e > 0) tc = clamp(-wEq / G.CLUTCH_SLIP_RPM, -cap, cap);
  } else {
    const limit = p.gear < 0 ? G.REVERSE_LIMIT_RPM : G.REDLINE_RPM;
    const thr = p.rpm > limit ? 0 : inp.throttle;
    const idle = p.rpm < G.IDLE_RPM ? G.IDLE_TORQUE * (1 - thr) * clamp((G.IDLE_RPM - p.rpm) / G.IDLE_GOVERNOR_RPM, 0, 1) : 0;
    const friction = G.ENGINE_FRICTION * (p.rpm / G.REDLINE_RPM) * (1 - thr);
    const torque = torqueCurve(p.rpm) * thr + idle - friction;
    if (e > 0) tc = clamp((p.rpm - wEq) / G.CLUTCH_SLIP_RPM, -cap, cap);
    p.rpm = clamp(p.rpm + (torque - tc) * G.ENGINE_RESPONSE * dt, 0, G.REDLINE_RPM + 300);
    if (p.rpm < G.STALL_RPM && e > 0.3) {
      p.engineOn = false;
      p.rpm = 0;
      stalled = true;
    }
  }
  const dir = p.gear < 0 ? -1 : 1;
  const accel = G.TORQUE_TO_ACCEL * gearRatio(p.gear) * tc * dir;
  return { accel, brake: inp.brake, park: false, stalled };
}

function stepAutomatic(p: Powertrain, inp: PowertrainInput, speed: number, dt: number): PowertrainOutput {
  const G = GEARBOX;
  p.clutch = 0;
  p.engineOn = true;
  p.shiftTimer += dt;
  // pedal-driven selector changes so the player only needs W / S
  if ((p.selector === "P" || p.selector === "N") && inp.throttle > 0 && Math.abs(speed) < 0.5) requestSelector(p, "D", speed);
  if ((p.selector === "D" || p.selector === "P") && inp.brake > 0 && speed < 0.2) {
    p.revHold += dt;
    if (p.revHold > G.AUTO_REVERSE_DELAY) requestSelector(p, "R", speed);
  } else if (p.selector !== "R") p.revHold = 0;
  if (p.selector === "R" && inp.throttle > 0 && speed > -0.2) {
    requestSelector(p, "D", speed);
    p.revHold = 0;
  }

  let pedal = 0;
  let serviceBrake = 0;
  if (p.selector === "R") {
    // legacy feel: S drives backwards, W brakes
    pedal = inp.brake;
    serviceBrake = speed < -0.2 ? inp.throttle : 0;
  } else {
    pedal = inp.throttle;
    serviceBrake = inp.brake;
  }

  if (p.selector === "P" || p.selector === "N") {
    p.rpm += (G.IDLE_RPM + pedal * 2500 - p.rpm) * (1 - Math.exp(-6 * dt));
    return { accel: 0, brake: serviceBrake, park: p.selector === "P", stalled: false };
  }

  const gear = p.selector === "R" ? -1 : p.gear;
  const wEq = Math.max(0, wheelRpm(speed, gear));
  const stallSpeed = G.IDLE_RPM + pedal * G.AUTO_STALL_SPEED_RPM;
  const target = wEq < stallSpeed ? stallSpeed : wEq * (1 + 0.04 * pedal);
  p.rpm += (target - p.rpm) * (1 - Math.exp(-8 * dt));
  const limit = gear < 0 ? G.REVERSE_LIMIT_RPM : G.REDLINE_RPM;
  const mult = wEq < stallSpeed ? 1 + 0.6 * (1 - wEq / stallSpeed) : 1;
  const torque = wEq > limit ? 0 : torqueCurve(Math.max(p.rpm, 1200)) * pedal * mult;
  const ratio = gearRatio(gear);
  let accel = G.TORQUE_TO_ACCEL * ratio * torque;
  if (pedal === 0) {
    accel += G.AUTO_CREEP * clamp(1 - wEq / G.IDLE_RPM, 0, 1);
    if (wEq > G.IDLE_RPM) accel -= G.AUTO_ENGINE_BRAKE * ratio;
  }
  if (gear < 0) accel = -accel;

  if (p.selector === "D" && p.shiftTimer > G.AUTO_SHIFT_GAP) {
    if (p.gear < p.forwardGears && wEq > G.AUTO_UP_RPM + G.AUTO_UP_RPM_THROTTLE * pedal) {
      p.gear++;
      p.shiftTimer = 0;
    } else if (p.gear > 1 && wEq < G.AUTO_DOWN_RPM) {
      p.gear--;
      p.shiftTimer = 0;
    }
  }
  return { accel, brake: serviceBrake, park: false, stalled: false };
}

export function stepPowertrain(p: Powertrain, inp: PowertrainInput, speed: number, dt: number): PowertrainOutput {
  return p.type === "manual" ? stepManual(p, inp, speed, dt) : stepAutomatic(p, inp, speed, dt);
}
