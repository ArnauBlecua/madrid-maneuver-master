// Exam route on a real road network: a legal itinerary through named streets, turned into
// examiner instructions (turns, roundabout exits) and a final pull-over at the right-hand kerb.
// Pure TypeScript. The itinerary is generated deterministically from the map data.
import { mulberry32, type Vec2 } from "../world";
import { wrapAngle } from "../vehicle";
import type { Cue, Leg } from "../route";
import { MinHeap, type Edge, type RoadNetwork } from "./network";

export interface ExamFeatures {
  length: number;
  roundabouts: number;
  lights: number;
  stops: number;
  turns: number;
}

export interface ExamPlan {
  edges: number[];
  legs: Leg[];
  features: ExamFeatures;
  start: ExamStart;
}

/** Streets the itinerary is built around (main roads of the centre). */
const WAYPOINT_STREETS = [
  "Avinguda de Rius i Taulet",
  "Avinguda de Cerdanyola",
  "Passeig de Francesc Macià",
  "Avinguda de Lluís Companys",
  "Rambla de Ribatallada",
  "Avinguda de la Torre Blanca",
  "Carrer de Ventura Gassol",
  "Avinguda Pla del Vinyet",
  "Rambla del Celler",
  "Avinguda de l'Enllaç",
];

export const EXAM_TARGET = { minLength: 1500, maxLength: 3400, idealLength: 2400 };

const ORDINAL = ["primera", "segunda", "tercera", "cuarta", "quinta", "sexta"];
const ORDINAL_M = ["próximo", "segundo", "tercer", "cuarto"];

function polyLen(pts: Vec2[]) {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.z - pts[i - 1]!.z);
  return l;
}

/** Heading leaving the start of a polyline / arriving at its end, measured over `d` metres. */
function headingOut(pts: Vec2[], d = 8) {
  const a = pts[0]!;
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    acc += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.z - pts[i - 1]!.z);
    if (acc >= d || i === pts.length - 1) return Math.atan2(pts[i]!.x - a.x, pts[i]!.z - a.z);
  }
  return 0;
}
function headingIn(pts: Vec2[], d = 8) {
  return headingOut([...pts].reverse(), d) + Math.PI;
}

function streetName(e: Edge) {
  return e.road.name || "la calle sin nombre";
}

/** Points of the route from the start position (part of the first edge is skipped). */
export function routePoints(net: RoadNetwork, edges: number[], start: { x: number; z: number; yaw: number } = net.start): Vec2[] {
  const pts: Vec2[] = [{ x: start.x, z: start.z }];
  const first = net.edges[edges[0]!]!;
  // skip first-edge points behind the start
  const fwd = { x: Math.sin(start.yaw), z: Math.cos(start.yaw) };
  for (const p of net.trimmedPts(first, false, edges.length > 1)) if ((p.x - start.x) * fwd.x + (p.z - start.z) * fwd.z > 1) pts.push(p);
  edges.slice(1).forEach((id, k) => {
    for (const p of net.trimmedPts(net.edges[id]!, true, k < edges.length - 2)) {
      const last = pts[pts.length - 1]!;
      if (Math.hypot(p.x - last.x, p.z - last.z) > 0.5) pts.push(p);
    }
  });
  return resampleOpen(smoothOpen(pts, 6), 1);
}

/** Evenly spaced points along an open polyline (keeps the last point). */
export function resampleOpen(pts: Vec2[], step: number): Vec2[] {
  const out: Vec2[] = [pts[0]!];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!;
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    let s = step - carry;
    while (s <= l) {
      out.push({ x: a.x + ((b.x - a.x) * s) / l, z: a.z + ((b.z - a.z) * s) / l });
      s += step;
    }
    carry = l - (s - step);
  }
  const last = pts[pts.length - 1]!;
  const tail = out[out.length - 1]!;
  if (Math.hypot(last.x - tail.x, last.z - tail.z) > 0.2) out.push(last);
  return out;
}

