import { describe, expect, it } from "vitest";
import { Game } from "../game";

describe("shop map: Ir aquí", () => {
  it("moves the car, stopped, onto a street next to the shop in free driving", () => {
    const g = new Game();
    g.mapId = "santcugat";
    g.start("free");
    expect(g.teleportNear(-1500, -1492)).toBe(true);
    expect(Math.hypot(g.car.x + 1500, g.car.z + 1492)).toBeLessThan(200);
    expect(g.car.speed).toBe(0);
    expect(g.map.network!.surfaceAt(g.car.x, g.car.z, g.carY)).toBe("road");
  }, 30000);
  it("never leaves the car on a pedestrian square (Rambla del Celler)", () => {
    const g = new Game();
    g.mapId = "santcugat";
    g.start("free");
    expect(g.teleportNear(-147, 250)).toBe(true);
    expect(g.map.network!.surfaceAt(g.car.x, g.car.z, g.carY)).toBe("road");
  }, 30000);
  it("is not allowed during an exam", () => {
    const g = new Game();
    g.mapId = "santcugat";
    g.start("exam");
    const x = g.car.x;
    expect(g.teleportNear(-1500, -1492)).toBe(false);
    expect(g.car.x).toBe(x);
  }, 30000);
});
