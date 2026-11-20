// AI vehicles that follow fixed loops and pedestrians at zebra crossings.
import {
  CROSSINGS,
  CROSSING_HALF,
  JUNCTIONS,
  JH,
  RW,
  R_LANE,
  R_OUT,
  armGroup,
  crossingLocal,
  lightState,
  speedLimitAt,
  travelArm,
  type Crossing,
  type Junction,
  type LightGroup,
  type Vec2,
} from "./world";

export interface PathStop {
  s: number;
  /** Traffic-light junction, or null for a STOP sign (full stop, then go). */
  j: Junction | null;
  group: LightGroup;
}
export interface PathCross {
  s: number;
  idx: number;
}
export interface Path {
  pts: Vec2[];
  step: number;
  length: number;
  stops: PathStop[];
  crosses: PathCross[];
  /** Road surface height of every point (absent = flat ground). */
  ys?: number[];
  /** Distances along the path where buses halt at a stop. */
  busStops?: number[];
}

/** Finds where a resampled closed path must stop (lights / STOP) and where it meets zebra crossings. */
export type StopFinder = (pts: Vec2[], step: number, length: number, ys?: number[]) => { stops: PathStop[]; crosses: PathCross[] };

/** Turn the driver will make within the next `ahead` metres of a closed path (indicator), or null. Pure. */
export function upcomingTurn(path: Path, s: number, ahead = 35): "left" | "right" | null {
  const n = path.pts.length;
  if (n < 4) return null;
  const at = (d: number) => {
    const i = ((Math.floor(d / path.step) % n) + n) % n;
    const a = path.pts[i]!;
    const b = path.pts[(i + 1) % n]!;
    return Math.atan2(b.x - a.x, b.z - a.z);
  };
  let delta = at(s + ahead) - at(s + 2);
  delta = Math.atan2(Math.sin(delta), Math.cos(delta));
  if (delta > 0.6) return "left";
  if (delta < -0.6) return "right";
  return null;
}

const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);

export function filletPolyline(pts: Vec2[], rad: number): Vec2[] {
  const n = pts.length;
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const P = pts[i]!;
    const A = pts[(i - 1 + n) % n]!;
    const B = pts[(i + 1) % n]!;
    const la = dist(A, P) || 1e-6;
    const lb = dist(B, P) || 1e-6;
    const d = Math.min(rad, la / 2, lb / 2);
    const p1 = { x: P.x + ((A.x - P.x) * d) / la, z: P.z + ((A.z - P.z) * d) / la };
    const p2 = { x: P.x + ((B.x - P.x) * d) / lb, z: P.z + ((B.z - P.z) * d) / lb };
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      const u = 1 - t;
      out.push({ x: u * u * p1.x + 2 * u * t * P.x + t * t * p2.x, z: u * u * p1.z + 2 * u * t * P.z + t * t * p2.z });
    }
  }
  return out;
}

function resampleClosed(pts: Vec2[], step: number): { pts: Vec2[]; step: number; length: number } {
  const cum: number[] = [0];
  const n = pts.length;
  for (let i = 1; i <= n; i++) cum.push(cum[i - 1]! + dist(pts[i - 1]!, pts[i % n]!));
  const length = cum[n]!;
  const N = Math.max(4, Math.round(length / step));
  const st = length / N;
  const out: Vec2[] = [];
  let seg = 0;
  for (let k = 0; k < N; k++) {
    const s = k * st;
    while (seg < n - 1 && cum[seg + 1]! < s) seg++;
    const a = pts[seg]!;
    const b = pts[(seg + 1) % n]!;
    const sl = cum[seg + 1]! - cum[seg]! || 1;
    const f = (s - cum[seg]!) / sl;
    out.push({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f });
  }
  return { pts: out, step: st, length };
}