/** Rounds the corners of an open polyline (quadratic fillets up to `rad` metres), keeping both ends. */
export function smoothOpen(pts: Vec2[], rad: number): Vec2[] {
  if (pts.length < 3) return pts;
  const out: Vec2[] = [pts[0]!];
  for (let i = 1; i < pts.length - 1; i++) {
    const A = pts[i - 1]!, P = pts[i]!, B = pts[i + 1]!;
    const la = Math.hypot(A.x - P.x, A.z - P.z) || 1e-6;
    const lb = Math.hypot(B.x - P.x, B.z - P.z) || 1e-6;
    const d = Math.min(rad, la / 2, lb / 2);
    const p1 = { x: P.x + ((A.x - P.x) * d) / la, z: P.z + ((A.z - P.z) * d) / la };
    const p2 = { x: P.x + ((B.x - P.x) * d) / lb, z: P.z + ((B.z - P.z) * d) / lb };
    for (let k = 0; k <= 6; k++) {
      const t = k / 6, u = 1 - t;
      out.push({ x: u * u * p1.x + 2 * u * t * P.x + t * t * p2.x, z: u * u * p1.z + 2 * u * t * P.z + t * t * p2.z });
    }
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

function countFeatures(net: RoadNetwork, edges: number[], start: ExamStart): ExamFeatures {
  const pts = routePoints(net, edges, start);
  let lights = 0;
  let stops = 0;
  for (const L of net.stopLines) {
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i]!, q = pts[i - 1]!;
      if (Math.abs(p.x - L.x) > 40 || Math.abs(p.z - L.z) > 40) continue;
      const a1 = (p.x - L.x) * L.tx + (p.z - L.z) * L.tz;
      const a0 = (q.x - L.x) * L.tx + (q.z - L.z) * L.tz;
      const lat = Math.abs((p.x - L.x) * -L.tz + (p.z - L.z) * L.tx);
      if (a0 < 0 && a1 >= 0 && lat < L.hw + 1) {
        if (L.junction) lights++;
        else stops++;
        break;
      }
    }
  }
  let roundabouts = 0;
  let turns = 0;
  for (let i = 0; i < edges.length - 1; i++) {
    const a = net.edges[edges[i]!]!;
    const b = net.edges[edges[i + 1]!]!;
    if (!a.road.roundabout && b.road.roundabout) roundabouts++;
    else if (!a.road.roundabout && !b.road.roundabout && net.degree[a.to]! >= 3) {
      if (Math.abs(wrapAngle(headingOut(b.pts) - headingIn(a.pts))) > 0.6) turns++;
    }
  }
  return { length: polyLen(pts), roundabouts, lights, stops, turns };
}

