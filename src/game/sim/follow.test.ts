import { describe, expect, it } from "vitest";
import { FOLLOW_CONFIG, VIOLATIONS } from "./rules-config";
import { upcomingTurn, type Path } from "./traffic";

describe("safety distance and AI indicators", () => {
  it("safety distance is a leve fault below 1 s gap", () => {
    expect(VIOLATIONS.distancia_seguridad.severity).toBe("leve");
    expect(FOLLOW_CONFIG.minGapSeconds).toBe(1);
  });
  it("AI signals left before a left turn and nothing on a straight", () => {
    // south (+Z) for 50 m, then east (+X): with yaw = atan2(dx,dz) that is a left turn
    const pts = [];
    for (let i = 0; i < 50; i++) pts.push({ x: 0, z: i });
    for (let i = 1; i < 50; i++) pts.push({ x: i, z: 49 });
    const path = { pts, step: 1, length: pts.length, stops: [], crosses: [] } as Path;
    expect(upcomingTurn(path, 2)).toBe(null);
    expect(upcomingTurn(path, 25)).toBe("left");
  });
});
