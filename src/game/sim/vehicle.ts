// Arcade bicycle-model car. Positive steer turns left (yaw increases).

export const CAR = {
  ACCEL: 4.3, // m/s² at low speed
  BRAKE: 8.5, // m/s² service brake
  REVERSE_ACCEL: 2.2,
  MAX_REVERSE: 5, // m/s
  MAX_SPEED: 52, // m/s (~187 km/h)
  ROLL: 0.3, // rolling resistance m/s²
  AIR: 0.0007, // aero drag coefficient (× v²)
  COAST: 0.5, // engine braking when no pedal is pressed
  HANDBRAKE: 9,
  WHEELBASE: 2.6,
  MAX_STEER: 0.62, // rad
  STEER_RATE: 2.4, // rad/s while holding a key
  STEER_RETURN: 3.5, // rad/s self-centering
  STEER_SPEED_REF: 14, // steering lock shrinks with speed (keyboard / pads only)
  WHEEL_STEER_RATE: 9, // rad/s road-wheel slew when a physical steering wheel drives the car
  REVERSE_DELAY: 0.3, // s of holding brake at a standstill before reverse engages
  HALF_LEN: 2.1,
  HALF_WID: 0.9,
  CIRCLE_R: 1.0,
  CIRCLE_OFF: 1.15,
};

export interface CarState {
  x: number;
  z: number;
  yaw: number;
  speed: number; // signed longitudinal m/s
  steer: number;
  reverseHold: number;
}

export interface DriveInput {
  throttle: number;
  brake: number;
  steer: number; // -1 right .. 1 left
  handbrake: boolean;
  /** When set, a powertrain supplies the drive acceleration and `brake` is a pure service brake. */
  engine?: number;
  /** Steering wheel hardware: steer is an absolute wheel position, no speed-based lock reduction. */
  steerAbsolute?: boolean;
  /** Player steering settings: × STEER_RATE while steering, × STEER_RETURN when centring. */
  steerRateScale?: number;
  steerReturnScale?: number;
  /** Road slope along the car's nose (rise / run, positive uphill): gravity pulls back on climbs. */
  slope?: number;
}

export const GRAVITY = 9.81;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function makeCar(x: number, z: number, yaw: number): CarState {
  return { x, z, yaw, speed: 0, steer: 0, reverseHold: 0 };
}

export function stepCar(c: CarState, inp: DriveInput, dt: number) {
  const sf = inp.steerAbsolute ? 1 : 1 / (1 + Math.abs(c.speed) / CAR.STEER_SPEED_REF);
  const target = clamp(inp.steer, -1, 1) * CAR.MAX_STEER * sf;
  const rate = inp.steerAbsolute
    ? CAR.WHEEL_STEER_RATE
    : inp.steer === 0
      ? CAR.STEER_RETURN * (inp.steerReturnScale ?? 1)
      : CAR.STEER_RATE * (inp.steerRateScale ?? 1);
  c.steer += clamp(target - c.steer, -rate * dt, rate * dt);

  const powered = inp.engine !== undefined;
  let a = 0;
  if (powered) {
    a = inp.engine!;
    c.reverseHold = 0;
  } else {
    if (inp.throttle > 0) {
      if (c.speed < -0.2) a += CAR.BRAKE;
      else a += CAR.ACCEL * Math.max(0, 1 - c.speed / CAR.MAX_SPEED);
    }
    if (inp.brake > 0) {
      if (c.speed > 0.2) {
        a -= CAR.BRAKE;
        c.reverseHold = 0;
      } else {
        c.reverseHold += dt;
        if (c.reverseHold > CAR.REVERSE_DELAY) a -= CAR.REVERSE_ACCEL * Math.max(0, 1 + c.speed / CAR.MAX_REVERSE);
      }
    } else c.reverseHold = 0;
  }
  // gravity along the slope (sin θ ≈ grade for road gradients); brakes / handbrake below can hold it
  if (inp.slope) a -= GRAVITY * inp.slope;
  c.speed += a * dt;

  const drag =
    CAR.ROLL +
    CAR.AIR * c.speed * c.speed +
    (!powered && inp.throttle === 0 && inp.brake === 0 ? CAR.COAST : 0) +
    (powered ? CAR.BRAKE * inp.brake : 0) +
    (inp.handbrake ? CAR.HANDBRAKE : 0);
  c.speed -= Math.sign(c.speed) * Math.min(drag * dt, Math.abs(c.speed));

  c.yaw += ((c.speed * Math.tan(c.steer)) / CAR.WHEELBASE) * dt;
  c.x += Math.sin(c.yaw) * c.speed * dt;
  c.z += Math.cos(c.yaw) * c.speed * dt;
}

/** Two collision circles along the car's length. */
export function carCircles(x: number, z: number, yaw: number) {
  const fx = Math.sin(yaw) * CAR.CIRCLE_OFF;
  const fz = Math.cos(yaw) * CAR.CIRCLE_OFF;
  return [
    { x: x + fx, z: z + fz },
    { x: x - fx, z: z - fz },
  ];
}

export function wrapAngle(a: number) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
