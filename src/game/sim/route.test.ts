import { describe, expect, it } from "vitest";
import { Game } from "./game";
import { EXAM_ROUTE } from "./route";
import { JUNCTIONS, ARM_VEC, JH, RW, armGroup, lightState, speedLimitAt, travelArm, type Vec2 } from "./world";
import { wrapAngle } from "./vehicle";

/** Dense polyline of the whole exam route. */
function routeLine(): Vec2[] {
  const pts: Vec2[] = [];
  for (const leg of EXAM_ROUTE) for (const p of leg.path) pts.push(p);
  const out: Vec2[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)));
    for (let k = 0; k < n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

/** A careful robot driver that follows the planned route and obeys the rules. */
function autopilot(g: Game, line: Vec2[], maxSeconds: number) {
  let idx = 0;
  const stopDone = new Set<string>();
  const dt = 1 / 30;
  for (let t = 0; t < maxSeconds && !g.finished; t += dt) {
    const c = g.car;
    // advance closest index
    while (idx < line.length - 1 && Math.hypot(line[idx + 1]!.x - c.x, line[idx + 1]!.z - c.z) < Math.hypot(line[idx]!.x - c.x, line[idx]!.z - c.z) + 0.01) idx++;
    const parkLeg = g.legIndex === EXAM_ROUTE.length - 1;
    const look = line[Math.min(line.length - 1, idx + (parkLeg ? 4 : 6))]!;
    const want = Math.atan2(look.x - c.x, look.z - c.z);
    const err = wrapAngle(want - c.yaw);
    // upcoming curvature for speed + indicators
    const far = line[Math.min(line.length - 1, idx + 22)]!;
    const mid = line[Math.min(line.length - 1, idx + 11)]!;
    const h1 = Math.atan2(mid.x - c.x, mid.z - c.z);
    const h2 = Math.atan2(far.x - mid.x, far.z - mid.z);
    const turn = wrapAngle(h2 - h1);
    const inRing = Math.hypot(c.x, c.z) < 16;
    let target = Math.min(Math.abs(turn) > 0.35 || inRing ? 4.5 : 9.5, (speedLimitAt(c.x, c.z) - 2) / 3.6);
    if (Math.abs(turn) > 0.5 && !inRing) g.indicator = turn > 0 ? "left" : "right";
    if (inRing && Math.hypot(far.x, far.z) > 16 && Math.abs(turn) > 0.2) g.indicator = "right";
    // STOP signs
    for (const j of JUNCTIONS) {
      if (j.type === "stop" && j.stem) {
        const a = ARM_VEC[j.stem];
        const along = (c.x - j.x) * a.x + (c.z - j.z) * a.z;
        const lat = Math.abs((c.x - j.x) * a.z - (c.z - j.z) * a.x);
        if (lat < RW && along > JH && along < 22) {
          if (!stopDone.has(j.id)) target = Math.min(target, Math.sqrt(Math.max(0, 2 * 2.5 * (along - 9))));
          if (Math.abs(c.speed) < 0.05 && along < 10.5) stopDone.add(j.id);
        } else if (along > 30) stopDone.delete(j.id);
      }
      if (j.type === "light") {
        const fwd = { x: Math.sin(c.yaw), z: Math.cos(c.yaw) };
        const arm = travelArm(fwd);
        const a = ARM_VEC[arm];
        const along = (c.x - j.x) * a.x + (c.z - j.z) * a.z;
        const lat = Math.abs((c.x - j.x) * a.z - (c.z - j.z) * a.x);
        if (lat < RW && along > JH && along < 30 && (lightState(j, armGroup(j, arm), g.t) !== "green" || lightState(j, armGroup(j, arm), g.t + 2) !== "green")) target = Math.min(target, Math.sqrt(Math.max(0, 2 * 2.5 * (along - 9))));
      }
    }
    if (parkLeg) {
      const tgt = EXAM_ROUTE[EXAM_ROUTE.length - 1]!.target;
      const d = Math.hypot(c.x - tgt.x, c.z - tgt.z);
      target = d < 1.2 ? 0 : Math.min(target, 3);
    }
    g.keys.left = err > 0.03;
    g.keys.right = err < -0.03;
    g.keys.up = c.speed < target - 0.2;
    g.keys.down = c.speed > target + 0.5;
    g.keys.space = target === 0 && Math.abs(c.speed) < 0.5;
    g.step(dt);
  }
}

describe("exam route", () => {
  it("a careful driver completes the whole route with an APTO and no false faults", () => {
    const g = new Game();
    g.start("exam");
    g.ai = [];
    g.peds = [];
    autopilot(g, routeLine(), 900);
    const faults = g.violations.map((v) => `${v.type}: ${v.detail} @ ${v.location}`);
    expect(faults).toEqual([]);
    expect(g.finished).toBe(true);
    expect(g.result?.apto).toBe(true);
    expect(g.legIndex).toBe(EXAM_ROUTE.length - 1);
    console.log("route seconds", Math.round(g.examTime));
  });
});
