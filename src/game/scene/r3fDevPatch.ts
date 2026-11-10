// Dev-only: the TanStack devtools plugin adds `data-tsd-source="file:line"` to every JSX element,
// including R3F ones. R3F treats dashed props as nested paths (obj.data["tsd-source"]) and throws
// when `data` is missing, crashing hot reloads. Give three.js classes a plain `data` bag in dev.
import * as THREE from "three";

if (import.meta.env.DEV) {
  const protos: object[] = [THREE.EventDispatcher.prototype, THREE.Color.prototype, THREE.Fog.prototype, THREE.FogExp2.prototype, THREE.Vector2.prototype, THREE.Vector3.prototype, THREE.Euler.prototype];
  for (const p of protos) {
    if (Object.prototype.hasOwnProperty.call(p, "data")) continue;
    Object.defineProperty(p, "data", {
      configurable: true,
      get(this: { __tsdData?: Record<string, unknown> }) {
        return (this.__tsdData ??= {});
      },
      set(this: { __tsdData?: unknown }, v: unknown) {
        Object.defineProperty(this, "data", { value: v, writable: true, configurable: true, enumerable: true });
      },
    });
  }
}
