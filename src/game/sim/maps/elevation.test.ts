import { describe, expect, it } from "vitest";
import { ELEV, propagateHeights, segmentsCross } from "./elevation";
import { santCugatMap, santCugatNetwork } from "./index";
import { Game } from "../game";
import { makeCar, stepCar } from "../vehicle";
import { RoadNetwork } from "./network";

describe("height propagation", () => {
  it("keeps pinned heights and ramps back to ground at the edge grade", () => {
    // chain 0-1-2-3 of 50 m edges, node 0 pinned at +6.5 (a bridge deck)
    const edges = [0, 1, 2].map((i) => ({ a: i, b: i + 1, len: 50, grade: 0.07 }));
    const h = propagateHeights(4, edges, new Map([[0, 6.5]]));
    expect(h[0]).toBeCloseTo(6.5);
    expect(h[1]).toBeCloseTo(3); // 6.5 - 0.07 × 50
    expect(h[2]).toBe(0); // never below ground on a bridge ramp
  });

  it("lowers tunnels and spreads the depth the same way", () => {
    const edges = [{ a: 0, b: 1, len: 100, grade: 0.04 }];
    const h = propagateHeights(2, edges, new Map([[0, -7]]));
    expect(h[0]).toBeCloseTo(-7);
    expect(h[1]).toBeCloseTo(-3);
  });

  it("ramps over several short edges (no ramp collapses into a step)", () => {
    // tunnel mouth: node 4 at -6 m, 5–8 m edges back to the street at 7 % grade
    const lens = [31.5, 5.15, 5.4, 8.3];
    const edges = lens.map((len, i) => ({ a: i, b: i + 1, len, grade: 0.07 }));
    const h = propagateHeights(5, edges, new Map([[4, -6]]));
    expect(h[3]).toBeCloseTo(-6 + 0.07 * 8.3, 3);
    expect(h[2]).toBeCloseTo(-6 + 0.07 * 13.7, 3);
    expect(h[1]).toBeCloseTo(-6 + 0.07 * 18.85, 3);
    for (let i = 0; i < 4; i++) expect(Math.abs(h[i + 1]! - h[i]!) / lens[i]!).toBeLessThanOrEqual(0.0701);
  });

  it("detects proper crossings only", () => {
    expect(segmentsCross(0, 0, 10, 10, 0, 10, 10, 0)).toBe(true);
    expect(segmentsCross(0, 0, 10, 0, 10, 0, 20, 5)).toBe(false); // shared end point
    expect(segmentsCross(0, 0, 10, 0, 0, 1, 10, 1)).toBe(false); // parallel
  });
});

describe("Sant Cugat bridges and tunnels (OSM layers)", () => {
  const net = santCugatNetwork();
  const map = santCugatMap();

  it("puts the C-16 Túnel de Valldoreix 7 m underground", () => {
    const t = net.roads.find((r) => r.name.includes("Túnel de Valldoreix"))!;
    expect(t.tunnel).toBe(true);
    for (const n of t.nodes) expect(net.nodeH[n]).toBeCloseTo(-ELEV.TUNNEL_D);
  });

  it("lifts bridges that cross a road to 6.5 m and reads the right level", () => {
    const br = net.roads.find((r) => r.bridge && r.name === "Avinguda d'Europa")!;
    for (const n of br.nodes) expect(net.nodeH[n]).toBeCloseTo(ELEV.BRIDGE_H);
    // find a point of the bridge that has another carriageway right underneath
    let found = false;
    for (const s of net.segs.filter((x) => x.road === br)) {
      for (let u = 1; u < s.len; u += 1) {
        const x = s.ax + s.tx * u;
        const z = s.az + s.tz * u;
        const below = net.nearest(x, z, 0);
        if (!below || below.d > below.seg.road.hw || below.seg.road === br) continue;
        expect(net.heightAt(x, z, 6)).toBeCloseTo(ELEV.BRIDGE_H, 0);
        expect(net.heightAt(x, z, 0)).toBeCloseTo(RoadNetwork.segH(below.seg, below.u), 0);
        expect(map.speedLimitAt(x, z, 6.5)).toBe(br.limit);
        expect(map.speedLimitAt(x, z, 0)).toBe(below.seg.road.limit);
        found = true;
        break;
      }
      if (found) break;
    }
    expect(found).toBe(true);
  });

  it("keeps the player on the bridge deck (parapets) and in the tunnel (walls)", () => {
    const g = new Game();
    g.mapId = "santcugat";
    g.start("practice");
    g.ai = [];
    const t = net.roads.find((r) => r.name.includes("Túnel de Valldoreix"))!;
    const s = net.segs.find((x) => x.road === t && x.len > 20)!;
    // inside the tunnel, steering hard into the wall for 3 s
    g.car.x = s.ax + s.tx * (s.len / 2);
    g.car.z = s.az + s.tz * (s.len / 2);
    g.car.yaw = Math.atan2(s.tx, s.tz) + 0.6;
    g.carY = -7;
    g.car.speed = 8;
    for (let i = 0; i < 180; i++) {
      g.keys.up = true;
      g.step(1 / 60);
    }
    const n = net.nearest(g.car.x, g.car.z, g.carY)!;
    expect(g.carY).toBeLessThan(-4);
    expect(n.d).toBeLessThanOrEqual(n.seg.road.hw + 0.35);
  });
});

describe("gravity on ramps", () => {
  it("a car left without brakes on a 7 % climb rolls back; the handbrake holds it", () => {
    const free = makeCar(0, 0, 0);
    for (let i = 0; i < 120; i++) stepCar(free, { throttle: 0, brake: 0, steer: 0, handbrake: false, engine: 0, slope: 0.07 }, 1 / 60);
    expect(free.speed).toBeLessThan(-0.3);
    const held = makeCar(0, 0, 0);
    for (let i = 0; i < 120; i++) stepCar(held, { throttle: 0, brake: 0, steer: 0, handbrake: true, engine: 0, slope: 0.07 }, 1 / 60);
    expect(Math.abs(held.speed)).toBeLessThan(0.01);
  });
});

describe("Sant Cugat street life", () => {
  const net = santCugatNetwork();
  const map = santCugatMap();

  it("has buses and motorbikes in the traffic mix", () => {
    const g = new Game();
    g.mapId = "santcugat";
    g.start("practice");
    expect(g.ai.some((a) => a.kind === "bus")).toBe(true);
    expect(g.ai.some((a) => a.kind === "moto")).toBe(true);
    const c = new Game();
    c.mapId = "circuito";
    c.start("practice");
    expect(c.ai.every((a) => a.kind === "car" || a.kind === "van")).toBe(true);
  });

  it("parks cars only in the parking strips, outside the driving lanes", () => {
    expect(map.parked.length).toBeGreaterThan(500);
    for (const p of map.parked.slice(0, 3000)) {
      const n = net.nearest(p.x, p.z, 0)!;
      expect(n.seg.road.park).toBeGreaterThan(0);
      expect(n.d).toBeGreaterThanOrEqual(n.seg.road.hw - n.seg.road.park);
      expect(n.d).toBeLessThanOrEqual(n.seg.road.hw);
    }
  });

  it("keeps the exam's pull-over spot free of parked cars", () => {
    const pull = map.examRoute()!.legs.find((l) => l.pullOver)!.target;
    expect(map.parked.some((p) => Math.hypot(p.x - pull.x, p.z - pull.z) < 40)).toBe(false);
  });
});
