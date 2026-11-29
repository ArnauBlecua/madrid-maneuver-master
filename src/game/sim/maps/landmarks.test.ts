import { describe, expect, it } from "vitest";
import { MAP_BADGES, MAP_DESCRIPTIONS, MAP_LANDMARKS, MAPS, circuitMap, getMap, isRealMap, type MapId } from "./index";

describe("Map Registry and Landmarks for Driving Test", () => {
  it("provides valid configurations for all registered maps", () => {
    expect(MAPS.length).toBe(4);
    const mapIds: MapId[] = ["circuito", "santcugat", "barcelona", "madrid"];

    for (const id of mapIds) {
      expect(MAPS.some((m) => m.id === id)).toBe(true);
      expect(MAP_DESCRIPTIONS[id]).toBeTruthy();
      expect(MAP_DESCRIPTIONS[id].length).toBeGreaterThan(15);
      expect(MAP_BADGES[id]).toBeDefined();
      expect(MAP_BADGES[id].tag).toBeTruthy();
      expect(MAP_BADGES[id].icon).toBeTruthy();
    }
  });

  it("defines driving landmarks and points of interest for all maps", () => {
    const mapIds: MapId[] = ["circuito", "santcugat", "barcelona", "madrid"];

    for (const id of mapIds) {
      const landmarks = MAP_LANDMARKS[id];
      expect(landmarks).toBeDefined();
      expect(landmarks.length).toBeGreaterThanOrEqual(3);

      for (const lm of landmarks) {
        expect(lm.name.trim().length).toBeGreaterThan(0);
        expect(lm.description.trim().length).toBeGreaterThan(0);
        expect(typeof lm.x).toBe("number");
        expect(typeof lm.z).toBe("number");
        expect(["monument", "roundabout", "crossing", "exam_start", "park", "service"]).toContain(lm.type);
      }
    }
  });

  it("accurately discriminates real maps vs closed circuit", () => {
    expect(isRealMap("circuito")).toBe(false);
    expect(isRealMap("santcugat")).toBe(true);
    expect(isRealMap("barcelona")).toBe(true);
    expect(isRealMap("madrid")).toBe(true);
  });

  it("retrieves the circuit map with its DGT start point and obstacles", () => {
    const c = circuitMap();
    expect(c.id).toBe("circuito");
    expect(c.examVariants).toBe(1);
    expect(c.start).toBeDefined();
    expect(c.obstacles.length).toBeGreaterThan(0);
    expect(c.loops().length).toBeGreaterThan(0);
    expect(c.aiSpawns().length).toBeGreaterThan(0);

    const direct = getMap("circuito");
    expect(direct.id).toBe("circuito");
  });
});