/** Stops and crossings on the grid circuit (light junction boxes and axis-aligned zebras). */
export const circuitStopFinder: StopFinder = (pts, step, length) => {
  const N = pts.length;
  const stops: PathStop[] = [];
  const crosses: PathCross[] = [];
  const inLight = (p: Vec2) =>
    JUNCTIONS.find((j) => j.type === "light" && Math.abs(p.x - j.x) < JH + 1 && Math.abs(p.z - j.z) < JH + 1);
  const inCross = (p: Vec2) =>
    CROSSINGS.findIndex((c) => {
      const l = crossingLocal(c, p.x, p.z);
      return Math.abs(l.along) < CROSSING_HALF + 0.5 && Math.abs(l.cross) < c.hw;
    });
  for (let i = 0; i < N; i++) {
    const p = pts[i]!;
    const q = pts[(i - 1 + N) % N]!;
    const j = inLight(p);
    if (j && !inLight(q)) {
      const arm = travelArm({ x: p.x - q.x, z: p.z - q.z });
      stops.push({ s: (i * step - 2.8 + length) % length, j, group: armGroup(j, arm) });
    }
    const ci = inCross(p);
    if (ci >= 0 && inCross(q) !== ci) crosses.push({ s: (i * step - 3.2 + length) % length, idx: ci });
  }
  return { stops, crosses };
};

export function buildPath(raw: Vec2[], rad = 7, finder: StopFinder = circuitStopFinder, heights?: (pts: Vec2[]) => number[]): Path {
  // drop near-duplicate points: they make zero-length fillet legs
  const clean: Vec2[] = [];
  for (const p of raw) {
    const last = clean[clean.length - 1];
    if (!last || dist(last, p) > 0.5) clean.push(p);
  }
  if (clean.length > 2 && dist(clean[0]!, clean[clean.length - 1]!) < 0.5) clean.pop();
  const { pts, step, length } = resampleClosed(filletPolyline(clean, rad), 1);
  const ys = heights?.(pts);
  const { stops, crosses } = finder(pts, step, length, ys);
  return ys ? { pts, step, length, stops, crosses, ys } : { pts, step, length, stops, crosses };
}

export function samplePath(path: Path, s: number) {
  const L = path.length;
  const ss = ((s % L) + L) % L;
  const N = path.pts.length;
  const fi = ss / path.step;
  const i = Math.floor(fi) % N;
  const f = fi - Math.floor(fi);
  const a = path.pts[i]!;
  const b = path.pts[(i + 1) % N]!;
  const c = path.pts[(i + 4) % N]!;
  const ys = path.ys;
  const y = ys ? ys[i]! + (ys[(i + 1) % N]! - ys[i]!) * f : 0;
  // slope over ±2 points (positive = uphill), for the body pitch
  const grade = ys ? (ys[(i + 2) % N]! - ys[(i - 2 + N) % N]!) / (4 * path.step) : 0;
  return {
    x: a.x + (b.x - a.x) * f,
    z: a.z + (b.z - a.z) * f,
    y,
    grade,
    yaw: Math.atan2(c.x - a.x, c.z - a.z),
  };
}

function arcPts(fromDeg: number, toDeg: number): Vec2[] {
  const out: Vec2[] = [];
  for (let d = fromDeg; d <= toDeg + 0.01; d += 15) {
    const r = (d * Math.PI) / 180;
    out.push({ x: R_LANE * Math.cos(r), z: -R_LANE * Math.sin(r) });
  }
  return out;
}

export function buildLoops(): Path[] {
  const p = (x: number, z: number) => ({ x, z });
  const loopA = buildPath([p(118, -2), p(17, -2), ...arcPts(0, 90), p(2, -17), p(2, -118), p(118, -118)]);
  const perimCW = buildPath([p(-118, -118), p(118, -118), p(118, 118), p(-118, 118)]);
  const perimCCW = buildPath([p(122, -122), p(-122, -122), p(-122, 122), p(122, 122)]);
  return [loopA, perimCW, perimCCW];
}

// ---------- AI vehicles ----------
export type VehicleKind = "car" | "van" | "bus" | "moto";

/** Footprint and temperament per vehicle type: half length / half width (m), acceleration scale. */
export const VEHICLE: Record<VehicleKind, { half: number; width: number; accel: number }> = {
  car: { half: 2.1, width: 0.9, accel: 1 },
  van: { half: 2.2, width: 0.95, accel: 0.85 },
  bus: { half: 6, width: 1.27, accel: 0.55 },
  moto: { half: 1.05, width: 0.4, accel: 1.45 },
};

