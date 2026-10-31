// City layout and spatial queries. Pure TypeScript: no React, no three.js.
// Conventions: X = east, Z = south, yaw 0 faces +Z, forward = (sin yaw, cos yaw),
// right = (-cos yaw, sin yaw). Right-hand traffic (Spain).

export interface Vec2 {
  x: number;
  z: number;
}

export const EXT = 120; // roads run from -EXT to EXT
export const GRID = [-120, 0, 120] as const;
export const RW = 4; // road half width (two lanes of 4 m)
export const LANE_OFF = 2; // lane center offset from road center
export const SW = 3; // sidewalk width
export const JH = 6.5; // junction half size (box with corner fillets)
export const R_IN = 8; // roundabout island radius
export const R_OUT = 16; // roundabout outer edge
export const R_LANE = 12; // roundabout driving line
export const WORLD_HALF = 160;

export type Axis = "v" | "h";
export interface Road {
  id: string;
  axis: Axis; // v: runs north-south at x = c; h: runs east-west at z = c
  c: number;
  name: string;
}

export const ROADS: Road[] = [
  { id: "v-120", axis: "v", c: -120, name: "Avenida de Andalucía" },
  { id: "v0", axis: "v", c: 0, name: "Calle Mayor" },
  { id: "v120", axis: "v", c: 120, name: "Calle de Alcalá" },
  { id: "h-120", axis: "h", c: -120, name: "Calle del Sol" },
  { id: "h0", axis: "h", c: 0, name: "Gran Vía" },
  { id: "h120", axis: "h", c: 120, name: "Paseo del Prado" },
];

export function roadById(id: string): Road {
  const r = ROADS.find((r) => r.id === id);
  if (!r) throw new Error(`road ${id}`);
  return r;
}

export type Arm = "N" | "S" | "E" | "W";
export const ARM_VEC: Record<Arm, Vec2> = {
  N: { x: 0, z: -1 },
  S: { x: 0, z: 1 },
  E: { x: 1, z: 0 },
  W: { x: -1, z: 0 },
};

export type JunctionType = "light" | "stop" | "corner" | "roundabout";
export type LightGroup = "A" | "B";
export type LightColor = "green" | "amber" | "red";

export interface Junction {
  id: string;
  x: number;
  z: number;
  type: JunctionType;
  arms: Arm[];
  stem: Arm | null; // controlled minor arm (STOP) or phase-B arm (lights)
  lightOffset: number;
  name: string;
}

function buildJunctions(): Junction[] {
  const out: Junction[] = [];
  for (const x of GRID) {
    for (const z of GRID) {
      const arms: Arm[] = [];
      if (z > -EXT) arms.push("N");
      if (z < EXT) arms.push("S");
      if (x < EXT) arms.push("E");
      if (x > -EXT) arms.push("W");
      let type: JunctionType = "corner";
      let stem: Arm | null = null;
      let lightOffset = 0;
      if (x === 0 && z === 0) type = "roundabout";
      else if (x === 0 && z === -120) { type = "light"; stem = "S"; lightOffset = 0; }
      else if (x === 120 && z === 0) { type = "light"; stem = "W"; lightOffset = 11; }
      else if (x === 0 && z === 120) { type = "stop"; stem = "N"; }
      else if (x === -120 && z === 0) { type = "stop"; stem = "E"; }
      const vName = ROADS.find((r) => r.axis === "v" && r.c === x)!.name;
      const hName = ROADS.find((r) => r.axis === "h" && r.c === z)!.name;
      out.push({
        id: `j${x}_${z}`,
        x,
        z,
        type,
        arms,
        stem,
        lightOffset,
        name: type === "roundabout" ? "Glorieta de la Constitución" : `Cruce de ${vName} con ${hName}`,
      });
    }
  }
  return out;
}

export const JUNCTIONS: Junction[] = buildJunctions();
export const ROUNDABOUT = JUNCTIONS.find((j) => j.type === "roundabout")!;

// ---------- Traffic lights ----------
export const LIGHT_TIMING = { green: 12, amber: 3, allRed: 2 };
const HALF_CYCLE = LIGHT_TIMING.green + LIGHT_TIMING.amber + LIGHT_TIMING.allRed;

