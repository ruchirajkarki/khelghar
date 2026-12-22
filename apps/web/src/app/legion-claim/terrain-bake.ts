/**
 * Paints the Legion Claim ground. No PixiJS and no DOM in here, so the same
 * code runs in `terrain-worker.ts` (normally) and on the page (old browsers
 * without OffscreenCanvas).
 *
 * The 9600x9600 world is split into 1024 px chunks, each painted into a
 * half-resolution canvas:
 *   1. a smooth biome field sampled every 16 world px and upscaled bilinearly
 *      (lush grass -> dry steppe -> ash ring -> cobbled Courtyard, plus roads,
 *      boss scars, trampled camps and shrine plazas),
 *   2. hand-drawn detail strokes (grass blades, flowers, pebbles, cracks,
 *      cobblestones, the Courtyard wall),
 *   3. a grain overlay.
 */
import { COURTYARD_RADIUS, WORLD_SIZE } from "@khelghar/legion-claim";

export const CHUNK = 1024;
const RES = 0.5; // canvas px per world px
const CANVAS = CHUNK * RES;
const SAMPLE = 16; // biome field spacing in world px
const SAMPLES = CHUNK / SAMPLE + 1;
/** Size of the blurry whole-world picture shown under chunks still being painted. */
const OVERVIEW = 200;
const C = WORLD_SIZE / 2;
const ROAD_COUNT = 8;
const RING_ROAD_R = WORLD_SIZE * 0.31;
const COURT_R = COURTYARD_RADIUS / C; // ~0.41 of the half-width

export type Canvas = OffscreenCanvas | HTMLCanvasElement;
type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function makeCanvas(size: number): [Canvas, Ctx | null] {
  if (typeof document === "undefined") {
    const cv = new OffscreenCanvas(size, size);
    return [cv, cv.getContext("2d")];
  }
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  return [cv, cv.getContext("2d")];
}

type Rgb = [number, number, number];
type Biome = "court" | "ash" | "steppe" | "lush" | "road" | "camp" | "scar" | "plaza";

export interface Feature {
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

function groundColor(x: number, y: number, features: readonly Feature[]): Rgb {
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

let grainCanvas: Canvas | null = null;
function grain(): Canvas {
  if (grainCanvas) return grainCanvas;
  const [cv, ctx] = makeCanvas(128);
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

/** Only the camps, scars and plazas that touch this chunk. */
function featuresNear(x0: number, y0: number, features: readonly Feature[]): Feature[] {
  return features.filter(
    (f) =>
      f.x + f.r > x0 - SAMPLE &&
      f.x - f.r < x0 + CHUNK + SAMPLE &&
      f.y + f.r > y0 - SAMPLE &&
      f.y - f.r < y0 + CHUNK + SAMPLE,
  );
}

function rgbCss(c: Rgb, mul = 1, a = 1): string {
  return `rgba(${Math.round(c[0] * mul)},${Math.round(c[1] * mul)},${Math.round(c[2] * mul)},${a})`;
}

// ---------- chunk baking ----------
function paintChunk(cx: number, cy: number, features: readonly Feature[]): Canvas {
  const x0 = cx * CHUNK;
  const y0 = cy * CHUNK;
  const local = featuresNear(x0, y0, features);

  // 1. Smooth biome field
  const [field, fctx] = makeCanvas(SAMPLES);
  const [cv, ctx] = makeCanvas(CANVAS);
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

// ---------- decorations ----------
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

export interface DecoItem {
  key: DecoKey;
  x: number;
  y: number;
  height: number;
  flip: boolean;
}

/** Where the loose rocks, bushes and bones of a chunk go, back to front. */
function placeDeco(cx: number, cy: number, features: readonly Feature[]): DecoItem[] {
  const local = featuresNear(cx * CHUNK, cy * CHUNK, features);
  const rng = chunkRng(cx, cy, 0xdec0);
  const items: DecoItem[] = [];
  for (let i = 0; i < 34; i++) {
    const x = cx * CHUNK + rng() * CHUNK;
    const y = cy * CHUNK + rng() * CHUNK;
    if (x < 120 || y < 120 || x > WORLD_SIZE - 120 || y > WORLD_SIZE - 120) continue;
    const key = decoFor(biomeAt(x, y, local), rng);
    if (!key) continue;
    items.push({ key, x, y, height: DECO_HEIGHT[key] * (0.8 + rng() * 0.45), flip: rng() < 0.5 });
  }
  return items.sort((a, b) => a.y - b.y);
}

export function bakeChunk(
  cx: number,
  cy: number,
  features: readonly Feature[],
): { canvas: Canvas; deco: DecoItem[] } {
  return { canvas: paintChunk(cx, cy, features), deco: placeDeco(cx, cy, features) };
}

/** The whole world as one small, blurry picture. */
export function bakeOverview(features: readonly Feature[]): Canvas {
  const [cv, ctx] = makeCanvas(OVERVIEW);
  if (!ctx) return cv;
  const img = ctx.createImageData(OVERVIEW, OVERVIEW);
  const step = WORLD_SIZE / OVERVIEW;
  for (let j = 0; j < OVERVIEW; j++) {
    for (let i = 0; i < OVERVIEW; i++) {
      const c = groundColor((i + 0.5) * step, (j + 0.5) * step, features);
      const o = (j * OVERVIEW + i) * 4;
      img.data[o] = c[0];
      img.data[o + 1] = c[1];
      img.data[o + 2] = c[2];
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

// ---------- worker messages ----------
export type BakeRequest =
  | { type: "init"; features: Feature[] }
  | { type: "overview" }
  | { type: "chunk"; cx: number; cy: number };
export type BakeReply =
  | { type: "overview"; image: ImageBitmap }
  | { type: "chunk"; cx: number; cy: number; image: ImageBitmap; deco: DecoItem[] };
