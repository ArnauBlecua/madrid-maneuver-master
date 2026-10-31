import { describe, expect, it } from "vitest";
import { makeCar, stepCar } from "./vehicle";
import { GEARBOX, gearLabel, gearTopSpeed, makePowertrain, requestGear, restartEngine, stepPowertrain, type Powertrain } from "./transmission";
import { Game } from "./game";

const DT = 1 / 60;

/** Drive car + powertrain for `s` seconds with fixed pedals. */
function drive(p: Powertrain, c: ReturnType<typeof makeCar>, pedals: { throttle: number; brake: number; clutch: boolean }, s: number) {
  let stalled = false;
  for (let i = 0; i < s / DT; i++) {
    const out = stepPowertrain(p, pedals, c.speed, DT);
    stalled ||= out.stalled;
    stepCar(c, { throttle: 0, brake: out.brake, steer: 0, handbrake: out.park, engine: out.accel }, DT);
  }
  return stalled;
}

function inFirstWithClutchDown() {
  const p = makePowertrain("manual");
  const c = makeCar(0, 0, 0);
  drive(p, c, { throttle: 0, brake: 0, clutch: true }, 0.5);
  expect(requestGear(p, 1, c.speed).ok).toBe(true);
  return { p, c };
}

describe("manual gearbox", () => {
  it("starts in neutral with the engine idling", () => {
    const p = makePowertrain("manual");
    expect(gearLabel(p)).toBe("N");
    expect(p.engineOn).toBe(true);
  });

  it("refuses a gear change without the clutch", () => {
    const p = makePowertrain("manual");
    const r = requestGear(p, 1, 0);
    expect(r).toEqual({ ok: false, reason: "sin_embrague" });
    expect(p.gear).toBe(0);
  });

  it("stalls when the clutch is released at idle from a standstill", () => {
    const { p, c } = inFirstWithClutchDown();
    const stalled = drive(p, c, { throttle: 0, brake: 0, clutch: false }, 2);
    expect(stalled).toBe(true);
    expect(p.engineOn).toBe(false);
  });

  it("pulls away without stalling when giving gas while releasing the clutch", () => {
    const { p, c } = inFirstWithClutchDown();
    const stalled = drive(p, c, { throttle: 1, brake: 0, clutch: false }, 3);
    expect(stalled).toBe(false);
    expect(c.speed * 3.6).toBeGreaterThan(15);
  });

  it("stalls when pulling away in third gear", () => {
    const p = makePowertrain("manual");
    const c = makeCar(0, 0, 0);
    drive(p, c, { throttle: 0, brake: 0, clutch: true }, 0.5);
    requestGear(p, 3, 0);
    expect(drive(p, c, { throttle: 1, brake: 0, clutch: false }, 3)).toBe(true);
  });

  it("stalls when braking to a stop in gear without the clutch", () => {
    const { p, c } = inFirstWithClutchDown();
    drive(p, c, { throttle: 1, brake: 0, clutch: false }, 2);
    expect(drive(p, c, { throttle: 0, brake: 1, clutch: false }, 3)).toBe(true);
  });

  it("first gear tops out near 55 km/h; second goes faster", () => {
    expect(gearTopSpeed(1) * 3.6).toBeGreaterThan(50);
    expect(gearTopSpeed(1) * 3.6).toBeLessThan(60);
    expect(gearTopSpeed(2)).toBeGreaterThan(gearTopSpeed(1));
    const { p, c } = inFirstWithClutchDown();
    drive(p, c, { throttle: 1, brake: 0, clutch: false }, 12);
    expect(c.speed).toBeLessThanOrEqual(gearTopSpeed(1) + 0.3);
    expect(p.rpm).toBeGreaterThan(GEARBOX.REDLINE_RPM - 400);
  });

  it("restarting needs neutral or the clutch pressed", () => {
    const { p, c } = inFirstWithClutchDown();
    drive(p, c, { throttle: 0, brake: 0, clutch: false }, 2);
    expect(restartEngine(p)).toBe(false);
    drive(p, c, { throttle: 0, brake: 0, clutch: true }, 0.5);
    expect(restartEngine(p)).toBe(true);
    expect(p.engineOn).toBe(true);
  });

  it("reverse drives backwards at walking pace", () => {
    const p = makePowertrain("manual");
    const c = makeCar(0, 0, 0);
    drive(p, c, { throttle: 0, brake: 0, clutch: true }, 0.5);
    expect(requestGear(p, -1, 0).ok).toBe(true);
    drive(p, c, { throttle: 1, brake: 0, clutch: false }, 5);
    expect(c.speed).toBeLessThan(-2);
    expect(c.speed).toBeGreaterThan(-6.5);
  });
});

describe("automatic gearbox", () => {
  it("starts in P, selects D with W and shifts up as speed grows", () => {
    const p = makePowertrain("automatic");
    const c = makeCar(0, 0, 0);
    expect(gearLabel(p)).toBe("P");
    drive(p, c, { throttle: 1, brake: 0, clutch: false }, 8);
    expect(p.selector).toBe("D");
    expect(p.gear).toBeGreaterThanOrEqual(3);
    expect(c.speed * 3.6).toBeGreaterThan(50);
  });
  it("holding S at a standstill engages R and reverses", () => {
    const p = makePowertrain("automatic");
    const c = makeCar(0, 0, 0);
    drive(p, c, { throttle: 0, brake: 1, clutch: false }, 2);
    expect(p.selector).toBe("R");
    expect(c.speed).toBeLessThan(-1);
  });
  it("never stalls", () => {
    const p = makePowertrain("automatic");
    const c = makeCar(0, 0, 0);
    drive(p, c, { throttle: 1, brake: 0, clutch: false }, 3);
    expect(drive(p, c, { throttle: 0, brake: 1, clutch: false }, 3)).toBe(false);
    expect(p.engineOn).toBe(true);
  });
});

describe("game faults (provisional)", () => {
  it("a gear change without clutch registers 'cambio_marcha'", () => {
    const g = new Game();
    g.transmission = "manual";
    g.start("practice");
    g.shift(1);
    expect(g.violations.map((v) => v.type)).toContain("cambio_marcha");
    expect(g.pt.gear).toBe(0);
  });
  it("stalling registers 'calado'", () => {
    const g = new Game();
    g.transmission = "manual";
    g.start("practice");
    g.ai = [];
    g.keys.clutch = true;
    g.sim(0.5);
    g.shift(1);
    g.keys.clutch = false;
    g.sim(2);
    expect(g.pt.engineOn).toBe(false);
    expect(g.violations.map((v) => v.type)).toContain("calado");
  });
});
