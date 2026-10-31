import { describe, expect, it } from "vitest";
import {
  defaultHardwareConfig,
  detectAxis,
  pedalValue,
  resolveInput,
  sanitizeConfig,
  shifterGear,
  wheelAngle,
  wheelSteer,
  type HardwareConfig,
  type RawDevice,
} from "./hardware";
import { Game } from "../sim/game";
import { gearTopSpeed } from "../sim/transmission";

const WHEEL = "G29 Driving Force Racing Wheel (Vendor: 046d Product: c24f)";

function wheelDevice(axes: number[], pressed: number[] = []): RawDevice {
  return {
    id: WHEEL,
    index: 0,
    name: "G29",
    mapping: "",
    source: "gamepad-api",
    axes,
    buttons: Array.from({ length: 25 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
  };
}

function g29Config(): HardwareConfig {
  const c = defaultHardwareConfig();
  c.steering = { ...c.steering, binding: { device: WHEEL, axis: 0 }, center: 0, invert: false, rotation: 900 };
  // G29 pedals report +1 released and -1 fully pressed
  c.throttle = { ...c.throttle, binding: { device: WHEEL, axis: 2 }, rest: 1, full: -1, deadzone: 0 };
  c.brake = { ...c.brake, binding: { device: WHEEL, axis: 3 }, rest: 1, full: -1, deadzone: 0 };
  c.clutch = { ...c.clutch, binding: { device: WHEEL, axis: 1 }, rest: 1, full: -1, deadzone: 0 };
  c.shifter = { "1": { device: WHEEL, button: 12 }, "2": { device: WHEEL, button: 13 }, "3": { device: WHEEL, button: 14 }, "4": { device: WHEEL, button: 15 }, "5": { device: WHEEL, button: 16 }, "6": { device: WHEEL, button: 17 }, R: { device: WHEEL, button: 11 } };
  return c;
}

describe("steering wheel mapping", () => {
  it("rotation range sets the physical angle: 900° wheel at full left reads 450°", () => {
    const cal = g29Config().steering;
    expect(wheelAngle(-1, cal)).toBeCloseTo(450);
    expect(wheelAngle(-1, { ...cal, rotation: 540 })).toBeCloseTo(270);
    expect(wheelAngle(-1, { ...cal, rotation: 180 })).toBeCloseTo(90);
    expect(wheelAngle(0.5, cal)).toBeCloseTo(-225);
  });
  it("full device travel is full lock; left is positive steer; invert flips it", () => {
    const cal = g29Config().steering;
    expect(wheelSteer(-1, cal)).toBeCloseTo(1);
    expect(wheelSteer(1, cal)).toBeCloseTo(-1);
    expect(wheelSteer(-1, { ...cal, invert: true })).toBeCloseTo(-1);
    expect(wheelSteer(-0.5, cal)).toBeCloseTo(0.5, 1);
  });
  it("dead zone ignores tiny wheel movements", () => {
    const cal = { ...g29Config().steering, deadzone: 0.05 };
    expect(wheelSteer(0.03, cal)).toBe(0);
  });
});

describe("pedal calibration", () => {
  it("inverted pedal (rest +1, full -1) maps to 0..1 travel", () => {
    const cal = g29Config().throttle;
    expect(pedalValue(1, cal)).toBe(0);
    expect(pedalValue(0, cal)).toBeCloseTo(0.5);
    expect(pedalValue(-1, cal)).toBe(1);
  });
  it("dead zone and sensitivity shape the travel", () => {
    const cal = { ...g29Config().brake, deadzone: 0.1 };
    expect(pedalValue(0.85, cal)).toBe(0); // 7.5 % travel < 10 % dead zone
    const soft = { ...g29Config().brake, sensitivity: 2 };
    expect(pedalValue(0.5, soft)).toBeGreaterThan(pedalValue(0.5, g29Config().brake));
  });
  it("uncalibrated pedals read zero", () => {
    expect(pedalValue(0.3, { binding: null, rest: 0, full: 0, deadzone: 0, sensitivity: 1 })).toBe(0);
  });
  it("calibration detects the axis that moved most", () => {
    expect(detectAxis([0, 1, 1, 1], [0.02, 1, -0.6, 1])).toEqual({ axis: 2, delta: -1.6 });
    expect(detectAxis([0, 1], [0.1, 0.9])).toBeNull();
  });
});

describe("H shifter", () => {
  it("reads gears 1-6, R and neutral when no gate is pressed", () => {
    const c = g29Config();
    expect(shifterGear([wheelDevice([0, 1, 1, 1], [12])], c)).toBe(1);
    expect(shifterGear([wheelDevice([0, 1, 1, 1], [17])], c)).toBe(6);
    expect(shifterGear([wheelDevice([0, 1, 1, 1], [11])], c)).toBe(-1);
    expect(shifterGear([wheelDevice([0, 1, 1, 1])], c)).toBe(0);
    expect(shifterGear([], c)).toBeNull();
  });
});

describe("resolveInput", () => {
  it("combines wheel, pedals and shifter into one input", () => {
    const r = resolveInput([wheelDevice([-0.5, -1, 0, 1], [13])], g29Config());
    expect(r.wheelActive).toBe(true);
    expect(r.input.steerAbsolute).toBe(true);
    expect(r.input.steer).toBeCloseTo(0.5, 1);
    expect(r.input.throttle).toBeCloseTo(0.5);
    expect(r.input.brake).toBe(0);
    expect(r.input.clutchPedal).toBe(1);
    expect(r.input.shifterGear).toBe(2);
  });
  it("a disabled wheel profile is ignored", () => {
    const c = { ...g29Config(), enabled: false };
    expect(resolveInput([wheelDevice([-1, 1, -1, 1])], c).wheelActive).toBe(false);
  });
  it("saved configs survive corrupted storage", () => {
    expect(sanitizeConfig("nonsense").steering.rotation).toBe(900);
    expect(sanitizeConfig({ steering: { rotation: 720, deadzone: 9 } }).steering).toMatchObject({ rotation: 900, deadzone: 0.2 });
    const round = sanitizeConfig(JSON.parse(JSON.stringify(g29Config())));
    expect(round).toEqual(g29Config());
  });
});

describe("realistic clutch with real pedals (provisional fault rules)", () => {
  const manual = (gears: 5 | 6 = 5) => {
    const g = new Game();
    g.transmission = "manual";
    g.forwardGears = gears;
    g.start("practice");
    g.ai = [];
    g.peds = [];
    return g;
  };
  const hw = (g: Game, o: Partial<Game["pad"]>) => {
    g.pad = { steer: 0, throttle: 0, brake: 0, clutch: false, handbrake: false, clutchPedal: 0, shifterGear: 0, ...o };
  };

  it("H-shifter into 1st with the clutch pressed engages the gear", () => {
    const g = manual();
    hw(g, { clutchPedal: 1, shifterGear: 0 });
    g.sim(0.2);
    hw(g, { clutchPedal: 1, shifterGear: 1 });
    g.sim(0.2);
    expect(g.pt.gear).toBe(1);
    expect(g.violations).toEqual([]);
  });

  it("H-shifter into 1st without the clutch grinds: stays in neutral and records a fault", () => {
    const g = manual();
    hw(g, { clutchPedal: 0, shifterGear: 0 });
    g.sim(0.2);
    hw(g, { clutchPedal: 0, shifterGear: 1 });
    g.sim(0.5);
    expect(g.pt.gear).toBe(0);
    expect(g.violations.map((v) => v.type)).toEqual(["cambio_marcha"]);
    // pressing the clutch with the lever still in 1st now engages it
    hw(g, { clutchPedal: 1, shifterGear: 1 });
    g.sim(0.2);
    expect(g.pt.gear).toBe(1);
  });

  it("dumping the clutch pedal at idle stalls the engine", () => {
    const g = manual();
    hw(g, { clutchPedal: 0, shifterGear: 0 });
    g.sim(0.1);
    hw(g, { clutchPedal: 1, shifterGear: 1 });
    g.sim(0.3);
    hw(g, { clutchPedal: 0, shifterGear: 1 }); // foot off instantly, no gas
    g.sim(1.5);
    expect(g.pt.engineOn).toBe(false);
    expect(g.violations.map((v) => v.type)).toContain("calado");
  });

  it("releasing the clutch slowly with a little gas pulls away without stalling", () => {
    const g = manual();
    hw(g, { clutchPedal: 0, shifterGear: 0 });
    g.sim(0.1);
    hw(g, { clutchPedal: 1, shifterGear: 1 });
    g.sim(0.3);
    for (let t = 0; t <= 2; t += 0.05) {
      hw(g, { clutchPedal: Math.max(0, 1 - t / 2), throttle: 0.35, shifterGear: 1 });
      g.sim(0.05);
    }
    hw(g, { clutchPedal: 0, throttle: 0.35, shifterGear: 1 });
    g.sim(1);
    expect(g.pt.engineOn).toBe(true);
    expect(g.speedKmh).toBeGreaterThan(5);
  });

  it("sixth gear only exists on six-speed boxes and is the longest", () => {
    const five = manual(5);
    hw(five, { clutchPedal: 1, shifterGear: 0 });
    five.sim(0.2);
    hw(five, { clutchPedal: 1, shifterGear: 6 });
    five.sim(0.2);
    expect(five.pt.gear).toBe(0);

    const six = manual(6);
    hw(six, { clutchPedal: 1, shifterGear: 0 });
    six.sim(0.2);
    hw(six, { clutchPedal: 1, shifterGear: 6 });
    six.sim(0.2);
    expect(six.pt.gear).toBe(6);
    expect(gearTopSpeed(6)).toBeGreaterThan(gearTopSpeed(5));
  });

  it("a physical wheel steers absolutely: full lock is not reduced at speed", () => {
    const g = manual();
    g.car.speed = 15;
    hw(g, { steer: 1, steerAbsolute: true, clutchPedal: 1 });
    g.sim(0.5);
    expect(g.car.steer).toBeGreaterThan(0.6);
  });
});
