import { it } from "vitest";
import { santCugatNetwork } from "./index";
it("dbg", () => {
  const net = santCugatNetwork() as any;
  for (const r of net.roads) if (r.nodes.some((n:number)=>[1116,1117,1118,1336,5417].includes(n))) console.log(r.id,r.name,r.kind,r.layer,r.bridge,r.flatBridge, r.nodes.map((n:number)=>`${n}:${net.nodeH[n].toFixed(1)}`).join(" "));
  // positive heights nearby
  net.nodes.forEach((p:any,i:number)=>{ if (Math.hypot(p.x+622,p.z-530)<120 && net.nodeH[i]>0.1) console.log("up",i,p.x,p.z,net.nodeH[i]); });
});
