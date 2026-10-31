// Bridges, tunnels, cuttings, embankments and railways drawn from the network's heights (sim/maps/elevation.ts).
import { useMemo } from "react";
import * as THREE from "three";
import { RoadNetwork } from "../sim/maps/network";
import { ELEV } from "../sim/maps/elevation";
import type { Vec2 } from "../sim/world";
import { Flat } from "./SantCugatCity";
import { offsetPolyline } from "../sim/maps/network";

interface Way {
  pts: Vec2[];
  hs: number[];
  hw: number;
  tunnel: boolean;
  bridge: boolean;
  flatBridge: boolean;
  /** Urban street: pavements on raised sections. */
  urban: boolean;
  rail: boolean;
  /** Road id (roads) for "is this edge another carriageway" checks. */
  road: number;
}

/** Quad soup with per-face normals (materials are double-sided). */
class Quads {
  pos: number[] = [];
  nrm: number[] = [];
  quad(a: number[], b: number[], c: number[], d: number[]) {
    const ux = b[0]! - a[0]!, uy = b[1]! - a[1]!, uz = b[2]! - a[2]!;
    const vx = d[0]! - a[0]!, vy = d[1]! - a[1]!, vz = d[2]! - a[2]!;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    this.pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i < 6; i++) this.nrm.push(nx, ny, nz);
  }
  /** Axis-free box between two plan points (width across, from y0 to y1). */
  wallBox(ax: number, az: number, bx: number, bz: number, thick: number, y0: number, y1: number, ya0 = y0, yb0 = y0, ya1 = y1, yb1 = y1) {
    const len = Math.hypot(bx - ax, bz - az) || 1;
    const nx = (-(bz - az) / len) * (thick / 2);
    const nz = ((bx - ax) / len) * (thick / 2);
    const A = (s: number, y: number) => [ax + nx * s, y, az + nz * s];
    const B = (s: number, y: number) => [bx + nx * s, y, bz + nz * s];
    this.quad(A(1, ya0), B(1, yb0), B(1, yb1), A(1, ya1));
    this.quad(A(-1, ya0), A(-1, ya1), B(-1, yb1), B(-1, yb0));
    this.quad(A(1, ya1), B(1, yb1), B(-1, yb1), A(-1, ya1));
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nrm, 3));
    g.computeBoundingSphere();
    return g;
  }
}

function waysOf(net: RoadNetwork): Way[] {
  const out: Way[] = [];
  for (const r of net.roads) {
    const hs = r.nodes.map((n) => net.nodeH[n]!);
    if (!r.tunnel && !r.bridge && !r.flatBridge && hs.every((h) => Math.abs(h) < 0.05)) continue;
    const fast = r.kind.startsWith("motorway") || r.kind.startsWith("trunk");
    out.push({ pts: r.nodes.map((n) => net.nodes[n]!), hs, hw: r.hw, tunnel: r.tunnel, bridge: r.bridge, flatBridge: r.flatBridge, urban: !fast, rail: false, road: r.id });
  }
  for (const l of net.rails) {
    if (!l.tunnel && !l.bridge && l.hs.every((h) => Math.abs(h) < 0.05)) continue;
    out.push({ pts: l.pts, hs: l.hs, hw: 2.1, tunnel: l.tunnel, bridge: l.bridge, flatBridge: false, urban: false, rail: true, road: -1 });
  }
  return out;
}