export interface AICar {
  id: number;
  path: Path;
  s: number;
  speed: number;
  x: number;
  z: number;
  /** Road surface height (bridges, tunnels, ramps). */
  y: number;
  /** Slope along the direction of travel (positive uphill). */
  grade: number;
  yaw: number;
  vx: number;
  vz: number;
  color: string;
  pref: number; // fraction of the speed limit this driver likes
  braking: boolean;
  /** Seconds spent held by another car's right of way (deadlock breaker). */
  waitT: number;
  /** While > 0 the driver creeps through a deadlocked queue (never ignores the player). */
  ignoreConflicts: number;
  /** Vehicle type: body drawn, footprint for collisions and gaps, acceleration. */
  kind: VehicleKind;
  /** STOP sign handling: seconds stopped at the line, and the sign already obeyed. */
  signWait: number;
  signDone: number;
  /** Buses: seconds halted at a bus stop, and the stop already served. */
  busWait: number;
  busDone: number;
  /** Lane change: current offset to the left of the path (m), goal offset, seconds in the overtaking lane. */
  lat: number;
  latGoal: number;
  laneT: number;
}

/** Another road user an AI driver looks at. The player has no yaw: always treated as an obstacle. */
export interface RoadUser {
  x: number;
  z: number;
  yaw?: number;
  /** Height; users more than 3 m above / below are on another level and ignored. */
  y?: number;
  /** Half length (default: a car). */
  half?: number;
  /** The AI car this entry stands for (skipped when that car looks at the list). */
  ref?: AICar;
}

/** Map queries the AI needs (speed limit, whether a point is on a roundabout). */
export interface AIEnv {
  limitAt: (x: number, z: number, y?: number) => number;
  ringAt: (x: number, z: number, y?: number) => boolean;
  /** Free width (m) of a same-direction lane to the left, away from junctions; 0 = no overtaking lane. */
  passRoom?: (x: number, z: number, yaw: number, y?: number) => number;
}

export const circuitAIEnv: AIEnv = {
  limitAt: speedLimitAt,
  ringAt: (x, z) => Math.hypot(x, z) < R_OUT + 0.5,
};

export const AI = {
  ACCEL: 2.4,
  DECEL: 6,
  STOP_DECEL: 3.5,
  FOLLOW_GAP: 6.5,
  LOOK: 14,
  CORNER_SPEED: 5.5,
  /** Seconds held by a right-of-way conflict before the driver assumes it was waved through. */
  DEADLOCK_WAIT: 4,
  DEADLOCK_IGNORE: 2.5,
  SIGN_WAIT: 1.2,
  /** Seconds a bus stays at a stop (passengers getting on and off). */
  BUS_DWELL: 7,
  /** Vertical distance beyond which another road user is on a different level (bridge / tunnel). */
  LEVEL: 3,
  /** Lane-change tuning: lane width, sideways speed (m/s), minimum seconds before moving back right. */
  LANE: 3.9,
  LAT_SPEED: 1.3,
  LANE_HOLD: 4,
};

/** Puts an AI vehicle at distance s along its path, shifted `lat` metres to the left (lane change). */
function placeAI(car: AICar, latVel = 0) {
  const p = samplePath(car.path, car.s);
  car.x = p.x + Math.cos(p.yaw) * car.lat;
  car.z = p.z - Math.sin(p.yaw) * car.lat;
  car.y = p.y;
  car.grade = p.grade;
  car.yaw = p.yaw + Math.atan2(latVel, Math.max(car.speed, 2));
}

function stopCurve(ds: number) {
  return ds < 0.6 ? 0 : Math.sqrt(2 * AI.STOP_DECEL * (ds - 0.6));
}

