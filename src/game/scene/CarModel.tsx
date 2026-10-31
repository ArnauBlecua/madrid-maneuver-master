import { useMemo, type RefObject } from "react";
import * as THREE from "three";
import { textTex } from "./textures";

export interface CarParts {
  frontWheels: THREE.Group[];
  indL: THREE.Object3D[];
  indR: THREE.Object3D[];
  brake: THREE.MeshStandardMaterial | null;
  steeringWheel: THREE.Group | null;
  interior: THREE.Group | null;
  roof: THREE.Mesh | null;
}

export function emptyParts(): CarParts {
  return { frontWheels: [], indL: [], indR: [], brake: null, steeringWheel: null, interior: null, roof: null };
}

let shared: {
  glass: THREE.MeshStandardMaterial;
  tyre: THREE.MeshStandardMaterial;
  rim: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  head: THREE.MeshStandardMaterial;
  ind: THREE.MeshStandardMaterial;
  dash: THREE.MeshStandardMaterial;
  wheelGeo: THREE.CylinderGeometry;
  rimGeo: THREE.CylinderGeometry;
} | null = null;

function mats() {
  if (!shared) {
    shared = {
      glass: new THREE.MeshStandardMaterial({ color: "#46586b", roughness: 0.1, metalness: 0.5 }),
      tyre: new THREE.MeshStandardMaterial({ color: "#151515", roughness: 0.9 }),
      rim: new THREE.MeshStandardMaterial({ color: "#c9ccd1", roughness: 0.35, metalness: 0.8 }),
      trim: new THREE.MeshStandardMaterial({ color: "#222428", roughness: 0.7 }),
      head: new THREE.MeshStandardMaterial({ color: "#fffbe8", emissive: "#fff3c4", emissiveIntensity: 0.8 }),
      ind: new THREE.MeshStandardMaterial({ color: "#ffa320", emissive: "#ff8a00", emissiveIntensity: 3 }),
      dash: new THREE.MeshStandardMaterial({ color: "#26292e", roughness: 0.8 }),
      wheelGeo: new THREE.CylinderGeometry(0.34, 0.34, 0.24, 18).rotateZ(Math.PI / 2),
      rimGeo: new THREE.CylinderGeometry(0.2, 0.2, 0.26, 12).rotateZ(Math.PI / 2),
    };
  }
  return shared;
}

interface Props {
  color: string;
  lite?: boolean;
  player?: boolean;
  parts?: RefObject<CarParts>;
}

