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

export function asphaltTex() {
  return canvasTex("asphalt", 256, 256, (g) => {
    noise(g, 256, 256, [88, 90, 94], 26, 7);
    g.globalAlpha = 0.08;
    for (let i = 0; i < 40; i++) {
      g.fillStyle = i % 2 ? "#000" : "#fff";
      g.beginPath();
      g.arc((i * 73) % 256, (i * 151) % 256, 4 + (i % 7), 0, Math.PI * 2);
      g.fill();
    }
  }, true);
}

export function sidewalkTex() {
  return canvasTex("sidewalk", 256, 256, (g) => {
    noise(g, 256, 256, [206, 196, 178], 18, 3);
    g.strokeStyle = "rgba(120,105,85,0.45)";
    g.lineWidth = 2;
    for (let i = 0; i <= 256; i += 32) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke();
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
