import { it } from "vitest";
import { santCugatNetwork } from "./index";
import { planItinerary, DIAG } from "./examRoute";
it("diag", () => { planItinerary(santCugatNetwork()); console.log(DIAG); });
