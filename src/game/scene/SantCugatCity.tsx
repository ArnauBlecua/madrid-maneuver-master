// Sant Cugat del Vallès centre drawn from OpenStreetMap geometry (roads, buildings, parks, crossings).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { santCugatNetwork } from "../sim/maps";
import { BAY, NET, RoadNetwork } from "../sim/maps/network";
import { CROSSING_HALF, mulberry32, type SignDef, type Vec2 } from "../sim/world";
import { ShopSigns, shopBuildings } from "./Shops";
import { facadePair, shopPair, housePair, officePair } from "./textures";
import { asphaltBumpTex, asphaltRoughnessTex, asphaltTex, facadeTex, grassTex, houseTex, industrialTex, officeTex, roadPaintTex, roadTextTex, roofTex, shopTex, sidewalkTex, tileRoofTex } from "./textures";
import { Signs, Trees, repeated } from "./City";
import { Flat, GROUND_STENCIL } from "./geom";
import { Structures } from "./Structures";
import { BusStops } from "./StreetLife";
import { Pools } from "./Pools";
import type { PaintRect, RoadText } from "./markings";

const FACADES = ["#ecdcb4", "#dca36b", "#f3e9d4", "#c98a5c", "#efe0a6", "#e7c6a3", "#bfc9b2", "#f5f0e6", "#d9b58c", "#e9b98f"];

function worldTex(make: () => THREE.Texture, tile: number) {
  const t = make().clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / tile, 1 / tile);
  t.needsUpdate = true;
  return t;
}

function Ground({ net }: { net: RoadNetwork }) {
  const b = net.raw.bounds;
  const w = b.x1 - b.x0 + 120;
  const d = b.z1 - b.z0 + 120;
  const side = useMemo(() => new THREE.MeshStandardMaterial({ map: repeated(sidewalkTex(), w / 2, d / 2), roughness: 0.95, ...GROUND_STENCIL }), [w, d]);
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

function Surfaces({ net, detail }: { net: RoadNetwork; detail: boolean }) {
  const { roads, peds, parks, lots } = useMemo(() => {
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
    for (const j of net.junctions) {
      if (!j.roundabout) r.disc({ x: j.x, z: j.z }, j.r - NET.CORNER_INSET, 20, j.y);
      else if (j.flare > 0) r.disc({ x: j.x, z: j.z }, j.flare, 16, j.y); // flared roundabout mouth
    }
    const p = new Flat();
    for (const w of net.raw.peds) {
      const pts = w.p.map((n) => net.nodes[n]!);
      p.ribbon(pts, 1.6);
    }
    const g = new Flat();
    for (const poly of net.raw.parks) g.polygon(poly);
    const lots = new Flat();
    for (const lot of net.carParks) lots.polygon(lot.pts.flatMap((q) => [q.x, q.z]));
    return { roads: r.geometry(0.03), peds: p.geometry(0.018), parks: g.geometry(0.012), lots: lots.geometry(0.022) };
  }, [net]);
  const asphalt = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: worldTex(asphaltTex, 8),
        roughnessMap: worldTex(asphaltRoughnessTex, 8),
        roughness: 0.96,
        metalness: 0.025,
        envMapIntensity: 0.45,
        ...(detail ? { bumpMap: worldTex(asphaltBumpTex, 1.5), bumpScale: 0.055 } : {}),
      }),
    [detail],
  );
  const stone = useMemo(() => new THREE.MeshStandardMaterial({ map: worldTex(sidewalkTex, 2.4), color: "#e2ddd3", roughness: 0.88, ...GROUND_STENCIL }), []);
  const grass = useMemo(() => new THREE.MeshStandardMaterial({ map: worldTex(grassTex, 6), roughness: 1, ...GROUND_STENCIL }), []);
  const lotMat = useMemo(() => new THREE.MeshStandardMaterial({ map: worldTex(asphaltTex, 8), color: "#c9c6c0", roughness: 0.95, ...GROUND_STENCIL }), []);
  return (
    <>
      <mesh geometry={parks} material={grass} receiveShadow />
      <mesh geometry={peds} material={stone} receiveShadow />
      <mesh geometry={lots} material={lotMat} receiveShadow />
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
  // car-park bays: the two side lines of each bay
  for (const lot of net.carParks) {
    for (const b of lot.bays) {
      const rx = Math.cos(b.yaw), rz = -Math.sin(b.yaw);
      for (const side of [1, -1]) rects.push({ x: b.x + rx * BAY.HW * side, z: b.z + rz * BAY.HW * side, y: -0.005, pitch: 0, w: 0.1, l: BAY.HL * 2, rot: b.yaw });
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
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ map: roadPaintTex(), color: "#eeeee7", roughness: 0.78, polygonOffset: true, polygonOffsetFactor: -2 }), []);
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