export function lightState(j: Junction, group: LightGroup, t: number): LightColor {
  const T = HALF_CYCLE * 2;
  let p = (((t + j.lightOffset) % T) + T) % T;
  if (group === "B") p = (p - HALF_CYCLE + T) % T;
  if (p < LIGHT_TIMING.green) return "green";
  if (p < LIGHT_TIMING.green + LIGHT_TIMING.amber) return "amber";
  return "red";
}

export function armGroup(j: Junction, arm: Arm): LightGroup {
  return arm === j.stem ? "B" : "A";
}

/** Arm a vehicle is coming from, given its direction of travel. */
export function travelArm(t: Vec2): Arm {
  if (Math.abs(t.x) > Math.abs(t.z)) return t.x > 0 ? "W" : "E";
  return t.z > 0 ? "N" : "S";
}

export function junctionAt(x: number, z: number, pad = 0): Junction | null {
  for (const j of JUNCTIONS) {
    if (j.type === "roundabout") continue;
    if (Math.abs(x - j.x) < JH + pad && Math.abs(z - j.z) < JH + pad) return j;
  }
  return null;
}

// ---------- Parking bays ----------
export interface Space {
  x: number;
  z: number;
  free: boolean;
}
export interface Bay {
  id: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  spaces: Space[];
}

export const BAYS: Bay[] = [
  {
    id: "west",
    x0: -127,
    x1: -124,
    z0: 50,
    z1: 104,
    spaces: Array.from({ length: 9 }, (_, i) => ({ x: -125.5, z: 53 + i * 6, free: i === 3 || i === 4 })),
  },
  {
    id: "east",
    x0: 124,
    x1: 127,
    z0: -100,
    z1: -40,
    spaces: Array.from({ length: 10 }, (_, i) => ({ x: 125.5, z: -97 + i * 6, free: i === 4 || i === 7 })),
  },
];

/** Where the car's center must end up for a valid parking manoeuvre. */
export const PARK_TARGET = { x0: -126.4, x1: -124.6, z0: 69.8, z1: 78.2 };

// ---------- Pedestrian crossings ----------
export interface Crossing {
  id: string;
  road?: Road; // circuit crossings only
  along: number;
  x: number;
  z: number;
  /** Unit road direction through the crossing. */
  tx: number;
  tz: number;
  /** Road half width at the crossing. */
  hw: number;
}

function mkCrossing(id: string, roadId: string, along: number): Crossing {
  const road = roadById(roadId);
  return road.axis === "v"
    ? { id, road, along, x: road.c, z: along, tx: 0, tz: 1, hw: RW }
    : { id, road, along, x: along, z: road.c, tx: 1, tz: 0, hw: RW };
}

export const CROSSINGS: Crossing[] = [
  mkCrossing("c1", "h120", -60),
  mkCrossing("c2", "h0", 60),
  mkCrossing("c3", "v0", -60),
  mkCrossing("c4", "h-120", 60),
  mkCrossing("c5", "v-120", -40),
];
export const CROSSING_HALF = 2; // half length of zebra along the road

/** Position in crossing-local coordinates: along (road direction) and cross (across the road). */
export function crossingLocal(c: Crossing, x: number, z: number) {
  const dx = x - c.x;
  const dz = z - c.z;
  return { along: dx * c.tx + dz * c.tz, cross: dx * c.tz - dz * c.tx };
}

// ---------- Speed limits ----------
export interface SpeedZone {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  limit: number;
  name: string;
}
export const DEFAULT_LIMIT = 50;
export const SPEED_ZONES: SpeedZone[] = [
  { x0: -126, x1: -6.5, z0: 114, z1: 126, limit: 30, name: "Zona escolar" },
  { x0: -6, x1: 6, z0: -113.5, z1: -19, limit: 40, name: "Calle Mayor" },
];

export function speedLimitAt(x: number, z: number): number {
  for (const s of SPEED_ZONES) if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) return s.limit;
  return DEFAULT_LIMIT;
}

// ---------- Surfaces ----------
export type Surface = "road" | "sidewalk" | "island" | "block";

function inBay(x: number, z: number) {
  return BAYS.some((b) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1);
}

