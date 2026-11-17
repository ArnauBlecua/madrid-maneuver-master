// Road network built from real OpenStreetMap geometry (pure TypeScript: no React / three).
// Conventions match world.ts: X east, Z south, forward = (sin yaw, cos yaw), right = (-cos yaw, sin yaw).
// Heights: Y up. Bridges / tunnels come from OSM layer tags (see elevation.ts); queries take an optional
// level `y` so a car on a bridge never reads the street underneath (and vice versa).
import { mulberry32, type AABB, type Crossing, type Junction, type LightGroup, type Surface, type Vec2 } from "../world";
import { buildPath, type Path, type PathCross, type PathStop, type StopFinder } from "../traffic";
import { CROSSING_HALF } from "../world";
import { ELEV, propagateHeights, segmentsCross, type GraphEdge } from "./elevation";

export interface RawRoad {
  n: string; // name
  h: string; // OSM highway class
  o: number; // 1 oneway along node order, -1 against, 0 two-way
  l: number | null; // lanes tag
  s: number | null; // maxspeed tag
  r: number; // 1 = roundabout
  y?: number; // OSM layer (bridges > 0, tunnels < 0)
  p: number[]; // node indices
}
export interface RawBuilding {
  p: number[]; // flat x,z,x,z...
  l: number | null; // floors above ground: OSM tag, else Spanish Catastro
  k: string;
  n: string;
  /** Catastro current use: r residential, i industrial, a agriculture, o office, c retail, p public. */
  u?: "r" | "i" | "a" | "o" | "c" | "p";
}
export interface RawMap {
  attribution: string;
  origin: { lat: number; lon: number };
  bounds: { x0: number; x1: number; z0: number; z1: number };
  nodes: number[][];
  roads: RawRoad[];
  peds: { n: string; p: number[] }[];
  signals: number[];
  stops: number[];
  giveways: number[];
  crossings: number[][]; // [node, 0 unmarked | 1 zebra | 2 signalled]
  buildings: RawBuilding[];
  parks: number[][];
}

/** Railways and bus stops (santcugat-extra.json, from extract_extra.py.txt). */
export interface RawExtra {
  rails: { p: number[]; t: number }[]; // flat x,z,...; t: 0 ground, 1 tunnel, 2 bridge
  busStops: [number, number, string][];
  /** Public open-air car parks: flat x,z outline and name. */
  carParks?: { p: number[]; n: string }[];
}

export interface NetRoad {
  id: number;
  name: string;
  kind: string;
  oneway: 0 | 1 | -1;
  lanes: number;
  hw: number; // half width (m), parking strips included
  limit: number; // km/h
  /** True when the limit comes from OSM; false = generic urban limit (simulated). */
  limitTagged: boolean;
  roundabout: boolean;
  nodes: number[];
  /** OSM layer (bridges > 0, tunnels < 0). */
  layer: number;
  /** Bridge lifted over a road / railway it really crosses. */
  bridge: boolean;
  /** Bridge tag over nothing we draw (streams): stays at ground level, parapets only. */
  flatBridge: boolean;
  tunnel: boolean;
  /** Width of the parking strip on each side (0 = no street parking). */
  park: number;
}
export interface Seg {
  road: NetRoad;
  ai: number;
  bi: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  tx: number;
  tz: number;
  len: number;
  /** Road surface height at a and b. */
  ha: number;
  hb: number;
}
export interface StopLine {
  x: number;
  z: number;
  y: number;
  tx: number; // direction of travel that must stop
  tz: number;
  hw: number;
  junction: Junction | null; // null = STOP sign
  group: LightGroup;
  name: string;
}
export interface NetJunction {
  node: number;
  x: number;
  z: number;
  y: number;
  r: number;
  roundabout: boolean;
  name: string;
  /** Roundabout entries / exits: radius of the flared mouth around the node that is carriageway (0 elsewhere). */
  flare: number;
}
export interface Edge {
  id: number;
  from: number;
  to: number;
  road: NetRoad;
  pts: Vec2[]; // lane line (offset to the right side)
  len: number;
  rev: number; // opposite-direction edge on the same piece, or -1
}
export interface SignSpot {
  kind: "stop" | "yield";
  x: number;
  z: number;
  y: number;
  rotY: number;
}
export interface LightPostSpot {
  junction: Junction;
  group: LightGroup;
  x: number;
  z: number;
  y: number;
  rotY: number;
}
export interface RailLine {
  pts: Vec2[];
  hs: number[];
  tunnel: boolean;
  bridge: boolean;
}
interface RailSeg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  tx: number;
  tz: number;
  len: number;
  ha: number;
  hb: number;
  tunnel: boolean;
}
/** Ballast / safety-fence corridor: cars may cross it on a road, never drive along it. */
export const RAILWAY = { HALF_WIDTH: 2.25, FENCE_OFFSET: 2.2, FENCE_HEIGHT: 1.15 };
export interface BusStop {
  x: number;
  z: number;
  rotY: number; // shelter front faces the road
  name: string;
  /** Point on the carriageway beside the stop (buses halt when their path passes it). */
  roadX: number;
  roadZ: number;
}
export interface ParkedCar {
  x: number;
  z: number;
  yaw: number;
  color: string;
  van: boolean;
  /** Set for cars in a car-park bay (absent: kerbside parking strip). */
  bay?: Bay;
}
/** Perpendicular parking bay in a car park; `yaw` points from the aisle into the bay. */
export interface Bay {
  x: number;
  z: number;
  yaw: number;
  lot: number;
  row: number;
  /** Position along the row (neighbouring bays differ by 1). */
  k: number;
}
export interface CarPark {
  id: number;
  name: string;
  pts: Vec2[];
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  bays: Bay[];
}
/** Bay size (m): half width across, half depth. */
export const BAY = { HW: 1.25, HL: 2.5, AISLE: 6.5 };

export function pointInPolygon(pts: Vec2[], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!, b = pts[j]!;
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) c = !c;
  }
  return c;
}

export const NET = {
  CELL: 16,
  SIDEWALK: 3,
  LANE_W: 1.95, // half-width per lane
  EDGE_MARGIN: 0.6,
  LINE_BACK: 7, // stop line distance before a signalled junction node
  CORNER_INSET: 0.5, // junction disc radius = junction radius - inset (rounded kerbs)
  PARK_W: 2.2, // street parking strip beside the kerb
  PARK_PITCH: 5.4, // metres per parked car
};

const PARKED_COLORS = ["#d9d9d6", "#2b2b2b", "#8e9399", "#1f3f73", "#9a1f24", "#f0efe9", "#55606b", "#6b4b2f", "#2e5c3f", "#b8b2a2", "#3d3f44", "#c4c7cc"];

/** Minimal binary min-heap of [priority, value] pairs (Dijkstra open set). */
export class MinHeap {
  private a: [number, number][] = [];
  get size() {
    return this.a.length;
  }
  push(p: number, v: number) {
    const a = this.a;
    a.push([p, v]);
    let i = a.length - 1;
    while (i > 0) {
      const j = (i - 1) >> 1;
      if (a[j]![0] <= a[i]![0]) break;
      [a[i], a[j]] = [a[j]!, a[i]!];
      i = j;
    }
  }
  pop(): [number, number] {
    const a = this.a;
    const top = a[0]!;
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l]![0] < a[m]![0]) m = l;
        if (r < a.length && a[r]![0] < a[m]![0]) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m]!, a[i]!];
        i = m;
      }
    }
    return top;
  }
}

const hashKey = (cx: number, cz: number) => (cx + 2048) * 4096 + (cz + 2048);

class SpatialHash<T> {
  cells = new Map<number, T[]>();
  constructor(readonly cell: number) {}
  insert(item: T, x0: number, z0: number, x1: number, z1: number) {
    const c = this.cell;
    for (let cx = Math.floor(x0 / c); cx <= Math.floor(x1 / c); cx++)
      for (let cz = Math.floor(z0 / c); cz <= Math.floor(z1 / c); cz++) {
        const k = hashKey(cx, cz);
        let a = this.cells.get(k);
        if (!a) this.cells.set(k, (a = []));
        a.push(item);
      }
  }
  at(x: number, z: number): T[] {
    return this.cells.get(hashKey(Math.floor(x / this.cell), Math.floor(z / this.cell))) ?? EMPTY;
  }
}
const EMPTY: never[] = [];

function hash01(i: number) {
  let h = (i + 1) * 2654435761;
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function segDist(s: { ax: number; az: number; tx: number; tz: number; len: number }, x: number, z: number) {
  const px = x - s.ax;
  const pz = z - s.az;
  const u = Math.max(0, Math.min(s.len, px * s.tx + pz * s.tz));
  const qx = s.ax + s.tx * u;
  const qz = s.az + s.tz * u;
  return { d: Math.hypot(x - qx, z - qz), u, lat: px * -s.tz + pz * s.tx };
}

/** Offset a polyline to its right by `off` metres (mitred, clamped). */
export function offsetPolyline(pts: Vec2[], off: number): Vec2[] {
  if (off === 0) return pts.map((p) => ({ ...p }));
  const n = pts.length;
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(n - 1, i + 1)]!;
    const p = pts[i]!;
    // per-side normals
    const r1 = rightOf(i > 0 ? a : p, i > 0 ? p : b);
    const r2 = rightOf(i < n - 1 ? p : a, i < n - 1 ? b : p);
    let rx = r1.x + r2.x;
    let rz = r1.z + r2.z;
    const l = Math.hypot(rx, rz) || 1;
    rx /= l;
    rz /= l;
    const cos = Math.max(0.5, rx * r1.x + rz * r1.z);
    out.push({ x: p.x + (rx * off) / cos, z: p.z + (rz * off) / cos });
  }
  return out;
}
function rightOf(a: Vec2, b: Vec2): Vec2 {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l = Math.hypot(dx, dz) || 1;
  return { x: -dz / l, z: dx / l };
}

