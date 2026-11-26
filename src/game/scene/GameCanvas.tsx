import "./r3fDevPatch";
import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer, Sky as PhysSky } from "@react-three/drei";
import { EffectComposer, N8AO, Bloom, SMAA, Vignette, ToneMapping, BrightnessContrast, HueSaturation } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import * as THREE from "three";
import type { Game } from "../sim/game";
import { City } from "./City";
import { SantCugatCity } from "./SantCugatCity";
import { networkFor, type MapId } from "../sim/maps";
import { AICars, Pedestrians, PlayerCar, TrafficLights } from "./Actors";
import { ParkedCars } from "./StreetLife";
import { ParkingGuide } from "./ParkingGuide";
import { Trains } from "./Trains";
import { LOOK, look } from "./look";
import { FEEL, feel } from "./feel";
import { carAudio, ensureCarAudio } from "../audio/carAudio";
import { isMuted } from "../ui/services";
import { QUALITY_PRESETS, type Quality } from "../graphics";

/** Measures the player's accelerations once per frame and springs the car body towards pitch / roll. */
function VehicleFeel({ game }: { game: Game }) {
  const last = useRef({ speed: 0, yaw: 0, init: false });
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    if (dt <= 0) return;
    const c = game.car;
    const l = last.current;
    if (!l.init || game.paused) {
      l.speed = c.speed;
      l.yaw = c.yaw;
      l.init = true;
      feel.impact = 0;
      return;
    }
    const dv = c.speed - l.speed;
    const dyaw = Math.atan2(Math.sin(c.yaw - l.yaw), Math.cos(c.yaw - l.yaw));
    l.speed = c.speed;
    l.yaw = c.yaw;
    const k = 1 - Math.exp(-10 * dt);
    feel.longAcc += (dv / dt - feel.longAcc) * k;
    feel.yawRate += (dyaw / dt - feel.yawRate) * k;
    feel.latAcc = feel.yawRate * Math.abs(c.speed);
    feel.impact = Math.abs(dv) > 2.5 && Math.abs(dv) / dt > 25 ? Math.abs(dv) : 0;
    const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));
    const tp = clamp(-feel.longAcc * FEEL.PITCH_PER_MS2 * Math.sign(c.speed || 1), FEEL.MAX_PITCH);
    const tr = clamp(feel.latAcc * FEEL.ROLL_PER_MS2, FEEL.MAX_ROLL);
    const s = 1 - Math.exp(-FEEL.SPRING * dt);
    feel.pitch += (tp - feel.pitch) * s;
    feel.roll += (tr - feel.roll) * s;
  }, -0.5);
  return null;
}

