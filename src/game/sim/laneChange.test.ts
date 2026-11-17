import { describe, expect, it } from "vitest";
import { buildPath, laneChange, makeAI, type AIEnv } from "./traffic";

const straight = buildPath([{ x: 0, z: 0 }, { x: 0, z: 2000 }, { x: 10, z: 2000 }, { x: 10, z: 0 }]);
const wide: AIEnv = { limitAt: () => 50, ringAt: () => false, passRoom: () => 3.4 };
const narrow: AIEnv = { ...wide, passRoom: () => 0 };

describe("AI lane changes", () => {
  it("pulls left behind a slower car when the left lane is free on a wide road", () => {
    const c = makeAI(1, straight, 100, "#fff", 1);
    c.speed = 12;
    laneChange(c, [], true, 13, 0.1, wide);
    expect(c.latGoal).toBe(3.4);
  });
  it("never changes lane on a road with one lane per direction", () => {
    const c = makeAI(1, straight, 100, "#fff", 1);
    laneChange(c, [], true, 13, 0.1, narrow);
    expect(c.latGoal).toBe(0);
  });
  it("waits when a car occupies the left lane alongside", () => {
    const c = makeAI(1, straight, 100, "#fff", 1);
    const o = makeAI(2, straight, 102, "#fff", 1);
    o.x = c.x + Math.cos(c.yaw) * 3.4; o.z = c.z - Math.sin(c.yaw) * 3.4;
    laneChange(c, [{ x: o.x, z: o.z, yaw: o.yaw, y: 0, ref: o }], true, 13, 0.1, wide);
    expect(c.latGoal).toBe(0);
  });
  it("moves back right where the extra lane ends", () => {
    const c = makeAI(1, straight, 100, "#fff", 1);
    c.lat = 3.4; c.latGoal = 3.4;
    laneChange(c, [], false, 13, 0.1, narrow);
    expect(c.latGoal).toBe(0);
  });
});
