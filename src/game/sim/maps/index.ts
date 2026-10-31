// Selectable driving areas. The Game talks to the active map only through WorldMap.
import {
  CROSSINGS,
  PLAYER_START,
  R_OUT,
  armGroup,
  expectedDir,
  getLightPosts,
  getObstacles,
  locationName,
  speedLimitAt,
  surfaceAt,
  type AABB,
  type Crossing,
  type Junction,
  type LightGroup,
  type Surface,
  type Vec2,
} from "../world";
import { buildLoops, circuitAIEnv, type AIEnv, type Path } from "../traffic";
import { RoadNetwork, type NetJunction, type RawMap, type StopLine } from "./network";
import { EXAM_ROUTE, type Leg } from "../route";
import { santCugatExam } from "./examRoute";
import santCugatRaw from "./santcugat.json";

export type MapId = "circuito" | "santcugat";

export interface LightPostDef {
  junction: Junction;
  group: LightGroup;
  x: number;
  z: number;
  rotY: number;
}

export interface WorldMap {
  id: MapId;
  name: string;
  start: { x: number; z: number; yaw: number };
  surfaceAt(x: number, z: number): Surface;
  expectedDir(x: number, z: number): Vec2 | null;
  speedLimitAt(x: number, z: number): number;
  locationName(x: number, z: number): string;
  /** True on a roundabout carriageway (yield on entry, indicate on exit, counter-clockwise). */
  ringAt(x: number, z: number): boolean;
  obstacles: AABB[];
  /** Extra collision against non-box walls (real building footprints). */
  pushOut?: (x: number, z: number, R: number) => Vec2 | null;
  /** Zebra crossings that have pedestrians. */
  crossings: Crossing[];
  lightPosts: LightPostDef[];
  loops(): Path[];
  /** [loop index, fraction along the loop, preferred share of the speed limit] */
  aiSpawns(): [number, number, number][];
  aiEnv: AIEnv;
  /** Real-network rule data (null on the grid circuit, which uses its own junction boxes). */
  stopLines: StopLine[] | null;
  junctionAt?: (x: number, z: number) => NetJunction | null;
  /** Real road network (pavement pedestrians walk on it); absent on the grid circuit. */
  network?: RoadNetwork;
  /** Exam itinerary (null when the area has none). */
  examRoute: () => Leg[] | null;
  /** Distance from a point to the right-hand kerb for a car heading `yaw` (real maps; for pulling over). */
  kerbGap?: (x: number, z: number, yaw: number) => number | null;
}

let circuit: WorldMap | null = null;
export function circuitMap(): WorldMap {
  if (circuit) return circuit;
  let loops: Path[] | null = null;
  circuit = {
    id: "circuito",
    name: "Circuito de práctica",
    start: PLAYER_START,
    surfaceAt,
    expectedDir,
    speedLimitAt,
    locationName,
    ringAt: (x, z) => Math.hypot(x, z) < R_OUT,
    obstacles: getObstacles(),
    crossings: CROSSINGS,
    lightPosts: getLightPosts().map((p) => ({ junction: p.junction, group: armGroup(p.junction, p.arm), x: p.x, z: p.z, rotY: p.rotY })),
    loops: () => (loops ??= buildLoops()),
    aiSpawns: () => [
      [0, 0, 0.85],
      [0, 0.5, 0.9],
      [1, 0.2, 0.88],
      [1, 0.7, 0.92],
      [2, 0.08, 0.86],
      [2, 0.58, 0.9],
    ],
    aiEnv: circuitAIEnv,
    stopLines: null,
    examRoute: () => EXAM_ROUTE,
  };
  return circuit;
}

let network: RoadNetwork | null = null;
export function santCugatNetwork(): RoadNetwork {
  return (network ??= new RoadNetwork(santCugatRaw as unknown as RawMap));
}

let santCugat: WorldMap | null = null;
export function santCugatMap(): WorldMap {
  if (santCugat) return santCugat;
  const net = santCugatNetwork();
  const ringAt = (x: number, z: number) => net.onRoundabout(x, z);
  santCugat = {
    id: "santcugat",
    name: "Sant Cugat del Vallès y autopistas",
    start: net.start,
    surfaceAt: (x, z) => net.surfaceAt(x, z),
    expectedDir: (x, z) => net.expectedDir(x, z),
    speedLimitAt: (x, z) => net.speedLimitAt(x, z),
    locationName: (x, z) => net.locationName(x, z),
    ringAt,
    obstacles: [
      ...net.barriers,
      ...net.signs.map((s) => ({ x0: s.x - 0.08, x1: s.x + 0.08, z0: s.z - 0.08, z1: s.z + 0.08 })),
      ...net.lightPosts.map((l) => ({ x0: l.x - 0.12, x1: l.x + 0.12, z0: l.z - 0.12, z1: l.z + 0.12 })),
      ...net.lamps.map((l) => ({ x0: l.x - 0.12, x1: l.x + 0.12, z0: l.z - 0.12, z1: l.z + 0.12 })),
      ...net.streetTrees.map((t) => ({ x0: t.x - 0.3, x1: t.x + 0.3, z0: t.z - 0.3, z1: t.z + 0.3 })),
    ],
    network: net,
    pushOut: (x, z, R) => net.pushOut(x, z, R),
    crossings: net.pedCrossings,
    lightPosts: net.lightPosts,
    loops: () => net.buildLoops(),
    aiSpawns: () => {
      const loops = net.buildLoops();
      const out: [number, number, number][] = [];
      const prefs = [0.86, 0.92, 0.88, 0.95, 0.84, 0.9];
      loops.forEach((l, i) => {
        const n = Math.max(2, Math.min(5, Math.round(l.length / 450)));
        for (let k = 0; k < n; k++) out.push([i, (k + i * 0.13) / n, prefs[(i + k) % prefs.length]!]);
      });
      return out;
    },
    aiEnv: { limitAt: (x, z) => net.speedLimitAt(x, z), ringAt },
    stopLines: net.stopLines,
    junctionAt: (x, z) => net.junctionAt(x, z),
    examRoute: () => santCugatExam(net)?.legs ?? null,
    kerbGap: (x, z, yaw) => net.kerbGap(x, z, yaw),
  };
  return santCugat;
}

export function getMap(id: MapId): WorldMap {
  return id === "santcugat" ? santCugatMap() : circuitMap();
}

export const MAP_ATTRIBUTION = "Calles y edificios: © colaboradores de OpenStreetMap (ODbL)";