/** Shortest edge sequence from after `from` into `goal`, without U-turns and never using `banned` edges. */
export function routeAvoiding(net: RoadNetwork, from: number, goal: number, banned: Set<number>): number[] | null {
  const dist = new Map<number, number>([[from, 0]]);
  const prev = new Map<number, number>();
  const open = new MinHeap();
  open.push(0, from);
  while (open.size) {
    const [d, eid] = open.pop();
    if (d > (dist.get(eid) ?? Infinity)) continue;
    const e = net.edges[eid]!;
    for (const nid of net.outEdges[e.to]!) {
      if (nid === e.rev) continue;
      if (nid === goal) {
        const seq: number[] = [];
        let cur = eid;
        while (cur !== from) {
          seq.push(cur);
          cur = prev.get(cur)!;
        }
        return seq.reverse();
      }
      if (banned.has(nid)) continue;
      const n = net.edges[nid]!;
      if (!net.scc.has(n.to)) continue;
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

/** Builds a deterministic Sant Cugat itinerary: start edge → 2-3 main streets → a calm street to pull over. */
export function planItinerary(net: RoadNetwork, seed = 2026, start: ExamStart = defaultStart(net)): { edges: number[]; features: ExamFeatures } | null {
  const rng = mulberry32(seed);
  const usable = (e: Edge) => net.scc.has(e.from) && net.scc.has(e.to) && !e.road.roundabout;
  const byStreet = new Map<string, Edge[]>();
  for (const name of WAYPOINT_STREETS) byStreet.set(name, net.edges.filter((e) => e.road.name === name && usable(e) && e.len > 25));
  // the final street stays in the town centre (the map also covers Valldoreix and Mira-sol, kilometres away)
  const centre = net.start;
  const calm = net.edges.filter(
    (e) =>
      usable(e) && e.len > 70 && (e.road.kind === "residential" || e.road.kind === "tertiary") && e.road.limit <= 30 &&
      Math.hypot(net.nodes[e.to]!.x - centre.x, net.nodes[e.to]!.z - centre.z) < 1100,
  );
  const streets = WAYPOINT_STREETS.filter((n) => byStreet.get(n)!.length);
  let best: { edges: number[]; features: ExamFeatures; score: number } | null = null;
  let valid = 0;
  for (let attempt = 0; attempt < 700; attempt++) {
    const names: string[] = [];
    const want = 2 + (attempt % 2);
    while (names.length < want) {
      const n = streets[Math.floor(rng() * streets.length)]!;
      if (!names.includes(n)) names.push(n);
    }
    const goals = names.map((n) => {
      const opts = byStreet.get(n)!;
      return opts[Math.floor(rng() * opts.length)]!.id;
    });
    goals.push(calm[Math.floor(rng() * calm.length)]!.id);
    let edges = [start.edge];
    let ok = true;
    for (const g of goals) {
      const last = edges[edges.length - 1]!;
      if (g === last) continue;
      const banned = new Set<number>();
      for (const id of edges) {
        banned.add(id);
        const r = net.edges[id]!.rev;
        if (r >= 0) banned.add(r);
      }
      if (banned.has(g)) {
        ok = false;
        break;
      }
      const mid = routeAvoiding(net, last, g, banned);
      if (!mid) {
        ok = false;
        break;
      }
      edges = [...edges, ...mid, g];
    }
    if (!ok) continue;
    // drive every street segment only once, and never straight back the way we came
    if (new Set(edges).size !== edges.length) continue;
    // cheap checks first (length from edges, roundabouts), geometry checks last
    const roughLen = edges.reduce((acc, id) => acc + net.edges[id]!.len, 0);
    if (roughLen < EXAM_TARGET.minLength * 0.9 || roughLen > EXAM_TARGET.maxLength * 1.1) continue;
    let rb = 0;
    for (let k = 1; k < edges.length; k++) if (net.edges[edges[k]!]!.road.roundabout && !net.edges[edges[k - 1]!]!.road.roundabout) rb++;
    if (rb < 1) continue;
    const rp = routePoints(net, edges, start);
    if (revisits(rp) || hasUTurn(net, rp)) continue;
    const f = countFeatures(net, edges, start);
    if (f.length < EXAM_TARGET.minLength || f.length > EXAM_TARGET.maxLength) continue;
    if (f.roundabouts < 1 || f.turns < 5) continue;
    const score =
      f.roundabouts * 2 + Math.min(f.lights, 3) + Math.min(f.stops, 2) * 2 + Math.min(f.turns, 10) * 0.3 - Math.max(0, f.turns - 12) * 0.5 -
      Math.abs(f.length - EXAM_TARGET.idealLength) / 600;
    if (!best || score > best.score) best = { edges, features: f, score };
    if (++valid >= 25) break; // enough good candidates: keep start-up fast
  }
  return best && { edges: best.edges, features: best.features };
}

/** True when the route comes back within a few metres of a point it passed much earlier (driving round a block). */
export function revisits(pts: Vec2[]): boolean {
  const cell = 30;
  const grid = new Map<number, { p: Vec2; s: number }[]>();
  const key = (x: number, z: number) => (Math.floor(x / cell) + 1000) * 4096 + Math.floor(z / cell) + 1000;
  let acc = 0;
  let lastS = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    if (i) acc += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.z - pts[i - 1]!.z);
    if (acc - lastS < 5) continue;
    lastS = acc;
    const p = pts[i]!;
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++)
        for (const o of grid.get(key(p.x + dx * cell, p.z + dz * cell)) ?? [])
          if (acc - o.s >= 150 && Math.hypot(p.x - o.p.x, p.z - o.p.z) < 30) return true;
    const k = key(p.x, p.z);
    const list = grid.get(k) ?? [];
    list.push({ p, s: acc });
    grid.set(k, list);
  }
  return false;
}

