// Parking practice on real streets and car parks (pure TypeScript: no React / three).
// Spots are made by taking one real parked car out of a row; the player parks in the gap it leaves
// (or, for "salida", starts in it and has to pull out). Thresholds live in PARKING_CONFIG (provisional).
import { CAR, wrapAngle } from "./vehicle";
import { BAY, NET, type ParkedCar, type RoadNetwork } from "./maps/network";
import { PARKING_CONFIG, type ParkingKind } from "./rules-config";
import type { Vec2 } from "./world";

export type { ParkingKind } from "./rules-config";

export interface ParkingSpot {
  kind: ParkingKind;
  /** Where it is, e.g. "Carrer de Sant Antoni" or "Aparcament Hospital General de Catalunya". */
  place: string;
  /** Slot centre and the heading of a correctly parked car (line: with the traffic; bay: into the bay). */
  x: number;
  z: number;
  yaw: number;
  /** Slot half extents along / across `yaw` (line: the gap between the neighbours). */
  halfLen: number;
  halfWid: number;
  /** Parked cars taken away to open the slot. */
  removed: ParkedCar[];
  /** Where the player's car starts. */
  start: { x: number; z: number; yaw: number };
}

/** Live position of the player's car relative to the slot (also used for the final evaluation). */
export interface ParkingPose {
  /** Car centre along / across the slot axis (across: positive towards the kerb, line only). */
  along: number;
  across: number;
  /** Heading error in degrees (bays: against whichever way the car faces). */
  angleDeg: number;
  /** All four corners within the slot (with the tolerances in PARKING_CONFIG). */
  inside: boolean;
  /** Line: gap from the car's right side to the kerb (m). */
  kerbGap: number | null;
  /** Free space to the car in front / behind (m, negative = overlapping the neighbour's space). */
  frontGap: number;
  rearGap: number;
  /** Bays: the car is nose-in (true) or reversed in (false). */
  noseIn: boolean;
  /** Distance from the car centre to the slot centre. */
  dist: number;
}

export interface ParkingStats {
  /** Driving movements (each change between forward and reverse starts a new one). */
  moves: number;
  seconds: number;
  /** Contacts with parked cars, walls or other obstacles. */
  touches: number;
  /** Kerb / pavement contacts. */
  kerbs: number;
  /** Salida: left indicator on when the car started to pull out. */
  signalled: boolean;
  /** Salida: the car made it out into the lane. */
  leftSpace: boolean;
}

export interface ParkingMistake {
  title: string;
  text: string;
}

export interface ParkingOutcome {
  kind: ParkingKind;
  place: string;
  correct: boolean;
  summary: string;
  stats: ParkingStats;
  pose: ParkingPose;
  maxMoves: number;
  maxSeconds: number;
  mistakes: ParkingMistake[];
  tips: string[];
  spot: { x: number; z: number; yaw: number; halfLen: number; halfWid: number };
}

export const PARKING_LABEL: Record<ParkingKind, string> = {
  linea: "Aparcar en línea",
  bateria: "Aparcar en batería",
  salida: "Salir del aparcamiento",
};

const fwdOf = (yaw: number): Vec2 => ({ x: Math.sin(yaw), z: Math.cos(yaw) });
/** Right-hand side of a heading (world conventions: X east, Z south, yaw 0 faces +Z). */
const rightOf = (yaw: number): Vec2 => ({ x: -Math.cos(yaw), z: Math.sin(yaw) });

