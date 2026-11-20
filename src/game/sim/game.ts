// The whole simulation: player car, traffic, pedestrians, rule checks, exam route.
import { RoadNetwork } from "./maps/network";
import { CAR, carCircles, makeCar, stepCar, wrapAngle, type CarState, type DriveInput } from "./vehicle";
import {
  ARM_VEC,
  CROSSING_HALF,
  JH,
  JUNCTIONS,
  PARK_TARGET,
  RW,
  armGroup,
  crossingLocal,
  junctionAt,
  lightState,
  mulberry32,
  travelArm,
  type Junction,
  type Vec2,
} from "./world";
import { AI, VEHICLE, makeAI, separateAI, makePed, pedOnRoad, placePed, stepAI, stepPed, vehicleCircles, type AICar, type Ped, type RoadUser, type VehicleKind } from "./traffic";
import { ELEV } from "./maps/elevation";
import { getMap, type MapId, type WorldMap } from "./maps";
import { WALKER, isJaywalking, makeWalkers, stepWalker, type Walker } from "./walkers";
import type { NetJunction, ParkedCar, StopLine } from "./maps/network";
import { evaluateParking, leftTheSpace, parkingCoach, parkingPose, parkingSensors, parkingSpots, type CoachStep, type ParkingKind, type ParkingOutcome, type ParkingSpot, type ParkingStats } from "./parking";
import { TRAIN, makeTrains, sampleTrain, stepTrains, type TrainState } from "./trains";
import {
  GEARBOX,
  gearLabel,
  makePowertrain,
  requestGear,
  requestSelector,
  restartEngine,
  stepPowertrain,
  type AutoSelector,
  type Powertrain,
  type TransmissionType,
} from "./transmission";
import { ROUTE_DEVIATION_M, distToPolyline, progressOn, type Cue, type Leg } from "./route";
import {
  EVALUATION_CONFIG,
  PARKING_CONFIG,
  VIOLATIONS,
  evaluate,
  speedSeverity,
  type FaultCounts,
  type Severity,
  type ViolationType,
  FOLLOW_CONFIG, GEAR_CONFIG, gearBandIssue, REVERSE_CONFIG,
} from "./rules-config";

/** exam: examiner and route · practice: instructor warns about every fault · free: nobody talks, faults are
 *  only listed at the end · parking: one parking manoeuvre on real streets / car parks. */
export type Mode = "menu" | "exam" | "practice" | "free" | "parking";
export type CameraMode = "third" | "first";
export type Indicator = "none" | "left" | "right";

export interface Violation {
  id: number;
  type: ViolationType;
  severity: Severity;
  title: string;
  explanation: string;
  tip: string;
  detail: string;
  time: number;
  location: string;
  x: number;
  z: number;
}

export interface Warning {
  id: number;
  title: string;
  text: string;
  severity: Severity;
  until: number;
}

export interface ExamResult {
  /** Which kind of session produced it (only exams are saved to the history). */
  kind: "exam" | "practice" | "free" | "parking";
  mapId: MapId;
  /** Where the car went (sampled), for the results map. */
  trail: Vec2[];
  parking?: ParkingOutcome;
  apto: boolean;
  reason: string;
  durationSec: number;
  completed: boolean;
  counts: FaultCounts;
  violations: Violation[];
  suggestions: string[];
  transmission: TransmissionType;
  camera: CameraMode;
}

export interface Notice {
  text: string;
  until: number;
}

const AI_COLORS = ["#b0262c", "#1f4f9a", "#e2e2e2", "#2b2b2b", "#c7a24a", "#2f6b3f", "#8e9399", "#f0efe9"];
/** Sant Cugat urban buses (light blue / white livery, simulated) and motorbike colours. */
const BUS_COLOR = "#2a8fd0";
const MOTO_COLORS = ["#c0392b", "#111111", "#f1c40f", "#2e86c1", "#e8e8e8"];

/** Vehicle mix on real-street maps (deterministic by spawn index): buses, motorbikes, vans, cars. */
export function kindForSpawn(i: number, realStreets: boolean): VehicleKind {
  if (realStreets && i % 9 === 4) return "bus";
  if (realStreets && i % 5 === 1) return "moto";
  if (i % 4 === 3) return "van";
  return "car";
}

interface RuleState {
  junction: Junction | null;
  jEntryYaw: number;
  jEntryT: number;
  inRing: boolean;
  ringEntryT: number;
  stopMin: number;
  offTimer: number;
  onTimer: number;
  offActive: boolean;
  wrongTimer: number;
  wrongActive: boolean;
  overTimer: number;
  overActive: boolean;
  overMax: number;
  overLimit: number;
  overX: number;
  overZ: number;
  overT: number;
  obstacleCd: number;
  vehicleCd: number;
  pedCd: number;
  crossingsInside: boolean[];
  legDeviated: boolean;
  parkTimer: number;
  gearCd: number;
  /** Real-network maps: junction being crossed, slowest speed before each stop line, last position. */
  netJ: NetJunction | null;
  lineMin: Map<StopLine, number>;
  prevX: number;
  prevZ: number;
}

function freshRules(crossings: number, x = 0, z = 0): RuleState {
  return {
    junction: null, jEntryYaw: 0, jEntryT: 0, inRing: false, ringEntryT: 0, stopMin: Infinity,
    offTimer: 0, onTimer: 0, offActive: false, wrongTimer: 0, wrongActive: false,
    overTimer: 0, overActive: false, overMax: 0, overLimit: 50, overX: 0, overZ: 0, overT: 0,
    obstacleCd: 0, vehicleCd: 0, pedCd: 0, crossingsInside: Array.from({ length: crossings }, () => false),
    legDeviated: false, parkTimer: 0, gearCd: 0, netJ: null, lineMin: new Map(), prevX: x, prevZ: z,
  };
}

const GEAR_NAMES: Record<number, string> = { [-1]: "marcha atrás", 0: "punto muerto", 1: "primera", 2: "segunda", 3: "tercera", 4: "cuarta", 5: "quinta", 6: "sexta" };

/** Driver inputs coming from controllers / steering wheels (merged with the keyboard each step). */
export interface HardwareInput {
  steer: number; // -1 right .. 1 left
  throttle: number; // 0..1
  brake: number; // 0..1
  clutch: boolean; // digital clutch (pad button)
  handbrake: boolean;
  /** Analog clutch pedal travel 0..1 (null when no pedal is mapped). */
  clutchPedal?: number | null;
  /** True when `steer` comes from a physical steering wheel (absolute position). */
  steerAbsolute?: boolean;
  /** H-shifter lever position: -1 R, 0 neutral, 1..6 (null when no shifter is mapped). */
  shifterGear?: number | null;
  /** Physical wheel angle in degrees, left positive (for the on-screen wheel). */
  wheelAngleDeg?: number | null;
}

/** Final pull-over: distance from the car's centre to the right kerb (car half width ≈ 0.9 m). */
export const PULL_OVER = { MIN_GAP: 0.85, MAX_GAP: 1.7 };

/** Live state of a parking exercise. */
export interface ParkingSession {
  spot: ParkingSpot;
  stats: ParkingStats;
  /** Visual guides (slot outline, distances) shown. */
  guides: boolean;
  /** Sim time of the first movement (null until the car moves). */
  t0: number | null;
  dir: 0 | 1 | -1;
  /** Seconds stopped with the handbrake / P inside the slot (finishes the exercise). */
  hold: number;
  touchCd: number;
}

const ORDINAL_EXIT = ["primera", "segunda", "tercera", "cuarta", "quinta", "sexta"];
/** Short spoken reminder just before a manoeuvre that was announced far away. */
export function cueReminder(cue: Cue): string {
  if (cue.kind === "roundabout") return `En esta rotonda, la ${ORDINAL_EXIT[(cue.exit ?? 1) - 1] ?? `${cue.exit}ª`} salida.`;
  if (cue.kind === "left") return "En este cruce, a la izquierda.";
  if (cue.kind === "right") return "En este cruce, a la derecha.";
  return "Detenga el vehículo junto a la acera de la derecha.";
}

/** Pavement pedestrians kept around the player on real-street maps. */
export const WALKERS_NEAR = 120;

const NO_HW: HardwareInput = { steer: 0, throttle: 0, brake: 0, clutch: false, handbrake: false };

