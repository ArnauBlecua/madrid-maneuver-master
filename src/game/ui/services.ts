// Browser-side helpers: speech, indicator tick, results history.
import type { ExamResult } from "../sim/game";

let muted = false;
export function setMuted(m: boolean) {
  muted = m;
  if (m && typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}
export function isMuted() {
  return muted;
}

export function speak(text: string) {
  if (muted || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "es-ES";
  const voice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith("es"));
  if (voice) u.voice = voice;
  u.rate = 1.02;
  synth.speak(u);
}

let ctx: AudioContext | null = null;
export function tick(high: boolean) {
  if (muted || typeof window === "undefined") return;
  try {
    ctx ??= new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "square";
    o.frequency.value = high ? 1400 : 1000;
    g.gain.setValueAtTime(0.04, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.04);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.05);
  } catch {
    /* audio unavailable */
  }
}

export interface HistoryEntry {
  date: string;
  durationSec: number;
  apto: boolean;
  leve: number;
  deficiente: number;
  eliminatoria: number;
  total: number;
}

const KEY = "autoescuela3d.history.v1";

export function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as HistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveResult(r: ExamResult): HistoryEntry[] {
  const entry: HistoryEntry = {
    date: new Date().toISOString(),
    durationSec: Math.round(r.durationSec),
    apto: r.apto,
    leve: r.counts.leve,
    deficiente: r.counts.deficiente,
    eliminatoria: r.counts.eliminatoria,
    total: r.violations.length,
  };
  const list = [entry, ...loadHistory()].slice(0, 50);
  localStorage.setItem(KEY, JSON.stringify(list));
  return list;
}

export function clearHistory() {
  localStorage.removeItem(KEY);
}

export function fmtTime(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
