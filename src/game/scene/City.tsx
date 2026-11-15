import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  BAYS,
  BUILDINGS,
  EXT,
  GRID,
  JH,
  JUNCTIONS,
  PARKED,
  ROADS,
  RW,
  R_IN,
  R_OUT,
  getSigns,
  getTrees,
  type Arm,
  type SignDef,
  type Vec2,
} from "../sim/world";
import { asphaltTex, facadeTex, grassTex, roadPaintTex, roadTextTex, sidewalkTex, signTex } from "./textures";
import { buildMarkings } from "./markings";
import { CarModel } from "./CarModel";

export function repeated(tex: THREE.Texture, rx: number, ry: number) {
  const t = tex.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

function Ground() {
  const side = useMemo(() => new THREE.MeshStandardMaterial({ map: repeated(sidewalkTex(), 85, 85), roughness: 0.95 }), []);
  const far = useMemo(() => new THREE.MeshStandardMaterial({ color: "#b7a27f", roughness: 1 }), []);
  return (
    <>
      <mesh material={side} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[340, 340]} />
      </mesh>
      <mesh material={far} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]}>
        <planeGeometry args={[1600, 1600]} />
      </mesh>
    </>
  );
}

function Roads() {
  const len = 2 * (EXT + RW);
  const asphalt = useMemo(() => new THREE.MeshStandardMaterial({ map: repeated(asphaltTex(), 1, len / 8), roughness: 0.92 }), [len]);
  const asphaltH = useMemo(() => new THREE.MeshStandardMaterial({ map: repeated(asphaltTex(), len / 8, 1), roughness: 0.92 }), [len]);
  const patch = useMemo(() => new THREE.MeshStandardMaterial({ map: repeated(asphaltTex(), 0.4, 0.4), roughness: 0.92 }), []);
  const bayMat = useMemo(() => new THREE.MeshStandardMaterial({ map: repeated(asphaltTex(), 0.4, 6), color: "#d8d4cc", roughness: 0.92 }), []);
  const ring = useMemo(() => new THREE.MeshStandardMaterial({ map: repeated(asphaltTex(), 4, 4), roughness: 0.92 }), []);

  const fillets = useMemo(() => {
    const out: { x: number; z: number }[] = [];
    const s = (RW + JH) / 2;
    for (const j of JUNCTIONS) {
      if (j.type === "roundabout") continue;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const h: Arm = sx > 0 ? "E" : "W";
        const v: Arm = sz > 0 ? "S" : "N";
        if (j.arms.includes(h) && j.arms.includes(v)) out.push({ x: j.x + sx * s, z: j.z + sz * s });
      }
    }
    return out;
  }, []);

  return (
    <group>
      {ROADS.map((r) =>
        r.axis === "v" ? (
          <mesh key={r.id} material={asphalt} position={[r.c, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[RW * 2, len]} />
          </mesh>
        ) : (
          <mesh key={r.id} material={asphaltH} position={[0, 0.025, r.c]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[len, RW * 2]} />
          </mesh>
        ),
      )}
      {fillets.map((f, i) => (
        <mesh key={i} material={patch} position={[f.x, 0.022, f.z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[JH - RW + 0.02, JH - RW + 0.02]} />
        </mesh>
      ))}
      {BAYS.map((b) => (
        <mesh key={b.id} material={bayMat} position={[(b.x0 + b.x1) / 2, 0.021, (b.z0 + b.z1) / 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[b.x1 - b.x0, b.z1 - b.z0]} />
        </mesh>
      ))}
      <mesh material={ring} position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[R_OUT, 64]} />
      </mesh>
    </group>
  );
}

function Markings() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const { rects, texts } = useMemo(() => buildMarkings(), []);
  const geo = useMemo(() => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ map: roadPaintTex(), color: "#eeeee7", roughness: 0.78, polygonOffset: true, polygonOffsetFactor: -2 }), []);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    rects.forEach((r, i) => {
      o.position.set(r.x, 0.045, r.z);
      o.rotation.set(0, r.rot, 0);
      o.scale.set(r.w, 1, r.l);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  }, [rects]);
  const textMat = useMemo(() => new THREE.MeshStandardMaterial({ map: roadTextTex("STOP"), transparent: true, depthWrite: false }), []);
  return (
    <>
      <instancedMesh ref={ref} args={[geo, mat, rects.length]} receiveShadow />
      {texts.map((t, i) => (
        <mesh key={i} material={textMat} position={[t.x, 0.05, t.z]} rotation={[-Math.PI / 2, 0, t.rot]}>
          <planeGeometry args={[3.4, 1.7]} />
        </mesh>
      ))}
    </>
  );
}

