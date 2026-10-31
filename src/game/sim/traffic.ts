// AI vehicles that follow fixed loops and pedestrians at zebra crossings.
import {
  CROSSINGS,
  CROSSING_HALF,
  JUNCTIONS,
  JH,
  RW,
  R_LANE,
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
  j: Junction;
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
}

const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);

export function filletPolyline(pts: Vec2[], rad: number): Vec2[] {
  const n = pts.length;
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const P = pts[i]!;
    const A = pts[(i - 1 + n) % n]!;
    const B = pts[(i + 1) % n]!;
    const la = dist(A, P);
    const lb = dist(B, P);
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

export function buildPath(raw: Vec2[], rad = 7): Path {
  const { pts, step, length } = resampleClosed(filletPolyline(raw, rad), 1);
  const N = pts.length;
  const stops: PathStop[] = [];
  const crosses: PathCross[] = [];
  const inLight = (p: Vec2) =>
    JUNCTIONS.find((j) => j.type === "light" && Math.abs(p.x - j.x) < JH + 1 && Math.abs(p.z - j.z) < JH + 1);
  const inCross = (p: Vec2) =>
    CROSSINGS.findIndex((c) => {
      const l = crossingLocal(c, p.x, p.z);
      return Math.abs(l.along) < CROSSING_HALF + 0.5 && Math.abs(l.cross) < RW;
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
  return { pts, step, length, stops, crosses };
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
  return {
    x: a.x + (b.x - a.x) * f,
    z: a.z + (b.z - a.z) * f,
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

// ---------- AI cars ----------
export interface AICar {
  id: number;
  path: Path;
  s: number;
  speed: number;
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  color: string;
  pref: number; // fraction of the speed limit this driver likes
  braking: boolean;
}

export const AI = { ACCEL: 2.4, DECEL: 6, STOP_DECEL: 3.5, FOLLOW_GAP: 6.5, LOOK: 14, CORNER_SPEED: 5.5 };

function stopCurve(ds: number) {
  return ds < 0.6 ? 0 : Math.sqrt(2 * AI.STOP_DECEL * (ds - 0.6));
}

export function makeAI(id: number, path: Path, s: number, color: string, pref: number): AICar {
  const p = samplePath(path, s);
  return { id, path, s, speed: 0, x: p.x, z: p.z, yaw: p.yaw, vx: 0, vz: 0, color, pref, braking: false };
}

export function stepAI(car: AICar, others: Vec2[], peds: Ped[], t: number, dt: number) {
  const L = car.path.length;
  let target = (speedLimitAt(car.x, car.z) / 3.6) * car.pref;
  const ahead = samplePath(car.path, car.s + 9);
  let dyaw = Math.abs(Math.atan2(Math.sin(ahead.yaw - car.yaw), Math.cos(ahead.yaw - car.yaw)));
  if (dyaw > 0.25) target = Math.min(target, AI.CORNER_SPEED);

  for (const st of car.path.stops) {
    const ds = (st.s - car.s + L) % L;
    if (ds > 32) continue;
    const state = lightState(st.j, st.group, t);
    if (state === "green") continue;
    if (state === "amber" && ds < 6) continue;
    target = Math.min(target, stopCurve(ds));
  }
  for (const cr of car.path.crosses) {
    const ds = (cr.s - car.s + L) % L;
    if (ds > 25) continue;
    if (peds.some((p) => p.crossingIdx === cr.idx && pedNearRoad(p))) target = Math.min(target, stopCurve(ds));
  }
  const sy = Math.sin(car.yaw);
  const cy = Math.cos(car.yaw);
  for (const o of others) {
    const dx = o.x - car.x;
    const dz = o.z - car.z;
    const f = dx * sy + dz * cy;
    const lat = -dx * cy + dz * sy;
    if (f > 0 && f < AI.LOOK && Math.abs(lat) < 2.4) target = Math.min(target, Math.max(0, (f - AI.FOLLOW_GAP) * 0.9));
    else if (f > 0 && f < 9 && Math.abs(lat) < 6) target = Math.min(target, Math.max(0, (f - 4.5) * 0.8));
  }
  car.braking = target < car.speed - 0.3;
  if (car.speed < target) car.speed = Math.min(target, car.speed + AI.ACCEL * dt);
  else car.speed = Math.max(target, car.speed - AI.DECEL * dt);
  car.s = (car.s + car.speed * dt) % L;
  const p = samplePath(car.path, car.s);
  car.x = p.x;
  car.z = p.z;
  car.yaw = p.yaw;
  car.vx = Math.sin(p.yaw) * car.speed;
  car.vz = Math.cos(p.yaw) * car.speed;
  dyaw = 0;
}

// ---------- Pedestrians ----------
export const PED_HALF = RW + 2.2; // waiting point distance from road center
export const PED_SPEED = 1.3;

export interface Ped {
  crossingIdx: number;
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

export function pedCrossCoord(p: Ped) {
  return p.state === "cross" ? p.side * PED_HALF * (1 - 2 * p.prog) : p.side * PED_HALF;
}

export function pedOnRoad(p: Ped) {
  return p.state === "cross" && Math.abs(pedCrossCoord(p)) < RW + 0.6;
}
function pedNearRoad(p: Ped) {
  return p.state === "cross" && Math.abs(pedCrossCoord(p)) < RW + 1.5;
}

export function placePed(p: Ped) {
  const c: Crossing = CROSSINGS[p.crossingIdx]!;
  const cross = pedCrossCoord(p);
  const lane = p.state === "cross" ? -p.side * 0.7 : 0.6;
  const dirSign = -p.side; // walking direction along cross axis
  if (c.road.axis === "v") {
    p.x = c.x + cross;
    p.z = c.z + lane;
    p.yaw = dirSign > 0 ? Math.PI / 2 : -Math.PI / 2;
  } else {
    p.x = c.x + lane;
    p.z = c.z + cross;
    p.yaw = dirSign > 0 ? 0 : Math.PI;
  }
}

export function stepPed(p: Ped, player: Vec2, ais: Vec2[], rng: () => number, dt: number) {
  const c = CROSSINGS[p.crossingIdx]!;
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
    p.prog += (PED_SPEED * dt) / (2 * PED_HALF);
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
