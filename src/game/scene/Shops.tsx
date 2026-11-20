import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { RoadNetwork } from "../sim/maps/network";
import data from "./shops.json";
import { session } from "../sim/session";

/** Real shop / restaurant / bank fascia signs from OpenStreetMap (name or brand tag),
 * mounted on the ground-floor facade of the nearest building. Only the signs near the camera are drawn. */
type Poi = [number, number, number, number, string, string, number, number];

// [background, text, accent stripe] for well-known Spanish brands; others get a colour per category.
const BRANDS: Record<string, [string, string, string?]> = {
  mercadona: ["#0b7a3b", "#ffffff", "#f5a623"], telepizza: ["#d7141a", "#ffffff", "#1d8f3a"], "domino's": ["#006491", "#ffffff", "#e31837"],
  lidl: ["#0050aa", "#fff000", "#e60a14"], carrefour: ["#ffffff", "#1e5bc6", "#e1251b"], "carrefour express": ["#ffffff", "#1e5bc6", "#2c9c46"],
  "carrefour market": ["#ffffff", "#1e5bc6", "#e1251b"], dia: ["#e3001b", "#ffffff"], "dia market": ["#e3001b", "#ffffff"], condis: ["#e2001a", "#ffffff"],
  caprabo: ["#e4002b", "#ffffff"], bonpreu: ["#f18700", "#ffffff"], "bonàrea": ["#8bb31d", "#ffffff"], aldi: ["#00205b", "#ffffff", "#f39200"],
  alcampo: ["#e2001a", "#ffffff", "#00a54f"], spar: ["#e30613", "#ffffff", "#00843d"], supercor: ["#1c6f3c", "#ffffff"], eroski: ["#e30613", "#ffffff"],
  "mcdonald's": ["#da291c", "#ffc72c"], "burger king": ["#f5ebdc", "#d62300", "#ff8732"], kfc: ["#a3080c", "#ffffff"], starbucks: ["#00704a", "#ffffff"],
  "100 montaditos": ["#3b2414", "#f2d49b"], rodilla: ["#e30613", "#ffffff"], vips: ["#c8102e", "#ffffff"], "la tagliatella": ["#4a2a1b", "#f3e3c3"],
  subway: ["#008c15", "#ffc20d"], "five guys": ["#d2202f", "#ffffff"], "papa john's": ["#147a3c", "#ffffff"], "pans & company": ["#e30613", "#ffd200"],
  "banco santander": ["#ec0000", "#ffffff"], santander: ["#ec0000", "#ffffff"], bbva: ["#004481", "#ffffff"], caixabank: ["#007eae", "#ffffff", "#ffc20e"],
  "banco sabadell": ["#006dff", "#ffffff"], bankinter: ["#ff6600", "#ffffff"], ibercaja: ["#0a2d6e", "#ffffff"], "unicaja banco": ["#00a651", "#ffffff"],
  "deutsche bank": ["#0018a8", "#ffffff"], kutxabank: ["#e2001a", "#ffffff"], ing: ["#ff6200", "#ffffff"],
  repsol: ["#ff8200", "#ffffff", "#e10019"], cepsa: ["#e2001a", "#ffffff"], bp: ["#007f00", "#ffe800"], galp: ["#ff6600", "#ffffff"], shell: ["#fbce07", "#dd1d21"],
  correos: ["#ffcd00", "#002f6c"], "oficina de correos": ["#ffcd00", "#002f6c"], once: ["#00843d", "#ffffff"],
  zara: ["#111111", "#ffffff"], mango: ["#111111", "#ffffff"], "h&m": ["#e50010", "#ffffff"], decathlon: ["#0082c3", "#ffffff"], ikea: ["#0058a3", "#ffdb00"],
  mediamarkt: ["#df0000", "#ffffff"], vodafone: ["#e60000", "#ffffff"], movistar: ["#019df4", "#ffffff"], orange: ["#111111", "#ff7900"],
  sephora: ["#111111", "#ffffff"], primor: ["#e6007e", "#ffffff"], clarel: ["#e6007e", "#ffffff"], tous: ["#ffffff", "#5b3a29"],
  "ametller origen": ["#2d5c2f", "#ffffff"], sorli: ["#004b93", "#ffffff"], "365": ["#c4161c", "#ffffff"], "la sirena": ["#00609c", "#ffffff"],
  viena: ["#a6192e", "#ffffff"], granier: ["#4e2a1e", "#f3e3c3"], "mercedes-benz": ["#111111", "#d0d0d0"], "el corte inglés": ["#00632e", "#ffffff"],
};
const CATEGORY: Record<string, [string, string]> = {
  supermarket: ["#1f6f43", "#ffffff"], convenience: ["#2c7a4b", "#ffffff"], bakery: ["#7a4a24", "#fbefd9"], butcher: ["#8f1d1d", "#ffffff"],
  restaurant: ["#3a2a20", "#f3e3c3"], fast_food: ["#c62828", "#ffffff"], cafe: ["#4e342e", "#f6e7d0"], bar: ["#263238", "#ffcc80"], pub: ["#1b3326", "#e7d39b"],
  bank: ["#0d3b66", "#ffffff"], pharmacy: ["#ffffff", "#119a3f"], fuel: ["#ef6c00", "#ffffff"], hotel: ["#1a2238", "#d9c48c"], clothes: ["#151515", "#ffffff"],
  shop: ["#5a3e2b", "#f4e6cc"], hairdresser: ["#1f1f1f", "#f0d7a1"], optician: ["#0f4c81", "#ffffff"], ice_cream: ["#f8bbd0", "#7b1f4b"],
};
function displayName(n: string) {
  if (n.startsWith("Loterías")) return "Loterías y Apuestas";
  return n;
}
function colours(name: string, cat: string): [string, string, string?] {
  return BRANDS[name.toLowerCase()] ?? CATEGORY[cat] ?? ["#23303f", "#ffffff"];
}