export function CarModel({ color, lite, player, parts }: Props) {
  const m = mats();
  const body = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.3 }), [color]);
  const brake = useMemo(() => new THREE.MeshStandardMaterial({ color: "#7a0b0b", emissive: "#ff1a1a", emissiveIntensity: 0.6 }), []);
  const signMat = useMemo(() => (player ? new THREE.MeshStandardMaterial({ map: textTex("autoescuela", "AUTOESCUELA", "#1d4fa0", "#ffffff", 256, 64, "bold 34px sans-serif"), emissive: "#1d4fa0", emissiveIntensity: 0.2 }) : null), [player]);
  if (parts?.current) parts.current.brake = brake;

  const wheelPositions: [number, number][] = [
    [0.82, 1.3],
    [-0.82, 1.3],
    [0.82, -1.3],
    [-0.82, -1.3],
  ];

  return (
    <group>
      <mesh material={body} position={[0, 0.6, 0]} castShadow>
        <boxGeometry args={[1.8, 0.55, 4.2]} />
      </mesh>
      <mesh material={body} position={[0, 0.9, 1.45]} rotation={[0.12, 0, 0]} castShadow>
        <boxGeometry args={[1.76, 0.08, 1.2]} />
      </mesh>
      <mesh material={m.glass} position={[0, 1.13, -0.25]} castShadow>
        <boxGeometry args={[1.58, 0.52, 2.2]} />
      </mesh>
      <mesh
        material={body}
        position={[0, 1.42, -0.32]}
        castShadow
        ref={(o) => {
          if (o && parts?.current) parts.current.roof = o;
        }}
      >
        <boxGeometry args={[1.62, 0.07, 1.86]} />
      </mesh>
      <mesh material={m.trim} position={[0, 0.42, 2.13]}>
        <boxGeometry args={[1.84, 0.2, 0.16]} />
      </mesh>
      <mesh material={m.trim} position={[0, 0.42, -2.13]}>
        <boxGeometry args={[1.84, 0.2, 0.16]} />
      </mesh>
      <mesh material={m.head} position={[0, 0.72, 2.11]}>
        <boxGeometry args={[1.4, 0.1, 0.04]} />
      </mesh>
      <mesh material={brake} position={[0, 0.74, -2.11]}>
        <boxGeometry args={[1.5, 0.12, 0.04]} />
      </mesh>
      {!lite && (
        <>
          {[0.77, -0.77].map((x) => (
            <mesh key={x} material={body} position={[x, 1.12, 0.84]} rotation={[-0.45, 0, 0]}>
              <boxGeometry args={[0.07, 0.62, 0.07]} />
            </mesh>
          ))}
          {wheelPositions.map(([x, z], i) => (
            <group
              key={i}
              position={[x, 0.34, z]}
              ref={(g) => {
                if (g && parts?.current && i < 2 && !parts.current.frontWheels.includes(g)) parts.current.frontWheels.push(g);
              }}
            >
              <mesh geometry={m.wheelGeo} material={m.tyre} castShadow />
              <mesh geometry={m.rimGeo} material={m.rim} />
            </group>
          ))}
          {[
            [0.8, 0.74, 2.1, "L"],
            [-0.8, 0.74, 2.1, "R"],
            [0.8, 0.76, -2.1, "L"],
            [-0.8, 0.76, -2.1, "R"],
          ].map(([x, y, z, s], i) => (
            <mesh
              key={i}
              material={m.ind}
              position={[x as number, y as number, z as number]}
              visible={false}
              ref={(o) => {
                if (!o || !parts?.current) return;
                const list = s === "L" ? parts.current.indL : parts.current.indR;
                if (!list.includes(o)) list.push(o);
              }}
            >
              <boxGeometry args={[0.2, 0.12, 0.08]} />
            </mesh>
          ))}
        </>
      )}
      {lite &&
        [1.3, -1.3].map((z) => (
          <mesh key={z} material={m.tyre} position={[0, 0.33, z]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.33, 0.33, 1.84, 14]} />
          </mesh>
        ))}
      {signMat && (
        <mesh material={signMat} position={[0, 1.58, -0.25]}>
          <boxGeometry args={[0.95, 0.24, 0.3]} />
        </mesh>
      )}
      {player && (
        <group
          visible={false}
          ref={(g) => {
            if (g && parts?.current) parts.current.interior = g;
          }}
        >
          <mesh material={m.dash} position={[0, 0.92, 0.82]}>
            <boxGeometry args={[1.56, 0.16, 0.4]} />
          </mesh>
          <mesh material={m.dash} position={[0.36, 0.99, 0.66]}>
            <boxGeometry args={[0.42, 0.1, 0.12]} />
          </mesh>
          <group
            position={[0.36, 0.97, 0.5]}
            rotation={[-0.45, 0, 0]}
            ref={(g) => {
              if (g && parts?.current) parts.current.steeringWheel = g;
            }}
          >
            <mesh material={m.trim}>
              <torusGeometry args={[0.17, 0.022, 10, 32]} />
            </mesh>
            <mesh material={m.trim}>
              <boxGeometry args={[0.32, 0.03, 0.02]} />
            </mesh>
            <mesh material={m.trim} position={[0, -0.08, 0]}>
              <boxGeometry args={[0.03, 0.16, 0.02]} />
            </mesh>
            <mesh material={body} position={[0, 0, 0.015]}>
              <cylinderGeometry args={[0.045, 0.045, 0.02, 16]} />
            </mesh>
          </group>
        </group>
      )}
    </group>
  );
}
