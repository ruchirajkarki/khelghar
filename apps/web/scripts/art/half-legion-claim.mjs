#!/usr/bin/env node
/**
 * Make half-size copies of the Legion Claim atlases for phones and tablets
 * (a quarter of the graphics memory, a third of the download) and list them in
 * `manifest.json` as `atlasesHalf`. Run it after `pack-legion-claim.mjs`.
 *
 * Every frame is resized on its own so neighbours never bleed into each other.
 * `meta.scale` is 0.5, so PixiJS reports the same texture sizes for both sets
 * and the game code doesn't care which one it got.
 *
 * Usage (from the repo root): node apps/web/scripts/art/half-legion-claim.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, join, resolve } from "node:path";

const ROOT = resolve(process.cwd());
const DIR = join(ROOT, "apps/web/public/art/legion-claim");
const webReq = createRequire(join(ROOT, "apps/web/package.json"));
const sharp = createRequire(webReq.resolve("next/package.json"))("sharp");

const manifestPath = join(DIR, "manifest.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const half = (n) => Math.floor(n / 2);

manifest.atlasesHalf = [];
for (const url of manifest.atlases) {
  const name = basename(url, ".json");
  const atlas = JSON.parse(readFileSync(join(DIR, `${name}.json`), "utf8"));
  const image = sharp(join(DIR, atlas.meta.image));
  const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const raw = { raw: { width: info.width, height: info.height, channels: 4 } };

  const frames = {};
  const layers = [];
  for (const [key, { frame }] of Object.entries(atlas.frames)) {
    const w = half(frame.w);
    const h = half(frame.h);
    const input = await sharp(data, raw)
      .extract({ left: frame.x, top: frame.y, width: frame.w, height: frame.h })
      .resize(w, h, { fit: "fill", kernel: "lanczos3" })
      .png()
      .toBuffer();
    layers.push({ input, left: half(frame.x), top: half(frame.y) });
    frames[key] = {
      frame: { x: half(frame.x), y: half(frame.y), w, h },
      sourceSize: { w, h },
      spriteSourceSize: { x: 0, y: 0, w, h },
    };
  }

  const size = { w: half(info.width), h: half(info.height) };
  const out = `${name}-half`;
  await sharp({
    create: {
      width: size.w,
      height: size.h,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(layers)
    .webp({ quality: 88 })
    .toFile(join(DIR, `${out}.webp`));
  const json = {
    ...atlas,
    frames,
    meta: { ...atlas.meta, image: `${out}.webp`, size, scale: 0.5 },
  };
  writeFileSync(join(DIR, `${out}.json`), JSON.stringify(json));
  manifest.atlasesHalf.push(url.replace(`${name}.json`, `${out}.json`));
  console.log(`  -> ${out}.webp (${size.w}x${size.h}, ${layers.length} frames)`);
}
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