/** True when the heading reverses (> ~150°) within 80 m outside roundabouts: a U-turn through a median gap. */
export function hasUTurn(net: RoadNetwork, pts: Vec2[]): boolean {
  const hs: { s: number; h: number }[] = [];
  let acc = 0;
  let lastS = 0;
  let lastP = pts[0]!;
  for (let i = 1; i < pts.length; i++) {
    acc += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.z - pts[i - 1]!.z);
    if (acc - lastS < 6) continue;
    const p = pts[i]!;
    const h = Math.atan2(p.x - lastP.x, p.z - lastP.z);
    lastS = acc;
    lastP = p;
    if (net.onRoundabout(p.x, p.z)) {
      hs.length = 0; // a roundabout legitimately turns a lot
      continue;
    }
    hs.push({ s: acc, h });
    while (hs.length && acc - hs[0]!.s > 80) hs.shift();
    for (const o of hs) if (Math.abs(wrapAngle(h - o.h)) > 2.6) return true;
  }
  return false;
}

interface Maneuver {
  /** index of the route point where the manoeuvre happens (junction / roundabout exit) */
  at: number;
  /** index of the route point where the leg is complete (a little after the manoeuvre) */
  done: number;
  text: string;
  cues: Cue[];
}

export interface LegOptions {
  /** First words of the first instruction (greeting, or the examiner explaining a new itinerary). */
  opening?: string;
}

/** Turns an itinerary into examiner legs. */
export function buildLegs(net: RoadNetwork, edges: number[], start: { x: number; z: number; yaw: number } = net.start, opts: LegOptions = {}): Leg[] {
  const pts = routePoints(net, edges, start);
  // route point index where each edge starts
  const cum: number[] = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.z - pts[i - 1]!.z));
  const idxNear = (v: Vec2, from: number) => {
    let best = from;
    let bd = Infinity;
    for (let i = from; i < pts.length; i++) {
      const d = Math.hypot(pts[i]!.x - v.x, pts[i]!.z - v.z);
      if (d < bd) {
        bd = d;
        best = i;
      }
      if (cum[i]! - cum[from]! > 400 && bd < 3) break;
    }
    return best;
  };
  const after = (i: number, metres: number) => {
    let k = i;
    while (k < pts.length - 1 && cum[k]! - cum[i]! < metres) k++;
    return k;
  };

  const maneuvers: Maneuver[] = [];
  let cursor = 0;
  let skipped = 0; // junctions with a real choice passed since the last instruction
  let i = 0;
  while (i < edges.length - 1) {
    const a = net.edges[edges[i]!]!;
    const b = net.edges[edges[i + 1]!]!;
    const node = net.nodes[a.to]!;
    const choice = net.outEdges[a.to]!.filter((id) => id !== a.rev).length >= 2;
    if (!a.road.roundabout && b.road.roundabout) {
      // count exits until we leave the ring
      let k = i + 1;
      let exits = 0;
      while (k < edges.length && net.edges[edges[k]!]!.road.roundabout) {
        const ring = net.edges[edges[k]!]!;
        if (net.outEdges[ring.to]!.some((id) => !net.edges[id]!.road.roundabout)) exits++;
        k++;
      }
      const out = net.edges[edges[Math.min(k, edges.length - 1)]!]!;
      const exitNode = net.nodes[out.from]!;
      const entry = idxNear(node, cursor);
      const at = idxNear(exitNode, cursor);
      const ord = ORDINAL[Math.max(0, exits - 1)] ?? `${exits}ª`;
      const cueAt = pts[entry]!;
      maneuvers.push({
        at,
        done: after(at, 20),
        text: `En la rotonda, tome la ${ord} salida hacia ${streetName(out)}.`,
        cues: [{ x: cueAt.x, z: cueAt.z, kind: "roundabout", exit: Math.max(1, exits), street: out.road.name || undefined }],
      });
      cursor = at;
      skipped = 0;
      i = k;
      continue;
    }
    if (!a.road.roundabout && !b.road.roundabout && net.degree[a.to]! >= 3) {
      const turn = wrapAngle(headingOut(b.pts) - headingIn(a.pts));
      if (Math.abs(turn) > 0.6) {
        const at = idxNear(node, cursor);
        const side = turn > 0 ? "izquierda" : "derecha";
        const dist = cum[at]! - cum[cursor]!;
        const where =
          skipped < ORDINAL_M.length && dist < 250
            ? `En el ${ORDINAL_M[skipped]} cruce`
            : b.road.name && b.road.name !== a.road.name
              ? `Siga por ${streetName(a)} y, en el cruce con ${b.road.name},`
              : `A unos ${Math.round(dist / 50) * 50} metros`;
        maneuvers.push({
          at,
          done: after(at, 20),
          text: `${where} gire a la ${side}${b.road.name ? ` por ${b.road.name}` : ""}.`,
          cues: [{ x: pts[at]!.x, z: pts[at]!.z, kind: turn > 0 ? "left" : "right", street: b.road.name || undefined }],
        });
        cursor = at;
        skipped = 0;
      } else if (choice) skipped++;
    }
    i++;
  }

  // two manoeuvres a few metres apart (dual carriageways, staggered junctions) become one instruction
  const merged: Maneuver[] = [];
  for (const m of maneuvers) {
    const prev = merged[merged.length - 1];
    if (prev && cum[m.at]! - cum[prev.at]! < 40) {
      const tail = m.text.replace(/^.*?(gire|tome)/, "$1");
      prev.text = `${prev.text.replace(/\.$/, "")} y, a continuación, ${tail}`;
      prev.done = m.done;
      prev.at = m.at;
      prev.cues = [...prev.cues, ...m.cues];
      continue;
    }
    merged.push({ ...m, cues: [...m.cues] });
  }

  const legs: Leg[] = [];
  let from = 0;
  const startName = streetName(net.edges[edges[0]!]!);
  const opening = opts.opening ?? `Buenos días. Comenzamos el examen en Sant Cugat. Inicie la marcha cuando sea seguro por ${startName}.`;
  merged.forEach((m, n) => {
    const target = pts[m.done]!;
    const text = n === 0 ? `${opening} ${m.text}` : m.text;
    legs.push({ text, target, radius: 9, path: pts.slice(Math.max(0, from - 2), m.done + 1), cues: m.cues });
    from = m.done;
  });
  const last = net.edges[edges[edges.length - 1]!]!;
  const end = pts.length - 1;
  // pull over before the end of the final street, clear of the next junction
  const stopAt = Math.max(from + 1, (() => {
    let k = end;
    // about halfway along the final street, well clear of the junctions at either end
    const back = Math.max(25, Math.min(last.len * 0.45, 80));
    while (k > from && cum[end]! - cum[k]! < back) k--;
    return k;
  })());
  const pullText = `Continúe por ${streetName(last)} y, cuando sea posible, detenga el vehículo junto a la acera de la derecha.`;
  const target = pts[Math.min(stopAt, end)]!;
  legs.push({
    text: legs.length ? pullText : `${opening} ${pullText}`,
    target,
    radius: 14,
    path: pts.slice(Math.max(0, from - 2), end + 1),
    pullOver: true,
    cues: [{ x: target.x, z: target.z, kind: "pullover", street: last.road.name || undefined }],
  });
  return legs;
}

