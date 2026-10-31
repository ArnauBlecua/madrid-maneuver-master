// Theory test logic (pure): drawing a test, grading it, storing nothing.
import { QUESTIONS, TOPIC_LABEL, type TheoryQuestion, type TheoryTopic } from "./questions";

/** Format of the DGT permiso B theory test (simulation, not the official exam). */
export const THEORY_CONFIG = {
  questions: 30,
  maxErrors: 3,
  seconds: 30 * 60,
};

export const TOPICS = Object.keys(TOPIC_LABEL) as TheoryTopic[];

export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Draws `n` different questions, spread evenly across topics (round-robin over shuffled topics). */
export function drawExam(rng: () => number, n = THEORY_CONFIG.questions, bank: TheoryQuestion[] = QUESTIONS): TheoryQuestion[] {
  const byTopic = new Map<TheoryTopic, TheoryQuestion[]>();
  for (const q of shuffle(bank, rng)) {
    const list = byTopic.get(q.topic) ?? [];
    list.push(q);
    byTopic.set(q.topic, list);
  }
  const order = shuffle([...byTopic.keys()], rng);
  const out: TheoryQuestion[] = [];
  while (out.length < Math.min(n, bank.length)) {
    for (const t of order) {
      const q = byTopic.get(t)!.pop();
      if (q && out.length < n) out.push(q);
    }
  }
  return shuffle(out, rng);
}

export function topicQuestions(topic: TheoryTopic, rng: () => number, bank: TheoryQuestion[] = QUESTIONS) {
  return shuffle(bank.filter((q) => q.topic === topic), rng);
}

export interface TheoryGrade {
  correct: number;
  errors: number; // wrong + unanswered
  unanswered: number;
  apto: boolean;
  wrongByTopic: Partial<Record<TheoryTopic, number>>;
}

/** answers[i] = chosen option index, or null when unanswered (counts as an error, like the DGT test). */
export function gradeExam(questions: TheoryQuestion[], answers: (number | null)[], maxErrors = THEORY_CONFIG.maxErrors): TheoryGrade {
  let correct = 0;
  let unanswered = 0;
  const wrongByTopic: Partial<Record<TheoryTopic, number>> = {};
  questions.forEach((q, i) => {
    const a = answers[i] ?? null;
    if (a === null) unanswered++;
    if (a === q.answer) correct++;
    else wrongByTopic[q.topic] = (wrongByTopic[q.topic] ?? 0) + 1;
  });
  const errors = questions.length - correct;
  return { correct, errors, unanswered, apto: errors <= maxErrors, wrongByTopic };
}

export interface TheoryHistoryEntry {
  date: string;
  correct: number;
  total: number;
  errors: number;
  apto: boolean;
  seconds: number;
}
