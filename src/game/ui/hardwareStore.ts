// Browser side of the hardware layer: the Gamepad API provider and the saved configuration.
import { padDisplayName } from "../input/gamepad";
import { defaultHardwareConfig, sanitizeConfig, type HardwareConfig, type RawDevice, type RawDeviceProvider } from "../input/hardware";

const KEY = "autoescuela3d.hardware.v1";

export const gamepadApiProvider: RawDeviceProvider = {
  name: "Gamepad API del navegador",
  available: () => typeof navigator !== "undefined" && typeof navigator.getGamepads === "function",
  list(): RawDevice[] {
    if (!this.available()) return [];
    const out: RawDevice[] = [];
    for (const g of navigator.getGamepads()) {
      if (!g || !g.connected) continue;
      out.push({
        id: g.id,
        index: g.index,
        name: padDisplayName(g.id),
        mapping: g.mapping,
        source: "gamepad-api",
        axes: g.axes,
        buttons: g.buttons.map((b) => ({ pressed: b.pressed, value: b.value })),
      });
    }
    return out;
  },
};

/** Providers in priority order. A native hardware bridge would be appended here. */
export const providers: RawDeviceProvider[] = [gamepadApiProvider];

export function listDevices(): RawDevice[] {
  return providers.flatMap((p) => (p.available() ? p.list() : []));
}

let current: HardwareConfig | null = null;
const listeners = new Set<(c: HardwareConfig) => void>();

export function getHardwareConfig(): HardwareConfig {
  if (!current) {
    try {
      const raw = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
      current = raw ? sanitizeConfig(JSON.parse(raw)) : defaultHardwareConfig();
    } catch {
      current = defaultHardwareConfig();
    }
  }
  return current;
}

export function setHardwareConfig(c: HardwareConfig) {
  current = c;
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    /* storage unavailable */
  }
  for (const l of listeners) l(c);
}

export function onHardwareConfig(l: (c: HardwareConfig) => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
