// Driver's-seat interior: dashboard, steering wheel, live instrument cluster and working mirrors.
// Local car frame: +X = car's left (driver side in Spain), +Z = forward, y up.
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useFBO } from "@react-three/drei";
import * as THREE from "three";
import type { Game } from "../sim/game";
import { GEARBOX } from "../sim/transmission";

const CLUSTER_W = 512;
const CLUSTER_H = 200;

function drawDial(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, value: number, max: number, step: number, label: string, redFrom?: number) {
  const a0 = Math.PI * 0.75;
  const a1 = Math.PI * 2.25;
  const ang = (v: number) => a0 + (Math.min(Math.max(v, 0), max) / max) * (a1 - a0);
  g.lineWidth = 6;
  g.strokeStyle = "#2c3442";
  g.beginPath();
  g.arc(cx, cy, r, a0, a1);
  g.stroke();
  if (redFrom !== undefined) {
    g.strokeStyle = "#d8342c";
    g.beginPath();
    g.arc(cx, cy, r, ang(redFrom), a1);
    g.stroke();
  }
  g.fillStyle = "#cfd8e6";
  g.font = "bold 15px sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  for (let v = 0; v <= max + 1e-6; v += step) {
    const a = ang(v);
    g.fillText(String(Math.round(label === "RPM" ? v / 1000 : v)), cx + Math.cos(a) * (r - 20), cy + Math.sin(a) * (r - 20));
  }
  const a = ang(value);
  g.strokeStyle = "#ff7a1a";
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(cx, cy);
  g.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6));
  g.stroke();
  g.fillStyle = "#9aa6b8";
  g.font = "bold 12px sans-serif";
  g.fillText(label === "RPM" ? "RPM ×1000" : "km/h", cx, cy + r * 0.55);
}

function drawCluster(g: CanvasRenderingContext2D, game: Game) {
  const pt = game.pt;
  g.fillStyle = "#0b0f16";
  g.fillRect(0, 0, CLUSTER_W, CLUSTER_H);
  drawDial(g, 100, 105, 85, game.speedKmh, 160, 20, "km/h");
  drawDial(g, 412, 105, 85, pt.rpm, 7000, 1000, "RPM", GEARBOX.REDLINE_RPM);
  // gear
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#1a2230";
  g.fillRect(206, 40, 100, 100);
  g.fillStyle = game.gearLabel === "R" ? "#ffb020" : "#3ee07a";
  g.font = "bold 64px sans-serif";
  g.fillText(game.gearLabel, 256, 92);
  g.fillStyle = "#9aa6b8";
  g.font = "bold 13px sans-serif";
  g.fillText(pt.type === "manual" ? "MANUAL" : "AUTO", 256, 155);
  g.fillStyle = "#e8eef8";
  g.font = "bold 22px sans-serif";
  g.fillText(`${Math.round(game.speedKmh)}`, 256, 22);
  // indicators
  const on = game.t % 0.75 < 0.375;
  g.fillStyle = (game.indicator === "left" || game.hazard) && on ? "#3ee07a" : "#24303f";
  g.beginPath();
  g.moveTo(196, 180); g.lineTo(216, 168); g.lineTo(216, 192); g.closePath(); g.fill();
  g.fillStyle = (game.indicator === "right" || game.hazard) && on ? "#3ee07a" : "#24303f";
  g.beginPath();
  g.moveTo(316, 180); g.lineTo(296, 168); g.lineTo(296, 192); g.closePath(); g.fill();
  if (!pt.engineOn) {
    g.fillStyle = "#d8342c";
    g.font = "bold 14px sans-serif";
    g.fillText("MOTOR", 256, 180);
  } else if (game.handbrakeOn) {
    g.fillStyle = "#d8342c";
    g.font = "bold 14px sans-serif";
    g.fillText("(P)", 256, 180);
  }
}

/** Plane with horizontally mirrored UVs (a mirror shows a flipped image). */
function mirrorGeometry(w: number, h: number) {
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.attributes['uv'] as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
  return geo;
}

interface MirrorDef {
  eye: [number, number, number]; // local camera position
  aim: [number, number, number]; // local look-at point
  fov: number;
  aspect: number;
}

