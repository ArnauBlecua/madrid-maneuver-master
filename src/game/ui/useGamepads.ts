// Polls the browser Gamepad API once per animation frame and feeds the Game.
import { useEffect, useRef, useState } from "react";
import type { Game } from "../sim/game";
import { isHeld, justPressed, padDisplayName, padFamily, readPad, type PadAction, type PadFamily } from "../input/gamepad";

export interface PadInfo {
  index: number;
  id: string;
  name: string;
  family: PadFamily;
  standard: boolean;
}

interface Options {
  game: Game;
  playing: () => boolean;
  onAction: (a: PadAction) => void;
  onConnect: (p: PadInfo) => void;
  onDisconnect: (p: PadInfo, wasInUse: boolean) => void;
}

export const gamepadSupported = () => typeof navigator !== "undefined" && typeof navigator.getGamepads === "function";

function info(g: Gamepad): PadInfo {
  return { index: g.index, id: g.id, name: padDisplayName(g.id), family: padFamily(g.id), standard: g.mapping === "standard" };
}

export function useGamepads({ game, playing, onAction, onConnect, onDisconnect }: Options) {
  const [pads, setPads] = useState<PadInfo[]>([]);
  const cb = useRef({ playing, onAction, onConnect, onDisconnect });
  cb.current = { playing, onAction, onConnect, onDisconnect };

  useEffect(() => {
    if (!gamepadSupported()) return;
    const known = new Map<number, PadInfo>();
    let prev: boolean[] = [];
    let activeIndex: number | null = null;
    let raf = 0;

    const clearPad = () => {
      game.pad = { steer: 0, throttle: 0, brake: 0, clutch: false, handbrake: false };
    };

    const sync = (list: (Gamepad | null)[]) => {
      const seen = new Set<number>();
      let changed = false;
      for (const g of list) {
        if (!g || !g.connected) continue;
        seen.add(g.index);
        if (!known.has(g.index)) {
          const p = info(g);
          known.set(g.index, p);
          changed = true;
          cb.current.onConnect(p);
        }
      }
      for (const [idx, p] of [...known]) {
        if (!seen.has(idx)) {
          known.delete(idx);
          changed = true;
          const wasInUse = idx === activeIndex;
          if (wasInUse) {
            activeIndex = null;
            prev = [];
            clearPad();
          }
          cb.current.onDisconnect(p, wasInUse);
        }
      }
      if (changed) setPads([...known.values()]);
    };

    const loop = () => {
      raf = requestAnimationFrame(loop);
      const list = navigator.getGamepads();
      sync(list);
      // prefer a pad with the standard layout
      const candidates = list.filter((g): g is Gamepad => !!g && g.connected);
      const pad = candidates.find((g) => g.mapping === "standard") ?? candidates[0];
      if (!pad) return;
      const s = readPad(pad);
      const live = cb.current.playing();
      const actions = justPressed(prev, s.pressed);
      prev = s.pressed;
      // any real input marks this pad as the one in use
      if (s.throttle > 0 || s.brake > 0 || s.steer !== 0 || actions.length) activeIndex = pad.index;
      if (!live) {
        if (actions.includes("pause")) cb.current.onAction("pause");
        clearPad();
        return;
      }
      if (game.paused) {
        clearPad();
        if (actions.includes("pause")) cb.current.onAction("pause");
        return;
      }
      game.pad = {
        steer: s.steer,
        throttle: s.throttle,
        brake: s.brake,
        clutch: isHeld(s.pressed, "clutch"),
        handbrake: isHeld(s.pressed, "handbrake"),
      };
      for (const a of actions) cb.current.onAction(a);
    };

    const onEvt = () => sync(navigator.getGamepads());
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
