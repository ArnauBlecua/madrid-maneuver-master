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
import { buildLoops, circuitAIEnv, samplePath, type AIEnv, type Path } from "../traffic";
import { RoadNetwork, type NetJunction, type ParkedCar, type RawExtra, type RawMap, type StopLine } from "./network";
import { EXAM_ROUTE, type Leg } from "../route";
import { examVariantCount, rerouteExam, santCugatExam } from "./examRoute";
import santCugatRaw from "./santcugat.json";
import santCugatExtra from "./santcugat-extra.json";
import barcelonaRaw from "./barcelona.json";
import barcelonaExtra from "./barcelona-extra.json";
import madridRaw from "./madrid.json";
import madridExtra from "./madrid-extra.json";

export type MapId = "circuito" | "santcugat" | "barcelona" | "madrid";
/** Real-street areas (OpenStreetMap). */
export const REAL_MAPS = ["santcugat", "barcelona", "madrid"] as const;
export const isRealMap = (id: MapId) => id !== "circuito";

export const MAPS: { id: MapId; name: string }[] = [
  { id: "circuito", name: "Circuito de examen" },
  { id: "santcugat", name: "Sant Cugat del Vallès" },
  { id: "barcelona", name: "Barcelona · Eixample" },
  { id: "madrid", name: "Madrid · Retiro / Alcalá" },
];

export const MAP_DESCRIPTIONS: Record<MapId, string> = {
  circuito: "Circuito cerrado de prácticas con rotonda, cruces semafóricos y zona de estacionamiento regulado.",
  santcugat: "Calles reales con enlaces de autovía, glorietas con tráfico y desnivel natural.",
  barcelona: "Cuadrícula típica del Eixample con cruces con chaflán, giros continuos y densidad semafórica.",
  madrid: "Avenidas históricas, Puerta de Alcalá, parque del Retiro y zonas residenciales de Salamanca.",
};

export interface MapLandmark {
  name: string;
  type: "monument" | "roundabout" | "crossing" | "exam_start" | "park" | "service";
  x: number;
  z: number;
  description: string;
}

export const MAP_LANDMARKS: Record<MapId, MapLandmark[]> = {
  circuito: [
    { name: "Zona de salida DGT", type: "exam_start", x: PLAYER_START.x, z: PLAYER_START.z, description: "Punto de partida del examen práctico." },
    { name: "Glorieta Central", type: "roundabout", x: 0, z: 0, description: "Rotonda de doble carril con preferencia interior/exterior." },
    { name: "Cruce Semafórico Norte", type: "crossing", x: 0, z: -80, description: "Semáforo con fase ámbar y detección de paso." },
    { name: "Área de Estacionamiento en Línea", type: "service", x: 45, z: 20, description: "Espacio de prueba para maniobras de aparcamiento." },
  ],
  santcugat: [
    { name: "Enlace Autovía B-30 / AP-7", type: "service", x: 120, z: -150, description: "Carriles de aceleración y deceleración de alta velocidad." },
    { name: "Rotonda Can Sant Joan", type: "roundabout", x: -40, z: 80, description: "Glorieta distribuidora urbana con alta densidad de tráfico." },
    { name: "Paso de Peatones Estación", type: "crossing", x: 10, z: -25, description: "Cruce peatonal frecuentado cerca del intercambiador." },
    { name: "Parc Central", type: "park", x: -110, z: -60, description: "Zona verde residencial de baja velocidad (zona 30)." },
  ],
  barcelona: [
    { name: "Chaflán Eixample", type: "crossing", x: 0, z: 0, description: "Intersección octogonal con visibilidad ampliada y paso ciclista." },
    { name: "Avinguda Diagonal", type: "service", x: 140, z: -120, description: "Gran avenida con carriles bus/taxi segregados." },
    { name: "Passeig de Gràcia", type: "monument", x: -50, z: 40, description: "Eje modernista con semáforos repetidores sincronizados." },
  ],
  madrid: [
    { name: "Puerta de Alcalá", type: "monument", x: 0, z: 0, description: "Monumento neoclásico emblemático y gran rotonda distribuidora." },
    { name: "Parque del Retiro", type: "park", x: 80, z: 120, description: "Perímetro ajardinado con pasos de peatones regulados." },
    { name: "Calle de Alcalá", type: "service", x: -120, z: -40, description: "Arteria principal con pendiente constante y cruces continuos." },
    { name: "Barrio de Salamanca", type: "service", x: 60, z: -90, description: "Trazado ortogonal con zonas SER de estacionamiento." },
  ],
};

