// Road paint layout: every white mark is a rectangle {x, z, w (x size), l (z size), rot}.
import {
  ARM_VEC,
  BAYS,
  CROSSINGS,
  CROSSING_HALF,
  EXT,
  JH,
  JUNCTIONS,
  ROADS,
  RW,
  R_IN,
  R_OUT,
  type Arm,
} from "../sim/world";

export interface PaintRect {
  x: number;
  z: number;
  w: number;
  l: number;
  rot: number;
}

export interface RoadText {
  text: string;
  x: number;
  z: number;
  rot: number;
}

export function buildMarkings(): { rects: PaintRect[]; texts: RoadText[] } {
  const rects: PaintRect[] = [];
  const texts: RoadText[] = [];
  const along = (axis: "v" | "h", c: number, a: number, off: number, len: number, width: number) => {
    if (axis === "v") rects.push({ x: c + off, z: a, w: width, l: len, rot: 0 });
    else rects.push({ x: a, z: c + off, w: len, l: width, rot: 0 });
  };

  for (const road of ROADS) {
    const blocked: [number, number][] = [];
    for (const j of JUNCTIONS) {
      const onRoad = road.axis === "v" ? j.x === road.c : j.z === road.c;
      if (!onRoad) continue;
      const a = road.axis === "v" ? j.z : j.x;
      const h = j.type === "roundabout" ? R_OUT + 1 : JH + 0.5;
      blocked.push([a - h, a + h]);
    }
    blocked.sort((a, b) => a[0] - b[0]);
    const free: [number, number][] = [];
    let p = -EXT - RW;
    for (const [b0, b1] of blocked) {
      if (b0 > p) free.push([p, b0]);
      p = Math.max(p, b1);
    }
    if (p < EXT + RW) free.push([p, EXT + RW]);
    const crossAt = CROSSINGS.filter((c) => c.road === road).map((c) => c.along);
    for (const [a, b] of free) {
      if (b - a < 1) continue;
      // edge lines
      along(road.axis, road.c, (a + b) / 2, RW - 0.3, b - a, 0.14);
      along(road.axis, road.c, (a + b) / 2, -(RW - 0.3), b - a, 0.14);
      // centre: continuous near junctions, dashed elsewhere
      const cont = 14;
      if (b - a > 2 * cont + 4) {
        along(road.axis, road.c, a + cont / 2, 0, cont, 0.14);
        along(road.axis, road.c, b - cont / 2, 0, cont, 0.14);
        for (let s = a + cont + 2; s + 3 < b - cont; s += 7) {
          if (crossAt.some((c) => Math.abs(s + 1.5 - c) < 4)) continue;
          along(road.axis, road.c, s + 1.5, 0, 3, 0.14);
        }
      } else along(road.axis, road.c, (a + b) / 2, 0, b - a, 0.14);
    }
  }

  // zebra crossings
  for (const c of CROSSINGS) {
    for (let k = -RW + 0.6; k <= RW - 0.5; k += 1) {
      if (c.road.axis === "v") rects.push({ x: c.x + k, z: c.z, w: 0.5, l: CROSSING_HALF * 2, rot: 0 });
      else rects.push({ x: c.x, z: c.z + k, w: CROSSING_HALF * 2, l: 0.5, rot: 0 });
    }
  }

  // stop lines + STOP text + yield lines
  const approachRect = (jx: number, jz: number, arm: Arm, dist: number, thick: number) => {
    const a = ARM_VEC[arm];
    const t = { x: -a.x, z: -a.z };
    const right = { x: -t.z, z: t.x };
    const cx = jx + a.x * dist + right.x * (RW / 2);
    const cz = jz + a.z * dist + right.z * (RW / 2);
    return { cx, cz, vertical: arm === "N" || arm === "S", right, t };
  };
  for (const j of JUNCTIONS) {
    if (j.type === "light" || j.type === "stop") {
      const arms = j.type === "light" ? j.arms : j.stem ? [j.stem] : [];
      for (const arm of arms) {
        const r = approachRect(j.x, j.z, arm, JH + 0.2, 0.45);
        rects.push(r.vertical ? { x: r.cx, z: r.cz, w: RW - 0.3, l: 0.45, rot: 0 } : { x: r.cx, z: r.cz, w: 0.45, l: RW - 0.3, rot: 0 });
        if (j.type === "stop") {
          const a = ARM_VEC[arm];
          texts.push({ text: "STOP", x: r.cx + a.x * 3.5, z: r.cz + a.z * 3.5, rot: Math.atan2(-r.t.x, -r.t.z) + Math.PI });
        }
      }
    }
    if (j.type === "roundabout") {
      for (const arm of j.arms) {
        const r = approachRect(j.x, j.z, arm, R_OUT + 0.4, 0.4);
        for (let k = -1.5; k <= 1.5; k += 1) {
          const ox = r.right.x * k;
          const oz = r.right.z * k;
          rects.push(r.vertical ? { x: r.cx + ox, z: r.cz + oz, w: 0.55, l: 0.4, rot: 0 } : { x: r.cx + ox, z: r.cz + oz, w: 0.4, l: 0.55, rot: 0 });
        }
      }
      // inner dashed circle and outer edge
      for (let d = 0; d < 360; d += 8) {
        const a = (d * Math.PI) / 180;
        rects.push({ x: Math.cos(a) * (R_IN + 0.4), z: Math.sin(a) * (R_IN + 0.4), w: 0.14, l: 0.9, rot: -a });
      }
      for (let d = 0; d < 360; d += 4) {
        const near = [0, 90, 180, 270].some((q) => Math.abs(((d - q + 540) % 360) - 180) < 22);
        if (near) continue;
        const a = (d * Math.PI) / 180;
        rects.push({ x: Math.cos(a) * (R_OUT - 0.3), z: Math.sin(a) * (R_OUT - 0.3), w: 0.14, l: 1.15, rot: -a });
      }
    }
  }

  // parking bays
  for (const bay of BAYS) {
    const len = bay.spaces.length;
    for (let i = 0; i <= len; i++) {
      const z = bay.spaces[0]!.z - 3 + i * 6;
      rects.push({ x: (bay.x0 + bay.x1) / 2, z, w: bay.x1 - bay.x0, l: 0.12, rot: 0 });
    }
  }
  return { rects, texts };
}
