// Full-screen street map: the whole driving area, where the player is, traffic and the exam route.
// Opened by clicking the minimap; the drive is paused while it is open. Drag to move, wheel / buttons to zoom.
import { useCallback, useMemo, useEffect, useRef, useState } from "react";
import { Crosshair, Maximize2, Minus, Plus, Search, Store, X } from "lucide-react";
import { shopList } from "../scene/Shops";
import type { Game } from "../sim/game";
import { EXT, ROADS, RW, R_IN, R_OUT } from "../sim/world";
import type { RoadNetwork } from "../sim/maps/network";

interface View {
  cx: number;
  cz: number;
  s: number; // pixels per metre
}

const MIN_S = 0.08;
const MAX_S = 6;

export function tokens(el: HTMLElement) {
  const css = getComputedStyle(el);
  const v = (n: string, f: string) => css.getPropertyValue(n).trim() || f;
  return {
    land: v("--map-land", "#eeeae0"),
    building: v("--map-building", "#d8cdbd"),
    park: v("--map-park", "#bfe0b0"),
    road: v("--map-road", "#ffffff"),
    casing: v("--map-casing", "#a9adb4"),
    major: v("--map-major", "#f6e3a0"),
    motorway: v("--map-motorway", "#f0a860"),
    rail: v("--map-rail", "#555"),
    label: v("--map-label", "#333"),
    primary: v("--primary", "#3c3"),
    fg: v("--foreground", "#fff"),
    bg: v("--background", "#123"),
    destructive: v("--destructive", "#e33"),
    warning: v("--warning", "#eb3"),
    lot: v("--map-lot", "#d6d6d6"),
  };
}

function roadClass(kind: string) {
  if (kind.startsWith("motorway") || kind.startsWith("trunk")) return 0;
  if (kind.startsWith("primary") || kind.startsWith("secondary") || kind.startsWith("tertiary")) return 1;
  return 2;
}

