import { it } from "vitest";
import { Game } from "../game";
it("dbg", () => {
  let t0=performance.now();
  const g = new Game(); g.mapId="santcugat"; g.start("practice");
  console.log("start ms", Math.round(performance.now()-t0), "ai", g.ai.length, "fast", g.ai.filter(a=>g.map.speedLimitAt(a.x,a.z,a.y)>=80).length, g.ai.reduce((m:any,a)=>(m[a.kind]=(m[a.kind]??0)+1,m),{}), "loops", g.map.loops().length, "parked", g.map.parked.length);
  t0=performance.now(); g.sim(10); console.log("10s sim ms", Math.round(performance.now()-t0));
});