export function makeAI(id: number, path: Path, s: number, color: string, pref: number, kind: VehicleKind = "car"): AICar {
  const p = samplePath(path, s);
  return {
    id, path, s, speed: 0, x: p.x, z: p.z, y: p.y, grade: p.grade, yaw: p.yaw, vx: 0, vz: 0, color, pref, braking: false,
    waitT: 0, ignoreConflicts: 0, signWait: 0, signDone: -1, kind, busWait: 0, busDone: -1, lat: 0, latGoal: 0, laneT: 0,
  };
}

/** Pull apart AI vehicles that ended up nose-to-tail overlapping in the same lane (dense merges):
 * the trailing one drops back along its own path and matches the leader's speed. */
export function separateAI(cars: AICar[]) {
  const cell = new Map<number, AICar[]>();
  const key = (x: number, z: number) => Math.floor(x / 10) * 100003 + Math.floor(z / 10);
  for (const c of cars) {
    const k = key(c.x, c.z);
    const list = cell.get(k);
    if (list) list.push(c);
    else cell.set(k, [c]);
  }
  for (const a of cars) {
    const cx = Math.floor(a.x / 10), cz = Math.floor(a.z / 10);
    for (let ix = -1; ix <= 1; ix++) for (let iz = -1; iz <= 1; iz++) {
      for (const b of cell.get((cx + ix) * 100003 + cz + iz) ?? []) {
        if (b === a || Math.abs(b.y - a.y) > AI.LEVEL || Math.cos(b.yaw - a.yaw) < 0.7) continue;
        const dx = b.x - a.x, dz = b.z - a.z;
        const f = dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw); // b ahead of a
        const lat = -dx * Math.cos(a.yaw) + dz * Math.sin(a.yaw);
        const need = VEHICLE[a.kind].half + VEHICLE[b.kind].half + 0.6;
        if (Math.abs(lat) > 1.6 || f < 0 || f >= need) continue;
        if (f === 0 && a.id < b.id) continue; // exact tie: the higher id drops back
        a.s = (a.s - (need - f) + a.path.length) % a.path.length;
        a.speed = Math.min(a.speed, b.speed);
        placeAI(a);
      }
    }
  }
}

