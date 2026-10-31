import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Car, ClipboardCheck, Loader2, RotateCcw, Sparkles, Target, TriangleAlert } from "lucide-react";

import { PLAN_LIMITS, aggregateFaults, type PracticePlan, type SubmittedExam } from "../coach/plan";
import { generatePracticePlan } from "../coach/practicePlan.functions";
import { Panel } from "./Screens";
import { fmtTime, loadPlan, savePlan, type HistoryEntry, type SavedPlan } from "./services";

function toSubmitted(h: HistoryEntry): SubmittedExam {
  return {
    date: h.date,
    apto: h.apto,
    durationSec: h.durationSec,
    transmission: h.transmission ?? null,
    leve: h.leve,
    deficiente: h.deficiente,
    eliminatoria: h.eliminatoria,
    faults: (h.faults ?? []).slice(0, PLAN_LIMITS.MAX_FAULT_KINDS),
  };
}

export function CoachScreen({ history, onBack, onPractice, onExam }: { history: HistoryEntry[]; onBack: () => void; onPractice: () => void; onExam: () => void }) {
  const recent = history.slice(0, PLAN_LIMITS.MAX_EXAMS);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(recent.slice(0, 5).map((h) => h.date)));
  const [notes, setNotes] = useState("");
  const [saved, setSaved] = useState<SavedPlan | null>(() => loadPlan());
  const [editing, setEditing] = useState(() => !loadPlan());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generate = useServerFn(generatePracticePlan);

  const chosen = recent.filter((h) => selected.has(h.date));
  const toggle = (d: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(d)) n.delete(d);
      else n.add(d);
      return n;
    });

  const submit = async () => {
    if (chosen.length === 0 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await generate({ data: { exams: chosen.map(toSubmitted), notes: notes.slice(0, PLAN_LIMITS.MAX_NOTES) } });
      if (res.ok) {
        const entry: SavedPlan = { createdAt: new Date().toISOString(), examCount: chosen.length, plan: res.plan };
        savePlan(entry);
        setSaved(entry);
        setEditing(false);
      } else setError(res.error);
    } catch {
      setError("No se ha podido conectar con el servicio. Revisa tu conexión e inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Plan de práctica" onBack={onBack}>
      {saved && !editing ? (
        <PlanView saved={saved} onNew={() => setEditing(true)} onPractice={onPractice} onExam={onExam} />
      ) : recent.length === 0 ? (
        <div className="hud-panel p-8 text-center text-lg text-muted-foreground">
          Haz al menos un examen para que podamos analizar tus faltas y crear tu plan.
          <div className="mt-6">
            <button className="btn btn-primary px-6 py-3 text-xl" onClick={onExam}>
              <ClipboardCheck className="h-5 w-5" /> Empezar examen
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="mb-5 text-lg text-muted-foreground">
            Elige los exámenes que quieres enviar. La IA analizará tus faltas y te propondrá sesiones de práctica a tu medida.
          </p>
          <h3 className="mb-2 font-display text-2xl font-bold uppercase">Tus exámenes</h3>
          <div className="hud-panel divide-y divide-border/50 overflow-hidden">
            {recent.map((h) => {
              const top = aggregateFaults([toSubmitted(h)]).slice(0, 3);
              return (
                <label key={h.date} className="flex cursor-pointer items-start gap-3 px-4 py-3 hover:bg-secondary/40">
                  <input type="checkbox" className="mt-1.5 h-5 w-5 accent-[hsl(var(--primary))]" checked={selected.has(h.date)} onChange={() => toggle(h.date)} disabled={busy} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-3">
                      <span className={`font-display text-lg font-bold ${h.apto ? "text-success" : "text-destructive"}`}>{h.apto ? "APTO" : "NO APTO"}</span>
                      <span>{new Date(h.date).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" })}</span>
                      <span className="text-sm text-muted-foreground tabular-nums">
                        {fmtTime(h.durationSec)} · {h.total} faltas ({h.leve}/{h.deficiente}/{h.eliminatoria})
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-sm text-muted-foreground">
                      {h.faults ? (top.length ? top.map((f) => `${f.title} ×${f.count}`).join(" · ") : "Sin faltas") : "Examen antiguo: solo se envía el número de faltas"}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>

          <label className="mt-6 block">
            <span className="font-display text-2xl font-bold uppercase">Cuéntanos más</span>
            <span className="ml-2 text-sm text-muted-foreground">(opcional)</span>
            <textarea
              className="hud-panel mt-2 block min-h-28 w-full resize-y p-3 text-base outline-none focus:ring-2 focus:ring-primary"
              placeholder="Por ejemplo: en mi examen real me suspendieron por no ceder el paso en una rotonda, me ponen nervioso los STOP en cuesta…"
              maxLength={PLAN_LIMITS.MAX_NOTES}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={busy}
            />
            <span className="mt-1 block text-right text-xs text-muted-foreground tabular-nums">
              {notes.length}/{PLAN_LIMITS.MAX_NOTES}
            </span>
          </label>

          {error && (
            <div role="alert" className="hud-panel mt-4 flex items-start gap-3 border-l-4 border-l-destructive p-4">
              <TriangleAlert className="h-5 w-5 shrink-0 text-destructive" />
              <span>{error}</span>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3 pb-10">
            <button className="btn btn-primary px-6 py-3 text-xl" onClick={submit} disabled={busy || chosen.length === 0}>
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />}
              {busy ? "Analizando tus faltas…" : `Crear mi plan (${chosen.length})`}
            </button>
            {saved && (
              <button className="btn btn-ghost px-5 py-3 text-lg" onClick={() => setEditing(false)} disabled={busy}>
                Ver mi plan actual
              </button>
            )}
            <span className="text-sm text-muted-foreground">Se envían solo los resultados elegidos y tus notas.</span>
          </div>
        </>
      )}
    </Panel>
  );
}

function PlanView({ saved, onNew, onPractice, onExam }: { saved: SavedPlan; onNew: () => void; onPractice: () => void; onExam: () => void }) {
  const p: PracticePlan = saved.plan;
  return (
    <div className="pb-10">
      <div className="text-sm text-muted-foreground">
        Creado el {new Date(saved.createdAt).toLocaleString("es-ES", { dateStyle: "long", timeStyle: "short" })} a partir de {saved.examCount}{" "}
        {saved.examCount === 1 ? "examen" : "exámenes"}
      </div>
      <p className="hud-panel mt-3 border-l-4 border-l-primary p-5 text-lg">{p.resumen}</p>

      {p.prioridades.length > 0 && (
        <>
          <h3 className="mt-8 font-display text-3xl font-bold uppercase">Prioridades</h3>
          <ol className="mt-3 flex flex-col gap-2">
            {p.prioridades.map((x, i) => (
              <li key={i} className="hud-panel flex gap-4 p-4">
                <span className="font-display text-3xl font-extrabold text-primary">{i + 1}</span>
                <div>
                  <div className="font-display text-xl font-bold">{x.falta}</div>
                  <p className="text-muted-foreground">{x.motivo}</p>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}

      <h3 className="mt-8 font-display text-3xl font-bold uppercase">Sesiones</h3>
      <div className="mt-3 flex flex-col gap-3">
        {p.sesiones.map((s, i) => (
          <div key={i} className="hud-panel p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="font-display text-2xl font-bold">
                <span className="text-muted-foreground">Sesión {i + 1} · </span>
                {s.titulo}
              </div>
              <div className="font-display text-sm font-bold uppercase tracking-widest text-muted-foreground">
                {s.modo === "examen" ? "Examen" : "Modo práctica"} · {s.duracionMin} min
              </div>
            </div>
            <p className="mt-1">{s.objetivo}</p>
            <ul className="mt-3 list-disc space-y-1 pl-6">
              {s.ejercicios.map((e, j) => (
                <li key={j}>{e}</li>
              ))}
            </ul>
            {s.criterioExito && (
              <div className="mt-3 flex items-start gap-2 text-sm">
                <Target className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>
                  <span className="font-semibold">Objetivo superado si: </span>
                  {s.criterioExito}
                </span>
              </div>
            )}
          </div>
        ))}
      </div>

      {p.consejoExamen && (
        <>
          <h3 className="mt-8 font-display text-3xl font-bold uppercase">Para el día del examen</h3>
          <p className="hud-panel mt-3 p-5">{p.consejoExamen}</p>
        </>
      )}

      <p className="mt-6 text-xs text-muted-foreground">
        Plan generado con IA a partir de los criterios provisionales del simulador. Es orientativo y no sustituye a tu profesor de autoescuela ni a la valoración oficial de la DGT.
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        <button className="btn btn-primary px-6 py-3 text-xl" onClick={onPractice}>
          <Car className="h-5 w-5" /> Ir a practicar
        </button>
        <button className="btn btn-ghost px-6 py-3 text-xl" onClick={onExam}>
          <ClipboardCheck className="h-5 w-5" /> Hacer un examen
        </button>
        <button className="btn btn-ghost px-6 py-3 text-xl" onClick={onNew}>
          <RotateCcw className="h-5 w-5" /> Crear un plan nuevo
        </button>
      </div>
    </div>
  );
}