export function parkingPose(spot: ParkingSpot, x: number, z: number, yaw: number): ParkingPose {
  const f = fwdOf(spot.yaw);
  const r = rightOf(spot.yaw);
  const dx = x - spot.x;
  const dz = z - spot.z;
  const along = dx * f.x + dz * f.z;
  const across = dx * r.x + dz * r.z;
  const d = wrapAngle(yaw - spot.yaw);
  const bay = spot.kind === "bateria";
  const noseIn = Math.abs(d) < Math.PI / 2;
  const err = bay ? Math.min(Math.abs(d), Math.PI - Math.abs(d)) : Math.abs(d);
  // corners of the car in slot coordinates
  const cf = fwdOf(yaw);
  const cr = rightOf(yaw);
  let aMin = Infinity, aMax = -Infinity, cMin = Infinity, cMax = -Infinity;
  for (const [l, w] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    const px = dx + cf.x * CAR.HALF_LEN * l + cr.x * CAR.HALF_WID * w;
    const pz = dz + cf.z * CAR.HALF_LEN * l + cr.z * CAR.HALF_WID * w;
    const a = px * f.x + pz * f.z;
    const c = px * r.x + pz * r.z;
    aMin = Math.min(aMin, a);
    aMax = Math.max(aMax, a);
    cMin = Math.min(cMin, c);
    cMax = Math.max(cMax, c);
  }
  const cfg = PARKING_CONFIG;
  const tolA = bay ? cfg.bayDepthTolerance : 0;
  const tolC = bay ? cfg.bayWidthTolerance : cfg.lineKerbSideTolerance;
  const inside =
    aMin >= -spot.halfLen - tolA &&
    aMax <= spot.halfLen + tolA &&
    cMax <= spot.halfWid + tolC &&
    cMin >= -spot.halfWid - (bay ? tolC : cfg.lineLaneSideTolerance);
  return {
    along,
    across,
    angleDeg: (err * 180) / Math.PI,
    inside,
    kerbGap: spot.kind === "bateria" ? null : Math.max(0, spot.halfWid - cMax),
    frontGap: spot.halfLen - aMax,
    rearGap: aMin + spot.halfLen,
    noseIn,
    dist: Math.hypot(dx, dz),
  };
}

/** Salida: the car is out of the space, in the lane, heading with the traffic. */
export function leftTheSpace(spot: ParkingSpot, x: number, z: number, yaw: number): boolean {
  const p = parkingPose(spot, x, z, yaw);
  return p.across < -(spot.halfWid + NET.LANE_W * 0.55) && p.along > spot.halfLen + 2 && p.angleDeg < 25;
}