export function stepAI(car: AICar, others: RoadUser[], peds: Ped[], t: number, dt: number, env: AIEnv = circuitAIEnv) {
  const L = car.path.length;
  const me = VEHICLE[car.kind];
  const myLimit = env.limitAt(car.x, car.z, car.y);
  let target = (myLimit / 3.6) * car.pref;
  const ahead = samplePath(car.path, car.s + 9);
  const dyaw = Math.abs(Math.atan2(Math.sin(ahead.yaw - car.yaw), Math.cos(ahead.yaw - car.yaw)));
  if (dyaw > 0.25) target = Math.min(target, car.kind === "bus" ? AI.CORNER_SPEED * 0.75 : AI.CORNER_SPEED);

  for (const st of car.path.stops) {
    const ds = (st.s - car.s + L) % L;
    if (ds > 32) {
      if (car.signDone === st.s) car.signDone = -1;
      continue;
    }
    if (st.j) {
      const state = lightState(st.j, st.group, t);
      if (state === "green") continue;
      if (state === "amber" && ds < 6) continue;
      target = Math.min(target, stopCurve(ds));
    } else {
      // STOP sign: come to a full stop at the line, wait, then go
      if (car.signDone === st.s) continue;
      if (ds < 2.5 && car.speed < 0.3) {
        car.signWait += dt;
        if (car.signWait > AI.SIGN_WAIT) {
          car.signDone = st.s;
          car.signWait = 0;
          continue;
        }
      }
      target = Math.min(target, stopCurve(ds));
    }
  }
  if (car.kind === "bus") {
    for (const bs of car.path.busStops ?? []) {
      const ds = (bs - car.s + L) % L;
      if (ds > 40) {
        if (car.busDone === bs) car.busDone = -1;
        continue;
      }
      if (car.busDone === bs) continue;
      if (ds < 2.5 && car.speed < 0.3) {
        car.busWait += dt;
        if (car.busWait > AI.BUS_DWELL) {
          car.busDone = bs;
          car.busWait = 0;
          continue;
        }
      }
      target = Math.min(target, stopCurve(ds));
    }
  }
  for (const cr of car.path.crosses) {
    const ds = (cr.s - car.s + L) % L;
    if (ds > 25) continue;
    if (peds.some((p) => p.crossingIdx === cr.idx && pedNearRoad(p))) target = Math.min(target, stopCurve(ds));
  }

  const sy = Math.sin(car.yaw);
  const cy = Math.cos(car.yaw);
  const meRing = env.ringAt(car.x, car.z, car.y);
  car.ignoreConflicts = Math.max(0, car.ignoreConflicts - dt);
  let conflict = false;
  const freeTarget = target;
  let laneBlocked = false; // a slower vehicle ahead in our own lane holds us back
  // long vehicles look further and keep a gap measured bumper to bumper
  const look = AI.LOOK + me.half - 2.1 + 4;
  for (const o of others) {
    if (o.ref === car || Math.abs(o.x - car.x) > 30 || Math.abs(o.z - car.z) > 30) continue;
    if (Math.abs((o.y ?? 0) - car.y) > AI.LEVEL) continue; // on a bridge above / in a tunnel below
    const dx = o.x - car.x;
    const dz = o.z - car.z;
    const f = dx * sy + dz * cy; // distance ahead
    if (f <= 0 || f > look) continue;
    const lat = -dx * cy + dz * sy; // > 0: the other is on our right
    const isPlayer = o.yaw === undefined;
    const hd = isPlayer ? 1 : Math.cos(o.yaw! - car.yaw); // 1 same heading, -1 oncoming
    const extra = me.half + (o.half ?? 2.1) - 4.2;
    // two AI cars merging onto the same lane can end up nose to tail-overlapping: the lower id drives
    // on so they separate (otherwise each would wait for the other forever)
    if (!isPlayer && o.ref && f < 3 && Math.abs(lat) < 2 && hd > 0.5 && car.id < o.ref.id) {
      // only when truly side by side (each sees the other ahead); a car really behind waits instead,
      // otherwise both drive on locked together, drawn through each other
      const back = dx * Math.sin(o.yaw!) + dz * Math.cos(o.yaw!);
      if (back < 0.5) continue;
    }
    // the car in front in our own lane (or the player anywhere right ahead): keep the gap
    if (Math.abs(lat) < 2 && (isPlayer || hd > 0.5)) {
      // A dense merge can form a circular queue with no right-of-way conflict. After a few
      // seconds, let AI cars creep out of it too; the player is always respected.
      if (myLimit >= 80 && !isPlayer && car.ignoreConflicts > 0 && f > 6 + extra) {
        target = Math.min(target, 3); // creep, never drive into the car ahead
        continue;
      }
      const v = Math.max(0, (f - AI.FOLLOW_GAP - extra) * 0.9);
      if (v < freeTarget * 0.8 && f < 30) laneBlocked = true;
      if (v < target) {
        target = v;
        if (myLimit >= 80 && !isPlayer && f > 1.5) conflict = true;
      }
      continue;
    }
    // merging: another car just ahead, alongside, heading into our lane goes first (they would overlap)
    // (not around roundabouts: there, traffic on the ring has priority)
    if (!isPlayer && !meRing && hd > 0.5 && Math.abs(lat) < 3.6 && Math.abs(lat) >= 0.6 && f < 8 && !env.ringAt(o.x, o.z, o.y)) {
      const rel = Math.sin(o.yaw! - car.yaw);
      const converging = (lat > 0 && rel > 0.05) || (lat < 0 && rel < -0.05);
      // slip roads give way to the motorway / main road they join, whatever the position
      const oLimit = converging ? env.limitAt(o.x, o.z, o.y) : myLimit;
      if (converging && oLimit < myLimit) continue;
      if (converging && oLimit > myLimit && car.ignoreConflicts <= 0) {
        const v = Math.max(0, (f + 4 - extra) * 0.6);
        if (v < target) {
          target = v;
          conflict = true;
        }
        continue;
      }
      // side by side (both see the other about level): the higher id gives way; counts as a right-of-way
      // conflict, so the deadlock breaker still applies
      if (converging && car.ignoreConflicts <= 0 && (f > 2.5 || (o.ref && car.id > o.ref.id))) {
        const v = Math.max(0, (f - 3 - extra) * 0.8);
        if (v < target) {
          target = v;
          conflict = true;
        }
        continue;
      }
    }
    if (f > 10 + extra || Math.abs(lat) > 6) continue;
    if (isPlayer) {
      if (Math.abs(lat) < 3.9) target = Math.min(target, Math.max(0, (f - 4.5 - extra) * 0.8));
      continue;
    }
    if (hd < -0.6) continue; // oncoming traffic in the other lane
    if (car.ignoreConflicts > 0) continue;
    // right of way: traffic already on a roundabout first, then the faster road (motorway over its slip
    // roads), otherwise priority to the right
    const oRing = env.ringAt(o.x, o.z, o.y);
    // on the ring itself nobody yields sideways (only following the car ahead, handled above)
    if (oRing && meRing) continue;
    let yieldTo = oRing !== meRing ? oRing : lat > -1;
    if (oRing === meRing && myLimit >= 80) {
      const oLimit = env.limitAt(o.x, o.z, o.y);
      if (oLimit !== myLimit) yieldTo = oLimit > myLimit;
    }
    if (!yieldTo) continue;
    const v = Math.max(0, (f - 4.5 - extra) * 0.8);
    if (v < target) {
      target = v;
      conflict = true;
    }
  }
  if (conflict && car.speed < 0.3) {
    car.waitT += dt;
    if (car.waitT > AI.DEADLOCK_WAIT) {
      car.ignoreConflicts = AI.DEADLOCK_IGNORE;
      car.waitT = 0;
    }
  } else if (!conflict) car.waitT = 0;

  car.braking = target < car.speed - 0.3;
  if (car.speed < target) car.speed = Math.min(target, car.speed + AI.ACCEL * me.accel * dt);
  else car.speed = Math.max(target, car.speed - AI.DECEL * dt);
  car.s = (car.s + car.speed * dt) % L;
  const latVel = laneChange(car, others, laneBlocked, freeTarget, dt, env);
  placeAI(car, latVel);
  car.vx = Math.sin(car.yaw) * car.speed;
  car.vz = Math.cos(car.yaw) * car.speed;
}

