import { useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import type { Game } from "../sim/game";
import { City } from "./City";
import { AICars, Pedestrians, PlayerCar, TrafficLights } from "./Actors";

/** The one stepper: advances the simulation before anything draws it. */
function Stepper({ game }: { game: Game }) {
  useFrame((_, dt) => game.step(dt), -1);
  return null;
}

const tmp = new THREE.Vector3();
const look = new THREE.Vector3();

function CameraRig({ game }: { game: Game }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const lookAt = useRef(new THREE.Vector3());
  const last = useRef<string>("");
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const c = game.car;
    const sy = Math.sin(c.yaw);
    const cy = Math.cos(c.yaw);
    const mode = game.mode === "menu" ? "menu" : game.cameraMode;
    const snap = mode !== last.current;
    last.current = mode;
    if (mode === "menu") {
      const a = game.t * 0.04;
      tmp.set(Math.cos(a) * 150, 75, Math.sin(a) * 150);
      camera.position.lerp(tmp, snap ? 1 : 1 - Math.exp(-2 * dt));
      look.set(0, 0, 0);
      lookAt.current.lerp(look, snap ? 1 : 1 - Math.exp(-2 * dt));
      camera.lookAt(lookAt.current);
      if (camera.fov !== 50) { camera.fov = 50; camera.updateProjectionMatrix(); }
      return;
    }
    if (mode === "first") {
      // driver sits on the left (Spain): local +X is the car's left side
      const lx = 0.36, ly = 1.24, lz = -0.15;
      camera.position.set(c.x + cy * lx + sy * lz, ly, c.z - sy * lx + cy * lz);
      look.set(camera.position.x + sy * 10, 0.95, camera.position.z + cy * 10);
      lookAt.current.copy(look);
      camera.lookAt(look);
      if (camera.fov !== 72) { camera.fov = 72; camera.updateProjectionMatrix(); }
      return;
    }
    tmp.set(c.x - sy * 7.5, 3.4, c.z - cy * 7.5);
    camera.position.lerp(tmp, snap ? 1 : 1 - Math.exp(-5 * dt));
    look.set(c.x + sy * 4, 1.1, c.z + cy * 4);
    lookAt.current.lerp(look, snap ? 1 : 1 - Math.exp(-8 * dt));
    camera.lookAt(lookAt.current);
    if (camera.fov !== 62) { camera.fov = 62; camera.updateProjectionMatrix(); }
  });
  return null;
}

function Sun({ game }: { game: Game }) {
  const light = useRef<THREE.DirectionalLight>(null);
  useFrame(() => {
    const l = light.current;
    if (!l) return;
    const fx = game.mode === "menu" ? 0 : game.car.x;
    const fz = game.mode === "menu" ? 0 : game.car.z;
    l.position.set(fx + 60, 90, fz + 35);
    l.target.position.set(fx, 0, fz);
    l.target.updateMatrixWorld();
  });
  return (
    <directionalLight
      ref={light}
      color="#fff1d6"
      intensity={2.6}
      castShadow
      shadow-mapSize={[2048, 2048]}
      shadow-camera-left={-70}
      shadow-camera-right={70}
      shadow-camera-top={70}
      shadow-camera-bottom={-70}
      shadow-camera-near={10}
      shadow-camera-far={260}
      shadow-bias={-0.0004}
    />
  );
}

function ReadySignal({ target }: { target: React.RefObject<HTMLDivElement | null> }) {
  const frames = useRef(0);
  useFrame(() => {
    frames.current++;
    if (frames.current === 3 && target.current) target.current.dataset["sceneReady"] = "1";
  });
  return null;
}

export function GameCanvas({ game }: { game: Game }) {
  const wrap = useRef<HTMLDivElement>(null);
  return (
    <div ref={wrap} className="absolute inset-0">
      <Canvas shadows dpr={[1, 1.75]} camera={{ fov: 50, near: 0.1, far: 900, position: [150, 75, 0] }} gl={{ antialias: true }}>
        <Stepper game={game} />
        <color attach="background" args={["#9cc6ea"]} />
        <fog attach="fog" args={["#c6dcee", 140, 460]} />
        <hemisphereLight args={["#dcebff", "#a48d6c", 0.9]} />
        <Sun game={game} />
        <Environment resolution={64}>
          <Lightformer intensity={2} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[12, 12, 1]} />
          <Lightformer intensity={1.2} color="#ffe2b8" position={[-6, 2, -2]} rotation-y={Math.PI / 2} scale={[20, 2, 1]} />
          <Lightformer intensity={0.8} color="#bcd6ff" position={[6, 2, 2]} rotation-y={-Math.PI / 2} scale={[20, 2, 1]} />
        </Environment>
        <City />
        <TrafficLights game={game} />
        <PlayerCar game={game} />
        <AICars game={game} />
        <Pedestrians game={game} />
        <CameraRig game={game} />
        <ReadySignal target={wrap} />
      </Canvas>
    </div>
  );
}
