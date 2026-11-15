// Parked cars along the kerbs and bus stop shelters (instanced: a few draw calls for hundreds of objects).
import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ParkedCar, RoadNetwork } from "../sim/maps/network";
import type { Game } from "../sim/game";
import { carGeometries } from "./carGeometry";

const MAX_PARKED = 700;
const PARKED_RADIUS = 230;

/** Detailed parked cars, instanced around the player and refreshed every half second. */
export function ParkedCars({ game }: { game: Game }) {
  const body = useRef<THREE.InstancedMesh>(null);
  const glass = useRef<THREE.InstancedMesh>(null);
  const trim = useRef<THREE.InstancedMesh>(null);
  const tyres = useRef<THREE.InstancedMesh>(null);
  const rims = useRef<THREE.InstancedMesh>(null);
  const headlights = useRef<THREE.InstancedMesh>(null);
  const taillights = useRef<THREE.InstancedMesh>(null);
  const geos = useMemo(() => {
    const car = carGeometries();
    return {
      body: mergeGeometries([car.body.clone(), car.roof.clone(), car.paintTrim.clone()], false)!,
      glass: car.cabin,
      trim: car.darkTrim,
      tyres: car.allTyres,
      rims: car.allRims,
      headlights: car.head,
      taillights: car.brake,
    };
  }, []);
  const mats = useMemo(
    () => ({
      paint: new THREE.MeshPhysicalMaterial({ roughness: 0.29, metalness: 0.4, clearcoat: 0.75, clearcoatRoughness: 0.18, envMapIntensity: 1.25 }),
      glass: new THREE.MeshPhysicalMaterial({ color: "#415766", roughness: 0.09, metalness: 0.3, clearcoat: 0.8, envMapIntensity: 1.5 }),
      trim: new THREE.MeshStandardMaterial({ color: "#202328", roughness: 0.65 }),
      tyre: new THREE.MeshStandardMaterial({ color: "#111214", roughness: 0.96 }),
      rim: new THREE.MeshStandardMaterial({ color: "#aeb5bc", roughness: 0.27, metalness: 0.88 }),
      head: new THREE.MeshStandardMaterial({ color: "#e6edeb", roughness: 0.2, metalness: 0.2 }),
      brake: new THREE.MeshStandardMaterial({ color: "#7d1119", roughness: 0.25 }),
    }),
    [],
  );
  const timer = useRef(99);
  const shown = useRef<ParkedCar[] | null>(null);
  const color = useMemo(() => new THREE.Color(), []);
  useLayoutEffect(() => {
    timer.current = 99;
    if (body.current) {
      for (let i = 0; i < MAX_PARKED; i++) body.current.setColorAt(i, color.set("#cccccc"));
      body.current.count = 0;
    }
    for (const mesh of [glass.current, trim.current, tyres.current, rims.current, headlights.current, taillights.current]) if (mesh) mesh.count = 0;
  }, [color]);
  useFrame((_, dt) => {
    const list = game.parked;
    timer.current += dt;
    if (list !== shown.current) timer.current = 99;
    shown.current = list;
    if (timer.current < 0.5) return;
    timer.current = 0;
    const meshes = [body.current, glass.current, trim.current, tyres.current, rims.current, headlights.current, taillights.current];
    if (meshes.some((mesh) => !mesh)) return;
    const cx = game.mode === "menu" ? 0 : game.car.x;
    const cz = game.mode === "menu" ? 0 : game.car.z;
    const o = new THREE.Object3D();
    let n = 0;
    for (const p of list) {
      if (Math.abs(p.x - cx) > PARKED_RADIUS || Math.abs(p.z - cz) > PARKED_RADIUS) continue;
      o.position.set(p.x, 0, p.z);
      o.rotation.set(0, p.yaw, 0);
      o.scale.set(1, p.van ? 1.18 : 1, p.van ? 1.04 : 1);
      o.updateMatrix();
      for (const mesh of meshes) mesh!.setMatrixAt(n, o.matrix);
      color.set(p.color);
      body.current!.setColorAt(n, color);
      if (++n >= MAX_PARKED) break;
    }
    for (const mesh of meshes) {
      mesh!.count = n;
      mesh!.instanceMatrix.needsUpdate = true;
      if (mesh!.instanceColor) mesh!.instanceColor.needsUpdate = true;
    }
  });
  return (
    <group>
      <instancedMesh ref={body} args={[geos.body, mats.paint, MAX_PARKED]} castShadow receiveShadow frustumCulled={false} />
      <instancedMesh ref={glass} args={[geos.glass, mats.glass, MAX_PARKED]} frustumCulled={false} />
      <instancedMesh ref={trim} args={[geos.trim, mats.trim, MAX_PARKED]} frustumCulled={false} />
      <instancedMesh ref={tyres} args={[geos.tyres, mats.tyre, MAX_PARKED]} frustumCulled={false} />
      <instancedMesh ref={rims} args={[geos.rims, mats.rim, MAX_PARKED]} frustumCulled={false} />
      <instancedMesh ref={headlights} args={[geos.headlights, mats.head, MAX_PARKED]} frustumCulled={false} />
      <instancedMesh ref={taillights} args={[geos.taillights, mats.brake, MAX_PARKED]} frustumCulled={false} />
    </group>
  );
}