const MIRRORS: MirrorDef[] = [
  { eye: [0, 1.3, -0.3], aim: [0, 1.1, -20], fov: 26, aspect: 3.4 }, // interior rear-view
  { eye: [1.0, 1.02, 0.7], aim: [3.2, 0.9, -20], fov: 30, aspect: 1.6 }, // left (driver) wing
  { eye: [-1.0, 1.02, 0.7], aim: [-3.2, 0.9, -20], fov: 30, aspect: 1.6 }, // right wing
];

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();

export function Cockpit({ game }: { game: Game }) {
  const root = useRef<THREE.Group>(null);
  const wheel = useRef<THREE.Group>(null);
  const mirrorMeshes = useRef<(THREE.Mesh | null)[]>([]);
  const frame = useRef(0);
  const lastDraw = useRef(-1);

  const fboRear = useFBO(512, 150, { samples: 0 });
  const fboL = useFBO(256, 160, { samples: 0 });
  const fboR = useFBO(256, 160, { samples: 0 });
  const fbos = [fboRear, fboL, fboR];

  const cams = useMemo(() => MIRRORS.map((m, i) => new THREE.PerspectiveCamera(m.fov, m.aspect, i === 0 ? 0.5 : 0.1, 300)), []);

  const cluster = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = CLUSTER_W;
    canvas.height = CLUSTER_H;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return { canvas, ctx: canvas.getContext("2d")!, tex };
  }, []);

  const m = useMemo(
    () => ({
      skin: new THREE.MeshStandardMaterial({ color: "#c99a7a", roughness: 0.7 }),
      sleeve: new THREE.MeshStandardMaterial({ color: "#2b3a55", roughness: 0.9 }),
      dash: new THREE.MeshStandardMaterial({ color: "#3a3d42", roughness: 0.75 }),
      dashTop: new THREE.MeshStandardMaterial({ color: "#1a1c20", roughness: 0.95 }),
      trim: new THREE.MeshStandardMaterial({ color: "#121316", roughness: 0.6 }),
      liner: new THREE.MeshStandardMaterial({ color: "#b9b6ae", emissive: "#1a1918", roughness: 0.95, side: THREE.DoubleSide }),
      door: new THREE.MeshStandardMaterial({ color: "#4a4c50", roughness: 0.8 }),
      fabric: new THREE.MeshStandardMaterial({ color: "#2c3038", roughness: 1 }),
      fabricLight: new THREE.MeshStandardMaterial({ color: "#5d6068", roughness: 1 }),
      accent: new THREE.MeshStandardMaterial({ color: "#8a8f96", roughness: 0.35, metalness: 0.6 }),
      screen: new THREE.MeshStandardMaterial({ color: "#0b1622", roughness: 0.2, emissive: "#1f4f7a", emissiveIntensity: 0.6 }),
      led: new THREE.MeshBasicMaterial({ color: "#5cff9a", toneMapped: false }),
      chrome: new THREE.MeshStandardMaterial({ color: "#9ba1a8", roughness: 0.3, metalness: 0.8 }),
      cluster: new THREE.MeshBasicMaterial({ map: cluster.tex, toneMapped: false }),
      mirrors: fbos.map((f) => new THREE.MeshBasicMaterial({ map: f.texture, toneMapped: false })),
      geoRear: mirrorGeometry(0.32, 0.095),
      geoSide: mirrorGeometry(0.2, 0.13),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cluster.tex, fboRear.texture, fboL.texture, fboR.texture],
  );

  useFrame((state) => {
    const fp = game.cameraMode === "first" && game.mode !== "menu";
    if (root.current) root.current.visible = fp;
    if (!fp) return;
    const c = game.car;
    // a physical wheel shows its real angle; keyboard / pads show the road-wheel angle scaled up
    const deg = game.pad.wheelAngleDeg;
    if (wheel.current) wheel.current.rotation.z = deg != null ? -(deg * Math.PI) / 180 : -c.steer * 4;

    // instrument cluster at ~12 Hz
    if (game.t - lastDraw.current > 0.08 || game.t < lastDraw.current) {
      lastDraw.current = game.t;
      drawCluster(cluster.ctx, game);
      cluster.tex.needsUpdate = true;
    }

    // one mirror per frame (round-robin) keeps the extra cost low
    const i = frame.current++ % MIRRORS.length;
    const def = MIRRORS[i]!;
    const cam = cams[i]!;
    const sy = Math.sin(c.yaw);
    const cy = Math.cos(c.yaw);
    const toWorld = (v: THREE.Vector3, p: [number, number, number]) => v.set(c.x + cy * p[0] + sy * p[2], p[1] + game.carY, c.z - sy * p[0] + cy * p[2]);
    cam.position.copy(toWorld(tmpA, def.eye));
    // mirrors pan towards the inside of the turn automatically with the steering
    const pan = Math.max(-0.35, Math.min(0.35, c.steer * 0.9));
    const dx = def.aim[0] - def.eye[0];
    const dz = def.aim[2] - def.eye[2];
    const aim: [number, number, number] = [
      def.eye[0] + dx * Math.cos(pan) - dz * Math.sin(pan),
      def.aim[1],
      def.eye[2] + dx * Math.sin(pan) + dz * Math.cos(pan),
    ];
    cam.lookAt(toWorld(tmpB, aim));
    cam.updateMatrixWorld();
    const gl = state.gl;
    const prevAuto = gl.shadowMap.autoUpdate;
    const prevTarget = gl.getRenderTarget();
    // hide the whole player car (body shell + cockpit) so mirror cameras don't see its insides
    const carGroup = root.current?.parent ?? null;
    if (carGroup) carGroup.visible = false;
    gl.shadowMap.autoUpdate = false;
    gl.setRenderTarget(fbos[i]!);
    gl.render(state.scene, cam);
    gl.setRenderTarget(prevTarget);
    gl.shadowMap.autoUpdate = prevAuto;
    if (carGroup) carGroup.visible = true;
  });

  return (
    <group ref={root} visible={false}>
      {/* dashboard */}
      <mesh material={m.dash} position={[0, 0.88, 0.9]}>
        <boxGeometry args={[1.62, 0.18, 0.46]} />
      </mesh>
      <mesh material={m.dashTop} position={[0, 0.975, 1.0]} rotation={[0.12, 0, 0]}>
        <boxGeometry args={[1.62, 0.03, 0.42]} />
      </mesh>
      {/* lower dashboard, footwell and floor (the painted body shell is hidden from inside) */}
      <mesh material={m.dash} position={[0, 0.6, 1.0]}>
        <boxGeometry args={[1.62, 0.4, 0.3]} />
      </mesh>
      <mesh material={m.door} position={[0, 0.32, 0]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[1.62, 2.6]} />
      </mesh>
      {/* instrument binnacle + live cluster */}
      <mesh material={m.dashTop} position={[0.36, 1.05, 0.75]}>
        <boxGeometry args={[0.5, 0.025, 0.16]} />
      </mesh>
      <mesh material={m.dash} position={[0.36, 0.97, 0.81]}>
        <boxGeometry args={[0.5, 0.15, 0.12]} />
      </mesh>
      <group position={[0.36, 0.985, 0.745]} rotation-y={Math.PI}>
        <mesh material={m.cluster} rotation-x={-0.3}>
          <planeGeometry args={[0.44, 0.17]} />
        </mesh>
      </group>
      {/* centre console */}
      <mesh material={m.dash} position={[0, 0.72, 0.62]}>
        <boxGeometry args={[0.28, 0.3, 0.5]} />
      </mesh>
      {/* steering column + wheel */}
      <mesh material={m.trim} position={[0.36, 0.87, 0.68]} rotation={[Math.PI / 2 - 0.45, 0, 0]}>
        <cylinderGeometry args={[0.035, 0.045, 0.28, 10]} />
      </mesh>
      <group ref={wheel} position={[0.36, 0.91, 0.53]} rotation={[-0.45, 0, 0]}>
        <mesh material={m.trim}>
          <torusGeometry args={[0.17, 0.022, 10, 36]} />
        </mesh>
        <mesh material={m.trim}>
          <boxGeometry args={[0.34, 0.035, 0.025]} />
        </mesh>
        <mesh material={m.trim} position={[0, -0.09, 0]}>
          <boxGeometry args={[0.035, 0.17, 0.025]} />
        </mesh>
        <mesh material={m.dash} position={[0, 0, 0.02]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.06, 0.06, 0.03, 18]} />
        </mesh>
        {/* driver's hands at "a quarter to three", gripping the rim (they turn with the wheel) */}
        {[1, -1].map((sd) => (
          <group key={sd} position={[sd * 0.15, 0.085, -0.025]} rotation={[0, 0, sd * -0.6]}>
            <mesh material={m.skin} scale={[0.9, 1.25, 0.8]}>
              <sphereGeometry args={[0.04, 12, 10]} />
            </mesh>
            <mesh material={m.skin} position={[-sd * 0.03, 0.015, 0.02]} rotation={[0, 0, sd * 1.2]}>
              <capsuleGeometry args={[0.011, 0.035, 4, 8]} />
            </mesh>
            <mesh material={m.skin} position={[sd * 0.02, -0.03, -0.035]} rotation={[0.9, 0, 0]}>
              <cylinderGeometry args={[0.028, 0.032, 0.08, 10]} />
            </mesh>
            <mesh material={m.sleeve} position={[sd * 0.035, -0.07, -0.16]} rotation={[1.05, 0, sd * 0.25]}>
              <cylinderGeometry args={[0.045, 0.05, 0.2, 10]} />
            </mesh>
          </group>
        ))}
      </group>
      {/* doors and window sills */}
      {[0.86, -0.86].map((x) => (
        <mesh key={x} material={m.door} position={[x, 0.82, -0.2]}>
          <boxGeometry args={[0.08, 0.3, 2.0]} />
        </mesh>
      ))}
      {/* roof liner + windscreen header */}
      <mesh material={m.liner} position={[0, 1.6, -0.45]} rotation-x={Math.PI / 2}>
        <planeGeometry args={[1.6, 1.6]} />
      </mesh>
      <mesh material={m.liner} position={[0, 1.585, 0.38]}>
        <boxGeometry args={[1.6, 0.03, 0.06]} />
      </mesh>
      {/* rear-view mirror */}
      <mesh material={m.trim} position={[0, 1.53, 0.42]}>
        <boxGeometry args={[0.03, 0.09, 0.03]} />
      </mesh>
      <mesh material={m.trim} position={[0, 1.46, 0.42]} rotation-y={-0.25}>
        <boxGeometry args={[0.335, 0.105, 0.03]} />
      </mesh>
      <mesh
        ref={(o) => {
          mirrorMeshes.current[0] = o;
        }}
        geometry={m.geoRear}
        material={m.mirrors[0]!}
        position={[0, 1.46, 0.402]}
        rotation={[0, Math.PI - 0.25, 0]}
      />

      {/* air vents (driver pair + centre pair) with chrome rims */}
      {[0.62, 0.12, -0.12, -0.62].map((x) => (
        <group key={"v" + x} position={[x, 0.92, 0.665]}>
          <mesh material={m.accent}><boxGeometry args={[0.16, 0.07, 0.01]} /></mesh>
          {[-0.02, 0, 0.02].map((y) => (
            <mesh key={y} material={m.trim} position={[0, y, -0.006]}><boxGeometry args={[0.14, 0.008, 0.01]} /></mesh>
          ))}
        </group>
      ))}
      {/* central infotainment screen */}
      <mesh material={m.trim} position={[0, 1.0, 0.7]} rotation-x={-0.2}><boxGeometry args={[0.26, 0.16, 0.02]} /></mesh>
      <mesh material={m.screen} position={[0, 1.0, 0.688]} rotation={[-0.2, Math.PI, 0]}><planeGeometry args={[0.23, 0.13]} /></mesh>
      {/* climate knobs */}
      {[-0.08, 0, 0.08].map((x) => (
        <mesh key={"k" + x} material={m.accent} position={[x, 0.82, 0.66]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.02, 0.02, 0.02, 16]} /></mesh>
      ))}
      {/* passenger-side dash panel with glovebox seam and trim strip */}
      <mesh material={m.accent} position={[-0.4, 0.9, 0.669]}><boxGeometry args={[0.7, 0.012, 0.01]} /></mesh>
      <mesh material={m.trim} position={[-0.4, 0.78, 0.669]}><boxGeometry args={[0.42, 0.006, 0.01]} /></mesh>
      {/* centre console with gear lever and handbrake */}
      <mesh material={m.dash} position={[0, 0.55, 0.0]}><boxGeometry args={[0.22, 0.12, 0.8]} /></mesh>
      <mesh material={m.trim} position={[0, 0.62, 0.15]}><boxGeometry args={[0.12, 0.01, 0.14]} /></mesh>
      <mesh material={m.accent} position={[0, 0.69, 0.15]}><cylinderGeometry args={[0.008, 0.008, 0.14, 8]} /></mesh>
      <mesh material={m.trim} position={[0, 0.77, 0.15]}><sphereGeometry args={[0.03, 14, 10]} /></mesh>
      <mesh material={m.trim} position={[0, 0.63, -0.15]} rotation-x={0.25}><boxGeometry args={[0.04, 0.03, 0.2]} /></mesh>
      {/* seats: driver (left) and passenger (right) */}
      {[0.36, -0.36].map((x) => (
        <group key={"s" + x} position={[x, 0, -0.45]}>
          <mesh material={m.fabric} position={[0, 0.5, 0.1]}><boxGeometry args={[0.5, 0.12, 0.5]} /></mesh>
          <mesh material={m.fabric} position={[0, 0.85, -0.17]} rotation-x={-0.18}><boxGeometry args={[0.5, 0.65, 0.12]} /></mesh>
          <mesh material={m.fabricLight} position={[0, 0.86, -0.1]} rotation-x={-0.18}><boxGeometry args={[0.26, 0.55, 0.01]} /></mesh>
          <mesh material={m.fabric} position={[0, 1.27, -0.24]}><boxGeometry args={[0.26, 0.17, 0.1]} /></mesh>
        </group>
      ))}
      {/* door panels: armrest, handle, speaker, window switch */}
      {[0.84, -0.84].map((x) => (
        <group key={"d" + x} position={[x - Math.sign(x) * 0.05, 0, 0]}>
          <mesh material={m.fabricLight} position={[0, 0.88, 0.0]}><boxGeometry args={[0.01, 0.12, 0.9]} /></mesh>
          <mesh material={m.trim} position={[-Math.sign(x) * 0.04, 0.72, -0.05]}><boxGeometry args={[0.08, 0.04, 0.5]} /></mesh>
          <mesh material={m.accent} position={[-Math.sign(x) * 0.01, 0.86, 0.38]}><boxGeometry args={[0.02, 0.03, 0.12]} /></mesh>
          <mesh material={m.trim} position={[-Math.sign(x) * 0.006, 0.6, 0.3]} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.07, 0.07, 0.01, 18]} /></mesh>
          <mesh material={m.led} position={[-Math.sign(x) * 0.08, 0.745, 0.05]}><boxGeometry args={[0.01, 0.004, 0.01]} /></mesh>
        </group>
      ))}
      {/* thin A-pillars (slim so they don't hide the road) */}
      {[0.8, -0.8].map((x) => (
        <mesh key={"a" + x} material={m.trim} position={[x, 1.2, 0.85]} rotation={[0.55, 0, 0]}><boxGeometry args={[0.05, 0.5, 0.05]} /></mesh>
      ))}
      {/* wing mirrors */}
      {([
        [1.0, 1, -2.6],
        [-1.0, 2, 2.45],
      ] as const).map(([x, idx, ry]) => (
        <group key={idx} position={[x, 1.0, 0.78]}>
          <mesh material={m.trim} rotation-y={ry + Math.PI}>
            <boxGeometry args={[0.2, 0.14, 0.08]} />
          </mesh>
          <mesh
            ref={(o) => {
              mirrorMeshes.current[idx] = o;
            }}
            geometry={m.geoSide}
            material={m.mirrors[idx]!}
            rotation-y={ry}
            position={[Math.sin(ry) * 0.045, 0, Math.cos(ry) * 0.045]}
          />
          <mesh material={m.trim} position={[-Math.sign(x) * 0.09, -0.02, 0.02]}>
            <boxGeometry args={[0.1, 0.04, 0.05]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
