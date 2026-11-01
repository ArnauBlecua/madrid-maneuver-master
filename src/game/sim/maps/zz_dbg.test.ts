import { it } from "vitest";
import { santCugatNetwork } from "./index";
it("dbg", () => {
  const net = santCugatNetwork();
  let h=0;
  for (let z=520; z<600; z+=1.5){ const x=-622.5 - (z>530? Math.min(0.5,(z-530)*0.1):0); h=net.heightAt(x,z,h); const n=net.nearest(x,z,h); console.log(z.toFixed(1), h.toFixed(2), net.surfaceAt(x,z,h), net.surfaceAt(x+0.8,z,h), net.surfaceAt(x-0.8,z,h), n?.seg.road.name, n?.seg.ha.toFixed(2), n?.seg.hb.toFixed(2), n?.d.toFixed(2)); }
});
