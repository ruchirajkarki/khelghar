#!/usr/bin/env node
/**
 * Build the home page thumbnails: public/art/<game>/thumb.webp, one small
 * picture per game made from one to three sprites of the game atlases, on a
 * transparent background (the page draws the tile behind it in theme colours).
 *
 * Usage (from the repo root, after pnpm install):
 *   node apps/web/scripts/art/thumbs.mjs            every game in PICKS
 *   node apps/web/scripts/art/thumbs.mjs baghchal   just one
 *
 * Each layer is [sprite, x, y, height, flip?]: the sprite is "<frame>" from the
 * game's own atlas or "<game>/<frame>" from another one; x and y are where its
 * centre sits and height is how tall it is, all as fractions of the thumbnail.
 * Layers are drawn in order, so the last one is in front.
 *
 * sharp comes with Next.js, so nothing extra is installed.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, "../..");
const requireFromNext = createRequire(
  createRequire(join(webRoot, "package.json")).resolve("next/package.json"),
);
const sharp = requireFromNext("sharp");

/** Thumbnail size in pixels (shown at half this size, so it stays sharp on 2x screens). */
const THUMB_W = 320;
const THUMB_H = 240;

const PICKS = {
  akshar: [
    ["tile-gold", 0.4, 0.55, 0.62],
    ["bell", 0.68, 0.44, 0.68],
  ],
  antakshari: [
    ["madal", 0.38, 0.6, 0.55],
    ["mic", 0.66, 0.46, 0.72],
  ],
  baghchal: [
    ["goat-0", 0.7, 0.6, 0.62, true],
    ["tiger-0", 0.34, 0.5, 0.8],
  ],
  carrom: [
    ["black", 0.32, 0.6, 0.42],
    ["white", 0.68, 0.6, 0.42],
    ["queen", 0.5, 0.42, 0.46],
  ],
  "chariot-pull": [
    ["puller-0", 0.72, 0.6, 0.62, true],
    ["chariot", 0.36, 0.5, 0.88],
  ],
  chiya: [
    ["kettle", 0.38, 0.5, 0.68],
    ["glass", 0.68, 0.6, 0.52],
  ],
  chungi: [
    ["kid-2", 0.42, 0.56, 0.8],
    ["ball", 0.7, 0.26, 0.3],
  ],
  "dandi-biyo": [
    ["batter-2", 0.42, 0.52, 0.84],
    ["biyo", 0.82, 0.2, 0.12],
  ],
  "draw-guess": [
    ["easel", 0.4, 0.5, 0.84],
    ["pot-red", 0.7, 0.72, 0.36],
  ],
  everest: [
    ["flag", 0.68, 0.38, 0.6],
    ["climber-1", 0.4, 0.54, 0.84],
  ],
  holi: [
    ["splat-pink", 0.66, 0.4, 0.62],
    ["kid-throw", 0.4, 0.54, 0.84],
  ],
  "khukuri-kingdoms": [
    ["fort", 0.42, 0.44, 0.66],
    ["swordsman-0", 0.72, 0.62, 0.66],
  ],
  "lakhe-chase": [
    ["kid-0", 0.72, 0.58, 0.68],
    ["lakhe-0", 0.36, 0.52, 0.84],
  ],
  "langur-burja": [
    ["flag", 0.36, 0.58, 0.5],
    ["crown", 0.62, 0.46, 0.56],
  ],
  lukamari: [
    ["basket", 0.68, 0.64, 0.46],
    ["boy-peek", 0.38, 0.52, 0.8],
  ],
  "map-pin": [
    ["mountains", 0.46, 0.58, 0.6],
    ["pin", 0.66, 0.36, 0.56],
  ],
  "mask-dance": [["mask-red", 0.5, 0.5, 0.86]],
  // Ludo has no atlas of its own: Mokshapat's pawns and die.
  ludo: [
    ["mokshapat/die", 0.7, 0.62, 0.42],
    ["mokshapat/pawn-red", 0.28, 0.56, 0.6],
    ["mokshapat/pawn-green", 0.47, 0.5, 0.66],
    ["mokshapat/pawn-blue", 0.38, 0.66, 0.5],
  ],
  mokshapat: [
    ["ladder-m", 0.4, 0.5, 0.76],
    ["snake-s", 0.62, 0.52, 0.7],
  ],
  "momo-shop": [
    ["steamer", 0.38, 0.48, 0.72],
    ["plate", 0.68, 0.66, 0.42],
  ],
  paragliding: [
    ["cloud-a", 0.3, 0.76, 0.28],
    ["wing-0", 0.56, 0.24, 0.36],
    ["pilot-0", 0.56, 0.6, 0.5],
  ],
  ping: [
    ["kite-a", 0.74, 0.32, 0.4],
    ["child-2", 0.42, 0.52, 0.86],
  ],
  pottery: [
    ["wheel-3", 0.4, 0.56, 0.66],
    ["pot-a", 0.7, 0.48, 0.58],
  ],
  quiz: [
    ["pagoda", 0.38, 0.5, 0.78],
    ["time", 0.68, 0.56, 0.58],
  ],
  rafting: [["raft", 0.5, 0.5, 0.86]],
  rmcs: [
    ["chor", 0.64, 0.52, 0.66],
    ["raja", 0.38, 0.5, 0.7],
  ],
  safari: [
    ["grass-m", 0.72, 0.66, 0.5],
    ["rhino-0", 0.44, 0.56, 0.62],
  ],
  "teahouse-trail": [
    ["lodge-2", 0.4, 0.46, 0.64],
    ["yak", 0.68, 0.64, 0.5],
  ],
  "tihar-lights": [
    ["garland", 0.38, 0.44, 0.7],
    ["diyo", 0.64, 0.6, 0.6],
  ],
  // Yatra's own atlas holds only building textures, so it borrows a village.
  yatra: [
    ["khukuri-kingdoms/terraces", 0.62, 0.62, 0.5],
    ["khukuri-kingdoms/house", 0.4, 0.46, 0.66],
  ],
};

