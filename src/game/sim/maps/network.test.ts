import { describe, expect, it } from "vitest";
import { RoadNetwork, type RawExtra, type RawMap } from "./network";

describe("RoadNetwork kerbGap performance and correctness", () => {
  it("calculates kerb distance accurately for pulling over near edges", () => {
    const mockMap: RawMap = {
      bounds: [0, 0, 100, 100],
      origin: [0, 0],
      roads: [
        {
          id: 1,
          name: "Calle Test",
          kind: "secondary",
          lanes: 1,
          oneway: true,
          maxspeed: 50,
          pts: [
            [0, 0],
            [100, 0],
          ],
        },
      ],
      intersections: [],
    };

    const net = new RoadNetwork(mockMap, {
      barriers: [],
      signs: [],
      lightPosts: [],
      lamps: [],
      streetTrees: [],
      busStops: [],
      bins: [],
      buildings: [],
    } as unknown as RawExtra);

    // Car heading roughly along positive X (+90 deg or pi/2)
    const gap = net.kerbGap(50, 1, Math.PI / 2);
    expect(gap).not.toBeNull();
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(10);
  });
});
