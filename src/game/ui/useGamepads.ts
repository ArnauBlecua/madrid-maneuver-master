// Polls every hardware provider once per animation frame and feeds the Game through the
// shared input layer (gamepads, steering wheels, pedals and shifters alike).
import { useEffect, useRef, useState } from "react";
import type { Game } from "../sim/game";
import { padFamily, type PadAction, type PadFamily } from "../input/gamepad";
import { boundDeviceIds, looksLikeWheel, newlyHeld, resolveInput, type RawDevice } from "../input/hardware";
import { gamepadApiProvider, getHardwareConfig, listDevices } from "./hardwareStore";
import { getPadOptions } from "./controlsStore";

export interface PadInfo {
  index: number;
  id: string;
  name: string;
  family: PadFamily;
  standard: boolean;
  wheel: boolean;
}

interface Options {
  game: Game;
  playing: () => boolean;
  onAction: (a: PadAction) => void;
  onConnect: (p: PadInfo) => void;
  onDisconnect: (p: PadInfo, wasInUse: boolean) => void;
}

export const gamepadSupported = () => gamepadApiProvider.available();

function info(d: RawDevice): PadInfo {
  return {
    index: d.index,
    id: d.id,
    name: d.name,
    family: padFamily(d.id),
    standard: d.mapping === "standard",
    wheel: looksLikeWheel(d.id) || boundDeviceIds(getHardwareConfig()).has(d.id),
  };
}

const keyOf = (d: { id: string; index: number }) => `${d.index}|${d.id}`;

export function useGamepads({ game, playing, onAction, onConnect, onDisconnect }: Options) {
  const [pads, setPads] = useState<PadInfo[]>([]);
  const cb = useRef({ playing, onAction, onConnect, onDisconnect });
  cb.current = { playing, onAction, onConnect, onDisconnect };

  useEffect(() => {
    if (!gamepadSupported()) return;
    const known = new Map<string, PadInfo>();
    let prevHeld = new Set<PadAction>();
    const inUse = new Set<string>();
    let raf = 0;

    const clearPad = () => {
      game.pad = { steer: 0, throttle: 0, brake: 0, clutch: false, handbrake: false };
    };

    const sync = (devices: RawDevice[]) => {
      const seen = new Set<string>();
      let changed = false;
      for (const d of devices) {
        const k = keyOf(d);
        seen.add(k);
        if (!known.has(k)) {
          const p = info(d);
          known.set(k, p);
          changed = true;
          cb.current.onConnect(p);
        }
      }
      for (const [k, p] of [...known]) {
        if (seen.has(k)) continue;
        known.delete(k);
        changed = true;
        const wasInUse = inUse.delete(k);
        if (wasInUse) {
          prevHeld = new Set();
          clearPad();
        }
        cb.current.onDisconnect(p, wasInUse);
      }
      if (changed) setPads([...known.values()]);
    };

    const loop = () => {
      raf = requestAnimationFrame(loop);
      const devices = listDevices();
      sync(devices);
      if (!devices.length) return;
      const cfg = getHardwareConfig();
      const r = resolveInput(devices, cfg, getPadOptions());
      const actions = newlyHeld(prevHeld, r.held);
      prevHeld = r.held;

      // remember which devices are actually driving, so unplugging them pauses safely
      const i = r.input;
      if (r.wheelActive) {
        const ids = boundDeviceIds(cfg);
        for (const d of devices) if (ids.has(d.id)) inUse.add(keyOf(d));
      }
      if (r.padIndex !== null && (i.throttle > 0 || i.brake > 0 || i.steer !== 0 || actions.length)) {
        const d = devices.find((x) => x.index === r.padIndex);
        if (d) inUse.add(keyOf(d));
      }

      if (!cb.current.playing() || game.paused) {
        clearPad();
        if (actions.includes("pause")) cb.current.onAction("pause");
        return;
      }
      game.pad = i;
      for (const a of actions) cb.current.onAction(a);
    };

    const onEvt = () => sync(listDevices());
    window.addEventListener("gamepadconnected", onEvt);
    window.addEventListener("gamepaddisconnected", onEvt);
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("gamepadconnected", onEvt);
      window.removeEventListener("gamepaddisconnected", onEvt);
      clearPad();
    };
  }, [game]);

  return pads;
}