// ---------- start points and itinerary variants ----------

export interface ExamStart {
  x: number;
  z: number;
  yaw: number;
  edge: number;
}

/** Streets where the examiner can begin (one start point on each); variant 0 is the map's default start. */
const START_STREETS = [
  "Avinguda de Rius i Taulet",
  "Passeig de Francesc Macià",
  "Avinguda de Cerdanyola",
  "Avinguda de Lluís Companys",
  "Avinguda Pla del Vinyet",
  "Rambla de Ribatallada",
  "Avinguda de la Torre Blanca",
  "Carrer de Ventura Gassol",
  "Avinguda de l'Enllaç",
];

export function defaultStart(net: RoadNetwork): ExamStart {
  return { ...net.start, edge: net.startEdge };
}

let startCache: ExamStart[] | null = null;
/** One start point per street of START_STREETS: middle of a ground-level piece on the lane line, clear of walls. */
export function examStarts(net: RoadNetwork): ExamStart[] {
  if (startCache) return startCache;
  const out: ExamStart[] = [defaultStart(net)];
  for (const name of START_STREETS) {
    const cands = net.edges.filter(
      (e) =>
        e.road.name === name && !e.road.roundabout && !e.road.tunnel && !e.road.bridge && e.len >= 50 && net.scc.has(e.from) && net.scc.has(e.to) &&
        Math.abs(net.nodeH[e.from] ?? 0) < 0.1 && Math.abs(net.nodeH[e.to] ?? 0) < 0.1,
    );
    // the piece nearest the middle of the street's candidates (deterministic)
    cands.sort((a, b) => a.id - b.id);
    for (let k = 0; k < cands.length; k++) {
      const e = cands[(Math.floor(cands.length / 2) + k) % cands.length]!;
      const p = pointAt(e.pts, e.len / 2);
      if (!p) continue;
      if (net.surfaceAt(p.x, p.z, 0) !== "road" || net.pushOut(p.x, p.z, 1.2, 0)) continue;
      if (out.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 150)) continue;
      out.push({ x: p.x, z: p.z, yaw: p.yaw, edge: e.id });
      break;
    }
  }
  startCache = out;
  return out;
}

