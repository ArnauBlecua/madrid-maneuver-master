// AI practice-plan contract (pure TypeScript: shared by the browser UI, the server function and tests).
import type { Severity, ViolationType } from "../sim/rules-config";

export const PLAN_LIMITS = {
  MAX_EXAMS: 10,
  MAX_FAULT_KINDS: 20,
  MAX_NOTES: 500,
  MIN_SESSIONS: 3,
  MAX_SESSIONS: 6,
} as const;

export interface FaultTally {
  type: ViolationType;
  title: string;
  severity: Severity;
  count: number;
}

/** One exam as submitted by the student (built from local history). */
export interface SubmittedExam {
  date: string;
  apto: boolean;
  durationSec: number;
  transmission: "manual" | "automatic" | null;
  leve: number;
  deficiente: number;
  eliminatoria: number;
  faults: FaultTally[];
}

export interface PlanRequest {
  exams: SubmittedExam[];
  notes: string;
}

export interface PracticeSession {
  titulo: string;
  objetivo: string;
  modo: "practica" | "examen";
  duracionMin: number;
  ejercicios: string[];
  criterioExito: string;
}

export interface PracticePlan {
  resumen: string;
  prioridades: { falta: string; motivo: string }[];
  sesiones: PracticeSession[];
  consejoExamen: string;
}

export type PlanResponse = { ok: true; plan: PracticePlan } | { ok: false; error: string };

const SEVERITY_WEIGHT: Record<Severity, number> = { eliminatoria: 5, deficiente: 2, leve: 1 };

/** Groups a list of violations into per-type tallies, most serious first. */
export function tallyFaults(violations: { type: ViolationType; title: string; severity: Severity }[]): FaultTally[] {
  const map = new Map<ViolationType, FaultTally>();
  for (const v of violations) {
    const t = map.get(v.type);
    if (t) {
      t.count++;
      if (SEVERITY_WEIGHT[v.severity] > SEVERITY_WEIGHT[t.severity]) t.severity = v.severity;
    } else map.set(v.type, { type: v.type, title: v.title, severity: v.severity, count: 1 });
  }
  return [...map.values()].sort((a, b) => SEVERITY_WEIGHT[b.severity] * b.count - SEVERITY_WEIGHT[a.severity] * a.count);
}

/** Totals every fault type across the submitted exams, ranked by weighted importance. */
export function aggregateFaults(exams: SubmittedExam[]): FaultTally[] {
  const map = new Map<ViolationType, FaultTally>();
  for (const e of exams)
    for (const f of e.faults) {
      const t = map.get(f.type);
      if (t) {
        t.count += f.count;
        if (SEVERITY_WEIGHT[f.severity] > SEVERITY_WEIGHT[t.severity]) t.severity = f.severity;
      } else map.set(f.type, { ...f });
    }
  return [...map.values()].sort((a, b) => SEVERITY_WEIGHT[b.severity] * b.count - SEVERITY_WEIGHT[a.severity] * a.count);
}

/** Clamps a model response into a safe, displayable plan (or null when unusable). */
export function normalizePlan(raw: unknown): PracticePlan | null {
  if (!raw || typeof raw !== "object") return null;
  type Raw = Partial<Record<"resumen" | "prioridades" | "sesiones" | "consejoExamen", unknown>>;
  type RawSession = Partial<Record<"titulo" | "objetivo" | "modo" | "duracionMin" | "ejercicios" | "criterioExito", unknown>>;
  type RawPriority = Partial<Record<"falta" | "motivo", unknown>>;
  const r = raw as Raw;
  const str = (v: unknown, max = 600) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const sesiones = (Array.isArray(r.sesiones) ? r.sesiones : [])
    .slice(0, PLAN_LIMITS.MAX_SESSIONS)
    .map((s: RawSession | null) => ({
      titulo: str(s?.titulo, 120).replace(/^(sesi[oó]n\s*)?\d+\s*[.:)·-]\s*/i, ""),
      objetivo: str(s?.objetivo, 400),
      modo: s?.modo === "examen" ? ("examen" as const) : ("practica" as const),
      duracionMin: Math.min(90, Math.max(5, Math.round(Number(s?.duracionMin) || 20))),
      ejercicios: (Array.isArray(s?.ejercicios) ? s.ejercicios : []).map((e: unknown) => str(e, 300)).filter(Boolean).slice(0, 6),
      criterioExito: str(s?.criterioExito, 300),
    }))
    .filter((s) => s.titulo && s.ejercicios.length > 0);
  const prioridades = (Array.isArray(r.prioridades) ? r.prioridades : [])
    .slice(0, 5)
    .map((p: RawPriority | null) => ({ falta: str(p?.falta, 120), motivo: str(p?.motivo, 400) }))
    .filter((p) => p.falta);
  const resumen = str(r.resumen, 800);
  if (!resumen || sesiones.length === 0) return null;
  return { resumen, prioridades, sesiones, consejoExamen: str(r.consejoExamen, 600) };
}