export function surfaceAt(x: number, z: number): Surface {
  const r = Math.hypot(x, z);
  if (r < R_OUT) return r < R_IN ? "island" : "road";
  for (const road of ROADS) {
    const d = road.axis === "v" ? Math.abs(x - road.c) : Math.abs(z - road.c);
    const along = road.axis === "v" ? z : x;
    if (d <= RW && Math.abs(along) <= EXT + RW) return "road";
  }
  for (const j of JUNCTIONS) {
    if (j.type === "roundabout") continue;
    const dx = x - j.x;
    const dz = z - j.z;
    if (Math.abs(dx) <= JH && Math.abs(dz) <= JH) {
      const hArm: Arm = dx > 0 ? "E" : "W";
      const vArm: Arm = dz > 0 ? "S" : "N";
      if (j.arms.includes(hArm) && j.arms.includes(vArm)) return "road";
    }
  }
  if (inBay(x, z)) return "road";
  if (r < R_OUT + SW) return "sidewalk";
  for (const road of ROADS) {
    const d = road.axis === "v" ? Math.abs(x - road.c) : Math.abs(z - road.c);
    const along = road.axis === "v" ? z : x;
    if (d <= RW + SW && Math.abs(along) <= EXT + RW + SW) return "sidewalk";
  }
  return "block";
}

/** Legal direction of travel at a point, or null where any direction is fine. */
export function expectedDir(x: number, z: number): Vec2 | null {
  const r = Math.hypot(x, z);
  if (r < R_OUT && r > R_IN) return { x: z / r, z: -x / r }; // counter-clockwise on the map
  if (r < R_OUT + 5) return null;
  if (junctionAt(x, z, 1)) return null;
  for (const road of ROADS) {
    if (road.axis === "v") {
      const d = x - road.c;
      if (Math.abs(d) <= RW && Math.abs(z) <= EXT && Math.abs(d) > 0.4) return d < 0 ? ARM_VEC.S : ARM_VEC.N;
    } else {
      const d = z - road.c;
      if (Math.abs(d) <= RW && Math.abs(x) <= EXT && Math.abs(d) > 0.4) return d > 0 ? ARM_VEC.E : ARM_VEC.W;
    }
  }
  return null;
}

export function locationName(x: number, z: number): string {
  if (Math.hypot(x, z) < R_OUT + 8) return ROUNDABOUT.name;
  const j = junctionAt(x, z, 5);
  if (j) return j.name;
  if (inBay(x, z)) return "Zona de aparcamiento";
  let best: Road | null = null;
  let bd = Infinity;
  for (const road of ROADS) {
    const d = road.axis === "v" ? Math.abs(x - road.c) : Math.abs(z - road.c);
    const along = road.axis === "v" ? z : x;
    if (Math.abs(along) <= EXT + 8 && d < bd) {
      bd = d;
      best = road;
    }
  }
  if (best && bd < 12) return best.name;
  return "Fuera de la vía";
}

