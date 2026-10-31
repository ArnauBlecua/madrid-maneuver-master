import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Game } from "../sim/game";
import { armGroup, getLightPosts, lightState } from "../sim/world";
import { CarModel, emptyParts, type CarParts } from "./CarModel";
import { Cockpit } from "./Cockpit";

const BLINK = 0.75; // s per on/off cycle

function blinkOn(t: number) {
  return t % BLINK < BLINK / 2;
}

export function PlayerCar({ game }: { game: Game }) {
  const group = useRef<THREE.Group>(null);
  const parts = useRef<CarParts>(emptyParts());
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const c = game.car;
    g.position.set(c.x, 0, c.z);
    g.rotation.y = c.yaw;
    const p = parts.current;
    for (const w of p.frontWheels) w.rotation.y = c.steer;
    const fp = game.cameraMode === "first" && game.mode !== "menu";
    if (p.roof) p.roof.visible = !fp;
    const on = blinkOn(game.t);
    for (const o of p.indL) o.visible = (game.indicator === "left" || game.hazard) && on;
    for (const o of p.indR) o.visible = (game.indicator === "right" || game.hazard) && on;
    if (p.head) p.head.emissiveIntensity = game.headlights ? 3.5 : 0.8;
    if (p.brake) p.brake.emissiveIntensity = game.braking ? 3 : 0.6;
  });
  return (
    <group ref={group}>
      <CarModel color="#f4f4f2" player parts={parts} />
      <Cockpit game={game} />
    </group>
  );
}

function AICarView({ game, index }: { game: Game; index: number }) {
  const group = useRef<THREE.Group>(null);
  const parts = useRef<CarParts>(emptyParts());
  const color = game.ai[index]?.color ?? "#888";
  useFrame(() => {
    const a = game.ai[index];
    const g = group.current;
    if (!a || !g) return;
    g.position.set(a.x, 0, a.z);
    g.rotation.y = a.yaw;
    if (parts.current.brake) parts.current.brake.emissiveIntensity = a.braking || a.speed < 0.1 ? 2.5 : 0.6;
  });
  return (
    <group ref={group}>
      <CarModel color={color} parts={parts} />
    </group>
  );
}

export function AICars({ game }: { game: Game }) {
  return (
    <>
      {game.ai.map((a, i) => (
        <AICarView key={a.id} game={game} index={i} />
      ))}
    </>
  );
}

function PedView({ game, index }: { game: Game; index: number }) {
  const group = useRef<THREE.Group>(null);
  const legL = useRef<THREE.Mesh>(null);
  const legR = useRef<THREE.Mesh>(null);
  const p0 = game.peds[index]!;
  const shirt = useMemo(() => new THREE.MeshStandardMaterial({ color: p0.color, roughness: 0.8 }), [p0.color]);
  const skin = useMemo(() => new THREE.MeshStandardMaterial({ color: "#e0b48e", roughness: 0.8 }), []);
  const pants = useMemo(() => new THREE.MeshStandardMaterial({ color: "#2c3546", roughness: 0.9 }), []);
  useFrame(() => {
    const p = game.peds[index];
    const g = group.current;
    if (!p || !g) return;
    g.position.set(p.x, 0, p.z);
    g.rotation.y = p.yaw;
    const swing = p.state === "cross" ? Math.sin(p.walk) * 0.5 : 0;
    if (legL.current) legL.current.rotation.x = swing;
    if (legR.current) legR.current.rotation.x = -swing;
  });
  return (
    <group ref={group}>
      <mesh ref={legL} material={pants} position={[0.1, 0.45, 0]} castShadow>
        <boxGeometry args={[0.14, 0.9, 0.16]} />
      </mesh>
      <mesh ref={legR} material={pants} position={[-0.1, 0.45, 0]} castShadow>
        <boxGeometry args={[0.14, 0.9, 0.16]} />
      </mesh>
      <mesh material={shirt} position={[0, 1.2, 0]} castShadow>
        <capsuleGeometry args={[0.2, 0.45, 4, 8]} />
      </mesh>
      <mesh material={skin} position={[0, 1.68, 0]} castShadow>
        <sphereGeometry args={[0.14, 12, 10]} />
      </mesh>
    </group>
  );
}

export function Pedestrians({ game }: { game: Game }) {
  return (
    <>
      {game.peds.map((_, i) => (
        <PedView key={i} game={game} index={i} />
      ))}
    </>
  );
}

export function TrafficLights({ game }: { game: Game }) {
  const posts = useMemo(() => getLightPosts(), []);
  const lamps = useMemo(
    () =>
      posts.map(() => ({
        red: new THREE.MeshStandardMaterial({ color: "#3a0b0b", emissive: "#ff2a1a", emissiveIntensity: 0 }),
        amber: new THREE.MeshStandardMaterial({ color: "#3a2a0b", emissive: "#ffae1a", emissiveIntensity: 0 }),
        green: new THREE.MeshStandardMaterial({ color: "#0b3a1a", emissive: "#1aff6a", emissiveIntensity: 0 }),
      })),
    [posts],
  );
  const housing = useMemo(() => new THREE.MeshStandardMaterial({ color: "#1c1e21", roughness: 0.6 }), []);
  const pole = useMemo(() => new THREE.MeshStandardMaterial({ color: "#3b4046", metalness: 0.5, roughness: 0.5 }), []);
  useFrame(() => {
    posts.forEach((p, i) => {
      const s = lightState(p.junction, armGroup(p.junction, p.arm), game.t);
      const l = lamps[i]!;
      l.red.emissiveIntensity = s === "red" ? 4 : 0;
      l.amber.emissiveIntensity = s === "amber" ? 4 : 0;
      l.green.emissiveIntensity = s === "green" ? 4 : 0;
    });
  });
  return (
    <>
      {posts.map((p, i) => (
        <group key={i} position={[p.x, 0, p.z]} rotation={[0, p.rotY, 0]}>
          <mesh material={pole} position={[0, 1.6, 0]} castShadow>
            <cylinderGeometry args={[0.07, 0.07, 3.2, 8]} />
          </mesh>
          <mesh material={housing} position={[0, 3.35, 0]} castShadow>
            <boxGeometry args={[0.38, 1.1, 0.3]} />
          </mesh>
          {(["red", "amber", "green"] as const).map((k, n) => (
            <mesh key={k} material={lamps[i]![k]} position={[0, 3.7 - n * 0.34, 0.16]}>
              <sphereGeometry args={[0.12, 14, 10]} />
            </mesh>
          ))}
        </group>
      ))}
    </>
  );
}
