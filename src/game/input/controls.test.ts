import { describe, expect, it } from "vitest";
import { assignKey, assignPadButton, buildKeyMap, clearKey, defaultControls, keyLabel, padTuning, sanitizeControls } from "./controls";
import { BTN, stickToSteer } from "./gamepad";
import { makeCar, stepCar } from "../sim/vehicle";

describe("keyboard remapping", () => {
  it("defaults keep the original layout (W accelerates, Shift is the clutch, Esc pauses)", () => {
    const m = buildKeyMap(defaultControls());
    expect(m.get("KeyW")).toBe("throttle");
    expect(m.get("ArrowUp")).toBe("throttle");
    expect(m.get("ShiftLeft")).toBe("clutch");
    expect(m.get("Digit6")).toBe("gear6");
    expect(m.get("Escape")).toBe("pause");
  });

  it("a key moved to another action stops doing its old one", () => {
    const { cfg, displaced } = assignKey(defaultControls(), "throttle", 0, "KeyQ");
    expect(displaced).toBe("indicatorLeft");
    const m = buildKeyMap(cfg);
    expect(m.get("KeyQ")).toBe("throttle");
    expect(m.get("KeyW")).toBeUndefined();
    expect(cfg.keys.indicatorLeft).toEqual([null, null]);
  });

  it("Escape can never be taken from pause", () => {
    const { cfg } = assignKey(defaultControls(), "throttle", 0, "Escape");
    expect(buildKeyMap(cfg).get("Escape")).toBe("pause");
    expect(clearKey(cfg, "pause", 0).keys.pause[0]).toBe("Escape");
  });

  it("clearing a slot unbinds only that key", () => {
    const cfg = clearKey(defaultControls(), "throttle", 1);
    const m = buildKeyMap(cfg);
    expect(m.get("ArrowUp")).toBeUndefined();
    expect(m.get("KeyW")).toBe("throttle");
  });

  it("labels keys for a Spanish keyboard", () => {
    expect(keyLabel("Space")).toBe("Espacio");
    expect(keyLabel("KeyW")).toBe("W");
    expect(keyLabel("Semicolon")).toBe("Ñ");
  });
});

describe("gamepad remapping", () => {
  it("swaps buttons when the new one was already used", () => {
    const { cfg, swapped } = assignPadButton(defaultControls(), "handbrake", BTN.L1);
    expect(swapped).toBe("clutch");
    expect(cfg.pad.handbrake).toBe(BTN.L1);
    expect(cfg.pad.clutch).toBe(BTN.EAST);
  });
});

describe("saved settings", () => {
  it("repairs corrupted or duplicated data", () => {
    const c = sanitizeControls({ keys: { throttle: ["KeyW", 5], brake: ["KeyW", "KeyS"] }, pad: { clutch: 99 }, steering: { keyboardSpeed: 50, padDeadzone: -1 } });
    expect(c.keys.throttle).toEqual(["KeyW", null]);
    expect(c.keys.brake).toEqual([null, "KeyS"]);
    expect(c.keys.pause[0]).toBe("Escape");
    expect(c.pad.clutch).toBe(BTN.L1);
    expect(c.steering.keyboardSpeed).toBe(2);
    expect(c.steering.padDeadzone).toBe(0);
    expect(sanitizeControls("nonsense")).toEqual(defaultControls());
  });
});

describe("steering sensitivity", () => {
  it("pad sensitivity gives more lock for the same stick travel", () => {
    const base = defaultControls().steering;
    const soft = Math.abs(stickToSteer(0.5, padTuning({ ...base, padSensitivity: 1 })));
    const sharp = Math.abs(stickToSteer(0.5, padTuning({ ...base, padSensitivity: 2 })));
    expect(sharp).toBeCloseTo(soft * 2, 5);
  });

  it("a larger dead zone ignores small stick movements", () => {
    const base = defaultControls().steering;
    expect(stickToSteer(0.2, padTuning({ ...base, padDeadzone: 0.25 }))).toBe(0);
    expect(stickToSteer(0.2, padTuning({ ...base, padDeadzone: 0.05 }))).not.toBe(0);
  });

  it("keyboard steering speed scales how fast the wheels turn", () => {
    const slow = makeCar(0, 0, 0);
    const fast = makeCar(0, 0, 0);
    stepCar(slow, { throttle: 0, brake: 0, steer: 1, handbrake: true, steerRateScale: 0.5 }, 0.05);
    stepCar(fast, { throttle: 0, brake: 0, steer: 1, handbrake: true, steerRateScale: 2 }, 0.05);
    expect(fast.steer).toBeCloseTo(slow.steer * 4, 5);
  });
});