function Buildings() {
  const geo = useMemo(() => {
    const geos: THREE.BufferGeometry[] = [];
    const col = new THREE.Color();
    const roofCol = new THREE.Color("#9b8f80");
    const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, facade: boolean) => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(x, y, z);
      const uv = g.getAttribute("uv") as THREE.BufferAttribute;
      const colors = new Float32Array(uv.count * 3);
      col.set(color);
      for (let i = 0; i < uv.count; i++) {
        const face = Math.floor(i / 4);
        let c = col;
        if (!facade || face === 2 || face === 3) {
          uv.setXY(i, 0.06, 0.06);
          if (facade) c = roofCol;
        } else {
          const us = face < 2 ? d / 4 : w / 4;
          uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(us)), uv.getY(i) * Math.max(1, Math.round(h / 3.2)));
        }
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }
      g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      geos.push(g);
    };
    for (const b of BUILDINGS) {
      const w = b.x1 - b.x0;
      const d = b.z1 - b.z0;
      const cx = (b.x0 + b.x1) / 2;
      const cz = (b.z0 + b.z1) / 2;
      addBox(w, b.h, d, cx, b.h / 2, cz, b.color, true);
      addBox(w + 0.5, 0.45, d + 0.5, cx, b.h + 0.1, cz, b.trim, false);
      addBox(w + 0.12, 3.6, d + 0.12, cx, 1.8, cz, b.trim, false); // ground-floor plinth / shops
    }
    const merged = mergeGeometries(geos, false)!;
    geos.forEach((g) => g.dispose());
    return merged;
  }, []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ map: repeated(facadeTex(), 1, 1), vertexColors: true, roughness: 0.85 }), []);
  return <mesh geometry={geo} material={mat} castShadow receiveShadow />;
}

export function Trees({ points }: { points?: Vec2[] }) {
  const trees = useMemo(() => points ?? getTrees(), [points]);
  const trunk = useRef<THREE.InstancedMesh>(null);
  const crown = useRef<THREE.InstancedMesh>(null);
  const trunkGeo = useMemo(() => new THREE.CylinderGeometry(0.15, 0.22, 2.6, 6), []);
  const crownGeo = useMemo(() => {
    const lobes = [
      new THREE.IcosahedronGeometry(1.55, 1).scale(1, 0.95, 1),
      new THREE.IcosahedronGeometry(1.08, 1).translate(0.9, 0.12, 0.2),
      new THREE.IcosahedronGeometry(1.0, 1).translate(-0.78, 0.06, -0.28),
    ];
    const merged = mergeGeometries(lobes, false)!;
    lobes.forEach((lobe) => lobe.dispose());
    return merged;
  }, []);
  const trunkMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#6b4e34", roughness: 1 }), []);
  const crownMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.92, flatShading: false }), []);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    trees.forEach((t, i) => {
      o.position.set(t.x, 1.3, t.z);
      o.rotation.set(0, 0, 0);
      o.scale.set(1, 1, 1);
      o.updateMatrix();
      trunk.current?.setMatrixAt(i, o.matrix);
      const s = 0.85 + ((i * 37) % 10) / 25;
      o.position.set(t.x, 3.6 * s, t.z);
      o.rotation.set(0, i, 0);
      o.scale.set(s, s * 0.9, s);
      o.updateMatrix();
      crown.current?.setMatrixAt(i, o.matrix);
      c.setHSL(0.24 + ((i * 13) % 10) / 200, 0.45, 0.3 + ((i * 7) % 10) / 100);
      crown.current?.setColorAt(i, c);
    });
    if (trunk.current) trunk.current.instanceMatrix.needsUpdate = true;
    if (crown.current) {
      crown.current.instanceMatrix.needsUpdate = true;
      if (crown.current.instanceColor) crown.current.instanceColor.needsUpdate = true;
    }
  }, [trees]);
  return (
    <>
      <instancedMesh ref={trunk} args={[trunkGeo, trunkMat, trees.length]} castShadow />
      <instancedMesh ref={crown} args={[crownGeo, crownMat, trees.length]} castShadow />
    </>
  );
}