/** Is the lane `goal` metres left of the path free from `back` m behind to `front` m ahead? */
function laneFree(car: AICar, others: RoadUser[], goal: number, back: number, front: number) {
  const sy = Math.sin(car.yaw), cy = Math.cos(car.yaw);
  const want = -(goal - car.lat); // lateral position of that lane centre (> 0 right), relative to us
  for (const o of others) {
    if (o.ref === car || Math.abs(o.x - car.x) > 40 || Math.abs(o.z - car.z) > 40) continue;
    if (Math.abs((o.y ?? 0) - car.y) > AI.LEVEL) continue;
    if (o.yaw !== undefined && Math.cos(o.yaw - car.yaw) < 0.5) continue; // oncoming / crossing
    const dx = o.x - car.x, dz = o.z - car.z;
    const f = dx * sy + dz * cy;
    const lat = -dx * cy + dz * sy;
    if (Math.abs(lat - want) < 2.2 && f > -back && f < front) return false;
  }
  return true;
}

/** Overtaking on wide roads: pull into the free lane on the left behind a slower vehicle, move back
 * right once the right lane is clear, and always before junctions / where the extra lane ends.
 * Returns the sideways speed (m/s, + = left). */
export function laneChange(car: AICar, others: RoadUser[], blocked: boolean, freeTarget: number, dt: number, env: AIEnv): number {
  const room = env.passRoom ? env.passRoom(car.x - Math.cos(car.yaw) * car.lat, car.z + Math.sin(car.yaw) * car.lat, car.yaw, car.y) : 0;
  if (room < 2.6) car.latGoal = 0;
  else if (car.latGoal === 0) {
    if (blocked && car.kind !== "bus" && freeTarget > 6 && car.lat < 0.3 && laneFree(car, others, Math.min(AI.LANE, room), 9, 22)) {
      car.latGoal = Math.min(AI.LANE, room);
      car.laneT = 0;
    }
  } else {
    car.laneT += dt;
    if (car.laneT > AI.LANE_HOLD && !blocked && laneFree(car, others, 0, 8, 16)) car.latGoal = 0;
  }
  const d = car.latGoal - car.lat;
  if (Math.abs(d) < 1e-3) return 0;
  const step = Math.sign(d) * Math.min(Math.abs(d), AI.LAT_SPEED * dt);
  car.lat += step;
  return dt > 0 ? step / dt : 0;
}