// ---------- Deterministic decoration (buildings, trees, parked cars) ----------
export function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface AABB {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
export interface Building extends AABB {
  h: number;
  color: string;
  trim: string;
}

const FACADES = ["#ecdcb4", "#dca36b", "#f3e9d4", "#c98a5c", "#efe0a6", "#e7c6a3", "#bfc9b2", "#f5f0e6", "#d9b58c", "#e9b98f"];
const TRIMS = ["#f7f3ea", "#8b5a3c", "#efe6d2", "#6f6a62"];

function genBuildings(): Building[] {
  const rng = mulberry32(20261031);
  const out: Building[] = [];
  const push = (x0: number, x1: number, z0: number, z1: number) => {
    const cx = Math.max(x0, Math.min(0, x1));
    const cz = Math.max(z0, Math.min(0, z1));
    if (Math.hypot(cx, cz) < 30) return; // plaza around the roundabout
    const floors = 3 + Math.floor(rng() * 5);
    out.push({
      x0, x1, z0, z1,
      h: floors * 3.2 + 1.4,
      color: FACADES[Math.floor(rng() * FACADES.length)]!,
      trim: TRIMS[Math.floor(rng() * TRIMS.length)]!,
    });
  };
  const split = (a: number, b: number): [number, number][] => {
    const lots: [number, number][] = [];
    let p = a;
    while (b - p > 0.1) {
      let w = 9 + rng() * 8;
      if (b - p - w < 7) w = b - p;
      lots.push([p, p + w]);
      p += w;
    }
    return lots;
  };
  const S = 9; // setback from road center
  const D = 16;
  for (const [a, b] of [[-120, 0], [0, 120]] as const) {
    for (const [c, d] of [[-120, 0], [0, 120]] as const) {
      const x0 = a + S, x1 = b - S, z0 = c + S, z1 = d - S;
      for (const [l0, l1] of split(x0, x1)) push(l0, l1, z0, z0 + D);
      for (const [l0, l1] of split(x0, x1)) push(l0, l1, z1 - D, z1);
      for (const [l0, l1] of split(z0 + D, z1 - D)) push(x0, x0 + D, l0, l1);
      for (const [l0, l1] of split(z0 + D, z1 - D)) push(x1 - D, x1, l0, l1);
    }
  }
  const O0 = EXT + S, O1 = EXT + S + 20;
  for (const [l0, l1] of split(-O1, O1)) { push(l0, l1, -O1, -O0); push(l0, l1, O0, O1); }
  for (const [l0, l1] of split(-O0, O0)) { push(-O1, -O0, l0, l1); push(O0, O1, l0, l1); }
  return out;
}

export const BUILDINGS: Building[] = genBuildings();

export interface ParkedCar {
  x: number;
  z: number;
  yaw: number;
  color: string;
}
const CAR_COLORS = ["#b0262c", "#1f3f7a", "#d8d8d8", "#2b2b2b", "#6d7b84", "#2f6b3f", "#c7a24a", "#8a1f4b", "#e9e4d8"];

function genParked(): ParkedCar[] {
  const rng = mulberry32(77);
  const out: ParkedCar[] = [];
  for (const bay of BAYS) {
    for (const s of bay.spaces) {
      if (s.free) continue;
      out.push({ x: s.x, z: s.z, yaw: bay.id === "west" ? 0 : Math.PI, color: CAR_COLORS[Math.floor(rng() * CAR_COLORS.length)]! });
    }
  }
  return out;
}
export const PARKED: ParkedCar[] = genParked();

function genTrees(): Vec2[] {
  const out: Vec2[] = [];
  const off = RW + 2.4;
  for (const road of ROADS) {
    for (let a = -EXT + 14; a <= EXT - 14; a += 16) {
      for (const side of [-1, 1]) {
        const p: Vec2 = road.axis === "v" ? { x: road.c + side * off, z: a } : { x: a, z: road.c + side * off };
        if (Math.hypot(p.x, p.z) < 30) continue;
        if (junctionAt(p.x, p.z, 10)) continue;
        if (CROSSINGS.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 9)) continue;
        if (BAYS.some((b) => p.x >= b.x0 - 3 && p.x <= b.x1 + 3 && p.z >= b.z0 - 3 && p.z <= b.z1 + 3)) continue;
        if (Math.abs(p.x) > EXT + 1 || Math.abs(p.z) > EXT + 1) {
          // outer side of the perimeter: keep, buildings start further out
        }
        out.push(p);
      }
    }
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    out.push({ x: sx * 16, z: sz * 16 }, { x: sx * 24, z: sz * 13 }, { x: sx * 13, z: sz * 24 }, { x: sx * 23, z: sz * 23 });
  }
  return out.filter((p) => !SIGN_SPOTS_CACHE().some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 3));
}

// ---------- Signs and traffic light posts ----------
export type SignKind = "stop" | "yield" | "speed" | "crossing" | "roundabout" | "parking";
export interface SignDef {
  kind: SignKind;
  value?: number;
  x: number;
  z: number;
  /** Ground height of the post (signs on bridges / ramps). */
  y?: number;
  rotY: number;
}
export interface LightPost {
  junction: Junction;
  arm: Arm;
  x: number;
  z: number;
  rotY: number;
}

function placeForTravel(cx: number, cz: number, t: Vec2, sideOff: number) {
  const right = { x: -t.z, z: t.x };
  return { x: cx + right.x * sideOff, z: cz + right.z * sideOff, rotY: Math.atan2(-t.x, -t.z) };
}

function approachPlace(j: Junction, arm: Arm, dist: number, sideOff = RW + 1.3) {
  const a = ARM_VEC[arm];
  const t = { x: -a.x, z: -a.z };
  return placeForTravel(j.x + a.x * dist, j.z + a.z * dist, t, sideOff);
}

