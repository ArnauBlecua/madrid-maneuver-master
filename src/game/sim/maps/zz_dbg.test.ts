import { it } from "vitest";
import { santCugatNetwork } from "./index";
it("dbg", () => {
  const net = santCugatNetwork() as any;
  net.nodes.forEach((p:any,i:number)=>{ if (Math.abs(p.x+622.5)<1.5 && (Math.abs(p.z-530.4)<1 || Math.abs(p.z-535.5)<1|| Math.abs(p.z-498.9)<1)) console.log(i,p.x,p.z,net.nodeH[i], net.degree[i]); });
  for (const r of net.roads) if (r.name.includes("Lluís Companys")) console.log(r.id,r.name,r.kind,r.layer,r.tunnel,r.bridge,r.nodes.map((n:number)=>`${n}:${net.nodeH[n].toFixed(1)}`).join(" "));
});
