import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Check, ChevronLeft, ChevronRight, Clock, RotateCcw, X } from "lucide-react";
import { Panel } from "./Screens";
import { TOPIC_LABEL, type TheoryQuestion, type TheoryTopic } from "../theory/questions";
import { THEORY_CONFIG, TOPICS, drawExam, gradeExam, mulberry, topicQuestions, type TheoryHistoryEntry } from "../theory/exam";
import { fmtTime } from "./services";

const HISTORY_KEY = "autoescuela3d.theory.v1";
const LETTERS = ["A", "B", "C"];

function loadTheoryHistory(): TheoryHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const list = raw ? (JSON.parse(raw) as TheoryHistoryEntry[]) : [];
    return Array.isArray(list) ? list.slice(0, 30) : [];
  } catch {
    return [];
  }
}
function saveTheoryResult(e: TheoryHistoryEntry) {
  const list = [e, ...loadTheoryHistory()].slice(0, 30);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable */
  }
  return list;
}

type Stage =
  | { kind: "intro" }
  | { kind: "exam"; questions: TheoryQuestion[]; answers: (number | null)[]; index: number; startedAt: number }
  | { kind: "result"; questions: TheoryQuestion[]; answers: (number | null)[]; seconds: number; timeUp: boolean }
  | { kind: "topic"; topic: TheoryTopic; questions: TheoryQuestion[]; index: number; chosen: number | null; right: number };

export function TheoryScreen({ onBack }: { onBack: () => void }) {
  const [stage, setStage] = useState<Stage>({ kind: "intro" });
  const [history, setHistory] = useState<TheoryHistoryEntry[]>([]);
  useEffect(() => setHistory(loadTheoryHistory()), []);

  const startExam = () => {
    const questions = drawExam(mulberry(Date.now()));
    setStage({ kind: "exam", questions, answers: questions.map(() => null), index: 0, startedAt: Date.now() });
  };
  const startTopic = (topic: TheoryTopic) =>
    setStage({ kind: "topic", topic, questions: topicQuestions(topic, mulberry(Date.now())), index: 0, chosen: null, right: 0 });

  const finish = (s: Extract<Stage, { kind: "exam" }>, timeUp: boolean) => {
    const seconds = Math.min(THEORY_CONFIG.seconds, Math.round((Date.now() - s.startedAt) / 1000));
    const g = gradeExam(s.questions, s.answers);
    setHistory(saveTheoryResult({ date: new Date().toISOString(), correct: g.correct, total: s.questions.length, errors: g.errors, apto: g.apto, seconds }));
    setStage({ kind: "result", questions: s.questions, answers: s.answers, seconds, timeUp });
  };

  if (stage.kind === "exam") return <ExamView stage={stage} setStage={setStage} onFinish={finish} onQuit={() => setStage({ kind: "intro" })} />;
  if (stage.kind === "result") return <ResultView stage={stage} onAgain={startExam} onBack={() => setStage({ kind: "intro" })} />;
  if (stage.kind === "topic") return <TopicView stage={stage} setStage={setStage} onBack={() => setStage({ kind: "intro" })} />;

  const last = history[0];
  const passed = history.filter((h) => h.apto).length;
  return (
    <Panel title="Examen teórico" onBack={onBack}>
      <p className="text-lg text-muted-foreground">
        Simulacro del examen teórico del permiso B: {THEORY_CONFIG.questions} preguntas de tres respuestas, {THEORY_CONFIG.seconds / 60} minutos y
        un máximo de {THEORY_CONFIG.maxErrors} fallos para ser APTO. Las preguntas sin contestar cuentan como fallo.
      </p>
      <button className="btn btn-primary mt-6 px-7 py-4 text-2xl" onClick={startExam}>
        <BookOpen className="h-7 w-7" /> Empezar test
      </button>
      {last && (
        <div className="hud-panel mt-6 flex flex-wrap items-center gap-x-8 gap-y-2 p-5">
          <div>
            <div className="font-display text-xs uppercase tracking-[0.25em] text-muted-foreground">Último test</div>
            <div className={`font-display text-3xl font-extrabold uppercase ${last.apto ? "text-primary" : "text-destructive"}`}>
              {last.apto ? "Apto" : "No apto"} · {last.errors} {last.errors === 1 ? "fallo" : "fallos"}
            </div>
          </div>
          <div className="text-muted-foreground">
            {history.length} {history.length === 1 ? "test hecho" : "tests hechos"} · {passed} aptos
          </div>
        </div>
      )}
      <h3 className="mt-10 font-display text-sm font-semibold uppercase tracking-[0.25em] text-muted-foreground">Practicar por temas</h3>
      <p className="mt-1 text-sm text-muted-foreground">Sin tiempo: verás la respuesta correcta y la explicación después de cada pregunta.</p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {TOPICS.map((t) => (
          <button key={t} className="btn btn-ghost justify-start px-5 py-3 text-base" onClick={() => startTopic(t)}>
            {TOPIC_LABEL[t]}
          </button>
        ))}
      </div>
      <p className="mt-8 text-sm text-muted-foreground">
        Preguntas redactadas para practicar a partir del Reglamento General de Circulación; no son las preguntas oficiales de la DGT.
      </p>
    </Panel>
  );
}

