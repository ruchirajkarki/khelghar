/**
 * Painted terrain for the Legion Claim arena.
 *
 * The 9600x9600 world is split into 1024 px chunks that are baked lazily (only
 * near the camera) into half-resolution canvases:
 *   1. a smooth biome field sampled every 16 world px and upscaled bilinearly
 *      (lush grass -> dry steppe -> ash ring -> cobbled Courtyard, plus roads,
 *      boss scars, trampled camps and shrine plazas),
 *   2. hand-drawn detail strokes (grass blades, flowers, pebbles, cracks,
 *      cobblestones, the Courtyard wall),
 *   3. a grain overlay.
 * Crisp decoration sprites (rocks, bushes, bones...) are scattered per chunk on
 * top. They use `deco_*` atlas art when present, else procedural textures.
 */
import {
  COURTYARD_RADIUS,
  type Landmark,
  type MatchState,
  NEUTRAL_FACTION_ID,
  WORLD_SIZE,
} from "@khelghar/legion-claim";
import { Container, Graphics, type Renderer, Sprite, Texture } from "pixi.js";

const CHUNK = 1024;
const RES = 0.5; // canvas px per world px
const CANVAS = CHUNK * RES;
const SAMPLE = 16; // biome field spacing in world px
const SAMPLES = CHUNK / SAMPLE + 1;
const MAX_CHUNKS = 48;
const C = WORLD_SIZE / 2;
const ROAD_COUNT = 8;
const RING_ROAD_R = WORLD_SIZE * 0.31;
const COURT_R = COURTYARD_RADIUS / C; // ~0.41 of the half-width

type Rgb = [number, number, number];
type Biome = "court" | "ash" | "steppe" | "lush" | "road" | "camp" | "scar" | "plaza";

interface Feature {
  kind: "scar" | "camp" | "plaza";
  x: number;
  y: number;
  r: number;
}

