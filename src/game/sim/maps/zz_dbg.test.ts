import { it } from "vitest";
import { santCugatNetwork, santCugatMap } from "./index";
import { santCugatExam } from "./examRoute";
it("dbg", () => {
  const net = santCugatNetwork(); const plan = santCugatExam(net)!; const map = santCugatMap();
  const L = plan.legs[plan.legs.length - 1]!; const e = net.edges[plan.edges[plan.edges.length - 1]!]!;
  console.log("DBG target", L.target, "edge", e.road.name, e.len, "pathlen", L.path.length, "first", L.path[0], "last", L.path[L.path.length-1]);
  console.log("DBG prevleg target", plan.legs[plan.legs.length-2]!.target, plan.legs[plan.legs.length-2]!.text);
  console.log("DBG gap at target", map.kerbGap!(L.target.x, L.target.z, Math.atan2(L.path[L.path.length-1]!.x-L.path[0]!.x, L.path[L.path.length-1]!.z-L.path[0]!.z)));
});
