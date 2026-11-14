// Pedestrians strolling along the pavements of a real road network (pure TypeScript).
// They walk beside the kerb, turn at junctions, turn back at walls, and wait at the kerb
// before stepping across a carriageway when a vehicle is close.
import type { RoadNetwork, Seg } from "./maps/network";
import type { Vec2 } from "./world";

export interface Walker {
  seg: number;
  u: number; // metres along the segment from its start
  dir: 1 | -1; // walking towards the segment end (1) or start (-1)
  side: 1 | -1; // right (1) or left (-1) of the segment's a→b direction
  speed: number;
  x: number;
  z: number;
  yaw: number;
  walk: number; // leg animation phase
  waiting: number;
  color: string;
  /** Crossing the street outside a zebra: metres walked across (0 = on the pavement). */
  cross?: number;
}

/** Pedestrians who cross mid-block on quiet streets (rate per second per walker; only with no vehicle within CLEAR m). */
export const JAYWALK = { RATE: 0.006, CLEAR: 40, MAX_HW: 5, KINDS: ["residential", "living_street", "unclassified", "tertiary", "service"] };

export const WALKER = { OFFSET: 1.5, LOOK: 1.2, WAIT_RADIUS: 16, VIEW_RADIUS: 220 };
const COLORS = ["#c0392b", "#2e86c1", "#f1c40f", "#8e44ad", "#16a085", "#d35400", "#7f8c8d", "#e84393", "#2d3436", "#00a3a3"];

function walkable(s: Seg) {
  const k = s.road.kind;
  return !k.startsWith("motorway") && !k.startsWith("trunk") && !s.road.roundabout && s.len > 4;
}

function place(w: Walker, net: RoadNetwork) {
  const s = net.segs[w.seg]!;
  const off = s.road.hw + WALKER.OFFSET;
  w.x = s.ax + s.tx * w.u - s.tz * off * w.side;
  w.z = s.az + s.tz * w.u + s.tx * off * w.side;
  w.yaw = Math.atan2(s.tx * w.dir, s.tz * w.dir);
}

/** Spreads `n` walkers over pavements within `radius` metres of `around` (deterministic for a given rng). */
export function makeWalkers(net: RoadNetwork, rng: () => number, n: number, around: Vec2, radius = 700): Walker[] {
  const pool: number[] = [];
  net.segs.forEach((s, i) => {
    if (!walkable(s)) return;
    if (Math.hypot((s.ax + s.bx) / 2 - around.x, (s.az + s.bz) / 2 - around.z) > radius) return;
    pool.push(i);
  });
  const out: Walker[] = [];
  for (let tries = 0; out.length < n && tries < n * 10 && pool.length; tries++) {
    const seg = pool[Math.floor(rng() * pool.length)]!;
    const s = net.segs[seg]!;
    const w: Walker = {
      seg, u: rng() * s.len, dir: rng() < 0.5 ? 1 : -1, side: rng() < 0.5 ? 1 : -1, speed: 1.05 + rng() * 0.5,
      x: 0, z: 0, yaw: 0, walk: rng() * 6, waiting: 0, color: COLORS[Math.floor(rng() * COLORS.length)]!,
    };
    place(w, net);
    // only on real pavement, clear of buildings and not on another carriageway
    if (net.surfaceAt(w.x, w.z) === "road" || net.pushOut(w.x, w.z, 0.4)) continue;
    out.push(w);
  }
  return out;
}

/** Next segment at a node (prefer continuing straight on), or null at a dead end. */
function nextSeg(net: RoadNetwork, w: Walker, rng: () => number): { seg: number; atStart: boolean } | null {
  const s = net.segs[w.seg]!;
  const node = w.dir > 0 ? s.bi : s.ai;
  const heading = { x: s.tx * w.dir, z: s.tz * w.dir };
  const opts: { seg: number; atStart: boolean; score: number }[] = [];
  net.segs.forEach((o, i) => {
    if (i === w.seg || !walkable(o)) return;
    if (o.ai === node) opts.push({ seg: i, atStart: true, score: o.tx * heading.x + o.tz * heading.z });
    else if (o.bi === node) opts.push({ seg: i, atStart: false, score: -(o.tx * heading.x + o.tz * heading.z) });
  });
  if (!opts.length) return null;
  opts.sort((a, b) => b.score - a.score);
  const pick = rng() < 0.6 ? opts[0]! : opts[Math.floor(rng() * opts.length)]!;
  return pick;
}

