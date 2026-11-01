import { it } from "vitest";
import { Game } from "../game";
import { lightState } from "../world";
it("dbg", () => {
  const g = new Game(); g.mapId = "santcugat"; g.start("practice"); g.car.x = 5000; g.car.z = 5000;
  const still = new Map<number, number>(); let done=0;
  for (let s = 0; s < 900 && done<3; s++) {
    g.sim(1, 1/30);
    for (const a of g.ai) { const v = a.speed < 0.1 ? (still.get(a.id) ?? 0) + 1 : 0; still.set(a.id, v);
      if (v===44 && done<3) { done++;
        const L=a.path.length; const stops=a.path.stops.map(st=>({ds:+((st.s-a.s+L)%L).toFixed(1), j: st.j? lightState(st.j, st.group, g.t):"STOP", done: a.signDone===st.s})).filter(x=>x.ds<40);
        const sy=Math.sin(a.yaw), cy=Math.cos(a.yaw);
        const others = g.ai.filter(b=>b!==a&&Math.hypot(b.x-a.x,b.z-a.z)<20).map(b=>{const dx=b.x-a.x,dz=b.z-a.z;return `#${b.id} f=${(dx*sy+dz*cy).toFixed(1)} lat=${(-dx*cy+dz*sy).toFixed(1)} hd=${Math.cos(b.yaw-a.yaw).toFixed(2)} v=${b.speed.toFixed(1)} st=${still.get(b.id)}`});
        console.log("CAR", s, a.id, a.kind, Math.round(a.x), Math.round(a.z), g.map.locationName(a.x,a.z,a.y), "wait", a.waitT.toFixed(1), "ign", a.ignoreConflicts.toFixed(1), JSON.stringify(stops), "\n  ", others.join(" | "));
      }
    }
  }
});
