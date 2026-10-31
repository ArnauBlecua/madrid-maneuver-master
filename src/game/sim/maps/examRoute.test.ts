import { describe, expect, it } from "vitest";
import { Game, PULL_OVER } from "../game";
import { santCugatMap, santCugatNetwork } from "./index";
import { EXAM_TARGET, routePoints, santCugatExam } from "./examRoute";
import { lightState, type Vec2 } from "../world";
import { wrapAngle } from "../vehicle";

const net = santCugatNetwork();
const map = santCugatMap();
const plan = santCugatExam(net)!;

function routeLine(): Vec2[] {
  const pts = routePoints(net, plan.edges);
  const out: Vec2[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)));
    for (let k = 0; k < n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

/** Careful robot driver on a real-street map: lane line, limits, lights, STOP, indicators, pull-over. */
function autopilot(g: Game, line: Vec2[], maxSeconds: number) {
  let idx = 0;
  let slowUntil = -1;
  const stopDone = new Set<number>();
  const dt = 1 / 30;
  const lines = map.stopLines!;
  for (let t = 0; t < maxSeconds && !g.finished; t += dt) {
    const c = g.car;
    for (let k = 0; k < 8 && idx < line.length - 1; k++) {
      const dNext = Math.hypot(line[idx + 1]!.x - c.x, line[idx + 1]!.z - c.z);
      const dCur = Math.hypot(line[idx]!.x - c.x, line[idx]!.z - c.z);
      if (dNext < dCur + 0.01) idx++;
      else break;
    }
    const lastLeg = g.legIndex === plan.legs.length - 1;
    const tgt = plan.legs[plan.legs.length - 1]!.target;
    const dEnd = Math.hypot(c.x - tgt.x, c.z - tgt.z);
    let look = line[Math.min(line.length - 1, idx + (Math.abs(c.speed) < 4 ? 3 : 5))]!;
    if (lastLeg && dEnd < 45) {
      // ease towards the right kerb
      const gap = map.kerbGap!(c.x, c.z, c.yaw) ?? 2;
      const shift = Math.max(0, gap - 1.25);
      const right = { x: -Math.cos(c.yaw), z: Math.sin(c.yaw) };
      look = { x: look.x + right.x * shift, z: look.z + right.z * shift };
    }
    const err = wrapAngle(Math.atan2(look.x - c.x, look.z - c.z) - c.yaw);
    const far = line[Math.min(line.length - 1, idx + 22)]!;
    const mid = line[Math.min(line.length - 1, idx + 11)]!;
    const turn = wrapAngle(Math.atan2(far.x - mid.x, far.z - mid.z) - Math.atan2(mid.x - c.x, mid.z - c.z));
    const inRing = map.ringAt(c.x, c.z);
    // sharpest heading change over the next 18 m sets the cornering speed
    let sharp = 0;
    const h0 = Math.atan2(line[Math.min(line.length - 1, idx + 2)]!.x - line[idx]!.x, line[Math.min(line.length - 1, idx + 2)]!.z - line[idx]!.z);
    for (let k = 3; k < 18; k += 3) {
      const a = line[Math.min(line.length - 1, idx + k)]!;
      const b = line[Math.min(line.length - 1, idx + k + 2)]!;
      if (a === b) break;
      const dh = Math.abs(wrapAngle(Math.atan2(b.x - a.x, b.z - a.z) - h0));
      sharp = Math.max(sharp, dh);
      if (dh > 1.0) slowUntil = Math.max(slowUntil, idx + k + 10);
    }
    if (idx < slowUntil) sharp = Math.max(sharp, 1.01);
    let target = Math.min(sharp > 1.0 ? 2.6 : sharp > 0.5 || inRing ? 3.6 : Math.abs(turn) > 0.35 ? 5 : 9.5, (map.speedLimitAt(c.x, c.z) - 3) / 3.6);
    if (Math.abs(turn) > 0.5 && !inRing) g.indicator = turn > 0 ? "left" : "right";
    if (inRing && !map.ringAt(far.x, far.z) && Math.abs(turn) > 0.2) g.indicator = "right";
    const fwd = { x: Math.sin(c.yaw), z: Math.cos(c.yaw) };
    lines.forEach((L, li) => {
      const along = (c.x - L.x) * L.tx + (c.z - L.z) * L.tz;
      const lat = Math.abs((c.x - L.x) * -L.tz + (c.z - L.z) * L.tx);
      if (lat > L.hw + 1 || fwd.x * L.tx + fwd.z * L.tz < 0.6) return;
      if (along > -35 && along < -0.3) {
        const brake = Math.sqrt(Math.max(0, 2 * 2.5 * (-along - 2)));
        if (L.junction) {
          if (lightState(L.junction, L.group, g.t) !== "green" || lightState(L.junction, L.group, g.t + 2.5) !== "green") target = Math.min(target, brake);
        } else if (!stopDone.has(li)) {
          target = Math.min(target, brake);
          if (Math.abs(c.speed) < 0.05 && along > -4) stopDone.add(li);
        }
      } else if (along > 10) stopDone.delete(li);
    });
    if (lastLeg && dEnd < 45) target = dEnd < 2 ? 0 : Math.min(target, Math.max(1.2, dEnd * 0.25));
    if (Math.hypot(c.x + 283, c.z - 339) < 25 && Math.round(t * 30) % 6 === 0) console.log("TR", c.x.toFixed(1), c.z.toFixed(1), "v", c.speed.toFixed(2), "tgt", target.toFixed(2), "sharp", sharp.toFixed(2), "err", err.toFixed(2), "idx", idx, "gear", g.gearLabel);
    // analog steering (as with a controller) for a smooth line through tight old-town corners
    g.pad = { ...g.pad, steer: Math.max(-1, Math.min(1, err * 2.5)) };
    g.keys.up = c.speed < target - 0.2;
    g.keys.down = c.speed > target + 0.5;
    g.keys.space = target === 0 && Math.abs(c.speed) < 0.5;
    g.step(dt);
    if (Math.round(t * 30) % 3 === 0) TRACE.push([+c.x.toFixed(1), +c.z.toFixed(1)]);
  }
}
const TRACE: number[][] = [];

describe("Sant Cugat exam route", () => {
  it("is a legal itinerary of exam length with a roundabout, turns and real street names", () => {
    expect(plan.features.length).toBeGreaterThanOrEqual(EXAM_TARGET.minLength);
    expect(plan.features.length).toBeLessThanOrEqual(EXAM_TARGET.maxLength);
    expect(plan.features.roundabouts).toBeGreaterThanOrEqual(1);
    expect(plan.features.turns).toBeGreaterThanOrEqual(5);
    expect(plan.legs.length).toBeGreaterThanOrEqual(6);
    expect(plan.legs[plan.legs.length - 1]!.pullOver).toBe(true);
    for (const leg of plan.legs) {
      expect(leg.text).not.toMatch(/undefined|NaN/);
      expect(map.surfaceAt(leg.target.x, leg.target.z), leg.text).toBe("road");
    }
  });

  it("follows every one-way street in its legal direction", () => {
    const line = routeLine();
    let bad = 0;
    let checked = 0;
    for (let i = 0; i < line.length - 3; i += 2) {
      const exp = map.expectedDir(line[i]!.x, line[i]!.z);
      if (!exp) continue;
      checked++;
      const dx = line[i + 3]!.x - line[i]!.x;
      const dz = line[i + 3]!.z - line[i]!.z;
      if ((dx * exp.x + dz * exp.z) / (Math.hypot(dx, dz) || 1) < -0.5) bad++;
    }
    expect(checked).toBeGreaterThan(200);
    expect(bad).toBe(0);
  });

  it("starts the exam on the Sant Cugat map when it is selected", () => {
    const g = new Game();
    g.mapId = "santcugat";
    g.start("exam");
    expect(g.map.id).toBe("santcugat");
    expect(g.currentLeg?.text).toContain("Sant Cugat");
  });

  it("a careful driver completes the route, pulls over at the kerb and gets APTO with no false faults", async () => {
    const g = new Game();
    g.mapId = "santcugat";
    g.transmission = "automatic";
    g.start("exam");
    g.select("D");
    g.ai = [];
    g.peds = [];
    const ln = routeLine();
    g.onViolation = (v) => {
      if ((globalThis as { __n?: number }).__n === undefined) (globalThis as { __n?: number }).__n = 0;
      if (((globalThis as { __n?: number }).__n = ((globalThis as { __n?: number }).__n ?? 0) + 1) > 8) return;
      const c = g.car;
      let bd = 1e9; for (const p of ln) bd = Math.min(bd, Math.hypot(p.x - c.x, p.z - c.z));
      const fwd = { x: Math.sin(c.yaw), z: Math.cos(c.yaw) }, rt = { x: -Math.cos(c.yaw), z: Math.sin(c.yaw) };
      const w = [[1.35, 0.8], [1.35, -0.8], [-1.35, 0.8], [-1.35, -0.8]].map(([lo, la]) => map.surfaceAt(c.x + fwd.x * lo! + rt.x * la!, c.z + fwd.z * lo! + rt.z * la!)[0]).join("");
      console.log("VIOL", v.type, c.x.toFixed(1), c.z.toFixed(1), "speed", c.speed.toFixed(1), "steer", c.steer.toFixed(2), "lineDist", bd.toFixed(2), "wheels FL FR RL RR", w, "hw", net.roadAt(c.x, c.z)?.hw.toFixed(1), net.roadAt(c.x,c.z)?.name);
    };
    autopilot(g, ln, 1200);
    (await import("node:fs")).writeFileSync("/tmp/trace.json", JSON.stringify({ trace: TRACE, line: ln.map((p) => [p.x, p.z]), segs: net.segs.map((q) => [q.ax, q.az, q.bx, q.bz, q.road.hw, q.road.roundabout ? 1 : 0]), v: g.violations.map((v) => [v.x, v.z]) }));
    const faults = g.violations.map((v) => `${v.type}: ${v.detail} @ ${v.location} (${Math.round(v.x)},${Math.round(v.z)}) t=${Math.round(v.time)}`);
    expect(faults).toEqual([]);
    expect(g.finished).toBe(true);
    expect(g.result?.apto).toBe(true);
    const gap = map.kerbGap!(g.car.x, g.car.z, g.car.yaw)!;
    expect(gap).toBeLessThanOrEqual(PULL_OVER.MAX_GAP);
    console.log("Sant Cugat route seconds", Math.round(g.examTime), "metres", Math.round(plan.features.length));
  }, 60000);

  it("stopping in the middle of the lane does not finish the exam", () => {
    const g = new Game();
    g.mapId = "santcugat";
    g.start("exam");
    const last = plan.legs[plan.legs.length - 1]!;
    g.legIndex = plan.legs.length - 1;
    // put the car on the lane line at the target, stopped
    const i = last.path.findIndex((p) => Math.hypot(p.x - last.target.x, p.z - last.target.z) < 2);
    const p = last.path[Math.max(0, i)]!;
    const q = last.path[Math.min(last.path.length - 1, Math.max(0, i) + 2)]!;
    g.car.x = p.x;
    g.car.z = p.z;
    g.car.yaw = Math.atan2(q.x - p.x, q.z - p.z);
    g.car.speed = 0;
    const gap = map.kerbGap!(g.car.x, g.car.z, g.car.yaw)!;
    expect(gap).toBeGreaterThan(PULL_OVER.MAX_GAP);
    g.sim(4);
    expect(g.finished).toBe(false);
  });
});