export interface ExamRouteInfo {
  legs: Leg[];
  start: { x: number; z: number; yaw: number };
  /** Name of the street where the exam starts (shown on the setup screen). */
  startName: string;
}

/** AI traffic density on real maps: metres between spawned vehicles along each loop. */
export const TRAFFIC = { FAST_SPACING: 120, PRIMARY_SPACING: 170, SECONDARY_SPACING: 210, TOWN_SPACING: 280, LOOPS: 18 };

export interface LightPostDef {
  junction: Junction;
  group: LightGroup;
  x: number;
  z: number;
  y?: number;
  rotY: number;
}

// Queries take an optional height `y` (the asker's level). The flat grid circuit ignores it.
export interface WorldMap {
  id: MapId;
  name: string;
  start: { x: number; z: number; yaw: number };
  surfaceAt(x: number, z: number, y?: number): Surface;
  expectedDir(x: number, z: number, y?: number): Vec2 | null;
  speedLimitAt(x: number, z: number, y?: number): number;
  locationName(x: number, z: number, y?: number): string;
  /** True on a roundabout carriageway (yield on entry, indicate on exit, counter-clockwise). */
  ringAt(x: number, z: number, y?: number): boolean;
  obstacles: AABB[];
  /** Extra collision against non-box walls (real building footprints). */
  pushOut?: (x: number, z: number, R: number, y?: number) => Vec2 | null;
  /** Road surface height under a point, keeping the level closest to `hint` (absent = flat map). */
  heightAt?: (x: number, z: number, hint: number) => number;
  /** Tunnel ceiling height above a point at level `y` (null outside tunnels). */
  ceilingAt?: (x: number, z: number, y: number) => number | null;
  /** Parapets / tunnel walls off ground level. */
  levelPush?: (x: number, z: number, R: number, y: number) => Vec2 | null;
  /** Railway fences: no driving on the ballast, while same-level road crossings remain open. */
  railPush?: (x: number, z: number, R: number, y: number) => Vec2 | null;
  /** Parked cars along the kerbs (static obstacles). */
  parked: ParkedCar[];
  /** Zebra crossings that have pedestrians. */
  crossings: Crossing[];
  lightPosts: LightPostDef[];
  loops(): Path[];
  /** [loop index, fraction along the loop, preferred share of the speed limit, on a fast road] */
  aiSpawns(): [number, number, number, boolean?][];
  aiEnv: AIEnv;
  /** Real-network rule data (null on the grid circuit, which uses its own junction boxes). */
  stopLines: StopLine[] | null;
  junctionAt?: (x: number, z: number, y?: number) => NetJunction | null;
  /** Real road network (pavement pedestrians walk on it); absent on the grid circuit. */
  network?: RoadNetwork;
  /** Exam itinerary `variant` (start point + legs; null when the area has none). */
  examRoute: (variant?: number) => ExamRouteInfo | null;
  /** Number of different exam itineraries (1 on the circuit). */
  examVariants: number;
  /** New legs from the car's position to the end of exam `variant` after a wrong turn (real maps). */
  rerouteExam?: (x: number, z: number, yaw: number, y: number, variant: number) => Leg[] | null;
  /** Distance from a point to the right-hand kerb for a car heading `yaw` (real maps; for pulling over). */
  kerbGap?: (x: number, z: number, yaw: number, y?: number) => number | null;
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
    parked: [],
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
    examRoute: () => ({ legs: EXAM_ROUTE, start: PLAYER_START, startName: "Avenida de Andalucía" }),
    examVariants: 1,
  };
  return circuit;
}

