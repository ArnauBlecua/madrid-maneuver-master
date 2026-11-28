import { createRef } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { PerfTelemetryBadge, updatePerfMetrics } from "./PerfTelemetry";

afterEach(cleanup);

describe("PerfTelemetryBadge", () => {
  it("renders live FPS and latency telemetry indicator", () => {
    updatePerfMetrics({ fps: 60, frameTimeMs: 16.6, drawCalls: 45 });
    const { getByText } = render(<PerfTelemetryBadge />);

    expect(getByText("60")).toBeInTheDocument();
    expect(getByText("FPS")).toBeInTheDocument();
    expect(getByText("16.6ms")).toBeInTheDocument();
    expect(getByText("45")).toBeInTheDocument();
  });

  it("updates dynamically when metrics change", () => {
    const { getByText, rerender } = render(<PerfTelemetryBadge />);
    updatePerfMetrics({ fps: 42, frameTimeMs: 23.8 });
    rerender(<PerfTelemetryBadge />);

    expect(getByText("42")).toBeInTheDocument();
    expect(getByText("23.8ms")).toBeInTheDocument();
  });
});
