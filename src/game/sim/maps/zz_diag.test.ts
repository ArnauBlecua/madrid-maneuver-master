import { it } from "vitest";
import { santCugatNetwork } from "./index";
import { routeAvoiding, revisits, hasUTurn } from "./examRoute";
it("diag", () => {
  const net = santCugatNetwork();
  const se = net.edges[net.startEdge]!;
  console.log("start", se.road.name, se.from, se.to, net.scc.has(se.from), net.scc.has(se.to), net.outEdges[se.to]!.length, "scc", net.scc.size, "nodes", net.nodes.length);
  const names = ["Avinguda de Rius i Taulet","Avinguda de Cerdanyola","Passeig de Francesc Macià"];
  for (const n of names) {
    const es = net.edges.filter(e => e.road.name === n && net.scc.has(e.from) && net.scc.has(e.to));
    let ok = 0, rv = 0, u = 0;
    for (const e of es) { const r = routeAvoiding(net, net.startEdge, e.id, new Set([net.startEdge])); if (r) { ok++; const pts:any[]=[]; for (const id of [net.startEdge,...r,e.id]) pts.push(...net.edges[id]!.pts); if (revisits(pts)) rv++; if (hasUTurn(net, pts)) u++; } }
    console.log(n, es.length, "routes", ok, "rev", rv, "u", u);
  }
});