function placeCrossing(w: Walker, net: RoadNetwork) {
  const s = net.segs[w.seg]!;
  const off = s.road.hw + WALKER.OFFSET;
  const lat = (off - w.cross!) * w.side; // from +off on our side to -off on the other
  w.x = s.ax + s.tx * w.u - s.tz * lat;
  w.z = s.az + s.tz * w.u + s.tx * lat;
  w.yaw = Math.atan2(s.tz * w.side, -s.tx * w.side);
}

/** Is this walker on the carriageway outside a zebra crossing? */
export const isJaywalking = (w: Walker) => (w.cross ?? 0) > 0;

export function stepWalker(w: Walker, net: RoadNetwork, vehicles: Vec2[], rng: () => number, dt: number) {
  const s = net.segs[w.seg]!;
  if (isJaywalking(w)) {
    const width = 2 * (s.road.hw + WALKER.OFFSET);
    w.cross! += w.speed * 1.25 * dt; // they hurry across
    w.walk += dt * 8 * w.speed;
    if (w.cross! >= width) {
      w.cross = 0;
      w.side = (w.side === 1 ? -1 : 1) as 1 | -1;
      place(w, net);
    } else placeCrossing(w, net);
    return;
  }
  if (
    s.road.hw <= JAYWALK.MAX_HW && JAYWALK.KINDS.includes(s.road.kind) && w.u > 10 && w.u < s.len - 10 &&
    rng() < JAYWALK.RATE * dt && !vehicles.some((v) => Math.hypot(v.x - w.x, v.z - w.z) < JAYWALK.CLEAR)
  ) {
    w.cross = 0.01;
    placeCrossing(w, net);
    return;
  }
  const prev = { x: w.x, z: w.z };
  // look ahead: wait at the kerb when about to step onto a carriageway with a vehicle close
  const ax = w.x + Math.sin(w.yaw) * WALKER.LOOK;
  const az = w.z + Math.cos(w.yaw) * WALKER.LOOK;
  const onRoad = net.surfaceAt(w.x, w.z) === "road";
  if (!onRoad && net.surfaceAt(ax, az) === "road" && vehicles.some((v) => Math.hypot(v.x - ax, v.z - az) < WALKER.WAIT_RADIUS)) {
    w.waiting += dt;
    return;
  }
  w.waiting = 0;
  w.u += w.speed * dt * w.dir;
  w.walk += dt * 6.5 * w.speed;
  if (w.u < 0 || w.u > s.len) {
    const nx = nextSeg(net, w, rng);
    if (!nx) {
      w.dir = (w.dir === 1 ? -1 : 1) as 1 | -1;
      w.u = Math.max(0, Math.min(s.len, w.u));
    } else {
      const o = net.segs[nx.seg]!;
      // keep walking on the same side of the street relative to the walking direction
      const sideWorld = { x: -s.tz * w.side, z: s.tx * w.side };
      w.seg = nx.seg;
      w.dir = nx.atStart ? 1 : -1;
      w.u = nx.atStart ? 0 : o.len;
      const right = { x: -o.tz, z: o.tx };
      w.side = right.x * sideWorld.x + right.z * sideWorld.z >= 0 ? 1 : -1;
    }
  }
  place(w, net);
  // walls (building footprints) in the way: turn around
  if (net.pushOut(w.x, w.z, 0.35)) {
    w.x = prev.x;
    w.z = prev.z;
    w.dir = (w.dir === 1 ? -1 : 1) as 1 | -1;
    w.yaw += Math.PI;
  }
}