const PX = 96; // canvas pixels per metre
const texCache = new Map<string, THREE.CanvasTexture>();
function signTexture(name: string, cat: string, w: number, h: number) {
  const key = `${name}|${cat}|${w.toFixed(1)}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = Math.min(1024, Math.round(w * PX));
  c.height = Math.round(h * PX);
  const g = c.getContext("2d")!;
  const [bg, fg, accent] = colours(name, cat);
  g.fillStyle = bg;
  g.fillRect(0, 0, c.width, c.height);
  if (accent) {
    g.fillStyle = accent;
    g.fillRect(0, c.height - c.height * 0.12, c.width, c.height * 0.12);
  }
  let iconW = 0;
  if (cat === "pharmacy") { // the green cross every Spanish farmacia shows
    const s = c.height * 0.7, x0 = c.height * 0.15, y0 = c.height * 0.15;
    g.fillStyle = "#14a84a";
    g.fillRect(x0 + s / 3, y0, s / 3, s);
    g.fillRect(x0, y0 + s / 3, s, s / 3);
    iconW = c.height;
  }
  const text = displayName(name);
  let size = c.height * 0.62;
  g.font = `700 ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  const room = c.width - iconW - c.height * 0.4;
  const tw = g.measureText(text).width;
  if (tw > room) {
    size *= room / tw;
    g.font = `700 ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  }
  g.fillStyle = fg;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, iconW + (c.width - iconW) / 2, c.height * (accent ? 0.45 : 0.52));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

function cityPois(net: RoadNetwork): Poi[] {
  const city = Object.values(data.cities).find((c) => c.origin.lat === net.raw.origin.lat && c.origin.lon === net.raw.origin.lon);
  return (city?.pois ?? []) as Poi[];
}
/** Indices of buildings that carry at least one mapped shop / restaurant / bank. */
export function shopBuildings(net: RoadNetwork) {
  return new Set(cityPois(net).map((p) => p[7]));
}

/** Same positions, names permuted within each category, deterministic per session number. */
export function shuffleNames(pois: Poi[], seed: number): Poi[] {
  let h = (seed * 2654435761) >>> 0 || 1;
  const rnd = () => ((h = (h * 1664525 + 1013904223) >>> 0) / 4294967296);
  const byCat = new Map<string, number[]>();
  pois.forEach((p, i) => byCat.set(p[5], [...(byCat.get(p[5]) ?? []), i]));
  const out = pois.map((p) => [...p] as Poi);
  for (const ids of byCat.values()) {
    const names = ids.map((i) => [pois[i]![4], pois[i]![6]] as const);
    for (let k = names.length - 1; k > 0; k--) {
      const j = Math.floor(rnd() * (k + 1));
      [names[k], names[j]] = [names[j]!, names[k]!];
    }
    ids.forEach((i, k) => { out[i]![4] = names[k]![0]; out[i]![6] = names[k]![1]; });
  }
  return out;
}

const NEAR = 480;
const MAX_SIGNS = 600;

export function ShopSigns({ net }: { net: RoadNetwork }) {
  const base = useMemo(() => cityPois(net), [net]);
  const sc = data.cities.santcugat.origin;
  const shuffles = net.raw.origin.lat === sc.lat && net.raw.origin.lon === sc.lon;
  const [seed, setSeed] = useState(session.n);
  // Sant Cugat: every session the real shop names swap places among signs of the same kind
  const pois = useMemo(() => (shuffles ? shuffleNames(base, seed) : base), [base, seed, shuffles]);
  const camera = useThree((s) => s.camera);
  const [shown, setShown] = useState<number[]>([]);
  const timer = useRef(99);
  const last = useRef("");
  useFrame((_, dt) => {
    timer.current += dt;
    if (timer.current < 0.6) return;
    timer.current = 0;
    if (session.n !== seed) setSeed(session.n);
    const { x, z } = camera.position;
    const near: [number, number][] = [];
    for (let i = 0; i < pois.length; i++) {
      const p = pois[i]!;
      const d = Math.abs(p[0] - x) + Math.abs(p[1] - z);
      if (d < NEAR * 1.3) near.push([d, i]);
    }
    near.sort((a, b) => a[0] - b[0]);
    const ids = near.slice(0, MAX_SIGNS).map((n) => n[1]).sort((a, b) => a - b);
    const k = ids.join(",");
    if (k !== last.current) {
      last.current = k;
      setShown(ids);
    }
  });
  const backMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#2b2f33", roughness: 0.6, metalness: 0.4 }), []);
  useEffect(() => () => backMat.dispose(), [backMat]);
  return (
    <group name="rotulos-comercios">
      {shown.map((i) => {
        const p = pois[i]!;
        return <Sign key={`${i}-${p[4]}`} poi={p} back={backMat} />;
      })}
    </group>
  );
}

function Sign({ poi, back }: { poi: Poi; back: THREE.Material }) {
  const [x, z, yaw, w, name, cat] = poi;
  const big = cat === "supermarket" || cat === "fuel" || cat === "hotel" || cat === "department_store";
  const h = big ? 0.95 : 0.7;
  const tex = useMemo(() => signTexture(name, cat, w, h), [name, cat, w, h]);
  return (
    <group position={[x, (big ? 3.9 : 3.15), z]} rotation={[0, yaw, 0]}>
      <mesh material={back} position={[0, 0, 0.05]} castShadow>
        <boxGeometry args={[w + 0.08, h + 0.08, 0.1]} />
      </mesh>
      <mesh position={[0, 0, 0.105]}>
        <planeGeometry args={[w, h]} />
        <meshStandardMaterial map={tex} emissiveMap={tex} emissive="#ffffff" emissiveIntensity={0.25} roughness={0.45} />
      </mesh>
    </group>
  );
}
