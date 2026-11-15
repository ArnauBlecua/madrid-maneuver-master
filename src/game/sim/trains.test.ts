import { describe, expect, it } from "vitest";
import { CAR } from "./vehicle";
import { RAILWAY, type RailLine } from "./maps/network";
import { santCugatNetwork, TRAFFIC } from "./maps";
import { makeTrains, sampleTrain, stepTrains, TRAIN } from "./trains";

describe("railway protection and trains", () => {
  const net = santCugatNetwork();

  it("pushes a car off ground-level tracks instead of letting it drive along them", () => {
    let checked = false;
    for (const line of net.rails) {
      for (let i = 0; i < line.pts.length - 1 && !checked; i++) {
        const a = line.pts[i]!, b = line.pts[i + 1]!;
        const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
        const y = (line.hs[i]! + line.hs[i + 1]!) / 2;
        if (line.tunnel || Math.abs(y) > 0.2 || net.surfaceAt(x, z, y) === "road") continue;
        const push = net.railPush(x, z, CAR.CIRCLE_R, y);
        expect(push).not.toBeNull();
        const after = net.railPush(x + push!.x, z + push!.z, CAR.CIRCLE_R, y);
        expect(after === null || Math.hypot(after.x, after.z) < 0.05).toBe(true);
        checked = true;
      }
      if (checked) break;
    }
    expect(checked).toBe(true);
  });

  it("does not block the street underneath an elevated railway", () => {
    const line = net.rails.find((l: RailLine) => l.bridge && l.hs.every((h) => h > 5))!;
    const a = line.pts[0]!, b = line.pts[1]!;
    expect(net.railPush((a.x + b.x) / 2, (a.z + b.z) / 2, CAR.CIRCLE_R, 0)).toBeNull();
  });

  it("runs several trains on long real railway ways", () => {
    const trains = makeTrains(net);
    expect(trains.length).toBeGreaterThanOrEqual(3);
    expect(trains.every((t) => t.path.length >= TRAIN.MIN_LINE_LENGTH)).toBe(true);
    const train = trains[0]!;
    const before = train.s;
    stepTrains(trains, 2);
    expect(train.s).toBeCloseTo(before + train.speed * 2);
    const pose = sampleTrain(train.path, train.s)!;
    expect(pose).not.toBeNull();
    expect(Number.isFinite(pose.x + pose.y + pose.z + pose.yaw)).toBe(true);
    expect(sampleTrain(train.path, -1)).toBeNull();
  });

  it("uses the same protected corridor width as the visible safety fence", () => {
    expect(RAILWAY.FENCE_OFFSET).toBeCloseTo(RAILWAY.HALF_WIDTH - 0.05);
  });

  it("keeps motorway traffic substantially denser than town traffic", () => {
    expect(TRAFFIC.FAST_SPACING).toBe(120);
    expect(TRAFFIC.TOWN_SPACING / TRAFFIC.FAST_SPACING).toBeGreaterThan(3);
  });
});
