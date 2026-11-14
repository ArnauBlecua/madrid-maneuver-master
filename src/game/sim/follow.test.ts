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

import { GEAR_CONFIG, gearBandIssue } from "./rules-config";
describe("inappropriate gear (provisional)", () => {
  it("is a leve fault after 4 s outside 1100-4500 rpm", () => {
    expect(VIOLATIONS.marcha_inadecuada.severity).toBe("leve");
    expect(GEAR_CONFIG.holdSeconds).toBe(4);
  });
  it("flags over-revving and lugging only with the clutch released", () => {
    expect(gearBandIssue(2, 5000, 0)).toBe("alta");
    expect(gearBandIssue(4, 900, 0)).toBe("baja");
    expect(gearBandIssue(1, 900, 0)).toBe(null);
    expect(gearBandIssue(4, 900, 0.8)).toBe(null);
    expect(gearBandIssue(3, 2500, 0)).toBe(null);
  });
});

import { REVERSE_CONFIG } from "./rules-config";
describe("reversing (provisional)", () => {
  it("leve fault above 10 km/h for 1.5 s or beyond 25 m", () => {
    expect(VIOLATIONS.marcha_atras.severity).toBe("leve");
    expect(REVERSE_CONFIG).toMatchObject({ maxKmh: 10, holdSeconds: 1.5, maxMetres: 25 });
  });
});
