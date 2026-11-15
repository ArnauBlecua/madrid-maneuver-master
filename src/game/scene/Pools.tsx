import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { RoadNetwork } from "../sim/maps/network";
import { Flat, GROUND_STENCIL } from "./geom";
import data from "./pools.json";

/** Only surveyed outdoor ground-level pools; no invented pools beside houses. */
export function Pools({ net }: { net: RoadNetwork }) {
  const geometry = useMemo(() => {
    const water = new Flat();
    const rim = new Flat();
    const city = Object.values(data.cities).find((c) => c.origin.lat === net.raw.origin.lat && c.origin.lon === net.raw.origin.lon);
    for (const pool of city?.pools ?? []) {
      water.polygon(pool.p);
      // A narrow coping strip follows every surveyed edge, including curved pools.
      for (let i = 0; i < pool.p.length; i += 2) {
        const j = (i + 2) % pool.p.length;
        const x = pool.p[i], z = pool.p[i + 1], bx = pool.p[j], bz = pool.p[j + 1];
        if (x === undefined || z === undefined || bx === undefined || bz === undefined) continue;
        rim.ribbon([{ x, z }, { x: bx, z: bz }], 0.22);
      }
    }
    return { water: water.geometry(0.075), rim: rim.geometry(0.105) };
  }, [net]);
  const materials = useMemo(() => ({
    water: new THREE.MeshStandardMaterial({ color: "#28afc5", roughness: 0.18, metalness: 0.15, envMapIntensity: 1.5, ...GROUND_STENCIL }),
    rim: new THREE.MeshStandardMaterial({ color: "#e5e7df", roughness: 0.85, ...GROUND_STENCIL }),
  }), []);
  useEffect(() => () => { geometry.water.dispose(); geometry.rim.dispose(); }, [geometry]);
  useEffect(() => () => { materials.water.dispose(); materials.rim.dispose(); }, [materials]);
  return <group name="piscinas-mapeadas">
    <mesh name="agua-piscinas" geometry={geometry.water} material={materials.water} receiveShadow />
    <mesh geometry={geometry.rim} material={materials.rim} receiveShadow />
  </group>;
}