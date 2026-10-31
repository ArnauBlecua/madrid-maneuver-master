import { useEffect, useState } from "react";
// Browser storage for the player's remapped controls and steering settings.
import { defaultControls, padTuning, sanitizeControls, type ControlsConfig } from "../input/controls";
import type { PadOptions } from "../input/hardware";

const KEY = "autoescuela3d.controls.v1";
let current: ControlsConfig | null = null;
let padOpts: PadOptions | null = null;
const listeners = new Set<(c: ControlsConfig) => void>();

export function getControls(): ControlsConfig {
  if (!current) {
    try {
      const raw = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
      current = sanitizeControls(raw ? JSON.parse(raw) : null);
    } catch {
      current = defaultControls();
    }
  }
  return current;
}

export function setControls(c: ControlsConfig) {
  current = sanitizeControls(c);
  padOpts = null;
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* storage unavailable: keep for this session */
  }
  for (const l of listeners) l(current);
}

/** Pad bindings + stick tuning, cached until the controls change (read every frame). */
export function getPadOptions(): PadOptions {
  if (!padOpts) {
    const c = getControls();
    padOpts = { bindings: c.pad, tuning: padTuning(c.steering) };
  }
  return padOpts;
}

export function onControls(l: (c: ControlsConfig) => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useControls(): ControlsConfig {
  const [c, setC] = useState(() => getControls());
  useEffect(() => onControls(setC), []);
  return c;
}