export class RoadNetwork {
  readonly raw: RawMap;
  readonly nodes: Vec2[];
  readonly roads: NetRoad[];
  readonly segs: Seg[] = [];
  readonly degree: number[];
  /** Road surface height of every node (m, ground = 0). */
  nodeH: Float32Array = new Float32Array(0);
  readonly junctions: NetJunction[] = [];
  readonly junctionOf = new Map<number, NetJunction>();
  readonly stopLines: StopLine[] = [];
  readonly signalJunctions: Junction[] = [];
  readonly lightPosts: LightPostSpot[] = [];
  readonly signs: SignSpot[] = [];
  readonly zebras: Crossing[] = [];
  readonly pedCrossings: Crossing[] = [];
  readonly barriers: AABB[] = [];
  /** Street lamps (on the pavement, arm pointing over the road) and street trees along avenues. */
  readonly lamps: { x: number; z: number; rotY: number }[] = [];
  readonly streetTrees: Vec2[] = [];
  readonly rails: RailLine[] = [];
  readonly busStops: BusStop[] = [];
  /** Public open-air car parks (drivable surface) with their perpendicular bays. */
  readonly carParks: CarPark[] = [];
  readonly edges: Edge[] = [];
  outEdges: number[][] = [];
  readonly buildingEdges = new SpatialHash<{ ax: number; az: number; tx: number; tz: number; len: number; nx: number; nz: number }>(NET.CELL);
  readonly start: { x: number; z: number; yaw: number };
  private segHash = new SpatialHash<Seg>(NET.CELL);
  private railHash = new SpatialHash<RailSeg>(NET.CELL);
  private junctionHash = new SpatialHash<NetJunction>(NET.CELL);
  private lotHash = new SpatialHash<CarPark>(NET.CELL);
  /** Nodes of the largest strongly connected part of the network (every node reachable from every other). */
  scc = new Set<number>();
  /** Edge the player starts on (exam routes begin here). */
  startEdge = -1;
  private loopCache: Path[] | null = null;
  private parkedCache: ParkedCar[] | null = null;

  constructor(raw: RawMap, extra?: RawExtra) {
    this.raw = raw;
    this.nodes = raw.nodes.map((n) => ({ x: n[0]!, z: n[1]! }));
    this.roads = raw.roads.map((r, id) => {
      const oneway = (r.o === 1 ? 1 : r.o === -1 ? -1 : 0) as 0 | 1 | -1;
      const major = r.h.startsWith("primary") || r.h.startsWith("secondary") || r.h === "motorway" || r.h === "trunk";
      const lanes = Math.max(1, r.l ?? (oneway ? (major ? 2 : 1) : 2));
      let hw = lanes * NET.LANE_W + NET.EDGE_MARGIN;
      if (r.r) hw = Math.max(hw, 3.2);
      const perDir = oneway ? lanes : lanes / 2;
      const fast = r.h === "motorway" || r.h === "trunk";
      const link = r.h === "motorway_link" || r.h === "trunk_link";
      // generic limits: autopista/autovía 120, slip roads (simulated) 80, urban by lanes per direction
      const generic = fast ? 120 : link ? 80 : r.h === "living_street" ? 20 : perDir >= 2 ? 50 : 30;
      return {
        id, name: r.n, kind: r.h, oneway, lanes, hw,
        // implausible tags (e.g. maxspeed=2) are ignored
        limit: r.s != null && r.s >= 10 ? r.s : generic, limitTagged: r.s != null && r.s >= 10, roundabout: !!r.r, nodes: r.p,
        layer: r.y ?? 0, bridge: false, flatBridge: false, tunnel: false, park: 0,
      };
    });
    this.computeHeights(extra);
    this.buildBuildingEdges();
    this.fitWidthsToBuildings();
    this.addParking();
    this.degree = this.nodes.map(() => 0);
    for (const road of this.roads) {
      for (let i = 0; i < road.nodes.length - 1; i++) {
        const ai = road.nodes[i]!;
        const bi = road.nodes[i + 1]!;
        const a = this.nodes[ai]!;
        const b = this.nodes[bi]!;
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (len < 0.05) continue;
        const s: Seg = {
          road, ai, bi, ax: a.x, az: a.z, bx: b.x, bz: b.z, tx: (b.x - a.x) / len, tz: (b.z - a.z) / len, len,
          ha: this.nodeH[ai]!, hb: this.nodeH[bi]!,
        };
        this.segs.push(s);
        this.degree[ai]!++;
        this.degree[bi]!++;
        const m = road.hw + NET.SIDEWALK + 1;
        this.segHash.insert(s, Math.min(a.x, b.x) - m, Math.min(a.z, b.z) - m, Math.max(a.x, b.x) + m, Math.max(a.z, b.z) + m);
      }
    }
    this.buildJunctions();
    this.buildGraph();
    this.buildSignals();
    this.buildStopSigns();
    this.buildCrossings();
    this.buildBarriers();
    this.start = this.pickStart();
    this.buildBusStops(extra);
    this.buildStreetFurniture();
    this.buildCarParks(extra);
  }

  /** Height of a segment's road surface `u` metres from its start. */
  static segH(s: Seg, u: number) {
    return s.ha + (s.hb - s.ha) * (s.len > 0 ? u / s.len : 0);
  }

  /** True when no node of the road leaves ground level. */
  isFlat(road: NetRoad) {
    return road.nodes.every((n) => Math.abs(this.nodeH[n]!) < 0.05);
  }

