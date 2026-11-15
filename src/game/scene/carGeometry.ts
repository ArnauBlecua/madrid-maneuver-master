// Procedural vehicle geometry shared by the player, traffic and instanced parked cars.
// Keeping the pieces in a small set of merged meshes gives a detailed silhouette without
// turning every door handle or wheel spoke into another draw call.
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

type Ring = { z: number; w: number; bottom: number; top: number };

function merge(parts: THREE.BufferGeometry[]) {
  const geometry = mergeGeometries(parts, false);
  if (!geometry) throw new Error("No se pudieron combinar las piezas del vehículo");
  parts.forEach((part) => part.dispose());
  geometry.computeBoundingSphere();
  return geometry;
}

/** Lofted, bevelled bodywork. The side surface shares vertices for smooth reflections;
 * the end caps have their own vertices so their normals stay flat. */
function loft(rings: Ring[]) {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const section = (r: Ring) => {
    const b = r.bottom;
    const t = r.top;
    const h = Math.min(0.12, (t - b) * 0.28);
    return [
      [-r.w * 0.86, b],
      [-r.w, b + h],
      [-r.w, t - h],
      [-r.w * 0.88, t],
      [r.w * 0.88, t],
      [r.w, t - h],
      [r.w, b + h],
      [r.w * 0.86, b],
    ] as const;
  };
  for (const r of rings) {
    for (const [x, y] of section(r)) {
      positions.push(x, y, r.z);
      uvs.push((x / r.w + 1) * 0.5, (y - r.bottom) / Math.max(0.01, r.top - r.bottom));
    }
  }
  const n = 8;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let j = 0; j < n; j++) {
      const a = r * n + j;
      const b = r * n + ((j + 1) % n);
      const c = (r + 1) * n + j;
      const d = (r + 1) * n + ((j + 1) % n);
      indices.push(a, c, d, a, d, b);
    }
  }
  const cap = (ringIndex: number, front: boolean) => {
    const r = rings[ringIndex]!;
    const base = positions.length / 3;
    positions.push(0, (r.bottom + r.top) / 2, r.z);
    uvs.push(0.5, 0.5);
    for (const [x, y] of section(r)) {
      positions.push(x, y, r.z);
      uvs.push((x / r.w + 1) * 0.5, (y - r.bottom) / Math.max(0.01, r.top - r.bottom));
    }
    for (let j = 0; j < n; j++) {
      const a = base + 1 + j;
      const b = base + 1 + ((j + 1) % n);
      if (front) indices.push(base, b, a);
      else indices.push(base, a, b);
    }
  };
  cap(0, false);
  cap(rings.length - 1, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number) {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z);
}

function beam(a: THREE.Vector3, b: THREE.Vector3, width: number, depth = width) {
  const direction = b.clone().sub(a);
  const g = new THREE.BoxGeometry(width, direction.length(), depth);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
  const mid = a.clone().add(b).multiplyScalar(0.5);
  return g.translate(mid.x, mid.y, mid.z);
}

const WHEELS: readonly [number, number][] = [
  [0.89, 1.3],
  [-0.89, 1.3],
  [0.89, -1.3],
  [-0.89, -1.3],
];

function tyre() {
  return new THREE.CylinderGeometry(0.34, 0.34, 0.28, 28, 1).rotateZ(Math.PI / 2);
}

function rim() {
  const parts: THREE.BufferGeometry[] = [
    new THREE.CylinderGeometry(0.215, 0.215, 0.292, 24).rotateZ(Math.PI / 2),
    new THREE.CylinderGeometry(0.065, 0.065, 0.31, 16).rotateZ(Math.PI / 2),
  ];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    // Five-spoke star, solid through the rim so it reads from either wheel face.
    const s = new THREE.BoxGeometry(0.302, 0.26, 0.055);
    s.rotateX(a);
    s.translate(0, Math.cos(a) * 0.09, Math.sin(a) * 0.09);
    parts.push(s);
  }
  return merge(parts);
}

export interface CarGeometrySet {
  body: THREE.BufferGeometry;
  cabin: THREE.BufferGeometry;
  roof: THREE.BufferGeometry;
  paintTrim: THREE.BufferGeometry;
  darkTrim: THREE.BufferGeometry;
  tyre: THREE.BufferGeometry;
  rim: THREE.BufferGeometry;
  allTyres: THREE.BufferGeometry;
  allRims: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  brake: THREE.BufferGeometry;
  indicatorL: THREE.BufferGeometry;
  indicatorR: THREE.BufferGeometry;
  plates: THREE.BufferGeometry;
}

