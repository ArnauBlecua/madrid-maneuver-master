import { it } from "vitest";
import { santCugatNetwork } from "./index";
it("dbg", () => {
  const net = santCugatNetwork();
  for (const [x,z] of [[-2018,-1090],[-2241,-1693]]) {
    const n = net.nearest(x,z,0)!; const r=n.seg.road;
    console.log(x,z, r.name, r.kind, r.oneway, r.lanes, r.hw, r.limit, "junction", JSON.stringify(net.junctionAt(x,z,10,0)));
    const loops = net.buildLoops();
    loops.forEach((l,i)=>{ const idx=l.pts.findIndex(p=>Math.hypot(p.x-x,p.z-z)<6); if(idx>=0){ const a=l.pts[(idx-8+l.pts.length)%l.pts.length], b=l.pts[(idx+8)%l.pts.length]; console.log(" loop",i,"len",Math.round(l.length),"in",Math.round(Math.atan2(l.pts[idx].x-a.x,l.pts[idx].z-a.z)*57),"out",Math.round(Math.atan2(b.x-l.pts[idx].x,b.z-l.pts[idx].z)*57)); }});
  }
});