  // ---------- heights (bridges, tunnels, ramps) ----------
  private computeHeights(extra?: RawExtra) {
    type S = { ax: number; az: number; bx: number; bz: number; road: number; a: number; b: number; layer: number };
    const CELL = 60;
    const grid = new Map<number, S[]>();
    const cellsOf = (ax: number, az: number, bx: number, bz: number, f: (k: number) => void) => {
      for (let cx = Math.floor(Math.min(ax, bx) / CELL); cx <= Math.floor(Math.max(ax, bx) / CELL); cx++)
        for (let cz = Math.floor(Math.min(az, bz) / CELL); cz <= Math.floor(Math.max(az, bz) / CELL); cz++) f(hashKey(cx, cz));
    };
    const add = (s: S) =>
      cellsOf(s.ax, s.az, s.bx, s.bz, (k) => {
        let a = grid.get(k);
        if (!a) grid.set(k, (a = []));
        a.push(s);
      });
    for (const r of this.roads)
      for (let i = 0; i < r.nodes.length - 1; i++) {
        const a = this.nodes[r.nodes[i]!]!;
        const b = this.nodes[r.nodes[i + 1]!]!;
        add({ ax: a.x, az: a.z, bx: b.x, bz: b.z, road: r.id, a: r.nodes[i]!, b: r.nodes[i + 1]!, layer: r.layer });
      }
    const railPts = (extra?.rails ?? []).map((w) => {
      const pts: Vec2[] = [];
      for (let i = 0; i < w.p.length; i += 2) pts.push({ x: w.p[i]!, z: w.p[i + 1]! });
      return pts;
    });
    railPts.forEach((pts, ri) => {
      if (extra!.rails[ri]!.t !== 0) return; // only railways at ground level are crossed over
      for (let i = 0; i < pts.length - 1; i++)
        add({ ax: pts[i]!.x, az: pts[i]!.z, bx: pts[i + 1]!.x, bz: pts[i + 1]!.z, road: -1, a: -1, b: -1, layer: 0 });
    });
    /** Does the polyline cross (in plan) a road or railway on a lower layer? */
    const crossesBelow = (pts: Vec2[], layer: number, self: number, roadsOnly = false) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const p = pts[i]!;
        const q = pts[i + 1]!;
        let hit = false;
        cellsOf(p.x, p.z, q.x, q.z, (k) => {
          if (hit) return;
          for (const s of grid.get(k) ?? []) {
            if (s.road === self && self >= 0) continue;
            if (roadsOnly && s.road < 0) continue;
            if (s.layer >= layer || s.layer < 0) continue;
            if (segmentsCross(p.x, p.z, q.x, q.z, s.ax, s.az, s.bx, s.bz)) {
              hit = true;
              return;
            }
          }
        });
        if (hit) return true;
      }
      return false;
    };
    const pins = new Map<number, number>();
    const pin = (n: number, h: number) => {
      const old = pins.get(n);
      if (old === undefined || Math.abs(h) > Math.abs(old)) pins.set(n, h);
    };
    const edges: GraphEdge[] = [];
    for (const r of this.roads) {
      const fast = this.isFast(r);
      const pts = r.nodes.map((n) => this.nodes[n]!);
      if (r.layer < 0) {
        r.tunnel = true;
        const d = (fast ? ELEV.TUNNEL_D : ELEV.TUNNEL_D_URBAN) * Math.min(2, -r.layer);
        for (const n of r.nodes) pin(n, -d);
      } else if (r.layer > 0) {
        if (crossesBelow(pts, r.layer, r.id)) {
          r.bridge = true;
          for (const n of r.nodes) pin(n, ELEV.BRIDGE_H * Math.min(2, r.layer));
        } else r.flatBridge = true;
      }
      for (let i = 0; i < pts.length - 1; i++) {
        const len = Math.hypot(pts[i + 1]!.x - pts[i]!.x, pts[i + 1]!.z - pts[i]!.z);
        edges.push({ a: r.nodes[i]!, b: r.nodes[i + 1]!, len, grade: fast ? ELEV.GRADE_FAST : ELEV.GRADE_URBAN });
      }
    }
    this.nodeH = propagateHeights(this.nodes.length, edges, pins);

    // railways: their own graph (ways joined at shared points), tunnels lowered, bridges over roads lifted
    if (!extra) return;
    const ids = new Map<string, number>();
    const idOf = (p: Vec2) => {
      const k = `${p.x.toFixed(1)},${p.z.toFixed(1)}`;
      let i = ids.get(k);
      if (i === undefined) ids.set(k, (i = ids.size));
      return i;
    };
    const rNodes = railPts.map((pts) => pts.map(idOf));
    const rPins = new Map<number, number>();
    const rEdges: GraphEdge[] = [];
    const bridges = extra.rails.map((w, ri) => w.t === 2 && crossesBelow(railPts[ri]!, 1, -1, true));
    railPts.forEach((pts, ri) => {
      const w = extra.rails[ri]!;
      const ns = rNodes[ri]!;
      if (w.t === 1) for (const n of ns) rPins.set(n, -ELEV.TUNNEL_D_URBAN);
      if (bridges[ri]) for (const n of ns) rPins.set(n, ELEV.BRIDGE_H);
      for (let i = 0; i < pts.length - 1; i++)
        rEdges.push({ a: ns[i]!, b: ns[i + 1]!, len: Math.hypot(pts[i + 1]!.x - pts[i]!.x, pts[i + 1]!.z - pts[i]!.z), grade: ELEV.GRADE_RAIL });
    });
    const rh = propagateHeights(ids.size, rEdges, rPins);
    railPts.forEach((pts, ri) => {
      const line = { pts, hs: rNodes[ri]!.map((n) => rh[n]!), tunnel: extra.rails[ri]!.t === 1, bridge: bridges[ri]! };
      this.rails.push(line);
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i]!;
        const b = pts[i + 1]!;
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (len < 0.01) continue;
        const seg: RailSeg = {
          ax: a.x, az: a.z, bx: b.x, bz: b.z,
          tx: (b.x - a.x) / len, tz: (b.z - a.z) / len, len,
          ha: line.hs[i]!, hb: line.hs[i + 1]!, tunnel: line.tunnel,
        };
        this.railHash.insert(seg, Math.min(a.x, b.x) - 5, Math.min(a.z, b.z) - 5, Math.max(a.x, b.x) + 5, Math.max(a.z, b.z) + 5);
      }
    });
  }

  /** Parking strips on both sides of wide-enough residential / local streets at ground level (simulated: OSM rarely maps street parking). */
  private addParking() {
    const kinds = new Set(["residential", "tertiary", "unclassified"]);
    for (const road of this.roads) {
      if (!kinds.has(road.kind) || road.roundabout || road.layer !== 0 || !this.isFlat(road)) continue;
      // a quarter of the streets without parking (yellow lines, loading zones, bus lanes...)
      if (hash01(road.id * 13 + 5) < 0.25) continue;
      const d: number[] = [];
      let total = 0;
      for (let i = 0; i < road.nodes.length - 1; i++) {
        const a = this.nodes[road.nodes[i]!]!;
        const b = this.nodes[road.nodes[i + 1]!]!;
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        total += len;
        for (let s = 2; s < len - 2; s += 5) d.push(this.wallDist(a.x + ((b.x - a.x) * s) / len, a.z + ((b.z - a.z) * s) / len, 14));
      }
      if (total < 50 || !d.length) continue;
      d.sort((p, q) => p - q);
      const p10 = d[Math.floor(d.length * 0.1)]!;
      // façades must leave a pavement beyond the parked cars
      if (p10 - 0.4 < road.hw + NET.PARK_W + 1.8) continue;
      road.park = NET.PARK_W;
      road.hw += NET.PARK_W;
    }
  }

  /** OSM bus stops moved to the kerb of the nearest street, shelter facing the road. */
  private buildBusStops(extra?: RawExtra) {
    if (!extra) return;
    for (const [x, z, name] of extra.busStops) {
      const n = this.nearest(x, z, 0);
      if (!n || this.isFast(n.seg.road) || n.d > n.seg.road.hw + 14 || this.junctionAt(x, z, 4, 0)) continue;
      const s = n.seg;
      const side = n.lat >= 0 ? 1 : -1; // right (1) or left of a→b
      const nx = -s.tz * side;
      const nz = s.tx * side;
      const qx = s.ax + s.tx * n.u;
      const qz = s.az + s.tz * n.u;
      const off = s.road.hw + 1.3;
      const bx = qx + nx * off;
      const bz = qz + nz * off;
      if (this.busStops.some((b) => Math.hypot(b.x - bx, b.z - bz) < 12)) continue;
      if (this.pushOut(bx, bz, 0.8) || this.surfaceAt(bx, bz, 0) === "road" || this.junctionAt(bx, bz, 2, 0)) continue;
      const laneOff = s.road.hw - s.road.park - NET.LANE_W;
      this.busStops.push({ x: bx, z: bz, rotY: Math.atan2(-nx, -nz), name, roadX: qx + nx * laneOff, roadZ: qz + nz * laneOff });
    }
  }

  /** Parked cars along parking strips, kept clear of junctions, crossings, stops and `exclude` points (deterministic). */
  parkedCars(exclude: Vec2[] = []): ParkedCar[] {
    if (this.parkedCache) return this.parkedCache;
    const rng = mulberry32(5150);
    const out: ParkedCar[] = [];
    const near = (list: { x: number; z: number }[], x: number, z: number, d: number) => list.some((p) => Math.abs(p.x - x) < d && Math.abs(p.z - z) < d);
    for (const s of this.segs) {
      const r = s.road;
      if (!r.park || s.len < 8) continue;
      for (const side of [1, -1] as const) {
        const off = r.hw - r.park / 2 - 0.05;
        // two-way streets: the left-hand row faces the other way (parked with the traffic)
        const back = r.oneway ? r.oneway === -1 : side === -1;
        const yaw = back ? Math.atan2(-s.tx, -s.tz) : Math.atan2(s.tx, s.tz);
        for (let u = 3.2; u < s.len - 3.2; u += NET.PARK_PITCH) {
          const x = s.ax + s.tx * u - s.tz * off * side;
          const z = s.az + s.tz * u + s.tx * off * side;
          if (rng() < 0.3) continue; // free spaces
          if (this.junctionAt(x, z, 5)) continue;
          if (near(this.zebras, x, z, 7) || near(this.stopLines, x, z, 10) || near(this.busStops, x, z, 14)) continue;
          if (near(this.lightPosts, x, z, 3) || near(this.signs, x, z, 3) || near(exclude, x, z, 45)) continue;
          if (Math.hypot(x - this.start.x, z - this.start.z) < 25) continue;
          if (this.pushOut(x, z, 1.1)) continue;
          // the whole car (nose, middle, tail) must sit in this street's parking strip, not on another carriageway
          const inStrip = [-2, 0, 2].every((k) => {
            const n = this.nearest(x + s.tx * k, z + s.tz * k, 0);
            return !!n && n.seg.road === r && n.d >= r.hw - r.park - 0.1 && n.d <= r.hw + 0.1;
          });
          if (!inStrip || this.junctionAt(x, z, 8)) continue;
          out.push({ x, z, yaw, color: PARKED_COLORS[Math.floor(rng() * PARKED_COLORS.length)]!, van: rng() < 0.12 });
        }
      }
    }
    // car parks: about two bays in three taken, some cars reversed in (nose to the aisle)
    for (const lot of this.carParks) {
      for (const b of lot.bays) {
        if (rng() < 0.32 || near(exclude, b.x, b.z, 45)) continue;
        const yaw = rng() < 0.4 ? b.yaw + Math.PI : b.yaw;
        out.push({ x: b.x, z: b.z, yaw, color: PARKED_COLORS[Math.floor(rng() * PARKED_COLORS.length)]!, van: rng() < 0.08, bay: b });
      }
    }
    this.parkedCache = out;
    return out;
  }

  // ---------- spatial queries ----------
  // `y` (optional) is the height of whoever asks: carriageways more than ELEV.LEVEL_TOL above or below are
  // ignored. Without `y` every level counts and the faster road wins where carriageways overlap.
  nearest(x: number, z: number, y?: number): { seg: Seg; d: number; u: number; lat: number } | null {
    let best: { seg: Seg; d: number; u: number; lat: number } | null = null;
    let bestEdge = Infinity;
    for (const s of this.segHash.at(x, z)) {
      const r = segDist(s, x, z);
      if (y !== undefined && Math.abs(RoadNetwork.segH(s, r.u) - y) > ELEV.LEVEL_TOL) continue;
      const e = r.d - s.road.hw;
      // overlapping carriageways (junction mouths, bridges over streets): prefer the faster road, so a
      // motorway over a 30 km/h street never inherits the street's limit
      const covers = e <= 0 && bestEdge <= 0;
      if (covers ? s.road.limit > best!.seg.road.limit || (s.road.limit === best!.seg.road.limit && e < bestEdge) : e < bestEdge) {
        bestEdge = e;
        best = { seg: s, ...r };
      }
    }
    return best;
  }

  surfaceAt(x: number, z: number, y?: number): Surface {
    // junction corners are rounded: the area close to a junction node is carriageway
    const j = this.junctionAt(x, z, -NET.CORNER_INSET, y);
    if (j && (!j.roundabout || Math.hypot(x - j.x, z - j.z) < j.flare)) return "road";
    const n = this.nearest(x, z, y);
    const e = n ? n.d - n.seg.road.hw : Infinity;
    if (e <= 0) return "road";
    // open-air car parks are drivable surface (ground level only)
    if ((y === undefined || Math.abs(y) < ELEV.LEVEL_TOL) && this.carParkAt(x, z)) return "road";
    if (e <= NET.SIDEWALK) return "sidewalk";
    return "block";
  }

  /** Open-air car park containing (x, z), if any. */
  carParkAt(x: number, z: number): CarPark | null {
    for (const lot of this.lotHash.at(x, z)) {
      if (x < lot.x0 || x > lot.x1 || z < lot.z0 || z > lot.z1) continue;
      if (pointInPolygon(lot.pts, x, z)) return lot;
    }
    return null;
  }

  /**
   * Car parks from OSM outlines. Bays (simulated layout: OSM rarely maps them) are laid in double rows
   * with a 6.5 m aisle, parallel to the longest side, wherever the whole bay and its aisle fit inside the
   * outline, away from streets, pavements and buildings.
   */
  private buildCarParks(extra?: RawExtra) {
    (extra?.carParks ?? []).forEach((raw, id) => {
      const pts: Vec2[] = [];
      for (let i = 0; i < raw.p.length; i += 2) pts.push({ x: raw.p[i]!, z: raw.p[i + 1]! });
      if (pts.length < 3) return;
      const xs = pts.map((p) => p.x);
      const zs = pts.map((p) => p.z);
      const lot: CarPark = { id, name: raw.n, pts, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), bays: [] };
      let best = 0;
      let ai = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
        const l = Math.hypot(b.x - a.x, b.z - a.z);
        if (l > best) {
          best = l;
          ai = i;
        }
      }
      const a = pts[ai]!, b = pts[(ai + 1) % pts.length]!;
      const ux = (b.x - a.x) / best, uz = (b.z - a.z) / best;
      let vx = -uz, vz = ux;
      const cx = xs.reduce((p, q) => p + q, 0) / pts.length, cz = zs.reduce((p, q) => p + q, 0) / pts.length;
      if ((cx - a.x) * vx + (cz - a.z) * vz < 0) {
        vx = -vx;
        vz = -vz;
      }
      let smin = Infinity, smax = -Infinity, tmax = 0;
      for (const p of pts) {
        const s = (p.x - a.x) * ux + (p.z - a.z) * uz;
        const t = (p.x - a.x) * vx + (p.z - a.z) * vz;
        smin = Math.min(smin, s);
        smax = Math.max(smax, s);
        tmax = Math.max(tmax, t);
      }
      const free = (x: number, z: number) => pointInPolygon(pts, x, z) && this.surfaceAt(x, z, 0) === "block" && !this.pushOut(x, z, 0.4);
      const P = (s: number, t: number) => ({ x: a.x + ux * s + vx * t, z: a.z + uz * s + vz * t });
      const depth = BAY.HL * 2;
      let row = 0;
      for (let t0 = 0.8; t0 + depth * 2 + BAY.AISLE <= tmax; t0 += depth * 2 + BAY.AISLE + 0.4) {
        const aisleT = t0 + depth + BAY.AISLE / 2;
        for (const [tc, dir] of [[t0 + BAY.HL, -1], [t0 + depth + BAY.AISLE + BAY.HL, 1]] as const) {
          let run: Bay[] = [];
          const flush = () => {
            if (run.length >= 3) lot.bays.push(...run);
            run = [];
          };
          for (let s = smin + 1.5; s <= smax - 1.5; s += BAY.HW * 2) {
            const c = P(s, tc);
            const ok =
              free(c.x, c.z) &&
              [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([du, dv]) => {
                const q = P(s + du! * (BAY.HW - 0.05), tc + dv! * (BAY.HL - 0.05));
                return free(q.x, q.z);
              }) &&
              [-1.2, 0, 1.2].every((du) => {
                const q = P(s + du, aisleT);
                return free(q.x, q.z);
              });
            if (ok) run.push({ x: c.x, z: c.z, yaw: Math.atan2(vx * dir, vz * dir), lot: id, row, k: Math.round((s - smin) / (BAY.HW * 2)) });
            else flush();
          }
          flush();
          row++;
        }
      }
      this.carParks.push(lot);
    });
    for (const lot of this.carParks) this.lotHash.insert(lot, lot.x0, lot.z0, lot.x1, lot.z1);
    // car parks are carriageway now: no lamp posts or trees standing in them
    const keep = <T extends Vec2>(list: T[]) => {
      const kept = list.filter((p) => !this.carParkAt(p.x, p.z));
      list.length = 0;
      list.push(...kept);
    };
    keep(this.lamps);
    keep(this.streetTrees);
  }

  junctionAt(x: number, z: number, pad = 0, y?: number): NetJunction | null {
    for (const j of this.junctionHash.at(x, z)) {
      if (y !== undefined && Math.abs(j.y - y) > ELEV.LEVEL_TOL) continue;
      if (Math.hypot(x - j.x, z - j.z) < j.r + pad) return j;
    }
    return null;
  }

  onRoundabout(x: number, z: number, y?: number): boolean {
    // any roundabout carriageway counts (approach arms overlap the ring near its nodes)
    for (const sg of this.segHash.at(x, z)) {
      if (!sg.road.roundabout) continue;
      const r = segDist(sg, x, z);
      if (y !== undefined && Math.abs(RoadNetwork.segH(sg, r.u) - y) > ELEV.LEVEL_TOL) continue;
      if (r.d <= sg.road.hw + 0.3) return true;
    }
    return false;
  }

  /** Distance from (x, z) to the right-hand kerb for a car heading `yaw` (null off the road). */
  kerbGap(x: number, z: number, yaw: number, y?: number): number | null {
    const n = this.nearest(x, z, y);
    if (!n || n.d > n.seg.road.hw + 0.5) return null;
    const along = Math.sin(yaw) * n.seg.tx + Math.cos(yaw) * n.seg.tz;
    const latRight = along >= 0 ? n.lat : -n.lat;
    return n.seg.road.hw - latRight;
  }

  expectedDir(x: number, z: number, y?: number): Vec2 | null {
    const n = this.nearest(x, z, y);
    if (!n || n.d > n.seg.road.hw) return null;
    const j = this.junctionAt(x, z, 2, y);
    // at junctions any direction goes, except on the roundabout carriageway itself
    if (j && (!j.roundabout || !n.seg.road.roundabout)) return null;
    const s = n.seg;
    if (s.road.oneway) return { x: s.tx * s.road.oneway, z: s.tz * s.road.oneway };
    if (Math.abs(n.lat) < 0.4) return null;
    return n.lat > 0 ? { x: s.tx, z: s.tz } : { x: -s.tx, z: -s.tz };
  }

  /** Width of a same-direction lane left of a vehicle's lane line (0 on narrow roads, roundabouts, near junctions). */
  passRoom(x: number, z: number, yaw: number, y?: number): number {
    const n = this.nearest(x, z, y);
    if (!n || n.d > n.seg.road.hw) return 0;
    const r = n.seg.road;
    if (r.roundabout || this.junctionAt(x, z, 14, y)) return 0;
    // two-way AI lane lines run near the centre line, so only one-way carriageways (avenues, motorways) qualify
    if (!r.oneway || r.lanes < 2) return 0;
    return Math.min(2 * NET.LANE_W, (r.lanes - 1) * 2 * NET.LANE_W);
  }

  speedLimitAt(x: number, z: number, y?: number): number {
    const n = this.nearest(x, z, y);
    return n && n.d < n.seg.road.hw + 12 ? n.seg.road.limit : 30;
  }

  roadAt(x: number, z: number, y?: number): NetRoad | null {
    const n = this.nearest(x, z, y);
    return n && n.d < n.seg.road.hw + 12 ? n.seg.road : null;
  }

  locationName(x: number, z: number, y?: number): string {
    const j = this.junctionAt(x, z, 4, y);
    if (j) return j.name;
    const r = this.roadAt(x, z, y);
    // off the carriageway but inside an open-air car park: name the car park
    const n = this.nearest(x, z, y);
    if ((!n || n.d > n.seg.road.hw) && (y === undefined || Math.abs(y) < ELEV.LEVEL_TOL)) {
      const lot = this.carParkAt(x, z);
      if (lot) return lot.name || "Aparcamiento";
    }
    if (!r) return "Fuera de la vía";
    if (r.roundabout) return r.name ? `Rotonda (${r.name})` : "Rotonda";
    const name = r.name || "Calle sin nombre";
    if (r.bridge && !/pont|puente/i.test(name)) return `${name} (puente)`;
    if (r.tunnel && !/t[úu]nel/i.test(name)) return `${name} (túnel)`;
    return name;
  }

  /**
   * Road surface height under (x, z). Where carriageways overlap (bridges, tunnels) the one closest to
   * `hint` (the previous height) wins, so whoever follows a road keeps its level. Off the roads: ground (0).
   */
  heightAt(x: number, z: number, hint = 0): number {
    let best = 0;
    let bestScore = Infinity;
    for (const s of this.segHash.at(x, z)) {
      const r = segDist(s, x, z);
      const out = r.d - s.road.hw;
      if (out > NET.SIDEWALK) continue;
      const h = RoadNetwork.segH(s, r.u);
      const score = Math.abs(h - hint) + Math.max(0, out) * 2;
      if (score < bestScore) {
        bestScore = score;
        best = h;
      }
    }
    for (const j of this.junctionHash.at(x, z)) {
      if (Math.hypot(x - j.x, z - j.z) >= j.r) continue;
      const score = Math.abs(j.y - hint);
      if (score < bestScore) {
        bestScore = score;
        best = j.y;
      }
    }
    return best;
  }

  /** Height of the tunnel ceiling above (x, z) at level `y`, or null when not inside a tunnel. */
  ceilingAt(x: number, z: number, y: number): number | null {
    const n = this.nearest(x, z, y);
    if (!n || !n.seg.road.tunnel || n.d > n.seg.road.hw + 0.5) return null;
    return RoadNetwork.segH(n.seg, n.u) + ELEV.TUNNEL_CLEAR;
  }

  /** Is (x, z) on a carriageway at level `y` (other than `except`)? */
  private coveredAtLevel(x: number, z: number, y: number, except: Seg | null): boolean {
    if (this.junctionAt(x, z, 0, y)) return true;
    for (const s of this.segHash.at(x, z)) {
      if (s === except) continue;
      const r = segDist(s, x, z);
      if (r.d <= s.road.hw + 0.3 && Math.abs(RoadNetwork.segH(s, r.u) - y) <= ELEV.LEVEL_TOL) return true;
    }
    return false;
  }

  /**
   * Keep a vehicle circle outside the railway ballast and its safety fences. A public road at the same
   * level remains drivable, so a mapped crossing is not sealed. Underground railways do not block the
   * ground above; an open cutting does, and a railway bridge never collides with traffic underneath it.
   */
  railPush(x: number, z: number, R: number, y: number): Vec2 | null {
    let px = 0;
    let pz = 0;
    const clearance = RAILWAY.HALF_WIDTH + R;
    for (const s of this.railHash.at(x, z)) {
      const r = segDist(s, x + px, z + pz);
      if (r.d >= clearance) continue;
      const h = s.ha + ((s.hb - s.ha) * r.u) / s.len;
      if (h - y > ELEV.LEVEL_TOL) continue; // train on a bridge above us
      if (s.tunnel && y - h > ELEV.LEVEL_TOL) continue; // solid ground over a railway tunnel
      const qx = x + px;
      const qz = z + pz;
      if (this.surfaceAt(qx, qz, y) === "road" && Math.abs(this.heightAt(qx, qz, y) - h) <= ELEV.LEVEL_TOL) continue;
      const cx = s.ax + s.tx * r.u;
      const cz = s.az + s.tz * r.u;
      let dx = qx - cx;
      let dz = qz - cz;
      let d = Math.hypot(dx, dz);
      if (d < 1e-4) {
        const side = r.lat >= 0 ? 1 : -1;
        dx = -s.tz * side;
        dz = s.tx * side;
        d = 1;
      }
      const pen = clearance - r.d;
      px += (dx / d) * pen;
      pz += (dz / d) * pen;
    }
    return px || pz ? { x: px, z: pz } : null;
  }

  /**
   * Parapets on bridges and ramps, walls in cuttings and tunnels: off ground level a circle of radius R
   * cannot leave the carriageway it is on. Returns the correction, or null when clear.
   */
  levelPush(x: number, z: number, R: number, y: number): Vec2 | null {
    if (Math.abs(y) < 0.8) return null;
    const n = this.nearest(x, z, y);
    if (!n || this.junctionAt(x, z, 0, y)) return null;
    const s = n.seg;
    const lim = s.road.hw + 0.3;
    if (n.d + R <= lim) return null;
    const qx = s.ax + s.tx * n.u;
    const qz = s.az + s.tz * n.u;
    let dx = x - qx;
    let dz = z - qz;
    const d = Math.hypot(dx, dz) || 1e-6;
    dx /= d;
    dz /= d;
    // still carriageway just beyond this edge (slip roads merging, the next segment at a bend): no wall
    if (this.coveredAtLevel(x + dx * R, z + dz * R, RoadNetwork.segH(s, n.u), s)) return null;
    const pen = n.d + R - lim;
    return { x: -dx * pen, z: -dz * pen };
  }

  /** Push a circle out of building walls. Returns the correction, or null when clear. Below / above ground (y) buildings do not count. */
  pushOut(x: number, z: number, R: number, y?: number): Vec2 | null {
    if (y !== undefined && Math.abs(y) > 2) return null;
    let px = 0;
    let pz = 0;
    for (const e of this.buildingEdges.at(x, z)) {
      const r = segDist(e, x + px, z + pz);
      if (r.d >= R) continue;
      // which side of the wall: walls face outwards (nx, nz); only push towards the outside
      const qx = e.ax + e.tx * r.u;
      const qz = e.az + e.tz * r.u;
      let dx = x + px - qx;
      let dz = z + pz - qz;
      const d = Math.hypot(dx, dz);
      if (d < 1e-4 || dx * e.nx + dz * e.nz < 0) {
        dx = e.nx;
        dz = e.nz;
        const pen = R + (d < 1e-4 ? 0 : d);
        px += dx * pen;
        pz += dz * pen;
      } else {
        px += (dx / d) * (R - d);
        pz += (dz / d) * (R - d);
      }
    }
    return px || pz ? { x: px, z: pz } : null;
  }

  // ---------- construction ----------
  private namesAt(node: number): string[] {
    const names: string[] = [];
    for (const r of this.roads) if (r.name && r.nodes.includes(node) && !names.includes(r.name)) names.push(r.name);
    return names;
  }

  private buildJunctions() {
    const roadsAt = new Map<number, NetRoad[]>();
    for (const r of this.roads) for (const n of r.nodes) {
      let a = roadsAt.get(n);
      if (!a) roadsAt.set(n, (a = []));
      if (!a.includes(r)) a.push(r);
    }
    this.degree.forEach((deg, node) => {
      if (deg < 3) return;
      const rs = roadsAt.get(node) ?? [];
      const roundabout = rs.some((r) => r.roundabout);
      const p = this.nodes[node]!;
      const r = Math.max(...rs.map((x) => x.hw)) + 3;
      const names = this.namesAt(node).filter((n) => !rs.find((r) => r.name === n)?.roundabout);
      const name = roundabout
        ? `Rotonda${names.length ? ` (${names[0]})` : ""}`
        : names.length >= 2
          ? `Cruce de ${names[0]} con ${names[1]}`
          : names.length === 1
            ? `Cruce en ${names[0]}`
            : "Cruce";
      // roundabout mouths are flared: the corner between the ring and the street is carriageway
      const ringHw = Math.max(0, ...rs.filter((x) => x.roundabout).map((x) => x.hw));
      const armHw = Math.max(0, ...rs.filter((x) => !x.roundabout).map((x) => x.hw - x.park));
      const flare = roundabout && armHw > 0 ? Math.min(armHw + 2.2, ringHw + 1.2) : 0;
      const j: NetJunction = { node, x: p.x, z: p.z, y: this.nodeH[node]!, r, roundabout, name, flare };
      this.junctions.push(j);
      this.junctionOf.set(node, j);
      this.junctionHash.insert(j, p.x - r - 6, p.z - r - 6, p.x + r + 6, p.z + r + 6);
    });
  }

  private buildGraph() {
    const isVertex = (n: number) => this.degree[n]! !== 2;
    for (const road of this.roads) {
      const ns = road.nodes;
      let startIdx = 0;
      for (let i = 1; i < ns.length; i++) {
        if (i < ns.length - 1 && !isVertex(ns[i]!)) continue;
        const piece = ns.slice(startIdx, i + 1);
        startIdx = i;
        if (piece.length < 2) continue;
        const pts = piece.map((n) => this.nodes[n]!);
        // lane line from the driving width (parking strips excluded)
        const dw = road.hw - road.park;
        const off = road.oneway ? Math.max(0, dw - NET.EDGE_MARGIN - NET.LANE_W) : dw / 2 - 0.1;
        const len = pts.reduce((acc, p, k) => (k ? acc + Math.hypot(p.x - pts[k - 1]!.x, p.z - pts[k - 1]!.z) : 0), 0);
        if (len < 0.5) continue;
        let fwd = -1;
        if (road.oneway !== -1) {
          fwd = this.edges.length;
          this.edges.push({ id: fwd, from: piece[0]!, to: piece[piece.length - 1]!, road, pts: offsetPolyline(pts, off), len, rev: -1 });
        }
        if (road.oneway !== 1) {
          const id = this.edges.length;
          const rp = [...pts].reverse();
          this.edges.push({ id, from: piece[piece.length - 1]!, to: piece[0]!, road, pts: offsetPolyline(rp, off), len, rev: fwd });
          if (fwd >= 0) this.edges[fwd]!.rev = id;
        }
      }
    }
    this.outEdges = this.nodes.map(() => []);
    for (const e of this.edges) this.outEdges[e.from]!.push(e.id);
    this.scc = this.largestScc();
  }

  /** Nodes of the largest strongly connected component (iterative Tarjan). */
  private largestScc(): Set<number> {
    const N = this.nodes.length;
    const index = new Int32Array(N).fill(-1);
    const low = new Int32Array(N);
    const onStack = new Uint8Array(N);
    const stack: number[] = [];
    let idx = 0;
    let best: number[] = [];
    for (let s = 0; s < N; s++) {
      if (index[s] !== -1 || this.outEdges[s]!.length === 0) continue;
      const work: [number, number][] = [[s, 0]];
      while (work.length) {
        const top = work[work.length - 1]!;
        const [v, ei] = top;
        if (ei === 0) {
          index[v] = low[v] = idx++;
          stack.push(v);
          onStack[v] = 1;
        }
        const outs = this.outEdges[v]!;
        if (ei < outs.length) {
          top[1]++;
          const w = this.edges[outs[ei]!]!.to;
          if (index[w] === -1) work.push([w, 0]);
          else if (onStack[w]) low[v] = Math.min(low[v]!, index[w]!);
          continue;
        }
        work.pop();
        if (work.length) {
          const u = work[work.length - 1]![0];
          low[u] = Math.min(low[u]!, low[v]!);
        }
        if (low[v] === index[v]) {
          const comp: number[] = [];
          let w: number;
          do {
            w = stack.pop()!;
            onStack[w] = 0;
            comp.push(w);
          } while (w !== v);
          if (comp.length > best.length) best = comp;
        }
      }
    }
    return new Set(best);
  }

  private tangentAt(road: NetRoad, k: number): Vec2 {
    const ns = road.nodes;
    const a = this.nodes[ns[Math.max(0, k - 1)]!]!;
    const b = this.nodes[ns[Math.min(ns.length - 1, k + 1)]!]!;
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: (b.x - a.x) / l, z: (b.z - a.z) / l };
  }

  private roadsThrough(node: number): { road: NetRoad; k: number }[] {
    const out: { road: NetRoad; k: number }[] = [];
    for (const road of this.roads) {
      const k = road.nodes.indexOf(node);
      if (k >= 0) out.push({ road, k });
    }
    return out;
  }

  /** Legal travel directions into `node` along incident segments (unit vectors pointing towards the node). */
  private approaches(node: number): { t: Vec2; road: NetRoad }[] {
    const out: { t: Vec2; road: NetRoad }[] = [];
    for (const s of this.segs) {
      if (s.bi === node && s.road.oneway !== -1) out.push({ t: { x: s.tx, z: s.tz }, road: s.road });
      if (s.ai === node && s.road.oneway !== 1) out.push({ t: { x: -s.tx, z: -s.tz }, road: s.road });
    }
    return out;
  }

  private addLine(x: number, z: number, y: number, t: Vec2, road: NetRoad, junction: Junction | null, group: LightGroup, name: string) {
    this.stopLines.push({ x, z, y, tx: t.x, tz: t.z, hw: road.hw, junction, group, name });
    const { x: sx, z: sz } = this.postSpot(x, z, t, road.hw, y);
    const rotY = Math.atan2(-t.x, -t.z);
    if (junction) this.lightPosts.push({ junction, group, x: sx, z: sz, y, rotY });
    else this.signs.push({ kind: "stop", x: sx, z: sz, y, rotY });
  }

  /** Kerbside spot for a sign / signal post: right of the line, moved back if that would be on a carriageway. */
  private postSpot(x: number, z: number, t: Vec2, hw: number, y = 0): Vec2 {
    for (const back of [0, 2, 4, 6, 9, 12]) {
      for (const extra of [0.9, 1.6, 2.4]) {
        const px = x - t.x * back - t.z * (hw + extra);
        const pz = z - t.z * back + t.x * (hw + extra);
        if (this.surfaceAt(px, pz, y) !== "road") return { x: px, z: pz };
      }
    }
    return { x: x - t.z * (hw + 0.9), z: z + t.x * (hw + 0.9) };
  }

  private buildSignals() {
    const sig = this.raw.signals.filter((n) => this.degree[n]! > 0);
    const used = new Set<number>();
    let k = 0;
    for (const n0 of sig) {
      if (used.has(n0)) continue;
      const p0 = this.nodes[n0]!;
      const cluster = sig.filter((n) => !used.has(n) && Math.hypot(this.nodes[n]!.x - p0.x, this.nodes[n]!.z - p0.z) < 40);
      cluster.forEach((n) => used.add(n));
      const cx = cluster.reduce((a, n) => a + this.nodes[n]!.x, 0) / cluster.length;
      const cz = cluster.reduce((a, n) => a + this.nodes[n]!.z, 0) / cluster.length;
      const name = (() => {
        const j = this.junctionAt(cx, cz, 25);
        if (j) return j.name;
        const r = this.roadAt(cx, cz);
        return r?.name ? `Semáforo de ${r.name}` : "Semáforo";
      })();
      const junction: Junction = { id: `sig${k}`, x: cx, z: cz, type: "light", arms: [], stem: null, lightOffset: (k * 7) % 34, name };
      k++;
      this.signalJunctions.push(junction);
      const first = this.roadsThrough(cluster[0]!)[0];
      const axis = first ? this.tangentAt(first.road, first.k) : { x: 1, z: 0 };
      const groupOf = (t: Vec2): LightGroup => (Math.abs(t.x * axis.x + t.z * axis.z) > 0.7 ? "A" : "B");
      for (const n of cluster) {
        const p = this.nodes[n]!;
        if (this.degree[n]! >= 3) {
          // signal on the junction node itself: a line on every legal approach, a few metres back
          for (const a of this.approaches(n)) {
            this.addLine(p.x - a.t.x * NET.LINE_BACK, p.z - a.t.z * NET.LINE_BACK, this.nodeH[n]!, a.t, a.road, junction, groupOf(a.t), name);
          }
          continue;
        }
        const toC = { x: cx - p.x, z: cz - p.z };
        const single = Math.hypot(toC.x, toC.z) < 3;
        for (const { road, k: ki } of this.roadsThrough(n)) {
          const tan = this.tangentAt(road, ki);
          for (const sign of [1, -1] as const) {
            if (road.oneway && road.oneway !== sign) continue;
            const t = { x: tan.x * sign, z: tan.z * sign };
            if (!single && t.x * toC.x + t.z * toC.z <= 0) continue;
            this.addLine(p.x, p.z, this.nodeH[n]!, t, road, junction, groupOf(t), name);
          }
        }
      }
    }
  }

  private buildStopSigns() {
    for (const n of this.raw.stops) {
      if (!this.degree[n]) continue;
      const p = this.nodes[n]!;
      for (const { road, k } of this.roadsThrough(n)) {
        // the sign faces traffic heading to the nearest junction along this road
        let best: { sign: 1 | -1; d: number } | null = null;
        for (const sign of [1, -1] as const) {
          if (road.oneway && road.oneway !== sign) continue;
          let d = 0;
          for (let i = k; i + sign >= 0 && i + sign < road.nodes.length; i += sign) {
            const a = this.nodes[road.nodes[i]!]!;
            const b = this.nodes[road.nodes[i + sign]!]!;
            d += Math.hypot(b.x - a.x, b.z - a.z);
            if (this.degree[road.nodes[i + sign]!]! >= 3) {
              if (!best || d < best.d) best = { sign, d };
              break;
            }
          }
        }
        if (!best || best.d > 30) continue;
        const tan = this.tangentAt(road, k);
        this.addLine(p.x, p.z, this.nodeH[n]!, { x: tan.x * best.sign, z: tan.z * best.sign }, road, null, "A", road.name ? `STOP en ${road.name}` : "STOP");
        break;
      }
    }
    for (const n of this.raw.giveways) {
      if (!this.degree[n]) continue;
      const p = this.nodes[n]!;
      const through = this.roadsThrough(n)[0];
      if (!through) continue;
      const { road, k } = through;
      const tan = this.tangentAt(road, k);
      const sign = road.oneway === -1 ? -1 : 1;
      const t = { x: tan.x * sign, z: tan.z * sign };
      const spot = this.postSpot(p.x, p.z, t, road.hw);
      const y = this.nodeH[n]!;
      const spot2 = Math.abs(y) > 0.3 ? this.postSpot(p.x, p.z, t, road.hw, y) : spot;
      this.signs.push({ kind: "yield", x: spot2.x, z: spot2.z, y, rotY: Math.atan2(-t.x, -t.z) });
    }
  }

  private buildCrossings() {
    let i = 0;
    for (const [n, type] of this.raw.crossings) {
      if (type === 0 || !this.degree[n!] || Math.abs(this.nodeH[n!]!) > 0.3) continue;
      const through = this.roadsThrough(n!)[0];
      if (!through) continue;
      const tan = this.tangentAt(through.road, through.k);
      const p = this.nodes[n!]!;
      this.zebras.push({ id: `z${i++}`, along: 0, x: p.x, z: p.z, tx: tan.x, tz: tan.z, hw: through.road.hw });
    }
    // pedestrians on a spread-out subset of zebras away from junction boxes
    for (const z of this.zebras) {
      if (this.pedCrossings.length >= 16) break;
      if (this.junctionAt(z.x, z.z, 1)) continue;
      if (this.pedCrossings.some((o) => Math.hypot(o.x - z.x, o.z - z.z) < 110)) continue;
      this.pedCrossings.push(z);
    }
  }

  private isFast(r: NetRoad) {
    return r.kind.startsWith("motorway") || r.kind.startsWith("trunk");
  }

  /** Lamps every ~30 m and trees along wide avenues, only on clear pavement (deterministic). */
  private buildStreetFurniture() {
    const clearOf = (x: number, z: number, r: number) =>
      this.surfaceAt(x, z) !== "road" &&
      !this.junctionAt(x, z, 3) &&
      this.wallDist(x, z, 3) > r &&
      !this.zebras.some((c) => Math.abs(c.x - x) < 6 && Math.abs(c.z - z) < 6) &&
      !this.signs.some((sg) => Math.abs(sg.x - x) < 2 && Math.abs(sg.z - z) < 2) &&
      !this.lightPosts.some((l) => Math.abs(l.x - x) < 2 && Math.abs(l.z - z) < 2) &&
      !this.busStops.some((b) => Math.abs(b.x - x) < 4 && Math.abs(b.z - z) < 4);
    const near = (list: Vec2[], x: number, z: number, d: number) => list.some((p) => Math.abs(p.x - x) < d && Math.abs(p.z - z) < d);
    for (const road of this.roads) {
      if (this.isFast(road) || road.roundabout || road.kind.endsWith("_link") || road.layer !== 0 || !this.isFlat(road)) continue;
      const avenue = road.hw >= 3.4;
      let acc = 0;
      let side = 1;
      for (let i = 0; i < road.nodes.length - 1; i++) {
        const a = this.nodes[road.nodes[i]!]!;
        const b = this.nodes[road.nodes[i + 1]!]!;
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (len < 0.1) continue;
        const tx = (b.x - a.x) / len;
        const tz = (b.z - a.z) / len;
        for (let u = (30 - (acc % 30)) % 30; u < len; u += 30) {
          side = -side;
          const off = road.hw + 1.1;
          const x = a.x + tx * u - tz * off * side;
          const z = a.z + tz * u + tx * off * side;
          if (clearOf(x, z, 0.8) && !near(this.lamps, x, z, 8)) this.lamps.push({ x, z, rotY: Math.atan2(tz * side, -tx * side) });
        }
        if (avenue) {
          for (let u = (12 - (acc % 12)) % 12 + 6; u < len; u += 12) {
            for (const sd of [1, -1]) {
              const off = road.hw + 2.1;
              const x = a.x + tx * u - tz * off * sd;
              const z = a.z + tz * u + tx * off * sd;
              if (clearOf(x, z, 2.2) && !near(this.lamps, x, z, 3) && !near(this.streetTrees, x, z, 6)) this.streetTrees.push({ x, z });
            }
          }
        }
        acc += len;
      }
    }
  }

  private buildBarriers() {
    const b = this.raw.bounds;
    for (const s of this.segs) {
      for (const [ni, inward] of [[s.ai, 1], [s.bi, -1]] as const) {
        if (this.degree[ni]! !== 1) continue;
        const p = this.nodes[ni]!;
        const edge = Math.min(p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z);
        if (edge > 1.5) continue;
        // a barrier 1.5 m inside the map edge, across the road
        const cx = p.x + s.tx * inward * 1.5;
        const cz = p.z + s.tz * inward * 1.5;
        const h = s.road.hw + 0.5;
        this.barriers.push({ x0: cx - h, x1: cx + h, z0: cz - h, z1: cz + h });
      }
    }
  }

  /** Distance from a point to the nearest building wall (searched up to `max` metres). */
  wallDist(x: number, z: number, max = 12): number {
    let best = max;
    const c = NET.CELL;
    for (let dx = -c; dx <= c; dx += c)
      for (let dz = -c; dz <= c; dz += c)
        for (const e of this.buildingEdges.at(x + dx, z + dz)) best = Math.min(best, segDist(e, x, z).d);
    return best;
  }

  /**
   * OSM rarely tags street width: narrow a street where real façades are closer than its default width
   * (keeps a 0.4 m margin, never below one lane each way / one lane for one-way streets).
   */
  private fitWidthsToBuildings() {
    for (const road of this.roads) {
      // roundabouts keep their width; tunnels and bridges do not see the façades above / below them
      if (road.roundabout || road.layer !== 0 || road.nodes.some((n) => Math.abs(this.nodeH[n]!) > 1.5)) continue;
      const d: number[] = [];
      for (let i = 0; i < road.nodes.length - 1; i++) {
        const a = this.nodes[road.nodes[i]!]!;
        const b = this.nodes[road.nodes[i + 1]!]!;
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        for (let s = 2; s < len - 2; s += 5) d.push(this.wallDist(a.x + ((b.x - a.x) * s) / len, a.z + ((b.z - a.z) * s) / len));
      }
      if (!d.length) continue;
      d.sort((p, q) => p - q);
      const p10 = d[Math.floor(d.length * 0.1)]!;
      const minHw = road.oneway ? NET.LANE_W + NET.EDGE_MARGIN : 2 * NET.LANE_W + 0.2;
      road.hw = Math.max(minHw, Math.min(road.hw, p10 - 0.4));
    }
  }

  private buildBuildingEdges() {
    for (const b of this.raw.buildings) {
      const pts = b.p;
      const n = pts.length / 2;
      let area = 0;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        area += pts[i * 2]! * pts[j * 2 + 1]! - pts[j * 2]! * pts[i * 2 + 1]!;
      }
      // in X/Z (Z south) a positive shoelace sum means clockwise when viewed from above
      const outSign = area > 0 ? 1 : -1;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ax = pts[i * 2]!;
        const az = pts[i * 2 + 1]!;
        const bx = pts[j * 2]!;
        const bz = pts[j * 2 + 1]!;
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.05) continue;
        const tx = (bx - ax) / len;
        const tz = (bz - az) / len;
        // for a clockwise ring (seen from above) the outward normal is (tz, -tx)
        const nx = tz * outSign;
        const nz = -tx * outSign;
        this.buildingEdges.insert({ ax, az, tx, tz, len, nx, nz }, Math.min(ax, bx) - 2, Math.min(az, bz) - 2, Math.max(ax, bx) + 2, Math.max(az, bz) + 2);
      }
    }
  }

  private pickStart() {
    const prefer = ["Rambla del Celler", "Avinguda de Rius i Taulet", "Passeig de Francesc Macià", "Carrer de Mallorca", "Carrer del Consell de Cent", "Carrer de Balmes"];
    for (const name of prefer) {
      for (const e of this.edges) {
        if (e.road.name !== name || !this.scc.has(e.from) || e.len < 40) continue;
        // middle of the piece, on the lane line
        let acc = 0;
        for (let i = 1; i < e.pts.length; i++) {
          const a = e.pts[i - 1]!;
          const b = e.pts[i]!;
          const l = Math.hypot(b.x - a.x, b.z - a.z);
          if (acc + l >= e.len / 2 && l > 6) {
            const f = (e.len / 2 - acc) / l;
            const x = a.x + (b.x - a.x) * f;
            const z = a.z + (b.z - a.z) * f;
            if (this.surfaceAt(x, z) === "road" && !this.pushOut(x, z, 1.2)) {
              this.startEdge = e.id;
              return { x, z, yaw: Math.atan2(b.x - a.x, b.z - a.z) };
            }
          }
          acc += l;
        }
      }
    }
    const e = this.edges.find((x) => this.scc.has(x.from))!;
    this.startEdge = e.id;
    const a = e.pts[0]!;
    const b = e.pts[1]!;
    return { x: a.x, z: a.z, yaw: Math.atan2(b.x - a.x, b.z - a.z) };
  }

  /** Lane line of an edge with its ends pulled back from junction nodes, so consecutive edges join without hooks. */
  trimmedPts(e: Edge, trimStart: boolean, trimEnd: boolean): Vec2[] {
    const pts = e.pts;
    const cutAt = (n: number) => Math.min(this.degree[n]! >= 3 ? 4.5 : 3, e.len / 3);
    const cum: number[] = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.z - pts[i - 1]!.z));
    const total = cum[cum.length - 1]!;
    const s0 = trimStart ? cutAt(e.from) : 0;
    const s1 = trimEnd ? total - cutAt(e.to) : total;
    const at = (s: number): Vec2 => {
      let i = 1;
      while (i < pts.length - 1 && cum[i]! < s) i++;
      const a = pts[i - 1]!, b = pts[i]!;
      const f = (s - cum[i - 1]!) / (cum[i]! - cum[i - 1]! || 1);
      return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f };
    };
    const out: Vec2[] = [at(s0)];
    for (let i = 1; i < pts.length - 1; i++) if (cum[i]! > s0 && cum[i]! < s1) out.push(pts[i]!);
    out.push(at(s1));
    return out;
  }

  // ---------- AI loops ----------
  readonly stopFinder: StopFinder = (pts, step, length, ys) => {
    const N = pts.length;
    const stops: PathStop[] = [];
    const crosses: PathCross[] = [];
    for (let i = 0; i < N; i++) {
      const p = pts[i]!;
      const q = pts[(i - 1 + N) % N]!;
      const py = ys?.[i] ?? 0;
      const dx = p.x - q.x;
      const dz = p.z - q.z;
      const dl = Math.hypot(dx, dz) || 1;
      for (const L of this.stopLines) {
        if (Math.abs(p.x - L.x) > 12 || Math.abs(p.z - L.z) > 12) continue;
        if (Math.abs(L.y - py) > ELEV.LEVEL_TOL) continue; // a stop line on the street under a bridge
        const a1 = (p.x - L.x) * L.tx + (p.z - L.z) * L.tz;
        const a0 = (q.x - L.x) * L.tx + (q.z - L.z) * L.tz;
        const lat = Math.abs((p.x - L.x) * -L.tz + (p.z - L.z) * L.tx);
        if (a0 < 0 && a1 >= 0 && lat < L.hw + 1 && (dx * L.tx + dz * L.tz) / dl > 0.6) {
          stops.push({ s: (i * step - 1 + length) % length, j: L.junction, group: L.group });
        }
      }
      if (Math.abs(py) > 1) continue;
      this.pedCrossings.forEach((c, idx) => {
        const inside = (v: Vec2) => {
          const ddx = v.x - c.x;
          const ddz = v.z - c.z;
          return Math.abs(ddx * c.tx + ddz * c.tz) < CROSSING_HALF + 0.5 && Math.abs(ddx * c.tz - ddz * c.tx) < c.hw;
        };
        if (inside(p) && !inside(q)) crosses.push({ s: (i * step - 3.2 + length) % length, idx });
      });
    }
    return { stops, crosses };
  };

  /** Shortest edge sequence (no U-turns) from after edge `fromEdge` back into edge `goal`. */
  routeBack(fromEdge: number, goal: number, motorwayOnly = false): number[] | null {
    const dist = new Map<number, number>();
    const prev = new Map<number, number>();
    const open = new MinHeap();
    open.push(0, fromEdge);
    dist.set(fromEdge, 0);
    while (open.size) {
      const [d, eid] = open.pop();
      if (d > (dist.get(eid) ?? Infinity)) continue;
      const e = this.edges[eid]!;
      for (const nid of this.outEdges[e.to]!) {
        if (nid === e.rev) continue;
        if (nid === goal) {
          const seq: number[] = [];
          let cur = eid;
          while (cur !== fromEdge) {
            seq.push(cur);
            cur = prev.get(cur)!;
          }
          return seq.reverse();
        }
        const n = this.edges[nid]!;
        if (!this.scc.has(n.to)) continue;
        if (motorwayOnly && !n.road.kind.startsWith("motorway") && !n.road.kind.startsWith("trunk")) continue;
        const nd = d + n.len;
        if (nd < (dist.get(nid) ?? Infinity)) {
          dist.set(nid, nd);
          prev.set(nid, eid);
          open.push(nd, nid);
        }
      }
    }
    return null;
  }

  /** Closed driving loops through the real network for AI traffic (deterministic). */
  buildLoops(count = 18): Path[] {
    if (this.loopCache) return this.loopCache;
    const rng = mulberry32(4207);
    const ok = this.edges.filter((e) => this.scc.has(e.from) && this.scc.has(e.to) && e.len > 15 && !e.road.roundabout);
    const fast = ok.filter((e) => e.road.kind === "motorway" || e.road.kind === "trunk");
    const loops: Path[] = [];
    let tries = 0;
    while (loops.length < count && tries++ < 200) {
      // half of the loops start on the motorway so there is plenty of traffic there
      const pool = fast.length && loops.length % 2 === 0 ? fast : ok;
      const e0 = pool[Math.floor(rng() * pool.length)]!;
      const seq = [e0.id];
      let cur = e0;
      let dead = false;
      for (let k = 0; k < 14; k++) {
        const opts = this.outEdges[cur.to]!.filter((id) => id !== cur.rev && this.scc.has(this.edges[id]!.to));
        if (!opts.length) {
          dead = true;
          break;
        }
        const w = opts.map((id) => {
          const r = this.edges[id]!.road;
          if (r.kind.startsWith("motorway") || r.kind.startsWith("trunk")) return 6;
          return r.kind.startsWith("secondary") || r.kind.startsWith("tertiary") || r.roundabout ? 3 : 1;
        });
        let pick = rng() * w.reduce((a, b) => a + b, 0);
        let choice = opts[0]!;
        for (let i = 0; i < opts.length; i++) {
          pick -= w[i]!;
          if (pick <= 0) {
            choice = opts[i]!;
            break;
          }
        }
        seq.push(choice);
        cur = this.edges[choice]!;
      }
      if (dead) continue;
      const back = this.routeBack(cur.id, e0.id);
      if (!back) continue;
      const all = [...seq, ...back];
      const pts: Vec2[] = [];
      for (const id of all) pts.push(...this.trimmedPts(this.edges[id]!, true, true));
      const total = all.reduce((a, id) => a + this.edges[id]!.len, 0);
      if (total < 300 || total > 7000) continue;
      const h0 = this.nodeH[e0.from]!;
      const path = buildPath(pts, 5, this.stopFinder, (rp) => this.pathHeights(rp, h0));
      path.busStops = this.busStopsOn(path);
      loops.push(path);
    }
    // Extra closed routes that never leave the motorway: heavy highway traffic without flooding town.
    const fastRng = mulberry32(8851);
    let fastLoops = 0;
    for (let tries = 0; fast.length && fastLoops < 6 && tries < 500; tries++) {
      const e0 = fast[Math.floor(fastRng() * fast.length)]!;
      const seq = [e0.id];
      let cur = e0;
      let dead = false;
      for (let k = 0; k < 4; k++) {
        const opts = this.outEdges[cur.to]!.filter((id) => {
          const e = this.edges[id]!;
          return id !== cur.rev && this.scc.has(e.to) && (e.road.kind.startsWith("motorway") || e.road.kind.startsWith("trunk"));
        });
        if (!opts.length) { dead = true; break; }
        const choice = opts[Math.floor(fastRng() * opts.length)]!;
        seq.push(choice);
        cur = this.edges[choice]!;
      }
      if (dead) continue;
      const back = this.routeBack(cur.id, e0.id, true);
      if (!back) continue;
      const all = [...seq, ...back];
      const total = all.reduce((a, id) => a + this.edges[id]!.len, 0);
      if (total < 800 || total > 9000) continue;
      const pts: Vec2[] = [];
      for (const id of all) pts.push(...this.trimmedPts(this.edges[id]!, true, true));
      const path = buildPath(pts, 5, this.stopFinder, (rp) => this.pathHeights(rp, this.nodeH[e0.from]!));
      loops.push(path);
      fastLoops++;
    }
    this.loopCache = loops;
    return loops;
  }

  /** Heights along a resampled path, following the level continuously from `h0`. */
  pathHeights(pts: Vec2[], h0: number): number[] {
    const ys: number[] = [];
    let h = h0;
    for (const p of pts) {
      h = this.heightAt(p.x, p.z, h);
      ys.push(h);
    }
    // closed loop: a second lap fixes the start if it began under / over another road
    for (let i = 0; i < pts.length; i++) {
      h = this.heightAt(pts[i]!.x, pts[i]!.z, h);
      ys[i] = h;
    }
    return ys;
  }

  /** Where a path passes bus stops on its right (distance along the path). */
  private busStopsOn(path: Path): number[] {
    const out: number[] = [];
    const N = path.pts.length;
    for (const b of this.busStops) {
      for (let i = 0; i < N; i++) {
        const p = path.pts[i]!;
        if (Math.abs(p.x - b.roadX) > 4 || Math.abs(p.z - b.roadZ) > 4) continue;
        if (Math.hypot(p.x - b.roadX, p.z - b.roadZ) > 3.5) continue;
        if (Math.abs(path.ys?.[i] ?? 0) > 0.5) continue;
        const q = path.pts[(i + 2) % N]!;
        const rx = -(q.z - p.z);
        const rz = q.x - p.x;
        // the stop must be on the right-hand side of the direction of travel
        if (rx * (b.x - p.x) + rz * (b.z - p.z) <= 0) continue;
        const s = i * path.step;
        if (!out.some((o) => Math.abs(o - s) < 40)) out.push(s);
        break;
      }
    }
    return out.sort((a, b) => a - b);
  }
}