/** Feeds the synthesized car sound from the simulation (starts on the first click / key press). */
function AudioRig({ game }: { game: Game }) {
  useEffect(() => {
    const start = () => {
      const a = ensureCarAudio();
      if (a && import.meta.env.DEV) (window as unknown as { __audio: unknown }).__audio = a;
    };
    window.addEventListener("pointerdown", start);
    window.addEventListener("keydown", start);
    return () => {
      window.removeEventListener("pointerdown", start);
      window.removeEventListener("keydown", start);
    };
  }, []);
  useFrame(() => {
    const a = carAudio();
    if (!a) return;
    const pad = game.pad;
    a.update(
      {
        active: game.mode !== "menu" && !game.paused,
        engineOn: game.pt.engineOn,
        rpm: game.pt.rpm,
        throttle: Math.max(game.keys.up ? 1 : 0, pad.throttle),
        speed: Math.abs(game.car.speed),
        latAcc: feel.latAcc,
        longAcc: feel.longAcc,
        braking: game.braking,
        horn: game.horn,
        inside: game.cameraMode === "first",
        impact: feel.impact,
      },
      isMuted(),
    );
    // parking sensors beep for the bumper the car is moving towards
    const sn = !game.paused && !isMuted() ? game.sensors : null;
    a.sensor(sn ? (game.inReverse ? sn.rear : sn.front) : null);
  });
  return null;
}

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
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { __camera: unknown }).__camera = camera;
  }, [camera]);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const c = game.car;
    const sy = Math.sin(c.yaw);
    const cy = Math.cos(c.yaw);
    const mode = game.mode === "menu" ? "menu" : game.cameraMode;
    const snap = mode !== last.current;
    last.current = mode;
    if (mode === "menu") {
      // slow, high aerial orbit (above the tallest buildings) driven by real time, not frame count
      const a = game.t * 0.015;
      tmp.set(Math.cos(a) * 230, 150, Math.sin(a) * 230);
      camera.position.copy(tmp);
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
      const lx = 0.36, ly = 1.33 + game.carY, lz = -0.1;
      camera.position.set(c.x + cy * lx + sy * lz, ly, c.z - sy * lx + cy * lz);
      const yaw = c.yaw + look.yaw;
      // the head tilts with the road slope (climbing a ramp looks up the ramp)
      const pitch = -0.04 + look.pitch + Math.atan(game.carGrade);
      lookPt.set(
        camera.position.x + Math.sin(yaw) * Math.cos(pitch) * 10,
        ly + Math.sin(pitch) * 10,
        camera.position.z + Math.cos(yaw) * Math.cos(pitch) * 10,
      );
      lookAt.current.copy(lookPt);
      // head follows the body a little: lean with the roll, small road vibration with speed
      const vib = Math.min(1, Math.abs(c.speed) / 25) * 0.004;
      camera.position.y += Math.sin(game.t * 37) * vib + Math.sin(game.t * 23.3) * vib * 0.6 - feel.pitch * 0.25;
      camera.lookAt(lookPt);
      camera.rotateZ(-feel.roll * 0.5);
      setSpeedFov(camera, 74, c.speed, 9);
      return;
    }
    // third person: drag orbits the camera around the car, springs back on release
    if (!look.dragging) {
      const k = 1 - Math.exp(-LOOK.RETURN * 0.8 * dt);
      look.yaw -= look.yaw * k;
      look.pitch -= look.pitch * k;
    }
    const oy = c.yaw + look.yaw;
    const dist = 7.0 * Math.cos(look.pitch);
    const orbiting = look.dragging || Math.abs(look.yaw) > 0.02;
    // the chase camera stays above the road height behind the car (bridges, tunnels)
    const behindY = game.carY - Math.sin(Math.atan(game.carGrade)) * dist;
    tmp.set(c.x - Math.sin(oy) * dist, behindY + 2.65 + 7.0 * Math.sin(look.pitch), c.z - Math.cos(oy) * dist);
    // inside a tunnel (the car's or the camera's spot) the camera stays under the ceiling
    const ceil = game.map.ceilingAt;
    if (ceil) {
      const cCar = ceil(c.x, c.z, game.carY);
      const cCam = ceil(tmp.x, tmp.z, game.carY);
      const lim = Math.min(cCar ?? Infinity, cCam ?? Infinity);
      if (lim < Infinity) tmp.y = Math.min(tmp.y, lim - 0.6);
    }
    // a jump (restart, new map, teleport) snaps the camera instead of flying across the city
    const jump = camera.position.distanceTo(tmp) > 60;
    camera.position.lerp(tmp, snap || orbiting || jump ? 1 : 1 - Math.exp(-5 * dt));
    if (orbiting) look3.set(c.x, 1.1 + game.carY, c.z);
    else look3.set(c.x + sy * 4, 1.1 + game.carY + game.carGrade * 4, c.z + cy * 4);
    lookAt.current.lerp(look3, snap || jump ? 1 : 1 - Math.exp(-8 * dt));
    camera.lookAt(lookAt.current);
    setSpeedFov(camera, 58, c.speed, 14);
  });
  return null;
}

/** One sun direction for light, sky and shadows (late-morning sun from the south-east). */
const SUN_DIR: [number, number, number] = (() => {
  const v = new THREE.Vector3(0.62, 0.52, 0.58).normalize();
  return [v.x, v.y, v.z];
})();
const SHADOW_EXTENT = 70;

