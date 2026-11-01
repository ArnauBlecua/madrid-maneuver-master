// Results map: the street map with the path driven and every fault as a numbered marker.
// Clicking a marker (or a fault in the list) selects it; drag to move, wheel / buttons to zoom.
import { useCallback, useEffect, useRef } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
import type { ExamResult } from "../sim/game";
import { getMap } from "../sim/maps";
import type { Severity } from "../sim/rules-config";
import { drawCircuit, drawNetwork, tokens, type MapView } from "./BigMap";

const MIN_S = 0.05;
const MAX_S = 8;

export function ResultsMap({ result, selected, onSelect }: { result: ExamResult; selected: number | null; onSelect: (id: number | null) => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const net = getMap(result.mapId).network ?? null;
  const view = useRef<MapView | null>(null);
  const drag = useRef<{ x: number; y: number; moved: number } | null>(null);
  const markers = useRef<{ id: number; x: number; y: number }[]>([]);

  const fit = useCallback((): MapView => {
    const el = wrap.current;
    const w = el?.clientWidth ?? 800;
    const h = el?.clientHeight ?? 420;
    const pts = [...result.trail, ...result.violations.map((v) => ({ x: v.x, z: v.z }))];
    if (result.parking) pts.push({ x: result.parking.spot.x, z: result.parking.spot.z });
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of pts) {
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      z0 = Math.min(z0, p.z);
      z1 = Math.max(z1, p.z);
    }
    if (!pts.length) return { cx: 0, cz: 0, s: 1 };
    const minExt = result.parking ? 50 : 160;
    const ew = Math.max(minExt, x1 - x0) * 1.2;
    const eh = Math.max(minExt, z1 - z0) * 1.2;
    return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, s: Math.max(MIN_S, Math.min(MAX_S, Math.min(w / ew, h / eh))) };
  }, [result]);

  const draw = useCallback(() => {
    const el = wrap.current;
    const cv = canvas.current;
    if (!el || !cv) return;
    const v = (view.current ??= fit());
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = el.clientWidth, H = el.clientHeight;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    const g = cv.getContext("2d");
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const T = tokens(el);
    const css = getComputedStyle(el);
    const sevColor: Record<Severity, string> = {
      leve: T.warning,
      deficiente: css.getPropertyValue("--sev-deficiente").trim() || T.warning,
      eliminatoria: T.destructive,
    };
    const toS = (x: number, z: number) => [(x - v.cx) * v.s + W / 2, (z - v.cz) * v.s + H / 2] as const;
    const x0 = v.cx - W / 2 / v.s - 20, x1 = v.cx + W / 2 / v.s + 20;
    const z0 = v.cz - H / 2 / v.s - 20, z1 = v.cz + H / 2 / v.s + 20;
    const visible = (ax: number, az: number, bx: number, bz: number) => !(Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(az, bz) < z0 || Math.min(az, bz) > z1);
    g.fillStyle = T.land;
    g.fillRect(0, 0, W, H);
    g.lineCap = "round";
    g.lineJoin = "round";
    if (net) drawNetwork(g, net, T, v, toS, visible);
    else drawCircuit(g, T, v, toS);

    // parking slot
    const pk = result.parking;
    if (pk) {
      const { x, z, yaw, halfLen, halfWid } = pk.spot;
      const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw);
      g.strokeStyle = T.primary;
      g.lineWidth = 2.5;
      g.setLineDash([6, 4]);
      g.beginPath();
      [[1, 1], [1, -1], [-1, -1], [-1, 1]].forEach(([a, c], i) => {
        const [sx, sy] = toS(x + fx * halfLen * a! + rx * halfWid * c!, z + fz * halfLen * a! + rz * halfWid * c!);
        if (i === 0) g.moveTo(sx, sy);
        else g.lineTo(sx, sy);
      });
      g.closePath();
      g.stroke();
      g.setLineDash([]);
    }

    // path driven
    if (result.trail.length > 1) {
      g.strokeStyle = T.bg;
      g.lineWidth = 6;
      g.globalAlpha = 0.35;
      g.beginPath();
      result.trail.forEach((p, i) => {
        const [sx, sy] = toS(p.x, p.z);
        if (i === 0) g.moveTo(sx, sy);
        else g.lineTo(sx, sy);
      });
      g.stroke();
      g.globalAlpha = 1;
      g.strokeStyle = T.primary;
      g.lineWidth = 3.5;
      g.stroke();
      const [sx, sy] = toS(result.trail[0]!.x, result.trail[0]!.z);
      const last = result.trail[result.trail.length - 1]!;
      const [ex, ey] = toS(last.x, last.z);
      g.font = "700 12px Barlow, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      for (const [px, py, label] of [[sx, sy, "Salida"], [ex, ey, "Final"]] as const) {
        g.fillStyle = T.bg;
        g.beginPath();
        g.arc(px, py, 6, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = T.primary;
        g.beginPath();
        g.arc(px, py, 4, 0, Math.PI * 2);
        g.fill();
        g.lineWidth = 3;
        g.strokeStyle = T.road;
        g.strokeText(label, px, py - 13);
        g.fillStyle = T.label;
        g.fillText(label, px, py - 13);
      }
    }

    // faults
    const ms: { id: number; x: number; y: number }[] = [];
    g.font = "800 12px Barlow, sans-serif";
    result.violations.forEach((f, i) => {
      const [px, py] = toS(f.x, f.z);
      ms.push({ id: f.id, x: px, y: py });
      const sel = f.id === selected;
      const r = sel ? 15 : 11;
      if (sel) {
        g.fillStyle = sevColor[f.severity];
        g.globalAlpha = 0.3;
        g.beginPath();
        g.arc(px, py, r + 9, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 1;
      }
      g.fillStyle = sevColor[f.severity];
      g.strokeStyle = T.bg;
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(px, py, r, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = T.bg;
      g.fillText(String(i + 1), px, py + 0.5);
    });
    markers.current = ms;
  }, [fit, net, result, selected]);

  // centre on the selected fault
  useEffect(() => {
    const f = result.violations.find((v) => v.id === selected);
    if (f && view.current) view.current = { cx: f.x, cz: f.z, s: Math.max(view.current.s, result.parking ? 4 : 1.6) };
    draw();
  }, [selected, result, draw]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => draw());
    ro.observe(el);
    return () => ro.disconnect();
  }, [draw]);

  const zoom = (f: number, px?: number, py?: number) => {
    const el = wrap.current;
    const v = view.current;
    if (!el || !v) return;
    const w = el.clientWidth, h = el.clientHeight;
    const ax = px ?? w / 2, ay = py ?? h / 2;
    const wx = v.cx + (ax - w / 2) / v.s;
    const wz = v.cz + (ay - h / 2) / v.s;
    const s = Math.max(MIN_S, Math.min(MAX_S, v.s * f));
    view.current = { s, cx: wx - (ax - w / 2) / s, cz: wz - (ay - h / 2) / s };
    draw();
  };

  return (
    <div className="hud-panel relative overflow-hidden p-0">
      <div
        ref={wrap}
        className="relative h-[420px] w-full cursor-grab touch-none"
        onWheel={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          zoom(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX - r.left, e.clientY - r.top);
        }}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, moved: 0 };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          const v = view.current;
          if (!d || !v) return;
          d.moved += Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y);
          view.current = { ...v, cx: v.cx - (e.clientX - d.x) / v.s, cz: v.cz - (e.clientY - d.y) / v.s };
          d.x = e.clientX;
          d.y = e.clientY;
          draw();
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (!d || d.moved > 6) return;
          const r = e.currentTarget.getBoundingClientRect();
          const px = e.clientX - r.left, py = e.clientY - r.top;
          const hit = markers.current.find((m) => Math.hypot(m.x - px, m.y - py) < 16);
          onSelect(hit ? hit.id : null);
        }}
      >
        <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-label="Mapa del recorrido con los fallos marcados" />
      </div>
      <div className="absolute right-3 top-3 flex gap-2">
        <button className="btn btn-ghost bg-background/80 px-2.5 py-1.5" onClick={() => zoom(1.4)} aria-label="Acercar">
          <Plus className="h-4 w-4" />
        </button>
        <button className="btn btn-ghost bg-background/80 px-2.5 py-1.5" onClick={() => zoom(1 / 1.4)} aria-label="Alejar">
          <Minus className="h-4 w-4" />
        </button>
        <button
          className="btn btn-ghost bg-background/80 px-2.5 py-1.5 text-sm"
          onClick={() => {
            view.current = fit();
            onSelect(null);
            draw();
          }}
        >
          <Maximize2 className="h-4 w-4" /> Ver todo
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border px-4 py-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="inline-block h-1 w-5 rounded bg-primary" /> Tu recorrido</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-full bg-warning" /> Leve</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-full bg-[var(--sev-deficiente)]" /> Deficiente</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-full bg-destructive" /> Eliminatoria</span>
        <span>Pulsa un número para ver el fallo</span>
        {net && <span className="ml-auto">© colaboradores de OpenStreetMap (ODbL)</span>}
      </div>
    </div>
  );
}
