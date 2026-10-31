// Shared geometry helpers for the real-street scene.
import * as THREE from "three";
import { offsetPolyline } from "../sim/maps/network";
import type { Vec2 } from "../sim/world";

type P3 = Vec2 & { y?: number };

/** Surface geometry builder: upward-facing triangles (heights per vertex), UVs in world metres. */
export class Flat {
  pos: number[] = [];
  tri(a: P3, b: P3, c: P3) {
    // keep every triangle facing up
    const cross = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
    const [p, q] = cross > 0 ? [c, b] : [b, c];
    this.pos.push(a.x, a.y ?? 0, a.z, p.x, p.y ?? 0, p.z, q.x, q.y ?? 0, q.z);
  }
  /** Strip `hw` either side of a polyline; optional heights per point; `from`..`to` lateral range instead of ±hw. */
  ribbon(pts: Vec2[], hw: number, hs?: number[], from = -hw, to = hw) {
    if (pts.length < 2) return;
    const L = offsetPolyline(pts, from);
    const R = offsetPolyline(pts, to);
    const y = (i: number) => hs?.[i] ?? 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const l0 = { ...L[i]!, y: y(i) }, r0 = { ...R[i]!, y: y(i) }, l1 = { ...L[i + 1]!, y: y(i + 1) }, r1 = { ...R[i + 1]!, y: y(i + 1) };
      this.tri(l0, r0, r1);
      this.tri(l0, r1, l1);
    }
  }
  disc(c: Vec2, r: number, n = 14, y = 0) {
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2;
      const a1 = ((k + 1) / n) * Math.PI * 2;
      this.tri({ ...c, y }, { x: c.x + Math.cos(a0) * r, z: c.z + Math.sin(a0) * r, y }, { x: c.x + Math.cos(a1) * r, z: c.z + Math.sin(a1) * r, y });
    }
  }
  polygon(flat: number[]) {
    const contour: THREE.Vector2[] = [];
    for (let i = 0; i < flat.length; i += 2) contour.push(new THREE.Vector2(flat[i]!, flat[i + 1]!));
    for (const f of THREE.ShapeUtils.triangulateShape(contour, [])) {
      const [a, b, c] = f.map((i) => ({ x: contour[i]!.x, z: contour[i]!.y })) as [Vec2, Vec2, Vec2];
      this.tri(a, b, c);
    }
  }
  geometry(yOff: number) {
    const n = this.pos.length / 3;
    const p = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2);
    const nm = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const x = this.pos[i * 3]!;
      const y = this.pos[i * 3 + 1]!;
      const z = this.pos[i * 3 + 2]!;
      p.set([x, y + yOff, z], i * 3);
      uv.set([x, -z], i * 2);
      nm.set([0, 1, 0], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setAttribute("normal", new THREE.BufferAttribute(nm, 3));
    g.computeBoundingSphere();
    return g;
  }
}

/** Ground-level surfaces skip pixels where a cutting / trench mask was drawn (stencil = 1). */
export const GROUND_STENCIL = {
  stencilWrite: true,
  stencilRef: 1,
  stencilFunc: THREE.NotEqualStencilFunc,
  stencilFail: THREE.KeepStencilOp,
  stencilZFail: THREE.KeepStencilOp,
  stencilZPass: THREE.KeepStencilOp,
} as const;