export function evaluateParking(spot: ParkingSpot, pose: ParkingPose, stats: ParkingStats): ParkingOutcome {
  const cfg = PARKING_CONFIG;
  const lim = cfg.limits[spot.kind];
  const mistakes: ParkingMistake[] = [];
  const tips = new Set<string>();
  if (spot.kind === "salida") {
    if (!stats.leftSpace) {
      mistakes.push({ title: "No has salido del hueco", text: "El coche no ha llegado a incorporarse al carril alineado con la calle." });
      tips.add("Gira el volante a la izquierda cuando el morro pueda librar el coche de delante y endereza al entrar en el carril.");
    }
    if (!stats.signalled) {
      mistakes.push({ title: "Sin intermitente al salir", text: "Antes de incorporarte a la circulación desde un estacionamiento hay que señalizar con el intermitente izquierdo." });
      tips.add("Pon el intermitente izquierdo antes de mover el coche y comprueba el retrovisor y el ángulo muerto.");
    }
  } else {
    if (!pose.inside) {
      mistakes.push({ title: "Fuera de la plaza", text: spot.kind === "linea" ? "Alguna parte del coche queda fuera del hueco entre los dos coches o invade el carril." : "Alguna parte del coche queda fuera de las líneas de la plaza." });
      tips.add(spot.kind === "linea" ? "Empieza a girar cuando tu parachoques trasero esté a la altura del coche de delante del hueco." : "Pasa la plaza, colócate a un metro de los coches aparcados y gira todo el volante al dar marcha atrás.");
    }
    const maxAngle = spot.kind === "linea" ? cfg.lineMaxAngleDeg : cfg.bayMaxAngleDeg;
    if (pose.angleDeg > maxAngle) {
      mistakes.push({ title: "Coche torcido", text: `El coche queda ${Math.round(pose.angleDeg)}° torcido respecto a ${spot.kind === "linea" ? "el bordillo" : "las líneas de la plaza"} (máximo ${maxAngle}°).` });
      tips.add("Al final de la maniobra endereza el volante y avanza o retrocede un poco para quedar paralelo.");
    }
    if (spot.kind === "linea" && pose.kerbGap !== null && pose.kerbGap > cfg.lineMaxKerbGap) {
      mistakes.push({ title: "Lejos del bordillo", text: `Quedan ${pose.kerbGap.toFixed(2).replace(".", ",")} m hasta el bordillo (máximo ${String(cfg.lineMaxKerbGap).replace(".", ",")} m).` });
      tips.add("Usa el retrovisor derecho bajado hacia la rueda para ver el bordillo mientras retrocedes.");
    }
    if (spot.kind === "bateria" && pose.noseIn && cfg.bayReverseRequired) {
      mistakes.push({ title: "Entrada de frente", text: "En este ejercicio la plaza en batería se ocupa marcha atrás, para poder salir luego de frente." });
      tips.add("Pasa la plaza unos dos metros y entra marcha atrás con todo el volante girado.");
    }
  }
  if (stats.touches > 0) {
    mistakes.push({ title: "Toques con otros coches u obstáculos", text: `Has tocado ${stats.touches === 1 ? "una vez" : `${stats.touches} veces`} otro vehículo u obstáculo durante la maniobra.` });
    tips.add("Haz la maniobra muy despacio, con el embrague en el punto de fricción, y mira los dos retrovisores.");
  }
  if (stats.kerbs > 0) {
    mistakes.push({ title: "Subirse al bordillo", text: "Las ruedas han invadido la acera durante la maniobra." });
    tips.add("Si notas que te acercas demasiado al bordillo, para, avanza un poco y corrige el ángulo.");
  }
  if (stats.moves > lim.moves) {
    mistakes.push({ title: "Demasiadas rectificaciones", text: `Has necesitado ${stats.moves} movimientos (adelante o atrás); el máximo es ${lim.moves}.` });
    tips.add("Antes de empezar, colócate paralelo y a un metro del coche de delante: así basta con una sola marcha atrás.");
  }
  if (stats.seconds > lim.seconds) {
    mistakes.push({ title: "Maniobra demasiado lenta", text: `Has tardado ${Math.round(stats.seconds)} s (máximo ${lim.seconds} s).` });
    tips.add("Practica la secuencia de referencias hasta hacerla sin dudar: lento, pero sin pararte.");
  }
  const correct = mistakes.length === 0;
  if (correct) tips.add("¡Muy bien! Repite la maniobra en otro hueco para afianzar las referencias.");
  return {
    kind: spot.kind,
    place: spot.place,
    correct,
    summary: correct
      ? spot.kind === "salida"
        ? "Has salido del aparcamiento señalizando y sin tocar a nadie."
        : "El coche ha quedado dentro de la plaza, recto y sin tocar a nadie."
      : `${mistakes.length === 1 ? "Un fallo" : `${mistakes.length} fallos`} en la maniobra.`,
    stats,
    pose,
    maxMoves: lim.moves,
    maxSeconds: lim.seconds,
    mistakes,
    tips: [...tips],
    spot: { x: spot.x, z: spot.z, yaw: spot.yaw, halfLen: spot.halfLen, halfWid: spot.halfWid },
  };
}

// ---------- finding spots on the real map ----------

const cache = new WeakMap<RoadNetwork, Record<ParkingKind, ParkingSpot[]>>();

