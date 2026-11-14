import { describe, expect, it } from "vitest";
import { madridMap, madridNetwork } from "./index";
import madridRaw from "./madrid.json";

describe("Madrid Retiro / Salamanca (OpenStreetMap)", () => {
  const net = madridNetwork();
  const map = madridMap();
  it("contains the real streets", () => {
    const names = new Set(net.roads.map((r) => r.name));
    for (const n of ["Calle de Alcalá", "Paseo de la Castellana", "Calle de Velázquez", "Calle de O'Donnell", "Calle de Goya"])
      expect(names.has(n)).toBe(true);
  });
  it("includes parks (the Retiro and gardens)", () => {
    expect((madridRaw as { parks: number[][] }).parks.length).toBeGreaterThanOrEqual(3);
  });
  it("starts the player on a road, clear of buildings, the right way", () => {
    const s = map.start;
    expect(map.surfaceAt(s.x, s.z)).toBe("road");
    expect(net.pushOut(s.x, s.z, 1.2)).toBeNull();
    const exp = map.expectedDir(s.x, s.z);
    if (exp) expect(Math.sin(s.yaw) * exp.x + Math.cos(s.yaw) * exp.z).toBeGreaterThan(0.5);
  });
  it("has no exam (practice and free driving only)", () => {
    expect(map.examRoute()).toBeNull();
  });
  it("AI loops stay on the road", () => {
    const loops = net.buildLoops();
    expect(loops.length).toBeGreaterThanOrEqual(4);
    for (const l of loops) {
      let off = 0;
      for (const p of l.pts) if (map.surfaceAt(p.x, p.z) !== "road") off++;
      expect(off / l.pts.length).toBeLessThan(0.03);
    }
  });
});