export function BigMap({ game, onClose }: { game: Game; onClose: () => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const net = game.map.network ?? null;
  const fitAll = useCallback((): View => {
    const el = wrap.current;
    const w = el?.clientWidth ?? 1200;
    const h = el?.clientHeight ?? 800;
    if (net) {
      const b = net.raw.bounds;
      return { cx: (b.x0 + b.x1) / 2, cz: (b.z0 + b.z1) / 2, s: Math.min(w / (b.x1 - b.x0), h / (b.z1 - b.z0)) * 0.95 };
    }
    return { cx: 0, cz: 0, s: (Math.min(w, h) / 340) * 0.95 };
  }, [net]);
  const shops = useMemo(() => (net ? shopList(net) : []), [net]);
  const [showShops, setShowShops] = useState(true);
  const shopsOn = useRef(true);
  shopsOn.current = showShops && shops.length > 0;
  const [query, setQuery] = useState("");
  const [sel, setSel] = useState<number | null>(null);
  const selRef = useRef<number | null>(null);
  selRef.current = sel;
  const down = useRef<{ x: number; y: number } | null>(null);
  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out: number[] = [];
    shops.forEach((p, i) => { if (!q || p[4].toLowerCase().includes(q) || p[5].toLowerCase().includes(q)) out.push(i); });
    return out.sort((a, b) => shops[a]![4].localeCompare(shops[b]![4], "es"));
  }, [shops, query]);
  const view = useRef<View>({ cx: game.car.x, cz: game.car.z, s: 1.4 });
  const [, setTick] = useState(0);
  const staticLayer = useRef<{ key: string; cv: HTMLCanvasElement } | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);

  // pause the drive while the map is open
  useEffect(() => {
    const was = game.paused;
    game.paused = true;
    view.current = { cx: game.car.x, cz: game.car.z, s: net ? 1.2 : fitAll().s };
    return () => {
      game.paused = was;
    };
  }, [game, net, fitAll]);

  const zoom = useCallback((f: number, px?: number, py?: number) => {
    const el = wrap.current;
    if (!el) return;
    const v = view.current;
    const w = el.clientWidth, h = el.clientHeight;
    const ax = px ?? w / 2, ay = py ?? h / 2;
    const wx = v.cx + (ax - w / 2) / v.s;
    const wz = v.cz + (ay - h / 2) / v.s;
    const s = Math.max(MIN_S, Math.min(MAX_S, v.s * f));
    view.current = { s, cx: wx - (ax - w / 2) / s, cz: wz - (ay - h / 2) / s };
    setTick((t) => t + 1);
  }, []);

  // keys: Esc / M close, + / - zoom; nothing reaches the driving controls while the map is open
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (e.type !== "keydown") return;
      if (e.code === "Escape" || e.code === "KeyM") onClose();
      else if (e.key === "+" || e.code === "NumpadAdd" || e.code === "Equal") zoom(1.4);
      else if (e.key === "-" || e.code === "NumpadSubtract" || e.code === "Minus") zoom(1 / 1.4);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
    };
  }, [onClose, zoom]);

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const el = wrap.current;
      const cv = canvas.current;
      if (!el || !cv) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = el.clientWidth, H = el.clientHeight;
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
        cv.width = Math.round(W * dpr);
        cv.height = Math.round(H * dpr);
      }
      const g = cv.getContext("2d");
      if (!g) return;
      const v = view.current;
      const T = tokens(el);
      const toS = (x: number, z: number) => [(x - v.cx) * v.s + W / 2, (z - v.cz) * v.s + H / 2] as const;
      const x0 = v.cx - W / 2 / v.s - 20, x1 = v.cx + W / 2 / v.s + 20;
      const z0 = v.cz - H / 2 / v.s - 20, z1 = v.cz + H / 2 / v.s + 20;
      const visible = (ax: number, az: number, bx: number, bz: number) => !(Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(az, bz) < z0 || Math.min(az, bz) > z1);

      // ---- static layer (redrawn only when the view changes) ----
      const key = `${W}x${H}@${dpr}:${v.cx.toFixed(2)},${v.cz.toFixed(2)},${v.s.toFixed(4)}`;
      if (!staticLayer.current || staticLayer.current.key !== key) {
        const sc = staticLayer.current?.cv ?? document.createElement("canvas");
        sc.width = cv.width;
        sc.height = cv.height;
        const s = sc.getContext("2d")!;
        s.setTransform(dpr, 0, 0, dpr, 0, 0);
        s.fillStyle = T.land;
        s.fillRect(0, 0, W, H);
        s.lineCap = "round";
        s.lineJoin = "round";
        if (net) drawNetwork(s, net, T, v, toS, visible);
        else drawCircuit(s, T, v, toS);
        staticLayer.current = { key, cv: sc };
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(staticLayer.current.cv, 0, 0);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);

      // ---- exam route still to drive ----
      const legs = game.mode === "exam" ? game.route.slice(game.legIndex) : [];
      if (legs.length) {
        g.strokeStyle = T.primary;
        g.lineWidth = Math.max(3, 4 * Math.min(1.5, v.s));
        g.globalAlpha = 0.85;
        g.beginPath();
        let first = true;
        for (const leg of legs)
          for (const p of leg.path) {
            const [sx, sy] = toS(p.x, p.z);
            if (first) g.moveTo(sx, sy);
            else g.lineTo(sx, sy);
            first = false;
          }
        g.stroke();
        g.globalAlpha = 1;
        const tg = legs[0]!.target;
        const [tx, ty] = toS(tg.x, tg.z);
        g.fillStyle = T.primary;
        g.beginPath();
        g.arc(tx, ty, 7, 0, Math.PI * 2);
        g.fill();
      }

      // ---- traffic ----
      g.fillStyle = T.label;
      for (const a of game.ai) {
        const [sx, sy] = toS(a.x, a.z);
        if (sx < -10 || sy < -10 || sx > W + 10 || sy > H + 10) continue;
        const r = a.kind === "bus" ? 3.5 : a.kind === "moto" ? 1.6 : 2.4;
        g.globalAlpha = Math.abs(a.y) > 3 ? 0.4 : 0.85;
        g.fillRect(sx - r, sy - r, r * 2, r * 2);
      }
      g.globalAlpha = 1;

      // ---- shops ----
      if (shopsOn.current) {
        const r = v.s > 1.5 ? 3 : 2;
        g.fillStyle = T.primary;
        for (const p of shops) {
          const [sx, sy] = toS(p[0], p[1]);
          if (sx < -5 || sy < -5 || sx > W + 5 || sy > H + 5) continue;
          g.beginPath();
          g.arc(sx, sy, r, 0, Math.PI * 2);
          g.fill();
        }
        const si = selRef.current;
        const sp = si !== null ? shops[si] : undefined;
        if (sp) {
          const [sx, sy] = toS(sp[0], sp[1]);
          g.strokeStyle = T.primary;
          g.lineWidth = 3;
          g.beginPath();
          g.arc(sx, sy, 9, 0, Math.PI * 2);
          g.stroke();
          g.font = "700 14px Barlow, sans-serif";
          g.textAlign = "center";
          g.lineWidth = 4;
          g.strokeStyle = T.road;
          g.strokeText(sp[4], sx, sy - 15);
          g.fillStyle = T.primary;
          g.fillText(sp[4], sx, sy - 15);
        }
      }

      // ---- you are here ----
      const c = game.car;
      const [px, py] = toS(c.x, c.z);
      const pulse = 14 + Math.sin(performance.now() / 260) * 4;
      g.fillStyle = T.destructive;
      g.globalAlpha = 0.22;
      g.beginPath();
      g.arc(px, py, pulse + 6, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
      g.save();
      g.translate(px, py);
      g.rotate(-c.yaw);
      g.fillStyle = T.destructive;
      g.strokeStyle = T.road;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, 12);
      g.lineTo(8, -8);
      g.lineTo(0, -3);
      g.lineTo(-8, -8);
      g.closePath();
      g.fill();
      g.stroke();
      g.restore();
      g.font = "600 13px Barlow, sans-serif";
      g.textAlign = "center";
      g.lineWidth = 4;
      g.strokeStyle = T.road;
      g.strokeText("Estás aquí", px, py - 22);
      g.fillStyle = T.destructive;
      g.fillText("Estás aquí", px, py - 22);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [game, net, shops]);

  const selShop = sel !== null ? shops[sel] : undefined;
  const where = game.map.locationName(game.car.x, game.car.z, game.carY);
  const level = game.carY > 2 ? " · en un puente" : game.carY < -2 ? " · en un túnel o paso inferior" : "";
  return (
    <div className="pointer-events-auto absolute inset-0 z-30 flex flex-col bg-background/95">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div>
          <div className="font-display text-xs font-semibold uppercase tracking-[0.2em] text-primary">
            {game.map.id === "barcelona" ? "Mapa de Barcelona · Eixample y Gràcia" : game.map.id === "madrid" ? "Mapa de Madrid · Retiro y Salamanca" : net ? "Mapa de Sant Cugat del Vallès" : "Mapa del circuito"} · juego en pausa
          </div>
          <div className="font-display text-2xl font-bold">
            {where}
            <span className="text-base font-medium text-muted-foreground">{level}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button className="btn btn-ghost px-3 py-2" onClick={() => zoom(1.4)} aria-label="Acercar">
            <Plus className="h-5 w-5" />
          </button>
          <button className="btn btn-ghost px-3 py-2" onClick={() => zoom(1 / 1.4)} aria-label="Alejar">
            <Minus className="h-5 w-5" />
          </button>
          <button
            className="btn btn-ghost px-3 py-2"
            onClick={() => {
              view.current = { cx: game.car.x, cz: game.car.z, s: Math.max(view.current.s, 1.2) };
              setTick((t) => t + 1);
            }}
          >
            <Crosshair className="h-5 w-5" /> Centrar en mí
          </button>
          <button
            className="btn btn-ghost px-3 py-2"
            onClick={() => {
              view.current = fitAll();
              setTick((t) => t + 1);
            }}
          >
            <Maximize2 className="h-5 w-5" /> {game.map.id === "barcelona" || game.map.id === "madrid" ? "Toda la zona" : net ? "Todo Sant Cugat" : "Todo el circuito"}
          </button>
          {shops.length > 0 && (
            <button className={`btn px-3 py-2 ${showShops ? "btn-primary" : "btn-ghost"}`} onClick={() => setShowShops((v) => !v)} aria-pressed={showShops}>
              <Store className="h-5 w-5" /> Tiendas
            </button>
          )}
          <button className="btn btn-primary px-3 py-2" onClick={onClose} aria-label="Cerrar mapa">
            <X className="h-5 w-5" /> Volver <span className="kbd ml-1">Esc</span>
          </button>
        </div>
      </div>
      <div className="mx-4 mb-2 flex min-h-0 flex-1 gap-3">
      {shops.length > 0 && showShops && (
        <div className="flex w-64 shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-card">
          <label className="flex items-center gap-2 border-b border-border px-3 py-2">
            <Search className="h-4 w-4 text-muted-foreground" />
            <input
              className="w-full bg-transparent text-sm outline-none"
              placeholder={`Buscar entre ${shops.length} tiendas`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
            />
          </label>
          <div className="flex-1 overflow-y-auto">
            {found.slice(0, 200).map((i) => {
              const p = shops[i]!;
              return (
                <button key={i} className={`block w-full px-3 py-1.5 text-left text-sm hover:bg-muted ${sel === i ? "bg-muted" : ""}`}
                  onClick={() => { setSel(i); view.current = { cx: p[0], cz: p[1], s: Math.max(view.current.s, 2.5) }; setTick((t) => t + 1); }}>
                  <div className="truncate font-semibold">{p[4]}</div>
                  <div className="truncate text-xs text-muted-foreground">{catName(p[5])}</div>
                </button>
              );
            })}
            {found.length > 200 && <div className="px-3 py-2 text-xs text-muted-foreground">Escribe para ver más…</div>}
            {found.length === 0 && <div className="px-3 py-2 text-xs text-muted-foreground">Ninguna tienda con ese nombre.</div>}
          </div>
        </div>
      )}
      <div
        ref={wrap}
        className="relative flex-1 cursor-grab overflow-hidden rounded-xl border border-border"
        onWheel={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          zoom(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX - r.left, e.clientY - r.top);
        }}
        onPointerDown={(e) => {
          down.current = { x: e.clientX, y: e.clientY };
          drag.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.style.cursor = "grabbing";
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const v = view.current;
          view.current = { ...v, cx: v.cx - (e.clientX - drag.current.x) / v.s, cz: v.cz - (e.clientY - drag.current.y) / v.s };
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          drag.current = null;
          const d0 = down.current;
          down.current = null;
          if (d0 && shopsOn.current && Math.hypot(e.clientX - d0.x, e.clientY - d0.y) < 5) {
            const r = e.currentTarget.getBoundingClientRect();
            const v = view.current;
            const wx = v.cx + (e.clientX - r.left - r.width / 2) / v.s, wz = v.cz + (e.clientY - r.top - r.height / 2) / v.s;
            let best = -1, bd = 12 / v.s;
            shops.forEach((p, i) => { const d = Math.hypot(p[0] - wx, p[1] - wz); if (d < bd) { bd = d; best = i; } });
            setSel(best >= 0 ? best : null);
          }
          e.currentTarget.style.cursor = "";
        }}
      >
        <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-label="Mapa grande con tu posición" />
        {selShop && (
          <div className="absolute bottom-3 left-3 max-w-xs rounded-lg border border-border bg-card p-3 shadow-lg" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
            <div className="font-display text-lg font-bold leading-tight">{selShop[4]}</div>
            <div className="text-xs text-muted-foreground">{catName(selShop[5])} · {game.map.locationName(selShop[0], selShop[1])}</div>
            <div className="mt-2 flex gap-2">
              <button className="btn btn-primary px-3 py-1.5 text-sm" disabled={game.mode === "exam"} onClick={() => { if (game.teleportNear(selShop[0], selShop[1])) onClose(); }}>
                Ir aquí
              </button>
              <button className="btn btn-ghost px-3 py-1.5 text-sm" onClick={() => setSel(null)}>Cerrar</button>
            </div>
            {game.mode === "exam" && <div className="mt-1 text-xs text-muted-foreground">En el examen no puedes saltar a otro sitio.</div>}
          </div>
        )}
      </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-4 pb-3 text-xs text-muted-foreground">
        <span>Arrastra para moverte · rueda o + / − para acercar</span>
        {net && <span>Líneas discontinuas: túneles · bordes oscuros: puentes · trazo gris: vías del tren</span>}
        {game.mode === "exam" && <span className="text-primary">Verde: recorrido que queda del examen</span>}
        {net && <span className="ml-auto">© colaboradores de OpenStreetMap (ODbL)</span>}
      </div>
    </div>
  );
}

