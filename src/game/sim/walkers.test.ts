import { describe, expect, it } from "vitest";
import { santCugatNetwork } from "./maps";
import { makeWalkers, stepWalker } from "./walkers";
import { mulberry32 } from "./world";
import { Game } from "./game";
import { DEFAULT_KEYS } from "../input/controls";

describe("pavement pedestrians and street furniture", () => {
  const net = santCugatNetwork();

  it("walkers keep out of buildings while strolling for two minutes", () => {
    const rng = mulberry32(7);
    const ws = makeWalkers(net, rng, 30, net.start);
    expect(ws.length).toBeGreaterThan(20);
    for (let t = 0; t < 120; t += 0.1) for (const w of ws) stepWalker(w, net, [], rng, 0.1);
    for (const w of ws) expect(net.pushOut(w.x, w.z, 0.2)).toBeNull();
  });

  it("a walker about to step onto a street waits while a car is close", () => {
    const rng = mulberry32(3);
    const ws = makeWalkers(net, rng, 40, net.start);
    // find one that reaches a kerb edge, then park a car right in front of it
    for (let t = 0; t < 200; t += 0.1) {
      for (const w of ws) {
        const ax = w.x + Math.sin(w.yaw) * 1.2;
        const az = w.z + Math.cos(w.yaw) * 1.2;
        if (net.surfaceAt(w.x, w.z) !== "road" && net.surfaceAt(ax, az) === "road") {
          const before = { x: w.x, z: w.z };
          stepWalker(w, net, [{ x: ax, z: az }], rng, 0.5);
          expect(w.waiting).toBeGreaterThan(0);
          expect(Math.hypot(w.x - before.x, w.z - before.z)).toBe(0);
          return;
        }
        stepWalker(w, net, [], rng, 0.1);
      }
    }
    throw new Error("no walker reached a kerb");
  });

  it("street lamps and trees stand off the carriageway", () => {
    expect(net.lamps.length).toBeGreaterThan(100);
    for (const l of net.lamps) expect(net.surfaceAt(l.x, l.z)).not.toBe("road");
    for (const t of net.streetTrees) expect(net.surfaceAt(t.x, t.z)).not.toBe("road");
  });

  it("practice in Sant Cugat has pavement pedestrians; the old circuit has none", () => {
    const g = new Game();
    g.mapId = "santcugat";
    g.start("practice");
    expect(g.walkers.length).toBeGreaterThan(20);
    g.mapId = "circuito";
    g.start("practice");
    expect(g.walkers.length).toBe(0);
  });

  it("the horn is held on B by default", () => {
    expect(DEFAULT_KEYS.horn[0]).toBe("KeyB");
  });
});

import { JAYWALK } from "./walkers";
describe("mid-block crossing", () => {
  it("only happens on quiet narrow streets with no vehicle within 40 m", () => {
    expect(JAYWALK.CLEAR).toBe(40);
    expect(JAYWALK.KINDS).not.toContain("primary");
    expect(JAYWALK.KINDS).not.toContain("motorway");
  });
});

describe("a walker crossing mid-block", () => {
  it("ends up on the opposite pavement", () => {
    const net = santCugatNetwork();
    const rng = mulberry32(3);
    const w = makeWalkers(net, rng, 1, { x: 0, z: 0 })[0]!;
    const side = w.side;
    w.cross = 0.01;
    for (let i = 0; i < 400 && (w.cross ?? 0) > 0; i++) stepWalker(w, net, [], rng, 0.1);
    expect(w.cross).toBe(0);
    expect(w.side).toBe(-side);
  });
});
