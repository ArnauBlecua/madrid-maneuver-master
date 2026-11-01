import { it } from "vitest";
import { Game } from "../game";
import { lightState } from "../world";
it("dbg", () => {
  const g = new Game(); g.mapId = "santcugat"; g.start("practice"); g.car.x = 5000; g.car.z = 5000;
  g.sim(300, 1/30);
  for (const id of [59, 214, 213, 43]) {
    const a = g.ai.find(b=>b.id===id)!; const L=a.path.length;
    const stops=a.path.stops.map(st=>({ds:(st.s-a.s+L)%L, j: st.j? lightState(st.j, st.group, g.t):"STOP", done: a.signDone===st.s})).filter(x=>x.ds<40);
    const sy=Math.sin(a.yaw), cy=Math.cos(a.yaw);
    const others = g.ai.filter(b=>b!==a&&Math.hypot(b.x-a.x,b.z-a.z)<20).map(b=>{const dx=b.x-a.x,dz=b.z-a.z;return `#${b.id} f=${(dx*sy+dz*cy).toFixed(1)} lat=${(-dx*cy+dz*sy).toFixed(1)} hd=${Math.cos(b.yaw-a.yaw).toFixed(2)} v=${b.speed.toFixed(1)}`});
    console.log("CAR", id, a.speed.toFixed(2), "sw", a.signWait.toFixed(1), JSON.stringify(stops), "\n  ", others.join(" | "));
  }
});