// Building styles drawn with their own facade/roof material (geometry groups, one draw call each).
const ST_FLAT = 0, ST_SHOP = 1, ST_OFFICE = 2, ST_IND = 3, ST_HOUSE = 4, ST_ROOF = 5, ST_TILE = 6;
const INDUSTRIAL = ["#d4d7d8", "#c3cacd", "#ddd3bf", "#aeb8be", "#e2e0d8"];
const PUBLIC = ["#c27a55", "#dcae78", "#cfc2a8", "#e8dcc4"];
const HOUSES = ["#f4ede0", "#efe2c6", "#f6f1e7", "#e9d3b4", "#f1e6d0"];

function NetBuildings({ net }: { net: RoadNetwork }) {
  const geo = useMemo(() => {
    const withShop = shopBuildings(net); // a mapped shop always gets a shop-front ground floor
    const S = Array.from({ length: 7 }, () => ({ pos: [] as number[], nrm: [] as number[], uv: [] as number[], col: [] as number[] }));
    const c = new THREE.Color();
    const white = new THREE.Color("#ffffff");
    const roofC = new THREE.Color();
    const shop = new THREE.Color();
    const push = (st: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, cc: THREE.Color) => {
      const o = S[st]!;
      o.pos.push(x, y, z);
      o.nrm.push(nx, ny, nz);
      o.uv.push(u, v);
      o.col.push(cc.r, cc.g, cc.b);
    };
    net.raw.buildings.forEach((b, bi) => {
      const p = b.p;
      const n = p.length / 2;
      if (n < 3) return;
      let area = 0;
      let cx = 0, cz = 0;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        area += p[i * 2]! * p[j * 2 + 1]! - p[j * 2]! * p[i * 2 + 1]!;
        cx += p[i * 2]!;
        cz += p[i * 2 + 1]!;
      }
      cx /= n;
      cz /= n;
      const absA = Math.abs(area) / 2;
      // floors: OSM tag, else Spanish Catastro (merged into the map data), else simulated 2–5
      const floors = Math.max(1, b.l ?? 2 + Math.floor(hash(bi) * 4));
      const use = b.u ?? "r";
      const house = use === "r" && floors <= 2 && absA < 320 && n <= 10;
      const wallSt = house ? ST_HOUSE : use === "o" ? ST_OFFICE : use === "i" || use === "a" ? ST_IND : ST_FLAT;
      const fh = use === "o" ? 3.6 : use === "i" ? (floors === 1 ? 7 : 4.5) : 3.1;
      const h = b.k === "church" ? 16 : floors * fh + 0.6;
      const rnd = hash(bi * 7 + 3);
      if (wallSt === ST_IND) c.set(INDUSTRIAL[Math.floor(rnd * INDUSTRIAL.length)]!);
      else if (wallSt === ST_OFFICE) c.copy(white);
      else if (house) c.set(HOUSES[Math.floor(rnd * HOUSES.length)]!);
      else if (use === "p") c.set(PUBLIC[Math.floor(rnd * PUBLIC.length)]!);
      else c.set(FACADES[Math.floor(rnd * FACADES.length)]!);
      roofC.setHSL(0.08, 0.06, 0.55 + hash(bi * 13) * 0.2);
      shop.set(hash(bi * 5 + 1) > 0.5 ? "#e8e4dc" : "#c9c2b6");
      const shopFloor = (!house && (use === "c" || (use === "r" && floors >= 3 && hash(bi * 3) > 0.35))) || withShop.has(bi);
      const flat = !house && b.k !== "church";
      const parapet = flat ? (use === "i" ? 0.6 : 1.0) : 0;
      const outSign = area > 0 ? 1 : -1;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ax = p[i * 2]!, az = p[i * 2 + 1]!, bx = p[j * 2]!, bz = p[j * 2 + 1]!;
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.05) continue;
        const tx = (bx - ax) / len, tz = (bz - az) / len;
        const nx = tz * outSign, nz = -tx * outSign;
        const bay = wallSt === ST_OFFICE ? 3 : wallSt === ST_IND ? 6 : 4;
        const u1 = Math.max(1, Math.round(len / bay));
        const ccw = nx * -tz + nz * tx > 0;
        const g0 = shopFloor ? 3.6 : 0;
        const bands: [number, number, number, THREE.Color, number][] = [];
        if (g0 > 0) bands.push([0, g0, ST_SHOP, shop, 3.6]);
        bands.push([g0, h, wallSt, c, wallSt === ST_IND ? h : fh]);
        if (parapet) bands.push([h, h + parapet, wallSt === ST_IND ? ST_IND : ST_ROOF, wallSt === ST_IND ? c : roofC, 8]);
        for (const [y0, y1, st, cc, vh] of bands) {
          const v0 = (y0 - g0) / vh, vv = (y1 - g0) / vh;
          const A0 = [ax, y0, az, 0, v0] as const, B0 = [bx, y0, bz, u1, v0] as const, B1 = [bx, y1, bz, u1, vv] as const, A1 = [ax, y1, az, 0, vv] as const;
          const quad = ccw ? [A0, B0, B1, A0, B1, A1] : [A0, B1, B0, A0, A1, B1];
          for (const q of quad) push(st, q[0], q[1], q[2], nx, 0, nz, q[3], q[4], cc);
        }
        if (parapet) {
          // inner face of the parapet, seen from above
          const A0 = [ax, h, az] as const, B0 = [bx, h, bz] as const, B1 = [bx, h + parapet, bz] as const, A1 = [ax, h + parapet, az] as const;
          const quad = ccw ? [A0, B1, B0, A0, A1, B1] : [A0, B0, B1, A0, B1, A1];
          for (const q of quad) push(ST_ROOF, q[0], q[1], q[2], -nx, 0, -nz, 0.1, 0.1, roofC);
        }
      }
      if (house) {
        // hipped terracotta roof rising to the centroid
        const rh = Math.min(2.6, Math.sqrt(absA) * 0.22);
        const tile = new THREE.Color().setHSL(0.04 + hash(bi * 17) * 0.02, 0.45, 0.42 + hash(bi * 19) * 0.1);
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          let ax = p[i * 2]!, az = p[i * 2 + 1]!, bx = p[j * 2]!, bz = p[j * 2 + 1]!;
          // eave overhang
          const k = 1.06;
          ax = cx + (ax - cx) * k; az = cz + (az - cz) * k; bx = cx + (bx - cx) * k; bz = cz + (bz - cz) * k;
          const e1 = new THREE.Vector3(bx - ax, 0, bz - az);
          const e2 = new THREE.Vector3(cx - ax, rh, cz - az);
          const nn = new THREE.Vector3().crossVectors(e1, e2).normalize();
          const tri: [number, number, number][] = [[ax, h, az], [bx, h, bz], [cx, h + rh, cz]];
          if (nn.y < 0) { nn.negate(); tri.reverse(); }
          const L = Math.hypot(bx - ax, bz - az) / 3;
          const uvs = [[0, 0], [L, 0], [L / 2, rh / 1.5]];
          tri.forEach((t, ti) => push(ST_TILE, t[0], t[1], t[2], nn.x, nn.y, nn.z, uvs[ti]![0]!, uvs[ti]![1]!, tile));
        }
        return;
      }
      const contour: THREE.Vector2[] = [];
      for (let i = 0; i < n; i++) contour.push(new THREE.Vector2(p[i * 2]!, p[i * 2 + 1]!));
      for (const f of THREE.ShapeUtils.triangulateShape(contour, [])) {
        const a = contour[f[0]!]!;
        let bb = contour[f[1]!]!;
        let cc = contour[f[2]!]!;
        if ((bb.y - a.y) * (cc.x - a.x) - (bb.x - a.x) * (cc.y - a.y) < 0) [bb, cc] = [cc, bb];
        for (const v of [a, bb, cc]) push(ST_ROOF, v.x, h, v.y, 0, 1, 0, v.x / 8, v.y / 8, roofC);
      }
    });
    const g = new THREE.BufferGeometry();
    const all = { pos: [] as number[], nrm: [] as number[], uv: [] as number[], col: [] as number[] };
    S.forEach((o, i) => {
      const start = all.pos.length / 3;
      for (const k of ["pos", "nrm", "uv", "col"] as const) for (const v of o[k]) all[k].push(v);
      g.addGroup(start, o.pos.length / 3, i);
    });
    g.setAttribute("position", new THREE.Float32BufferAttribute(all.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(all.nrm, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(all.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(all.col, 3));
    g.computeBoundingSphere();
    return g;
  }, [net]);
  const mats = useMemo(() => {
    const m = (map: THREE.Texture, rough = 0.85, metal = 0) => new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: rough, metalness: metal });
    const pm = (p: { map: THREE.Texture; rough: THREE.Texture }, metal = 0) => new THREE.MeshStandardMaterial({ map: p.map, roughnessMap: p.rough, roughness: 1, metalness: metal, vertexColors: true, envMapIntensity: 1.2 });
    return [pm(facadePair()), pm(shopPair()), pm(officePair(), 0.3), m(industrialTex(), 0.6, 0.2), pm(housePair()), m(roofTex(), 0.95), m(tileRoofTex(), 0.8)];
  }, []);
  return <mesh geometry={geo} material={mats} castShadow receiveShadow />;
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

