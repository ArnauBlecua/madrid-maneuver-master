import { describe, expect, it } from "vitest";
import { CAR, makeCar, stepCar } from "./vehicle";
import { evaluate, speedSeverity } from "./rules-config";
import { JUNCTIONS, expectedDir, lightState, surfaceAt, getObstacles, PLAYER_START } from "./world";
import { Game } from "./game";

const run = (c: ReturnType<typeof makeCar>, inp: Parameters<typeof stepCar>[1], s: number) => {
  for (let i = 0; i < s * 60; i++) stepCar(c, inp, 1 / 60);
};

describe("vehicle", () => {
  it("reaches 50 km/h from standstill within 6 seconds", () => {
    const c = makeCar(0, 0, 0);
    run(c, { throttle: 1, brake: 0, steer: 0, handbrake: false }, 6);
    expect(c.speed * 3.6).toBeGreaterThan(50);
  });
  it("brakes from 50 km/h to a stop in under 2.5 seconds", () => {
    const c = makeCar(0, 0, 0);
    c.speed = 50 / 3.6;
    run(c, { throttle: 0, brake: 1, steer: 0, handbrake: false }, 2.5);
    expect(c.speed).toBeLessThanOrEqual(0.01);
  });
  it("engages reverse when holding brake at a standstill", () => {
    const c = makeCar(0, 0, 0);
    run(c, { throttle: 0, brake: 1, steer: 0, handbrake: false }, 2);
    expect(c.speed).toBeLessThan(-1);
    expect(c.speed).toBeGreaterThanOrEqual(-CAR.MAX_REVERSE);
  });
  it("steering left (positive) turns towards +X when facing +Z", () => {
    const c = makeCar(0, 0, 0);
    c.speed = 8;
    run(c, { throttle: 1, brake: 0, steer: 1, handbrake: false }, 1);
    expect(c.x).toBeGreaterThan(0.5);
  });
});

describe("evaluation (provisional rules)", () => {
  it("one eliminatoria is NO APTO", () => expect(evaluate({ leve: 0, deficiente: 0, eliminatoria: 1 }).apto).toBe(false));
  it("two deficientes is NO APTO", () => expect(evaluate({ leve: 0, deficiente: 2, eliminatoria: 0 }).apto).toBe(false));
  it("one deficiente plus five leves is NO APTO", () => expect(evaluate({ leve: 5, deficiente: 1, eliminatoria: 0 }).apto).toBe(false));
  it("ten leves is NO APTO, nine is APTO", () => {
    expect(evaluate({ leve: 10, deficiente: 0, eliminatoria: 0 }).apto).toBe(false);
    expect(evaluate({ leve: 9, deficiente: 0, eliminatoria: 0 }).apto).toBe(true);
  });
  it("one deficiente and four leves is APTO", () => expect(evaluate({ leve: 4, deficiente: 1, eliminatoria: 0 }).apto).toBe(true));
  it("speeding severity grows with the excess", () => {
    expect(speedSeverity(8)).toBe("leve");
    expect(speedSeverity(20)).toBe("deficiente");
    expect(speedSeverity(35)).toBe("eliminatoria");
  });
});

describe("world", () => {
  it("right-hand traffic: southbound lane is on the west side of a north-south road", () => {
    expect(expectedDir(-122, -60)).toEqual({ x: 0, z: 1 });
    expect(expectedDir(-118, -60)).toEqual({ x: 0, z: -1 });
  });
  it("roundabout circulates counter-clockwise on the map (east point heads north)", () => {
    const d = expectedDir(12, 0)!;
    expect(d.z).toBeLessThan(-0.9);
  });
  it("lights never show green to both groups", () => {
    const j = JUNCTIONS.find((j) => j.type === "light")!;
    for (let t = 0; t < 70; t += 0.25) {
      expect(lightState(j, "A", t) === "green" && lightState(j, "B", t) === "green").toBe(false);
    }
  });
  it("player starts on the road and clear of obstacles", () => {
    expect(surfaceAt(PLAYER_START.x, PLAYER_START.z)).toBe("road");
    const hit = getObstacles().some((o) => PLAYER_START.x > o.x0 - 1 && PLAYER_START.x < o.x1 + 1 && PLAYER_START.z > o.z0 - 2 && PLAYER_START.z < o.z1 + 2);
    expect(hit).toBe(false);
  });
  it("every exam route waypoint lies on the road", () => {
    // imported lazily to keep the list in one place
    return import("./route").then(({ EXAM_ROUTE }) => {
      for (const leg of EXAM_ROUTE) for (const p of leg.path) expect(surfaceAt(p.x, p.z), `${p.x},${p.z}`).toBe("road");
    });
  });
});

describe("game", () => {
  it("AI traffic keeps moving and never overlaps another AI car", () => {
    const g = new Game();
    g.start("practice");
    g.car.x = 300; // move the player out of the way
    let minGap = Infinity;
    for (let i = 0; i < 120 * 30; i++) {
      g.step(1 / 30);
      for (const a of g.ai) for (const b of g.ai) if (a !== b) minGap = Math.min(minGap, Math.hypot(a.x - b.x, a.z - b.z));
    }
    expect(minGap).toBeGreaterThan(2.5);
    expect(g.ai.every((a) => a.s > 0)).toBe(true);
  });
  it("driving straight through a red-light junction registers the fault", () => {
    const g = new Game();
    g.start("practice");
    g.select("D"); // automatic starts in P
    // northbound on Calle Mayor towards the light at (0,-120) (phase B = stem)
    g.car.x = 2; g.car.z = -100; g.car.yaw = Math.PI; g.car.speed = 10;
    g.t = 0; // B is red at t = 0
    g.ai = [];
    g.keys.up = true;
    g.sim(2.5);
    expect(g.violations.some((v) => v.type === "semaforo_rojo")).toBe(true);
  });
  it("rolling through a STOP sign registers the fault", () => {
    const g = new Game();
    g.start("practice");
    g.select("D");
    g.car.x = -2; g.car.z = 95; g.car.yaw = 0; g.car.speed = 8;
    g.keys.up = true;
    g.sim(3);
    expect(g.violations.some((v) => v.type === "stop")).toBe(true);
  });
});