export type Tok = ReturnType<typeof tokens>;
export type ToS = (x: number, z: number) => readonly [number, number];
export type MapView = View;

export function drawNetwork(s: CanvasRenderingContext2D, net: RoadNetwork, T: Tok, v: View, toS: ToS, visible: (ax: number, az: number, bx: number, bz: number) => boolean) {
  // parks
  s.fillStyle = T.park;
  s.beginPath();
  for (const poly of net.raw.parks) {
    for (let i = 0; i < poly.length; i += 2) {
      const [x, y] = toS(poly[i]!, poly[i + 1]!);
      if (i === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    }
    s.closePath();
  }
  s.fill();
  // open-air car parks
  s.fillStyle = T.lot;
  s.beginPath();
  for (const lot of net.carParks) {
    if (!visible(lot.x0, lot.z0, lot.x1, lot.z1)) continue;
    lot.pts.forEach((p, i) => {
      const [x, y] = toS(p.x, p.z);
      if (i === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    });
    s.closePath();
  }
  s.fill();
  // buildings (only when zoomed in enough to read them)
  if (v.s > 0.35) {
    s.fillStyle = T.building;
    s.beginPath();
    for (const b of net.raw.buildings) {
      const p = b.p;
      if (!visible(p[0]!, p[1]!, p[0]!, p[1]!)) continue;
      for (let i = 0; i < p.length; i += 2) {
        const [x, y] = toS(p[i]!, p[i + 1]!);
        if (i === 0) s.moveTo(x, y);
        else s.lineTo(x, y);
      }
      s.closePath();
    }
    s.fill();
  }
  // railways
  s.strokeStyle = T.rail;
  s.lineWidth = Math.max(1.2, 1.6 * Math.min(2, v.s));
  for (const l of net.rails) {
    s.setLineDash(l.tunnel ? [4, 5] : []);
    s.globalAlpha = l.tunnel ? 0.45 : 0.8;
    s.beginPath();
    l.pts.forEach((p, i) => {
      const [x, y] = toS(p.x, p.z);
      if (i === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    });
    s.stroke();
  }
  s.setLineDash([]);
  s.globalAlpha = 1;
  // roads: tunnels (dashed, under), then casings, then fills by class; bridges get a dark casing on top
  const segs = net.segs.filter((sg) => visible(sg.ax, sg.az, sg.bx, sg.bz));
  const width = (hw: number) => Math.max(1.2, hw * 2 * v.s);
  const stroke = (list: typeof segs, color: string, extra: number, dash: number[] = []) => {
    s.strokeStyle = color;
    s.setLineDash(dash);
    // group by width for batching
    const byW = new Map<number, typeof segs>();
    for (const sg of list) {
      const w = Math.round((width(sg.road.hw) + extra) * 2) / 2;
      let a = byW.get(w);
      if (!a) byW.set(w, (a = []));
      a.push(sg);
    }
    for (const [w, a] of byW) {
      s.lineWidth = w;
      s.beginPath();
      for (const sg of a) {
        const [ax, ay] = toS(sg.ax, sg.az);
        const [bx, by] = toS(sg.bx, sg.bz);
        s.moveTo(ax, ay);
        s.lineTo(bx, by);
      }
      s.stroke();
    }
    s.setLineDash([]);
  };
  const tunnels = segs.filter((sg) => sg.road.tunnel);
  const ground = segs.filter((sg) => !sg.road.tunnel && !sg.road.bridge);
  const bridges = segs.filter((sg) => sg.road.bridge);
  const fills = [T.motorway, T.major, T.road];
  s.globalAlpha = 0.55;
  stroke(tunnels, T.casing, 0, [6, 5]);
  s.globalAlpha = 1;
  stroke(ground, T.casing, 2);
  for (const cls of [2, 1, 0]) stroke(ground.filter((sg) => roadClass(sg.road.kind) === cls), fills[cls]!, 0);
  stroke(bridges, T.label, 3.5);
  for (const cls of [2, 1, 0]) stroke(bridges.filter((sg) => roadClass(sg.road.kind) === cls), fills[cls]!, 0);
  // landmarks: named large buildings (e.g. Hospital General de Catalunya)
  if (v.s > 0.18) {
    s.font = "700 12px Barlow, sans-serif";
    s.textAlign = "center";
    s.textBaseline = "middle";
    for (const lm of landmarks(net)) {
      if (!visible(lm.x, lm.z, lm.x, lm.z)) continue;
      // zoomed out: only the big landmarks (hospital, large centres); zoomed in: every named building
      if (v.s < 0.6 && lm.area < 9000 && !/hospital/i.test(lm.name)) continue;
      if (v.s < 1.2 && lm.area < 2500) continue;
      const [x, y] = toS(lm.x, lm.z);
      s.lineWidth = 3.5;
      s.strokeStyle = T.road;
      s.strokeText(lm.name, x, y);
      s.fillStyle = T.label;
      s.fillText(lm.name, x, y);
    }
  }
  // street names along the longest visible piece of each street
  const minLen = 70 / v.s;
  if (v.s < 0.25) return;
  const best = new Map<string, (typeof segs)[number]>();
  for (const sg of segs) {
    const name = sg.road.name;
    if (!name || sg.len < minLen * 0.6) continue;
    if (roadClass(sg.road.kind) === 2 && v.s < 0.9) continue;
    const b = best.get(name);
    if (!b || sg.len > b.len) best.set(name, sg);
  }
  s.font = `600 ${v.s > 1.5 ? 13 : 11}px Barlow, sans-serif`;
  s.textAlign = "center";
  s.textBaseline = "middle";
  const taken: [number, number, number, number][] = [];
  for (const [name, sg] of best) {
    const [ax, ay] = toS(sg.ax, sg.az);
    const [bx, by] = toS(sg.bx, sg.bz);
    const mx = (ax + bx) / 2, my = (ay + by) / 2;
    const tw = s.measureText(name).width;
    if (tw > Math.hypot(bx - ax, by - ay) * 1.1) continue;
    const box: [number, number, number, number] = [mx - tw / 2, my - 8, mx + tw / 2, my + 8];
    if (taken.some((t) => !(box[2] < t[0] || box[0] > t[2] || box[3] < t[1] || box[1] > t[3]))) continue;
    taken.push(box);
    let ang = Math.atan2(by - ay, bx - ax);
    if (ang > Math.PI / 2) ang -= Math.PI;
    if (ang < -Math.PI / 2) ang += Math.PI;
    s.save();
    s.translate(mx, my);
    s.rotate(ang);
    s.lineWidth = 3;
    s.strokeStyle = T.road;
    s.strokeText(name, 0, 0);
    s.fillStyle = T.label;
    s.fillText(name, 0, 0);
    s.restore();
  }
}

const landmarkCache = new WeakMap<RoadNetwork, { name: string; x: number; z: number; area: number }[]>();
/** Named buildings big enough to label on the map (one label per name). */
function landmarks(net: RoadNetwork) {
  let list = landmarkCache.get(net);
  if (list) return list;
  const best = new Map<string, { name: string; x: number; z: number; area: number }>();
  for (const b of net.raw.buildings) {
    if (!b.n) continue;
    const p = b.p;
    let a = 0, cx = 0, cz = 0;
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length;
      a += p[i]! * p[j + 1]! - p[j]! * p[i + 1]!;
      cx += p[i]!;
      cz += p[i + 1]!;
    }
    const area = Math.abs(a) / 2;
    if (area < 900) continue;
    const prev = best.get(b.n);
    if (!prev || area > prev.area) best.set(b.n, { name: b.n, x: cx / (p.length / 2), z: cz / (p.length / 2), area });
  }
  list = [...best.values()];
  landmarkCache.set(net, list);
  return list;
}

export function drawCircuit(s: CanvasRenderingContext2D, T: Tok, v: View, toS: ToS) {
  s.strokeStyle = T.road;
  s.lineCap = "square";
  s.lineWidth = RW * 2 * v.s;
  for (const r of ROADS) {
    s.beginPath();
    if (r.axis === "v") {
      s.moveTo(...toS(r.c, -EXT));
      s.lineTo(...toS(r.c, EXT));
    } else {
      s.moveTo(...toS(-EXT, r.c));
      s.lineTo(...toS(EXT, r.c));
    }
    s.stroke();
  }
  const [cx, cy] = toS(0, 0);
  s.beginPath();
  s.arc(cx, cy, ((R_OUT + R_IN) / 2) * v.s, 0, Math.PI * 2);
  s.lineWidth = (R_OUT - R_IN) * v.s;
  s.stroke();
}

const CATS: Record<string, string> = {
  supermarket: "Supermercado", convenience: "Tienda de barrio", bakery: "Panadería", cafe: "Cafetería", bar: "Bar", pub: "Bar",
  restaurant: "Restaurante", fast_food: "Comida rápida", ice_cream: "Heladería", pharmacy: "Farmacia", bank: "Banco", fuel: "Gasolinera",
  hairdresser: "Peluquería", clothes: "Ropa", butcher: "Carnicería", optician: "Óptica", shop: "Tienda",
};
function catName(c: string) {
  return CATS[c] ?? "Tienda";
}