/** Parking exercises on the real map (deterministic): line / leave on different streets, bays in car parks. */
export function parkingSpots(net: RoadNetwork, parked: ParkedCar[]): Record<ParkingKind, ParkingSpot[]> {
  const hit = cache.get(net);
  if (hit) return hit;
  const out: Record<ParkingKind, ParkingSpot[]> = { linea: [], bateria: [], salida: [] };
  const street = parked.filter((p) => !p.bay);
  // neighbours in the same row: same heading, one pitch ahead / behind, no lateral offset
  const grid = new Map<string, ParkedCar[]>();
  const key = (x: number, z: number) => `${Math.floor(x / 12)},${Math.floor(z / 12)}`;
  for (const p of street) {
    const k = key(p.x, p.z);
    let a = grid.get(k);
    if (!a) grid.set(k, (a = []));
    a.push(p);
  }
  const neighbour = (p: ParkedCar, dir: 1 | -1) => {
    const f = fwdOf(p.yaw);
    const r = rightOf(p.yaw);
    const tx = p.x + f.x * NET.PARK_PITCH * dir;
    const tz = p.z + f.z * NET.PARK_PITCH * dir;
    for (let gx = -1; gx <= 1; gx++)
      for (let gz = -1; gz <= 1; gz++)
        for (const q of grid.get(key(tx + gx * 12, tz + gz * 12)) ?? []) {
          if (q === p || Math.abs(wrapAngle(q.yaw - p.yaw)) > 0.15) continue;
          const dx = q.x - p.x, dz = q.z - p.z;
          const along = (dx * f.x + dz * f.z) * dir;
          const lat = dx * r.x + dz * r.z;
          if (Math.abs(lat) < 0.35 && along > NET.PARK_PITCH - 0.4 && along < NET.PARK_PITCH + 0.4) return q;
        }
    return null;
  };
  const cands: { p: ParkedCar; name: string; d: number; start: { x: number; z: number; yaw: number } }[] = [];
  for (const p of street) {
    const road = net.roadAt(p.x, p.z, 0);
    if (!road || !road.name || road.limit > 50 || net.junctionAt(p.x, p.z, 14, 0)) continue;
    const perDir = road.oneway ? road.lanes : road.lanes / 2;
    if (perDir > 1) continue;
    if (!neighbour(p, 1) || !neighbour(p, -1)) continue;
    // start: in the lane beside the row, 22 m behind the gap, with nothing in the way
    const f = fwdOf(p.yaw);
    const l = rightOf(p.yaw);
    const off = NET.PARK_W / 2 + NET.LANE_W;
    const sx = p.x - f.x * 22 - l.x * off;
    const sz = p.z - f.z * 22 - l.z * off;
    let clear = true;
    for (let u = 0; u <= 30 && clear; u += 3) {
      const qx = sx + f.x * u, qz = sz + f.z * u;
      if (net.surfaceAt(qx, qz, 0) !== "road" || net.junctionAt(qx, qz, 6, 0) || net.pushOut(qx, qz, 1.2)) clear = false;
      const exp = net.expectedDir(qx, qz, 0);
      if (exp && exp.x * f.x + exp.z * f.z < 0.5) clear = false;
      // no parked car (this row's neighbours, the opposite kerb, a lot) in the way of the approach
      for (const o of street) {
        if (o === p || Math.abs(o.x - qx) > 5 || Math.abs(o.z - qz) > 5) continue;
        const da = (o.x - qx) * f.x + (o.z - qz) * f.z;
        const dl = (o.x - qx) * l.x + (o.z - qz) * l.z;
        if (Math.abs(da) < 4.4 && Math.abs(dl) < 2.15) clear = false;
      }
    }
    if (!clear) continue;
    cands.push({ p, name: road.name, d: Math.hypot(p.x - net.start.x, p.z - net.start.z), start: { x: sx, z: sz, yaw: p.yaw } });
  }
  cands.sort((a, b) => a.d - b.d);
  const used = new Set<string>();
  for (const c of cands) {
    if (used.has(c.name)) continue;
    if (out.linea.some((s) => Math.hypot(s.x - c.p.x, s.z - c.p.z) < 150)) continue;
    used.add(c.name);
    const base = {
      place: c.name,
      x: c.p.x,
      z: c.p.z,
      yaw: c.p.yaw,
      halfLen: NET.PARK_PITCH - CAR.HALF_LEN, // half the gap between the neighbours' bumpers
      halfWid: NET.PARK_W / 2,
      removed: [c.p],
    };
    out.linea.push({ ...base, kind: "linea", start: c.start });
    out.salida.push({ ...base, kind: "salida", start: { x: c.p.x, z: c.p.z, yaw: c.p.yaw } });
    if (out.linea.length >= PARKING_CONFIG.spotsPerKind) break;
  }
  // bays: a free or freed bay between two taken ones, Hospital General car park first
  const lots = [...net.carParks].sort((a, b) => Number(/hospital/i.test(b.name)) - Number(/hospital/i.test(a.name)) || b.bays.length - a.bays.length);
  const byBay = new Map(parked.filter((p) => p.bay).map((p) => [p.bay!, p]));
  for (const lot of lots) {
    if (out.bateria.length >= PARKING_CONFIG.spotsPerKind) break;
    if (lot.bays.length < 20) continue;
    const rows = new Map<number, typeof lot.bays>();
    for (const b of lot.bays) {
      let r = rows.get(b.row);
      if (!r) rows.set(b.row, (r = []));
      r.push(b);
    }
    let picked = false;
    for (const row of [...rows.values()].sort((a, b) => b.length - a.length)) {
      const mid = row.length >> 1;
      for (let o = 0; o < row.length && !picked; o++) {
        const b = row[(mid + (o % 2 ? -1 : 1) * Math.ceil(o / 2) + row.length) % row.length]!;
        const left = row.find((q) => q.k === b.k - 1);
        const right = row.find((q) => q.k === b.k + 1);
        if (!left || !right || !byBay.get(left) || !byBay.get(right)) continue;
        // start in the aisle, 14 m before the bay, driving along the row
        const into = fwdOf(b.yaw);
        const along = { x: right.x - b.x, z: right.z - b.z };
        const al = Math.hypot(along.x, along.z) || 1;
        const ax = b.x - into.x * (BAY.HL + BAY.AISLE / 2);
        const az = b.z - into.z * (BAY.HL + BAY.AISLE / 2);
        const sx = ax - (along.x / al) * 14;
        const sz = az - (along.z / al) * 14;
        if (net.carParkAt(sx, sz) !== lot) continue;
        const occupant = byBay.get(b);
        out.bateria.push({
          kind: "bateria",
          place: lot.name || "Aparcamiento público",
          x: b.x,
          z: b.z,
          yaw: b.yaw,
          halfLen: BAY.HL,
          halfWid: BAY.HW,
          removed: occupant ? [occupant] : [],
          start: { x: sx, z: sz, yaw: Math.atan2(along.x, along.z) },
        });
        picked = true;
      }
      if (picked) break;
    }
  }
  cache.set(net, out);
  return out;
}

