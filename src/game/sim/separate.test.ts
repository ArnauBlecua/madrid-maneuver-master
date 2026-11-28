import { describe, expect, it } from "vitest";
import { buildLoops, makeAI, separateAI, VEHICLE } from "./traffic";
import { Game } from "./game";

describe("AI vehicles never stay inside each other", () => {
  it("drops the trailing car back to a bumper-to-bumper gap and matches the leader's speed", () => {
    const loop = buildLoops()[0]!;
    const lead = makeAI(1, loop, 50, "#fff", 1);
    const tail = makeAI(2, loop, 48.5, "#fff", 1);
    lead.speed = 5;
    tail.speed = 20;
    separateAI([lead, tail]);
    const gap = Math.hypot(lead.x - tail.x, lead.z - tail.z);
    expect(gap).toBeGreaterThanOrEqual(VEHICLE.car.half * 2 + 0.5);
    expect(tail.speed).toBe(5);
    expect(lead.s).toBe(50);
  });

  it("checks game camera modes", () => {
    const g = new Game();
    expect(["driver", "chase", "hood", "cockpit", "orbit"]).toContain(g.cameraMode);
  });
});
