// Scheduled commuter trains on the real railway polylines (pure TypeScript).
// Trains enter from outside a mapped way, cross it at a steady speed and leave before recycling.
import type { RoadNetwork } from "./maps/network";
import type { Vec2 } from "./world";

export const TRAIN = {
  MIN_LINE_LENGTH: 500,
  MAX_TRAINS: 6,
  CAR_GAP: 20.5,
  CAR_HALF_LENGTH: 9,
  CAR_HALF_WIDTH: 1.45,
  END_MARGIN: 60,
};

export interface RailPath {
  pts: Vec2[];
  hs: number[];
  cum: number[];
  length: number;
}

export interface TrainState {
  id: number;
  path: RailPath;
  /** Position of the front carriage's centre along the line, in metres. */
  s: number;
  speed: number;
  cars: number;
  livery: number;
}

export interface TrainPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  grade: number;
}

function pathOf(pts: Vec2[], hs: number[], reverse: boolean): RailPath {
  const p = reverse ? [...pts].reverse() : pts;
  const h = reverse ? [...hs].reverse() : hs;
  const cum = [0];
  for (let i = 1; i < p.length; i++) cum.push(cum[i - 1]! + Math.hypot(p[i]!.x - p[i - 1]!.x, p[i]!.z - p[i - 1]!.z));
  return { pts: p, hs: h, cum, length: cum[cum.length - 1] ?? 0 };
}

/** Long, at least partly open-air railway ways only; tiny OSM fragments cannot host a whole train. */
export function makeTrains(net: RoadNetwork | undefined): TrainState[] {
  if (!net) return [];
  const candidates = net.rails
    .map((line, index) => ({ line, index, path: pathOf(line.pts, line.hs, false) }))
    .filter(({ line, path }) => path.length >= TRAIN.MIN_LINE_LENGTH && !line.tunnel && line.hs.some((h) => h > -5.5))
    .sort((a, b) => b.path.length - a.path.length || a.index - b.index)
    .slice(0, TRAIN.MAX_TRAINS);
  return candidates.map(({ path }, i) => {
    const directed = pathOf(i % 2 ? [...path.pts].reverse() : path.pts, i % 2 ? [...path.hs].reverse() : path.hs, false);
    const cars = i % 3 === 0 ? 5 : 4;
    return {
      id: i + 1,
      path: directed,
      s: directed.length * (0.12 + ((i * 0.17) % 0.7)),
      speed: 18 + (i % 3) * 2,
      cars,
      livery: i % 2,
    };
  });
}

/** Constant-speed service; the reset happens beyond both ends, outside the visible carriages. */
export function stepTrains(trains: TrainState[], dt: number) {
  for (const train of trains) {
    train.s += train.speed * dt;
    const resetAt = train.path.length + train.cars * TRAIN.CAR_GAP + TRAIN.END_MARGIN;
    if (train.s > resetAt) train.s = -train.cars * TRAIN.CAR_GAP - TRAIN.END_MARGIN;
  }
}

/** Position of one carriage centre, or null while it is beyond an end of the mapped way. */
export function sampleTrain(path: RailPath, s: number): TrainPose | null {
  if (s < 0 || s > path.length || path.pts.length < 2) return null;
  let lo = 0;
  let hi = path.cum.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (path.cum[mid]! <= s) lo = mid;
    else hi = mid;
  }
  const a = path.pts[lo]!;
  const b = path.pts[lo + 1]!;
  const span = path.cum[lo + 1]! - path.cum[lo]! || 1;
  const f = Math.max(0, Math.min(1, (s - path.cum[lo]!) / span));
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const ha = path.hs[lo]!;
  const hb = path.hs[lo + 1]!;
  return {
    x: a.x + dx * f,
    y: ha + (hb - ha) * f,
    z: a.z + dz * f,
    yaw: Math.atan2(dx, dz),
    grade: (hb - ha) / span,
  };
}
