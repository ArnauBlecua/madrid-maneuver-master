import { describe, expect, it } from "vitest";
import {
  circuitMap,
  getMap,
  isRealMap,
  networkFor,
  santCugatMap,
  barcelonaMap,
  madridMap,
  MAP_ATTRIBUTION,
  REAL_MAPS,
  type MapId,
} from "./index";

describe("maps/index module contracts", () => {
  it("identifies real vs circuit maps correctly", () => {
    expect(isRealMap("circuito")).toBe(false);
    expect(isRealMap("santcugat")).toBe(true);
    expect(isRealMap("barcelona")).toBe(true);
    expect(isRealMap("madrid")).toBe(true);
    expect(REAL_MAPS).toEqual(["santcugat", "barcelona", "madrid"]);
  });

  it("exposes legal attribution text for OpenStreetMap data", () => {
    expect(MAP_ATTRIBUTION).toContain("OpenStreetMap");
    expect(MAP_ATTRIBUTION).toContain("ODbL");
  });

  describe("circuit map", () => {
    const circuit = circuitMap();

    it("returns singleton circuit map instance with expected metadata", () => {
      expect(circuit.id).toBe("circuito");
      expect(circuit.name).toBe("Circuito de práctica");
      expect(circuit.examVariants).toBe(1);
      expect(circuit.stopLines).toBeNull();
      expect(circuitMap()).toBe(circuit);
      expect(getMap("circuito")).toBe(circuit);
    });

    it("provides valid exam route and spawn definitions", () => {
      const exam = circuit.examRoute();
      expect(exam).not.toBeNull();
      expect(exam?.legs.length).toBeGreaterThan(0);
      expect(exam?.startName).toBe("Avenida de Andalucía");

      const spawns = circuit.aiSpawns();
      expect(spawns.length).toBeGreaterThan(0);
      for (const [loopIdx, frac, prefShare] of spawns) {
        expect(loopIdx).toBeGreaterThanOrEqual(0);
        expect(frac).toBeGreaterThanOrEqual(0);
        expect(frac).toBeLessThanOrEqual(1);
        expect(prefShare).toBeGreaterThan(0);
      }
    });

    it("detects roundabout ring correctly on the central roundabout", () => {
      expect(circuit.ringAt(0, 0)).toBe(true);
      expect(circuit.ringAt(10, 10)).toBe(true);
      expect(circuit.ringAt(500, 500)).toBe(false);
    });

    it("evaluates circuit surface and speed limit at origin", () => {
      expect(typeof circuit.surfaceAt(0, 0)).toBe("string");
      expect(circuit.speedLimitAt(0, 0)).toBeGreaterThan(0);
      expect(typeof circuit.locationName(0, 0)).toBe("string");
    });
  });

  describe("real maps (Sant Cugat, Barcelona, Madrid)", () => {
    const mapIds: Exclude<MapId, "circuito">[] = ["santcugat", "barcelona", "madrid"];

    it.each(mapIds)("resolves network and map singleton for '%s'", (id) => {
      const map = getMap(id);
      expect(map.id).toBe(id);
      expect(map.network).toBeDefined();
      expect(networkFor(id)).toBe(map.network);
      expect(map.obstacles.length).toBeGreaterThan(0);
      expect(typeof map.surfaceAt).toBe("function");
      expect(typeof map.speedLimitAt).toBe("function");
      expect(typeof map.expectedDir).toBe("function");
      expect(typeof map.locationName).toBe("function");
    });

    it("returns null network for circuit", () => {
      expect(networkFor("circuito")).toBeNull();
    });

    it("configures Sant Cugat with exam routes and rerouting support", () => {
      const scMap = santCugatMap();
      expect(scMap.examVariants).toBeGreaterThan(0);
      const exam = scMap.examRoute(0);
      expect(exam).not.toBeNull();
      expect(exam?.legs.length).toBeGreaterThan(0);
      expect(exam?.startName).toBeDefined();

      if (scMap.rerouteExam) {
        const reroute = scMap.rerouteExam(scMap.start.x, scMap.start.z, scMap.start.yaw, 0, 0);
        // It either recalculates legs or gracefully returns null if unreachable
        expect(reroute === null || Array.isArray(reroute)).toBe(true);
      }
    });

    it("generates deterministic AI traffic loops and spawns for Barcelona and Madrid", () => {
      const bcn = barcelonaMap();
      const mad = madridMap();

      expect(bcn.examVariants).toBe(0);
      expect(bcn.examRoute()).toBeNull();
      expect(mad.examVariants).toBe(0);
      expect(mad.examRoute()).toBeNull();

      const bcnSpawns = bcn.aiSpawns();
      expect(Array.isArray(bcnSpawns)).toBe(true);
      // Calling again returns memoized array
      expect(bcn.aiSpawns()).toBe(bcnSpawns);

      const madSpawns = mad.aiSpawns();
      expect(Array.isArray(madSpawns)).toBe(true);
      expect(mad.aiSpawns()).toBe(madSpawns);
    });

    it("supports pushOut and kerbGap queries safely on real maps", () => {
      const sc = santCugatMap();
      if (sc.kerbGap) {
        const gap = sc.kerbGap(sc.start.x, sc.start.z, sc.start.yaw);
        expect(gap === null || typeof gap === "number").toBe(true);
      }
      if (sc.pushOut) {
        const push = sc.pushOut(sc.start.x, sc.start.z, 1.0);
        expect(push === null || (typeof push.x === "number" && typeof push.z === "number")).toBe(true);
      }
    });
  });
});
