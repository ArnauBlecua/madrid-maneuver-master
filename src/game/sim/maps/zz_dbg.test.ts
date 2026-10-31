import { it } from "vitest";
import { santCugatMap, santCugatNetwork } from "./index";
import { routePoints, santCugatExam } from "./examRoute";
it("dbg", () => {
  const net = santCugatNetwork(); const map = santCugatMap(); const plan = santCugatExam(net)!;
  const pts = routePoints(net, plan.edges);
  for (const p of pts) if (Math.hypot(p.x + 452, p.z - 138) < 25) console.log("pt", p.x.toFixed(1), p.z.toFixed(1), map.surfaceAt(p.x, p.z), JSON.stringify(net.pushOut(p.x, p.z, 1.2)), net.roadAt(p.x,p.z)?.name, net.roadAt(p.x,p.z)?.hw);
  for (const b of map.obstacles) if (Math.abs((b.x0+b.x1)/2 + 452) < 15 && Math.abs((b.z0+b.z1)/2 - 138) < 15) console.log("obst", JSON.stringify(b));
  for (const L of net.stopLines) if (Math.hypot(L.x+452, L.z-138) < 30) console.log("line", L.x.toFixed(1), L.z.toFixed(1), L.name, !!L.junction);
  for (const p of pts) if (Math.hypot(p.x + 282, p.z - 338) < 20) console.log("pt2", p.x.toFixed(1), p.z.toFixed(1), map.surfaceAt(p.x, p.z));
  for (let i=0;i<pts.length-3;i++){ const e=map.expectedDir(pts[i]!.x,pts[i]!.z); if(!e) continue; const dx=pts[i+1]!.x-pts[i]!.x,dz=pts[i+1]!.z-pts[i]!.z; if((dx*e.x+dz*e.z)/(Math.hypot(dx,dz)||1)<-0.5) console.log("wrong", pts[i]!.x.toFixed(1), pts[i]!.z.toFixed(1), net.roadAt(pts[i]!.x,pts[i]!.z)?.name);}
});