function Sun({ game, mapSize, shadows, soft }: { game: Game; mapSize: number; shadows: boolean; soft: boolean }) {
  const light = useRef<THREE.DirectionalLight>(null);
  useFrame(() => {
    const l = light.current;
    if (!l) return;
    const fx = game.mode === "menu" ? 0 : game.car.x;
    const fz = game.mode === "menu" ? 0 : game.car.z;
    // snap the shadow frustum to whole shadow-map texels so shadows don't shimmer while driving
    const step = (SHADOW_EXTENT * 2) / mapSize;
    const sx = Math.round(fx / step) * step;
    const sz = Math.round(fz / step) * step;
    l.position.set(sx + SUN_DIR[0] * 100, SUN_DIR[1] * 100, sz + SUN_DIR[2] * 100);
    l.target.position.set(sx, 0, sz);
    l.target.updateMatrixWorld();
  });
  return (
    <directionalLight
      ref={light}
      color="#ffe1b8"
      intensity={3.0}
      castShadow={shadows}
      shadow-mapSize={[mapSize, mapSize]}
      shadow-camera-left={-SHADOW_EXTENT}
      shadow-camera-right={SHADOW_EXTENT}
      shadow-camera-top={SHADOW_EXTENT}
      shadow-camera-bottom={-SHADOW_EXTENT}
      shadow-camera-near={20}
      shadow-camera-far={220}
      shadow-bias={-0.00025}
      shadow-normalBias={0.035}
      shadow-radius={soft ? 4 : 1.5}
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

export function GameCanvas({ game, mapId, quality }: { game: Game; mapId: MapId; quality: Quality }) {
  const q = QUALITY_PRESETS[quality];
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
      <Canvas key={quality} shadows={q.shadows ? "percentage" : false} dpr={q.dpr} camera={{ fov: 50, near: 0.1, far: q.viewDistance + 400, position: [150, 75, 0] }} gl={{ antialias: false, stencil: true, toneMapping: THREE.NoToneMapping }}>
        <Stepper game={game} />
        <VehicleFeel game={game} />
        <AudioRig game={game} />
        <PhysSky distance={1000} sunPosition={[SUN_DIR[0] * 100, SUN_DIR[1] * 100, SUN_DIR[2] * 100]} turbidity={4.2} rayleigh={1.1} mieCoefficient={0.0035} mieDirectionalG={0.84} />
        <color attach="background" args={["#79a9d2"]} />
        <fog attach="fog" args={["#cdd6dc", q.viewDistance * 0.4, q.viewDistance * 1.05]} />
        <hemisphereLight args={["#b8d2f0", "#8a7458", 0.45]} />
        <Sun game={game} mapSize={q.shadowMapSize} shadows={q.shadows} soft={q.softShadows} />
        <Environment resolution={64}>
          <Lightformer intensity={1.4} color="#cfe2ff" position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[12, 12, 1]} />
          <Lightformer intensity={2.2} color="#fff0d8" position={[5, 3, 4.5]} scale={[3, 3, 1]} form="circle" />
          <Lightformer intensity={0.5} color="#6f6a62" position={[0, -2, 0]} rotation-x={-Math.PI / 2} scale={[20, 20, 1]} />
          <Lightformer intensity={1.2} color="#ffe2b8" position={[-6, 2, -2]} rotation-y={Math.PI / 2} scale={[20, 2, 1]} />
          <Lightformer intensity={0.8} color="#bcd6ff" position={[6, 2, 2]} rotation-y={-Math.PI / 2} scale={[20, 2, 1]} />
        </Environment>
        <group key={mapId}>
          {mapId !== "circuito" ? <SantCugatCity detail={q.surfaceDetail} network={networkFor(mapId)!} /> : <City />}
          {mapId !== "circuito" && <ParkedCars game={game} />}
          {mapId === "santcugat" && <ParkingGuide game={game} />}
          <TrafficLights game={game} />
          <AICars game={game} />
          <Trains game={game} />
          <Pedestrians game={game} />
        </group>
        <PlayerCar game={game} />
        <CameraRig game={game} />
        <EffectComposer multisampling={0} enableNormalPass={false} stencilBuffer>
          {q.ambientOcclusion ? <N8AO aoRadius={2.5} distanceFalloff={1} intensity={1.8} quality="performance" /> : <></>}
          {q.bloom ? <Bloom luminanceThreshold={0.9} intensity={0.18} radius={0.45} mipmapBlur /> : <></>}
          <BrightnessContrast brightness={0.0} contrast={0.1} />
          <HueSaturation saturation={0.08} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <SMAA />
          <Vignette offset={0.35} darkness={0.3} />
        </EffectComposer>
        <ReadySignal target={wrap} />
      </Canvas>
    </div>
  );
}

/** Sense of speed: the view widens as the car goes faster (most of it already by town speeds). */
function setSpeedFov(camera: THREE.Camera, base: number, speed: number, extra: number) {
  const cam = camera as THREE.PerspectiveCamera;
  const want = base + extra * Math.min(1, Math.sqrt(Math.abs(speed) / 40));
  const next = cam.fov + (want - cam.fov) * 0.08;
  if (Math.abs(next - cam.fov) > 0.01) { cam.fov = next; cam.updateProjectionMatrix(); }
}