const atlases = new Map();
function atlas(game) {
  if (!atlases.has(game)) {
    const dir = join(webRoot, "public/art", game);
    atlases.set(game, {
      json: JSON.parse(readFileSync(join(dir, "atlas.json"), "utf8")),
      image: join(dir, "atlas.webp"),
    });
  }
  return atlases.get(game);
}

async function layer(game, [ref, x, y, h, flip], W, H) {
  const [g, name] = ref.includes("/") ? ref.split("/") : [game, ref];
  const a = atlas(g);
  const f = a.json.frames[name]?.frame;
  if (!f) throw new Error(`${game}: no frame "${name}" in ${g}`);
  const height = Math.round(H * h);
  const width = Math.round((f.w / f.h) * height);
  let img = sharp(a.image)
    .extract({ left: f.x, top: f.y, width: f.w, height: f.h })
    .resize(width, height);
  if (flip) img = img.flop();
  const input = await img.png().toBuffer();
  // Clip to the thumbnail: sharp refuses layers that stick out.
  const left = Math.round(W * x - width / 2);
  const top = Math.round(H * y - height / 2);
  const cl = Math.max(0, -left);
  const ct = Math.max(0, -top);
  const cw = Math.min(width - cl, W - Math.max(0, left));
  const ch = Math.min(height - ct, H - Math.max(0, top));
  const clipped = await sharp(input)
    .extract({ left: cl, top: ct, width: cw, height: ch })
    .toBuffer();
  return { input: clipped, left: Math.max(0, left), top: Math.max(0, top) };
}

/**
 * The home page hero: game pieces standing on one shelf, every one from a
 * different game. [sprite, x, height]: x is the centre, and every bottom sits
 * on the shelf line (the page draws the shelf itself in theme colours).
 */
const SHELF = {
  file: "home-shelf.webp",
  // Shown at half size. The sprites are cut from 1024 px sheets, so keep each
  // one near its own size here (the Baghchal tiger is only 100 px tall).
  width: 1120,
  height: 440,
  floor: 0.97,
  items: [
    ["langur-burja/crown", 0.09, 0.42],
    ["baghchal/tiger-0", 0.29, 0.6],
    ["pottery/pot-a", 0.5, 0.5],
    ["antakshari/madal", 0.71, 0.38],
    ["tihar-lights/diyo", 0.91, 0.28],
  ],
  /** Hung on the wall above the shelf: [sprite, x, y, height] like the thumbnails. */
  wall: [["mask-dance/mask-red", 0.72, 0.3, 0.54]],
};

async function shelf() {
  const { width: W, height: H, floor } = SHELF;
  const parts = [];
  for (const [ref, x, h] of SHELF.items) {
    parts.push(await layer("home", [ref, x, floor - h / 2, h], W, H));
  }
  for (const l of SHELF.wall) parts.unshift(await layer("home", l, W, H));
  const out = join(webRoot, "public/art", SHELF.file);
  await sharp({ create: { width: W, height: H, channels: 4, background: "#0000" } })
    .composite(parts)
    .webp({ quality: 84, alphaQuality: 90 })
    .toFile(out);
  console.log("wrote", out.replace(`${webRoot}/`, ""));
}

const only = process.argv.slice(2);
if (!only.length || only.includes("shelf")) await shelf();
for (const [game, layers] of Object.entries(PICKS)) {
  if (only.length && !only.includes(game)) continue;
  const parts = [];
  for (const l of layers) parts.push(await layer(game, l, THUMB_W, THUMB_H));
  const out = join(webRoot, "public/art", game, "thumb.webp");
  await sharp({ create: { width: THUMB_W, height: THUMB_H, channels: 4, background: "#0000" } })
    .composite(parts)
    .webp({ quality: 82, alphaQuality: 90 })
    .toFile(out);
  console.log("wrote", out.replace(`${webRoot}/`, ""));
}
