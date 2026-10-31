import { describe, expect, it } from "vitest";
import { aggregateFaults, normalizePlan, tallyFaults, type SubmittedExam } from "./plan";

const exam = (faults: SubmittedExam["faults"]): SubmittedExam => ({
  date: "2026-10-31T10:00:00Z",
  apto: false,
  durationSec: 300,
  transmission: "manual",
  leve: 0,
  deficiente: 0,
  eliminatoria: 0,
  faults,
});

describe("practice plan helpers", () => {
  it("tallies repeated faults and ranks eliminatorias first", () => {
    const t = tallyFaults([
      { type: "intermitente", title: "Intermitente", severity: "leve" },
      { type: "intermitente", title: "Intermitente", severity: "leve" },
      { type: "stop", title: "STOP", severity: "eliminatoria" },
    ]);
    expect(t.map((f) => [f.type, f.count])).toEqual([
      ["stop", 1],
      ["intermitente", 2],
    ]);
  });

  it("sums the same fault across exams", () => {
    const totals = aggregateFaults([
      exam([{ type: "calado", title: "Calado", severity: "leve", count: 2 }]),
      exam([{ type: "calado", title: "Calado", severity: "leve", count: 3 }]),
    ]);
    expect(totals).toEqual([{ type: "calado", title: "Calado", severity: "leve", count: 5 }]);
  });

  it("rejects a plan without sessions", () => {
    expect(normalizePlan({ resumen: "Hola", prioridades: [], sesiones: [], consejoExamen: "" })).toBeNull();
  });

  it("clamps session length to 5–90 minutes and caps sessions at 6", () => {
    const s = { titulo: "T", objetivo: "O", modo: "practica", duracionMin: 500, ejercicios: ["a"], criterioExito: "c" };
    const plan = normalizePlan({ resumen: "R", prioridades: [], sesiones: Array(9).fill(s), consejoExamen: "" });
    expect(plan?.sesiones).toHaveLength(6);
    expect(plan?.sesiones[0]?.duracionMin).toBe(90);
  });
});

describe("session titles", () => {
  it("drops the model's own numbering so the UI doesn't show it twice", () => {
    const plan = normalizePlan({ resumen: "R", prioridades: [], consejoExamen: "", sesiones: [{ titulo: "1. STOP y embrague", objetivo: "", modo: "practica", duracionMin: 20, ejercicios: ["a"], criterioExito: "" }] });
    expect(plan?.sesiones[0]?.titulo).toBe("STOP y embrague");
  });
});
