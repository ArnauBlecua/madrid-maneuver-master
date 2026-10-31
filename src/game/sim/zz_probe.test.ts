import { test } from "vitest";
import { Game } from "./game";
test("probe", () => {
  const g = new Game();
  g.start("practice");
  g.car.x = 300; g.car.z = 300; // park the player out of the way
  const still = new Map<number, number>();
  for (let s = 0; s < 1200; s++) {
    g.sim(1);
    for (const a of g.ai) {
      const v = a.speed < 0.1 ? (still.get(a.id) ?? 0) + 1 : 0;
      still.set(a.id, v);
      if (v === 40) console.log("STUCK", s, a.id, a.x.toFixed(1), a.z.toFixed(1), g.ai.filter(b=>b!==a).map(b=>`${b.id}:${b.x.toFixed(0)},${b.z.toFixed(0)},${b.speed.toFixed(1)}`).join(" "));
    }
  }
});
