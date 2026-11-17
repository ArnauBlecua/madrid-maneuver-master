import * as THREE from "three";

const cache = new Map<string, THREE.CanvasTexture>();

function canvasTex(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false) {
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  cache.set(key, t);
  return t;
}

function noise(g: CanvasRenderingContext2D, w: number, h: number, base: [number, number, number], amp: number, seed = 1) {
  const img = g.createImageData(w, h);
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < w * h; i++) {
    const n = (rnd() - 0.5) * amp;
    img.data[i * 4] = base[0] + n;
    img.data[i * 4 + 1] = base[1] + n;
    img.data[i * 4 + 2] = base[2] + n;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}

/** Worn urban asphalt (512 px ≈ 8 m): aggregate grain, darker repair patches, sealed cracks, oil traces. */
export function asphaltTex() {
  return canvasTex("asphalt3", 512, 512, (g) => {
    noise(g, 512, 512, [62, 64, 67], 30, 7);
    let s = 11;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    // light aggregate stones
    for (let i = 0; i < 5200; i++) {
      const v = 95 + rnd() * 60;
      g.fillStyle = `rgba(${v},${v},${v - 4},${0.22 + rnd() * 0.34})`;
      g.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 1.6, 1 + rnd() * 1.6);
    }
    // broad tone variation (wear in the wheel tracks vs. fresher strips)
    for (let i = 0; i < 14; i++) {
      const x = rnd() * 512, y = rnd() * 512, r = 60 + rnd() * 120;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const dark = rnd() < 0.5;
      gr.addColorStop(0, dark ? "rgba(20,22,26,0.18)" : "rgba(170,170,165,0.10)");
      gr.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // rectangular repair patches with sealed edges
    for (let i = 0; i < 1; i++) {
      const x = rnd() * 440, y = rnd() * 440, w = 40 + rnd() * 70, h = 30 + rnd() * 60;
      g.fillStyle = "rgba(35,37,40,0.34)";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "rgba(18,18,20,0.42)";
      g.lineWidth = 2;
      g.strokeRect(x, y, w, h);
    }
    // sealed cracks (black tar lines)
    g.strokeStyle = "rgba(14,14,16,0.5)";
    for (let i = 0; i < 3; i++) {
      g.lineWidth = 0.7 + rnd() * 0.9;
      g.beginPath();
      let x = rnd() * 512, y = rnd() * 512;
      g.moveTo(x, y);
      for (let k = 0; k < 7; k++) {
        x += (rnd() - 0.5) * 50;
        y += (rnd() - 0.3) * 40;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    // oil drips along the lane centre
    for (let i = 0; i < 6; i++) {
      g.fillStyle = `rgba(10,10,12,${0.1 + rnd() * 0.12})`;
      g.beginPath();
      g.ellipse(rnd() * 512, rnd() * 512, 4 + rnd() * 9, 3 + rnd() * 6, rnd() * 3, 0, Math.PI * 2);
      g.fill();
    }
  }, true);
}

/** Grey-scale grain for asphalt bump detail. Data maps must stay linear. */
export function asphaltBumpTex() {
  const t = canvasTex("asphaltBump", 256, 256, (g) => {
    noise(g, 256, 256, [128, 128, 128], 120, 23);
    let s = 5;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(230,230,230,${0.5 + rnd() * 0.5})`;
      g.beginPath();
      g.arc(rnd() * 256, rnd() * 256, 0.8 + rnd() * 1.4, 0, Math.PI * 2);
      g.fill();
    }
  }, true);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** Polished wheel tracks and rough repairs break up the asphalt's specular response. */
export function asphaltRoughnessTex() {
  const t = canvasTex("asphaltRoughness", 256, 256, (g) => {
    noise(g, 256, 256, [224, 224, 224], 35, 43);
    let s = 19;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 9; i++) {
      const x = rnd() * 256, y = rnd() * 256, r = 25 + rnd() * 65;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, "rgba(105,105,105,0.38)");
      gr.addColorStop(1, "rgba(105,105,105,0)");
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }, true);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** Slightly chalky road paint with lost chips at the edges and in the centre. */
export function roadPaintTex() {
  return canvasTex("road-paint", 128, 128, (g) => {
    g.fillStyle = "#f3f1e8";
    g.fillRect(0, 0, 128, 128);
    let s = 71;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 420; i++) {
      const a = 0.08 + rnd() * 0.3;
      g.fillStyle = `rgba(50,53,55,${a})`;
      g.fillRect(rnd() * 128, rnd() * 128, 0.5 + rnd() * 2, 0.5 + rnd() * 2.5);
    }
  });
}

/** Soft contact shadow used below the hero car, including when realtime shadows are off. */
export function blobShadowTex() {
  return canvasTex("blob-shadow", 128, 128, (g) => {
    g.clearRect(0, 0, 128, 128);
    const gr = g.createRadialGradient(64, 64, 8, 64, 64, 62);
    gr.addColorStop(0, "rgba(0,0,0,0.72)");
    gr.addColorStop(0.58, "rgba(0,0,0,0.42)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
  });
}

/** Spanish "panot" paving: 4 × 4 slabs with raised pips, slight tone variation per slab and grime in the joints. */
export function sidewalkTex() {
  return canvasTex("sidewalk2", 512, 512, (g) => {
    noise(g, 512, 512, [200, 192, 178], 16, 3);
    let s = 29;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const T = 128;
    for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 4; tx++) {
      const x0 = tx * T, y0 = ty * T;
      const v = (rnd() - 0.5) * 26;
      g.fillStyle = v > 0 ? `rgba(235,228,214,${v / 90})` : `rgba(90,80,66,${-v / 90})`;
      g.fillRect(x0, y0, T, T);
      // 4 × 4 pips of the classic tile
      for (let py = 0; py < 4; py++) for (let px = 0; px < 4; px++) {
        const cx = x0 + 16 + px * 32, cy = y0 + 16 + py * 32;
        g.fillStyle = "rgba(255,250,240,0.28)";
        g.beginPath(); g.arc(cx - 1, cy - 1, 9, 0, Math.PI * 2); g.fill();
        g.fillStyle = "rgba(70,62,52,0.22)";
        g.beginPath(); g.arc(cx + 1.5, cy + 1.5, 9, 0, Math.PI * 2); g.fill();
        g.fillStyle = "rgba(205,197,183,0.9)";
        g.beginPath(); g.arc(cx, cy, 8, 0, Math.PI * 2); g.fill();
      }
      // stains
      if (rnd() < 0.35) {
        g.fillStyle = `rgba(60,55,48,${0.06 + rnd() * 0.1})`;
        g.beginPath(); g.ellipse(x0 + rnd() * T, y0 + rnd() * T, 8 + rnd() * 20, 6 + rnd() * 14, rnd() * 3, 0, Math.PI * 2); g.fill();
      }
    }
    g.strokeStyle = "rgba(85,74,60,0.6)";
    g.lineWidth = 2.5;
    for (let i = 0; i <= 512; i += T) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke();
    }
  }, true);
}

export function grassTex() {
  return canvasTex("grass", 128, 128, (g) => noise(g, 128, 128, [96, 140, 70], 40, 11), true);
}

/** One window bay (4 m × 3.2 m) of a Spanish apartment block. White wall, tinted by vertex color. */
export function facadeTex() {
  return canvasTex("facade", 128, 128, (g) => {
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = "rgba(0,0,0,0.05)";
    g.fillRect(0, 118, 128, 10);
    // shutters
    g.fillStyle = "#4d6b4a";
    g.fillRect(28, 26, 14, 70);
    g.fillRect(86, 26, 14, 70);
    // window glass
    g.fillStyle = "#2b3a4a";
    g.fillRect(42, 26, 44, 70);
    g.fillStyle = "rgba(255,255,255,0.18)";
    g.fillRect(44, 28, 18, 30);
    g.fillStyle = "#e9e4d8";
    g.fillRect(62, 26, 4, 70);
    // persiana half down
    g.fillStyle = "#c9b38a";
    g.fillRect(42, 26, 44, 22);
    g.fillStyle = "rgba(0,0,0,0.15)";
    for (let y = 28; y < 48; y += 4) g.fillRect(42, y, 44, 1);
    // balcony
    g.fillStyle = "#2a2a2a";
    g.fillRect(34, 92, 60, 4);
    for (let x = 36; x < 94; x += 6) g.fillRect(x, 96, 2, 14);
    g.fillRect(34, 108, 60, 3);
  }, true);
}

export function textTex(key: string, text: string, bg: string, fg: string, w = 256, h = 64, font = "bold 40px sans-serif") {
  return canvasTex(`text:${key}`, w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = fg;
    g.font = font;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, w / 2, h / 2 + 2);
  });
}

export function roadTextTex(text: string) {
  return canvasTex(`road:${text}`, 256, 128, (g) => {
    g.clearRect(0, 0, 256, 128);
    g.fillStyle = "#f4f4f0";
    g.font = "bold 110px sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.save();
    g.scale(1, 1);
    g.fillText(text, 128, 70);
    g.restore();
  });
}

export function signTex(kind: string, value?: number) {
  return canvasTex(`sign:${kind}:${value ?? ""}`, 256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    const C = 128;
    if (kind === "stop") {
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i * Math.PI) / 4;
        g.lineTo(C + Math.cos(a) * 124, C + Math.sin(a) * 124);
      }
      g.closePath();
      g.fillStyle = "#fff";
      g.fill();
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i * Math.PI) / 4;
        g.lineTo(C + Math.cos(a) * 112, C + Math.sin(a) * 112);
      }
      g.closePath();
      g.fillStyle = "#c8102e";
      g.fill();
      g.fillStyle = "#fff";
      g.font = "bold 78px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("STOP", C, C + 4);
    } else if (kind === "yield") {
      const tri = (r: number) => {
        g.beginPath();
        g.moveTo(C - r, 30 + (124 - r) * 0.5);
        g.lineTo(C + r, 30 + (124 - r) * 0.5);
        g.lineTo(C, 30 + (124 - r) * 0.5 + r * 1.73);
        g.closePath();
      };
      tri(124);
      g.fillStyle = "#c8102e";
      g.fill();
      tri(86);
      g.fillStyle = "#fff";
      g.fill();
    } else if (kind === "speed") {
      g.beginPath(); g.arc(C, C, 124, 0, Math.PI * 2); g.fillStyle = "#c8102e"; g.fill();
      g.beginPath(); g.arc(C, C, 98, 0, Math.PI * 2); g.fillStyle = "#fff"; g.fill();
      g.fillStyle = "#111";
      g.font = "bold 110px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(String(value ?? 50), C, C + 6);
    } else if (kind === "crossing" || kind === "parking") {
      g.fillStyle = "#fff";
      g.fillRect(4, 4, 248, 248);
      g.fillStyle = "#1d4fa0";
      g.fillRect(14, 14, 228, 228);
      if (kind === "parking") {
        g.fillStyle = "#fff";
        g.font = "bold 190px sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText("P", C, C + 10);
      } else {
        g.beginPath(); g.moveTo(C, 34); g.lineTo(226, 210); g.lineTo(30, 210); g.closePath();
        g.fillStyle = "#fff"; g.fill();
        g.fillStyle = "#111";
        for (let i = 0; i < 5; i++) g.fillRect(64 + i * 28, 186, 16, 14);
        g.beginPath(); g.arc(C + 4, 100, 12, 0, Math.PI * 2); g.fill();
        g.fillRect(C - 6, 114, 18, 44);
        g.save(); g.translate(C, 156); g.rotate(0.35); g.fillRect(0, 0, 9, 30); g.restore();
        g.save(); g.translate(C + 6, 156); g.rotate(-0.35); g.fillRect(0, 0, 9, 30); g.restore();
      }
    } else if (kind === "roundabout") {
      g.beginPath(); g.arc(C, C, 124, 0, Math.PI * 2); g.fillStyle = "#fff"; g.fill();
      g.beginPath(); g.arc(C, C, 116, 0, Math.PI * 2); g.fillStyle = "#1d4fa0"; g.fill();
      g.strokeStyle = "#fff";
      g.lineWidth = 18;
      for (let i = 0; i < 3; i++) {
        const a0 = (i * 2 * Math.PI) / 3;
        g.beginPath(); g.arc(C, C, 62, a0 + 0.35, a0 + 1.75); g.stroke();
        const ae = a0 + 0.35;
        const hx = C + Math.cos(ae) * 62, hy = C + Math.sin(ae) * 62;
        g.fillStyle = "#fff";
        g.beginPath();
        g.moveTo(hx + Math.cos(ae) * 22, hy + Math.sin(ae) * 22);
        g.lineTo(hx - Math.cos(ae) * 22, hy - Math.sin(ae) * 22);
        g.lineTo(hx + Math.cos(ae - Math.PI / 2) * 26, hy + Math.sin(ae - Math.PI / 2) * 26);
        g.closePath();
        g.fill();
      }
    }
  });
}

/** Ground-floor bay (4 m × 3.2 m): shop window, roll-up shutter frame and a pale plinth. Tinted by vertex color. */
export function shopTex() {
  return canvasTex("shopfront", 128, 128, (g) => {
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = "#d9d6cf";
    g.fillRect(0, 112, 128, 16);
    g.fillStyle = "#3a3f44";
    g.fillRect(10, 30, 108, 84);
    g.fillStyle = "#2b3d4f";
    g.fillRect(14, 36, 100, 76);
    g.fillStyle = "rgba(255,255,255,0.22)";
    g.beginPath();
    g.moveTo(14, 36); g.lineTo(60, 36); g.lineTo(24, 112); g.lineTo(14, 112);
    g.fill();
    g.fillStyle = "rgba(255,236,190,0.35)";
    g.fillRect(14, 80, 100, 32);
    g.fillStyle = "#5c5f62";
    g.fillRect(8, 18, 112, 12);
    g.fillStyle = "#3a3f44";
    g.fillRect(62, 36, 3, 76);
  }, true);
}

/** Office floor bay: blue-green curtain-wall glass with aluminium mullions and a spandrel band. */
export function officeTex() {
  return canvasTex("office", 128, 128, (g) => {
    const gr = g.createLinearGradient(0, 0, 128, 128);
    gr.addColorStop(0, "#5f7f93");
    gr.addColorStop(0.5, "#8fb0c2");
    gr.addColorStop(1, "#4d6a7d");
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = "#c9cdd0";
    g.fillRect(0, 100, 128, 28);
    g.fillRect(0, 0, 4, 128);
    g.fillRect(62, 0, 4, 100);
    g.fillRect(124, 0, 4, 128);
    g.fillStyle = "rgba(255,255,255,0.12)";
    g.fillRect(6, 4, 22, 94);
  }, true);
}

/** Industrial bay: vertical corrugated cladding with a strip of high windows. */
export function industrialTex() {
  return canvasTex("industrial", 128, 128, (g) => {
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, 128, 128);
    for (let x = 0; x < 128; x += 8) {
      g.fillStyle = "rgba(0,0,0,0.10)";
      g.fillRect(x, 0, 3, 128);
      g.fillStyle = "rgba(255,255,255,0.5)";
      g.fillRect(x + 4, 0, 1, 128);
    }
    g.fillStyle = "#56646e";
    g.fillRect(0, 14, 128, 16);
    g.fillStyle = "rgba(255,255,255,0.2)";
    g.fillRect(0, 14, 128, 4);
    g.fillStyle = "rgba(0,0,0,0.12)";
    g.fillRect(0, 118, 128, 10);
  }, true);
}

/** House bay: stucco with one window, wooden shutters and a stone sill. */
export function houseTex() {
  return canvasTex("house", 128, 128, (g) => {
    noise(g, 128, 128, [246, 244, 238], 14, 5);
    g.fillStyle = "#7a5634";
    g.fillRect(34, 30, 12, 60);
    g.fillRect(82, 30, 12, 60);
    g.fillStyle = "#2b3a4a";
    g.fillRect(46, 30, 36, 60);
    g.fillStyle = "rgba(255,255,255,0.2)";
    g.fillRect(48, 32, 14, 26);
    g.fillStyle = "#efe9dc";
    g.fillRect(60, 30, 3, 60);
    g.fillStyle = "#d5cbb6";
    g.fillRect(40, 90, 48, 5);
  }, true);
}

/** Flat roof: gravel / tiles with faint seams. */
export function roofTex() {
  return canvasTex("rooftop", 128, 128, (g) => {
    noise(g, 128, 128, [168, 162, 152], 38, 9);
    g.fillStyle = "rgba(0,0,0,0.08)";
    for (let i = 0; i < 128; i += 32) { g.fillRect(i, 0, 1, 128); g.fillRect(0, i, 128, 1); }
  }, true);
}

/** Terracotta roof tiles (Arabic tile rows). */
export function tileRoofTex() {
  return canvasTex("tileroof", 128, 128, (g) => {
    noise(g, 128, 128, [176, 92, 58], 30, 13);
    for (let y = 0; y < 128; y += 16) {
      g.fillStyle = "rgba(0,0,0,0.22)";
      g.fillRect(0, y + 12, 128, 4);
      for (let x = (y / 16) % 2 ? 8 : 0; x < 128; x += 16) {
        g.fillStyle = "rgba(255,210,170,0.18)";
        g.fillRect(x + 3, y, 6, 12);
      }
    }
  }, true);
}

// ---- Detailed facade atlases: several bays × floors per texture so repeats are less visible,
// with a matching roughness map (glass shiny, stucco matte). UV units stay 1 per bay / floor.
const pairCache = new Map<string, { map: THREE.CanvasTexture; rough: THREE.CanvasTexture }>();
function canvasPair(key: string, w: number, h: number, bays: number, floors: number, draw: (g: CanvasRenderingContext2D, r: CanvasRenderingContext2D, rnd: () => number) => void) {
  const hit = pairCache.get(key);
  if (hit) return hit;
  const mk = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const c = mk(), rc = mk();
  const g = c.getContext("2d")!, r = rc.getContext("2d")!;
  let s = key.length * 977 + 13;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  r.fillStyle = "#e6e6e6"; r.fillRect(0, 0, w, h);
  draw(g, r, rnd);
  const fin = (cv: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(cv);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / bays, 1 / floors);
    return t;
  };
  const out = { map: fin(c, true), rough: fin(rc, false) };
  pairCache.set(key, out);
  return out;
}

function stucco(g: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  noise(g, w, h, [238, 236, 230], 16, seed);
  // grime streaks under sills
  g.fillStyle = "rgba(60,50,40,0.035)";
  for (let i = 0; i < 60; i++) g.fillRect((i * 97) % w, (i * 53) % h, 2 + (i % 4), 20 + (i % 30));
}

function glass(g: CanvasRenderingContext2D, r: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rnd: () => number) {
  const gr = g.createLinearGradient(x, y, x + w, y + h);
  gr.addColorStop(0, "#3c4e60"); gr.addColorStop(0.45, "#6d8598"); gr.addColorStop(1, "#24313d");
  g.fillStyle = gr; g.fillRect(x, y, w, h);
  // curtains / interior
  if (rnd() > 0.5) { g.fillStyle = `rgba(${200 + rnd() * 50},${190 + rnd() * 40},${170 + rnd() * 40},0.55)`; g.fillRect(x, y, w * (0.2 + rnd() * 0.3), h); }
  r.fillStyle = "#1a1a1a"; r.fillRect(x, y, w, h);
}

/** Apartment block: 4 bays × 2 floors (512×256), varied windows, persianas, balconies, recess shadows. */
export function facadePair() {
  return canvasPair("facade2", 512, 256, 4, 2, (g, r, rnd) => {
    stucco(g, 512, 256, 21);
    for (let f = 0; f < 2; f++) for (let b = 0; b < 4; b++) {
      const X = b * 128, Y = f * 128;
      const balcony = (b + f) % 2 === 0 || rnd() > 0.6;
      const wx = X + 34, wy = Y + 22, ww = 60, wh = balcony ? 92 : 64;
      // recess shadow + stone frame
      g.fillStyle = "rgba(0,0,0,0.22)"; g.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
      g.fillStyle = "#d8d2c4"; g.fillRect(wx - 6, wy - 8, ww + 12, 5);
      glass(g, r, wx, wy, ww, wh, rnd);
      // frame mullion
      g.fillStyle = rnd() > 0.5 ? "#ece9e2" : "#5b4a3a"; g.fillRect(wx + ww / 2 - 2, wy, 4, wh); g.fillRect(wx, wy, ww, 3);
      // persiana partly lowered
      const down = rnd() * 0.85;
      g.fillStyle = ["#c9b38a", "#e3e0d8", "#8a6f4e", "#5f7b63"][Math.floor(rnd() * 4)]!;
      g.fillRect(wx, wy, ww, wh * down);
      r.fillStyle = "#cfcfcf"; r.fillRect(wx, wy, ww, wh * down);
      g.fillStyle = "rgba(0,0,0,0.13)"; for (let y = wy + 3; y < wy + wh * down; y += 4) g.fillRect(wx, y, ww, 1);
      g.fillStyle = "#b9b2a2"; g.fillRect(wx - 4, wy - 12, ww + 8, 8); // persiana box
      if (balcony) {
        g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(wx - 12, wy + wh + 2, ww + 24, 6);
        g.fillStyle = "#cfc8b8"; g.fillRect(wx - 12, wy + wh - 2, ww + 24, 5);
        g.fillStyle = "#262626"; g.fillRect(wx - 12, wy + wh - 30, ww + 24, 3);
        for (let x = wx - 10; x < wx + ww + 12; x += 6) g.fillRect(x, wy + wh - 30, 2, 28);
        r.fillStyle = "#555"; r.fillRect(wx - 12, wy + wh - 30, ww + 24, 3);
        if (rnd() > 0.6) { g.fillStyle = "#4f7d3c"; g.beginPath(); g.arc(wx - 4, wy + wh - 8, 7, 0, 7); g.fill(); }
      } else {
        g.fillStyle = "#d5cdbb"; g.fillRect(wx - 6, wy + wh + 2, ww + 12, 5);
      }
      if (rnd() > 0.82) { g.fillStyle = "#eeeeee"; g.fillRect(X + 100, Y + 30, 20, 16); g.fillStyle = "#999"; g.fillRect(X + 104, Y + 34, 12, 8); } // AC unit
    }
    // floor slab line
    g.fillStyle = "rgba(0,0,0,0.06)"; g.fillRect(0, 124, 512, 4); g.fillRect(0, 252, 512, 4);
  });
}

/** Ground-floor shops: 4 bays, varied awnings, glazed fronts, signage bands. */
export function shopPair() {
  return canvasPair("shop2", 512, 128, 4, 1, (g, r, rnd) => {
    noise(g, 512, 128, [215, 210, 200], 14, 31);
    const aw = ["#2f6b4f", "#8c2f2f", "#2f4f8c", "#c8a13a", "#555a60"];
    for (let b = 0; b < 4; b++) {
      const X = b * 128;
      g.fillStyle = "#3a3f44"; g.fillRect(X + 8, 30, 112, 90);
      glass(g, r, X + 12, 36, 104, 80, rnd);
      g.fillStyle = "rgba(255,236,190,0.35)"; g.fillRect(X + 12, 84, 104, 32);
      g.fillStyle = "#3a3f44"; g.fillRect(X + 62, 36, 3, 80);
      g.fillStyle = aw[Math.floor(rnd() * aw.length)]!; g.fillRect(X + 6, 16, 116, 14);
      g.fillStyle = "rgba(255,255,255,0.7)"; g.fillRect(X + 20, 20, 30 + rnd() * 50, 5);
      if (rnd() > 0.5) { g.fillStyle = "#6b6f73"; for (let y = 36; y < 116; y += 3) g.fillRect(X + 12, y, 104, 1); } // shutter half down
    }
    g.fillStyle = "#bdb6a8"; g.fillRect(0, 120, 512, 8);
  });
}

/** Detached house: 2 bays × 1 floor, wooden shutters, rejas, stone sills. */
export function housePair() {
  return canvasPair("house2", 256, 128, 2, 1, (g, r, rnd) => {
    noise(g, 256, 128, [246, 243, 236], 16, 41);
    for (let b = 0; b < 2; b++) {
      const X = b * 128;
      g.fillStyle = "rgba(0,0,0,0.2)"; g.fillRect(X + 44, 28, 40, 64);
      glass(g, r, X + 46, 30, 36, 60, rnd);
      const sh = ["#7a5634", "#3f6b4a", "#2f4f6b", "#9a8a6a"][Math.floor(rnd() * 4)]!;
      g.fillStyle = sh; g.fillRect(X + 30, 30, 14, 60); g.fillRect(X + 84, 30, 14, 60);
      g.fillStyle = "rgba(0,0,0,0.18)"; for (let y = 32; y < 90; y += 5) { g.fillRect(X + 30, y, 14, 1); g.fillRect(X + 84, y, 14, 1); }
      g.fillStyle = "#222"; for (let x = X + 48; x < X + 82; x += 7) g.fillRect(x, 30, 2, 60); // reja
      g.fillStyle = "#d5cbb6"; g.fillRect(X + 40, 90, 48, 5);
    }
    g.fillStyle = "#c8bfae"; g.fillRect(0, 116, 256, 12); // zócalo
  });
}

/** Office curtain wall: 4 bays × 2 floors, glossy glass with reflections, spandrels. */
export function officePair() {
  return canvasPair("office2", 512, 256, 4, 2, (g, r, rnd) => {
    for (let f = 0; f < 2; f++) for (let b = 0; b < 4; b++) {
      const X = b * 128, Y = f * 128;
      const gr = g.createLinearGradient(X, Y, X + 128, Y + 100);
      gr.addColorStop(0, "#5f7f93"); gr.addColorStop(0.5, `rgb(${130 + rnd() * 30},${165 + rnd() * 25},${185 + rnd() * 20})`); gr.addColorStop(1, "#43606f");
      g.fillStyle = gr; g.fillRect(X, Y, 128, 100);
      r.fillStyle = "#0d0d0d"; r.fillRect(X, Y, 128, 100);
      if (rnd() > 0.6) { g.fillStyle = "rgba(240,240,230,0.25)"; g.fillRect(X + 8, Y + 30, 112, 60); }
      g.fillStyle = "#c9cdd0"; g.fillRect(X, Y + 100, 128, 28); g.fillRect(X, Y, 4, 128); g.fillRect(X + 62, Y, 4, 100);
      r.fillStyle = "#777"; r.fillRect(X, Y + 100, 128, 28);
    }
  });
}
