import { it } from "vitest";
import { Game } from "../game";
it("dbg", () => {
  const g = new Game(); g.mapId = "santcugat"; g.start("practice"); g.car.x = 5000; g.car.z = 5000;
  const still = new Map<number, number>(); let worst=0, wid=0;
  for (let s = 0; s < 900; s++) {
    g.sim(1, 1/30);
    for (const a of g.ai) { const v = a.speed < 0.1 ? (still.get(a.id) ?? 0) + 1 : 0; still.set(a.id, v); if (v>worst){worst=v;wid=a.id;} }
  }
  const a=g.ai.find(a=>a.id===wid)!;
  console.log("WORST", worst, wid, a.kind, Math.round(a.x), Math.round(a.z), g.map.locationName(a.x,a.z,a.y), "now still", still.get(wid));
  for (const b of g.ai) if ((still.get(b.id)??0)>500) console.log("STUCK", b.id, b.kind, Math.round(b.x), Math.round(b.z), b.y.toFixed(1), g.map.locationName(b.x,b.z,b.y), "wait", b.waitT.toFixed(1), "ign", b.ignoreConflicts.toFixed(1), "yaw", b.yaw.toFixed(2));
  const hist=[...still.values()].sort((p,q)=>q-p).slice(0,10); console.log("TOP", hist.join(","));
});