// ---------- instructor coaching (reference points) and parking sensors ----------

export interface CoachStep {
  /** Step of the manoeuvre (1-based) and how many there are. */
  n: number;
  total: number;
  text: string;
  /** The car is where it should be for this exercise. */
  done?: boolean;
}

/** Radius (m) of the car centre's path at full lock, used for the counter-steer reference. */
const COACH_TURN_R = 4;

/** Car corner in slot coordinates (along / across the slot axis). */
function cornerInSlot(spot: ParkingSpot, x: number, z: number, yaw: number, lon: 1 | -1, lat: 1 | -1) {
  const cf = fwdOf(yaw);
  const cr = rightOf(yaw);
  const px = x + cf.x * CAR.HALF_LEN * lon + cr.x * CAR.HALF_WID * lat - spot.x;
  const pz = z + cf.z * CAR.HALF_LEN * lon + cr.z * CAR.HALF_WID * lat - spot.z;
  const f = fwdOf(spot.yaw);
  const r = rightOf(spot.yaw);
  return { along: px * f.x + pz * f.z, across: px * r.x + pz * r.z };
}

/**
 * What a driving instructor would say next, from where the car is (no hidden state, so it always matches
 * what the player sees). Uses the usual Spanish driving-school reference points.
 */
export function parkingCoach(
  spot: ParkingSpot,
  car: { x: number; z: number; yaw: number },
  indicator: "none" | "left" | "right",
  stats: ParkingStats,
  /** Reverse gear engaged. */
  reverse = false,
): CoachStep {
  const pose = parkingPose(spot, car.x, car.z, car.yaw);
  const cfg = PARKING_CONFIG;
  const deg = (wrapAngle(car.yaw - spot.yaw) * 180) / Math.PI; // + nose turned left of the slot axis
  if (spot.kind === "linea") {
    const total = 5;
    if (pose.inside && pose.angleDeg <= cfg.lineMaxAngleDeg)
      return { n: 5, total, done: true, text: "¡Bien aparcado! Endereza las ruedas y pon el freno de mano para terminar." };
    if (pose.across > -(CAR.HALF_WID + 0.2)) {
      if (deg > cfg.lineMaxAngleDeg) return { n: 4, total, text: "Gira todo el volante a la izquierda y sigue atrás despacio hasta quedar paralelo al bordillo." };
      if (deg < -cfg.lineMaxAngleDeg) return { n: 5, total, text: "Estás torcido hacia el bordillo: avanza un poco girando a la derecha y vuelve a enderezar." };
      if (pose.frontGap < 0.25 || pose.frontGap < pose.rearGap - 1.2) return { n: 5, total, text: "Retrocede un poco para centrar el coche en el hueco." };
      if (pose.rearGap < 0.25 || pose.rearGap < pose.frontGap - 1.2) return { n: 5, total, text: "Avanza un poco para centrar el coche en el hueco." };
      if (pose.kerbGap !== null && pose.kerbGap > cfg.lineMaxKerbGap)
        return { n: 5, total, text: "Has quedado lejos del bordillo: avanza girando a la izquierda, vuelve a retroceder girando a la derecha y endereza más pegado." };
      return { n: 5, total, text: "Endereza las ruedas y pon el freno de mano para terminar." };
    }
    if (deg > 12) {
      // counter-steer when full left lock will bring the car parallel just beside the kerb:
      // the centre still moves R·(1 − cos θ) towards the kerb while it straightens
      const targetAcross = spot.halfWid - CAR.HALF_WID - 0.25;
      const swing = COACH_TURN_R * (1 - Math.cos((deg * Math.PI) / 180));
      if (pose.across >= targetAcross - swing - 0.1) return { n: 4, total, text: "Tu rueda trasera ya está cerca del bordillo: gira todo el volante a la izquierda." };
      if (deg < 40) return { n: 3, total, text: "Mantén todo el volante a la derecha y retrocede muy despacio, mirando el retrovisor derecho." };
      return { n: 3, total, text: "Ya tienes unos 45°: endereza las ruedas y retrocede recto hasta que tu esquina delantera derecha pase el coche de delante." };
    }
    // parallel to the row, still in the lane
    const alongT = spot.halfLen + CAR.HALF_LEN; // rear bumpers level
    const acrossT = -(CAR.HALF_WID * 2 + 0.6); // half a metre beside the car in front
    if (indicator !== "right" && stats.moves === 0) return { n: 1, total, text: "Pon el intermitente derecho y mira el retrovisor: vas a aparcar a la derecha." };
    // already reversing from about the right place: keep going (the turn has started)
    if (reverse && pose.along > alongT - 3 && pose.along < alongT + 1.4 && pose.across > acrossT - 1 && pose.across < acrossT + 0.45)
      return { n: 2, total, text: "Retrocede muy despacio con todo el volante girado a la derecha." };
    if (pose.along < alongT - 0.6) return { n: 1, total, text: "Avanza despacio y ponte paralelo al coche de delante del hueco, a medio metro, hasta que vuestros parachoques traseros queden a la misma altura." };
    if (pose.across < acrossT - 1) return { n: 1, total, text: "Estás demasiado lejos de los coches aparcados: acércate hasta dejar unos 50 cm." };
    if (pose.across > acrossT + 0.45) return { n: 1, total, text: "Estás muy pegado al coche de delante: sepárate un poco, a unos 50 cm." };
    if (pose.along > alongT + 1.4) return { n: 1, total, text: "Te has pasado: retrocede recto hasta que tu parachoques trasero quede a la altura del suyo." };
    return { n: 2, total, text: "¡Ahí! Para, mete la marcha atrás y, retrocediendo muy despacio, gira todo el volante a la derecha." };
  }
  if (spot.kind === "bateria") {
    const total = 4;
    const rev = Math.abs(wrapAngle(car.yaw - spot.yaw - Math.PI)) * (180 / Math.PI); // error for a reversed-in car
    if (pose.inside && pose.angleDeg <= cfg.bayMaxAngleDeg && (!pose.noseIn || !cfg.bayReverseRequired))
      return { n: 4, total, done: true, text: "¡Bien aparcado! Pon el freno de mano para terminar." };
    if (pose.along > -spot.halfLen - 1) {
      if (pose.noseIn && cfg.bayReverseRequired) return { n: 1, total, text: "Has entrado de frente: sal de la plaza y vuelve a entrar marcha atrás." };
      if (rev > cfg.bayMaxAngleDeg) return { n: 3, total, text: "Corrige dentro de la plaza: endereza girando el volante hacia el lado contrario." };
      return { n: 4, total, text: "Ruedas rectas: retrocede hasta que el morro quede dentro de las líneas y pon el freno de mano." };
    }
    if (rev < 70) return { n: 3, total, text: "Sigue marcha atrás con todo el volante girado; cuando el coche esté recto con las líneas, endereza." };
    // in the aisle: drive past the bay
    const dir = Math.sign(fwdOf(car.yaw).x * rightOf(spot.yaw).x + fwdOf(car.yaw).z * rightOf(spot.yaw).z) || 1;
    const past = pose.across * dir; // how far the car centre is past the bay centre
    const passT = spot.halfWid * 2 + 1.2;
    const sideT = -(spot.halfLen + 1 + CAR.HALF_WID); // a metre from the bay entrance line
    if (past < passT - 1.2) return { n: 1, total, text: "Pasa la plaza despacio a un metro de los coches aparcados, hasta que tu asiento quede a la altura de la plaza siguiente." };
    if (past > passT + 1.6) return { n: 1, total, text: "Te has pasado: retrocede recto un poco." };
    if (pose.along < sideT - 2) return { n: 1, total, text: "Arrímate más a las plazas: a un metro de los coches aparcados." };
    return { n: 2, total, text: `¡Ahí! Para, mete la marcha atrás y gira todo el volante a la ${dir > 0 ? "derecha" : "izquierda"} retrocediendo muy despacio.` };
  }
  // salida
  const total = 4;
  if (stats.leftSpace) return { n: 4, total, done: true, text: "¡Bien! Ya estás en el carril." };
  if (!stats.signalled && indicator !== "left") return { n: 1, total, text: "Pon el intermitente izquierdo y comprueba el retrovisor y el ángulo muerto." };
  if (Math.abs(deg) < 8 && pose.across > -spot.halfWid - 0.3) {
    if (pose.rearGap > 0.7 && stats.moves === 0) return { n: 2, total, text: "Retrocede despacio hasta dejar unos 40 cm con el coche de detrás para tener más espacio." };
    return { n: 3, total, text: "Gira todo el volante a la izquierda y avanza muy despacio." };
  }
  return { n: 4, total, text: "Cuando el morro libre el coche de delante, endereza y sigue por el carril." };
}

