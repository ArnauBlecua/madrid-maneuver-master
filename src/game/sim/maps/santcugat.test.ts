import { describe, expect, it } from "vitest";
import { santCugatMap, santCugatNetwork } from "./index";
import { Game } from "../game";

describe("Sant Cugat road network (OpenStreetMap)", () => {
  const net = santCugatNetwork();
  const map = santCugatMap();

  it("contains the real central streets", () => {
    const names = new Set(net.roads.map((r) => r.name));
    for (const n of ["Rambla del Celler", "Avinguda de Rius i Taulet", "Avinguda de Cerdanyola", "Avinguda de Lluís Companys"]) expect(names.has(n)).toBe(true);
  });

  it("starts the player on a road, clear of buildings", () => {
    const s = map.start;
    expect(map.surfaceAt(s.x, s.z)).toBe("road");
    expect(net.pushOut(s.x, s.z, 1.2)).toBeNull();
    const fwd = { x: Math.sin(s.yaw), z: Math.cos(s.yaw) };
    const exp = map.expectedDir(s.x, s.z);
    if (exp) expect(fwd.x * exp.x + fwd.z * exp.z).toBeGreaterThan(0.5);
  });

  it("one-way streets only allow their mapped direction", () => {
    const segs = net.segs.filter((s) => {
      if (s.road.oneway !== 1 || s.road.roundabout || s.len < 15) return false;
      const n = net.nearest((s.ax + s.bx) / 2, (s.az + s.bz) / 2);
      return n?.seg === s && !net.junctionAt((s.ax + s.bx) / 2, (s.az + s.bz) / 2, 2);
    });
    expect(segs.length).toBeGreaterThan(50);
    for (const seg of segs) {
      const exp = map.expectedDir((seg.ax + seg.bx) / 2, (seg.az + seg.bz) / 2)!;
      expect(exp.x * seg.tx + exp.z * seg.tz).toBeCloseTo(1);
    }
  });

  it("two-way streets drive on the right", () => {
    const seg = net.segs.find((s) => s.road.oneway === 0 && s.len > 30 && !net.junctionAt((s.ax + s.bx) / 2, (s.az + s.bz) / 2, 4))!;
    const mx = (seg.ax + seg.bx) / 2;
    const mz = (seg.az + seg.bz) / 2;
    const right = { x: -seg.tz, z: seg.tx }; // right of travel a→b
    const onRight = map.expectedDir(mx + right.x * 1.5, mz + right.z * 1.5)!;
    expect(onRight.x * seg.tx + onRight.z * seg.tz).toBeCloseTo(1);
    const onLeft = map.expectedDir(mx - right.x * 1.5, mz - right.z * 1.5)!;
    expect(onLeft.x * seg.tx + onLeft.z * seg.tz).toBeCloseTo(-1);
  });

  it("uses OSM speed limits, or generic ones: 120 motorway, 80 slip road (simulated), 30/50 urban by lanes, 20 living street", () => {
    for (const r of net.roads) {
      if (r.limitTagged) continue;
      const perDir = r.oneway ? r.lanes : r.lanes / 2;
      if (r.kind === "motorway" || r.kind === "trunk") expect(r.limit).toBe(120);
      else if (r.kind === "motorway_link" || r.kind === "trunk_link") expect(r.limit).toBe(80);
      else if (r.kind === "living_street") expect(r.limit).toBe(20);
      else expect(r.limit).toBe(perDir >= 2 ? 50 : 30);
    }
  });

  it("has traffic lights and STOP lines where OpenStreetMap maps them", () => {
    expect(net.stopLines.some((l) => l.junction)).toBe(true);
    expect(net.stopLines.some((l) => !l.junction)).toBe(true);
  });

  it("builds closed AI loops that stay on the road", () => {
    const loops = net.buildLoops();
    expect(loops.length).toBeGreaterThanOrEqual(4);
    for (const l of loops) {
      let off = 0;
      for (const p of l.pts) if (map.surfaceAt(p.x, p.z) !== "road") off++;
      expect(off / l.pts.length).toBeLessThan(0.03);
    }
  });

  it("AI loops follow the legal direction of every street (no wrong-way false positives)", () => {
    for (const l of net.buildLoops()) {
      let bad = 0;
      let checked = 0;
      for (let i = 0; i < l.pts.length; i += 3) {
        const p = l.pts[i]!;
        const q = l.pts[(i + 2) % l.pts.length]!;
        const exp = map.expectedDir(p.x, p.z);
        if (!exp) continue;
        checked++;
        const len = Math.hypot(q.x - p.x, q.z - p.z) || 1;
        if (((q.x - p.x) * exp.x + (q.z - p.z) * exp.z) / len < -0.5) bad++;
      }
      expect(checked).toBeGreaterThan(50);
      expect(bad / checked).toBeLessThan(0.02);
    }
  });

  it("collides with real building walls", () => {
    const b = net.raw.buildings.find((x) => x.p.length >= 8)!;
    // a point exactly on the first wall must be pushed away
    const x = (b.p[0]! + b.p[2]!) / 2;
    const z = (b.p[1]! + b.p[3]!) / 2;
    expect(net.pushOut(x, z, 1)).not.toBeNull();
  });
});

describe("AI traffic never gets stuck", () => {
  for (const mapId of ["circuito", "santcugat", "barcelona"] as const) {
    it(`no car stays stopped for more than 45 s (${mapId})`, () => {
      const g = new Game();
      g.mapId = mapId;
      g.start("practice");
      g.car.x = 5000; // player out of the way
      g.car.z = 5000;
      const still = new Map<number, number>();
      let worst = 0;
      for (let s = 0; s < 900; s++) {
        g.sim(1, 1 / 30);
        for (const a of g.ai) {
          const v = a.speed < 0.1 ? (still.get(a.id) ?? 0) + 1 : 0;
          still.set(a.id, v);
          worst = Math.max(worst, v);
        }
      }
      expect(worst).toBeLessThan(45);
    }, 60000);
  }
});
