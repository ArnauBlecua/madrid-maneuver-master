import { it } from "vitest";
import { santCugatNetwork } from "./index";
import { santCugatExam } from "./examRoute";
it("stats", () => {
  const t0 = performance.now(); const n = santCugatNetwork(); const t1 = performance.now();
  const loops = n.buildLoops(); const t2 = performance.now();
  console.log("S build", (t1-t0)|0, "loops", (t2-t1)|0, "scc", n.scc.size, "edges", n.edges.length, "lines", n.stopLines.length);
  const mw = loops.map(l => l.pts.filter(p => n.roadAt(p.x,p.z)?.kind.startsWith("motorway")).length);
  console.log("S loops", loops.map(l=>l.length|0).join(","), "motorway pts", mw.join(","));
  const p = santCugatExam(n); console.log("S exam", (performance.now()-t2)|0, JSON.stringify(p?.features));
  p?.legs.forEach(l => console.log("S leg", l.text.slice(0, 110)));
});
