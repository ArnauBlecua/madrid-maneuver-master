import { describe, expect, it } from "vitest";
import { QUALITY_PRESETS, sanitizeQuality } from "./graphics";

describe("graphics quality", () => {
  it("unknown saved values fall back to media", () => {
    expect(sanitizeQuality("ultra")).toBe("media");
    expect(sanitizeQuality(undefined)).toBe("media");
    expect(sanitizeQuality("baja")).toBe("baja");
  });
  it("baja turns off shadows and effects, alta turns everything on", () => {
    expect(QUALITY_PRESETS.baja.shadows).toBe(false);
    expect(QUALITY_PRESETS.baja.ambientOcclusion).toBe(false);
    expect(QUALITY_PRESETS.media.ambientOcclusion).toBe(true);
    expect(QUALITY_PRESETS.alta.softShadows).toBe(true);
    expect(QUALITY_PRESETS.alta.viewDistance).toBeGreaterThan(QUALITY_PRESETS.baja.viewDistance);
  });
});