/** Parking sensors: free distance (m) ahead of the front bumper and behind the rear bumper to parked cars. */
export function parkingSensors(car: { x: number; z: number; yaw: number }, parked: ParkedCar[], range = 2.5): { front: number | null; rear: number | null } {
  const f = fwdOf(car.yaw);
  const r = rightOf(car.yaw);
  let front = Infinity;
  let rear = Infinity;
  for (const p of parked) {
    const dx = p.x - car.x;
    const dz = p.z - car.z;
    if (dx * dx + dz * dz > 100) continue;
    const pf = fwdOf(p.yaw);
    const pr = rightOf(p.yaw);
    const hl = p.van ? 2.5 : CAR.HALF_LEN;
    const hw = p.van ? 1.0 : CAR.HALF_WID;
    // outline points of the parked car (corners, mid-sides)
    for (const [l, w] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 1], [0, -1], [1, 0], [-1, 0], [0.5, 1], [-0.5, 1], [0.5, -1], [-0.5, -1]] as const) {
      const qx = dx + pf.x * hl * l + pr.x * hw * w;
      const qz = dz + pf.z * hl * l + pr.z * hw * w;
      const along = qx * f.x + qz * f.z;
      const lat = qx * r.x + qz * r.z;
      if (Math.abs(lat) > CAR.HALF_WID + 0.25) continue;
      if (along > 0) front = Math.min(front, along - CAR.HALF_LEN);
      else rear = Math.min(rear, -along - CAR.HALF_LEN);
    }
  }
  const clip = (v: number) => (v <= range ? Math.max(0, v) : null);
  return { front: clip(front), rear: clip(rear) };
}
