import { it } from "vitest";
import { Game } from "../game";
it("dbg", () => {
  const g = new Game(); g.mapId = "santcugat"; g.start("practice"); g.car.x = 5000; g.car.z = 5000;
  const still = new Map<number, number>(); const reported = new Set<number>();
  for (let s = 0; s < 900; s++) {
    g.sim(1, 1/30);
    for (const a of g.ai) {
      const v = a.speed < 0.1 ? (still.get(a.id) ?? 0) + 1 : 0; still.set(a.id, v);
      if (v === 45 && reported.size < 6 && !reported.has(a.id)) {
        reported.add(a.id);
        const near = g.ai.filter(b => b!==a && Math.hypot(b.x-a.x,b.z-a.z)<16).map(b=>`#${b.id}${b.kind} d=${Math.hypot(b.x-a.x,b.z-a.z).toFixed(1)} v=${b.speed.toFixed(1)} dy=${(b.y-a.y).toFixed(1)} hd=${Math.cos(b.yaw-a.yaw).toFixed(2)} still=${still.get(b.id)}`);
        const L=a.path.length; const stops=a.path.stops.map(st=>((st.s-a.s+L)%L)).filter(d=>d<35).map(d=>d.toFixed(1));
        console.log(`t=${s} #${a.id} ${a.kind} at ${a.x.toFixed(0)},${a.z.toFixed(0)} y=${a.y.toFixed(1)} ${g.map.locationName(a.x,a.z,a.y)} waitT=${a.waitT.toFixed(1)} sign=${a.signWait.toFixed(1)} bus=${a.busWait.toFixed(1)} stops=${stops} | ${near.join(" ; ")}`);
      }
    }
  }
});
