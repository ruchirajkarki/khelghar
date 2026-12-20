#!/usr/bin/env node
import { mkdirSync, writeFileSync } from "node:fs";
/**
 * Cut a Gemini sprite sheet (items on flat magenta #FF00FF) into separate
 * sprites with transparent backgrounds, and pack them into one atlas per
 * game: public/art/<game>/atlas.webp + atlas.json (PixiJS spritesheet).
 *
 * Usage (from the repo root, after pnpm install):
 *   node apps/web/scripts/art/pack-sheet.mjs <game> <sheet.png> --list
 *       Finds the items and writes <sheet>-items.png with a number on each,
 *       so you can see which number is which.
 *   node apps/web/scripts/art/pack-sheet.mjs <game> <sheet.png> board tiger goat ring dust
 *       Names the items in reading order (left to right, top to bottom).
 *       Use "-" to skip an item. "walk*4" names the next 4 items walk-0..walk-3
 *       and lists them as the animation "walk".
 *   Options: --max 512 (longest side of a sprite in the atlas), --out <dir>,
 *   --gap N (how close, in 2px cells, two pieces must be to count as one item;
 *   0 keeps touching-only pieces together, default scales with the sheet).
 *   Frames of one animation share one scale so poses don't jump in size.
 *
 * Then list the game in ART_ATLASES (apps/web/src/lib/art/images.ts) and add
 * a line to apps/web/src/lib/credits.ts. Several sheets for one game can be
 * packed together: pass them all, separated by "+", e.g.
 *   ... <game> a.png board tiger + b.png goat
 *
 * sharp comes with Next.js, so nothing extra is installed.
 */
import { createRequire } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, "../..");
const requireFromNext = createRequire(
  createRequire(join(webRoot, "package.json")).resolve("next/package.json"),
);
const sharp = requireFromNext("sharp");

// ---------- arguments ----------
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  if (i < 0) return def;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const listOnly = args.includes("--list");
if (listOnly) args.splice(args.indexOf("--list"), 1);
const maxSide = Number(opt("--max", "512"));
const gapOpt = opt("--gap", "");
const game = args.shift();
if (!game || !args.length) {
  console.error("Usage: pack-sheet.mjs <game> <sheet.png> [--list | names...]");
  process.exit(1);
}
const outDir = resolve(opt("--out", join(webRoot, "public/art", game)));
const groups = [];
for (const a of args) {
  if (a === "+") continue;
  if (/\.(png|jpe?g|webp)$/i.test(a)) groups.push({ file: a, names: [] });
  else groups.at(-1)?.names.push(a);
}

// ---------- cutting ----------
/** How far a pixel is from magenta (0 = exactly magenta). */
const keyDist = (r, g, b) => Math.hypot(255 - r, g, 255 - b);