function pointAt(pts: Vec2[], s: number): { x: number; z: number; yaw: number } | null {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!;
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    if (acc + l >= s && l > 4) {
      const f = Math.max(0, Math.min(1, (s - acc) / l));
      return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, yaw: Math.atan2(b.x - a.x, b.z - a.z) };
    }
    acc += l;
  }
  return null;
}

/** Number of different exam itineraries (start point + route) on the map. */
export function examVariantCount(net: RoadNetwork): number {
  return examStarts(net).length;
}

const cache = new Map<number, ExamPlan | null>();
/** Exam itinerary `variant` (0 = default start on Rambla del Celler). Deterministic per variant. */
export function santCugatExam(net: RoadNetwork, variant = 0): ExamPlan | null {
  const starts = examStarts(net);
  const v = ((variant % starts.length) + starts.length) % starts.length;
  if (cache.has(v)) return cache.get(v)!;
  const start = starts[v]!;
  let it: ReturnType<typeof planItinerary> = null;
  for (let k = 0; k < 4 && !it; k++) it = planItinerary(net, 2026 + v * 101 + k * 7919, start);
  const plan = it ? { edges: it.edges, legs: buildLegs(net, it.edges, start), features: it.features, start } : null;
  cache.set(v, plan);
  return plan;
}

// ---------- re-routing after a wrong turn ----------

const roadEdges = new WeakMap<RoadNetwork, Map<number, number[]>>();
function edgesOfRoad(net: RoadNetwork, roadId: number): number[] {
  let m = roadEdges.get(net);
  if (!m) {
    m = new Map();
    for (const e of net.edges) {
      const l = m.get(e.road.id) ?? [];
      l.push(e.id);
      m.set(e.road.id, l);
    }
    roadEdges.set(net, m);
  }
  return m.get(roadId) ?? [];
}

/** Directed edge a car at (x, z) heading `yaw` is driving along, and how far along it (null off the road / against one-way). */
export function edgeAt(net: RoadNetwork, x: number, z: number, yaw: number, y?: number): { edge: number; s: number } | null {
  const n = net.nearest(x, z, y);
  if (!n || n.d > n.seg.road.hw + 1.5) return null;
  let best: { edge: number; s: number } | null = null;
  let bd = Infinity;
  for (const id of edgesOfRoad(net, n.seg.road.id)) {
    const e = net.edges[id]!;
    if (!net.scc.has(e.to)) continue;
    let acc = 0;
    for (let i = 1; i < e.pts.length; i++) {
      const a = e.pts[i - 1]!, b = e.pts[i]!;
      const abx = b.x - a.x, abz = b.z - a.z;
      const l = Math.hypot(abx, abz) || 1e-6;
      const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / (l * l)));
      const d = Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t));
      const align = (Math.sin(yaw) * abx + Math.cos(yaw) * abz) / l;
      if (align > 0.3 && d < bd) {
        bd = d;
        best = { edge: id, s: acc + l * t };
      }
      acc += l;
    }
  }
  return best && bd < n.seg.road.hw + 3 ? best : null;
}

/** New legs from where the car is to the final street of the exam (`goal` edge), after leaving the planned route. */
export function rerouteExam(net: RoadNetwork, x: number, z: number, yaw: number, y: number | undefined, goal: number): Leg[] | null {
  const here = edgeAt(net, x, z, yaw, y);
  if (!here) return null;
  let edges: number[];
  const g = net.edges[goal]!;
  if (here.edge === goal && here.s < g.len * 0.3) edges = [goal];
  else {
    const mid = routeAvoiding(net, here.edge, goal, new Set());
    if (!mid) return null;
    edges = [here.edge, ...mid, goal];
  }
  const legs = buildLegs(net, edges, { x, z, yaw }, { opening: "No pasa nada, cambiamos el recorrido." });
  return legs.length ? legs : null;
}
