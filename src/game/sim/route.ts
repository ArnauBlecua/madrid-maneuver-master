import { R_LANE, type Vec2 } from "./world";

/** Where a manoeuvre happens, for the on-screen arrow and distance (real-street routes). */
export interface Cue {
  x: number;
  z: number;
  kind: "left" | "right" | "roundabout" | "pullover";
  /** Roundabout exit number (1 = first). */
  exit?: number;
  /** Street the manoeuvre leads into. */
  street?: string | undefined;
}

export interface Leg {
  text: string;
  target: Vec2;
  radius: number;
  path: Vec2[]; // planned driving line, used to detect deviations
  park?: boolean;
  /** Final leg on real maps: stop at the right-hand kerb near the target. */
  pullOver?: boolean;
  /** Manoeuvres of this leg in driving order (usually one; two when merged). */
  cues?: Cue[];
}

/** Arc length of the nearest point of a polyline to `q`, the distance to it and the polyline length. */
export function progressOn(q: Vec2, pts: Vec2[]): { s: number; d: number; total: number } {
  let best = Infinity;
  let bestS = 0;
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const l = Math.hypot(abx, abz);
    const t = l > 0 ? Math.max(0, Math.min(1, ((q.x - a.x) * abx + (q.z - a.z) * abz) / (l * l))) : 0;
    const d = Math.hypot(q.x - (a.x + abx * t), q.z - (a.z + abz * t));
    if (d < best) {
      best = d;
      bestS = acc + l * t;
    }
    acc += l;
  }
  return { s: bestS, d: best, total: acc };
}

/** Points on the roundabout driving line, angles in degrees counter-clockwise from east on the map. */
function arc(fromDeg: number, toDeg: number): Vec2[] {
  const pts: Vec2[] = [];
  for (let d = fromDeg; d <= toDeg + 0.01; d += 15) {
    const r = (d * Math.PI) / 180;
    pts.push({ x: R_LANE * Math.cos(r), z: -R_LANE * Math.sin(r) });
  }
  return pts;
}

const p = (x: number, z: number): Vec2 => ({ x, z });

export const EXAM_ROUTE: Leg[] = [
  {
    text: "Buenos días. Comenzamos el examen. Inicie la marcha y continúe recto por la Avenida de Andalucía.",
    target: p(-122, 30),
    radius: 9,
    path: [p(-122, -60), p(-122, 30)],
  },
  {
    text: "En el próximo cruce, gire a la izquierda.",
    target: p(-90, 122),
    radius: 9,
    path: [p(-122, 30), p(-122, 122), p(-90, 122)],
  },
  {
    text: "Atención al paso de peatones. En el siguiente cruce, gire a la izquierda hacia la Calle Mayor.",
    target: p(2, 90),
    radius: 9,
    path: [p(-90, 122), p(2, 122), p(2, 90)],
  },
  {
    text: "En la rotonda, tome la segunda salida.",
    target: p(2, -40),
    radius: 9,
    path: [p(2, 90), p(2, 17), ...arc(-90, 90), p(2, -17), p(2, -40)],
  },
  {
    text: "En el semáforo, gire a la derecha hacia la Calle del Sol.",
    target: p(40, -118),
    radius: 9,
    path: [p(2, -40), p(2, -118), p(40, -118)],
  },
  {
    text: "Continúe recto y, al final de la calle, gire a la derecha.",
    target: p(118, -80),
    radius: 9,
    path: [p(40, -118), p(118, -118), p(118, -80)],
  },
  {
    text: "En el semáforo, gire a la derecha hacia la Gran Vía.",
    target: p(85, -2),
    radius: 9,
    path: [p(118, -80), p(118, -2), p(85, -2)],
  },
  {
    text: "En la rotonda, tome la segunda salida.",
    target: p(-40, -2),
    radius: 9,
    path: [p(85, -2), p(17, -2), ...arc(0, 180), p(-17, -2), p(-40, -2)],
  },
  {
    text: "En la señal de STOP, deténgase por completo y gire a la izquierda.",
    target: p(-122, 40),
    radius: 9,
    path: [p(-40, -2), p(-122, -2), p(-122, 40)],
  },
  {
    text: "Cuando sea posible, estacione el vehículo en el hueco libre de la zona de aparcamiento, a su derecha.",
    target: p(-125.5, 74),
    radius: 4,
    path: [p(-122, 40), p(-122, 66), p(-125.5, 74), p(-125.5, 82)],
    park: true,
  },
];

export const ROUTE_DEVIATION_M = 16;

export function distToPolyline(q: Vec2, pts: Vec2[]): number {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const len2 = abx * abx + abz * abz || 1;
    const t = Math.max(0, Math.min(1, ((q.x - a.x) * abx + (q.z - a.z) * abz) / len2));
    const d = Math.hypot(q.x - (a.x + abx * t), q.z - (a.z + abz * t));
    if (d < best) best = d;
  }
  return best;
}
