// Parking practice guide: the target slot outlined on the ground (only when guides are on).
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Game } from "../sim/game";

const W = 0.14; // outline width (m)

export function ParkingGuide({ game }: { game: Game }) {
  const group = useRef<THREE.Group>(null);
  const sides = useRef<(THREE.Mesh | null)[]>([]);
  const fill = useRef<THREE.Mesh>(null);
  const line = useMemo(() => new THREE.MeshBasicMaterial({ color: "#35d07f", transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), []);
  const area = useMemo(() => new THREE.MeshBasicMaterial({ color: "#35d07f", transparent: true, opacity: 0.16, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }), []);
  const box = useMemo(() => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), []);
  useFrame(() => {
    const g = group.current;
    const pk = game.parking;
    if (!g) return;
    g.visible = !!pk && pk.guides && game.mode === "parking" && !game.finished && pk.spot.kind !== "salida";
    if (!g.visible || !pk) return;
    const s = pk.spot;
    g.position.set(s.x, 0.075, s.z);
    g.rotation.set(0, s.yaw, 0);
    // local +Z along the slot, +X across it
    const L = s.halfLen, H = s.halfWid;
    const set = (i: number, x: number, z: number, sx: number, sz: number) => {
      const m = sides.current[i];
      if (!m) return;
      m.position.set(x, 0, z);
      m.scale.set(sx, 1, sz);
    };
    set(0, H, 0, W, L * 2 + W);
    set(1, -H, 0, W, L * 2 + W);
    set(2, 0, L, H * 2 + W, W);
    set(3, 0, -L, H * 2 + W, W);
    fill.current?.scale.set(H * 2, 1, L * 2);
    // greener when the car is in place
    const inside = game.parkingPose?.inside ?? false;
    area.opacity = inside ? 0.3 : 0.14;
    line.opacity = 0.65 + Math.sin(game.t * 4) * 0.25;
  });
  return (
    <group ref={group} visible={false}>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} ref={(m) => void (sides.current[i] = m)} geometry={box} material={line} renderOrder={2} />
      ))}
      <mesh ref={fill} geometry={box} material={area} renderOrder={1} />
    </group>
  );
}
