// Parked cars along the kerbs and bus stop shelters (instanced: a few draw calls for hundreds of objects).
import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ParkedCar, RoadNetwork } from "../sim/maps/network";
import type { Game } from "../sim/game";

const MAX_PARKED = 700;
const PARKED_RADIUS = 230;

/** Only the parked cars around the player are drawn; the set is refreshed every half second. */
export function ParkedCars({ game }: { game: Game }) {
  const body = useRef<THREE.InstancedMesh>(null);
  const roof = useRef<THREE.InstancedMesh>(null);
  const glass = useRef<THREE.InstancedMesh>(null);
  const wheels = useRef<THREE.InstancedMesh>(null);
  const lights = useRef<THREE.InstancedMesh>(null);
  const geos = useMemo(() => {
    const wheel = (x: number, z: number) => new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12).rotateZ(Math.PI / 2).translate(x, 0.32, z);
    return {
      body: mergeGeometries([
        new THREE.BoxGeometry(1.78, 0.56, 4.15).translate(0, 0.62, 0),
        new THREE.BoxGeometry(1.74, 0.1, 1.15).rotateX(0.1).translate(0, 0.9, 1.45),
      ]),
      roof: new THREE.BoxGeometry(1.6, 0.07, 1.85).translate(0, 1.42, -0.3),
      glass: new THREE.BoxGeometry(1.56, 0.5, 2.15).translate(0, 1.15, -0.25),
      wheels: mergeGeometries([wheel(0.8, 1.3), wheel(-0.8, 1.3), wheel(0.8, -1.3), wheel(-0.8, -1.3)]),
      lights: mergeGeometries([
        new THREE.BoxGeometry(1.4, 0.1, 0.04).translate(0, 0.72, 2.09),
        new THREE.BoxGeometry(1.5, 0.12, 0.04).translate(0, 0.74, -2.09),
      ]),
    };
  }, []);
  const mats = useMemo(
    () => ({
      paint: new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.35 }),
      glass: new THREE.MeshStandardMaterial({ color: "#6d8091", roughness: 0.12, metalness: 0.35 }),
      tyre: new THREE.MeshStandardMaterial({ color: "#161616", roughness: 0.9 }),
      lights: new THREE.MeshStandardMaterial({ color: "#d8d2c4", roughness: 0.3 }),
    }),
    [],
  );
  const timer = useRef(99);
  const shown = useRef<ParkedCar[] | null>(null);
  const color = useMemo(() => new THREE.Color(), []);
  useLayoutEffect(() => {
    timer.current = 99;
    // create the per-instance colour buffers before the first render so the shader is compiled with them
    for (const m of [body.current, roof.current]) {
      if (!m) continue;
      for (let i = 0; i < MAX_PARKED; i++) m.setColorAt(i, color.set("#cccccc"));
      m.count = 0;
    }
    for (const m of [glass.current, wheels.current, lights.current]) if (m) m.count = 0;
  }, [color]);
  useFrame((_, dt) => {
    // the session's list (a parking exercise takes one car out): refresh at once when it changes
    const list = game.parked;
    timer.current += dt;
    if (list !== shown.current) timer.current = 99;
    shown.current = list;
    if (timer.current < 0.5) return;
    timer.current = 0;
    const meshes = [body.current, roof.current, glass.current, wheels.current, lights.current];
    if (meshes.some((m) => !m)) return;
    const cx = game.mode === "menu" ? 0 : game.car.x;
    const cz = game.mode === "menu" ? 0 : game.car.z;
    const o = new THREE.Object3D();
    let n = 0;
    for (const p of list) {
      if (Math.abs(p.x - cx) > PARKED_RADIUS || Math.abs(p.z - cz) > PARKED_RADIUS) continue;
      o.position.set(p.x, 0, p.z);
      o.rotation.set(0, p.yaw, 0);
      // vans: taller body, same footprint
      o.scale.set(1, p.van ? 1.35 : 1, p.van ? 1.04 : 1);
      o.updateMatrix();
      for (const m of meshes) m!.setMatrixAt(n, o.matrix);
      color.set(p.color);
      body.current!.setColorAt(n, color);
      roof.current!.setColorAt(n, color);
      if (++n >= MAX_PARKED) break;
    }
    for (const m of meshes) {
      m!.count = n;
      m!.instanceMatrix.needsUpdate = true;
      if (m!.instanceColor) m!.instanceColor.needsUpdate = true;
    }
  });
  return (
    <group>
      <instancedMesh ref={body} args={[geos.body, mats.paint, MAX_PARKED]} castShadow receiveShadow frustumCulled={false} />
      <instancedMesh ref={roof} args={[geos.roof, mats.paint, MAX_PARKED]} castShadow frustumCulled={false} />
      <instancedMesh ref={glass} args={[geos.glass, mats.glass, MAX_PARKED]} frustumCulled={false} />
      <instancedMesh ref={wheels} args={[geos.wheels, mats.tyre, MAX_PARKED]} frustumCulled={false} />
      <instancedMesh ref={lights} args={[geos.lights, mats.lights, MAX_PARKED]} frustumCulled={false} />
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
