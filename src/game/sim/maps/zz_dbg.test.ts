import { it } from "vitest";
import { santCugatNetwork } from "./index";
import { routePoints, santCugatExam } from "./examRoute";
it("dbg", () => {
  const net = santCugatNetwork(); const plan = santCugatExam(net)!;
  const pts = routePoints(net, plan.edges);
  let worst = 99, wp: any = null;
  for (const p of pts) for (const R of [1.2,1.6,2.0]) { if (net.pushOut(p.x, p.z, R)) { if (R < worst) { worst = R; wp = p; } } }
  console.log("closest building", worst, JSON.stringify(wp));
  const near = pts.filter(p => net.pushOut(p.x,p.z,2.0)).map(p => `${p.x.toFixed(0)},${p.z.toFixed(0)}:${net.roadAt(p.x,p.z)?.name}`);
  console.log("within2", near.join(" "));
});