function roadPlace(roadId: string, along: number, dir: 1 | -1, sideOff = RW + 1.3) {
  const road = roadById(roadId);
  const t = road.axis === "v" ? { x: 0, z: dir } : { x: dir, z: 0 };
  const c = road.axis === "v" ? { x: road.c, z: along } : { x: along, z: road.c };
  return placeForTravel(c.x, c.z, t, sideOff);
}

function genSigns(): SignDef[] {
  const out: SignDef[] = [];
  for (const j of JUNCTIONS) {
    if (j.type === "stop" && j.stem) out.push({ kind: "stop", ...approachPlace(j, j.stem, JH + 1.2) });
    if (j.type === "roundabout")
      for (const arm of j.arms) {
        out.push({ kind: "yield", ...approachPlace(j, arm, R_OUT + 3) });
        out.push({ kind: "roundabout", ...approachPlace(j, arm, R_OUT + 22) });
      }
  }
  out.push({ kind: "speed", value: 30, ...roadPlace("h120", -108, 1) });
  out.push({ kind: "speed", value: 30, ...roadPlace("h120", -10, -1) });
  out.push({ kind: "speed", value: 50, ...roadPlace("h120", 10, 1) });
  out.push({ kind: "speed", value: 40, ...roadPlace("v0", -24, -1) });
  out.push({ kind: "speed", value: 40, ...roadPlace("v0", -108, 1) });
  out.push({ kind: "speed", value: 50, ...roadPlace("h0", 104, -1) });
  out.push({ kind: "speed", value: 50, ...roadPlace("v-120", -100, 1) });
  out.push({ kind: "speed", value: 50, ...roadPlace("v120", -104, 1) });
  for (const c of CROSSINGS) {
    for (const dir of [1, -1] as const) out.push({ kind: "crossing", ...roadPlace(c.road!.id, c.along - dir * 4, dir) });
  }
  out.push({ kind: "parking", x: -128.4, z: 47, rotY: Math.PI });
  return out;
}

let signCache: SignDef[] | null = null;
function SIGN_SPOTS_CACHE(): SignDef[] {
  if (!signCache) signCache = genSigns();
  return signCache;
}
export function getSigns(): SignDef[] {
  return SIGN_SPOTS_CACHE();
}

export function getLightPosts(): LightPost[] {
  const out: LightPost[] = [];
  for (const j of JUNCTIONS) {
    if (j.type !== "light") continue;
    for (const arm of j.arms) out.push({ junction: j, arm, ...approachPlace(j, arm, JH + 0.8) });
  }
  return out;
}

let treeCache: Vec2[] | null = null;
export function getTrees(): Vec2[] {
  if (!treeCache) treeCache = genTrees();
  return treeCache;
}

// ---------- Collision obstacles ----------
let obstacleCache: AABB[] | null = null;
export function getObstacles(): AABB[] {
  if (obstacleCache) return obstacleCache;
  const out: AABB[] = BUILDINGS.map((b) => ({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1 }));
  for (const p of PARKED) out.push({ x0: p.x - 0.95, x1: p.x + 0.95, z0: p.z - 2.15, z1: p.z + 2.15 });
  for (const t of getTrees()) out.push({ x0: t.x - 0.3, x1: t.x + 0.3, z0: t.z - 0.3, z1: t.z + 0.3 });
  for (const s of getSigns()) out.push({ x0: s.x - 0.08, x1: s.x + 0.08, z0: s.z - 0.08, z1: s.z + 0.08 });
  for (const l of getLightPosts()) out.push({ x0: l.x - 0.12, x1: l.x + 0.12, z0: l.z - 0.12, z1: l.z + 0.12 });
  out.push({ x0: -3.2, x1: 3.2, z0: -3.2, z1: 3.2 }); // fountain
  const W = WORLD_HALF;
  out.push({ x0: -W - 5, x1: W + 5, z0: -W - 5, z1: -W }, { x0: -W - 5, x1: W + 5, z0: W, z1: W + 5 });
  out.push({ x0: -W - 5, x1: -W, z0: -W, z1: W }, { x0: W, x1: W + 5, z0: -W, z1: W });
  obstacleCache = out;
  return out;
}

export const PLAYER_START = { x: -122, z: -60, yaw: 0 };
