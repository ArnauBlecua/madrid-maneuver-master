import { it } from "vitest";
import { santCugatNetwork, santCugatMap } from "./index";
import { parkingSpots } from "../parking";
it("dbg", () => {
  const t0=performance.now();
  const sp = parkingSpots(santCugatNetwork(), santCugatMap().parked);
  console.log("ms", Math.round(performance.now()-t0));
  for (const k of ["linea","bateria","salida"] as const) for (const s of sp[k]) console.log(k, s.place, Math.round(s.x), Math.round(s.z), s.removed.length, JSON.stringify(s.start));
});