/** Progressive loading: reveals one more layer of the city every few frames so the first picture appears fast. */
function useStage(max: number) {
  const [stage, setStage] = useState(0);
  useEffect(() => {
    if (stage >= max) return;
    let frames = 0;
    let id = 0;
    const tick = () => {
      if (++frames >= 4) setStage((s) => s + 1);
      else id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [stage, max]);
  return stage;
}

export function SantCugatCity({ detail = true, network }: { detail?: boolean; network?: RoadNetwork }) {
  const net = useMemo(() => network ?? santCugatNetwork(), [network]);
  const trees = useMemo(() => [...net.streetTrees, ...parkTrees(net)], [net]);
  const signs = useMemo<SignDef[]>(() => net.signs.map((s) => ({ kind: s.kind, x: s.x, z: s.z, y: s.y, rotY: s.rotY })), [net]);
  // 0: ground + streets, 1: buildings, 2: trees + signs + kerbs, 3: lamps, barriers, bridges, bus stops
  const stage = useStage(3);
  return (
    <group>
      <Ground net={net} />
      <Surfaces net={net} detail={detail} />
      <NetMarkings net={net} />
      <Kerbs net={net} />
      {stage >= 1 && <NetBuildings net={net} />}
      {stage >= 1 && <Pools net={net} />}
      {stage >= 1 && <Structures net={net} />}
      {stage >= 2 && <Trees points={trees} />}
      {stage >= 2 && <Signs list={signs} />}
      {stage >= 2 && <ShopSigns net={net} />}
      {stage >= 3 && <Lamps net={net} />}
      {stage >= 3 && <Barriers net={net} />}
      {stage >= 3 && <BusStops net={net} />}
    </group>
  );
}