// ---------- noise ----------
function hash2(ix: number, iy: number, seed: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, seed: number): number {
  return (
    vnoise(x, y, seed) * 0.55 +
    vnoise(x * 2.07, y * 2.07, seed + 7) * 0.3 +
    vnoise(x * 4.3, y * 4.3, seed + 13) * 0.15
  );
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function hex(h: number): Rgb {
  return [(h >> 16) & 255, (h >> 8) & 255, h & 255];
}

const COL = {
  lushA: hex(0x3a5f2e),
  lushB: hex(0x557b3a),
  steppeA: hex(0x6a6d3d),
  steppeB: hex(0x857b4b),
  dirt: hex(0x6b5639),
  ashA: hex(0x4a4038),
  ashB: hex(0x37302b),
  court: hex(0x6b6458),
  road: hex(0x7c6a4a),
  roadDark: hex(0x66553a),
  scar: hex(0x3a3142),
  camp: hex(0x6e5737),
  abyss: hex(0x0c0e13),
};

// ---------- biome field ----------
function roadDistance(x: number, y: number, r: number): number {
  const dx = x - C;
  const dy = y - C;
  const a = Math.atan2(dy, dx);
  const step = (Math.PI * 2) / ROAD_COUNT;
  const k = Math.round(a / step);
  const wob = (vnoise(r / 420, k * 3.1, 91) - 0.5) * 220;
  const lateral = Math.abs(Math.sin(a - k * step) * r + wob);
  const ring = Math.abs(r - RING_ROAD_R + (vnoise(a * 3, 1, 77) - 0.5) * 160);
  const radialOk = r > COURTYARD_RADIUS * 0.98 && r < C * 0.97 ? lateral : 1e9;
  return Math.min(radialOk, ring);
}

function featureMix(x: number, y: number, features: readonly Feature[], n: number) {
  let scar = 0;
  let camp = 0;
  let plaza = 0;
  for (const f of features) {
    const d = Math.hypot(x - f.x, y - f.y);
    if (d > f.r) continue;
    if (f.kind === "scar")
      scar = Math.max(scar, (1 - smooth(f.r * 0.35, f.r, d)) * (0.6 + n * 0.6));
    else if (f.kind === "camp") camp = Math.max(camp, 1 - smooth(f.r * 0.5, f.r, d + n * 40));
    else plaza = Math.max(plaza, 1 - smooth(f.r - 18, f.r, d));
  }
  return { scar: Math.min(1, scar), camp, plaza };
}

export function groundColor(x: number, y: number, features: readonly Feature[]): Rgb {
  if (x < 0 || y < 0 || x > WORLD_SIZE || y > WORLD_SIZE) return COL.abyss;
  const r = Math.hypot(x - C, y - C);
  const R = r / C;
  const n1 = fbm(x / 1100, y / 1100, 1);
  const n2 = fbm(x / 240, y / 240, 2);
  const n3 = fbm(x / 120, y / 120, 3);
  const Rw = R + (n1 - 0.5) * 0.14;

  const lush = mixRgb(mixRgb(COL.lushA, COL.lushB, n2), COL.lushA, smooth(0.55, 0.8, n3) * 0.5);
  let steppe = mixRgb(COL.steppeA, COL.steppeB, n2 * 0.7 + n3 * 0.3);
  steppe = mixRgb(steppe, COL.dirt, smooth(0.58, 0.72, n1) * 0.8);
  const ash = mixRgb(COL.ashA, COL.ashB, n2 * 0.6 + n3 * 0.4);

  let c = mixRgb(steppe, lush, smooth(0.66, 0.8, Rw));
  c = mixRgb(c, ash, 1 - smooth(COURT_R + 0.06, COURT_R + 0.14, Rw));
  // Courtyard: worn flagstones with moss and ash bleeding through, mosaic rings
  const courtT = 1 - smooth(COURTYARD_RADIUS - 30, COURTYARD_RADIUS, r);
  let court = mixRgb(COL.court, COL.ashA, n2 * 0.45);
  court = mixRgb(court, COL.lushA, smooth(0.62, 0.78, n3) * 0.45);
  const ringBand = (rr: number) => 1 - smooth(26, 44, Math.abs(r - rr));
  court = mixRgb(court, hex(0x4a4339), Math.max(ringBand(C * 0.12), ringBand(C * 0.27)) * 0.8);
  c = mixRgb(c, court, courtT);

  const rd = roadDistance(x, y, r);
  const roadT = (1 - smooth(46, 88, rd)) * (1 - courtT);
  c = mixRgb(c, mixRgb(COL.road, COL.roadDark, n2), roadT * 0.92);

  const f = featureMix(x, y, features, n2);
  c = mixRgb(c, COL.camp, f.camp * 0.85);
  c = mixRgb(c, COL.scar, f.scar * 0.85);
  c = mixRgb(c, COL.court, f.plaza);

  // Low-frequency light variation + misty map edge
  const light = 0.86 + fbm(x / 520, y / 520, 5) * 0.26;
  const edge = Math.min(x, y, WORLD_SIZE - x, WORLD_SIZE - y);
  const fog = 1 - smooth(420, 0, edge) * 0.72;
  const k = light * fog;
  return [c[0] * k, c[1] * k, c[2] * k];
}

function biomeAt(x: number, y: number, features: readonly Feature[]): Biome {
  const r = Math.hypot(x - C, y - C);
  if (r < COURTYARD_RADIUS - 20) {
    return fbm(x / 120, y / 120, 3) > 0.66 ? "lush" : "court";
  }
  for (const f of features) {
    const d = Math.hypot(x - f.x, y - f.y);
    if (f.kind === "plaza" && d < f.r - 10) return "plaza";
    if (f.kind === "scar" && d < f.r * 0.6) return "scar";
    if (f.kind === "camp" && d < f.r * 0.6) return "camp";
  }
  if (roadDistance(x, y, r) < 50) return "road";
  const R = r / C + (fbm(x / 1100, y / 1100, 1) - 0.5) * 0.14;
  if (R < COURT_R + 0.1) return "ash";
  if (R < 0.73) return "steppe";
  return "lush";
}

// ---------- deterministic rng per chunk ----------
function chunkRng(cx: number, cy: number, salt: number): () => number {
  let s = (Math.imul(cx + 101, 73856093) ^ Math.imul(cy + 37, 19349663) ^ salt) | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let grainCanvas: HTMLCanvasElement | null = null;
function grain(): HTMLCanvasElement {
  if (grainCanvas) return grainCanvas;
  const cv = document.createElement("canvas");
  cv.width = 128;
  cv.height = 128;
  const ctx = cv.getContext("2d");
  if (ctx) {
    const img = ctx.createImageData(128, 128);
    for (let i = 0; i < 128 * 128; i++) {
      const v = Math.floor(hash2(i % 128, Math.floor(i / 128), 5) * 255);
      img.data[i * 4] = v;
      img.data[i * 4 + 1] = v;
      img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  grainCanvas = cv;
  return cv;
}

function rgbCss(c: Rgb, mul = 1, a = 1): string {
  return `rgba(${Math.round(c[0] * mul)},${Math.round(c[1] * mul)},${Math.round(c[2] * mul)},${a})`;
}

// ---------- chunk baking ----------
function bakeChunk(cx: number, cy: number, features: readonly Feature[]): HTMLCanvasElement {
  const x0 = cx * CHUNK;
  const y0 = cy * CHUNK;
  const local = features.filter(
    (f) =>
      f.x + f.r > x0 - SAMPLE &&
      f.x - f.r < x0 + CHUNK + SAMPLE &&
      f.y + f.r > y0 - SAMPLE &&
      f.y - f.r < y0 + CHUNK + SAMPLE,
  );

  // 1. Smooth biome field
  const field = document.createElement("canvas");
  field.width = SAMPLES;
  field.height = SAMPLES;
  const fctx = field.getContext("2d");
  const cv = document.createElement("canvas");
  cv.width = CANVAS;
  cv.height = CANVAS;
  const ctx = cv.getContext("2d");
  if (!fctx || !ctx) return cv;
  const img = fctx.createImageData(SAMPLES, SAMPLES);
  for (let j = 0; j < SAMPLES; j++) {
    for (let i = 0; i < SAMPLES; i++) {
      const c = groundColor(x0 + i * SAMPLE, y0 + j * SAMPLE, local);
      const o = (j * SAMPLES + i) * 4;
      img.data[o] = c[0];
      img.data[o + 1] = c[1];
      img.data[o + 2] = c[2];
      img.data[o + 3] = 255;
    }
  }
  fctx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const px = SAMPLE * RES;
  ctx.drawImage(field, -px / 2, -px / 2, SAMPLES * px, SAMPLES * px);

  const rng = chunkRng(cx, cy, 0x51a7);
  const toC = (w: number) => w * RES;

  // 2a. Cobblestones in the Courtyard and shrine plazas
  const stone = 24;
  const nearX = Math.max(x0, Math.min(C, x0 + CHUNK));
  const nearY = Math.max(y0, Math.min(C, y0 + CHUNK));
  const hasStone =
    Math.hypot(nearX - C, nearY - C) < COURTYARD_RADIUS || local.some((f) => f.kind === "plaza");
  for (let wy = y0 - stone; hasStone && wy < y0 + CHUNK + stone; wy += stone) {
    const row = Math.round(wy / stone);
    for (let wx = x0 - stone; wx < x0 + CHUNK + stone; wx += stone) {
      const sx = wx + (row % 2 ? stone / 2 : 0);
      const b = biomeAt(sx, wy, local);
      if (b !== "court" && b !== "plaza") continue;
      const jx = (rng() - 0.5) * 4;
      const jy = (rng() - 0.5) * 4;
      const shade = 0.8 + rng() * 0.32;
      const base = mixRgb(COL.court, COL.ashA, rng() * 0.35);
      ctx.fillStyle = rgbCss(base, shade);
      ctx.strokeStyle = "rgba(25,22,20,0.55)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(toC(sx - x0 + jx) - 5.5, toC(wy - y0 + jy) - 5.5, 11, 11, 3);
      ctx.fill();
      ctx.stroke();
      if (rng() < 0.05) {
        ctx.fillStyle = "rgba(92,122,62,0.55)"; // moss
        ctx.beginPath();
        ctx.arc(toC(sx - x0) + 3, toC(wy - y0) + 4, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 2b. Courtyard wall ring
  ctx.beginPath();
  ctx.arc(toC(C - x0), toC(C - y0), toC(COURTYARD_RADIUS), 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(30,26,22,0.9)";
  ctx.lineWidth = 16;
  ctx.stroke();
  ctx.strokeStyle = "rgba(150,138,112,0.95)";
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.strokeStyle = "rgba(201,154,69,0.35)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // 2c. Strokes: grass, flowers, pebbles, cracks, embers
  const strokes = 900;
  for (let k = 0; k < strokes; k++) {
    const wx = x0 + rng() * CHUNK;
    const wy = y0 + rng() * CHUNK;
    const b = biomeAt(wx, wy, local);
    const x = toC(wx - x0);
    const y = toC(wy - y0);
    if (b === "lush" || b === "steppe") {
      const lush = b === "lush";
      const blades = 3 + Math.floor(rng() * 3);
      ctx.lineWidth = 1.1;
      for (let i = 0; i < blades; i++) {
        const h = 4 + rng() * 5;
        const lean = (rng() - 0.5) * 4;
        const light = rng() < 0.5;
        ctx.strokeStyle = lush
          ? light
            ? "rgba(120,160,80,0.75)"
            : "rgba(36,62,28,0.7)"
          : light
            ? "rgba(176,160,96,0.7)"
            : "rgba(84,80,44,0.65)";
        ctx.beginPath();
        ctx.moveTo(x + i * 1.4, y);
        ctx.quadraticCurveTo(x + i * 1.4 + lean * 0.3, y - h * 0.6, x + i * 1.4 + lean, y - h);
        ctx.stroke();
      }
      if (lush && rng() < 0.07) {
        const cols = ["#f4f1de", "#f2cc5b", "#e07a9a", "#9db4ff"];
        ctx.fillStyle = cols[Math.floor(rng() * cols.length)];
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.arc(x + (rng() - 0.5) * 8, y - 3 + (rng() - 0.5) * 6, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (!lush && rng() < 0.12) {
        ctx.fillStyle = "rgba(120,108,90,0.8)";
        ctx.beginPath();
        ctx.ellipse(x, y, 2.2, 1.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (b === "road" || b === "camp") {
      if (rng() < 0.5) {
        ctx.fillStyle = rng() < 0.5 ? "rgba(146,128,96,0.8)" : "rgba(70,58,40,0.6)";
        ctx.beginPath();
        ctx.ellipse(x, y, 1.6 + rng() * 1.4, 1.1 + rng(), rng() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (b === "ash" || b === "scar") {
      if (rng() < 0.25) {
        ctx.strokeStyle = b === "scar" ? "rgba(20,12,26,0.7)" : "rgba(26,22,18,0.6)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        let px2 = x;
        let py2 = y;
        for (let i = 0; i < 3; i++) {
          px2 += (rng() - 0.5) * 14;
          py2 += (rng() - 0.5) * 10;
          ctx.lineTo(px2, py2);
        }
        ctx.stroke();
      } else if (rng() < 0.05) {
        ctx.fillStyle = b === "scar" ? "rgba(168,85,247,0.55)" : "rgba(249,115,22,0.5)";
        ctx.beginPath();
        ctx.arc(x, y, 1.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (rng() < 0.2) {
        ctx.fillStyle = "rgba(90,82,74,0.7)";
        ctx.beginPath();
        ctx.ellipse(x, y, 2, 1.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 3. Grain
  const pat = ctx.createPattern(grain(), "repeat");
  if (pat) {
    ctx.globalAlpha = 0.07;
    ctx.globalCompositeOperation = "overlay";
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, CANVAS, CANVAS);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }
  return cv;
}

// ---------- procedural decoration textures ----------
export type DecoKey =
  | "rock_a"
  | "rock_b"
  | "rock_c"
  | "bush_a"
  | "bush_b"
  | "skull"
  | "bones"
  | "sword"
  | "stump"
  | "mushroom"
  | "flowers"
  | "banner"
  | "camp";

export const DECO_KEYS: readonly DecoKey[] = [
  "rock_a",
  "rock_b",
  "rock_c",
  "bush_a",
  "bush_b",
  "skull",
  "bones",
  "sword",
  "stump",
  "mushroom",
  "flowers",
  "banner",
  "camp",
];

const INK = 0x14110f;

function drawDeco(key: DecoKey): Graphics {
  const g = new Graphics();
  const shadow = (w: number, h = w * 0.3) =>
    g.ellipse(0, 2, w, h).fill({ color: 0x000000, alpha: 0.28 });
  switch (key) {
    case "rock_a":
      shadow(22);
      g.poly([-20, 0, -16, -14, -4, -22, 12, -18, 20, -6, 16, 2])
        .fill({ color: 0x6f6a62 })
        .stroke({ color: INK, width: 2.5 });
      g.poly([-12, -12, -3, -19, 9, -15, 2, -8]).fill({ color: 0x9a948a });
      break;
    case "rock_b":
      shadow(14);
      g.poly([-12, 0, -9, -10, 2, -13, 12, -6, 10, 2])
        .fill({ color: 0x5f5b55 })
        .stroke({ color: INK, width: 2 });
      g.poly([-6, -8, 2, -11, 7, -6]).fill({ color: 0x8a857c });
      break;
    case "rock_c":
      shadow(30);
      g.poly([-30, 0, -26, -18, -10, -30, 10, -28, 26, -16, 30, 0])
        .fill({ color: 0x5a5650 })
        .stroke({ color: INK, width: 3 });
      g.poly([-18, -18, -6, -26, 8, -24, -2, -14]).fill({ color: 0x86817a });
      g.circle(14, -10, 5).fill({ color: 0x5c7a3e, alpha: 0.8 });
      break;
    case "bush_a":
      shadow(24);
      for (const [x, y, r, c] of [
        [-12, -10, 12, 0x2f5226],
        [10, -11, 13, 0x2f5226],
        [0, -20, 14, 0x3b6a2e],
        [-4, -8, 11, 0x467a34],
      ] as const) {
        g.circle(x, y, r).fill({ color: c }).stroke({ color: INK, width: 2 });
      }
      g.circle(-2, -22, 4).fill({ color: 0x74a85a, alpha: 0.8 });
      break;
    case "bush_b":
      shadow(18);
      for (const [x, y, r, c] of [
        [-8, -8, 10, 0x55602c],
        [8, -9, 10, 0x55602c],
        [0, -16, 11, 0x6b7436],
      ] as const) {
        g.circle(x, y, r).fill({ color: c }).stroke({ color: INK, width: 2 });
      }
      g.circle(4, -10, 2.2).fill({ color: 0xc0392b });
      g.circle(-5, -14, 2.2).fill({ color: 0xc0392b });
      break;
    case "skull":
      shadow(10);
      g.circle(0, -8, 8).fill({ color: 0xe8e0cc }).stroke({ color: INK, width: 2 });
      g.rect(-5, -3, 10, 5).fill({ color: 0xe8e0cc }).stroke({ color: INK, width: 1.5 });
      g.circle(-3, -9, 2.2).fill({ color: INK });
      g.circle(3, -9, 2.2).fill({ color: INK });
      break;
    case "bones":
      shadow(16);
      g.roundRect(-16, -4, 32, 4, 2).fill({ color: 0xded5bf }).stroke({ color: INK, width: 1.5 });
      g.roundRect(-4, -14, 4, 20, 2).fill({ color: 0xd6ccb4 }).stroke({ color: INK, width: 1.5 });
      g.circle(10, -8, 5).fill({ color: 0xe8e0cc }).stroke({ color: INK, width: 1.5 });
      break;
    case "sword":
      shadow(8, 3);
      g.poly([-2, 0, 2, 0, 2, -26, 0, -30, -2, -26])
        .fill({ color: 0xb8c0c8 })
        .stroke({ color: INK, width: 1.5 });
      g.rect(-7, -27, 14, 3).fill({ color: 0x8a6a3a }).stroke({ color: INK, width: 1.2 });
      g.rect(-1.5, -36, 3, 9).fill({ color: 0x5a4024 });
      break;
    case "stump":
      shadow(16);
      g.rect(-12, -14, 24, 14).fill({ color: 0x5a4028 }).stroke({ color: INK, width: 2 });
      g.ellipse(0, -14, 12, 5).fill({ color: 0xb08a5a }).stroke({ color: INK, width: 2 });
      g.ellipse(0, -14, 6, 2.5).stroke({ color: 0x7a5a36, width: 1 });
      break;
    case "mushroom":
      shadow(10);
      for (const [x, s] of [
        [-5, 1],
        [5, 0.7],
      ] as const) {
        g.rect(x - 1.5 * s, -8 * s, 3 * s, 8 * s).fill({ color: 0xeee6d0 });
        g.ellipse(x, -9 * s, 7 * s, 4.5 * s)
          .fill({ color: 0xb23a48 })
          .stroke({ color: INK, width: 1.5 });
        g.circle(x - 2 * s, -10 * s, 1.2 * s).fill({ color: 0xffffff });
      }
      break;
    case "flowers":
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4;
        const x = Math.cos(a) * (4 + i * 1.6);
        const y = Math.sin(a) * (3 + i) - 4;
        g.moveTo(x, y + 6)
          .lineTo(x, y)
          .stroke({ color: 0x3f6b2e, width: 1.4 });
        g.circle(x, y, 2.6).fill({ color: [0xf4f1de, 0xf2cc5b, 0xe07a9a][i % 3] });
      }
      break;
    case "banner":
      shadow(8, 3);
      g.rect(-1.5, -48, 3, 48).fill({ color: 0x4a3420 }).stroke({ color: INK, width: 1 });
      g.poly([1.5, -46, 22, -42, 18, -34, 22, -26, 1.5, -28])
        .fill({ color: 0x7f1d1d })
        .stroke({ color: INK, width: 1.5 });
      break;
    case "camp":
      // Two hide tents, a log ring and a cold fire pit (the fire glow is animated separately)
      g.ellipse(0, 6, 70, 22).fill({ color: 0x000000, alpha: 0.22 });
      g.poly([-62, 0, -38, -40, -14, 0])
        .fill({ color: 0x8a6a44 })
        .stroke({ color: INK, width: 2.5 });
      g.poly([-38, -40, -30, 0, -46, 0]).fill({ color: 0x5c432a });
      g.poly([18, 4, 44, -44, 70, 4]).fill({ color: 0x7a5c3a }).stroke({ color: INK, width: 2.5 });
      g.poly([44, -44, 52, 4, 36, 4]).fill({ color: 0x4e3a24 });
      g.circle(0, 10, 13).fill({ color: 0x2a221c }).stroke({ color: 0x6b6458, width: 4 });
      g.roundRect(-20, 22, 40, 7, 3).fill({ color: 0x6b4a2a }).stroke({ color: INK, width: 1.5 });
      break;
  }
  return g;
}

export function buildDecoTextures(
  renderer: Renderer,
  art: Record<string, Texture>,
): Record<DecoKey, Texture> {
  const out = {} as Record<DecoKey, Texture>;
  for (const key of DECO_KEYS) {
    const painted = art[`deco_${key}`] ?? (key === "camp" ? art.prop_camp : undefined);
    if (painted) {
      out[key] = painted;
      continue;
    }
    const g = drawDeco(key);
    out[key] = renderer.generateTexture({ target: g, resolution: 2, antialias: true });
    g.destroy();
  }
  return out;
}

/** Target on-screen heights (world px) for decorations. */
const DECO_HEIGHT: Record<DecoKey, number> = {
  rock_a: 30,
  rock_b: 18,
  rock_c: 42,
  bush_a: 40,
  bush_b: 30,
  skull: 16,
  bones: 18,
  sword: 38,
  stump: 22,
  mushroom: 14,
  flowers: 16,
  banner: 56,
  camp: 90,
};

function decoFor(b: Biome, rng: () => number): DecoKey | null {
  const roll = rng();
  switch (b) {
    case "lush":
      return roll < 0.35
        ? "bush_a"
        : roll < 0.55
          ? "flowers"
          : roll < 0.7
            ? "rock_b"
            : roll < 0.8
              ? "mushroom"
              : roll < 0.9
                ? "stump"
                : "rock_a";
    case "steppe":
      return roll < 0.3
        ? "bush_b"
        : roll < 0.55
          ? "rock_b"
          : roll < 0.7
            ? "rock_a"
            : roll < 0.8
              ? "stump"
              : roll < 0.9
                ? "bones"
                : "rock_c";
    case "ash":
      return roll < 0.25
        ? "bones"
        : roll < 0.45
          ? "sword"
          : roll < 0.65
            ? "rock_a"
            : roll < 0.8
              ? "skull"
              : roll < 0.9
                ? "banner"
                : "rock_c";
    case "scar":
      return roll < 0.4 ? "skull" : roll < 0.7 ? "bones" : "sword";
    case "court":
      return roll < 0.12 ? "rock_b" : roll < 0.2 ? "sword" : null;
    case "camp":
      return roll < 0.3 ? "bones" : null;
    default:
      return null;
  }
}

interface ChunkEntry {
  sprite: Sprite;
  decor: Container;
  lastUsed: number;
}

/**
 * Lazily baked, camera-culled terrain. Add `ground` and `decor` to the world
 * container (in that order, below units) and call `update` every frame.
 */
export class TerrainLayer {
  readonly ground = new Container();
  readonly decor = new Container();
  private chunks = new Map<string, ChunkEntry>();
  private features: Feature[] = [];
  private deco: Record<DecoKey, Texture>;
  private frame = 0;

  constructor(m: MatchState, deco: Record<DecoKey, Texture>) {
    this.deco = deco;
    for (const u of m.units) {
      if (u.bossId && u.factionId === NEUTRAL_FACTION_ID) {
        this.features.push({ kind: "scar", x: u.x, y: u.y, r: 260 + u.radius * 3 });
      }
    }
    for (const lm of m.landmarks) this.addLandmark(lm);
  }

  private addLandmark(lm: Landmark): void {
    if (lm.kind === "camp") this.features.push({ kind: "camp", x: lm.x, y: lm.y, r: 190 });
    else if (lm.kind === "ascend-shrine") {
      this.features.push({ kind: "plaza", x: lm.x, y: lm.y, r: lm.radius + 70 });
    }
  }

  /** Swap procedural decorations for painted ones (after the atlas loads). */
  setDecoTextures(deco: Record<DecoKey, Texture>): void {
    this.deco = deco;
    for (const c of this.chunks.values()) {
      c.decor.destroy({ children: true });
      c.sprite.destroy(true);
    }
    this.chunks.clear();
    this.ground.removeChildren();
    this.decor.removeChildren();
  }

  /** Make sure chunks covering the view exist; bake at most `budget` new ones. */
  update(left: number, top: number, right: number, bottom: number, budget = 2): void {
    this.frame++;
    const cx0 = Math.max(0, Math.floor(left / CHUNK));
    const cy0 = Math.max(0, Math.floor(top / CHUNK));
    const maxC = Math.ceil(WORLD_SIZE / CHUNK) - 1;
    const cx1 = Math.min(maxC, Math.floor(right / CHUNK));
    const cy1 = Math.min(maxC, Math.floor(bottom / CHUNK));

    const visible = new Set<string>();
    // Bake nearest-to-centre first
    const want: [number, number, number][] = [];
    const mx = (left + right) / 2;
    const my = (top + bottom) / 2;
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const key = `${cx},${cy}`;
        visible.add(key);
        const entry = this.chunks.get(key);
        if (entry) entry.lastUsed = this.frame;
        else {
          const d = ((cx + 0.5) * CHUNK - mx) ** 2 + ((cy + 0.5) * CHUNK - my) ** 2;
          want.push([cx, cy, d]);
        }
      }
    }
    want.sort((a, b) => a[2] - b[2]);
    for (let i = 0; i < Math.min(budget, want.length); i++) {
      const [cx, cy] = want[i];
      this.build(cx, cy);
    }

    for (const [key, c] of this.chunks) {
      const on = visible.has(key);
      c.sprite.visible = on;
      c.decor.visible = on;
    }
    if (this.chunks.size > MAX_CHUNKS) this.evict(visible);
  }

  private build(cx: number, cy: number): void {
    const canvas = bakeChunk(cx, cy, this.features);
    const sprite = new Sprite(Texture.from(canvas));
    sprite.position.set(cx * CHUNK, cy * CHUNK);
    sprite.scale.set(1 / RES);
    this.ground.addChild(sprite);

    const decor = new Container();
    const rng = chunkRng(cx, cy, 0xdec0);
    const count = 34;
    const items: Sprite[] = [];
    for (let i = 0; i < count; i++) {
      const wx = cx * CHUNK + rng() * CHUNK;
      const wy = cy * CHUNK + rng() * CHUNK;
      if (wx < 120 || wy < 120 || wx > WORLD_SIZE - 120 || wy > WORLD_SIZE - 120) continue;
      const key = decoFor(biomeAt(wx, wy, this.features), rng);
      if (!key) continue;
      const tex = this.deco[key];
      const sp = new Sprite(tex);
      sp.anchor.set(0.5, 0.88);
      const h = DECO_HEIGHT[key] * (0.8 + rng() * 0.45);
      sp.scale.set(h / Math.max(1, tex.height));
      if (rng() < 0.5) sp.scale.x *= -1;
      sp.position.set(wx, wy);
      items.push(sp);
    }
    items.sort((a, b) => a.y - b.y);
    for (const sp of items) decor.addChild(sp);
    this.decor.addChild(decor);
    this.chunks.set(`${cx},${cy}`, { sprite, decor, lastUsed: this.frame });
  }

  private evict(visible: Set<string>): void {
    const entries = [...this.chunks.entries()]
      .filter(([k]) => !visible.has(k))
      .sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    while (this.chunks.size > MAX_CHUNKS && entries.length > 0) {
      const next = entries.shift();
      if (!next) break;
      const [key, c] = next;
      this.ground.removeChild(c.sprite);
      this.decor.removeChild(c.decor);
      c.sprite.destroy(true);
      c.decor.destroy({ children: true });
      this.chunks.delete(key);
    }
  }

  destroy(): void {
    for (const c of this.chunks.values()) {
      c.sprite.destroy(true);
      c.decor.destroy({ children: true });
    }
    this.chunks.clear();
    this.ground.destroy({ children: true });
    this.decor.destroy({ children: true });
  }
}

/** Soft radial texture (cloud shadows, vignette, glows). */
export function radialTexture(size: number, inner: string, outer: string): Texture {
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  return Texture.from(cv);
}
