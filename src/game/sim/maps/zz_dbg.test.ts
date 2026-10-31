import { it } from "vitest";
import { santCugatMap, santCugatNetwork } from "./index";
import { routePoints, santCugatExam } from "./examRoute";
it("dbg", () => {
  const net = santCugatNetwork(); const map = santCugatMap(); const plan = santCugatExam(net)!;
  const pts = routePoints(net, plan.edges);
  const out: string[] = [];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i]!, q = pts[i-1]!; const l = Math.hypot(p.x-q.x,p.z-q.z)||1; const r = {x: -(p.z-q.z)/l, z: (p.x-q.x)/l};
    for (let f = 0; f < 1; f += 1/Math.ceil(l)) {
      const x = q.x + (p.x-q.x)*f, z = q.z + (p.z-q.z)*f;
      const offL = map.surfaceAt(x - r.x*0.9, z - r.z*0.9) !== "road", offR = map.surfaceAt(x + r.x*0.9, z + r.z*0.9) !== "road";
      if (offL || offR) out.push(`${x.toFixed(0)},${z.toFixed(0)}${offL?"L":""}${offR?"R":""}`);
    }
  }
  console.log("OFF", out.length, out.slice(0, 80).join(" "));
  console.log("legs", plan.legs.map(l => l.text.slice(0, 60)).join(" | "));
});
