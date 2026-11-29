import { describe, expect, it } from "vitest";
import { Game } from "../sim/game";
import { circuitMap } from "../sim/maps";

describe("Exam and Driving Simulation Mechanics", () => {
  it("initializes in menu mode and switches to exam with clean state", () => {
    const game = new Game();
    expect(game.mode).toBe("menu");
    expect(game.paused).toBe(false);
    expect(game.finished).toBe(false);

    game.start("exam");
    expect(game.mode).toBe("exam");
    expect(game.finished).toBe(false);
    expect(game.faults).toEqual([]);
    expect(game.speedKmh).toBe(0);
  });

  it("handles transmission shifting for manual and automatic vehicles", () => {
    const game = new Game();
    game.transmission = "manual";
    game.start("practice");

    // Gear shifting
    game.shift(1);
    expect(game.pt.gear).toBe(1);

    game.shift(2);
    expect(game.pt.gear).toBe(2);

    game.shift(0);
    expect(game.pt.gear).toBe(0);

    // Automatic selector
    game.transmission = "automatic";
    game.start("practice");
    game.select("D");
    expect(game.pt.gear).toBe(1); // In automatic D mode, initial forward gear is 1
  });

  it("toggles indicators, headlights and hazards correctly", () => {
    const game = new Game();
    game.start("practice");

    expect(game.indicator).toBe("none");
    game.toggleIndicator("left");
    expect(game.indicator).toBe("left");

    game.toggleIndicator("left");
    expect(game.indicator).toBe("none");

    game.toggleIndicator("right");
    expect(game.indicator).toBe("right");

    expect(game.headlights).toBe(false);
    game.toggleHeadlights();
    expect(game.headlights).toBe(true);

    expect(game.hazard).toBe(false);
    game.toggleHazard();
    expect(game.hazard).toBe(true);
  });

  it("supports camera switching among interior and exterior modes", () => {
    const game = new Game();
    expect(game.cameraMode).toBe("third");
    game.toggleCamera();
    expect(game.cameraMode).toBe("first");
    game.toggleCamera();
    expect(game.cameraMode).toBe("third");
  });

  it("provides telemetry and location lookup across the road circuit", () => {
    const map = circuitMap();
    expect(map.locationName(0, 0)).toBeTruthy();
    expect(map.speedLimitAt(0, 0)).toBeGreaterThan(0);
    expect(map.surfaceAt(0, 0)).toBeTruthy();
  });
});