function Plaza() {
  const grass = useMemo(() => new THREE.MeshStandardMaterial({ map: repeated(grassTex(), 4, 4), roughness: 1 }), []);
  const stone = useMemo(() => new THREE.MeshStandardMaterial({ color: "#d9cfbd", roughness: 0.8 }), []);
  const water = useMemo(() => new THREE.MeshStandardMaterial({ color: "#3f8fb5", roughness: 0.1, metalness: 0.2 }), []);
  return (
    <group>
      <mesh material={stone} position={[0, 0.1, 0]} receiveShadow>
        <cylinderGeometry args={[R_IN, R_IN, 0.2, 48]} />
      </mesh>
      <mesh material={grass} position={[0, 0.21, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[R_IN - 0.4, 48]} />
      </mesh>
      <mesh material={stone} position={[0, 0.5, 0]} castShadow>
        <cylinderGeometry args={[3, 3.2, 0.7, 32]} />
      </mesh>
      <mesh material={water} position={[0, 0.86, 0]}>
        <cylinderGeometry args={[2.7, 2.7, 0.05, 32]} />
      </mesh>
      <mesh material={stone} position={[0, 1.8, 0]} castShadow>
        <cylinderGeometry args={[0.35, 0.5, 2.2, 12]} />
      </mesh>
      <mesh material={stone} position={[0, 3, 0]} castShadow>
        <sphereGeometry args={[0.6, 16, 12]} />
      </mesh>
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} material={grass} position={[sx * 22, 0.03, sz * 22]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[11, 11]} />
          </mesh>
        )),
      )}
    </group>
  );
}

/** Aluminium back plate shaped like the sign (octagon STOP, inverted triangle CEDA, round, square). */
function SignBack({ kind, material }: { kind: string; material: THREE.Material }) {
  if (kind === "stop")
    return (
      <mesh material={material} position={[0, 0, 0.05]} rotation={[0, 0, Math.PI / 8]}>
        <circleGeometry args={[0.43, 8]} />
      </mesh>
    );
  if (kind === "yield")
    return (
      <mesh material={material} position={[0, 0.05, 0.05]} rotation={[0, 0, -Math.PI / 2]}>
        <circleGeometry args={[0.45, 3]} />
      </mesh>
    );
  if (kind === "crossing" || kind === "parking")
    return (
      <mesh material={material} position={[0, 0, 0.05]}>
        <planeGeometry args={[0.84, 0.84]} />
      </mesh>
    );
  return (
    <mesh material={material} position={[0, 0, 0.05]}>
      <circleGeometry args={[0.41, 28]} />
    </mesh>
  );
}

export function Signs({ list }: { list?: SignDef[] }) {
  const signs = useMemo(() => list ?? getSigns(), [list]);
  const poleRef = useRef<THREE.InstancedMesh>(null);
  const poleGeo = useMemo(() => new THREE.CylinderGeometry(0.038, 0.038, 2.7, 10), []);
  const poleMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#8d9298", metalness: 0.6, roughness: 0.4 }), []);
  const backMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#7d8288", side: THREE.BackSide, metalness: 0.4, roughness: 0.5 }), []);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    signs.forEach((s, i) => {
      o.position.set(s.x, 1.35 + (s.y ?? 0), s.z);
      o.updateMatrix();
      poleRef.current?.setMatrixAt(i, o.matrix);
    });
    if (poleRef.current) poleRef.current.instanceMatrix.needsUpdate = true;
  }, [signs]);
  const faceMats = useMemo(() => {
    const m = new Map<string, THREE.MeshStandardMaterial>();
    for (const s of signs) {
      const k = `${s.kind}:${s.value ?? ""}`;
      if (!m.has(k)) m.set(k, new THREE.MeshStandardMaterial({ map: signTex(s.kind, s.value), alphaTest: 0.5, roughness: 0.35, metalness: 0.1 }));
    }
    return m;
  }, [signs]);
  return (
    <>
      <instancedMesh ref={poleRef} args={[poleGeo, poleMat, signs.length]} castShadow />
      {signs.map((s, i) => {
        const mat = faceMats.get(`${s.kind}:${s.value ?? ""}`)!;
        return (
          <group key={i} position={[s.x, 2.45 + (s.y ?? 0), s.z]} rotation={[0, s.rotY, 0]}>
            <mesh material={mat} position={[0, 0, 0.06]}>
              <planeGeometry args={[0.85, 0.85]} />
            </mesh>
            <SignBack kind={s.kind} material={backMat} />
            {/* galvanised clamp brackets holding the plate to the post */}
            <mesh material={poleMat} position={[0, 0.22, 0.02]}>
              <boxGeometry args={[0.16, 0.05, 0.05]} />
            </mesh>
            <mesh material={poleMat} position={[0, -0.22, 0.02]}>
              <boxGeometry args={[0.16, 0.05, 0.05]} />
            </mesh>
          </group>
        );
      })}
    </>
  );
}

function ParkedCars() {
  return (
    <>
      {PARKED.map((p, i) => (
        <group key={i} position={[p.x, 0, p.z]} rotation={[0, p.yaw, 0]}>
          <CarModel color={p.color} lite />
        </group>
      ))}
    </>
  );
}

export function City() {
  void GRID;
  return (
    <group>
      <Ground />
      <Roads />
      <Markings />
      <Buildings />
      <Trees />
      <Plaza />
      <Signs />
      <ParkedCars />
    </group>
  );
}