export class Game {
  mode: Mode = "menu";
  paused = false;
  t = 0;
  examTime = 0;
  /** Driving area chosen before a session (the exam always uses a map with an exam route). */
  mapId: MapId = "circuito";
  map: WorldMap = getMap("circuito");
  car: CarState = makeCar(this.map.start.x, this.map.start.z, this.map.start.yaw);
  /** Height of the road under the player (bridges, tunnels, ramps) and slope along the nose (+ uphill). */
  carY = 0;
  carGrade = 0;
  keys = { up: false, down: false, left: false, right: false, space: false, clutch: false };
  /** Player steering settings (keyboard steering speed, self-centring speed). */
  steerTuning = { keyRate: 1, returnRate: 1 };
  indicator: Indicator = "none";
  lastLeftOn = -99;
  lastRightOn = -99;
  cameraMode: CameraMode = "third";
  /** Chosen before a session; applied on start(). */
  transmission: TransmissionType = "automatic";
  pt: Powertrain = makePowertrain("automatic");
  notice: Notice | null = null;
  /** Analog inputs from a game controller (merged with the keyboard each step). */
  pad: HardwareInput = { ...NO_HW };
  /** Manual boxes: 5 or 6 forward gears (chosen before a session). */
  forwardGears: 5 | 6 = 5;
  headlights = false;
  hazard = false;
  ai: AICar[] = [];
  trains: TrainState[] = [];
  peds: Ped[] = [];
  /** Pedestrians strolling on the pavements (real-street maps only). */
  walkers: Walker[] = [];
  /** Horn held down (sound only). */
  horn = false;
  /** Parked cars of this session (the map's, minus any taken out for a parking exercise). */
  parked: ParkedCar[] = [];
  /** Sampled path of the car (results map). */
  trail: Vec2[] = [];
  private trailCd = 0;
  /** Parking exercise chosen before a session, and the running one. */
  parkingChoice: { kind: ParkingKind; index: number; guides: boolean } = { kind: "linea", index: 0, guides: true };
  parking: ParkingSession | null = null;
  /** Instructor's next step for the parking exercise (guides on), refreshed every step. */
  coach: CoachStep | null = null;
  private coachSaidN = 0;
  private coachSaidT = -99;
  private walkerCd = 0;
  violations: Violation[] = [];
  warnings: Warning[] = [];
  legIndex = 0;
  /** Exam legs of the active map (replaced by a new itinerary after a wrong turn on real streets). */
  route: Leg[] = [];
  /** Exam itinerary chosen before a session (null = a different start point and route every time). */
  examVariant: number | null = null;
  /** Itinerary of the running exam, and the one before it (never repeated straight away). */
  examVariantActive = 0;
  private lastExamVariant = -1;
  /** Street where the running exam started. */
  examStartName = "";
  /** Times the examiner had to plan a new way after a wrong turn. */
  reroutes = 0;
  private rerouteCd = 0;
  private cueIndex = 0;
  private cueReminded = false;
  private cueAnnounceDist = 0;
  private pullOverHint = false;
  instruction = "";
  finished = false;
  result: ExamResult | null = null;
  braking = false;
  speedLimit = 50;
  onSpeak: ((text: string) => void) | null = null;
  onFinish: ((r: ExamResult) => void) | null = null;
  onViolation: ((v: Violation) => void) | null = null;
  private nextId = 1;
  /** Put the car, stopped, in the right-hand lane of the street nearest (x, z) with that point on its right
   *  (shop map "Ir aquí"). Not allowed during an exam. Returns false when no street is near. */
  teleportNear(x: number, z: number): boolean {
    const net = this.map.network;
    if (!net || this.mode === "exam") return false;
    // the shop may sit deep inside a block or a mall: look around in growing rings for the closest point
    // that really is drivable carriageway (pedestrian squares and car parks don't count)
    const isRoad = (m: { seg: { ax: number; az: number; bx: number; bz: number }; u: number }) =>
      net.surfaceAt(m.seg.ax + (m.seg.bx - m.seg.ax) * m.u, m.seg.az + (m.seg.bz - m.seg.az) * m.u) === "road";
    let n = net.nearest(x, z);
    if (n && !isRoad(n)) n = null;
    for (let r = 15; !n && r <= 240; r += 15) {
      let bd = Infinity;
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const m = net.nearest(x + Math.cos(a) * r, z + Math.sin(a) * r);
        if (!m || !isRoad(m)) continue;
        const s0 = m.seg, d = Math.hypot(s0.ax + (s0.bx - s0.ax) * m.u - x, s0.az + (s0.bz - s0.az) * m.u - z);
        if (d < bd) { bd = d; n = m; }
      }
    }
    if (!n) return false;
    const s = n.seg;
    const px = s.ax + (s.bx - s.ax) * n.u, pz = s.az + (s.bz - s.az) * n.u;
    let tx = s.tx, tz = s.tz;
    const ow = s.road.oneway;
    if (ow === -1) { tx = -tx; tz = -tz; }
    else if (ow === 0 && (x - px) * -tz + (z - pz) * tx < 0) { tx = -tx; tz = -tz; }
    const off = ow === 0 ? s.road.hw * 0.5 : 0;
    const cx = px - tz * off, cz = pz + tx * off;
    this.car = makeCar(cx, cz, Math.atan2(tx, tz));
    this.pt = makePowertrain(this.transmission, this.forwardGears);
    this.carY = RoadNetwork.segH(s, n.u);
    this.carGrade = 0;
    this.updateLevel();
    this.trail.push({ x: cx, z: cz });
    return true;
  }

  private rs: RuleState = freshRules(0);
  private rng = mulberry32(99);

  constructor() {
    this.start("menu");
  }

  start(mode: Mode) {
    this.mode = mode;
    this.paused = false;
    this.examTime = 0;
    let map = getMap(mode === "parking" ? "santcugat" : this.mapId);
    if (mode === "exam" && !map.examRoute()) map = getMap(map.id === "barcelona" ? "santcugat" : "circuito");
    this.map = map;
    this.trains = makeTrains(map.network);
    this.parked = map.parked;
    this.parking = null;
    this.coach = null;
    this.coachSaidN = 1; // the intro already explains step 1
    this.coachSaidT = -99;
    let start = map.start;
    const examInfo = mode === "exam" ? map.examRoute(this.pickExamVariant(map)) : null;
    if (examInfo) {
      start = examInfo.start;
      this.examStartName = examInfo.startName;
      // keep the final stop clear of parked cars (each itinerary ends on a different street)
      const pull = examInfo.legs.find((l) => l.pullOver)?.target;
      this.parked = map.parked.filter(
        (p) => (!pull || Math.hypot(p.x - pull.x, p.z - pull.z) > 50) && Math.hypot(p.x - start.x, p.z - start.z) > 7,
      );
    }
    this.reroutes = 0;
    if (mode === "parking" && map.network) {
      const ch = this.parkingChoice;
      const list = parkingSpots(map.network, map.parked)[ch.kind];
      const spot = list[Math.min(ch.index, list.length - 1)];
      if (spot) {
        const gone = new Set(spot.removed);
        this.parked = map.parked.filter((p) => !gone.has(p));
        start = spot.start;
        this.parking = {
          spot, guides: ch.guides, t0: null, dir: 0, hold: 0, touchCd: 0,
          stats: { moves: 0, seconds: 0, touches: 0, kerbs: 0, signalled: false, leftSpace: false },
        };
      }
    }
    this.car = makeCar(start.x, start.z, start.yaw);
    this.trail = [{ x: start.x, z: start.z }];
    this.trailCd = 0;
    this.carY = 0;
    this.carGrade = 0;
    this.updateLevel();
    this.keys = { up: false, down: false, left: false, right: false, space: false, clutch: false };
    this.pt = makePowertrain(this.transmission, this.forwardGears);
    this.notice = null;
    this.pad = { ...NO_HW };
    this.shifterLast = NaN;
    this.headlights = false;
    this.hazard = false;
    this.indicator = "none";
    this.lastLeftOn = -99;
    this.lastRightOn = -99;
    this.violations = [];
    this.warnings = [];
    this.legIndex = 0;
    this.finished = false;
    this.result = null;
    this.rs = freshRules(map.crossings.length, this.car.x, this.car.z);
    this.rng = mulberry32(99);
    const loops = map.loops();
    this.ai = [];
    const real = !!map.network;
    for (const [li, frac, pref, fast] of map.aiSpawns()) {
      const loop = loops[li];
      if (!loop) continue;
      const i = this.ai.length;
      const k0 = kindForSpawn(i, real);
      const kind = fast && k0 === "bus" ? "car" : k0; // no city buses on the motorway
      const color = kind === "bus" ? BUS_COLOR : kind === "moto" ? MOTO_COLORS[i % MOTO_COLORS.length]! : AI_COLORS[i % AI_COLORS.length]!;
      const a = makeAI(i + 1, loop, loop.length * frac, color, kind === "bus" ? Math.min(pref, 0.8) : kind === "moto" ? Math.min(1, pref + 0.06) : pref, kind);
      // never spawn on top of another vehicle or the player
      const gap = kind === "bus" ? 22 : 14;
      if (this.ai.some((b) => Math.hypot(b.x - a.x, b.z - a.z) < gap && Math.abs(b.y - a.y) < 3) || Math.hypot(a.x - this.car.x, a.z - this.car.z) < (mode === "parking" ? 60 : 25)) continue;
      this.ai.push(a);
    }
    const pedColors = ["#c0392b", "#2e86c1", "#f1c40f", "#8e44ad", "#16a085"];
    this.peds = map.crossings.map((c, i) => makePed(c, i, pedColors[i % pedColors.length]!));
    this.walkers = map.network ? makeWalkers(map.network, this.rng, WALKERS_NEAR, this.car, 260) : [];
    this.horn = false;
    this.route = examInfo?.legs ?? [];
    this.pullOverHint = false;
    if (mode === "exam" && this.route[0]) this.beginLeg();
    else if (mode === "practice")
      this.say(
        map.id === "barcelona"
          ? "Modo práctica en el Eixample de Barcelona. Cuidado con los chaflanes, los carriles bus y los semáforos de cada cruce: te avisaré cada vez que cometas un error."
          : map.id === "santcugat"
          ? "Modo práctica en Sant Cugat del Vallès. Conduce libremente por el centro: te avisaré cada vez que cometas un error."
          : "Modo práctica. Conduce libremente por la ciudad: te avisaré cada vez que cometas un error.",
      );
    else if (mode === "parking" && this.parking) this.say(parkingIntro(this.parking.spot));
    else this.instruction = "";
  }

  restart() {
    this.start(this.mode);
  }

  /** Chosen itinerary, or a random one different from the previous exam. */
  private pickExamVariant(map: WorldMap): number {
    const n = map.examVariants;
    let v = this.examVariant ?? -1;
    if (v < 0 || v >= n) {
      v = Math.floor(Math.random() * n);
      if (n > 1 && v === this.lastExamVariant) v = (v + 1 + Math.floor(Math.random() * (n - 1))) % n;
    }
    this.examVariantActive = v;
    this.lastExamVariant = v;
    return v;
  }

  say(text: string) {
    this.instruction = text;
    this.onSpeak?.(text);
  }

  toggleIndicator(side: "left" | "right") {
    this.indicator = this.indicator === side ? "none" : side;
  }

  toggleHeadlights() {
    this.headlights = !this.headlights;
  }

  /** Hazard lights blink both sides but never count as signalling a manoeuvre. */
  toggleHazard() {
    this.hazard = !this.hazard;
  }

  get handbrakeOn() {
    return this.keys.space || this.pad.handbrake;
  }

  /** Sequential shift for controllers: manual R ⇄ N ⇄ 1..5, automatic P ⇄ R ⇄ N ⇄ D. */
  shiftUp() {
    if (this.pt.type === "manual") {
      if (this.pt.gear < this.pt.forwardGears) this.shift(this.pt.gear + 1);
    } else {
      const order = ["P", "R", "N", "D"] as const;
      const i = order.indexOf(this.pt.selector);
      if (i < order.length - 1) this.select(order[i + 1]!);
    }
  }

  shiftDown() {
    if (this.pt.type === "manual") {
      if (this.pt.gear > -1) this.shift(this.pt.gear - 1);
    } else {
      const order = ["P", "R", "N", "D"] as const;
      const i = order.indexOf(this.pt.selector);
      if (i > 0) this.select(order[i - 1]!);
    }
  }

  toggleCamera() {
    this.cameraMode = this.cameraMode === "third" ? "first" : "third";
  }

  get active() {
    return this.mode !== "menu" && !this.finished;
  }

  get speedKmh() {
    return Math.abs(this.car.speed) * 3.6;
  }

  /** Exam time limit for the active map (seconds). */
  get examLimit() {
    return this.map.id === "circuito" ? EVALUATION_CONFIG.examMaxSeconds : EVALUATION_CONFIG.examMaxSecondsRealStreets;
  }

  /** Expected exam duration for the active map (seconds). */
  get examTarget() {
    return this.map.id === "circuito" ? EVALUATION_CONFIG.examTargetSeconds : EVALUATION_CONFIG.examTargetSecondsRealStreets;
  }

  get currentLeg() {
    return this.mode === "exam" ? this.route[this.legIndex] ?? null : null;
  }

  get gearLabel() {
    return gearLabel(this.pt);
  }

  // ---------- transmission ----------
  private shifterLast = NaN;

  private get clutchHeld() {
    if (this.keys.clutch || this.pad.clutch) return true;
    const pedal = this.pad.clutchPedal;
    return (pedal ?? this.pt.clutch) >= GEARBOX.SHIFT_CLUTCH_MIN;
  }

  private gearFault(gear: number, reason: "sin_embrague" | "en_movimiento" | "no_existe") {
    if (reason === "no_existe") {
      this.notify(`Este coche solo tiene ${this.pt.forwardGears} marchas.`);
      return;
    }
    if (this.rs.gearCd > 0) return;
    this.rs.gearCd = 2;
    this.addViolation(
      "cambio_marcha",
      reason === "sin_embrague" ? `Intento de meter ${GEAR_NAMES[gear]} sin pisar el embrague` : `Intento de meter ${GEAR_NAMES[gear]} con el coche en movimiento`,
    );
    this.notify(reason === "sin_embrague" ? "¡Crac! Pisa el embrague a fondo para cambiar de marcha." : "Detén el coche antes de cambiar el sentido de la marcha.");
  }

  /** Manual gear request: -1 = R, 0 = N, 1..6. */
  shift(gear: number) {
    if (this.pt.type !== "manual" || !this.active) return;
    // a held clutch key / pedal counts as clutch down even if the simulated pedal is still travelling
    if (this.clutchHeld) this.pt.clutch = Math.max(this.pt.clutch, GEARBOX.SHIFT_CLUTCH_MIN, this.pad.clutchPedal ?? 0);
    const r = requestGear(this.pt, gear, this.car.speed);
    if (!r.ok) this.gearFault(gear, r.reason);
  }

  /** H-pattern shifter: the lever position is the wanted gear; engaging needs the clutch down. */
  private applyShifter(target: number) {
    const pt = this.pt;
    if (pt.type !== "manual") return;
    if (Number.isNaN(this.shifterLast)) {
      // first reading of a session: never fault for where the lever was left
      this.shifterLast = target;
      if (target !== 0 && target !== pt.gear) this.notify("Pon la palanca en punto muerto y pisa el embrague para empezar.");
      return;
    }
    const moved = target !== this.shifterLast;
    this.shifterLast = target;
    if (target === pt.gear) return;
    if (target === 0) {
      pt.gear = 0; // taking it out of gear works without the clutch
      return;
    }
    if (this.clutchHeld) {
      pt.clutch = Math.max(pt.clutch, this.pad.clutchPedal ?? 1);
      const r = requestGear(pt, target, this.car.speed);
      if (!r.ok && moved) this.gearFault(target, r.reason);
    } else {
      pt.gear = 0; // grinds and stays in neutral until the clutch is pressed
      if (moved) this.gearFault(target, "sin_embrague");
    }
  }

  /** Automatic selector request (P / R / N / D). */
  select(sel: AutoSelector) {
    if (this.pt.type !== "automatic" || !this.active) return;
    if (!requestSelector(this.pt, sel, this.car.speed)) this.notify("Detén el coche antes de seleccionar P o R.");
  }

  restartEngine() {
    if (!this.active || this.pt.engineOn) return;
    if (!restartEngine(this.pt)) this.notify("Pisa el embrague (Shift) o pon punto muerto (0) para arrancar el motor.");
    else this.notify("Motor arrancado.");
  }

  notify(text: string) {
    this.notice = { text, until: this.t + 3.5 };
  }

  step(rawDt: number) {
    if (this.paused) return;
    const dt = Math.min(rawDt, 0.05);
    this.t += dt;
    // menu backdrop: a still city (no traffic or physics) so it stays calm and cheap behind the menus
    if (this.mode === "menu") return;
    if (this.mode === "exam" && !this.finished) this.examTime += dt;
    this.rs.gearCd -= dt;
    const k = this.keys;
    let inp: DriveInput;
    if (this.active) {
      const pad = this.pad;
      const keySteer = (k.left ? 1 : 0) - (k.right ? 1 : 0);
      if (pad.shifterGear != null) this.applyShifter(pad.shifterGear);
      const out = stepPowertrain(
        this.pt,
        { throttle: Math.max(k.up ? 1 : 0, pad.throttle), brake: Math.max(k.down ? 1 : 0, pad.brake), clutch: k.clutch || pad.clutch, clutchPedal: pad.clutchPedal ?? null },
        this.car.speed,
        dt,
      );
      const wheel = keySteer === 0 && !!pad.steerAbsolute;
      inp = {
        throttle: 0,
        brake: out.brake,
        steer: keySteer !== 0 ? keySteer : pad.steer,
        handbrake: this.handbrakeOn || out.park,
        engine: out.accel,
        steerAbsolute: wheel,
        steerRateScale: keySteer !== 0 ? this.steerTuning.keyRate : 1,
        steerReturnScale: this.steerTuning.returnRate,
        slope: this.carGrade,
      };
      if (out.stalled) {
        this.addViolation("calado", `Motor calado en ${GEAR_NAMES[this.pt.gear]}`);
        this.notify("Motor calado. Pisa el embrague y pulsa K (o ARRANCAR) para volver a arrancar.");
      }
    } else {
      inp = { throttle: 0, brake: 0, steer: 0, handbrake: true };
    }
    stepCar(this.car, inp, dt);
    this.braking = (inp.brake > 0 && Math.abs(this.car.speed) > 0.2) || inp.handbrake;
    if (this.notice && this.notice.until < this.t) this.notice = null;

    stepTrains(this.trains, dt);
    this.resolveCollisions(dt);
    this.updateLevel();

    const player: RoadUser = { x: this.car.x, z: this.car.z, y: this.carY, half: 2.1 };
    // one snapshot of every road user per step (each AI skips its own entry)
    const users: RoadUser[] = [player];
    for (const b of this.ai) users.push({ x: b.x, z: b.z, yaw: b.yaw, y: b.y, half: VEHICLE[b.kind].half, ref: b });
    // pedestrians crossing mid-block: AI drivers brake for them like for an obstacle right ahead
    for (const w of this.walkers) if (isJaywalking(w)) users.push({ x: w.x, z: w.z, y: this.map.network?.heightAt(w.x, w.z) ?? 0, half: 0.4 });
    for (const a of this.ai) stepAI(a, users, this.peds, this.t, dt, this.map.aiEnv);
    separateAI(this.ai);
    for (const p of this.peds) stepPed(p, player, this.ai, this.rng, dt);
    const net = this.map.network;
    if (net && this.walkers.length) {
      const vehicles: Vec2[] = [player, ...this.ai];
      for (const w of this.walkers) stepWalker(w, net, vehicles, this.rng, dt);
      // keep pedestrians around the player: walkers left far behind reappear nearby, out of sight range
      this.walkerCd -= dt;
      if (this.walkerCd <= 0) {
        this.walkerCd = 1;
        for (let i = 0; i < this.walkers.length; i++) {
          const w = this.walkers[i]!;
          if (Math.hypot(w.x - player.x, w.z - player.z) < WALKER.VIEW_RADIUS + 80) continue;
          const fresh = makeWalkers(net, this.rng, 1, player, WALKER.VIEW_RADIUS)[0];
          if (fresh && Math.hypot(fresh.x - player.x, fresh.z - player.z) > 90) this.walkers[i] = fresh;
          break; // at most one per second
        }
      }
    }

    if (this.indicator === "left") this.lastLeftOn = this.t;
    if (this.indicator === "right") this.lastRightOn = this.t;

    if (this.active) {
      this.updateRules(dt);
      if (this.mode === "exam") {
        this.updateRoute(dt);
        if (this.examTime >= this.examLimit) this.finish(false);
      }
      if (this.mode === "parking") this.updateParking(dt);
      this.trailCd -= dt;
      const last = this.trail[this.trail.length - 1];
      if (this.trailCd <= 0 && (!last || Math.hypot(last.x - this.car.x, last.z - this.car.z) > (this.mode === "parking" ? 0.8 : 4))) {
        this.trailCd = this.mode === "parking" ? 0.25 : 1;
        this.trail.push({ x: this.car.x, z: this.car.z });
      }
    }
    this.speedLimit = this.map.speedLimitAt(this.car.x, this.car.z, this.carY);
    this.rs.prevX = this.car.x;
    this.rs.prevZ = this.car.z;
    this.warnings = this.warnings.filter((w) => w.until > this.t);
  }

  // ---------- collisions ----------
  private resolveCollisions(dt: number) {
    const c = this.car;
    const rs = this.rs;
    rs.obstacleCd -= dt;
    rs.vehicleCd -= dt;
    rs.pedCd -= dt;
    const R = CAR.CIRCLE_R;
    let hit = false;
    let impact = 0;
    // posts, trees and kerbside objects stand at ground level: skip them on bridges / in tunnels
    const ground = Math.abs(this.carY) < 2.5;
    for (const ob of ground ? this.map.obstacles : []) {
      if (c.x < ob.x0 - 4 || c.x > ob.x1 + 4 || c.z < ob.z0 - 4 || c.z > ob.z1 + 4) continue;
      for (const sgn of [1, -1]) {
        const cx = c.x + Math.sin(c.yaw) * CAR.CIRCLE_OFF * sgn;
        const cz = c.z + Math.cos(c.yaw) * CAR.CIRCLE_OFF * sgn;
        const px = Math.max(ob.x0, Math.min(cx, ob.x1));
        const pz = Math.max(ob.z0, Math.min(cz, ob.z1));
        let dx = cx - px;
        let dz = cz - pz;
        let d = Math.hypot(dx, dz);
        if (d >= R) continue;
        if (d < 1e-4) {
          // center inside the box: push out through the nearest face
          const opts = [
            { d: cx - ob.x0, x: -1, z: 0 },
            { d: ob.x1 - cx, x: 1, z: 0 },
            { d: cz - ob.z0, x: 0, z: -1 },
            { d: ob.z1 - cz, x: 0, z: 1 },
          ].sort((a, b) => a.d - b.d)[0]!;
          dx = opts.x;
          dz = opts.z;
          d = -opts.d;
          c.x += dx * (R - d);
          c.z += dz * (R - d);
        } else {
          c.x += (dx / d) * (R - d);
          c.z += (dz / d) * (R - d);
        }
        impact = Math.max(impact, Math.abs(c.speed));
        hit = true;
      }
    }
    if (this.map.pushOut) {
      for (const sgn of [1, -1]) {
        const cx = c.x + Math.sin(c.yaw) * CAR.CIRCLE_OFF * sgn;
        const cz = c.z + Math.cos(c.yaw) * CAR.CIRCLE_OFF * sgn;
        const p = this.map.pushOut(cx, cz, R, this.carY);
        if (!p) continue;
        c.x += p.x;
        c.z += p.z;
        impact = Math.max(impact, Math.abs(c.speed));
        hit = true;
      }
    }
    // railway fences and ballast: road crossings stay open at their own level
    if (this.map.railPush) {
      for (const sgn of [1, -1]) {
        const cx = c.x + Math.sin(c.yaw) * CAR.CIRCLE_OFF * sgn;
        const cz = c.z + Math.cos(c.yaw) * CAR.CIRCLE_OFF * sgn;
        const p = this.map.railPush(cx, cz, R, this.carY);
        if (!p) continue;
        c.x += p.x;
        c.z += p.z;
        impact = Math.max(impact, Math.abs(c.speed));
        hit = true;
      }
    }
    // parked cars (two circles each)
    if (ground && this.parked.length) {
      for (const pc of this.parked) {
        if (Math.abs(pc.x - c.x) > 6 || Math.abs(pc.z - c.z) > 6) continue;
        for (const o of vehicleCircles("car", pc.x, pc.z, pc.yaw)) {
          for (const sgn of [1, -1]) {
            const cx = c.x + Math.sin(c.yaw) * CAR.CIRCLE_OFF * sgn;
            const cz = c.z + Math.cos(c.yaw) * CAR.CIRCLE_OFF * sgn;
            const dx = cx - o.x;
            const dz = cz - o.z;
            const d = Math.hypot(dx, dz);
            if (d >= R + o.r || d < 1e-4) continue;
            c.x += (dx / d) * (R + o.r - d);
            c.z += (dz / d) * (R + o.r - d);
            impact = Math.max(impact, Math.abs(c.speed));
            hit = true;
          }
        }
      }
    }
    if (hit && this.parking && this.active) this.parkingTouch();
    if (hit) {
      c.speed *= -0.2;
      if (this.active && impact > 1.5 && rs.obstacleCd <= 0) {
        this.addViolation("colision_obstaculo", `Impacto a ${Math.round(impact * 3.6)} km/h`);
        rs.obstacleCd = 3;
      }
    }
    // parapets on bridges / ramps and tunnel walls: the car scrapes along them
    if (this.map.levelPush) {
      for (const sgn of [1, -1]) {
        const cx = c.x + Math.sin(c.yaw) * CAR.CIRCLE_OFF * sgn;
        const cz = c.z + Math.cos(c.yaw) * CAR.CIRCLE_OFF * sgn;
        const p = this.map.levelPush(cx, cz, R, this.carY);
        if (!p) continue;
        c.x += p.x;
        c.z += p.z;
        const l = Math.hypot(p.x, p.z) || 1;
        const into = Math.abs(c.speed * (Math.sin(c.yaw) * p.x + Math.cos(c.yaw) * p.z)) / l;
        c.speed *= into > 2 ? 0.5 : 0.96;
        if (this.active && into > 2.5 && rs.obstacleCd <= 0) {
          this.addViolation("colision_obstaculo", `Roce contra el pretil o la pared a ${Math.round(into * 3.6)} km/h`);
          rs.obstacleCd = 3;
        }
      }
    }
    this.checkFollowing(dt);
    this.checkGear(dt);
    this.checkReverse(dt);
    const mine = carCircles(c.x, c.z, c.yaw);
    for (const a of this.ai) {
      if (Math.abs(a.x - c.x) > 12 || Math.abs(a.z - c.z) > 12 || !this.sameLevel(a)) continue;
      const theirs = vehicleCircles(a.kind, a.x, a.z, a.yaw);
      for (const m of mine) {
        for (const o of theirs) {
          const dx = m.x - o.x;
          const dz = m.z - o.z;
          const d = Math.hypot(dx, dz);
          if (d < R + o.r && d > 1e-4) {
            const push = R + o.r - d;
            c.x += (dx / d) * push;
            c.z += (dz / d) * push;
            const rel = Math.abs(c.speed) + a.speed;
            if (this.parking && this.active) this.parkingTouch();
            c.speed *= -0.3;
            a.speed = 0;
            if (this.active && rs.vehicleCd <= 0 && rel > 0.8) {
              this.addViolation("colision_vehiculo", `Choque a ${Math.round(rel * 3.6)} km/h relativos`);
              rs.vehicleCd = 4;
            }
          }
        }
      }
    }
    // A train cannot dodge a car left on a crossing. Resolve against each carriage's oriented box.
    for (const train of this.trains) {
      for (let i = 0; i < train.cars; i++) {
        const p = sampleTrain(train.path, train.s - i * TRAIN.CAR_GAP);
        if (!p || Math.abs(p.y - this.carY) > 2.5 || Math.abs(p.x - c.x) > 14 || Math.abs(p.z - c.z) > 14) continue;
        const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
        const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
        for (const m of carCircles(c.x, c.z, c.yaw)) {
          const dx = m.x - p.x, dz = m.z - p.z;
          const along = dx * fx + dz * fz;
          const lateral = dx * rx + dz * rz;
          const penLong = TRAIN.CAR_HALF_LENGTH + R - Math.abs(along);
          const penLat = TRAIN.CAR_HALF_WIDTH + R - Math.abs(lateral);
          if (penLong <= 0 || penLat <= 0) continue;
          if (penLat < penLong) {
            const sign = lateral >= 0 ? 1 : -1;
            c.x += rx * penLat * sign;
            c.z += rz * penLat * sign;
          } else {
            const sign = along >= 0 ? 1 : -1;
            c.x += fx * penLong * sign;
            c.z += fz * penLong * sign;
          }
          const rel = Math.abs(c.speed) + train.speed;
          c.speed *= -0.2;
          if (this.active && rs.vehicleCd <= 0) {
            this.addViolation("colision_vehiculo", `Contacto con un tren a ${Math.round(rel * 3.6)} km/h relativos`);
            rs.vehicleCd = 4;
          }
        }
      }
    }
  }

  /** Seconds spent too close to the vehicle ahead, and cooldown after a safety-distance fault. */
  private followT = 0;
  private followCd = 0;
  /** Time gap (s) to the vehicle ahead in our lane, or null. Updated every step. */
  followGap: number | null = null;

  private checkFollowing(dt: number) {
    const c = this.car;
    this.followCd -= dt;
    const fy = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    let best: number | null = null;
    for (const a of this.ai) {
      const dx = a.x - c.x, dz = a.z - c.z;
      if (Math.abs(dx) > 60 || Math.abs(dz) > 60 || !this.sameLevel(a)) continue;
      const f = dx * fy + dz * fz;
      const lat = dx * fz - dz * fy;
      if (f <= 0 || Math.abs(lat) > 1.4) continue;
      if (Math.cos(a.yaw - c.yaw) < 0.9) continue; // only a vehicle going our way
      const gap = Math.max(0, f - (a.kind === "bus" ? 7 : 4.6));
      if (best === null || gap < best) best = gap;
    }
    this.followGap = best !== null && c.speed > 1 ? best / c.speed : null;
    const close = this.followGap !== null && c.speed > FOLLOW_CONFIG.minSpeed && this.followGap < FOLLOW_CONFIG.minGapSeconds;
    this.followT = close ? this.followT + dt : 0;
    if (this.active && this.followT > FOLLOW_CONFIG.holdSeconds && this.followCd <= 0) {
      this.addViolation("distancia_seguridad", `Separación de ${this.followGap!.toFixed(1)} s a ${Math.round(c.speed * 3.6)} km/h`);
      this.followCd = FOLLOW_CONFIG.cooldown;
      this.followT = 0;
    }
  }

  private gearT = 0;
  private gearCd = 0;
  /** Shift hint for the HUD: "up" / "down" when the rpm band is wrong, else null. */
  gearHint: "up" | "down" | null = null;

  private revT = 0;
  private revDist = 0;
  private revFlagged = false;

  /** Reversing too fast or too far (not in parking practice, where manoeuvres are the point). */
  private checkReverse(dt: number) {
    const v = this.car.speed;
    if (v >= -0.2) {
      this.revT = 0;
      this.revDist = 0;
      this.revFlagged = false;
      return;
    }
    this.revDist += -v * dt;
    this.revT = -v * 3.6 > REVERSE_CONFIG.maxKmh ? this.revT + dt : 0;
    if (!this.active || this.mode === "parking" || this.revFlagged) return;
    if (this.revT > REVERSE_CONFIG.holdSeconds) {
      this.addViolation("marcha_atras", `Marcha atrás a ${Math.round(-v * 3.6)} km/h`);
      this.revFlagged = true;
    } else if (this.revDist > REVERSE_CONFIG.maxMetres) {
      this.addViolation("marcha_atras", `${Math.round(this.revDist)} m seguidos marcha atrás`);
      this.revFlagged = true;
    }
  }

  private checkGear(dt: number) {
    this.gearCd -= dt;
    const p = this.pt;
    const issue = p.type === "manual" && p.engineOn ? gearBandIssue(p.gear, p.rpm, p.clutch) : null;
    this.gearHint = issue === "alta" && p.gear < p.forwardGears ? "up" : issue === "baja" ? "down" : null;
    this.gearT = issue ? this.gearT + dt : 0;
    if (this.active && issue && this.gearT > GEAR_CONFIG.holdSeconds && this.gearCd <= 0) {
      this.addViolation("marcha_inadecuada", issue === "alta" ? `Motor a ${Math.round(p.rpm)} rpm en ${p.gear}.ª` : `Motor a ${Math.round(p.rpm)} rpm en ${p.gear}.ª, marcha demasiado larga`);
      this.gearCd = GEAR_CONFIG.cooldown;
      this.gearT = 0;
    }
  }

  /** Is an AI vehicle on the player's level (not on a bridge above / in a tunnel below)? */
  private sameLevel(a: AICar) {
    return Math.abs(a.y - this.carY) < AI.LEVEL;
  }

  /** Road height under the player and slope along the nose (flat maps: 0). */
  private updateLevel() {
    const hm = this.map.heightAt;
    if (!hm) {
      this.carY = 0;
      this.carGrade = 0;
      return;
    }
    const c = this.car;
    this.carY = hm(c.x, c.z, this.carY);
    // sample under both axles (wheelbase ~2.6 m) and ease the pitch so ramp starts/ends roll in smoothly
    const fx = Math.sin(c.yaw) * 1.3;
    const fz = Math.cos(c.yaw) * 1.3;
    let hf = hm(c.x + fx, c.z + fz, this.carY);
    let hb = hm(c.x - fx, c.z - fz, this.carY);
    // an axle sample that jumped to another level (bridge edge, tunnel mouth, road below) is ignored
    if (Math.abs(hf - this.carY) > 0.6) hf = this.carY;
    if (Math.abs(hb - this.carY) > 0.6) hb = this.carY;
    const target = Math.max(-0.15, Math.min(0.15, (hf - hb) / 2.6));
    this.carGrade += (target - this.carGrade) * 0.25;
    // keep the body resting on both axles instead of the centre point only
    this.carY = Math.max(this.carY, (hf + hb) / 2 - 0.02);
  }

  // ---------- rule checks ----------
  private updateRules(dt: number) {
    const c = this.car;
    const rs = this.rs;
    const fwd = { x: Math.sin(c.yaw), z: Math.cos(c.yaw) };
    const speedAbs = Math.abs(c.speed);
    const vdir = c.speed >= 0 ? fwd : { x: -fwd.x, z: -fwd.z };

    const circuit = this.map.id === "circuito";
    // STOP approach tracking (before the junction box)
    let inStopApproach = false;
    if (circuit) for (const j of JUNCTIONS) {
      if (j.type !== "stop" || !j.stem) continue;
      const a = ARM_VEC[j.stem];
      const along = (c.x - j.x) * a.x + (c.z - j.z) * a.z;
      const lat = Math.abs((c.x - j.x) * a.z - (c.z - j.z) * a.x);
      if (along > JH - 0.5 && along < 24 && lat <= RW + 0.5) {
        inStopApproach = true;
        rs.stopMin = Math.min(rs.stopMin, speedAbs);
      }
    }

    // Junction boxes
    const j = circuit ? junctionAt(c.x, c.z) : null;
    if (!circuit) this.updateNetRules(speedAbs, vdir);
    if (j !== rs.junction) {
      if (rs.junction) this.onJunctionExit();
      if (j) this.onJunctionEnter(j, vdir, speedAbs);
      rs.junction = j;
    }
    if (!inStopApproach && !rs.junction) rs.stopMin = Infinity;

    // Roundabout
    const inRing = this.map.ringAt(c.x, c.z, this.carY);
    if (inRing !== rs.inRing) {
      if (inRing) {
        rs.ringEntryT = this.t;
        const yieldFail = this.ai.some((a) => {
          if (!this.sameLevel(a) || !this.map.ringAt(a.x, a.z, a.y) || a.speed < 1) return false;
          const dx = c.x - a.x;
          const dz = c.z - a.z;
          return Math.hypot(dx, dz) < 14 && a.vx * dx + a.vz * dz > 0;
        });
        if (yieldFail && c.speed > 1) this.addViolation("ceder_paso", "Entrada en la rotonda sin ceder el paso a un vehículo que circulaba por ella");
      } else if (this.t - rs.ringEntryT > 1.5 && c.speed > 0.5) {
        if (this.lastRightOn < rs.ringEntryT - 1) this.addViolation("intermitente", "Salida de la rotonda sin intermitente derecho");
        if (this.indicator === "right") this.indicator = "none";
      }
      rs.inRing = inRing;
    }

    // Wheels off the road
    const right = { x: -Math.cos(c.yaw), z: Math.sin(c.yaw) };
    let off = false;
    for (const lon of [1.35, -1.35]) {
      for (const lat of [0.8, -0.8]) {
        const wx = c.x + fwd.x * lon + right.x * lat;
        const wz = c.z + fwd.z * lon + right.z * lat;
        if (this.map.surfaceAt(wx, wz, this.carY) !== "road") off = true;
      }
    }
    if (off && speedAbs > 0.3) {
      rs.offTimer += dt;
      rs.onTimer = 0;
    } else if (!off) {
      rs.offTimer = 0;
      rs.onTimer += dt;
      if (rs.onTimer > 1.5) rs.offActive = false;
    }
    if (rs.offTimer > 0.25 && !rs.offActive) {
      rs.offActive = true;
      const s = this.map.surfaceAt(c.x + fwd.x * 1.35, c.z + fwd.z * 1.35, this.carY);
      this.addViolation("acera", s === "island" ? "Invasión de la isleta central" : "Las ruedas han invadido la acera");
    }

    // Wrong way
    const exp = this.map.expectedDir(c.x, c.z, this.carY);
    if (exp && c.speed > 2 && fwd.x * exp.x + fwd.z * exp.z < -0.5) rs.wrongTimer += dt;
    else rs.wrongTimer = Math.max(0, rs.wrongTimer - dt);
    if (rs.wrongTimer > 1.2 && !rs.wrongActive) {
      rs.wrongActive = true;
      this.addViolation("sentido_contrario", inRing ? "Circulación en sentido horario dentro de la rotonda" : "Circulación por el carril del sentido contrario");
    }
    if (rs.wrongTimer === 0) rs.wrongActive = false;

    // Speed
    const limit = this.map.speedLimitAt(c.x, c.z, this.carY);
    const kmh = speedAbs * 3.6;
    const over = kmh - limit;
    if (over > EVALUATION_CONFIG.speedTolerance) {
      rs.overTimer += dt;
      if (rs.overTimer > 1.5 && !rs.overActive) {
        rs.overActive = true;
        rs.overMax = over;
        rs.overLimit = limit;
        rs.overX = c.x;
        rs.overZ = c.z;
        rs.overT = this.mode === "exam" ? this.examTime : this.t;
        if (this.mode === "practice" || this.mode === "parking")
          this.warn("Exceso de velocidad", `Circulas a ${Math.round(kmh)} km/h en una vía limitada a ${limit} km/h. Reduce la velocidad.`, "leve");
      }
    } else rs.overTimer = 0;
    if (rs.overActive) {
      rs.overMax = Math.max(rs.overMax, over);
      if (over <= 0) this.closeSpeedEpisode();
    }

    // Pedestrian crossings
    this.map.crossings.forEach((cr, i) => {
      const l = crossingLocal(cr, c.x, c.z);
      const inside = Math.abs(l.along) < CROSSING_HALF + 0.3 && Math.abs(l.cross) < cr.hw;
      if (inside && !rs.crossingsInside[i] && speedAbs > 0.5) {
        const ped = this.peds.find((p) => p.crossingIdx === i);
        if (ped && pedOnRoad(ped)) this.addViolation("ceder_peaton", "Paso por el paso de peatones mientras un peatón cruzaba");
      }
      rs.crossingsInside[i] = inside;
    });

    // Hitting pedestrians
    if (rs.pedCd <= 0) {
      const circles = carCircles(c.x, c.z, c.yaw);
      const hit = (q: { x: number; z: number }) => circles.some((k) => Math.hypot(k.x - q.x, k.z - q.z) < CAR.CIRCLE_R + 0.35) && speedAbs > 0.3;
      for (const p of this.peds) {
        if (hit(p)) {
          this.addViolation("atropello", "Contacto con un peatón");
          rs.pedCd = 4;
          p.state = "wait";
          p.timer = 6;
          placePed(p);
          c.speed = 0;
          break;
        }
      }
      const w = rs.pedCd <= 0 ? this.walkers.find(hit) : undefined;
      if (w) {
        this.addViolation("atropello", "Contacto con un peatón en la acera o al cruzar");
        rs.pedCd = 4;
        w.dir = (w.dir === 1 ? -1 : 1) as 1 | -1;
        c.speed = 0;
      }
    }
  }

  /** Rules on real road networks: stop lines (lights and STOP signs) and indicators at junctions. */
  private updateNetRules(speedAbs: number, vdir: Vec2) {
    const c = this.car;
    const rs = this.rs;
    for (const L of this.map.stopLines ?? []) {
      if (Math.abs(c.x - L.x) > 30 || Math.abs(c.z - L.z) > 30) {
        rs.lineMin.delete(L);
        continue;
      }
      if (Math.abs(L.y - this.carY) > ELEV.LEVEL_TOL) continue; // stop line on another level
      const lat = Math.abs((c.x - L.x) * -L.tz + (c.z - L.z) * L.tx);
      if (lat > L.hw + 1) continue;
      const a1 = (c.x - L.x) * L.tx + (c.z - L.z) * L.tz;
      const a0 = (rs.prevX - L.x) * L.tx + (rs.prevZ - L.z) * L.tz;
      const heading = vdir.x * L.tx + vdir.z * L.tz;
      if (a1 < 0 && a1 > -20 && heading > 0.5) rs.lineMin.set(L, Math.min(rs.lineMin.get(L) ?? Infinity, speedAbs));
      if (a0 < 0 && a1 >= 0 && heading > 0.6 && speedAbs > 0.3) {
        if (L.junction) {
          if (lightState(L.junction, L.group, this.t) === "red") this.addViolation("semaforo_rojo", `Semáforo en rojo: ${L.name}`);
        } else {
          const min = rs.lineMin.get(L) ?? speedAbs;
          if (min > 0.6) this.addViolation("stop", `${L.name}: velocidad mínima antes de la línea ${Math.round(min * 3.6)} km/h`);
          else {
            const priority = this.ai.some((a) => {
              if (a.speed < 1 || !this.sameLevel(a) || this.map.ringAt(a.x, a.z, a.y)) return false;
              const dx = c.x - a.x;
              const dz = c.z - a.z;
              return Math.hypot(dx, dz) < 20 && a.vx * dx + a.vz * dz > 0 && Math.abs(a.vx * L.tx + a.vz * L.tz) < 0.5 * a.speed;
            });
            if (priority) this.addViolation("ceder_paso", "Incorporación desde el STOP con un vehículo con prioridad aproximándose");
          }
        }
        rs.lineMin.delete(L);
      }
    }
    // indicators when turning at a junction (roundabouts have their own check)
    const j = this.map.junctionAt?.(c.x, c.z, this.carY) ?? null;
    const nj = j && !j.roundabout ? j : null;
    if (nj !== rs.netJ) {
      if (rs.netJ) this.onJunctionExit();
      if (nj) {
        rs.jEntryYaw = c.yaw;
        rs.jEntryT = this.t;
      }
      rs.netJ = nj;
    }
  }

  private closeSpeedEpisode() {
    const rs = this.rs;
    if (!rs.overActive) return;
    rs.overActive = false;
    const sev = speedSeverity(rs.overMax);
    this.addViolation(
      "velocidad",
      `Velocidad máxima ${Math.round(rs.overLimit + rs.overMax)} km/h en una vía limitada a ${rs.overLimit} km/h`,
      { severity: sev, x: rs.overX, z: rs.overZ, time: rs.overT, silent: true },
    );
  }

  private onJunctionEnter(j: Junction, vdir: Vec2, speedAbs: number) {
    const rs = this.rs;
    rs.jEntryYaw = this.car.yaw;
    rs.jEntryT = this.t;
    if (speedAbs < 0.5) return;
    const arm = travelArm(vdir);
    if (j.type === "light") {
      const state = lightState(j, armGroup(j, arm), this.t);
      if (state === "red") this.addViolation("semaforo_rojo", `Semáforo en rojo en el ${j.name}`);
    }
    if (j.type === "stop" && arm === j.stem) {
      if (rs.stopMin > 0.6) this.addViolation("stop", `Velocidad mínima antes de la línea: ${Math.round(rs.stopMin * 3.6)} km/h`);
      const priority = this.ai.some((a) => {
        if (a.speed < 1) return false;
        const dx = j.x - a.x;
        const dz = j.z - a.z;
        return Math.hypot(dx, dz) < 24 && a.vx * dx + a.vz * dz > 0;
      });
      if (priority) this.addViolation("ceder_paso", "Incorporación desde el STOP con un vehículo con prioridad aproximándose");
    }
  }

  private onJunctionExit() {
    const rs = this.rs;
    const c = this.car;
    const d = wrapAngle(c.yaw - rs.jEntryYaw);
    if (Math.abs(d) > 0.9 && c.speed > 0.5) {
      const side = d > 0 ? "left" : "right";
      const lastOn = side === "left" ? this.lastLeftOn : this.lastRightOn;
      if (lastOn < rs.jEntryT - 5)
        this.addViolation("intermitente", side === "left" ? "Giro a la izquierda sin intermitente" : "Giro a la derecha sin intermitente");
      if (this.indicator === side) this.indicator = "none";
    }
  }

  // ---------- exam route ----------
  /** Announces the current leg and resets its manoeuvre cues. */
  private beginLeg() {
    const leg = this.route[this.legIndex];
    this.cueIndex = 0;
    this.cueReminded = false;
    this.rs.legDeviated = false;
    if (!leg) return;
    const cue = leg.cues?.[0];
    this.cueAnnounceDist = cue ? Math.hypot(cue.x - this.car.x, cue.z - this.car.z) : 0;
    this.say(leg.text);
  }

  /** Next manoeuvre of the exam and its straight-line distance (for the on-screen arrow). */
  get nextCue(): { cue: Cue; dist: number } | null {
    const leg = this.currentLeg;
    const cue = leg?.cues?.[Math.min(this.cueIndex, (leg.cues?.length ?? 1) - 1)];
    if (!cue || this.finished) return null;
    return { cue, dist: Math.hypot(cue.x - this.car.x, cue.z - this.car.z) };
  }

  private updateRoute(dt: number) {
    const leg = this.route[this.legIndex];
    if (!leg) return;
    const c = this.car;
    const rs = this.rs;
    // manoeuvre cues: move on once passed, and a short spoken reminder when it was announced far away
    const cues = leg.cues;
    if (cues) {
      while (this.cueIndex < cues.length - 1 && Math.hypot(c.x - cues[this.cueIndex]!.x, c.z - cues[this.cueIndex]!.z) < 10) {
        this.cueIndex++;
        this.cueReminded = true; // the second half of a merged instruction follows straight away
      }
      const cue = cues[this.cueIndex]!;
      if (!this.cueReminded && cue.kind !== "pullover" && this.cueAnnounceDist > 110 && Math.hypot(c.x - cue.x, c.z - cue.z) < 45) {
        this.cueReminded = true;
        this.onSpeak?.(cueReminder(cue));
      }
    }
    if (distToPolyline(c, leg.path) > ROUTE_DEVIATION_M) {
      if (!rs.legDeviated) {
        rs.legDeviated = true;
        this.rerouteCd = 0.8;
        this.addViolation("instrucciones", `Desvío durante la indicación: «${leg.text}»`);
        this.say(
          this.map.rerouteExam
            ? "Se ha desviado del recorrido. Continúe con normalidad; enseguida le doy otra indicación."
            : "Se ha desviado del recorrido. Regrese a la ruta cuando sea posible; el punto verde del mapa le indica el destino.",
        );
      }
      // real streets: the examiner plans a new way to the final street from wherever the car is
      if (this.map.rerouteExam) {
        this.rerouteCd -= dt;
        if (this.rerouteCd <= 0) {
          this.rerouteCd = 1;
          const legs = this.map.rerouteExam(c.x, c.z, c.yaw, this.carY, this.examVariantActive);
          if (legs) {
            this.route = legs;
            this.legIndex = 0;
            this.reroutes++;
            this.beginLeg();
          }
        }
      }
      return;
    }
    if (leg.pullOver) {
      const near = Math.hypot(c.x - leg.target.x, c.z - leg.target.z) < leg.radius;
      const gap = this.map.kerbGap?.(c.x, c.z, c.yaw, this.carY) ?? null;
      const stopped = Math.abs(c.speed) < 0.3;
      const close = gap !== null && gap <= PULL_OVER.MAX_GAP && gap >= PULL_OVER.MIN_GAP;
      const exp = this.map.expectedDir(c.x, c.z, this.carY);
      const aligned = !exp || Math.sin(c.yaw) * exp.x + Math.cos(c.yaw) * exp.z > 0.95;
      if (near && stopped && close && aligned) rs.parkTimer += dt;
      else rs.parkTimer = 0;
      if (near && stopped && !close && !this.pullOverHint) {
        this.pullOverHint = true;
        this.notify("Arrime más el coche a la acera de la derecha antes de detenerse.");
      }
      if (rs.parkTimer > 1.5) {
        this.say("Ha detenido el vehículo correctamente. El examen ha terminado.");
        this.finish(true);
      }
      return;
    }
    if (leg.park) {
      const inside = c.x >= PARK_TARGET.x0 && c.x <= PARK_TARGET.x1 && c.z >= PARK_TARGET.z0 && c.z <= PARK_TARGET.z1;
      const aligned = Math.abs(Math.sin(c.yaw)) < 0.26;
      if (inside && aligned && Math.abs(c.speed) < 0.3) rs.parkTimer += dt;
      else rs.parkTimer = 0;
      if (rs.parkTimer > 1.5) {
        this.say("Estacionamiento correcto. El examen ha terminado.");
        this.finish(true);
      }
      return;
    }
    // leg done near its end point, or once the car has driven past the end of its path (wide avenues, outer lanes)
    const pr = progressOn(c, leg.path);
    if (Math.hypot(c.x - leg.target.x, c.z - leg.target.z) < leg.radius || (pr.total - pr.s < 4 && pr.d < 12)) {
      this.legIndex++;
      this.beginLeg();
    }
  }

  finish(completed: boolean) {
    if (this.finished || this.mode !== "exam") return;
    this.closeSpeedEpisode();
    if (!completed) this.addViolation("recorrido_incompleto", this.examTime >= this.examLimit ? "Tiempo máximo agotado" : "Examen finalizado antes de terminar la ruta");
    const counts: FaultCounts = { leve: 0, deficiente: 0, eliminatoria: 0 };
    for (const v of this.violations) counts[v.severity]++;
    const ev = evaluate(counts);
    const tips = [...new Set(this.violations.map((v) => v.tip))];
    const suggestions = tips.length
      ? tips
      : ["¡Excelente conducción! Mantén la misma atención a las señales, la velocidad y los intermitentes el día del examen."];
    this.result = {
      kind: "exam",
      mapId: this.map.id,
      trail: [...this.trail, { x: this.car.x, z: this.car.z }],
      apto: ev.apto,
      reason: ev.reason,
      durationSec: this.examTime,
      completed,
      counts,
      violations: [...this.violations],
      suggestions,
      transmission: this.pt.type,
      camera: this.cameraMode,
    };
    this.finished = true;
    this.onFinish?.(this.result);
  }

  /** Practice / free driving: stop and list every fault on the results map (no verdict). */
  endSession() {
    if (this.finished || (this.mode !== "practice" && this.mode !== "free")) return;
    this.closeSpeedEpisode();
    const counts: FaultCounts = { leve: 0, deficiente: 0, eliminatoria: 0 };
    for (const v of this.violations) counts[v.severity]++;
    const tips = [...new Set(this.violations.map((v) => v.tip))];
    this.result = {
      kind: this.mode,
      mapId: this.map.id,
      trail: [...this.trail, { x: this.car.x, z: this.car.z }],
      apto: counts.eliminatoria === 0,
      reason: this.violations.length ? `${this.violations.length} ${this.violations.length === 1 ? "error detectado" : "errores detectados"} durante el recorrido.` : "No se ha detectado ningún error.",
      durationSec: this.t,
      completed: true,
      counts,
      violations: [...this.violations],
      suggestions: tips.length ? tips : ["¡Buen recorrido! Prueba ahora un examen completo."],
      transmission: this.pt.type,
      camera: this.cameraMode,
    };
    this.finished = true;
    this.onFinish?.(this.result);
  }

  private parkingTouch() {
    const pk = this.parking!;
    if (pk.touchCd > 0) return;
    pk.touchCd = 1.2;
    pk.stats.touches++;
    this.notify("¡Toque! Has rozado otro coche u obstáculo.");
  }

  /** Live slot-relative position for the guides (null outside parking exercises). */
  get parkingPose() {
    return this.parking ? parkingPose(this.parking.spot, this.car.x, this.car.z, this.car.yaw) : null;
  }

  /** Parking sensors (front / rear free distance in metres, null = nothing within range). */
  get sensors(): { front: number | null; rear: number | null } | null {
    if (this.mode !== "parking" || !this.parking?.guides) return null;
    return parkingSensors(this.car, this.parked);
  }

  /** True when the car is in reverse (manual R or automatic R). */
  get inReverse() {
    return this.pt.type === "manual" ? this.pt.gear === -1 : this.pt.selector === "R";
  }

  private updateParking(dt: number) {
    const pk = this.parking;
    if (!pk) return;
    const c = this.car;
    const st = pk.stats;
    // instructor: say each new step of the manoeuvre once (only with guides on)
    this.coach = pk.guides ? parkingCoach(pk.spot, c, this.indicator, st, this.inReverse) : null;
    if (this.coach && this.coach.n !== this.coachSaidN && this.t - this.coachSaidT > 2.5) {
      this.coachSaidN = this.coach.n;
      this.coachSaidT = this.t;
      if (pk.t0 !== null || this.coach.n > 1) this.onSpeak?.(this.coach.text);
    }
    pk.touchCd -= dt;
    const moving = Math.abs(c.speed) > 0.25;
    if (moving) {
      const dir = c.speed > 0 ? 1 : -1;
      if (pk.t0 === null) {
        pk.t0 = this.t;
        st.signalled = this.indicator === "left" && !this.hazard;
      }
      if (dir !== pk.dir) {
        st.moves++;
        pk.dir = dir;
      }
    }
    if (pk.t0 !== null) st.seconds = this.t - pk.t0;
    const lim = PARKING_CONFIG.limits[pk.spot.kind];
    if (pk.spot.kind === "salida") {
      // signalling a bit late (before leaving the space) still counts
      if (!st.signalled && this.indicator === "left" && parkingPose(pk.spot, c.x, c.z, c.yaw).across > -pk.spot.halfWid - 0.3) st.signalled = true;
      if (leftTheSpace(pk.spot, c.x, c.z, c.yaw)) {
        st.leftSpace = true;
        this.finishParking();
      } else if (st.seconds > lim.seconds * 2) this.finishParking();
      return;
    }
    const pose = parkingPose(pk.spot, c.x, c.z, c.yaw);
    const parkedNow = Math.abs(c.speed) < 0.05 && (this.handbrakeOn || (this.pt.type === "automatic" && this.pt.selector === "P") || !this.pt.engineOn);
    if (pose.dist < 9 && parkedNow && st.moves > 0) pk.hold += dt;
    else pk.hold = 0;
    if (pk.hold > 1) this.finishParking();
    else if (pk.t0 !== null && (pose.dist > 90 || st.seconds > lim.seconds * 2)) this.finishParking();
  }

  /** Evaluate the parking exercise where the car is now. */
  finishParking() {
    const pk = this.parking;
    if (!pk || this.finished || this.mode !== "parking") return;
    const pose = parkingPose(pk.spot, this.car.x, this.car.z, this.car.yaw);
    const out = evaluateParking(pk.spot, pose, { ...pk.stats });
    const counts: FaultCounts = { leve: 0, deficiente: 0, eliminatoria: 0 };
    for (const v of this.violations) counts[v.severity]++;
    this.result = {
      kind: "parking",
      mapId: this.map.id,
      trail: [...this.trail, { x: this.car.x, z: this.car.z }],
      parking: out,
      apto: out.correct,
      reason: out.summary,
      durationSec: pk.stats.seconds,
      completed: true,
      counts,
      violations: [...this.violations],
      suggestions: out.tips,
      transmission: this.pt.type,
      camera: this.cameraMode,
    };
    this.finished = true;
    this.say(out.correct ? "Aparcamiento correcto." : "Aparcamiento incorrecto. Revisa los fallos.");
    this.onFinish?.(this.result);
  }

  private warn(title: string, text: string, severity: Severity) {
    this.warnings.push({ id: this.nextId++, title, text, severity, until: this.t + 6 });
  }

  private addViolation(
    type: ViolationType,
    detail: string,
    opts: { severity?: Severity; x?: number; z?: number; time?: number; silent?: boolean } = {},
  ) {
    const def = VIOLATIONS[type];
    const x = opts.x ?? this.car.x;
    const z = opts.z ?? this.car.z;
    const v: Violation = {
      id: this.nextId++,
      type,
      severity: opts.severity ?? def.severity,
      title: def.title,
      explanation: def.explanation,
      tip: def.tip,
      detail,
      time: opts.time ?? (this.mode === "exam" ? this.examTime : this.t),
      location: this.map.locationName(x, z, opts.x === undefined ? this.carY : undefined),
      x,
      z,
    };
    this.violations.push(v);
    if (this.parking && type === "acera") this.parking.stats.kerbs++;
    if ((this.mode === "practice" || this.mode === "parking") && !opts.silent) this.warn(def.title, `${def.explanation} ${detail}.`, v.severity);
    this.onViolation?.(v);
  }

  /** Fixed-step advance for tests and debugging. */
  sim(seconds: number, dt = 1 / 60) {
    const n = Math.round(seconds / dt);
    for (let i = 0; i < n; i++) this.step(dt);
  }
}

function parkingIntro(spot: ParkingSpot): string {
  if (spot.kind === "linea")
    return `Aparcamiento en línea en ${spot.place}. Avanza hasta ponerte a la altura del coche de delante del hueco marcado, mete la marcha atrás y aparca junto al bordillo. Al terminar, pon el freno de mano.`;
  if (spot.kind === "bateria")
    return `Aparcamiento en batería en ${spot.place}. Pasa la plaza marcada y entra marcha atrás, recto entre las líneas. Al terminar, pon el freno de mano.`;
  return `Salida del aparcamiento en ${spot.place}. Señaliza con el intermitente izquierdo, comprueba que no viene nadie y sal del hueco hasta el carril.`;
}
