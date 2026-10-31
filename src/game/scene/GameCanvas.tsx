import { useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import type { Game } from "../sim/game";
import { City } from "./City";
import { SantCugatCity } from "./SantCugatCity";
import type { MapId } from "../sim/maps";
import { AICars, Pedestrians, PlayerCar, TrafficLights } from "./Actors";
import { LOOK, look } from "./look";

/** The one stepper: advances the simulation before anything draws it. */
function Stepper({ game }: { game: Game }) {
  useFrame((_, dt) => game.step(dt), -1);
  return null;
}

const tmp = new THREE.Vector3();
const look3 = new THREE.Vector3();
const lookPt = new THREE.Vector3();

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
      look3.set(0, 0, 0);
      lookAt.current.lerp(look3, snap ? 1 : 1 - Math.exp(-2 * dt));
      camera.lookAt(lookAt.current);
      if (camera.fov !== 50) { camera.fov = 50; camera.updateProjectionMatrix(); }
      return;
    }
    if (mode === "first") {
      // driver sits on the left (Spain): local +X is the car's left side
      if (!look.dragging) {
        const k = 1 - Math.exp(-LOOK.RETURN * dt);
        look.yaw -= look.yaw * k;
        look.pitch -= look.pitch * k;
      }
      const lx = 0.36, ly = 1.24, lz = -0.1;
      camera.position.set(c.x + cy * lx + sy * lz, ly, c.z - sy * lx + cy * lz);
      const yaw = c.yaw + look.yaw;
      const pitch = -0.035 + look.pitch;
      lookPt.set(
        camera.position.x + Math.sin(yaw) * Math.cos(pitch) * 10,
        ly + Math.sin(pitch) * 10,
        camera.position.z + Math.cos(yaw) * Math.cos(pitch) * 10,
      );
      lookAt.current.copy(lookPt);
      camera.lookAt(lookPt);
      if (camera.fov !== 66) { camera.fov = 66; camera.updateProjectionMatrix(); }
      return;
    }
    // third person: drag orbits the camera around the car, springs back on release
    if (!look.dragging) {
      const k = 1 - Math.exp(-LOOK.RETURN * 0.8 * dt);
      look.yaw -= look.yaw * k;
      look.pitch -= look.pitch * k;
    }
    const oy = c.yaw + look.yaw;
    const dist = 7.5 * Math.cos(look.pitch);
    const orbiting = look.dragging || Math.abs(look.yaw) > 0.02;
    tmp.set(c.x - Math.sin(oy) * dist, 3.4 + 7.5 * Math.sin(look.pitch), c.z - Math.cos(oy) * dist);
    camera.position.lerp(tmp, snap || orbiting ? 1 : 1 - Math.exp(-5 * dt));
    if (orbiting) look3.set(c.x, 1.1, c.z);
    else look3.set(c.x + sy * 4, 1.1, c.z + cy * 4);
    lookAt.current.lerp(look3, snap ? 1 : 1 - Math.exp(-8 * dt));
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
      intensity={2.2}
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

export function GameCanvas({ game, mapId }: { game: Game; mapId: MapId }) {
  const wrap = useRef<HTMLDivElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const lookActive = () => game.mode !== "menu" && !game.paused;
  return (
    <div
      ref={wrap}
      className="absolute inset-0"
      onPointerDown={(e) => {
        if (!lookActive()) return;
        look.dragging = true;
        last.current = { x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.style.cursor = "grabbing";
      }}
      onPointerMove={(e) => {
        if (!look.dragging || !last.current) return;
        const dx = e.clientX - last.current.x;
        const dy = e.clientY - last.current.y;
        last.current = { x: e.clientX, y: e.clientY };
        if (game.cameraMode === "first") {
          look.yaw = Math.max(-LOOK.MAX_YAW, Math.min(LOOK.MAX_YAW, look.yaw - dx * LOOK.YAW_SENS));
          look.pitch = Math.max(LOOK.MIN_PITCH, Math.min(LOOK.MAX_PITCH, look.pitch - dy * LOOK.PITCH_SENS));
        } else {
          look.yaw = Math.max(-LOOK.MAX_YAW_THIRD, Math.min(LOOK.MAX_YAW_THIRD, look.yaw - dx * LOOK.YAW_SENS));
          look.pitch = Math.max(LOOK.MIN_PITCH_THIRD, Math.min(LOOK.MAX_PITCH_THIRD, look.pitch + dy * LOOK.PITCH_SENS));
        }
      }}
      onPointerUp={(e) => {
        look.dragging = false;
        last.current = null;
        e.currentTarget.style.cursor = "";
      }}
      onPointerCancel={() => {
        look.dragging = false;
        last.current = null;
      }}
    >
      <Canvas shadows dpr={[1, 1.75]} camera={{ fov: 50, near: 0.1, far: 900, position: [150, 75, 0] }} gl={{ antialias: true }}>
        <Stepper game={game} />
        <color attach="background" args={["#9cc6ea"]} />
        <fog attach="fog" args={["#c6dcee", 140, 460]} />
        <hemisphereLight args={["#dcebff", "#a48d6c", 0.6]} />
        <Sun game={game} />
        <Environment resolution={64}>
          <Lightformer intensity={2} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[12, 12, 1]} />
          <Lightformer intensity={1.2} color="#ffe2b8" position={[-6, 2, -2]} rotation-y={Math.PI / 2} scale={[20, 2, 1]} />
          <Lightformer intensity={0.8} color="#bcd6ff" position={[6, 2, 2]} rotation-y={-Math.PI / 2} scale={[20, 2, 1]} />
        </Environment>
        <group key={mapId}>
          {mapId === "santcugat" ? <SantCugatCity /> : <City />}
          <TrafficLights game={game} />
          <AICars game={game} />
          <Pedestrians game={game} />
        </group>
        <PlayerCar game={game} />
        <CameraRig game={game} />
        <ReadySignal target={wrap} />
      </Canvas>
    </div>
  );
}
