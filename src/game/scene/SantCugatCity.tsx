// Sant Cugat del Vallès centre drawn from OpenStreetMap geometry (roads, buildings, parks, crossings).
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { santCugatNetwork } from "../sim/maps";
import { NET, RoadNetwork, offsetPolyline } from "../sim/maps/network";
import { CROSSING_HALF, mulberry32, type SignDef, type Vec2 } from "../sim/world";
import { asphaltTex, facadeTex, grassTex, roadTextTex, sidewalkTex } from "./textures";
import { Signs, Trees, repeated } from "./City";
import type { PaintRect, RoadText } from "./markings";

const FACADES = ["#ecdcb4", "#dca36b", "#f3e9d4", "#c98a5c", "#efe0a6", "#e7c6a3", "#bfc9b2", "#f5f0e6", "#d9b58c", "#e9b98f"];

function worldTex(make: () => THREE.Texture, tile: number) {
  const t = make().clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / tile, 1 / tile);
  t.needsUpdate = true;
  return t;
}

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

function Ground({ net }: { net: RoadNetwork }) {
  const b = net.raw.bounds;
  const w = b.x1 - b.x0 + 120;
  const d = b.z1 - b.z0 + 120;
  const side = useMemo(() => new THREE.MeshStandardMaterial({ map: repeated(sidewalkTex(), w / 4, d / 4), roughness: 0.95, ...GROUND_STENCIL }), [w, d]);
  const far = useMemo(() => new THREE.MeshStandardMaterial({ color: "#b7a27f", roughness: 1, ...GROUND_STENCIL }), []);
  return (
    <>
      <mesh material={side} rotation={[-Math.PI / 2, 0, 0]} position={[(b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2]} receiveShadow>
        <planeGeometry args={[w, d]} />
      </mesh>
      <mesh material={far} rotation={[-Math.PI / 2, 0, 0]} position={[(b.x0 + b.x1) / 2, -0.05, (b.z0 + b.z1) / 2]}>
        <planeGeometry args={[w + 2400, d + 2400]} />
      </mesh>
    </>
  );
}

function Surfaces({ net }: { net: RoadNetwork }) {
  const { roads, peds, parks } = useMemo(() => {
    const r = new Flat();
    for (const road of net.roads) {
      const pts = road.nodes.map((n) => net.nodes[n]!);
      const hs = road.nodes.map((n) => net.nodeH[n]!);
      r.ribbon(pts, road.hw, hs);
      for (let i = 0; i < pts.length; i++) {
        const n = road.nodes[i]!;
        // round joints at bends, junctions and street ends
        if (i === 0 || i === pts.length - 1 || net.degree[n]! >= 3 || pts.length > 2) r.disc(pts[i]!, road.hw, 14, hs[i]);
      }
    }
    // rounded kerbs at junctions (same area the rules treat as carriageway)
    for (const j of net.junctions) if (!j.roundabout) r.disc({ x: j.x, z: j.z }, j.r - NET.CORNER_INSET, 20, j.y);
    const p = new Flat();
    for (const w of net.raw.peds) {
      const pts = w.p.map((n) => net.nodes[n]!);
      p.ribbon(pts, 1.6);
    }
    const g = new Flat();
    for (const poly of net.raw.parks) g.polygon(poly);
    return { roads: r.geometry(0.03), peds: p.geometry(0.018), parks: g.geometry(0.012) };
  }, [net]);
  const asphalt = useMemo(() => new THREE.MeshStandardMaterial({ map: worldTex(asphaltTex, 8), roughness: 0.92 }), []);
  const stone = useMemo(() => new THREE.MeshStandardMaterial({ color: "#d9cfbd", roughness: 0.85, ...GROUND_STENCIL }), []);
  const grass = useMemo(() => new THREE.MeshStandardMaterial({ map: worldTex(grassTex, 6), roughness: 1, ...GROUND_STENCIL }), []);
  return (
    <>
      <mesh geometry={parks} material={grass} receiveShadow />
      <mesh geometry={peds} material={stone} receiveShadow />
      <mesh geometry={roads} material={asphalt} receiveShadow />
    </>
  );
}

type NetRect = PaintRect & { y: number; pitch: number };

function buildNetMarkings(net: RoadNetwork): { rects: NetRect[]; texts: (RoadText & { y: number })[] } {
  const rects: NetRect[] = [];
  const texts: (RoadText & { y: number })[] = [];
  const nearJunction = (x: number, z: number, y: number) => !!net.junctionAt(x, z, 1.5, y);
  const nearZebra = (x: number, z: number) => net.zebras.some((c) => Math.abs(c.x - x) < 5 && Math.abs(c.z - z) < 5);
  for (const s of net.segs) {
    const r = s.road;
    const rot = Math.atan2(s.tx, s.tz);
    const pitch = Math.atan2(s.hb - s.ha, s.len);
    const nx = -s.tz; // right of a→b
    const nz = s.tx;
    const lines: { off: number; dash: boolean }[] = [];
    const dw = r.hw - r.park; // driving half width (parking strips outside it)
    if (!r.roundabout) {
      lines.push({ off: -(dw - (r.park ? 0.05 : 0.35)), dash: false }, { off: dw - (r.park ? 0.05 : 0.35), dash: false });
      if (!r.oneway) lines.push({ off: 0, dash: true });
      else if (r.lanes > 1) {
        const lw = ((dw - 0.6) * 2) / r.lanes;
        for (let k = 1; k < r.lanes; k++) lines.push({ off: -(dw - 0.6) + k * lw, dash: true });
      }
    }
    for (const ln of lines) {
      const step = ln.dash ? 6 : 3;
      for (let a = 1.5; a < s.len - 1; a += step) {
        const l = Math.min(3, s.len - 1 - a);
        if (l < 0.6) break;
        const u = a + l / 2;
        const cx = s.ax + s.tx * u + nx * ln.off;
        const cz = s.az + s.tz * u + nz * ln.off;
        const y = RoadNetwork.segH(s, u);
        if (nearJunction(cx, cz, y) || nearZebra(cx, cz)) continue;
        rects.push({ x: cx, z: cz, y, pitch, w: ln.dash ? 0.14 : 0.12, l: ln.dash ? Math.min(l, 3) : l + 0.02, rot });
      }
    }
    // parking bays: short ticks across the strip
    if (r.park) {
      for (let a = 3; a < s.len - 3; a += NET.PARK_PITCH) {
        for (const side of [1, -1]) {
          const off = (r.hw - r.park / 2) * side;
          const cx = s.ax + s.tx * a + nx * off;
          const cz = s.az + s.tz * a + nz * off;
          if (nearJunction(cx, cz, 0) || nearZebra(cx, cz)) continue;
          rects.push({ x: cx, z: cz, y: 0, pitch: 0, w: r.park - 0.3, l: 0.12, rot });
        }
      }
    }
  }
  for (const c of net.zebras) {
    const rot = Math.atan2(c.tx, c.tz);
    const nx = c.tz;
    const nz = -c.tx;
    for (let k = -c.hw + 0.6; k <= c.hw - 0.4; k += 1.0) {
      rects.push({ x: c.x + nx * k, z: c.z + nz * k, y: 0, pitch: 0, w: 0.5, l: CROSSING_HALF * 2, rot });
    }
  }
  for (const L of net.stopLines) {
    const rx = -L.tz;
    const rz = L.tx;
    // across the lanes of the stopping direction (right half on two-way streets)
    const road = net.roadAt(L.x, L.z, L.y);
    const half = road && !road.oneway;
    const dw = road ? road.hw - road.park : L.hw;
    const off = half ? dw / 2 : 0;
    const width = half ? dw : dw * 2;
    rects.push({ x: L.x + rx * off - L.tx * 0.3, z: L.z + rz * off - L.tz * 0.3, y: L.y, pitch: 0, w: 0.5, l: width - 0.3, rot: Math.atan2(rx, rz) });
    if (!L.junction) {
      const tx = L.x + rx * off - L.tx * 3.2;
      const tz = L.z + rz * off - L.tz * 3.2;
      texts.push({ text: "STOP", x: tx, z: tz, y: L.y, rot: Math.atan2(-L.tx, -L.tz) });
    }
  }
  return { rects, texts };
}

function NetMarkings({ net }: { net: RoadNetwork }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const { rects, texts } = useMemo(() => buildNetMarkings(net), [net]);
  const geo = useMemo(() => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#f2f2ee", roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }), []);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    o.rotation.order = "YXZ";
    rects.forEach((r, i) => {
      o.position.set(r.x, r.y + 0.045, r.z);
      o.rotation.set(-r.pitch, r.rot, 0);
      o.scale.set(r.w, 1, r.l);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [rects]);
  const textMat = useMemo(() => new THREE.MeshStandardMaterial({ map: roadTextTex("STOP"), transparent: true, depthWrite: false }), []);
  return (
    <>
      <instancedMesh ref={ref} args={[geo, mat, Math.max(1, rects.length)]} receiveShadow />
      {texts.map((t, i) => (
        <mesh key={i} material={textMat} position={[t.x, t.y + 0.05, t.z]} rotation={[-Math.PI / 2, 0, t.rot]}>
          <planeGeometry args={[3.4, 1.7]} />
        </mesh>
      ))}
    </>
  );
}

function hash(i: number) {
  let h = (i + 1) * 2654435761;
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function NetBuildings({ net }: { net: RoadNetwork }) {
  const geo = useMemo(() => {
    const pos: number[] = [];
    const nrm: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const c = new THREE.Color();
    const roof = new THREE.Color("#9b8f80");
    const shop = new THREE.Color();
    net.raw.buildings.forEach((b, bi) => {
      const p = b.p;
      const n = p.length / 2;
      if (n < 3) return;
      const floors = b.l ?? 2 + Math.floor(hash(bi) * 4); // OSM levels, otherwise simulated 2–5 floors
      const h = b.k === "church" ? 16 : Math.max(1, floors) * 3.2 + 1;
      c.set(FACADES[Math.floor(hash(bi * 7 + 3) * FACADES.length)]!);
      shop.copy(c).multiplyScalar(0.62);
      let area = 0;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        area += p[i * 2]! * p[j * 2 + 1]! - p[j * 2]! * p[i * 2 + 1]!;
      }
      const push = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, cc: THREE.Color) => {
        pos.push(x, y, z);
        nrm.push(nx, ny, nz);
        uv.push(u, v);
        col.push(cc.r, cc.g, cc.b);
      };
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ax = p[i * 2]!, az = p[i * 2 + 1]!, bx = p[j * 2]!, bz = p[j * 2 + 1]!;
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.05) continue;
        const tx = (bx - ax) / len, tz = (bz - az) / len;
        const outSign = area > 0 ? 1 : -1;
        const nx = tz * outSign, nz = -tx * outSign;
        const u1 = Math.max(1, Math.round(len / 4));
        // (b - a) × up points along (-tz, tx): use that winding when it is the outward side
        const ccw = nx * -tz + nz * tx > 0;
        // ground floor (shops / portals, darker) and upper floors (facade with windows)
        const g0 = Math.min(3.6, h * 0.45);
        const bands: [number, number, THREE.Color][] = h > 5 ? [[0, g0, shop], [g0, h, c]] : [[0, h, c]];
        for (const [y0, y1, cc] of bands) {
          const v0 = y0 / 3.2;
          const vv = y1 / 3.2;
          const A0 = [ax, y0, az, 0, v0] as const, B0 = [bx, y0, bz, u1, v0] as const, B1 = [bx, y1, bz, u1, vv] as const, A1 = [ax, y1, az, 0, vv] as const;
          const quad = ccw ? [A0, B0, B1, A0, B1, A1] : [A0, B1, B0, A0, A1, B1];
          for (const q of quad) push(q[0], q[1], q[2], nx, 0, nz, q[3], q[4], cc);
        }
      }
      const contour: THREE.Vector2[] = [];
      for (let i = 0; i < n; i++) contour.push(new THREE.Vector2(p[i * 2]!, p[i * 2 + 1]!));
      for (const f of THREE.ShapeUtils.triangulateShape(contour, [])) {
        let [a, bb, cc] = f.map((i) => contour[i]!) as [THREE.Vector2, THREE.Vector2, THREE.Vector2];
        // upward normal needs (b-a)×(c-a) with positive Y: (bz-az)(cx-ax) - (bx-ax)(cz-az) > 0
        if ((bb.y - a.y) * (cc.x - a.x) - (bb.x - a.x) * (cc.y - a.y) < 0) [bb, cc] = [cc, bb];
        for (const v of [a, bb, cc]) push(v.x, h, v.y, 0, 1, 0, 0.06, 0.06, roof);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.computeBoundingSphere();
    return g;
  }, [net]);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ map: repeated(facadeTex(), 1, 1), vertexColors: true, roughness: 0.85 }), []);
  return <mesh geometry={geo} material={mat} castShadow receiveShadow />;
}

