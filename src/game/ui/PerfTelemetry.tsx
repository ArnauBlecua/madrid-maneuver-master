import { useState, useEffect } from "react";
import { type LucideIcon, Gauge, Activity, Cpu, Zap, Layers } from "lucide-react";

export interface PerfMetrics {
  fps: number;
  frameTimeMs: number;
  drawCalls: number;
  triangles: number;
  memoryMb?: number;
}

let currentMetrics: PerfMetrics = {
  fps: 60,
  frameTimeMs: 16.6,
  drawCalls: 0,
  triangles: 0,
};

const listeners = new Set<(m: PerfMetrics) => void>();

export function updatePerfMetrics(metrics: Partial<PerfMetrics>) {
  currentMetrics = { ...currentMetrics, ...metrics };
  listeners.forEach((l) => l(currentMetrics));
}

export function usePerfMetrics(): PerfMetrics {
  const [metrics, setMetrics] = useState<PerfMetrics>(currentMetrics);

  useEffect(() => {
    listeners.add(setMetrics);
    return () => {
      listeners.delete(setMetrics);
    };
  }, []);

  return metrics;
}

export function PerfTelemetryBadge({ className }: { className?: string }) {
  const { fps, frameTimeMs, drawCalls } = usePerfMetrics();

  const fpsColor =
    fps >= 55 ? "text-emerald-400" : fps >= 30 ? "text-amber-400" : "text-rose-500";

  return (
    <div
      className={`hud-panel flex items-center gap-3 px-3 py-1 font-mono text-[11px] font-semibold text-foreground/90 select-none shadow-md ${className ?? ""}`}
      title="Telemetría de rendimiento y renderizado en tiempo real"
    >
      <div className="flex items-center gap-1.5">
        <Activity className="h-3.5 w-3.5 text-primary animate-pulse" />
        <span className={`font-bold tabular-nums ${fpsColor}`}>{fps}</span>
        <span className="text-[9px] uppercase tracking-wider text-muted-foreground">FPS</span>
      </div>
      <div className="h-3 w-px bg-border/60" />
      <div className="flex items-center gap-1">
        <span className="text-muted-foreground">Lat:</span>
        <span className="tabular-nums font-mono text-sky-400">{frameTimeMs.toFixed(1)}ms</span>
      </div>
      {drawCalls > 0 && (
        <>
          <div className="h-3 w-px bg-border/60" />
          <div className="flex items-center gap-1">
            <span className="text-muted-foreground">Calls:</span>
            <span className="tabular-nums text-foreground/80">{drawCalls}</span>
          </div>
        </>
      )}
    </div>
  );
}