async function cut(file) {
  const { data, info } = await sharp(file)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info;
  const px = new Uint8ClampedArray(data);
  // Key out magenta; soften the edge and take the pink cast out of it.
  for (let i = 0; i < W * H; i++) {
    const o = i * 4;
    const d = keyDist(px[o], px[o + 1], px[o + 2]);
    if (d < 90) px[o + 3] = 0;
    else if (d < 160) {
      const k = (d - 90) / 70;
      px[o + 3] = Math.round(px[o + 3] * k);
      // Despill: pull red and blue down towards green.
      const g = px[o + 1];
      px[o] = Math.round(g + (px[o] - g) * k);
      px[o + 2] = Math.round(g + (px[o + 2] - g) * k);
    }
  }
  // Edge band: pixels within a few px of the keyed background still carry the
  // magenta the picture was drawn on (outlines, strings). Pull it out there only,
  // so pink and purple inside an item stay as drawn.
  {
    let band = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) band[i] = px[i * 4 + 3] === 0 ? 1 : 0;
    for (let pass = 0; pass < 4; pass++) {
      const next = band.slice();
      for (let y = 1; y < H - 1; y++)
        for (let x = 1; x < W - 1; x++) {
          const i = y * W + x;
          if (band[i]) continue;
          if (band[i - 1] || band[i + 1] || band[i - W] || band[i + W]) next[i] = 1;
        }
      band = next;
    }
    for (let i = 0; i < W * H; i++) {
      const o = i * 4;
      if (!band[i] || px[o + 3] === 0) continue;
      const m = Math.min(px[o], px[o + 2]) - px[o + 1];
      if (m <= 0) continue;
      px[o] -= m;
      px[o + 2] -= m;
      // Strongly magenta edge pixels are mostly background: fade them.
      if (m > 60) px[o + 3] = Math.round(px[o + 3] * Math.max(0, 1 - (m - 60) / 80));
    }
  }
  // Connected items (8-neighbours), on a 2x2 grid for speed.
  const S = 2,
    gw = Math.ceil(W / S),
    gh = Math.ceil(H / S);
  const solid = new Uint8Array(gw * gh);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (px[(y * W + x) * 4 + 3] > 40) solid[((y / S) | 0) * gw + ((x / S) | 0)] = 1;
  // Join pieces whose pixels nearly touch (a kite and its string) by growing the
  // mask a little before labelling; items further apart stay separate.
  const gap = gapOpt !== "" ? Number(gapOpt) : Math.max(2, Math.round(Math.min(gw, gh) / 220));
  const grown = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y++)
    for (let x = 0; x < gw; x++) {
      if (!solid[y * gw + x]) continue;
      for (let dy = -gap; dy <= gap; dy++)
        for (let dx = -gap; dx <= gap; dx++) {
          const nx = x + dx,
            ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < gw && ny < gh) grown[ny * gw + nx] = 1;
        }
    }
  const seen = new Int32Array(gw * gh).fill(-1);
  let boxes = [];
  for (let i = 0; i < gw * gh; i++) {
    if (!grown[i] || seen[i] >= 0) continue;
    const id = boxes.length;
    const box = { x0: gw, y0: gh, x1: 0, y1: 0, n: 0 };
    const stack = [i];
    seen[i] = id;
    while (stack.length) {
      const j = stack.pop();
      const x = j % gw,
        y = (j / gw) | 0;
      if (solid[j]) {
        box.n++;
        if (x < box.x0) box.x0 = x;
        if (y < box.y0) box.y0 = y;
        if (x > box.x1) box.x1 = x;
        if (y > box.y1) box.y1 = y;
      }
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx,
            ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
          const k = ny * gw + nx;
          if (grown[k] && seen[k] < 0) {
            seen[k] = id;
            stack.push(k);
          }
        }
    }
    boxes.push(box);
  }
  // Drop specks.
  const minArea = (gw * gh) / 3000;
  boxes.forEach((b, id) => (b.id = id));
  boxes = boxes.filter((b) => b.n >= minArea);
  // Reading order: rows by centre height (an item joins a row when its centre is
  // within half an item's height of the row's first centre), then left to right.
  const cy = (b) => (b.y0 + b.y1) / 2;
  const hh = (b) => b.y1 - b.y0;
  boxes.sort((a, b) => cy(a) - cy(b));
  const rows = [];
  for (const b of boxes) {
    const row = rows.at(-1);
    if (row && cy(b) - cy(row.first) <= 0.5 * Math.min(hh(row.first), hh(b))) row.items.push(b);
    else rows.push({ first: b, items: [b] });
  }
  const ordered = rows.flatMap((r) => r.items.sort((a, b) => a.x0 - b.x0));
  const keyed = await sharp(Buffer.from(px.buffer), { raw: { width: W, height: H, channels: 4 } })
    .png()
    .toBuffer();
  // Faint edge pixels sit in unlabelled cells; keep them when a cell next door is the item's.
  const nearOwn = (X, Y, id) => {
    const cx = (X / S) | 0,
      cy2 = (Y / S) | 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx,
          ny = cy2 + dy;
        if (nx >= 0 && ny >= 0 && nx < gw && ny < gh && seen[ny * gw + nx] === id) return true;
      }
    return false;
  };
  return {
    W,
    H,
    keyed,
    items: ordered.map((b) => {
      const x = Math.max(0, b.x0 * S - 2),
        y = Math.max(0, b.y0 * S - 2);
      return {
        id: b.id,
        x,
        y,
        w: Math.min(W, (b.x1 + 1) * S + 2) - x,
        h: Math.min(H, (b.y1 + 1) * S + 2) - y,
      };
    }),
    /** The item's own pixels only, so a neighbour inside its box is left out. */
    async crop(it) {
      const out = new Uint8ClampedArray(it.w * it.h * 4);
      for (let yy = 0; yy < it.h; yy++)
        for (let xx = 0; xx < it.w; xx++) {
          const X = it.x + xx,
            Y = it.y + yy,
            o = (Y * W + X) * 4,
            d = (yy * it.w + xx) * 4;
          const lab = seen[((Y / S) | 0) * gw + ((X / S) | 0)];
          if (lab !== it.id && lab >= 0) continue;
          if (lab < 0 && !nearOwn(X, Y, it.id)) continue;
          out[d] = px[o];
          out[d + 1] = px[o + 1];
          out[d + 2] = px[o + 2];
          out[d + 3] = px[o + 3];
        }
      return sharp(Buffer.from(out.buffer), { raw: { width: it.w, height: it.h, channels: 4 } });
    },
  };
}

