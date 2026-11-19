import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { upcomingTurn } from "../sim/traffic";
import type { Game } from "../sim/game";
import { lightState } from "../sim/world";
import { CarModel, emptyParts, type CarParts } from "./CarModel";
import { Cockpit } from "./Cockpit";
import { feel } from "./feel";
import { BusModel, MotoModel } from "./VehicleModels";
import { blobShadowTex } from "./textures";

const BLINK = 0.75; // s per on/off cycle

function blinkOn(t: number) {
  return t % BLINK < BLINK / 2;
}

export function PlayerCar({ game }: { game: Game }) {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const parts = useRef<CarParts>(emptyParts());
  const contactShadow = useMemo(
    () => new THREE.MeshBasicMaterial({ map: blobShadowTex(), transparent: true, opacity: 0.52, depthWrite: false, toneMapped: false }),
    [],
  );
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const c = game.car;
    g.position.set(c.x, game.carY, c.z);
    // yaw, then the road slope (nose up on climbs)
    g.rotation.order = "YXZ";
    g.rotation.set(-Math.atan(game.carGrade), c.yaw, 0);
    // body leans on its springs (pivot near the ground); local +X is the car's left
    if (body.current) {
      body.current.rotation.x = feel.pitch;
      body.current.rotation.z = -feel.roll;
    }
    const p = parts.current;
    for (const w of p.frontWheels) w.rotation.y = c.steer;
    const fp = game.cameraMode === "first" && game.mode !== "menu";
    if (p.roof) p.roof.visible = !fp;
    if (p.cabin) p.cabin.visible = !fp;
    if (p.shell) for (const o of p.shell) o.visible = !fp; // tinted glass shell would grey out the view from inside
    const on = blinkOn(game.t);
    for (const o of p.indL) o.visible = (game.indicator === "left" || game.hazard) && on;
    for (const o of p.indR) o.visible = (game.indicator === "right" || game.hazard) && on;
    if (p.head) p.head.emissiveIntensity = game.headlights ? 3.5 : 0.8;
    if (p.brake) p.brake.emissiveIntensity = game.braking ? 3 : 0.6;
  });
  return (
    <group ref={group}>
      <mesh material={contactShadow} position={[0, 0.055, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
        <planeGeometry args={[2.55, 5.25]} />
      </mesh>
      <group ref={body}>
        <CarModel color="#f4f4f2" player parts={parts} />
      </group>
      <Cockpit game={game} />
    </group>
  );
}

function AICarView({ game, index }: { game: Game; index: number }) {
  const group = useRef<THREE.Group>(null);
  const parts = useRef<CarParts>(emptyParts());
  const color = game.ai[index]?.color ?? "#888";
  const variant = game.ai[index]?.kind ?? "car";
  const body = useRef<THREE.Group>(null);
  const lastSpeed = useRef(0);
  useFrame((_, dt) => {
    const a = game.ai[index];
    const g = group.current;
    if (!a || !g) return;
    // far-away traffic is not drawn
    g.visible = Math.abs(a.x - game.car.x) < AI_VIEW && Math.abs(a.z - game.car.z) < AI_VIEW;
    if (!g.visible) return;
    g.position.set(a.x, a.y, a.z);
    g.rotation.order = "YXZ";
    g.rotation.set(-Math.atan(a.grade), a.yaw, 0);
    if (body.current && dt > 0) {
      const acc = (a.speed - lastSpeed.current) / Math.min(dt, 0.1);
      lastSpeed.current = a.speed;
      body.current.rotation.x += (Math.max(-0.04, Math.min(0.04, -acc * 0.006)) - body.current.rotation.x) * Math.min(1, dt * 6);
    }
    if (parts.current.brake) parts.current.brake.emissiveIntensity = a.braking || a.speed < 0.1 ? 2.5 : 0.6;
    // indicators before a turn
    const turn = upcomingTurn(a.path, a.s);
    const on = blinkOn(game.t + a.id * 0.13);
    for (const o of parts.current.indL) o.visible = turn === "left" && on;
    for (const o of parts.current.indR) o.visible = turn === "right" && on;
  });
  return (
    <group ref={group}>
      <group ref={body}>
        {variant === "bus" ? (
          <BusModel color={color} parts={parts} />
        ) : variant === "moto" ? (
          <MotoModel color={color} parts={parts} />
        ) : (
          <CarModel color={color} parts={parts} variant={variant} />
        )}
      </group>
    </group>
  );
}

const AI_VIEW = 260;

export function AICars({ game }: { game: Game }) {
  return (
    <>
      {game.ai.map((a, i) => (
        <AICarView key={a.id} game={game} index={i} />
      ))}
    </>
  );
}

interface PedLike {
  x: number;
  z: number;
  yaw: number;
  walk: number;
  color: string;
}

function PedView({ get, moving }: { get: () => PedLike | undefined; moving: (p: PedLike) => boolean }) {
  const group = useRef<THREE.Group>(null);
  const legL = useRef<THREE.Mesh>(null);
  const legR = useRef<THREE.Mesh>(null);
  const armL = useRef<THREE.Mesh>(null);
  const armR = useRef<THREE.Mesh>(null);
  const p0 = get();
  const shirt = useMemo(() => new THREE.MeshStandardMaterial({ color: p0?.color ?? "#888", roughness: 0.8 }), [p0?.color]);
  const skin = useMemo(() => new THREE.MeshStandardMaterial({ color: "#e0b48e", roughness: 0.8 }), []);
  const pants = useMemo(() => new THREE.MeshStandardMaterial({ color: "#2c3546", roughness: 0.9 }), []);
  useFrame(({ camera }) => {
    const p = get();
    const g = group.current;
    if (!p || !g) return;
    g.visible = Math.abs(p.x - camera.position.x) < 160 && Math.abs(p.z - camera.position.z) < 160;
    if (!g.visible) return;
    g.position.set(p.x, 0, p.z);
    g.rotation.y = p.yaw;
    const swing = moving(p) ? Math.sin(p.walk) * 0.5 : 0;
    if (legL.current) legL.current.rotation.x = swing;
    if (legR.current) legR.current.rotation.x = -swing;
    if (armL.current) armL.current.rotation.x = -swing * 0.7;
    if (armR.current) armR.current.rotation.x = swing * 0.7;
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
      <mesh ref={armL} material={shirt} position={[0.27, 1.2, 0]}>
        <boxGeometry args={[0.09, 0.55, 0.1]} />
      </mesh>
      <mesh ref={armR} material={shirt} position={[-0.27, 1.2, 0]}>
        <boxGeometry args={[0.09, 0.55, 0.1]} />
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
        <PedView key={`p${i}`} get={() => game.peds[i]} moving={(p) => (p as (typeof game.peds)[number]).state === "cross"} />
      ))}
      {game.walkers.map((_, i) => (
        <PedView key={`w${i}`} get={() => game.walkers[i]} moving={(p) => (p as (typeof game.walkers)[number]).waiting === 0} />
      ))}
    </>
  );
}