function Option({ letter, text, state, onClick }: { letter: string; text: string; state: "idle" | "chosen" | "right" | "wrong"; onClick?: (() => void) | undefined }) {
  const cls =
    state === "right"
      ? "border-primary ring-2 ring-primary"
      : state === "wrong"
        ? "border-destructive ring-2 ring-destructive"
        : state === "chosen"
          ? "border-primary ring-2 ring-primary"
          : "hover:bg-secondary";
  return (
    <button type="button" disabled={!onClick} onClick={onClick} aria-pressed={state === "chosen"} className={`hud-panel flex w-full items-start gap-4 p-4 text-left text-lg transition-colors ${cls}`}>
      <span className="font-display text-2xl font-extrabold text-primary">{letter}</span>
      <span className="flex-1">{text}</span>
      {state === "right" && <Check className="h-6 w-6 shrink-0 text-primary" />}
      {state === "wrong" && <X className="h-6 w-6 shrink-0 text-destructive" />}
    </button>
  );
}

function ExamView({
  stage,
  setStage,
  onFinish,
  onQuit,
}: {
  stage: Extract<Stage, { kind: "exam" }>;
  setStage: (s: Stage) => void;
  onFinish: (s: Extract<Stage, { kind: "exam" }>, timeUp: boolean) => void;
  onQuit: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const stageRef = useRef(stage);
  stageRef.current = stage;
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);
  const left = Math.max(0, THEORY_CONFIG.seconds - Math.floor((now - stage.startedAt) / 1000));
  useEffect(() => {
    if (left === 0) onFinish(stageRef.current, true);
  }, [left, onFinish]);

  const q = stage.questions[stage.index]!;
  const chosen = stage.answers[stage.index] ?? null;
  const answered = stage.answers.filter((a) => a !== null).length;
  const go = (index: number) => setStage({ ...stage, index });
  const choose = (i: number) => {
    const answers = [...stage.answers];
    answers[stage.index] = i;
    setStage({ ...stage, answers });
  };

  // keyboard: A/B/C or 1/2/3 to answer, arrows to move
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const map: Record<string, number> = { a: 0, b: 1, c: 2, "1": 0, "2": 1, "3": 2 };
      if (k in map) choose(map[k]!);
      else if (e.key === "ArrowRight" && stage.index < stage.questions.length - 1) go(stage.index + 1);
      else if (e.key === "ArrowLeft" && stage.index > 0) go(stage.index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="menu-backdrop absolute inset-0 overflow-y-auto">
      <div className="mx-auto my-8 max-w-3xl px-6">
        <div className="flex items-center justify-between gap-4">
          <button className="btn btn-ghost px-4 py-2 text-base" onClick={onQuit}>
            <X className="h-4 w-4" /> Abandonar
          </button>
          <div className={`hud-panel flex items-center gap-2 px-4 py-2 font-display text-2xl font-bold tabular-nums ${left < 120 ? "text-destructive" : ""}`}>
            <Clock className="h-5 w-5" /> {fmtTime(left)}
          </div>
        </div>
        <div className="mt-6 font-display text-sm font-semibold uppercase tracking-[0.25em] text-muted-foreground">
          Pregunta {stage.index + 1} de {stage.questions.length} · {TOPIC_LABEL[q.topic]}
        </div>
        <h2 className="mt-2 text-2xl font-semibold leading-snug md:text-3xl">{q.q}</h2>
        <div className="mt-6 flex flex-col gap-3">
          {q.options.map((o, i) => (
            <Option key={i} letter={LETTERS[i]!} text={o} state={chosen === i ? "chosen" : "idle"} onClick={() => choose(i)} />
          ))}
        </div>
        <div className="mt-6 flex items-center justify-between gap-3">
          <button className="btn btn-ghost px-5 py-3 text-lg" disabled={stage.index === 0} onClick={() => go(stage.index - 1)}>
            <ChevronLeft className="h-5 w-5" /> Anterior
          </button>
          {stage.index < stage.questions.length - 1 ? (
            <button className="btn btn-ghost px-5 py-3 text-lg" onClick={() => go(stage.index + 1)}>
              Siguiente <ChevronRight className="h-5 w-5" />
            </button>
          ) : (
            <button className="btn btn-primary px-6 py-3 text-lg" onClick={() => onFinish(stage, false)}>
              Corregir test
            </button>
          )}
        </div>
        <div className="mt-8 grid grid-cols-10 gap-1.5">
          {stage.questions.map((_, i) => (
            <button
              key={i}
              onClick={() => go(i)}
              aria-label={`Ir a la pregunta ${i + 1}`}
              className={`h-9 rounded-md font-display text-sm font-bold ${i === stage.index ? "ring-2 ring-primary" : ""} ${stage.answers[i] !== null ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}
            >
              {i + 1}
            </button>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
          <span>
            {answered} de {stage.questions.length} contestadas · teclas A, B, C y flechas
          </span>
          <button className="btn btn-ghost px-4 py-2 text-sm" onClick={() => onFinish(stage, false)}>
            Entregar ahora
          </button>
        </div>
      </div>
    </div>
  );
}

function ResultView({ stage, onAgain, onBack }: { stage: Extract<Stage, { kind: "result" }>; onAgain: () => void; onBack: () => void }) {
  const g = useMemo(() => gradeExam(stage.questions, stage.answers), [stage]);
  const mistakes = stage.questions.map((q, i) => ({ q, a: stage.answers[i] ?? null })).filter((m) => m.a !== m.q.answer);
  const weak = (Object.entries(g.wrongByTopic) as [TheoryTopic, number][]).sort((a, b) => b[1] - a[1]);
  return (
    <Panel title="Resultado del test" onBack={onBack}>
      <div className="hud-panel p-6">
        <div className={`font-display text-6xl font-extrabold uppercase ${g.apto ? "text-primary" : "text-destructive"}`}>{g.apto ? "Apto" : "No apto"}</div>
        <div className="mt-2 text-xl">
          {g.correct} aciertos · {g.errors} {g.errors === 1 ? "fallo" : "fallos"}
          {g.unanswered > 0 && ` (${g.unanswered} sin contestar)`} · {fmtTime(stage.seconds)}
        </div>
        <div className="mt-1 text-sm text-muted-foreground">
          {stage.timeUp ? "Se acabó el tiempo. " : ""}Se permiten como máximo {THEORY_CONFIG.maxErrors} fallos.
        </div>
      </div>
      {weak.length > 0 && (
        <p className="mt-4 text-muted-foreground">
          Repasa sobre todo: {weak.slice(0, 3).map(([t, n]) => `${TOPIC_LABEL[t]} (${n})`).join(", ")}.
        </p>
      )}
      <div className="mt-6 flex flex-wrap gap-3">
        <button className="btn btn-primary px-6 py-3 text-lg" onClick={onAgain}>
          <RotateCcw className="h-5 w-5" /> Hacer otro test
        </button>
        <button className="btn btn-ghost px-6 py-3 text-lg" onClick={onBack}>
          Practicar por temas
        </button>
      </div>
      {mistakes.length > 0 && (
        <>
          <h3 className="mt-10 font-display text-sm font-semibold uppercase tracking-[0.25em] text-muted-foreground">Tus fallos</h3>
          <div className="mt-3 flex flex-col gap-5">
            {mistakes.map(({ q, a }) => (
              <div key={q.id} className="hud-panel p-5">
                <div className="text-lg font-semibold">{q.q}</div>
                <div className="mt-3 flex flex-col gap-2">
                  {q.options.map((o, i) => (
                    <Option key={i} letter={LETTERS[i]!} text={o} state={i === q.answer ? "right" : i === a ? "wrong" : "idle"} />
                  ))}
                </div>
                {a === null && <div className="mt-2 text-sm text-destructive">Sin contestar.</div>}
                <p className="mt-3 text-muted-foreground">{q.why}</p>
              </div>
            ))}
          </div>
        </>
      )}
    </Panel>
  );
}

function TopicView({ stage, setStage, onBack }: { stage: Extract<Stage, { kind: "topic" }>; setStage: (s: Stage) => void; onBack: () => void }) {
  const done = stage.index >= stage.questions.length;
  if (done) {
    return (
      <Panel title={TOPIC_LABEL[stage.topic]} onBack={onBack}>
        <div className="hud-panel p-6 text-2xl">
          Has acertado {stage.right} de {stage.questions.length}.
        </div>
        <div className="mt-6 flex gap-3">
          <button className="btn btn-primary px-6 py-3 text-lg" onClick={() => setStage({ ...stage, questions: topicQuestions(stage.topic, mulberry(Date.now())), index: 0, chosen: null, right: 0 })}>
            <RotateCcw className="h-5 w-5" /> Repetir tema
          </button>
          <button className="btn btn-ghost px-6 py-3 text-lg" onClick={onBack}>
            Elegir otro tema
          </button>
        </div>
      </Panel>
    );
  }
  const q = stage.questions[stage.index]!;
  const answered = stage.chosen !== null;
  return (
    <Panel title={TOPIC_LABEL[stage.topic]} onBack={onBack}>
      <div className="font-display text-sm font-semibold uppercase tracking-[0.25em] text-muted-foreground">
        Pregunta {stage.index + 1} de {stage.questions.length} · {stage.right} aciertos
      </div>
      <h2 className="mt-2 text-2xl font-semibold leading-snug">{q.q}</h2>
      <div className="mt-5 flex flex-col gap-3">
        {q.options.map((o, i) => (
          <Option
            key={i}
            letter={LETTERS[i]!}
            text={o}
            state={!answered ? "idle" : i === q.answer ? "right" : i === stage.chosen ? "wrong" : "idle"}
            onClick={answered ? undefined : () => setStage({ ...stage, chosen: i, right: stage.right + (i === q.answer ? 1 : 0) })}
          />
        ))}
      </div>
      {answered && (
        <>
          <p className={`mt-4 text-lg font-semibold ${stage.chosen === q.answer ? "text-primary" : "text-destructive"}`}>{stage.chosen === q.answer ? "¡Correcto!" : "Incorrecto."}</p>
          <p className="mt-1 text-muted-foreground">{q.why}</p>
          <button className="btn btn-primary mt-5 px-6 py-3 text-lg" onClick={() => setStage({ ...stage, index: stage.index + 1, chosen: null })}>
            {stage.index < stage.questions.length - 1 ? "Siguiente" : "Ver resultado"} <ChevronRight className="h-5 w-5" />
          </button>
        </>
      )}
    </Panel>
  );
}