// ---------- main ----------
const sprites = [];
const animations = {};
for (const gr of groups) {
  const sheet = await cut(gr.file);
  console.log(`${basename(gr.file)}: ${sheet.items.length} items`);
  if (listOnly) {
    const labels = sheet.items
      .map(
        (it, i) =>
          `<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" fill="none" stroke="#0a0" stroke-width="3"/><text x="${it.x + 6}" y="${it.y + 34}" font-size="32" font-family="sans-serif" font-weight="700" fill="#000" stroke="#fff" stroke-width="5" paint-order="stroke">${i + 1}</text>`,
      )
      .join("");
    const out = gr.file.replace(/\.[^.]+$/, "-items.png");
    await sharp({
      create: {
        width: sheet.W,
        height: sheet.H,
        channels: 4,
        background: { r: 230, g: 230, b: 230, alpha: 1 },
      },
    })
      .composite([
        { input: sheet.keyed },
        {
          input: Buffer.from(
            `<svg xmlns="http://www.w3.org/2000/svg" width="${sheet.W}" height="${sheet.H}">${labels}</svg>`,
          ),
        },
      ])
      .png()
      .toFile(out);
    console.log(`  wrote ${out}`);
    continue;
  }
  let k = 0;
  for (const nm of gr.names) {
    const m = nm.match(/^(.+)\*(\d+)$/);
    const names = m ? Array.from({ length: Number(m[2]) }, (_, i) => `${m[1]}-${i}`) : [nm];
    if (m) animations[m[1]] = names;
    const its = names.map((n) => {
      const it = sheet.items[k++];
      if (!it) {
        console.error(`Not enough items in ${gr.file} for "${n}"`);
        process.exit(1);
      }
      return it;
    });
    if (nm === "-") continue;
    const scale = Math.min(1, maxSide / Math.max(...its.map((it) => Math.max(it.w, it.h))));
    for (let i = 0; i < names.length; i++) {
      const it = its[i];
      const w = Math.max(1, Math.round(it.w * scale)),
        h = Math.max(1, Math.round(it.h * scale));
      const buf = await (await sheet.crop(it)).resize(w, h).png().toBuffer();
      sprites.push({ name: names[i], w, h, buf });
    }
  }
}
if (listOnly) process.exit(0);

// Shelf packing, tallest first, into a power-of-two-ish width.
const pad = 2;
sprites.sort((a, b) => b.h - a.h);
const area = sprites.reduce((s, p) => s + (p.w + pad) * (p.h + pad), 0);
let AW = 256;
while (AW * AW < area * 1.3 || AW < Math.max(...sprites.map((p) => p.w + pad * 2))) AW *= 2;
let x = pad,
  y = pad,
  rowH = 0;
for (const p of sprites) {
  if (x + p.w + pad > AW) {
    x = pad;
    y += rowH + pad;
    rowH = 0;
  }
  p.x = x;
  p.y = y;
  x += p.w + pad;
  rowH = Math.max(rowH, p.h);
}
const AH = y + rowH + pad;
mkdirSync(outDir, { recursive: true });
await sharp({
  create: { width: AW, height: AH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
})
  .composite(sprites.map((p) => ({ input: p.buf, left: p.x, top: p.y })))
  .webp({ quality: 88, alphaQuality: 100 })
  .toFile(join(outDir, "atlas.webp"));
const frames = {};
for (const p of sprites) {
  frames[p.name] = {
    frame: { x: p.x, y: p.y, w: p.w, h: p.h },
    rotated: false,
    trimmed: false,
    spriteSourceSize: { x: 0, y: 0, w: p.w, h: p.h },
    sourceSize: { w: p.w, h: p.h },
  };
}
writeFileSync(
  join(outDir, "atlas.json"),
  `${JSON.stringify({ frames, animations, meta: { image: "atlas.webp", format: "RGBA8888", size: { w: AW, h: AH }, scale: "1" } }, null, 1)}\n`,
);
console.log(`Packed ${sprites.length} sprites into ${join(outDir, "atlas.webp")} (${AW}x${AH}).`);
console.log(
  `Next: add "${game}": "/art/${game}/atlas.json" to ART_ATLASES and a line to lib/credits.ts.`,
);
