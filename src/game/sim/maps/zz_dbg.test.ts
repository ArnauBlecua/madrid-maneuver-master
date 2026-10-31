import { it } from "vitest";
import { santCugatNetwork } from "./index";
import { santCugatExam, routePoints } from "./examRoute";
it("dbg", () => {
  const net = santCugatNetwork(); const plan = santCugatExam(net)!;
  const pts = routePoints(net, plan.edges);
  const tail = pts.slice(-40).map(p => `${p.x.toFixed(1)},${p.z.toFixed(1)}`).join(" ");
  console.log("DBG", tail);
});
