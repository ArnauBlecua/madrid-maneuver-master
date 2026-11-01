import { it } from "vitest";
import { propagateHeights } from "./elevation";
it("dbg", () => {
  const e=[{a:0,b:1,len:31.5,grade:0.07},{a:1,b:2,len:5.15,grade:0.07},{a:2,b:3,len:5.4,grade:0.07},{a:3,b:4,len:8.3,grade:0.07}];
  console.log(Array.from(propagateHeights(5,e,new Map([[4,-6]]))));
});
