import { tallyFaults, type FaultTally, type PracticePlan } from "../coach/plan";
// Browser-side helpers: speech, indicator tick, results history.
import type { CameraMode, ExamResult } from "../sim/game";
import type { TransmissionType } from "../sim/transmission";
import type { MapId } from "../sim/maps";
import type { ParkingKind } from "../sim/rules-config";
import { sanitizeQuality, type Quality } from "../graphics";

export interface Settings {
  transmission: TransmissionType;
  camera: CameraMode;
  forwardGears: 5 | 6;
  /** Driving area for practice and exams. */
  map: MapId;
  /** Parking practice: exercise, spot index and whether the visual guides are shown. */
  parkingKind: ParkingKind;
  parkingSpot: number;
  parkingGuides: boolean;
  /** Graphics quality preset. */
  quality: Quality;
}

const SETTINGS_KEY = "autoescuela3d.settings.v1";
export const DEFAULT_SETTINGS: Settings = { transmission: "manual", camera: "third", forwardGears: 5, map: "santcugat", parkingKind: "linea", parkingSpot: 0, parkingGuides: true, quality: "media" };

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const s = raw ? (JSON.parse(raw) as Partial<Settings>) : {};
    return {
      transmission: s.transmission === "automatic" ? "automatic" : s.transmission === "manual" ? "manual" : DEFAULT_SETTINGS.transmission,
      camera: s.camera === "first" ? "first" : s.camera === "third" ? "third" : DEFAULT_SETTINGS.camera,
      forwardGears: s.forwardGears === 6 ? 6 : 5,
      map: s.map === "circuito" || s.map === "barcelona" || s.map === "madrid" ? s.map : "santcugat",
      parkingKind: s.parkingKind === "bateria" || s.parkingKind === "salida" ? s.parkingKind : "linea",
      parkingSpot: Number.isInteger(s.parkingSpot) && s.parkingSpot! >= 0 && s.parkingSpot! < 10 ? s.parkingSpot! : 0,
      parkingGuides: s.parkingGuides !== false,
      quality: sanitizeQuality(s.quality),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}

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
  transmission?: TransmissionType;
  camera?: CameraMode;
  /** Per-type fault tallies (added with the AI practice plan; older entries lack it). */
  faults?: FaultTally[];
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
    transmission: r.transmission,
    camera: r.camera,
    faults: tallyFaults(r.violations),
  };
  const list = [entry, ...loadHistory()].slice(0, 50);
  localStorage.setItem(KEY, JSON.stringify(list));
  return list;
}

const PLAN_KEY = "autoescuela3d.plan.v1";

export interface SavedPlan {
  createdAt: string;
  examCount: number;
  plan: PracticePlan;
}

export function loadPlan(): SavedPlan | null {
  try {
    const raw = localStorage.getItem(PLAN_KEY);
    return raw ? (JSON.parse(raw) as SavedPlan) : null;
  } catch {
    return null;
  }
}

export function savePlan(p: SavedPlan) {
  try {
    localStorage.setItem(PLAN_KEY, JSON.stringify(p));
  } catch {
    /* storage full / unavailable */
  }
}

export function clearHistory() {
  localStorage.removeItem(KEY);
}

export function fmtTime(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
