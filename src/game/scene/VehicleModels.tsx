// City bus and motorbike (procedural). Same CarParts contract as CarModel (brake lights only).
import { useMemo, type RefObject } from "react";
import * as THREE from "three";
import type { CarParts } from "./CarModel";
import { textTex } from "./textures";

let shared: {
  glass: THREE.MeshStandardMaterial;
  tyre: THREE.MeshStandardMaterial;
  rim: THREE.MeshStandardMaterial;
  white: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  head: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  jeans: THREE.MeshStandardMaterial;
} | null = null;

function mats() {
  shared ??= {
    glass: new THREE.MeshPhysicalMaterial({ color: "#2b3843", roughness: 0.06, metalness: 0.3, clearcoat: 0.8, envMapIntensity: 1.4 }),
    tyre: new THREE.MeshStandardMaterial({ color: "#141414", roughness: 0.9 }),
    rim: new THREE.MeshStandardMaterial({ color: "#b9bdc2", roughness: 0.35, metalness: 0.8 }),
    white: new THREE.MeshStandardMaterial({ color: "#f2f3f1", roughness: 0.4, metalness: 0.2 }),
    dark: new THREE.MeshStandardMaterial({ color: "#1d1f22", roughness: 0.6 }),
    head: new THREE.MeshStandardMaterial({ color: "#fffbe8", emissive: "#fff3c4", emissiveIntensity: 0.9 }),
    skin: new THREE.MeshStandardMaterial({ color: "#d9a882", roughness: 0.8 }),
    jeans: new THREE.MeshStandardMaterial({ color: "#2c3546", roughness: 0.9 }),
  };
  return shared;
}

function useBrake(parts?: RefObject<CarParts>) {
  const brake = useMemo(() => new THREE.MeshStandardMaterial({ color: "#7a0b0b", emissive: "#ff1a1a", emissiveIntensity: 0.6 }), []);
  if (parts?.current) parts.current.brake = brake;
  return brake;
}

/** 12 m urban bus: white body with a coloured skirt and stripe, tinted window band, destination display. */
export function BusModel({ color, parts }: { color: string; parts?: RefObject<CarParts> }) {
  const m = mats();
  const brake = useBrake(parts);
  const livery = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.2 }), [color]);
  const display = useMemo(
    () => new THREE.MeshStandardMaterial({ map: textTex("bus-display", "SANT CUGAT · CENTRE", "#111111", "#ffb000", 512, 64, "bold 34px monospace"), emissive: "#ffb000", emissiveIntensity: 0.35 }),
    [],
  );
  const wheel = useMemo(() => new THREE.CylinderGeometry(0.5, 0.5, 0.32, 18).rotateZ(Math.PI / 2), []);
  return (
    <group>
      <mesh material={m.white} position={[0, 1.75, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.52, 2.85, 11.9]} />
      </mesh>
      <mesh material={livery} position={[0, 0.72, 0]}>
        <boxGeometry args={[2.54, 0.6, 11.92]} />
      </mesh>
      <mesh material={livery} position={[0, 1.28, 0]}>
        <boxGeometry args={[2.545, 0.12, 11.93]} />
      </mesh>
      {/* side windows and windscreen */}
      <mesh material={m.glass} position={[0, 2.25, -0.4]}>
        <boxGeometry args={[2.56, 1.05, 10.6]} />
      </mesh>
      <mesh material={m.glass} position={[0, 1.95, 5.96]}>
        <boxGeometry args={[2.3, 1.75, 0.04]} />
      </mesh>
      <mesh material={m.glass} position={[0, 2.2, -5.96]}>
        <boxGeometry args={[2.2, 1.1, 0.04]} />
      </mesh>
      <mesh material={display} position={[0, 3.0, 5.97]}>
        <boxGeometry args={[2.0, 0.3, 0.03]} />
      </mesh>
      <mesh material={m.dark} position={[0, 3.25, -1.5]} castShadow>
        <boxGeometry args={[2.0, 0.3, 3.2]} />
      </mesh>
      {[0.85, -0.85].map((x) => (
        <mesh key={x} material={m.head} position={[x, 0.75, 5.97]}>
          <boxGeometry args={[0.36, 0.16, 0.04]} />
        </mesh>
      ))}
      {[0.95, -0.95].map((x) => (
        <mesh key={x} material={brake} position={[x, 0.9, -5.97]}>
          <boxGeometry args={[0.22, 0.45, 0.04]} />
        </mesh>
      ))}
      {[
        [1.1, 3.9],
        [-1.1, 3.9],
        [1.1, -2.6],
        [-1.1, -2.6],
      ].map(([x, z], i) => (
        <group key={i} position={[x!, 0.5, z!]}>
          <mesh geometry={wheel} material={m.tyre} castShadow />
        </group>
      ))}
    </group>
  );
}

/** Motorbike with rider (helmet in the bike's colour). */
export function MotoModel({ color, parts }: { color: string; parts?: RefObject<CarParts> }) {
  const m = mats();
  const brake = useBrake(parts);
  const paint = useMemo(() => new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.15, envMapIntensity: 1.2 }), [color]);
  const wheel = useMemo(() => new THREE.CylinderGeometry(0.31, 0.31, 0.12, 16).rotateZ(Math.PI / 2), []);
  return (
    <group>
      {[0.68, -0.68].map((z) => (
        <mesh key={z} geometry={wheel} material={m.tyre} position={[0, 0.31, z]} castShadow />
      ))}
      <mesh material={m.rim} position={[0, 0.55, 0]} rotation={[0.25, 0, 0]}>
        <boxGeometry args={[0.12, 0.12, 1.15]} />
      </mesh>
      <mesh material={paint} position={[0, 0.78, 0.22]} castShadow>
        <boxGeometry args={[0.34, 0.26, 0.6]} />
      </mesh>
      <mesh material={m.dark} position={[0, 0.82, -0.3]}>
        <boxGeometry args={[0.3, 0.1, 0.6]} />
      </mesh>
      <mesh material={m.rim} position={[0, 0.98, 0.55]}>
        <boxGeometry args={[0.7, 0.04, 0.04]} />
      </mesh>
      <mesh material={m.head} position={[0, 0.85, 0.72]}>
        <boxGeometry args={[0.16, 0.12, 0.04]} />
      </mesh>
      <mesh material={brake} position={[0, 0.8, -0.62]}>
        <boxGeometry args={[0.16, 0.08, 0.04]} />
      </mesh>
      {/* rider */}
      <mesh material={m.jeans} position={[0, 1.02, -0.18]}>
        <boxGeometry args={[0.36, 0.2, 0.42]} />
      </mesh>
      <mesh material={m.dark} position={[0, 1.38, -0.08]} rotation={[0.35, 0, 0]} castShadow>
        <capsuleGeometry args={[0.18, 0.42, 4, 8]} />
      </mesh>
      <mesh material={paint} position={[0, 1.82, 0.05]} castShadow>
        <sphereGeometry args={[0.16, 14, 10]} />
      </mesh>
      {[0.2, -0.2].map((x) => (
        <mesh key={x} material={m.dark} position={[x, 1.42, 0.2]} rotation={[1.0, 0, 0]}>
          <boxGeometry args={[0.08, 0.45, 0.08]} />
        </mesh>
      ))}
    </group>
  );
}