/** Collision circles along a vehicle (centre offset along its length, radius). */
export function vehicleCircles(kind: VehicleKind, x: number, z: number, yaw: number): { x: number; z: number; r: number }[] {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const offs = kind === "bus" ? [4.6, 1.55, -1.55, -4.6] : kind === "moto" ? [0.5, -0.5] : [1.15, -1.15];
  const r = kind === "bus" ? 1.3 : kind === "moto" ? 0.5 : 1.0;
  return offs.map((o) => ({ x: x + fx * o, z: z + fz * o, r }));
}

// ---------- Pedestrians ----------
export const PED_MARGIN = 2.2; // waiting point distance beyond the kerb
export const PED_HALF = RW + PED_MARGIN; // circuit roads
export const PED_SPEED = 1.3;

export interface Ped {
  crossingIdx: number;
  crossing: Crossing;
  side: 1 | -1;
  prog: number;
  state: "wait" | "cross";
  timer: number;
  x: number;
  z: number;
  yaw: number;
  walk: number;
  color: string;
}

const pedHalf = (p: Ped) => p.crossing.hw + PED_MARGIN;

export function pedCrossCoord(p: Ped) {
  const h = pedHalf(p);
  return p.state === "cross" ? p.side * h * (1 - 2 * p.prog) : p.side * h;
}

export function pedOnRoad(p: Ped) {
  return p.state === "cross" && Math.abs(pedCrossCoord(p)) < p.crossing.hw + 0.6;
}
function pedNearRoad(p: Ped) {
  return p.state === "cross" && Math.abs(pedCrossCoord(p)) < p.crossing.hw + 1.5;
}

export function placePed(p: Ped) {
  const c = p.crossing;
  const cross = pedCrossCoord(p);
  const lane = p.state === "cross" ? -p.side * 0.7 : 0.6;
  // n = across the road (crossingLocal's "cross" axis), t = along the road
  const nx = c.tz;
  const nz = -c.tx;
  p.x = c.x + nx * cross + c.tx * lane;
  p.z = c.z + nz * cross + c.tz * lane;
  const dir = -p.side; // walking towards decreasing cross * side
  p.yaw = Math.atan2(nx * dir, nz * dir);
}

export function makePed(crossing: Crossing, idx: number, color: string): Ped {
  const p: Ped = { crossingIdx: idx, crossing, side: idx % 2 ? 1 : -1, prog: 0, state: "wait", timer: 3 + idx * 2.5, x: 0, z: 0, yaw: 0, walk: 0, color };
  placePed(p);
  return p;
}

export function stepPed(p: Ped, player: Vec2, ais: Vec2[], rng: () => number, dt: number) {
  const c = p.crossing;
  if (p.state === "wait") {
    p.timer -= dt;
    if (p.timer <= 0) {
      const playerDist = Math.hypot(player.x - c.x, player.z - c.z);
      const aiNear = ais.some((a) => Math.hypot(a.x - c.x, a.z - c.z) < 11);
      if (playerDist > 24 && !aiNear) {
        p.state = "cross";
        p.prog = 0;
      } else p.timer = 1.5;
    }
  } else {
    p.prog += (PED_SPEED * dt) / (2 * pedHalf(p));
    p.walk += dt * 7;
    if (p.prog >= 1) {
      p.state = "wait";
      p.side = (p.side === 1 ? -1 : 1) as 1 | -1;
      p.prog = 0;
      p.timer = 7 + rng() * 10;
    }
  }
  placePed(p);
}
