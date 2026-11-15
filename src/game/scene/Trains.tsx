// Procedural Spanish commuter trains. The simulation owns movement; this file only draws carriages.
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Game } from "../sim/game";
import { TRAIN, sampleTrain } from "../sim/trains";

const VIEW_DISTANCE = 720;

function boxes(parts: THREE.BufferGeometry[]) {
  const geometry = mergeGeometries(parts, false);
  if (!geometry) throw new Error("No se pudo construir el tren");
  parts.forEach((part) => part.dispose());
  geometry.computeBoundingSphere();
  return geometry;
}

function useTrainAssets() {
  return useMemo(() => {
    const windows: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      for (const z of [-6.6, -4.6, -2.5, 0, 2.5, 4.6, 6.6]) {
        windows.push(new THREE.BoxGeometry(0.025, z === 0 ? 1.65 : 0.82, z === 0 ? 1.05 : 1.35).translate(side * 1.43, z === 0 ? 2.05 : 2.5, z));
      }
    }
    const stripe: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) stripe.push(new THREE.BoxGeometry(0.035, 0.38, 17.5).translate(side * 1.435, 1.25, 0));
    stripe.push(new THREE.BoxGeometry(2.55, 0.38, 0.035).translate(0, 1.25, 8.98));

    const under: THREE.BufferGeometry[] = [new THREE.BoxGeometry(2.25, 0.42, 15.8).translate(0, 0.72, 0)];
    for (const z of [-5.7, 5.7]) {
      under.push(new THREE.BoxGeometry(2.35, 0.4, 2.5).translate(0, 0.43, z));
      for (const dz of [-0.72, 0.72]) {
        for (const x of [-1.32, 1.32]) {
          under.push(new THREE.CylinderGeometry(0.39, 0.39, 0.16, 12).rotateZ(Math.PI / 2).translate(x, 0.4, z + dz));
        }
      }
    }
    return {
      body: new RoundedBoxGeometry(2.86, 2.95, 18, 1, 0.18).translate(0, 2.12, 0),
      roof: new THREE.BoxGeometry(2.58, 0.18, 17.25).translate(0, 3.63, 0),
      windows: boxes(windows),
      stripe: boxes(stripe),
      under: boxes(under),
      cab: new RoundedBoxGeometry(2.3, 0.9, 0.08, 1, 0.08).translate(0, 2.55, 9.01),
      mats: {
        body: new THREE.MeshStandardMaterial({ color: "#e7e8e5", metalness: 0.32, roughness: 0.34 }),
        roof: new THREE.MeshStandardMaterial({ color: "#9da3a5", metalness: 0.55, roughness: 0.5 }),
        glass: new THREE.MeshPhysicalMaterial({ color: "#183442", metalness: 0.25, roughness: 0.16, clearcoat: 0.8 }),
        stripe: new THREE.MeshStandardMaterial({ color: "#c82d35", metalness: 0.15, roughness: 0.45 }),
        under: new THREE.MeshStandardMaterial({ color: "#25292c", metalness: 0.55, roughness: 0.55 }),
        light: new THREE.MeshStandardMaterial({ color: "#fff5d7", emissive: "#fff1bd", emissiveIntensity: 2.2 }),
      },
    };
  }, []);
}

type Assets = ReturnType<typeof useTrainAssets>;

function TrainView({ game, index, assets }: { game: Game; index: number; assets: Assets }) {
  const groups = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => {
    const train = game.trains[index];
    if (!train) return;
    for (let i = 0; i < train.cars; i++) {
      const group = groups.current[i];
      if (!group) continue;
      const p = sampleTrain(train.path, train.s - i * TRAIN.CAR_GAP);
      group.visible = !!p && p.y > -5.75 && Math.hypot(p.x - game.car.x, p.z - game.car.z) < VIEW_DISTANCE;
      if (!p || !group.visible) continue;
      group.position.set(p.x, p.y + 0.23, p.z);
      group.rotation.order = "YXZ";
      group.rotation.set(-Math.atan(p.grade), p.yaw, 0);
    }
  });
  const train = game.trains[index];
  if (!train) return null;
  return (
    <group>
      {Array.from({ length: train.cars }, (_, i) => (
        <group key={i} ref={(g) => { groups.current[i] = g; }}>
          <mesh geometry={assets.body} material={assets.mats.body} castShadow receiveShadow />
          <mesh geometry={assets.roof} material={assets.mats.roof} castShadow />
          <mesh geometry={assets.windows} material={assets.mats.glass} />
          <mesh geometry={assets.stripe} material={assets.mats.stripe} />
          <mesh geometry={assets.under} material={assets.mats.under} castShadow />
          {i === 0 && (
            <>
              <mesh geometry={assets.cab} material={assets.mats.glass} />
              {[-0.82, 0.82].map((x) => (
                <mesh key={x} material={assets.mats.light} position={[x, 1.55, 9.04]}>
                  <circleGeometry args={[0.15, 12]} />
                </mesh>
              ))}
            </>
          )}
        </group>
      ))}
    </group>
  );
}

export function Trains({ game }: { game: Game }) {
  const assets = useTrainAssets();
  return (
    <group>
      {game.trains.map((train, i) => <TrainView key={train.id} game={game} index={i} assets={assets} />)}
    </group>
  );
}