function build(van: boolean): CarGeometrySet {
  const body = loft(
    van
      ? [
          { z: -2.2, w: 0.76, bottom: 0.43, top: 0.86 },
          { z: -2.02, w: 0.94, bottom: 0.34, top: 1.18 },
          { z: -1.25, w: 0.97, bottom: 0.32, top: 1.24 },
          { z: 0.65, w: 0.96, bottom: 0.32, top: 1.18 },
          { z: 1.65, w: 0.9, bottom: 0.36, top: 0.96 },
          { z: 2.18, w: 0.74, bottom: 0.46, top: 0.78 },
        ]
      : [
          { z: -2.14, w: 0.72, bottom: 0.43, top: 0.7 },
          { z: -1.96, w: 0.88, bottom: 0.34, top: 0.9 },
          { z: -1.28, w: 0.92, bottom: 0.32, top: 0.98 },
          { z: -0.55, w: 0.91, bottom: 0.32, top: 1.01 },
          { z: 0.62, w: 0.9, bottom: 0.33, top: 0.94 },
          { z: 1.42, w: 0.87, bottom: 0.35, top: 0.83 },
          { z: 2.06, w: 0.8, bottom: 0.42, top: 0.74 },
          { z: 2.15, w: 0.68, bottom: 0.48, top: 0.67 },
        ],
  );
  const cabin = loft(
    van
      ? [
          { z: -1.92, w: 0.84, bottom: 1.08, top: 1.26 },
          { z: -1.62, w: 0.84, bottom: 1.08, top: 1.9 },
          { z: 0.32, w: 0.84, bottom: 1.04, top: 1.9 },
          { z: 0.98, w: 0.83, bottom: 1.0, top: 1.8 },
          { z: 1.42, w: 0.82, bottom: 0.94, top: 1.08 },
        ]
      : [
          { z: -1.38, w: 0.79, bottom: 0.91, top: 1.01 },
          { z: -0.94, w: 0.73, bottom: 0.93, top: 1.43 },
          { z: -0.34, w: 0.67, bottom: 0.96, top: 1.5 },
          { z: 0.34, w: 0.67, bottom: 0.93, top: 1.47 },
          { z: 0.96, w: 0.79, bottom: 0.88, top: 0.98 },
        ],
  );
  const roundedRoof = van
    ? new RoundedBoxGeometry(1.7, 0.1, 1.98, 1, 0.045).translate(0, 1.91, -0.65)
    : new RoundedBoxGeometry(1.35, 0.1, 1.34, 1, 0.045).translate(0, 1.505, -0.3);
  // RoundedBoxGeometry is non-indexed; index it so parked-car instancing can merge it
  // with the lofted body and the other indexed painted pieces.
  const roof = mergeVertices(roundedRoof);
  roundedRoof.dispose();

  const paintParts: THREE.BufferGeometry[] = [];
  const darkParts: THREE.BufferGeometry[] = [];
  for (const side of [1, -1]) {
    const v = (x: number, y: number, z: number) => new THREE.Vector3(side * x, y, z);
    if (van) {
      paintParts.push(beam(v(0.84, 1.05, 1.4), v(0.83, 1.87, 0.34), 0.065));
      paintParts.push(beam(v(0.85, 1.06, -0.45), v(0.84, 1.9, -0.45), 0.065));
      paintParts.push(beam(v(0.85, 1.1, -1.9), v(0.84, 1.88, -1.62), 0.07));
      paintParts.push(beam(v(0.84, 1.89, -1.62), v(0.84, 1.89, 0.34), 0.065));
      paintParts.push(box(0.24, 0.14, 0.22, side * 1.02, 1.19, 0.92));
      darkParts.push(box(0.12, 0.09, 0.03, side * 1.12, 1.19, 0.9));
    } else {
      paintParts.push(beam(v(0.79, 0.94, 0.94), v(0.66, 1.46, 0.33), 0.055));
      paintParts.push(beam(v(0.79, 0.96, -0.28), v(0.67, 1.49, -0.28), 0.055));
      paintParts.push(beam(v(0.78, 0.95, -1.35), v(0.66, 1.43, -0.92), 0.065));
      paintParts.push(beam(v(0.67, 1.46, -0.93), v(0.67, 1.49, 0.34), 0.055));
      paintParts.push(box(0.23, 0.12, 0.19, side * 1.01, 1.04, 0.61));
      darkParts.push(box(0.11, 0.075, 0.025, side * 1.12, 1.04, 0.59));
    }
    darkParts.push(box(0.055, 0.11, 2.45, side * 0.91, 0.35, -0.05));
    for (const z of [1.3, -1.3]) {
      darkParts.push(new THREE.TorusGeometry(0.375, 0.025, 5, 20, Math.PI).rotateY(Math.PI / 2).translate(side * 0.915, 0.34, z));
    }
    for (const z of [-0.3, 0.78]) darkParts.push(box(0.018, 0.42, 0.018, side * 0.923, 0.68, z));
    for (const z of [-0.72, 0.12]) darkParts.push(box(0.028, 0.035, 0.16, side * 0.94, van ? 1.04 : 0.86, z));
  }
  darkParts.push(box(1.58, 0.18, 0.14, 0, 0.4, van ? 2.18 : 2.1));
  darkParts.push(box(1.58, 0.17, 0.14, 0, 0.4, van ? -2.18 : -2.1));
  // Boot shut line, number-plate recess and high-level third brake light.
  darkParts.push(box(1.28, 0.018, 0.025, 0, van ? 1.05 : 0.83, van ? -2.12 : -2.09));
  darkParts.push(box(0.58, 0.16, 0.025, 0, 0.49, van ? -2.22 : -2.17));
  darkParts.push(box(0.62, 0.18, 0.035, 0, van ? 0.7 : 0.57, van ? 2.205 : 2.155));
  for (let x = -0.25; x <= 0.25; x += 0.1) darkParts.push(box(0.025, 0.15, 0.04, x, van ? 0.7 : 0.57, van ? 2.225 : 2.175));

  const baseTyre = tyre();
  const baseRim = rim();
  const allTyres = merge(WHEELS.map(([x, z]) => baseTyre.clone().translate(x, 0.34, z)));
  const allRims = merge(WHEELS.map(([x, z]) => baseRim.clone().translate(x, 0.34, z)));

  const frontZ = van ? 2.205 : 2.155;
  const rearZ = van ? -2.205 : -2.155;
  const lampY = van ? 0.82 : 0.69;
  const head = merge([1, -1].flatMap((side) => [
    box(0.42, 0.14, 0.045, side * 0.51, lampY, frontZ),
    box(0.12, 0.1, 0.05, side * 0.78, lampY - 0.015, frontZ - 0.005),
  ]));
  const brake = merge([
    ...[1, -1].map((side) => box(0.43, van ? 0.26 : 0.15, 0.045, side * 0.58, van ? 0.93 : 0.7, rearZ)),
    box(0.36, 0.05, 0.035, 0, van ? 1.3 : 1.01, van ? -1.94 : -1.4),
  ]);
  const indicators = (side: number) => merge([
    box(0.13, 0.075, 0.052, side * 0.79, lampY - 0.015, frontZ + 0.015),
    box(0.13, 0.075, 0.052, side * 0.8, van ? 0.85 : 0.69, rearZ - 0.015),
  ]);
  const frontPlate = new THREE.PlaneGeometry(0.46, 0.125).translate(0, 0.48, frontZ + 0.035);
  const rearPlate = new THREE.PlaneGeometry(0.46, 0.125).rotateY(Math.PI).translate(0, 0.48, rearZ - 0.035);

  return {
    body,
    cabin,
    roof,
    paintTrim: merge(paintParts),
    darkTrim: merge(darkParts),
    tyre: baseTyre,
    rim: baseRim,
    allTyres,
    allRims,
    head,
    brake,
    indicatorL: indicators(1),
    indicatorR: indicators(-1),
    plates: merge([frontPlate, rearPlate]),
  };
}

const cache: Partial<Record<"car" | "van", CarGeometrySet>> = {};
export function carGeometries(variant: "car" | "van" = "car") {
  cache[variant] ??= build(variant === "van");
  return cache[variant];
}

export { WHEELS };
