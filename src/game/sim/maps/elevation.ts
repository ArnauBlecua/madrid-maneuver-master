// Vertical profile of real road / rail graphs from OpenStreetMap bridge and tunnel tags (pure TypeScript).
// OSM has no surveyed heights: bridges are lifted to a standard deck height where they really cross a road
// or railway, tunnels are lowered to a standard depth, and both ramp back to ground level at a fixed grade.

export const ELEV = {
  /** Deck surface above the road / railway below: 5 m clearance (Spanish standard over roads) + 1.5 m deck. */
  BRIDGE_H: 6.5,
  /** Motorway tunnels: 5 m clearance + 2 m cover. */
  TUNNEL_D: 7,
  /** Urban underpasses: 4.5 m clearance + 1.5 m cover. */
  TUNNEL_D_URBAN: 6,
  /** Maximum ramp grades towards ground level. */
  GRADE_FAST: 0.04,
  GRADE_URBAN: 0.07,
  GRADE_RAIL: 0.025,
  /** Two carriageways further apart than this vertically are on different levels. */
  LEVEL_TOL: 2.5,
  /** Inner height of a tunnel above its road surface. */
  TUNNEL_CLEAR: 5.2,
  /** Bridge deck thickness (under the road surface). */
  DECK: 1.2,
};

export interface GraphEdge {
  a: number;
  b: number;
  len: number;
  grade: number;
}

/** Tiny binary max-heap of [priority, node]. */
class MaxHeap {
  private a: [number, number][] = [];
  get size() {
    return this.a.length;
  }
  push(p: number, v: number) {
    const a = this.a;
    a.push([p, v]);
    let i = a.length - 1;
    while (i > 0) {
      const j = (i - 1) >> 1;
      if (a[j]![0] >= a[i]![0]) break;
      [a[i], a[j]] = [a[j]!, a[i]!];
      i = j;
    }
  }
  pop(): [number, number] {
    const a = this.a;
    const top = a[0]!;
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l]![0] > a[m]![0]) m = l;
        if (r < a.length && a[r]![0] > a[m]![0]) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m]!, a[i]!];
        i = m;
      }
    }
    return top;
  }
}

/**
 * Node heights: pinned nodes keep their height; every other node ramps towards ground level along the
 * graph at the grade of the edges it is reached through. Raised and lowered parts are spread separately
 * and then added, so a bridge and a nearby tunnel never cancel out each other's pins.
 */
export function propagateHeights(n: number, edges: GraphEdge[], pins: Map<number, number>): Float32Array {
  const adj: number[][] = Array.from({ length: n }, () => []);
  edges.forEach((e, i) => {
    adj[e.a]!.push(i);
    adj[e.b]!.push(i);
  });
  const out = new Float32Array(n);
  for (const sign of [1, -1]) {
    const rem = new Float64Array(n); // float64: a float32 copy would make every re-popped entry look stale
    const heap = new MaxHeap();
    for (const [node, h] of pins) {
      if (h * sign <= 0) continue;
      const v = Math.abs(h);
      if (v > rem[node]!) {
        rem[node] = v;
        heap.push(v, node);
      }
    }
    while (heap.size) {
      const [r, v] = heap.pop();
      if (r < rem[v]!) continue;
      for (const ei of adj[v]!) {
        const e = edges[ei]!;
        const w = e.a === v ? e.b : e.a;
        const nr = r - e.grade * e.len;
        if (nr > rem[w]!) {
          rem[w] = nr;
          heap.push(nr, w);
        }
      }
    }
    for (let i = 0; i < n; i++) out[i]! += sign * rem[i]!;
  }
  return out;
}

/** True when segments p1-p2 and q1-q2 properly cross (shared end points do not count). */
export function segmentsCross(
  p1x: number, p1z: number, p2x: number, p2z: number,
  q1x: number, q1z: number, q2x: number, q2z: number,
): boolean {
  const d = (p2x - p1x) * (q2z - q1z) - (p2z - p1z) * (q2x - q1x);
  if (Math.abs(d) < 1e-9) return false;
  const t = ((q1x - p1x) * (q2z - q1z) - (q1z - p1z) * (q2x - q1x)) / d;
  const u = ((q1x - p1x) * (p2z - p1z) - (q1z - p1z) * (p2x - p1x)) / d;
  return t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98;
}
