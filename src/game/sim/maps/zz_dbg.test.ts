import { it } from "vitest";
import { santCugatMap, santCugatNetwork } from "./index";
it("dbg", () => {
  const net = santCugatNetwork(); const map = santCugatMap();
  for (const b of map.obstacles) if (Math.abs((b.x0+b.x1)/2 + 762) < 12 && Math.abs((b.z0+b.z1)/2 - 471) < 12) console.log("D obst", JSON.stringify(b));
  for (const L of net.stopLines) if (Math.hypot(L.x+762, L.z-471) < 15) console.log("D line", L.x, L.z, L.name);
  console.log("D wall", net.wallDist(-762, 471), net.roadAt(-762,471)?.name, net.roadAt(-762,471)?.hw, map.surfaceAt(-762,471));
  for (const s of net.signs) if (Math.hypot(s.x+762, s.z-471) < 12) console.log("D sign", JSON.stringify(s));
});
