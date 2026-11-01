import { it } from "vitest";
import { santCugatNetwork, santCugatMap } from "./index";
it("dbg", () => {
  const net = santCugatNetwork();
  for (const l of net.carParks) if (l.bays.length) console.log(l.id, l.name, l.bays.length, Math.round(l.x0), Math.round(l.z0));
  console.log("lots", net.carParks.length, "bays", net.carParks.reduce((a,l)=>a+l.bays.length,0), "parked", santCugatMap().parked.length);
});
