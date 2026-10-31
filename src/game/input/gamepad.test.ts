import { describe, expect, it } from "vitest";
import { BTN, applyDeadzone, justPressed, padDisplayName, padFamily, readPad, stickToSteer, triggerValue, type PadSnapshot } from "./gamepad";

function snap(axes: number[], values: Record<number, number> = {}): PadSnapshot {
  const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: (values[i] ?? 0) > 0.5, value: values[i] ?? 0 }));
  return { id: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e)", index: 0, mapping: "standard", axes, buttons };
}

describe("gamepad mapping", () => {
  it("recognises PlayStation and Xbox pads", () => {
    expect(padFamily("DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)")).toBe("playstation");
    expect(padDisplayName("DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)")).toBe("DualSense (PlayStation 5)");
    expect(padFamily("Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)")).toBe("playstation");
    expect(padFamily("Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e)")).toBe("xbox");
    expect(padFamily("USB Gamepad")).toBe("generic");
  });
  it("small stick movements inside the dead zone do not steer", () => {
    expect(stickToSteer(0.08)).toBe(0);
    expect(applyDeadzone(-0.1, 0.12)).toBe(0);
  });
  it("stick right steers right (negative), full lock is ±1, and the response is progressive", () => {
    expect(stickToSteer(1)).toBeCloseTo(-1);
    expect(stickToSteer(-1)).toBeCloseTo(1);
    const half = Math.abs(stickToSteer(0.5));
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(0.5);
  });
  it("triggers are analog, not on/off", () => {
    const s = readPad(snap([0, 0], { [BTN.R2]: 0.5, [BTN.L2]: 0.25 }));
    expect(s.throttle).toBeGreaterThan(0.4);
    expect(s.throttle).toBeLessThan(0.6);
    expect(s.brake).toBeGreaterThan(0.15);
    expect(s.brake).toBeLessThan(0.3);
    expect(triggerValue(0.02, 1)).toBe(0);
  });
  it("reports actions only on the press edge", () => {
    const prev: boolean[] = [];
    const now: boolean[] = [];
    now[BTN.R1] = true;
    expect(justPressed(prev, now)).toEqual(["shiftUp"]);
    expect(justPressed(now, now)).toEqual([]);
  });
});