function Barriers({ net }: { net: RoadNetwork }) {
  const red = useMemo(() => new THREE.MeshStandardMaterial({ color: "#c8102e", roughness: 0.6 }), []);
  const white = useMemo(() => new THREE.MeshStandardMaterial({ color: "#f4f4f2", roughness: 0.6 }), []);
  return (
    <>
      {net.barriers.map((b, i) => (
        <group key={i} position={[(b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2]}>
          <mesh material={red} position={[0, 0.45, 0]} castShadow>
            <boxGeometry args={[b.x1 - b.x0, 0.5, b.z1 - b.z0]} />
          </mesh>
          <mesh material={white} position={[0, 0.85, 0]} castShadow>
            <boxGeometry args={[b.x1 - b.x0 + 0.02, 0.3, b.z1 - b.z0 + 0.02]} />
          </mesh>
        </group>
      ))}
    </>
  );
}

/** Raised kerbs along street edges (not motorways, not across junction mouths). */
function Kerbs({ net }: { net: RoadNetwork }) {
  const geo = useMemo(() => {
    const pos: number[] = [];
    const nrm: number[] = [];
    const H = 0.14;
    const W = 0.28;
    const quad = (a: number[], b: number[], c: number[], d: number[], n: number[]) => {
      pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      for (let i = 0; i < 6; i++) nrm.push(...n);
    };
    for (const sg of net.segs) {
      const k = sg.road.kind;
      if (k.startsWith("motorway") || k.startsWith("trunk")) continue;
      const nx = -sg.tz;
      const nz = sg.tx;
      const n = Math.max(1, Math.ceil(sg.len / 4));
      for (const side of [1, -1]) {
        const o0 = sg.road.hw * side;
        const o1 = (sg.road.hw + W) * side;
        for (let i = 0; i < n; i++) {
          const u0 = (sg.len * i) / n;
          const u1 = (sg.len * (i + 1)) / n;
          const um = (u0 + u1) / 2;
          // skip where this edge runs into another carriageway or a junction mouth
          const ex = sg.ax + sg.tx * um + nx * (o1 + 0.3 * side);
          const ez = sg.az + sg.tz * um + nz * (o1 + 0.3 * side);
          if (net.surfaceAt(ex, ez, RoadNetwork.segH(sg, um)) === "road") continue;
          const P = (u: number, o: number, y: number) => [sg.ax + sg.tx * u + nx * o, y + RoadNetwork.segH(sg, u), sg.az + sg.tz * u + nz * o];
          // top face, then the face towards the road (material is double-sided, normals set explicitly)
          quad(P(u0, o0, H), P(u0, o1, H), P(u1, o1, H), P(u1, o0, H), [0, 1, 0]);
          quad(P(u0, o0, 0.02), P(u1, o0, 0.02), P(u1, o0, H), P(u0, o0, H), [-nx * side, 0, -nz * side]);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
    g.computeBoundingSphere();
    return g;
  }, [net]);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#bdb8ae", roughness: 0.9, side: THREE.DoubleSide }), []);
  return <mesh geometry={geo} material={mat} receiveShadow />;
}

/** Street lamps: pole, arm over the road, lamp head (instanced). */
function Lamps({ net }: { net: RoadNetwork }) {
  const pole = useRef<THREE.InstancedMesh>(null);
  const arm = useRef<THREE.InstancedMesh>(null);
  const head = useRef<THREE.InstancedMesh>(null);
  const geos = useMemo(
    () => ({
      pole: new THREE.CylinderGeometry(0.06, 0.09, 7, 6).translate(0, 3.5, 0),
      arm: new THREE.BoxGeometry(0.07, 0.07, 1.6).translate(0, 6.95, 0.75),
      head: new THREE.BoxGeometry(0.32, 0.12, 0.6).translate(0, 6.88, 1.45),
    }),
    [],
  );
  const metal = useMemo(() => new THREE.MeshStandardMaterial({ color: "#5d646b", metalness: 0.6, roughness: 0.45 }), []);
  const glow = useMemo(() => new THREE.MeshStandardMaterial({ color: "#f3f0e2", emissive: "#fff2c8", emissiveIntensity: 0.35 }), []);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    net.lamps.forEach((l, i) => {
      o.position.set(l.x, 0, l.z);
      o.rotation.set(0, l.rotY, 0);
      o.updateMatrix();
      for (const r of [pole, arm, head]) r.current?.setMatrixAt(i, o.matrix);
    });
    for (const r of [pole, arm, head]) if (r.current) r.current.instanceMatrix.needsUpdate = true;
  }, [net]);
  const n = Math.max(1, net.lamps.length);
  return (
    <>
      <instancedMesh ref={pole} args={[geos.pole, metal, n]} castShadow />
      <instancedMesh ref={arm} args={[geos.arm, metal, n]} />
      <instancedMesh ref={head} args={[geos.head, glow, n]} />
    </>
  );
}

function parkTrees(net: RoadNetwork): Vec2[] {
  const rng = mulberry32(31);
  const out: Vec2[] = [];
  for (const poly of net.raw.parks) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < poly.length; i += 2) {
      x0 = Math.min(x0, poly[i]!); x1 = Math.max(x1, poly[i]!);
      z0 = Math.min(z0, poly[i + 1]!); z1 = Math.max(z1, poly[i + 1]!);
    }
    const inside = (x: number, z: number) => {
      let c = false;
      for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
        const xi = poly[i]!, zi = poly[i + 1]!, xj = poly[j]!, zj = poly[j + 1]!;
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
      }
      return c;
    };
    for (let x = x0 + 6; x < x1 - 4; x += 13) {
      for (let z = z0 + 6; z < z1 - 4; z += 13) {
        const px = x + (rng() - 0.5) * 6;
        const pz = z + (rng() - 0.5) * 6;
        if (inside(px, pz) && net.surfaceAt(px, pz) === "block") out.push({ x: px, z: pz });
        if (out.length > 600) return out;
      }
    }
  }
  return out;
}

export function SantCugatCity() {
  const net = useMemo(() => santCugatNetwork(), []);
  const trees = useMemo(() => [...net.streetTrees, ...parkTrees(net)], [net]);
  const signs = useMemo<SignDef[]>(() => net.signs.map((s) => ({ kind: s.kind, x: s.x, z: s.z, rotY: s.rotY })), [net]);
  return (
    <group>
      <Ground net={net} />
      <Surfaces net={net} />
      <NetMarkings net={net} />
      <NetBuildings net={net} />
      <Trees points={trees} />
      <Signs list={signs} />
      <Kerbs net={net} />
      <Lamps net={net} />
      <Barriers net={net} />
    </group>
  );
}