export function TrafficLights({ game }: { game: Game }) {
  const posts = useMemo(() => game.map.lightPosts, [game.map]);
  const lamps = useMemo(
    () =>
      posts.map(() => ({
        red: new THREE.MeshStandardMaterial({ color: "#3a0b0b", emissive: "#ff2a1a", emissiveIntensity: 0 }),
        amber: new THREE.MeshStandardMaterial({ color: "#3a2a0b", emissive: "#ffae1a", emissiveIntensity: 0 }),
        green: new THREE.MeshStandardMaterial({ color: "#0b3a1a", emissive: "#1aff6a", emissiveIntensity: 0 }),
      })),
    [posts],
  );
  // Spanish urban signal: dark-green/grey galvanised post, black head with a visor per lamp and a white-edged back plate
  const housing = useMemo(() => new THREE.MeshStandardMaterial({ color: "#16191b", roughness: 0.55, metalness: 0.2 }), []);
  const board = useMemo(() => new THREE.MeshStandardMaterial({ color: "#0d0f10", roughness: 0.8 }), []);
  const rim = useMemo(() => new THREE.MeshStandardMaterial({ color: "#e9ecef", roughness: 0.5 }), []);
  const pole = useMemo(() => new THREE.MeshStandardMaterial({ color: "#3d4a44", metalness: 0.55, roughness: 0.45 }), []);
  const visorGeo = useMemo(() => new THREE.CylinderGeometry(0.15, 0.15, 0.2, 16, 1, true, -Math.PI / 2, Math.PI), []);
  useFrame(() => {
    posts.forEach((p, i) => {
      const s = lightState(p.junction, p.group, game.t);
      const l = lamps[i]!;
      l.red.emissiveIntensity = s === "red" ? 4 : 0.04;
      l.amber.emissiveIntensity = s === "amber" ? 4 : 0.04;
      l.green.emissiveIntensity = s === "green" ? 4 : 0.04;
    });
  });
  return (
    <>
      {posts.map((p, i) => (
        <group key={i} position={[p.x, p.y ?? 0, p.z]} rotation={[0, p.rotY, 0]}>
          <mesh material={pole} position={[0, 1.6, 0]} castShadow>
            <cylinderGeometry args={[0.06, 0.075, 3.2, 12]} />
          </mesh>
          <mesh material={pole} position={[0, 0.06, 0]}>
            <cylinderGeometry args={[0.13, 0.15, 0.12, 12]} />
          </mesh>
          {/* back plate (white border improves contrast against the sky) */}
          <mesh material={rim} position={[0, 3.35, -0.17]}>
            <boxGeometry args={[0.62, 1.32, 0.02]} />
          </mesh>
          <mesh material={board} position={[0, 3.35, -0.155]}>
            <boxGeometry args={[0.56, 1.26, 0.02]} />
          </mesh>
          <mesh material={housing} position={[0, 3.35, 0]} castShadow>
            <boxGeometry args={[0.36, 1.1, 0.3]} />
          </mesh>
          {(["red", "amber", "green"] as const).map((k, n) => (
            <group key={k} position={[0, 3.7 - n * 0.34, 0.15]}>
              <mesh material={lamps[i]![k]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.12, 0.12, 0.02, 20]} />
              </mesh>
              {/* sun visor over each lamp */}
              <mesh geometry={visorGeo} material={housing} position={[0, 0.02, 0.1]} rotation={[-Math.PI / 2, 0, 0]} />
            </group>
          ))}
        </group>
      ))}
    </>
  );
}
