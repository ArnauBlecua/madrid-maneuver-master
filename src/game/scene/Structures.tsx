// Bridges, tunnels, cuttings, embankments and railways drawn from the network's heights (sim/maps/elevation.ts).
import { useMemo } from "react";
import * as THREE from "three";
import { RoadNetwork } from "../sim/maps/network";
import { ELEV } from "../sim/maps/elevation";
import type { Vec2 } from "../sim/world";
import { Flat } from "./geom";
import { offsetPolyline, RAILWAY } from "../sim/maps/network";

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

/** New Jersey safety barrier profile: (distance in from the outer face, height), inner face first. */
const JERSEY: [number, number][] = [
  [0.6, 0],
  [0.55, 0.075],
  [0.42, 0.33],
  [0.21, 0.81],
  [0.06, 0.81],
  [0, 0.81],
  [0, 0],
];

/** Tunnel cross-section: vertical side walls up to SPRING, then an elliptical vault up to TUNNEL_CLEAR. */
const SPRING = 2.6;
const VAULT_SEGS = 10;

function build(net: RoadNetwork) {
  const concrete = new Quads();
  const deck = new Quads();
  const tile = new Quads(); // light tiled lower walls inside tunnels
  const vault = new Quads(); // darker sprayed-concrete vault
  const lights = new Quads();
  const sos = new Quads(); // green emergency niche signs
  const metal = new Quads(); // railings
  const slope = new Quads(); // grassed embankment slopes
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
  const key = (p: Vec2) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`;
  const endCount = new Map<string, number>();
  for (const w of ways) if (w.tunnel) for (const p of [w.pts[0]!, w.pts[w.pts.length - 1]!]) {
    const k = key(p) + (w.rail ? "r" : "");
    endCount.set(k, (endCount.get(k) ?? 0) + 1);
  }
  /** Arch point of the tunnel section: lateral offset and height above the road for parameter t (0 = right base … 1 = left base). */
  const archAt = (o: number, t: number): [number, number] => {
    const C = ELEV.TUNNEL_CLEAR;
    const th = t * Math.PI;
    return [o * Math.cos(th), SPRING + (C - SPRING) * Math.sin(th)];
  };

  for (const w of ways) {
    const { pts, hs, hw } = w;
    const fast = !w.urban && !w.rail;
    const W = w.urban ? hw + 2.2 : hw + 0.6; // outer edge of the structure (pavement on urban streets)
    let acc = 0; // distance along the way (emergency signs, railing posts)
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
      const acc0 = acc;
      acc += len;

      if (w.tunnel) {
        const o = hw + 0.4;
        // shallow stretch near a portal (the ramp is still above the vault's cover): open the ground so the
        // entrance reads as a trench instead of the flat ground hiding the road
        if (Math.max(ha, hb) > -(ELEV.TUNNEL_CLEAR + 1.2)) mask.ribbon([a, b], o + 0.3, [0.06, 0.06], -(o + 0.4), o + 0.4);
        for (let k = 0; k < n; k++) {
          const u0 = (len * k) / n, u1 = (len * (k + 1)) / n;
          const y0 = hAt(u0), y1 = hAt(u1);
          const P = (u: number, y: number, off: number) => {
            const q = at(u, off);
            return [q.x, y, q.z];
          };
          // side walls: light tiles up to the springing line
          for (const s of [1, -1]) {
            tile.quad(P(u0, y0, o * s), P(u1, y1, o * s), P(u1, y1 + SPRING, o * s), P(u0, y0 + SPRING, o * s));
            // kerb / maintenance walkway along the foot of the wall
            concrete.wallBox(at(u0, (o - 0.45) * s).x, at(u0, (o - 0.45) * s).z, at(u1, (o - 0.45) * s).x, at(u1, (o - 0.45) * s).z, 0.9, 0, 0, y0, y1, y0 + 0.25, y1 + 0.25);
          }
          // vault
          for (let v = 0; v < VAULT_SEGS; v++) {
            const [xa, ya] = archAt(o, v / VAULT_SEGS);
            const [xb, yb] = archAt(o, (v + 1) / VAULT_SEGS);
            vault.quad(P(u0, y0 + ya, xa), P(u1, y1 + ya, xa), P(u1, y1 + yb, xb), P(u0, y0 + yb, xb));
          }
          // two rows of lights high on the vault, in short fittings with gaps
          for (const t of [0.3, 0.7]) {
            const [xl, yl] = archAt(o - 0.08, t);
            const da = 0.35 * Math.sign(xl);
            lights.quad(P(u0 + 0.6, y0 + yl, xl), P(u1 - 0.6, y1 + yl, xl), P(u1 - 0.6, y1 + yl + 0.05, xl - da), P(u0 + 0.6, y0 + yl + 0.05, xl - da));
          }
        }
        // emergency niches (SOS) every 150 m on the right-hand wall
        for (let d = Math.ceil(acc0 / 150) * 150; d < acc; d += 150) {
          const u = d - acc0;
          const y = hAt(u);
          for (const s of [1, -1]) {
            const p0 = at(u - 0.4, (o - 0.03) * s), p1 = at(u + 0.4, (o - 0.03) * s);
            sos.quad([p0.x, y + 2.0, p0.z], [p1.x, y + 2.0, p1.z], [p1.x, y + 2.55, p1.z], [p0.x, y + 2.55, p0.z]);
          }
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
              // deck edge: a cornice slightly proud of the fascia, then the fascia down to the soffit
              concrete.wallBox(p0.x, p0.z, p1.x, p1.z, 0.3, 0, 0, y0 - ELEV.DECK, y1 - ELEV.DECK, y0 - 0.25, y1 - 0.25);
              const c0 = at(u0, (W + 0.12) * s), c1 = at(u1, (W + 0.12) * s);
              concrete.wallBox(c0.x, c0.z, c1.x, c1.z, 0.3, 0, 0, y0 - 0.25, y1 - 0.25, y0 + 0.05, y1 + 0.05);
            } else if (!mouth) {
              // embankment: grassed slope on open ground (motorways), retaining wall in town or where space is short
              const H = Math.max(y0, y1);
              const foot = (W + H * 1.6) * s;
              const fm = at((u0 + u1) / 2, foot);
              const fh = at((u0 + u1) / 2, (W + H * 0.8) * s);
              const room =
                fast && H < 7 && net.surfaceAt(fm.x, fm.z, 0) !== "road" && net.surfaceAt(fh.x, fh.z, 0) !== "road" &&
                !net.pushOut(fm.x, fm.z, 0.5, 0) && !net.pushOut(fh.x, fh.z, 0.5, 0);
              if (room) {
                const f0 = at(u0, (W + y0 * 1.6) * s), f1 = at(u1, (W + y1 * 1.6) * s);
                slope.quad([p0.x, y0 + 0.02, p0.z], [p1.x, y1 + 0.02, p1.z], [f1.x, 0.02, f1.z], [f0.x, 0.02, f0.z]);
              } else concrete.wallBox(p0.x, p0.z, p1.x, p1.z, 0.35, 0, 0, Math.min(0, y0), Math.min(0, y1), y0 + 0.05, y1 + 0.05);
            }
            if (mouth) continue;
            if (fast) {
              // New Jersey barrier with its inner face towards the traffic
              for (let q = 0; q < JERSEY.length - 1; q++) {
                const [da, ya] = JERSEY[q]!;
                const [db, yb] = JERSEY[q + 1]!;
                const A0 = at(u0, (W - da) * s), A1 = at(u1, (W - da) * s), B0 = at(u0, (W - db) * s), B1 = at(u1, (W - db) * s);
                concrete.quad([A0.x, y0 + ya, A0.z], [A1.x, y1 + ya, A1.z], [B1.x, y1 + yb, B1.z], [B0.x, y0 + yb, B0.z]);
              }
              if (pinned) {
                // anti-throw railing on top of the barrier over the road below
                const r0 = at(u0, (W - 0.1) * s), r1 = at(u1, (W - 0.1) * s);
                metal.wallBox(r0.x, r0.z, r1.x, r1.z, 0.06, 0, 0, y0 + 1.75, y1 + 1.75, y0 + 1.82, y1 + 1.82);
              }
            } else {
              // town bridges / ramps: low concrete kerb with a steel railing on it
              concrete.wallBox(p0.x, p0.z, p1.x, p1.z, 0.35, 0, 0, y0, y1, y0 + 0.45, y1 + 0.45);
              metal.wallBox(p0.x, p0.z, p1.x, p1.z, 0.07, 0, 0, y0 + 1.08, y1 + 1.08, y0 + 1.15, y1 + 1.15);
              metal.wallBox(p0.x, p0.z, p1.x, p1.z, 0.03, 0, 0, y0 + 0.75, y1 + 0.75, y0 + 0.78, y1 + 0.78);
            }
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
        // railing posts every 1.6 m on town structures
        if (!fast) {
          for (let d = Math.ceil(acc0 / 1.6) * 1.6; d < acc; d += 1.6) {
            const u = d - acc0;
            const y = hAt(u);
            if (y < 0.3) continue;
            for (const s of [1, -1]) {
              const m = at(u, (W + 0.5) * s);
              if (open(w, m.x, m.z, y)) continue;
              const p = at(u, W * s);
              metal.wallBox(p.x - tx * 0.03, p.z - tz * 0.03, p.x + tx * 0.03, p.z + tz * 0.03, 0.06, 0, 0, y + 0.45, y + 0.45, y + 1.1, y + 1.1);
            }
          }
        }
        if (pinned) {
          // piers every ~22 m where the ground below is free: round columns under a crosshead
          for (let u = 6; u < len - 4; u += 22) {
            const c = at(u, 0);
            const y = hAt(u) - ELEV.DECK;
            if (y < 2) continue;
            if (net.surfaceAt(c.x, c.z, 0) === "road") continue;
            if (net.rails.some((r) => r.pts.some((p) => Math.abs(p.x - c.x) < 6 && Math.abs(p.z - c.z) < 6))) continue;
            const span = hw * 0.75;
            const m0 = at(u, -(span + 0.6)), m1 = at(u, span + 0.6);
            concrete.wallBox(m0.x, m0.z, m1.x, m1.z, 1.4, 0, 0, y - 1, y - 1, y, y); // crosshead
            const cols = hw > 5 ? 3 : 2;
            for (let q = 0; q < cols; q++) {
              const off = -span + (2 * span * q) / (cols - 1);
              const cc = at(u, off);
              column(concrete, cc.x, cc.z, 0.55, 0, y - 1);
            }
          }
        }
      }
      if (w.flatBridge && !raised) {
        // small bridge over a stream: low parapets with a railing
        for (const s of [1, -1]) {
          const p0 = at(0, (hw + 0.4) * s), p1 = at(len, (hw + 0.4) * s);
          concrete.wallBox(p0.x, p0.z, p1.x, p1.z, 0.3, 0, 0.6);
          metal.wallBox(p0.x, p0.z, p1.x, p1.z, 0.06, 1.05, 1.12);
        }
      }
    }
    // tunnel portals where the tunnel opens into a cutting: head wall with an arched opening
    if (w.tunnel) {
      for (const [p, q, h] of [[pts[0]!, pts[1]!, hs[0]!], [pts[pts.length - 1]!, pts[pts.length - 2]!, hs[hs.length - 1]!]] as const) {
        const len = Math.hypot(q.x - p.x, q.z - p.z) || 1;
        const tx = (p.x - q.x) / len; // pointing out of the tunnel
        const tz = (p.z - q.z) / len;
        const nx = -tz, nz = tx;
        const o = hw + 0.4;
        if ((endCount.get(key(p) + (w.rail ? "r" : "")) ?? 0) > 1) {
          // tunnel continues in the next way (maybe wider or narrower): a ring closes the seam between the sections
          const R = (off: number, y: number) => [p.x + nx * off, y, p.z + nz * off];
          for (let v = 0; v < VAULT_SEGS; v++) {
            const [xa, ya] = archAt(o, v / VAULT_SEGS);
            const [xb, yb] = archAt(o, (v + 1) / VAULT_SEGS);
            const [xc, yc] = archAt(o + 1.5, (v + 1) / VAULT_SEGS);
            const [xd, yd] = archAt(o + 1.5, v / VAULT_SEGS);
            vault.quad(R(xa, h + ya), R(xb, h + yb), R(xc, h + yc + 0.6), R(xd, h + yd + 0.6));
          }
          for (const sg of [1, -1]) tile.quad(R(o * sg, h), R((o + 1.5) * sg, h), R((o + 1.5) * sg, h + SPRING + 0.6), R(o * sg, h + SPRING));
          continue;
        }
        const E = hw + 3;
        const top = Math.max(1.2, h + ELEV.TUNNEL_CLEAR + 0.8);
        const P = (off: number, y: number, out = 0) => [p.x + nx * off + tx * out, y, p.z + nz * off + tz * out];
        for (const out of [0.4, -0.6]) {
          // side panels beside the opening
          concrete.quad(P(-E, h - 0.5, out), P(-o, h - 0.5, out), P(-o, top, out), P(-E, top, out));
          concrete.quad(P(o, h - 0.5, out), P(E, h - 0.5, out), P(E, top, out), P(o, top, out));
          // wall from the crown of the arch up to the top
          concrete.quad(P(o, h + ELEV.TUNNEL_CLEAR, out), P(o, top, out), P(-o, top, out), P(-o, h + ELEV.TUNNEL_CLEAR, out));
        }
        // fill between the arch and the rectangle above it (both faces) and the arch soffit through the wall
        for (let v = 0; v < VAULT_SEGS; v++) {
          const [xa, ya] = archAt(o, v / VAULT_SEGS);
          const [xb, yb] = archAt(o, (v + 1) / VAULT_SEGS);
          for (const out of [0.41, -0.61]) concrete.quad(P(xa, h + ya, out), P(xb, h + yb, out), P(xb, h + ELEV.TUNNEL_CLEAR, out), P(xa, h + ELEV.TUNNEL_CLEAR, out));
          concrete.quad(P(xa, h + ya, 0.4), P(xb, h + yb, 0.4), P(xb, h + yb, -0.6), P(xa, h + ya, -0.6));
        }
        concrete.quad(P(-E, top, 0.4), P(E, top, 0.4), P(E, top, -0.6), P(-E, top, -0.6));
      }
    }
  }
  return {
    concrete: concrete.geometry(),
    deck: deck.geometry(),
    tile: tile.geometry(),
    vault: vault.geometry(),
    lights: lights.geometry(),
    sos: sos.geometry(),
    metal: metal.geometry(),
    slope: slope.geometry(),
    pavement: pavement.geometry(0),
    mask: mask.geometry(0),
  };
}

/** Octagonal column from y0 to y1. */
function column(q: Quads, x: number, z: number, r: number, y0: number, y1: number) {
  const N = 8;
  for (let k = 0; k < N; k++) {
    const a0 = (k / N) * Math.PI * 2, a1 = ((k + 1) / N) * Math.PI * 2;
    const p0 = [x + Math.cos(a0) * r, z + Math.sin(a0) * r], p1 = [x + Math.cos(a1) * r, z + Math.sin(a1) * r];
    q.quad([p0[0]!, y0, p0[1]!], [p1[0]!, y0, p1[1]!], [p1[0]!, y1, p1[1]!], [p0[0]!, y1, p0[1]!]);
  }
}

/** Railways: ballast, sleepers, rails and safety fences following the same collision corridor. */
function buildRails(net: RoadNetwork) {
  const ballast = new Flat();
  const steel = new Flat();
  const sleepers = new Flat();
  const fence = new Quads();
  for (const l of net.rails) {
    if (l.pts.length < 2) continue;
    const hs = l.hs.map((h) => h + 0.06);
    ballast.ribbon(l.pts, 1.7, hs);
    const rh = l.hs.map((h) => h + 0.22);
    for (const s of [0.72, -0.72]) {
      const c = offsetPolyline(l.pts, s);
      steel.ribbon(c, 0.05, rh);
    }
    for (let i = 0; i < l.pts.length - 1; i++) {
      const a = l.pts[i]!;
      const b = l.pts[i + 1]!;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 0.05) continue;
      const tx = (b.x - a.x) / len, tz = (b.z - a.z) / len;
      const nx = -tz, nz = tx;
      const at = (u: number, off = 0) => ({ x: a.x + tx * u + nx * off, z: a.z + tz * u + nz * off });
      const hAt = (u: number) => l.hs[i]! + ((l.hs[i + 1]! - l.hs[i]!) * u) / len;
      for (let u = 0.5; u < len; u += 1.35) {
        const p0 = at(u - 0.11), p1 = at(u + 0.11);
        sleepers.ribbon([p0, p1], 1.18, [hAt(u) + 0.12, hAt(u) + 0.12]);
      }
      if (l.tunnel) continue;
      for (const side of [-1, 1]) {
        for (let u0 = 0; u0 < len; u0 += 4) {
          const u1 = Math.min(len, u0 + 4);
          const p0 = at(u0, RAILWAY.FENCE_OFFSET * side), p1 = at(u1, RAILWAY.FENCE_OFFSET * side);
          const mid = at((u0 + u1) / 2, RAILWAY.FENCE_OFFSET * side);
          const y0 = hAt(u0), y1 = hAt(u1), ym = hAt((u0 + u1) / 2);
          if (net.surfaceAt(mid.x, mid.z, ym) === "road") continue;
          fence.wallBox(p0.x, p0.z, p0.x + tx * 0.06, p0.z + tz * 0.06, 0.06, 0, 0, y0, y0, y0 + RAILWAY.FENCE_HEIGHT, y0 + RAILWAY.FENCE_HEIGHT);
          fence.wallBox(p0.x, p0.z, p1.x, p1.z, 0.045, 0, 0, y0 + 0.55, y1 + 0.55, y0 + 0.59, y1 + 0.59);
          fence.wallBox(p0.x, p0.z, p1.x, p1.z, 0.045, 0, 0, y0 + 1.08, y1 + 1.08, y0 + 1.13, y1 + 1.13);
        }
      }
    }
  }
  return { ballast: ballast.geometry(0), steel: steel.geometry(0), sleepers: sleepers.geometry(0), fence: fence.geometry() };
}

export function Structures({ net }: { net: RoadNetwork }) {
  const g = useMemo(() => build(net), [net]);
  const rails = useMemo(() => buildRails(net), [net]);
  const mats = useMemo(
    () => ({
      concrete: new THREE.MeshStandardMaterial({ color: "#bdb7ab", roughness: 0.92, side: THREE.DoubleSide }),
      deck: new THREE.MeshStandardMaterial({ color: "#8f8a82", roughness: 0.95, side: THREE.DoubleSide }),
      tile: new THREE.MeshStandardMaterial({ color: "#e4e2da", roughness: 0.35, side: THREE.DoubleSide }),
      vault: new THREE.MeshStandardMaterial({ color: "#5d5a55", roughness: 0.95, side: THREE.DoubleSide }),
      lights: new THREE.MeshStandardMaterial({ color: "#fff6dc", emissive: "#ffe2a0", emissiveIntensity: 2.4, side: THREE.DoubleSide }),
      sos: new THREE.MeshStandardMaterial({ color: "#1f9d55", emissive: "#22b35e", emissiveIntensity: 1.4, side: THREE.DoubleSide }),
      metal: new THREE.MeshStandardMaterial({ color: "#7e858c", metalness: 0.6, roughness: 0.45, side: THREE.DoubleSide }),
      slope: new THREE.MeshStandardMaterial({ color: "#6f8a4c", roughness: 1, side: THREE.DoubleSide }),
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
      sleepers: new THREE.MeshStandardMaterial({ color: "#625d56", roughness: 0.95 }),
    }),
    [],
  );
  return (
    <>
      {/* drawn before the ground so the ground skips cuttings (stencil) */}
      <mesh geometry={g.mask} material={mats.mask} renderOrder={-0.5} frustumCulled={false} />
      <mesh geometry={g.concrete} material={mats.concrete} castShadow receiveShadow />
      <mesh geometry={g.deck} material={mats.deck} castShadow receiveShadow />
      <mesh geometry={g.tile} material={mats.tile} receiveShadow />
      <mesh geometry={g.vault} material={mats.vault} castShadow receiveShadow />
      <mesh geometry={g.lights} material={mats.lights} />
      <mesh geometry={g.sos} material={mats.sos} />
      <mesh geometry={g.metal} material={mats.metal} castShadow />
      <mesh geometry={g.slope} material={mats.slope} receiveShadow />
      <mesh geometry={g.pavement} material={mats.pavement} receiveShadow />
      <mesh geometry={rails.ballast} material={mats.ballast} receiveShadow />
      <mesh geometry={rails.sleepers} material={mats.sleepers} receiveShadow />
      <mesh geometry={rails.steel} material={mats.steel} />
      <mesh geometry={rails.fence} material={mats.metal} castShadow />
    </>
  );
}

