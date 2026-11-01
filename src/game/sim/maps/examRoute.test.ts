import { describe, expect, it } from "vitest";
import { Game, PULL_OVER } from "../game";
import { santCugatMap, santCugatNetwork } from "./index";
import { EXAM_TARGET, examStarts, examVariantCount, routePoints, santCugatExam, type ExamPlan } from "./examRoute";
import { lightState, type Vec2 } from "../world";
import { wrapAngle } from "../vehicle";

const net = santCugatNetwork();
const map = santCugatMap();
const plan = santCugatExam(net)!;

function routeLine(pl: ExamPlan = plan): Vec2[] {
  const pts = routePoints(net, pl.edges, pl.start);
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
function autopilot(g: Game, line: Vec2[], maxSeconds: number, pl: ExamPlan = plan) {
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
    const lastLeg = g.legIndex === pl.legs.length - 1;
    const tgt = pl.legs[pl.legs.length - 1]!.target;
    const dEnd = Math.hypot(c.x - tgt.x, c.z - tgt.z);
    const easing = lastLeg && dEnd < 45;
    // a longer look-ahead while easing over to the kerb (wide parking strips) avoids overshooting it
    let look = line[Math.min(line.length - 1, idx + (easing ? 9 : Math.abs(c.speed) < 4 ? 3 : 5))]!;
    if (easing) {
      // ease towards the right kerb
      // aim at the point on the line moved right until it is 1.2 m from the kerb
      const gap = map.kerbGap!(look.x, look.z, c.yaw) ?? 1.2;
      const shift = Math.max(0, gap - 1.35);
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
    if (inRing && !map.ringAt(mid.x, mid.z)) g.indicator = "right";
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
    if (lastLeg && dEnd < 45) {
      const gapNow = map.kerbGap!(c.x, c.z, c.yaw) ?? 9;
      // stop near the target only once close enough to the kerb; otherwise creep on (the target radius is 14 m)
      target = dEnd < 8 && gapNow <= 1.6 ? 0 : Math.min(target, Math.max(1.2, dEnd * 0.25));
    }
    // analog steering (as with a controller) for a smooth line through tight old-town corners
    g.pad = { ...g.pad, steer: Math.max(-1, Math.min(1, err * 2.5)) };
    g.keys.up = c.speed < target - 0.2;
    g.keys.down = c.speed > target + 0.5;
    g.keys.space = target === 0 && Math.abs(c.speed) < 0.5;
    if (process.env.DBG && Math.hypot(c.x - 54, c.z - 62) < 6) console.log('DBG', c.x.toFixed(2), c.z.toFixed(2), c.yaw.toFixed(3), (map.kerbGap!(c.x, c.z, c.yaw) ?? -1).toFixed(2), easing, dEnd.toFixed(1), map.surfaceAt(c.x, c.z));
    g.step(dt);
  }
}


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
    expect(g.examLimit).toBe(1500); // 25 min on real streets (circuit keeps 10 min)
  });

  it("a careful driver completes the route, pulls over at the kerb and gets APTO with no false faults", () => {
    const g = new Game();
    g.mapId = "santcugat";
    g.transmission = "automatic";
    g.examVariant = 0;
    g.start("exam");
    g.select("D");
    g.ai = [];
    g.peds = [];
    g.walkers = [];
    const ln = routeLine();
    autopilot(g, ln, 1200);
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
    g.examVariant = 0;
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

  it("has several start points, each with its own valid itinerary", () => {
    const n = examVariantCount(net);
    expect(n).toBeGreaterThanOrEqual(6);
    const starts = examStarts(net);
    const names = new Set<string>();
    for (let v = 0; v < n; v++) {
      const pl = santCugatExam(net, v)!;
      expect(pl, `variant ${v}`).not.toBeNull();
      expect(pl.start).toEqual(starts[v]);
      expect(pl.features.length).toBeGreaterThanOrEqual(EXAM_TARGET.minLength);
      expect(pl.features.roundabouts).toBeGreaterThanOrEqual(1);
      expect(pl.legs[pl.legs.length - 1]!.pullOver).toBe(true);
      for (const leg of pl.legs) {
        expect(leg.text).not.toMatch(/undefined|NaN/);
        expect(leg.cues?.length, leg.text).toBeGreaterThan(0);
      }
      names.add(net.edges[pl.start.edge]!.road.name);
    }
    expect(names.size).toBeGreaterThanOrEqual(6);
  }, 60000);

  it("starts each exam somewhere different from the previous one", () => {
    const g = new Game();
    g.mapId = "santcugat";
    let prev = -1;
    for (let k = 0; k < 6; k++) {
      g.start("exam");
      expect(g.examVariantActive).not.toBe(prev);
      const s = santCugatExam(net, g.examVariantActive)!.start;
      expect(Math.hypot(g.car.x - s.x, g.car.z - s.z)).toBeLessThan(0.01);
      prev = g.examVariantActive;
    }
  });

  for (let v = 1; v < examVariantCount(net); v++) {
    it(`a careful driver completes itinerary ${v} with no false faults`, () => {
      const pl = santCugatExam(net, v)!;
      const g = new Game();
      g.mapId = "santcugat";
      g.transmission = "automatic";
      g.examVariant = v;
      g.start("exam");
      g.select("D");
      g.ai = [];
      g.peds = [];
      g.walkers = [];
      autopilot(g, routeLine(pl), 1400, pl);
      const faults = g.violations.map((x) => `${x.type}: ${x.detail} @ ${x.location} (${Math.round(x.x)},${Math.round(x.z)}) t=${Math.round(x.time)}`);
      expect(faults).toEqual([]);
      expect(g.finished).toBe(true);
      expect(g.result?.apto).toBe(true);
    }, 60000);
  }

  it("moves to the next instruction when the car passes the end of a leg in an outer lane", () => {
    const g = new Game();
    g.mapId = "santcugat";
    g.examVariant = 0;
    g.start("exam");
    const leg = plan.legs[0]!;
    const a = leg.path[leg.path.length - 2]!;
    const b = leg.path[leg.path.length - 1]!;
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    // 10 m to the side of the end point (outside the 9 m target circle), 1 m past it
    g.car.x = b.x + ((b.z - a.z) / l) * 10 + ((b.x - a.x) / l) * 1;
    g.car.z = b.z - ((b.x - a.x) / l) * 10 + ((b.z - a.z) / l) * 1;
    (g as unknown as { updateRoute(dt: number): void }).updateRoute(0.1);
    expect(g.legIndex).toBe(1);
  });

  it("after a wrong turn the examiner plans a new way to the same final street", () => {
    const g = new Game();
    g.mapId = "santcugat";
    g.examVariant = 0;
    g.start("exam");
    g.ai = [];
    // put the car on a street of a later leg's area but off the first leg: the middle of leg 3, driving its way
    const far = plan.legs[3]!.path;
    const p = far[Math.floor(far.length / 2)]!;
    const q = far[Math.floor(far.length / 2) + 2]!;
    g.car.x = p.x;
    g.car.z = p.z;
    g.car.yaw = Math.atan2(q.x - p.x, q.z - p.z);
    g.car.speed = 0;
    const step = (g as unknown as { updateRoute(dt: number): void }).updateRoute.bind(g);
    for (let k = 0; k < 30; k++) step(0.1);
    expect(g.reroutes).toBe(1);
    expect(g.violations.filter((v) => v.type === "instrucciones")).toHaveLength(1);
    expect(g.currentLeg?.text).toContain("cambiamos el recorrido");
    const lastNew = g.route[g.route.length - 1]!;
    const lastOld = plan.legs[plan.legs.length - 1]!;
    expect(lastNew.pullOver).toBe(true);
    expect(Math.hypot(lastNew.target.x - lastOld.target.x, lastNew.target.z - lastOld.target.z)).toBeLessThan(20);
  });
});
