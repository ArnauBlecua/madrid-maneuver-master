import { describe, expect, it } from "vitest";
import { Game } from "./game";
import { santCugatMap } from "./maps";
import { evaluateParking, leftTheSpace, parkingCoach, parkingPose, parkingSensors, parkingSpots, type ParkingSpot, type ParkingStats } from "./parking";
import { wrapAngle } from "./vehicle";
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

  it("the instructor's line-parking steps, followed literally, park the car correctly", () => {
    for (let i = 0; i < Math.min(3, spots.linea.length); i++) {
      const g = new Game();
      g.transmission = "automatic";
      g.parkingChoice = { kind: "linea", index: i, guides: true };
      g.start("parking");
      g.ai = [];
      g.walkers = [];
      g.peds = [];
      const spot = g.parking!.spot;
      g.select("D");
      const seen = new Set<number>();
      const dt = 1 / 30;
      for (let t = 0; t < 150 && !g.finished; t += dt) {
        g.step(0); // refresh the coach for the current pose
        const c = g.coach!;
        seen.add(c.n);
        if (process.env.DBG && (Math.round(t * 30) % 30 === 0)) { const p = g.parkingPose!; console.log('DBG', t.toFixed(0), c.n, c.text.slice(0, 40), 'al', p.along.toFixed(2), 'ac', p.across.toFixed(2), 'deg', (wrapAngle(g.car.yaw - spot.yaw) * 57.3).toFixed(1), 'v', g.car.speed.toFixed(2), g.pt.selector, 'touch', g.parking!.stats.touches, g.parking!.stats.kerbs); }
        const v = g.car.speed;
        let want = 0;
        let steer = 0;
        let gear: "D" | "R" = v > 0.05 ? "D" : "R";
        if (c.n === 1) {
          if (c.text.includes("intermitente")) g.indicator = "right";
          gear = c.text.includes("retrocede") ? "R" : "D";
          want = gear === "D" ? 1.6 : -0.8;
          steer = Math.max(-1, Math.min(1, wrapAngle(spot.yaw - g.car.yaw) * 3));
        } else if (c.n === 2) {
          gear = "R";
          want = -0.7;
          steer = Math.abs(v) < 0.1 || v < 0 ? -1 : 0;
        } else if (c.n === 3) {
          gear = "R";
          want = -0.7;
          steer = c.text.startsWith("Mantén") ? -1 : 0;
        } else if (c.n === 4) {
          gear = "R";
          want = -0.6;
          steer = 1;
        } else if (c.done) {
          want = 0;
          g.keys.space = Math.abs(v) < 0.05;
        } else {
          gear = c.text.startsWith("Retrocede") ? "R" : "D";
          want = gear === "R" ? -0.5 : 0.5;
          steer = c.text.includes("derecha") ? -1 : 0;
        }
        // automatic gearbox with the keyboard: S at a standstill engages R and drives backwards, W brakes in R
        const target = want;
        g.pad = { ...g.pad, steer };
        const inR = g.pt.selector === "R";
        g.keys.up = false;
        g.keys.down = false;
        g.keys.space = false;
        if (target > 0) {
          if (inR) g.keys.up = v > -0.2 || v < -0.2; // brake, then switch to D at a standstill
          else {
            g.keys.up = v < target - 0.15;
            g.keys.down = v > target + 0.4;
          }
        } else if (target < 0) {
          if (!inR) g.keys.down = true; // stop, then hold S until R engages
          else {
            g.keys.down = v > target + 0.15;
            g.keys.up = v < target - 0.4;
          }
        } else {
          if (v > 0.03) g.keys.down = true;
          else if (v < -0.03) g.keys.up = true;
          else g.keys.space = true;
        }
        g.step(dt);
      }
      const out = g.result?.parking;
      expect(out, `spot ${i} (${spot.place})`).toBeTruthy();
      expect(out!.mistakes.map((m) => m.title), `spot ${i} (${spot.place})`).toEqual([]);
      expect([...seen].sort()).toEqual([1, 2, 3, 4, 5]);
    }
  }, 60000);

  it("the instructor tells you to signal first and to stop once you are in place", () => {
    const s = spots.linea[0]!;
    const fresh = okStats({ moves: 0, signalled: false, leftSpace: false });
    expect(parkingCoach(s, s.start, "none", fresh).text).toMatch(/intermitente derecho/);
    expect(parkingCoach(s, { x: s.x, z: s.z, yaw: s.yaw }, "right", okStats()).done).toBe(true);
    const leave = spots.salida[0]!;
    expect(parkingCoach(leave, leave.start, "none", fresh).text).toMatch(/intermitente izquierdo/);
  });

  it("parking sensors read the gap to the cars in front and behind the slot", () => {
    const s = spots.linea[0]!;
    // centred in the gap: both neighbours a little under a metre away
    const sn = parkingSensors({ x: s.x, z: s.z, yaw: s.yaw }, map.parked.filter((p) => p !== s.removed[0]));
    expect(sn.front).not.toBeNull();
    expect(sn.rear).not.toBeNull();
    expect(sn.front!).toBeCloseTo(5.4 - 2 * 2.1, 0); // one parking pitch minus a car length
    expect(Math.abs(sn.front! - sn.rear!)).toBeLessThan(0.3);
  });
});
