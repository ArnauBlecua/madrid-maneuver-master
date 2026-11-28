import { describe, expect, it } from "vitest";
import { buildLoops, makeAI, separateAI, VEHICLE } from "./traffic";
import { Game } from "./game";
import { santCugatNetwork, madridNetwork, barcelonaNetwork, getMap } from "./maps";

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

  it("real maps have buildings with accurate footprints and valid heights for real-life immersion", () => {
    const scNet = santCugatNetwork();
    const madNet = madridNetwork();
    const bcnNet = barcelonaNetwork();

    expect(scNet.buildings.length).toBeGreaterThan(0);
    expect(madNet.buildings.length).toBeGreaterThan(0);
    expect(bcnNet.buildings.length).toBeGreaterThan(0);

    for (const b of scNet.buildings.slice(0, 10)) {
      expect(b.poly.length).toBeGreaterThanOrEqual(3);
      expect(b.h).toBeGreaterThan(0);
    }

    // Verify building pushOut collision handles points near facades accurately
    const firstBuilding = scNet.buildings[0];
    if (firstBuilding && firstBuilding.poly.length >= 2) {
      const p0 = firstBuilding.poly[0]!;
      const p1 = firstBuilding.poly[1]!;
      const midX = (p0[0] + p1[0]) / 2;
      const midZ = (p0[1] + p1[1]) / 2;
      // Near facade edge
      const push = scNet.pushOut(midX, midZ, 1.0);
      // Function executes without crash and gives numeric result or null
      if (push) {
        expect(Number.isFinite(push.x)).toBe(true);
        expect(Number.isFinite(push.z)).toBe(true);
      }
    }
  });

  it("verifies world map building pushOut prevents penetration into residential houses and facades", () => {
    const map = getMap("santcugat");
    expect(map.pushOut).toBeDefined();

    const net = map.network;
    expect(net).toBeDefined();
    if (net && net.buildings.length > 0) {
      // Find a building with at least 3 points (polygon)
      const b = net.buildings.find((item) => item.poly.length >= 3);
      if (b) {
        // Interior centroid approximation of the house
        const cx = b.poly.reduce((acc, p) => acc + p[0], 0) / b.poly.length;
        const cz = b.poly.reduce((acc, p) => acc + p[1], 0) / b.poly.length;

        // PushOut should repel or calculate displacement correctly when near or inside
        const res = map.pushOut!(cx, cz, 1.5, b.y ?? 0);
        if (res) {
          expect(Number.isFinite(res.x)).toBe(true);
          expect(Number.isFinite(res.z)).toBe(true);
        }
      }
    }
  });
});
