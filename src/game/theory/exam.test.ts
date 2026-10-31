import { describe, expect, it } from "vitest";
import { QUESTIONS } from "./questions";
import { THEORY_CONFIG, TOPICS, drawExam, gradeExam, mulberry } from "./exam";

describe("theory question bank", () => {
  it("has unique ids, three options, a valid answer and an explanation for every question", () => {
    const ids = new Set(QUESTIONS.map((q) => q.id));
    expect(ids.size).toBe(QUESTIONS.length);
    for (const q of QUESTIONS) {
      expect(q.options).toHaveLength(3);
      expect([0, 1, 2]).toContain(q.answer);
      expect(q.why.length).toBeGreaterThan(20);
    }
  });
  it("has enough questions for several different tests and covers every topic", () => {
    expect(QUESTIONS.length).toBeGreaterThanOrEqual(THEORY_CONFIG.questions * 3);
    for (const t of TOPICS) expect(QUESTIONS.some((q) => q.topic === t), t).toBe(true);
  });
});

describe("theory test format", () => {
  it("is 30 questions in 30 minutes, passing with at most 3 errors", () => {
    expect(THEORY_CONFIG).toEqual({ questions: 30, maxErrors: 3, seconds: 1800 });
  });
  it("draws 30 different questions from every topic", () => {
    const qs = drawExam(mulberry(7));
    expect(qs).toHaveLength(30);
    expect(new Set(qs.map((q) => q.id)).size).toBe(30);
    for (const t of TOPICS) expect(qs.some((q) => q.topic === t), t).toBe(true);
  });
  it("3 errors is APTO, 4 errors is NO APTO", () => {
    const qs = drawExam(mulberry(1));
    const right = qs.map((q) => q.answer as number | null);
    const wrong = (n: number) => right.map((a, i) => (i < n ? ((a! + 1) % 3) : a));
    expect(gradeExam(qs, wrong(3)).apto).toBe(true);
    expect(gradeExam(qs, wrong(4)).apto).toBe(false);
  });
  it("unanswered questions count as errors", () => {
    const qs = drawExam(mulberry(2));
    const answers = qs.map((q, i) => (i < 4 ? null : q.answer));
    const g = gradeExam(qs, answers);
    expect(g.unanswered).toBe(4);
    expect(g.errors).toBe(4);
    expect(g.apto).toBe(false);
  });
});