/** Bus shelters: roof, glass back panel, posts and bench, plus a pole with the blue bus sign. */
export function BusStops({ net }: { net: RoadNetwork }) {
  const frame = useRef<THREE.InstancedMesh>(null);
  const roof = useRef<THREE.InstancedMesh>(null);
  const glass = useRef<THREE.InstancedMesh>(null);
  const sign = useRef<THREE.InstancedMesh>(null);
  const geos = useMemo(() => {
    // local +Z faces the road
    return {
      frame: mergeGeometries([
        new THREE.BoxGeometry(0.08, 2.5, 0.08).translate(1.55, 1.25, -0.55),
        new THREE.BoxGeometry(0.08, 2.5, 0.08).translate(-1.55, 1.25, -0.55),
        new THREE.BoxGeometry(0.08, 2.5, 0.08).translate(1.55, 1.25, 0.45),
        new THREE.BoxGeometry(0.08, 2.5, 0.08).translate(-1.55, 1.25, 0.45),
        new THREE.BoxGeometry(2.6, 0.06, 0.4).translate(0, 0.48, -0.35), // bench
        new THREE.CylinderGeometry(0.04, 0.04, 2.9, 6).translate(2.3, 1.45, 0.6), // sign pole
      ]),
      roof: new THREE.BoxGeometry(3.4, 0.1, 1.5).translate(0, 2.55, -0.05),
      glass: mergeGeometries([
        new THREE.BoxGeometry(3.1, 1.9, 0.03).translate(0, 1.35, -0.6),
        new THREE.BoxGeometry(0.03, 1.9, 0.95).translate(1.55, 1.35, -0.1),
      ]),
      sign: new THREE.BoxGeometry(0.5, 0.5, 0.04).translate(2.3, 2.75, 0.62),
    };
  }, []);
  const mats = useMemo(
    () => ({
      frame: new THREE.MeshStandardMaterial({ color: "#59606a", metalness: 0.6, roughness: 0.4 }),
      roof: new THREE.MeshStandardMaterial({ color: "#2f3338", roughness: 0.6 }),
      glass: new THREE.MeshStandardMaterial({ color: "#a9c4d4", transparent: true, opacity: 0.35, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }),
      sign: new THREE.MeshStandardMaterial({ color: "#1f5fbf", emissive: "#1f5fbf", emissiveIntensity: 0.25, roughness: 0.4 }),
    }),
    [],
  );
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    net.busStops.forEach((b, i) => {
      o.position.set(b.x, 0, b.z);
      o.rotation.set(0, b.rotY, 0);
      o.updateMatrix();
      for (const r of [frame, roof, glass, sign]) r.current?.setMatrixAt(i, o.matrix);
    });
    for (const r of [frame, roof, glass, sign]) {
      if (!r.current) continue;
      r.current.instanceMatrix.needsUpdate = true;
      r.current.computeBoundingSphere();
    }
  }, [net]);
  const n = Math.max(1, net.busStops.length);
  return (
    <group>
      <instancedMesh ref={frame} args={[geos.frame, mats.frame, n]} castShadow />
      <instancedMesh ref={roof} args={[geos.roof, mats.roof, n]} castShadow />
      <instancedMesh ref={glass} args={[geos.glass, mats.glass, n]} />
      <instancedMesh ref={sign} args={[geos.sign, mats.sign, n]} />
    </group>
  );
}
