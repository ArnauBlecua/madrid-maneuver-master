import { useMemo, type RefObject } from "react";
import * as THREE from "three";
import { textTex } from "./textures";
import { carGeometries, WHEELS } from "./carGeometry";

export interface CarParts {
  frontWheels: THREE.Group[];
  indL: THREE.Object3D[];
  indR: THREE.Object3D[];
  brake: THREE.MeshStandardMaterial | null;
  head: THREE.MeshStandardMaterial | null;
  steeringWheel: THREE.Group | null;
  interior: THREE.Group | null;
  roof: THREE.Mesh | null;
  cabin?: THREE.Mesh | null;
  /** painted body panels, hidden in first person (seen from inside they cover the view) */
  shell?: THREE.Object3D[];
}

export function emptyParts(): CarParts {
  return { frontWheels: [], indL: [], indR: [], brake: null, head: null, steeringWheel: null, interior: null, roof: null };
}

let shared: {
  glass: THREE.MeshPhysicalMaterial;
  tyre: THREE.MeshStandardMaterial;
  rim: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  head: THREE.MeshStandardMaterial;
  ind: THREE.MeshStandardMaterial;
  plate: THREE.MeshStandardMaterial;
} | null = null;

function mats() {
  if (!shared) {
    shared = {
      glass: new THREE.MeshPhysicalMaterial({
        color: "#354b5b",
        roughness: 0.08,
        metalness: 0.32,
        clearcoat: 0.9,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.65,
      }),
      tyre: new THREE.MeshStandardMaterial({ color: "#111214", roughness: 0.96 }),
      rim: new THREE.MeshStandardMaterial({ color: "#b8bec5", roughness: 0.24, metalness: 0.9, envMapIntensity: 1.25 }),
      trim: new THREE.MeshStandardMaterial({ color: "#202328", roughness: 0.62, metalness: 0.15 }),
      head: new THREE.MeshStandardMaterial({ color: "#e9f2f5", emissive: "#fff3d4", emissiveIntensity: 0.65, roughness: 0.18, metalness: 0.25 }),
      ind: new THREE.MeshStandardMaterial({ color: "#ff9d18", emissive: "#ff7b00", emissiveIntensity: 2.4, roughness: 0.25 }),
      plate: new THREE.MeshStandardMaterial({ map: textTex("matricula", "6241 MBC", "#f4f4ed", "#17202a", 256, 64, "bold 35px monospace"), roughness: 0.55 }),
    };
  }
  return shared;
}

interface Props {
  color: string;
  lite?: boolean;
  player?: boolean;
  parts?: RefObject<CarParts>;
  /** "van": taller body and cabin, with the same mechanical footprint. */
  variant?: "car" | "van";
}

export function CarModel({ color, lite, player, parts, variant = "car" }: Props) {
  const m = mats();
  const g = carGeometries(variant);
  const body = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.27,
        metalness: 0.42,
        clearcoat: 0.85,
        clearcoatRoughness: 0.16,
        envMapIntensity: 1.35,
      }),
    [color],
  );
  const brake = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#8f1018", emissive: "#ff1828", emissiveIntensity: 0.55, roughness: 0.24 }),
    [],
  );
  const signMat = useMemo(
    () => (player ? new THREE.MeshStandardMaterial({ map: textTex("autoescuela", "AUTOESCUELA", "#1d4fa0", "#ffffff", 256, 64, "bold 34px sans-serif"), roughness: 0.45 }) : null),
    [player],
  );
  const playerHead = useMemo(
    () => (player ? new THREE.MeshStandardMaterial({ color: "#e9f2f5", emissive: "#fff3d4", emissiveIntensity: 0.65, roughness: 0.18, metalness: 0.25 }) : null),
    [player],
  );
  if (parts?.current) {
    parts.current.brake = brake;
    parts.current.head = playerHead;
  }

  const indicator = (side: "L" | "R") => (
    <mesh
      geometry={side === "L" ? g.indicatorL : g.indicatorR}
      material={m.ind}
      visible={false}
      ref={(o) => {
        if (!o || !parts?.current) return;
        const list = side === "L" ? parts.current.indL : parts.current.indR;
        if (!list.includes(o)) list.push(o);
      }}
    />
  );

  const shellRef = (o: THREE.Object3D | null) => {
    if (!o || !parts?.current) return;
    const list = (parts.current.shell ??= []);
    if (!list.includes(o)) list.push(o);
  };

  return (
    <group>
      <mesh geometry={g.body} material={body} castShadow receiveShadow ref={shellRef} />
      <mesh geometry={g.cabin} material={m.glass} castShadow ref={(o) => { if (o && parts?.current) parts.current.cabin = o; }} />
      <mesh
        geometry={g.roof}
        material={body}
        castShadow
        ref={(o) => {
          if (o && parts?.current) parts.current.roof = o;
        }}
      />
      <mesh geometry={g.paintTrim} material={body} castShadow ref={shellRef} />
      <mesh geometry={g.darkTrim} material={m.trim} castShadow ref={shellRef} />
      <mesh geometry={g.head} material={playerHead ?? m.head} />
      <mesh geometry={g.brake} material={brake} />
      {!lite && (
        <>
          {indicator("L")}
          {indicator("R")}
          <mesh geometry={g.plates} material={m.plate} />
        </>
      )}
      {player ? (
        WHEELS.map(([x, z], i) => (
          <group
            key={i}
            position={[x, 0.34, z]}
            ref={(wheel) => {
              if (wheel && parts?.current && i < 2 && !parts.current.frontWheels.includes(wheel)) parts.current.frontWheels.push(wheel);
            }}
          >
            <mesh geometry={g.tyre} material={m.tyre} castShadow />
            <mesh geometry={g.rim} material={m.rim} />
          </group>
        ))
      ) : (
        <>
          <mesh geometry={g.allTyres} material={m.tyre} castShadow />
          <mesh geometry={g.allRims} material={m.rim} />
        </>
      )}
      {signMat && (
        <group position={[0, 1.63, -0.28]}>
          <mesh material={m.trim} position={[0, -0.1, 0]}>
            <boxGeometry args={[0.65, 0.12, 0.22]} />
          </mesh>
          <mesh material={signMat}>
            <boxGeometry args={[1.0, 0.25, 0.3]} />
          </mesh>
        </group>
      )}
    </group>
  );
}