let network: RoadNetwork | null = null;
export function santCugatNetwork(): RoadNetwork {
  return (network ??= new RoadNetwork(santCugatRaw as unknown as RawMap, santCugatExtra as unknown as RawExtra));
}

let bcnNet: RoadNetwork | null = null;
export function barcelonaNetwork(): RoadNetwork {
  return (bcnNet ??= new RoadNetwork(barcelonaRaw as unknown as RawMap, barcelonaExtra as unknown as RawExtra));
}

let madNet: RoadNetwork | null = null;
export function madridNetwork(): RoadNetwork {
  return (madNet ??= new RoadNetwork(madridRaw as unknown as RawMap, madridExtra as unknown as RawExtra));
}

/** Road network of a real-street map (null on the circuit). */
export function networkFor(id: MapId): RoadNetwork | null {
  return id === "santcugat" ? santCugatNetwork() : id === "barcelona" ? barcelonaNetwork() : id === "madrid" ? madridNetwork() : null;
}

let santCugat: WorldMap | null = null;
export function santCugatMap(): WorldMap {
  return (santCugat ??= realMap("santcugat", "Sant Cugat del Vallès y autopistas", santCugatNetwork(), true));
}
let barcelona: WorldMap | null = null;
export function barcelonaMap(): WorldMap {
  return (barcelona ??= realMap("barcelona", "Barcelona · Eixample y Gràcia", barcelonaNetwork(), false));
}
let madrid: WorldMap | null = null;
export function madridMap(): WorldMap {
  return (madrid ??= realMap("madrid", "Madrid · Puerta de Alcalá, Retiro y Salamanca", madridNetwork(), false));
}

