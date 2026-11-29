import { describe, expect, it } from "vitest";
import { getControls, saveControls, resetControls, onControls } from "./controlsStore";
import { buildKeyMap, DEFAULT_KEYBOARD } from "../input/controls";

describe("Controls Store and Keyboard Mapping", () => {
  it("loads default controls and builds key mapping correctly", () => {
    const controls = getControls();
    expect(controls).toBeDefined();
    expect(controls.keyboard).toBeDefined();

    const keyMap = buildKeyMap(controls);
    expect(keyMap.get(DEFAULT_KEYBOARD.throttle)).toBe("throttle");
    expect(keyMap.get(DEFAULT_KEYBOARD.brake)).toBe("brake");
    expect(keyMap.get(DEFAULT_KEYBOARD.steerLeft)).toBe("left");
    expect(keyMap.get(DEFAULT_KEYBOARD.steerRight)).toBe("right");
  });

  it("persists updated controls and notifies listeners", () => {
    let notified = false;
    const unsub = onControls(() => {
      notified = true;
    });

    const updated = {
      ...getControls(),
      steering: {
        keyboardSpeed: 4.5,
        returnSpeed: 7.2,
      },
    };

    saveControls(updated);
    expect(getControls().steering.keyboardSpeed).toBe(4.5);
    expect(notified).toBe(true);

    // Reset controls
    resetControls();
    expect(getControls().steering.keyboardSpeed).toBe(3.2);

    unsub();
  });
});
