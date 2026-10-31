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
  l: number | null;
  k: string;
  n: string;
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
}

export const NET = {
  CELL: 16,
  SIDEWALK: 3,
  LANE_W: 1.7, // half-width per lane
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
  readonly edges: Edge[] = [];
  outEdges: number[][] = [];
  readonly buildingEdges = new SpatialHash<{ ax: number; az: number; tx: number; tz: number; len: number; nx: number; nz: number }>(NET.CELL);
  readonly start: { x: number; z: number; yaw: number };
  private segHash = new SpatialHash<Seg>(NET.CELL);
  private junctionHash = new SpatialHash<NetJunction>(NET.CELL);
  /** Nodes of the largest strongly connected part of the network (every node reachable from every other). */
  scc = new Set<number>();
  /** Edge the player starts on (exam routes begin here). */
  startEdge = -1;
  private loopCache: Path[] | null = null;

  constructor(raw: RawMap) {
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
        limit: r.s ?? generic, limitTagged: r.s != null, roundabout: !!r.r, nodes: r.p,
      };
    });
    this.buildBuildingEdges();
    this.fitWidthsToBuildings();
    this.degree = this.nodes.map(() => 0);
    for (const road of this.roads) {
      for (let i = 0; i < road.nodes.length - 1; i++) {
        const ai = road.nodes[i]!;
        const bi = road.nodes[i + 1]!;
        const a = this.nodes[ai]!;
        const b = this.nodes[bi]!;
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (len < 0.05) continue;
        const s: Seg = { road, ai, bi, ax: a.x, az: a.z, bx: b.x, bz: b.z, tx: (b.x - a.x) / len, tz: (b.z - a.z) / len, len };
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
    this.buildStreetFurniture();
  }

  // ---------- spatial queries ----------
  nearest(x: number, z: number): { seg: Seg; d: number; u: number; lat: number } | null {
    let best: { seg: Seg; d: number; u: number; lat: number } | null = null;
    let bestEdge = Infinity;
    for (const s of this.segHash.at(x, z)) {
      const r = segDist(s, x, z);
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

  surfaceAt(x: number, z: number): Surface {
    // junction corners are rounded: the area close to a junction node is carriageway
    const j = this.junctionAt(x, z, -NET.CORNER_INSET);
    if (j && !j.roundabout) return "road";
    const n = this.nearest(x, z);
    if (!n) return "block";
    const e = n.d - n.seg.road.hw;
    if (e <= 0) return "road";
    if (e <= NET.SIDEWALK) return "sidewalk";
    return "block";
  }

  junctionAt(x: number, z: number, pad = 0): NetJunction | null {
    for (const j of this.junctionHash.at(x, z)) if (Math.hypot(x - j.x, z - j.z) < j.r + pad) return j;
    return null;
  }

  onRoundabout(x: number, z: number): boolean {
    // any roundabout carriageway counts (approach arms overlap the ring near its nodes)
    for (const sg of this.segHash.at(x, z)) {
      if (!sg.road.roundabout) continue;
      if (segDist(sg, x, z).d <= sg.road.hw + 0.3) return true;
    }
    return false;
  }

  /** Distance from (x, z) to the right-hand kerb for a car heading `yaw` (null off the road). */
  kerbGap(x: number, z: number, yaw: number): number | null {
    const n = this.nearest(x, z);
    if (!n || n.d > n.seg.road.hw + 0.5) return null;
    const along = Math.sin(yaw) * n.seg.tx + Math.cos(yaw) * n.seg.tz;
    const latRight = along >= 0 ? n.lat : -n.lat;
    return n.seg.road.hw - latRight;
  }


  expectedDir(x: number, z: number): Vec2 | null {
    const n = this.nearest(x, z);
    if (!n || n.d > n.seg.road.hw) return null;
    const j = this.junctionAt(x, z, 2);
    // at junctions any direction goes, except on the roundabout carriageway itself
    if (j && (!j.roundabout || !n.seg.road.roundabout)) return null;
    const s = n.seg;
    if (s.road.oneway) return { x: s.tx * s.road.oneway, z: s.tz * s.road.oneway };
    if (Math.abs(n.lat) < 0.4) return null;
    return n.lat > 0 ? { x: s.tx, z: s.tz } : { x: -s.tx, z: -s.tz };
  }

  speedLimitAt(x: number, z: number): number {
    const n = this.nearest(x, z);
    return n && n.d < n.seg.road.hw + 12 ? n.seg.road.limit : 30;
  }

  roadAt(x: number, z: number): NetRoad | null {
    const n = this.nearest(x, z);
    return n && n.d < n.seg.road.hw + 12 ? n.seg.road : null;
  }

  locationName(x: number, z: number): string {
    const j = this.junctionAt(x, z, 4);
    if (j) return j.name;
    const r = this.roadAt(x, z);
    if (!r) return "Fuera de la vía";
    if (r.roundabout) return r.name ? `Rotonda (${r.name})` : "Rotonda";
    return r.name || "Calle sin nombre";
  }

  /** Push a circle out of building walls. Returns the correction, or null when clear. */
  pushOut(x: number, z: number, R: number): Vec2 | null {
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
      const j: NetJunction = { node, x: p.x, z: p.z, r, roundabout, name };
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
        const off = road.oneway ? Math.max(0, road.hw - NET.EDGE_MARGIN - NET.LANE_W) : road.hw / 2 - 0.1;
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

  private addLine(x: number, z: number, t: Vec2, road: NetRoad, junction: Junction | null, group: LightGroup, name: string) {
    this.stopLines.push({ x, z, tx: t.x, tz: t.z, hw: road.hw, junction, group, name });
    const { x: sx, z: sz } = this.postSpot(x, z, t, road.hw);
    const rotY = Math.atan2(-t.x, -t.z);
    if (junction) this.lightPosts.push({ junction, group, x: sx, z: sz, rotY });
    else this.signs.push({ kind: "stop", x: sx, z: sz, rotY });
  }

  /** Kerbside spot for a sign / signal post: right of the line, moved back if that would be on a carriageway. */
  private postSpot(x: number, z: number, t: Vec2, hw: number): Vec2 {
    for (const back of [0, 2, 4, 6, 9, 12]) {
      for (const extra of [0.9, 1.6, 2.4]) {
        const px = x - t.x * back - t.z * (hw + extra);
        const pz = z - t.z * back + t.x * (hw + extra);
        if (this.surfaceAt(px, pz) !== "road") return { x: px, z: pz };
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
            this.addLine(p.x - a.t.x * NET.LINE_BACK, p.z - a.t.z * NET.LINE_BACK, a.t, a.road, junction, groupOf(a.t), name);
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
            this.addLine(p.x, p.z, t, road, junction, groupOf(t), name);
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
        this.addLine(p.x, p.z, { x: tan.x * best.sign, z: tan.z * best.sign }, road, null, "A", road.name ? `STOP en ${road.name}` : "STOP");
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
      this.signs.push({ kind: "yield", x: spot.x, z: spot.z, rotY: Math.atan2(-t.x, -t.z) });
    }
  }

  private buildCrossings() {
    let i = 0;
    for (const [n, type] of this.raw.crossings) {
      if (type === 0 || !this.degree[n!]) continue;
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
      !this.lightPosts.some((l) => Math.abs(l.x - x) < 2 && Math.abs(l.z - z) < 2);
    const near = (list: Vec2[], x: number, z: number, d: number) => list.some((p) => Math.abs(p.x - x) < d && Math.abs(p.z - z) < d);
    for (const road of this.roads) {
      if (this.isFast(road) || road.roundabout || road.kind.endsWith("_link")) continue;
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
      if (road.roundabout) continue;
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
    const prefer = ["Rambla del Celler", "Avinguda de Rius i Taulet", "Passeig de Francesc Macià"];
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
  readonly stopFinder: StopFinder = (pts, step, length) => {
    const N = pts.length;
    const stops: PathStop[] = [];
    const crosses: PathCross[] = [];
    for (let i = 0; i < N; i++) {
      const p = pts[i]!;
      const q = pts[(i - 1 + N) % N]!;
      const dx = p.x - q.x;
      const dz = p.z - q.z;
      const dl = Math.hypot(dx, dz) || 1;
      for (const L of this.stopLines) {
        if (Math.abs(p.x - L.x) > 12 || Math.abs(p.z - L.z) > 12) continue;
        const a1 = (p.x - L.x) * L.tx + (p.z - L.z) * L.tz;
        const a0 = (q.x - L.x) * L.tx + (q.z - L.z) * L.tz;
        const lat = Math.abs((p.x - L.x) * -L.tz + (p.z - L.z) * L.tx);
        if (a0 < 0 && a1 >= 0 && lat < L.hw + 1 && (dx * L.tx + dz * L.tz) / dl > 0.6) {
          stops.push({ s: (i * step - 1 + length) % length, j: L.junction, group: L.group });
        }
      }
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
  routeBack(fromEdge: number, goal: number): number[] | null {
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
  buildLoops(count = 12): Path[] {
    if (this.loopCache) return this.loopCache;
    const rng = mulberry32(4207);
    const ok = this.edges.filter((e) => this.scc.has(e.from) && this.scc.has(e.to) && e.len > 15 && !e.road.roundabout);
    const fast = ok.filter((e) => e.road.kind === "motorway" || e.road.kind === "trunk");
    const loops: Path[] = [];
    let tries = 0;
    while (loops.length < count && tries++ < 200) {
      // a third of the loops start on the motorway so there is traffic there too
      const pool = fast.length && loops.length % 3 === 0 ? fast : ok;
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
      loops.push(buildPath(pts, 5, this.stopFinder));
    }
    this.loopCache = loops;
    return loops;
  }
}