function realMap(id: MapId, name: string, net: RoadNetwork, hasExam: boolean): WorldMap {
  const ringAt = (x: number, z: number, y?: number) => net.onRoundabout(x, z, y);
  // keep the default exam's pull-over spot free of parked cars (other itineraries clear theirs per session)
  const exam = hasExam ? santCugatExam(net) : null;
  const pull = exam?.legs.find((l) => l.pullOver)?.target;
  let loops: Path[] | null = null;
  const getLoops = () => (loops ??= net.buildLoops(TRAFFIC.LOOPS));
  let spawns: [number, number, number, boolean?][] | null = null;

  // Spatial grid optimizations: cached obstacles array to avoid garbage collection cycles
  const cachedObstacles: AABB[] = [
    ...net.barriers,
    ...net.signs.map((s) => ({ x0: s.x - 0.08, x1: s.x + 0.08, z0: s.z - 0.08, z1: s.z + 0.08 })),
    ...net.lightPosts.map((l) => ({ x0: l.x - 0.12, x1: l.x + 0.12, z0: l.z - 0.12, z1: l.z + 0.12 })),
    ...net.lamps.map((l) => ({ x0: l.x - 0.12, x1: l.x + 0.12, z0: l.z - 0.12, z1: l.z + 0.12 })),
    ...net.streetTrees.map((t) => ({ x0: t.x - 0.3, x1: t.x + 0.3, z0: t.z - 0.3, z1: t.z + 0.3 })),
    ...net.busStops.map((b) => ({ x0: b.x - 0.9, x1: b.x + 0.9, z0: b.z - 0.9, z1: b.z + 0.9 })),
  ];

  return {
    id,
    name,
    start: net.start,
    surfaceAt: (x, z, y) => net.surfaceAt(x, z, y),
    expectedDir: (x, z, y) => net.expectedDir(x, z, y),
    speedLimitAt: (x, z, y) => net.speedLimitAt(x, z, y),
    locationName: (x, z, y) => net.locationName(x, z, y),
    ringAt,
    obstacles: cachedObstacles,
    network: net,
    pushOut: (x, z, R, y) => net.pushOut(x, z, R, y),
    heightAt: (x, z, hint) => net.heightAt(x, z, hint),
    levelPush: (x, z, R, y) => net.levelPush(x, z, R, y),
    railPush: (x, z, R, y) => net.railPush(x, z, R, y),
    ceilingAt: (x, z, y) => net.ceilingAt(x, z, y),
    parked: net.parkedCars(pull ? [pull] : []),
    crossings: net.pedCrossings,
    lightPosts: net.lightPosts,
    loops: getLoops,
    aiSpawns: () => {
      if (spawns) return spawns;
      // Traffic density follows the road hierarchy: faster, busier roads get shorter gaps.
      const paths = getLoops();
      const out: [number, number, number, boolean][] = [];
      const prefs = [0.86, 0.92, 0.88, 0.95, 0.84, 0.9, 0.97, 0.82];
      paths.forEach((l, i) => {
        let s = Math.ceil(((i * 37) % 90) / 8) * 8;
        let k = 0;
        while (s < l.length - 20) {
          const p = samplePath(l, s);
          const kind = net.roadAt(p.x, p.z, p.y)?.kind;
          const fast = kind === "motorway" || kind === "trunk";
          out.push([i, s / l.length, (prefs[(i + k++) % prefs.length] ?? 0.9), fast]);
          const spacing = fast
            ? TRAFFIC.FAST_SPACING
            : kind === "primary"
              ? TRAFFIC.PRIMARY_SPACING
              : kind === "secondary"
                ? TRAFFIC.SECONDARY_SPACING
                : TRAFFIC.TOWN_SPACING;
          // Preserve the original 8 m sampling grid while skipping positions that cannot spawn a car.
          s = Math.ceil((s + spacing) / 8) * 8;
        }
      });
      spawns = out;
      return spawns;
    },
    aiEnv: { limitAt: (x, z, y) => net.speedLimitAt(x, z, y), ringAt, passRoom: (x, z, yaw, y) => net.passRoom(x, z, yaw, y) },
    stopLines: net.stopLines,
    junctionAt: (x, z, y) => net.junctionAt(x, z, 0, y),
    examRoute: (variant = 0) => {
      if (!hasExam) return null;
      const plan = santCugatExam(net, variant) ?? exam;
      if (!plan) return null;
      return { legs: plan.legs, start: plan.start, startName: net.edges[plan.start.edge]?.road.name || "Sant Cugat" };
    },
    get examVariants() {
      return hasExam ? examVariantCount(net) : 0;
    },
    rerouteExam: (x, z, yaw, y, variant) => {
      const plan = hasExam ? (santCugatExam(net, variant) ?? exam) : null;
      const finalEdge = plan?.edges.at(-1);
      return finalEdge === undefined ? null : rerouteExam(net, x, z, yaw, y, finalEdge);
    },
    kerbGap: (x, z, yaw, y) => net.kerbGap(x, z, yaw, y),
  };
}

export function getMap(id: MapId): WorldMap {
  return id === "santcugat" ? santCugatMap() : id === "barcelona" ? barcelonaMap() : id === "madrid" ? madridMap() : circuitMap();
}

export const MAP_BADGES: Record<MapId, { tag: string; icon: string; bg: string }> = {
  circuito: { tag: "EXAMEN DGT", icon: "🏁", bg: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" },
  santcugat: { tag: "DESNIVEL Y AUTOVÍA", icon: "🛣️", bg: "border-sky-500/30 bg-sky-500/10 text-sky-400" },
  barcelona: { tag: "CHAFLANES Y CRUCES", icon: "🏛️", bg: "border-amber-500/30 bg-amber-500/10 text-amber-400" },
  madrid: { tag: "ROTONDA Y PARQUE", icon: "👑", bg: "border-rose-500/30 bg-rose-500/10 text-rose-400" },
};

export const MAP_ATTRIBUTION = "Calles y huellas de edificios: © colaboradores de OpenStreetMap (ODbL) · openstreetmap.org · Licencia: openstreetmap.org/copyright";