function build(net: RoadNetwork) {
  const concrete = new Quads();
  const deck = new Quads();
  const tunnel = new Quads();
  const lights = new Quads();
  const pavement = new Flat();
  const mask = new Flat();
  const ways = waysOf(net);
  /** Another carriageway continues beyond this edge at height h (junction mouths, merging slip roads). */
  const open = (w: Way, x: number, z: number, h: number) => {
    if (w.rail) return false;
    const n = net.nearest(x, z, h);
    if (n && n.seg.road.id !== w.road && n.d <= n.seg.road.hw + 0.2) return true;
    const j = net.junctionAt(x, z, 0, h);
    return !!j;
  };
  const tunnelEnds = new Set<string>();
  const key = (p: Vec2) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`;
  for (const w of ways) if (w.tunnel) {
    tunnelEnds.add(key(w.pts[0]!) + (w.rail ? "r" : ""));
    tunnelEnds.add(key(w.pts[w.pts.length - 1]!) + (w.rail ? "r" : ""));
  }
  const endCount = new Map<string, number>();
  for (const w of ways) if (w.tunnel) for (const p of [w.pts[0]!, w.pts[w.pts.length - 1]!]) {
    const k = key(p) + (w.rail ? "r" : "");
    endCount.set(k, (endCount.get(k) ?? 0) + 1);
  }

  for (const w of ways) {
    const { pts, hs, hw } = w;
    const W = w.urban ? hw + 2.2 : hw + 0.6; // outer edge of the structure (pavement on urban streets)
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const ha = hs[i]!;
      const hb = hs[i + 1]!;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 0.05) continue;
      const tx = (b.x - a.x) / len;
      const tz = (b.z - a.z) / len;
      const nx = -tz;
      const nz = tx;
      const n = Math.max(1, Math.ceil(len / 4));
      const at = (u: number, off: number) => ({ x: a.x + tx * u + nx * off, z: a.z + tz * u + nz * off });
      const hAt = (u: number) => ha + ((hb - ha) * u) / len;

      if (w.tunnel) {
        const C = ELEV.TUNNEL_CLEAR;
        const o = hw + 0.4;
        for (let k = 0; k < n; k++) {
          const u0 = (len * k) / n, u1 = (len * (k + 1)) / n;
          const y0 = hAt(u0), y1 = hAt(u1);
          for (const s of [1, -1]) {
            const p0 = at(u0, o * s), p1 = at(u1, o * s);
            tunnel.quad([p0.x, y0, p0.z], [p1.x, y1, p1.z], [p1.x, y1 + C, p1.z], [p0.x, y0 + C, p0.z]);
            // strip lights along both sides of the ceiling
            const l0 = at(u0 + 0.4, (o - 1.2) * s), l1 = at(u1 - 0.4, (o - 1.2) * s);
            const lo0 = at(u0 + 0.4, (o - 1.5) * s), lo1 = at(u1 - 0.4, (o - 1.5) * s);
            lights.quad([l0.x, y0 + C - 0.05, l0.z], [l1.x, y1 + C - 0.05, l1.z], [lo1.x, y1 + C - 0.05, lo1.z], [lo0.x, y0 + C - 0.05, lo0.z]);
          }
          const l0 = at(u0, -o), r0 = at(u0, o), l1 = at(u1, -o), r1 = at(u1, o);
          tunnel.quad([l0.x, y0 + C, l0.z], [r0.x, y0 + C, r0.z], [r1.x, y1 + C, r1.z], [l1.x, y1 + C, l1.z]);
        }
        continue;
      }

      const depressed = Math.min(ha, hb) < -0.05;
      const raised = Math.max(ha, hb) > 0.05;
      if (depressed) {
        // cutting: hide the ground over it, retaining walls up to a parapet above ground
        const hsMask = [0.06, 0.06];
        mask.ribbon([a, b], hw + 0.6, hsMask, -(hw + 0.7), hw + 0.7);
        for (let k = 0; k < n; k++) {
          const u0 = (len * k) / n, u1 = (len * (k + 1)) / n;
          const y0 = hAt(u0), y1 = hAt(u1);
          for (const s of [1, -1]) {
            const o = (hw + 0.45) * s;
            const m = at((u0 + u1) / 2, (hw + 1.2) * s);
            if (open(w, m.x, m.z, (y0 + y1) / 2)) continue;
            const p0 = at(u0, o), p1 = at(u1, o);
            concrete.wallBox(p0.x, p0.z, p1.x, p1.z, 0.5, 0, 1, y0, y1, 1, 1);
          }
        }
      }
      if (raised) {
        const pinned = w.bridge && Math.min(ha, hb) > ELEV.BRIDGE_H * 0.6;
        for (let k = 0; k < n; k++) {
          const u0 = (len * k) / n, u1 = (len * (k + 1)) / n;
          const y0 = hAt(u0), y1 = hAt(u1);
          if (Math.max(y0, y1) < 0.05) continue;
          for (const s of [1, -1]) {
            const m = at((u0 + u1) / 2, (W + 0.5) * s);
            const mouth = open(w, m.x, m.z, (y0 + y1) / 2);
            const p0 = at(u0, W * s), p1 = at(u1, W * s);
            if (pinned) {
              // deck fascia; the underside is added below
              concrete.wallBox(p0.x, p0.z, p1.x, p1.z, 0.3, 0, 0, y0 - ELEV.DECK, y1 - ELEV.DECK, y0 + 0.05, y1 + 0.05);
            } else if (!mouth) {
              // embankment / ramp retaining wall down to the ground
              concrete.wallBox(p0.x, p0.z, p1.x, p1.z, 0.35, 0, 0, Math.min(0, y0), Math.min(0, y1), y0 + 0.05, y1 + 0.05);
            }
            if (!mouth) concrete.wallBox(p0.x, p0.z, p1.x, p1.z, 0.3, 0, 0, y0, y1, y0 + 1.0, y1 + 1.0); // parapet
          }
          if (w.urban && !w.rail) {
            // raised pavements beside the carriageway
            for (const s of [1, -1]) pavement.ribbon([a, b], 0, [ha + 0.14, hb + 0.14], s > 0 ? hw : -W, s > 0 ? W : -hw);
          }
          if (pinned) {
            const l0 = at(u0, -W), r0 = at(u0, W), l1 = at(u1, -W), r1 = at(u1, W);
            deck.quad([l0.x, y0 - ELEV.DECK, l0.z], [l1.x, y1 - ELEV.DECK, l1.z], [r1.x, y1 - ELEV.DECK, r1.z], [r0.x, y0 - ELEV.DECK, r0.z]);
          }
        }
        if (pinned) {
          // piers every ~22 m where the ground below is free (not on the road or railway it spans)
          for (let u = 6; u < len - 4; u += 22) {
            const c = at(u, 0);
            const y = hAt(u) - ELEV.DECK;
            if (y < 2) continue;
            if (net.surfaceAt(c.x, c.z, 0) === "road") continue;
            if (net.rails.some((r) => r.pts.some((p) => Math.abs(p.x - c.x) < 6 && Math.abs(p.z - c.z) < 6))) continue;
            const p0 = at(u - 0.6, -(hw * 0.7)), p1 = at(u - 0.6, hw * 0.7);
            const q0 = at(u + 0.6, -(hw * 0.7));
            const thick = Math.hypot(q0.x - p0.x, q0.z - p0.z);
            const m0 = at(u, -(hw * 0.7)), m1 = at(u, hw * 0.7);
            void p1;
            concrete.wallBox(m0.x, m0.z, m1.x, m1.z, thick, 0, y);
          }
        }
      }
      if (w.flatBridge && !raised) {
        // small bridge over a stream: low parapets
        for (const s of [1, -1]) {
          const p0 = at(0, (hw + 0.4) * s), p1 = at(len, (hw + 0.4) * s);
          concrete.wallBox(p0.x, p0.z, p1.x, p1.z, 0.3, 0, 0.95);
        }
      }
    }
    // tunnel portals where the tunnel opens into a cutting
    if (w.tunnel) {
      for (const [p, q, h] of [[pts[0]!, pts[1]!, hs[0]!], [pts[pts.length - 1]!, pts[pts.length - 2]!, hs[hs.length - 1]!]] as const) {
        if ((endCount.get(key(p) + (w.rail ? "r" : "")) ?? 0) > 1) continue; // tunnel continues in the next way
        const len = Math.hypot(q.x - p.x, q.z - p.z) || 1;
        const tx = (p.x - q.x) / len; // pointing out of the tunnel
        const tz = (p.z - q.z) / len;
        const nx = -tz, nz = tx;
        const o = hw + 0.4;
        const C = ELEV.TUNNEL_CLEAR;
        const E = hw + 3;
        const P = (off: number, y: number, out = 0) => [p.x + nx * off + tx * out, y, p.z + nz * off + tz * out];
        // head wall around the opening (face towards the cutting), with a thickness
        for (const out of [0, -0.6]) {
          concrete.quad(P(-E, h + C, out), P(E, h + C, out), P(E, 1.2, out), P(-E, 1.2, out));
          concrete.quad(P(-E, h - 0.5, out), P(-o, h - 0.5, out), P(-o, h + C, out), P(-E, h + C, out));
          concrete.quad(P(o, h - 0.5, out), P(E, h - 0.5, out), P(E, h + C, out), P(o, h + C, out));
        }
        concrete.quad(P(-E, 1.2, 0), P(E, 1.2, 0), P(E, 1.2, -0.6), P(-E, 1.2, -0.6));
      }
    }
  }
  return {
    concrete: concrete.geometry(),
    deck: deck.geometry(),
    tunnel: tunnel.geometry(),
    lights: lights.geometry(),
    pavement: pavement.geometry(0),
    mask: mask.geometry(0),
  };
}

/** Railway lines: ballast bed and two rails following the line's heights (tunnels hidden underground). */
function buildRails(net: RoadNetwork) {
  const ballast = new Flat();
  const steel = new Flat();
  for (const l of net.rails) {
    if (l.pts.length < 2) continue;
    const hs = l.hs.map((h) => h + 0.06);
    ballast.ribbon(l.pts, 1.7, hs);
    const rh = l.hs.map((h) => h + 0.22);
    for (const s of [0.72, -0.72]) {
      const c = offsetPolyline(l.pts, s);
      steel.ribbon(c, 0.05, rh);
    }
  }
  return { ballast: ballast.geometry(0), steel: steel.geometry(0) };
}

export function Structures({ net }: { net: RoadNetwork }) {
  const g = useMemo(() => build(net), [net]);
  const rails = useMemo(() => buildRails(net), [net]);
  const mats = useMemo(
    () => ({
      concrete: new THREE.MeshStandardMaterial({ color: "#bdb7ab", roughness: 0.92, side: THREE.DoubleSide }),
      deck: new THREE.MeshStandardMaterial({ color: "#8f8a82", roughness: 0.95, side: THREE.DoubleSide }),
      tunnel: new THREE.MeshStandardMaterial({ color: "#a29d93", roughness: 0.7, side: THREE.DoubleSide }),
      lights: new THREE.MeshStandardMaterial({ color: "#fff6dc", emissive: "#ffe9b0", emissiveIntensity: 2.2, side: THREE.DoubleSide }),
      pavement: new THREE.MeshStandardMaterial({ color: "#cfc7b8", roughness: 0.9 }),
      mask: new THREE.MeshBasicMaterial({
        colorWrite: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        stencilWrite: true,
        stencilRef: 1,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilZPass: THREE.ReplaceStencilOp,
        stencilZFail: THREE.ReplaceStencilOp,
      }),
      ballast: new THREE.MeshStandardMaterial({ color: "#7d766c", roughness: 1 }),
      steel: new THREE.MeshStandardMaterial({ color: "#9aa0a6", metalness: 0.8, roughness: 0.35 }),
    }),
    [],
  );
  return (
    <>
      {/* drawn before the ground so the ground skips cuttings (stencil) */}
      <mesh geometry={g.mask} material={mats.mask} renderOrder={-0.5} frustumCulled={false} />
      <mesh geometry={g.concrete} material={mats.concrete} castShadow receiveShadow />
      <mesh geometry={g.deck} material={mats.deck} castShadow receiveShadow />
      <mesh geometry={g.tunnel} material={mats.tunnel} castShadow receiveShadow />
      <mesh geometry={g.lights} material={mats.lights} />
      <mesh geometry={g.pavement} material={mats.pavement} receiveShadow />
      <mesh geometry={rails.ballast} material={mats.ballast} receiveShadow />
      <mesh geometry={rails.steel} material={mats.steel} />
    </>
  );
}

export { RoadNetwork };
