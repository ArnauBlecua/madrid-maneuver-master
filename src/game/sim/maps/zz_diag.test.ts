import { it } from "vitest";
import { santCugatNetwork } from "./index";
import { revisits, hasUTurn } from "./examRoute";
import { mulberry32 } from "../world";
it("diag", () => {
  const net = santCugatNetwork();
  const rng = mulberry32(5);
  const usable = (e: any) => net.scc.has(e.from) && net.scc.has(e.to) && !e.road.roundabout;
  const all = net.edges.filter((e) => usable(e) && e.len > 25);
  const c: Record<string, number> = {};
  for (let k = 0; k < 200; k++) {
    const g = all[Math.floor(rng() * all.length)]!.id;
    const mid = net.routeBack(net.startEdge, g);
    if (!mid) { c.noroute = (c.noroute ?? 0) + 1; continue; }
    const edges = [net.startEdge, ...mid, g];
    const pts: any[] = []; for (const id of edges) pts.push(...net.edges[id]!.pts);
    const r = revisits(pts), u = hasUTurn(net, pts);
    const key = `${r ? "R" : ""}${u ? "U" : ""}` || "ok"; c[key] = (c[key] ?? 0) + 1;
  }
  console.log(c);
});
