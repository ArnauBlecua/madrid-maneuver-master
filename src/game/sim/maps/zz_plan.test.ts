import { it } from "vitest";
import { santCugatNetwork } from "./index";
import { santCugatExam } from "./examRoute";
it("plan", () => {
  const t = performance.now();
  const p = santCugatExam(santCugatNetwork());
  console.log("ms", Math.round(performance.now() - t), p?.features, p?.edges.length);
  p?.legs.forEach((l, i) => console.log(i, l.text, Math.round(l.target.x), Math.round(l.target.z), l.path.length));
});
