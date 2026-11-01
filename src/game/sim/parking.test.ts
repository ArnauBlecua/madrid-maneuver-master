import { describe, expect, it } from "vitest";
import { Game } from "./game";
import { santCugatMap } from "./maps";
import { evaluateParking, leftTheSpace, parkingPose, parkingSpots, type ParkingSpot, type ParkingStats } from "./parking";
import { PARKING_CONFIG } from "./rules-config";

const map = santCugatMap();
const spots = parkingSpots(map.network!, map.parked);
const okStats = (over: Partial<ParkingStats> = {}): ParkingStats => ({ moves: 2, seconds: 40, touches: 0, kerbs: 0, signalled: true, leftSpace: true, ...over });
/** Car centre at the slot centre moved `across` metres towards the kerb (line) and `along` forwards. */
function poseAt(spot: ParkingSpot, across: number, yawOff = 0, along = 0) {
  const f = { x: Math.sin(spot.yaw), z: Math.cos(spot.yaw) };
  const r = { x: -Math.cos(spot.yaw), z: Math.sin(spot.yaw) };
  return parkingPose(spot, spot.x + r.x * across + f.x * along, spot.z + r.z * across + f.z * along, spot.yaw + yawOff);
}

describe("parking practice", () => {
  it("offers line, bay and leave-the-space exercises on real Sant Cugat streets and car parks", () => {
    expect(spots.linea.length).toBeGreaterThanOrEqual(3);
    expect(spots.salida.length).toBe(spots.linea.length);
    expect(spots.bateria.length).toBeGreaterThanOrEqual(2);
    expect(spots.bateria[0]!.place).toMatch(/Hospital General/);
    // every line spot is a real parked car taken out of a row on a named street
    for (const s of spots.linea) {
      expect(s.removed).toHaveLength(1);
      expect(map.parked).toContain(s.removed[0]);
      expect(s.place.length).toBeGreaterThan(3);
    }
  });

  it("a parking session removes the car from the gap and starts at the exercise", () => {
    const g = new Game();
    g.parkingChoice = { kind: "linea", index: 0, guides: true };
    g.start("parking");
    const s = g.parking!.spot;
    expect(g.map.id).toBe("santcugat");
    expect(g.parked).not.toContain(s.removed[0]);
    expect(g.parked.length).toBe(map.parked.length - 1);
    expect(Math.hypot(g.car.x - s.start.x, g.car.z - s.start.z)).toBeLessThan(0.01);
  });

  it("line parking 0.2 m from the kerb, straight, 2 movements, no touches: correct", () => {
    const s = spots.linea[0]!;
    const pose = poseAt(s, s.halfWid - 0.9 - 0.2);
    expect(pose.inside).toBe(true);
    expect(pose.kerbGap).toBeCloseTo(0.2, 1);
    expect(evaluateParking(s, pose, okStats()).correct).toBe(true);
  });

  it("line parking more than 0.5 m from the kerb is incorrect", () => {
    const s = spots.linea[0]!;
    const out = evaluateParking(s, poseAt(s, s.halfWid - 0.9 - 0.8), okStats());
    expect(out.correct).toBe(false);
    expect(out.mistakes.map((m) => m.title)).toContain("Lejos del bordillo");
  });

  it("more than 8° to the kerb is incorrect", () => {
    const s = spots.linea[0]!;
    const out = evaluateParking(s, poseAt(s, s.halfWid - 0.9 - 0.2, (10 * Math.PI) / 180), okStats());
    expect(out.mistakes.map((m) => m.title)).toContain("Coche torcido");
  });

  it("more movements than allowed, or any touch, is incorrect", () => {
    const s = spots.linea[0]!;
    const pose = poseAt(s, s.halfWid - 0.9 - 0.2);
    expect(evaluateParking(s, pose, okStats({ moves: PARKING_CONFIG.limits.linea.moves + 1 })).correct).toBe(false);
    expect(evaluateParking(s, pose, okStats({ moves: PARKING_CONFIG.limits.linea.moves })).correct).toBe(true);
    expect(evaluateParking(s, pose, okStats({ touches: 1 })).correct).toBe(false);
  });

  it("a bay must be taken in reverse", () => {
    const s = spots.bateria[0]!;
    const rev = parkingPose(s, s.x, s.z, s.yaw + Math.PI);
    const fwd = parkingPose(s, s.x, s.z, s.yaw);
    expect(rev.inside).toBe(true);
    expect(evaluateParking(s, rev, okStats()).correct).toBe(true);
    expect(evaluateParking(s, fwd, okStats()).mistakes.map((m) => m.title)).toContain("Entrada de frente");
  });

  it("stopping in the slot with the handbrake ends the exercise with a verdict", () => {
    const g = new Game();
    g.transmission = "automatic";
    g.parkingChoice = { kind: "linea", index: 0, guides: true };
    g.start("parking");
    g.ai = [];
    g.walkers = [];
    const s = g.parking!.spot;
    const r = { x: -Math.cos(s.yaw), z: Math.sin(s.yaw) };
    // reverse into place, then stop
    g.car.x = s.x + r.x * (s.halfWid - 1.1);
    g.car.z = s.z + r.z * (s.halfWid - 1.1);
    g.car.yaw = s.yaw;
    g.car.speed = -0.6;
    g.step(1 / 60);
    g.car.speed = 0;
    g.keys.space = true;
    g.sim(1.5);
    expect(g.finished).toBe(true);
    expect(g.result?.kind).toBe("parking");
    expect(g.result?.parking?.stats.moves).toBe(1);
    expect(g.result?.parking?.correct).toBe(true);
  });

  it("leaving the space without the left indicator is a mistake", () => {
    const s = spots.salida[0]!;
    const f = { x: Math.sin(s.yaw), z: Math.cos(s.yaw) };
    const r = { x: -Math.cos(s.yaw), z: Math.sin(s.yaw) };
    const out = { x: s.x + f.x * (s.halfLen + 4) - r.x * 2.6, z: s.z + f.z * (s.halfLen + 4) - r.z * 2.6 };
    expect(leftTheSpace(s, out.x, out.z, s.yaw)).toBe(true);
    expect(leftTheSpace(s, s.x, s.z, s.yaw)).toBe(false);
    const bad = evaluateParking(s, parkingPose(s, out.x, out.z, s.yaw), okStats({ signalled: false }));
    expect(bad.mistakes.map((m) => m.title)).toContain("Sin intermitente al salir");
    expect(evaluateParking(s, parkingPose(s, out.x, out.z, s.yaw), okStats()).correct).toBe(true);
  });
});
