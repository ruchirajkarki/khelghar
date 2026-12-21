#!/usr/bin/env node
/**
 * Pack Legion Claim's 25 animated sprite sheets from `art-src/gemini/legion-claim/`
 * into 3 mobile-safe (<= 4096px) PixiJS spritesheet atlases in `apps/web/public/art/legion-claim/`:
 *   - atlas-units-low.webp/.json  (Lv 1-16 + Commanders)
 *   - atlas-units-high.webp/.json (Lv 17-30)
 *   - atlas-world.webp/.json      (Bosses 1-5 + Landmarks + Animated VFX)
 * Plus `manifest.json` and a real-art home thumbnail `thumb.webp` (320x240).
 *
 * Usage (from repo root):
 *   node apps/web/scripts/art/pack-legion-claim.mjs
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const ROOT = resolve(process.cwd());
const SRC_DIR = join(ROOT, "art-src/gemini/legion-claim");
const OUT_DIR = join(ROOT, "apps/web/public/art/legion-claim");

const webReq = createRequire(join(ROOT, "apps/web/package.json"));
const nextReq = createRequire(webReq.resolve("next/package.json"));
const sharp = nextReq("sharp");

function unitPairNames(a, b) {
  const pa = `lv${String(a).padStart(2, "0")}`;
  const pb = `lv${String(b).padStart(2, "0")}`;
  return [
    `${pa}_walk_0`,
    `${pa}_walk_1`,
    `${pa}_walk_2`,
    `${pa}_walk_3`,
    `${pa}_attack_0`,
    `${pa}_attack_1`,
    `${pa}_attack_2`,
    `${pa}_kneel`,
    `${pb}_walk_0`,
    `${pb}_walk_1`,
    `${pb}_walk_2`,
    `${pb}_walk_3`,
    `${pb}_attack_0`,
    `${pb}_attack_1`,
    `${pb}_attack_2`,
    `${pb}_kneel`,
  ];
}

function bossNames(n) {
  const p = `boss0${n}`;
  return [
    `${p}_walk_0`,
    `${p}_walk_1`,
    `${p}_walk_2`,
    `${p}_walk_3`,
    `${p}_attack_0`,
    `${p}_attack_1`,
    `${p}_attack_2`,
    `${p}_attack_3`,
    `${p}_idle_0`,
    `${p}_idle_1`,
    `${p}_fall_0`,
    `${p}_fall_1`,
  ];
}

const SHEETS = [
  ...Array.from({ length: 15 }, (_, i) => {
    const n = i + 1;
    const pad2 = String(n).padStart(2, "0");
    return {
      bases: [`sheet-units-${pad2}`, `sheet-units-0${n}`],
      atlas: n <= 8 ? "atlas-units-low" : "atlas-units-high",
      rows: 4,
      cols: 4,
      maxFramePx: n <= 8 ? 196 : 228,
      names: unitPairNames(i * 2 + 1, i * 2 + 2),
    };
  }),
  {
    bases: ["sheet-cmd-01"],
    atlas: "atlas-units-low",
    rows: 3,
    cols: 4,
    maxFramePx: 224,
    names: [
      "cmd01_walk_0",
      "cmd01_walk_1",
      "cmd01_walk_2",
      "cmd01_walk_3",
      "cmd01_attack_0",
      "cmd01_attack_1",
      "cmd01_attack_2",
      "cmd01_surge",
      "cmd01_idle_0",
      "cmd01_idle_1",
      "cmd01_fall_0",
      "cmd01_fall_1",
    ],
  },
  {
    bases: ["sheet-cmd-02"],
    atlas: "atlas-units-low",
    rows: 4,
    cols: 4,
    maxFramePx: 224,
    names: [
      "cmd02_walk_0",
      "cmd02_walk_1",
      "cmd02_walk_2",
      "cmd02_walk_3",
      "cmd02_attack_0",
      "cmd02_attack_1",
      "cmd02_attack_2",
      "cmd02_surge",
      "cmd03_walk_0",
      "cmd03_walk_1",
      "cmd03_walk_2",
      "cmd03_walk_3",
      "cmd03_attack_0",
      "cmd03_attack_1",
      "cmd03_attack_2",
      "cmd03_surge",
    ],
  },
  {
    bases: ["sheet-cmd-03"],
    atlas: "atlas-units-low",
    rows: 4,
    cols: 4,
    maxFramePx: 224,
    names: [
      "cmd04_walk_0",
      "cmd04_walk_1",
      "cmd04_walk_2",
      "cmd04_walk_3",
      "cmd04_attack_0",
      "cmd04_attack_1",
      "cmd04_attack_2",
      "cmd04_surge",
      "cmd05_walk_0",
      "cmd05_walk_1",
      "cmd05_walk_2",
      "cmd05_walk_3",
      "cmd05_attack_0",
      "cmd05_attack_1",
      "cmd05_attack_2",
      "cmd05_surge",
    ],
  },
  ...Array.from({ length: 5 }, (_, i) => ({
    bases: [`sheet-boss-0${i + 1}`],
    atlas: "atlas-world",
    rows: 3,
    cols: 4,
    maxFramePx: 260,
    names: bossNames(i + 1),
  })),
  {
    bases: ["sheet-landmarks"],
    atlas: "atlas-world",
    rows: 2,
    cols: 4,
    maxFramePx: 280,
    names: [
      "prop_01",
      "prop_01_used",
      "prop_02",
      "prop_03",
      "prop_04",
      "prop_05",
      "prop_banner",
      "prop_rune",
    ],
  },
  {
    bases: ["sheet-vfx"],
    atlas: "atlas-world",
    rows: 4,
    cols: 4,
    maxFramePx: 196,
    names: [
      "vfx_convert_0",
      "vfx_convert_1",
      "vfx_convert_2",
      "vfx_convert_3",
      "vfx_cleave_0",
      "vfx_cleave_1",
      "vfx_cleave_2",
      "vfx_cleave_3",
      "vfx_merge_0",
      "vfx_merge_1",
      "vfx_merge_2",
      "vfx_merge_3",
      "vfx_crown",
      "vfx_skull",
      "vfx_surge",
      "vfx_lightning",
    ],
  },
  // Optional painted terrain props (see docs/legion-claim-terrain-prompts.md).
  // Missing sheets are skipped; the game draws procedural props instead.
  {
    bases: ["sheet-terrain-props"],
    atlas: "atlas-terrain",
    rows: 3,
    cols: 4,
    maxFramePx: 200,
    names: [
      "deco_rock_a",
      "deco_rock_b",
      "deco_rock_c",
      "deco_mushroom",
      "deco_bush_a",
      "deco_bush_b",
      "deco_flowers",
      "deco_stump",
      "deco_skull",
      "deco_bones",
      "deco_sword",
      "deco_banner",
    ],
  },
  {
    bases: ["sheet-camp"],
    atlas: "atlas-terrain",
    rows: 1,
    cols: 1,
    maxFramePx: 320,
    names: ["prop_camp"],
  },
];

function findSourceFile(bases) {
  for (const base of bases) {
    for (const ext of [".png", ".webp", ".jpg", ".jpeg"]) {
      const p = join(SRC_DIR, `${base}${ext}`);
      if (existsSync(p)) return p;
    }
  }
  return null;
}

function isMagentaPixel(r, g, b) {
  return Math.min(r, b) - g > 75 && r > 140 && b > 140;
}

/**
 * Find clean split lines near uniform grid divisions by picking the lowest-foreground
 * row/column within +/- 6% of each expected cut. Prevents clipping extended swords/wings.
 */
function findGridCuts(raw, w, h, rows, cols) {
  const rowCounts = new Int32Array(h);
  const colCounts = new Int32Array(w);
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const idx = (y * w + x) * 4;
      if (!isMagentaPixel(raw[idx], raw[idx + 1], raw[idx + 2])) {
        rowCounts[y]++;
        colCounts[x]++;
      }
    }
  }

  const yCuts = [0];
  const ySearch = Math.max(8, Math.floor((h / rows) * 0.08));
  for (let r = 1; r < rows; r++) {
    const target = Math.round((r * h) / rows);
    let bestY = target;
    let bestScore = Number.POSITIVE_INFINITY;
    for (let y = Math.max(1, target - ySearch); y <= Math.min(h - 1, target + ySearch); y++) {
      const score = rowCounts[y & ~1] * 10 + Math.abs(y - target) * 0.1;
      if (score < bestScore) {
        bestScore = score;
        bestY = y;
      }
    }
    yCuts.push(bestY);
  }
  yCuts.push(h);

  const xCuts = [0];
  const xSearch = Math.max(8, Math.floor((w / cols) * 0.08));
  for (let c = 1; c < cols; c++) {
    const target = Math.round((c * w) / cols);
    let bestX = target;
    let bestScore = Number.POSITIVE_INFINITY;
    for (let x = Math.max(1, target - xSearch); x <= Math.min(w - 1, target + xSearch); x++) {
      const score = colCounts[x & ~1] * 10 + Math.abs(x - target) * 0.1;
      if (score < bestScore) {
        bestScore = score;
        bestX = x;
      }
    }
    xCuts.push(bestX);
  }
  xCuts.push(w);

  return { xCuts, yCuts };
}

/**
 * Strip #FF00FF magenta background with soft anti-aliased edge despill,
 * then crop tightly to non-transparent bounds.
 */
function stripMagentaAndTrim(rgba, w, h) {
  const out = Buffer.from(rgba);
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const r = out[idx];
      const g = out[idx + 1];
      const b = out[idx + 2];

      const magentaStrength = Math.min(r, b) - g;
      if (magentaStrength > 75 && r > 140 && b > 140) {
        out[idx + 3] = 0;
      } else if (magentaStrength > 28 && r > 105 && b > 105) {
        const factor = Math.max(0, Math.min(1, (75 - magentaStrength) / 47));
        out[idx + 3] = Math.round(out[idx + 3] * factor);
        const neutral = Math.min(r, b, g + 26);
        out[idx] = Math.round(r * factor + neutral * (1 - factor));
        out[idx + 2] = Math.round(b * factor + neutral * (1 - factor));
      }

      if (out[idx + 3] > 18) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;

  const pad = 2;
  const cx = Math.max(0, minX - pad);
  const cy = Math.max(0, minY - pad);
  const cw = Math.min(w - cx, maxX - minX + 1 + pad * 2);
  const ch = Math.min(h - cy, maxY - minY + 1 + pad * 2);

  const cropped = Buffer.alloc(cw * ch * 4);
  for (let row = 0; row < ch; row++) {
    const srcStart = ((cy + row) * w + cx) * 4;
    out.copy(cropped, row * cw * 4, srcStart, srcStart + cw * 4);
  }
  // Foot anchor: horizontal centre of mass of the lowest 35% of opaque rows, so
  // weapon swings or capes do not drag the body sideways between frames.
  let massX = 0;
  let mass = 0;
  const footTop = Math.floor(ch * 0.65);
  for (let row = footTop; row < ch; row++) {
    for (let col = 0; col < cw; col++) {
      const a = cropped[(row * cw + col) * 4 + 3];
      if (a > 40) {
        massX += col * a;
        mass += a;
      }
    }
  }
  const anchorX = mass > 0 ? massX / mass : cw / 2;
  return { data: cropped, width: cw, height: ch, anchorX };
}

const ANIMATED_UNIT = /^(lv\d+|cmd\d+|boss\d+)_/;

/** Group key for frames that must share one canvas (lv01_walk, boss03_attack). */
function animGroupOf(name) {
  const m = /^(.+?)_(\d+)$/.exec(name);
  return m ? m[1] : name;
}

/**
 * Put every frame of one animation on a shared canvas with the feet pinned to
 * the same point, then scale the whole unit (all its animations) by one factor.
 * Without this, per-frame trimming makes walk cycles slide and pulse in size.
 */
async function alignUnitFrames(rawFrames, maxFramePxByUnit) {
  const byUnit = new Map();
  for (const f of rawFrames) {
    const unit = ANIMATED_UNIT.exec(f.name)[1];
    if (!byUnit.has(unit)) byUnit.set(unit, []);
    byUnit.get(unit).push(f);
  }
  const out = [];
  for (const [unit, frames] of byUnit.entries()) {
    // One pixel scale per unit so walk, attack and kneel poses stay the same size.
    const refH = Math.max(...frames.map((f) => f.height));
    const scale = Math.min(1, maxFramePxByUnit.get(unit) / refH);

    const groups = new Map();
    for (const f of frames) {
      const g = animGroupOf(f.name);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(f);
    }
    for (const list of groups.values()) {
      const left = Math.ceil(Math.max(...list.map((f) => f.anchorX)));
      const right = Math.ceil(Math.max(...list.map((f) => f.width - f.anchorX)));
      const canvasW = left + right;
      const canvasH = Math.max(...list.map((f) => f.height));
      const outW = Math.max(1, Math.round(canvasW * scale));
      const outH = Math.max(1, Math.round(canvasH * scale));
      for (const f of list) {
        const placed = await sharp({
          create: {
            width: canvasW,
            height: canvasH,
            channels: 4,
            background: { r: 0, g: 0, b: 0, alpha: 0 },
          },
        })
          .composite([
            {
              input: f.data,
              raw: { width: f.width, height: f.height, channels: 4 },
              left: Math.round(left - f.anchorX),
              top: canvasH - f.height,
            },
          ])
          .png()
          .toBuffer();
        const buf = await sharp(placed).resize(outW, outH, { fit: "fill" }).png().toBuffer();
        out.push({ name: f.name, atlas: f.atlas, buf, w: outW, h: outH });
      }
    }
  }
  return out;
}

async function writeAtlas(atlasName, frames) {
  frames.sort((a, b) => b.h - a.h);
  const maxAtlasW = 3840;
  const gap = 4;
  let curX = gap;
  let curY = gap;
  let rowH = 0;
  let atlasW = 0;

  for (const f of frames) {
    if (curX + f.w + gap > maxAtlasW) {
      curX = gap;
      curY += rowH + gap;
      rowH = 0;
    }
    f.x = curX;
    f.y = curY;
    curX += f.w + gap;
    if (curX > atlasW) atlasW = curX;
    if (f.h > rowH) rowH = f.h;
  }
  const atlasH = curY + rowH + gap;

  await sharp({
    create: {
      width: atlasW,
      height: atlasH,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(frames.map((f) => ({ input: f.buf, left: f.x, top: f.y })))
    .webp({ quality: 88 })
    .toFile(join(OUT_DIR, `${atlasName}.webp`));

  const jsonFrames = {};
  const animGroups = new Map();

  for (const f of frames) {
    jsonFrames[f.name] = {
      frame: { x: f.x, y: f.y, w: f.w, h: f.h },
      sourceSize: { w: f.w, h: f.h },
      spriteSourceSize: { x: 0, y: 0, w: f.w, h: f.h },
    };
    const m = /^(.+)_(\d+)$/.exec(f.name);
    if (m) {
      const group = m[1];
      const idx = Number(m[2]);
      if (!animGroups.has(group)) animGroups.set(group, []);
      animGroups.get(group).push({ idx, name: f.name });
    }
  }

  const animations = {};
  for (const [group, list] of animGroups.entries()) {
    list.sort((a, b) => a.idx - b.idx);
    animations[group] = list.map((item) => item.name);
  }

  const atlasJson = {
    frames: jsonFrames,
    animations,
    meta: {
      image: `${atlasName}.webp`,
      format: "RGBA8888",
      size: { w: atlasW, h: atlasH },
      scale: 1,
    },
  };
  writeFileSync(join(OUT_DIR, `${atlasName}.json`), JSON.stringify(atlasJson, null, 2));
  console.log(`  -> ${atlasName}.webp (${atlasW}x${atlasH}, ${frames.length} frames)`);
}

async function buildHomeThumb(frameMap) {
  const apex = frameMap.get("lv30_walk_0");
  const cmd = frameMap.get("cmd01_walk_0");
  const thrall = frameMap.get("lv01_walk_0");
  if (!apex || !cmd) return;

  const layers = [];
  const addLayer = async (buf, h, cx, bottomY) => {
    const resized = await sharp(buf).resize({ height: h }).png().toBuffer();
    const meta = await sharp(resized).metadata();
    layers.push({
      input: resized,
      left: Math.max(0, Math.round(cx - meta.width / 2)),
      top: Math.max(0, Math.round(bottomY - meta.height)),
    });
  };

  if (thrall) await addLayer(thrall.buf, 118, 66, 226);
  await addLayer(apex.buf, 224, 168, 228);
  await addLayer(cmd.buf, 152, 252, 228);

  await sharp({
    create: {
      width: 320,
      height: 240,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(layers)
    .webp({ quality: 92 })
    .toFile(join(OUT_DIR, "thumb.webp"));

  console.log("  -> thumb.webp (320x240 composed from real sprites!)");
}

async function run() {
  mkdirSync(SRC_DIR, { recursive: true });
  mkdirSync(OUT_DIR, { recursive: true });

  const buckets = new Map();
  const frameMap = new Map();
  const rawUnitFrames = [];
  const unitMaxPx = new Map();
  let sheetsFound = 0;

  for (const sheet of SHEETS) {
    const file = findSourceFile(sheet.bases);
    if (!file) continue;
    sheetsFound++;
    console.log(`Slicing ${sheet.bases[0]} (${sheet.rows}x${sheet.cols})...`);

    const img = sharp(file).ensureAlpha();
    const meta = await img.metadata();
    const raw = await img.raw().toBuffer();
    const { xCuts, yCuts } = findGridCuts(raw, meta.width, meta.height, sheet.rows, sheet.cols);

    for (let r = 0; r < sheet.rows; r++) {
      for (let c = 0; c < sheet.cols; c++) {
        const name = sheet.names[r * sheet.cols + c];
        if (!name || name === "-") continue;

        const x0 = xCuts[c];
        const x1 = xCuts[c + 1];
        const y0 = yCuts[r];
        const y1 = yCuts[r + 1];
        const cw = x1 - x0;
        const ch = y1 - y0;

        const cellBuf = Buffer.alloc(cw * ch * 4);
        for (let y = 0; y < ch; y++) {
          const srcOff = ((y0 + y) * meta.width + x0) * 4;
          raw.copy(cellBuf, y * cw * 4, srcOff, srcOff + cw * 4);
        }

        const trimmed = stripMagentaAndTrim(cellBuf, cw, ch);
        if (!trimmed) continue;

        if (ANIMATED_UNIT.test(name)) {
          const unit = ANIMATED_UNIT.exec(name)[1];
          unitMaxPx.set(unit, sheet.maxFramePx);
          rawUnitFrames.push({ ...trimmed, name, atlas: sheet.atlas });
          continue;
        }

        const pngBuf = await sharp(trimmed.data, {
          raw: { width: trimmed.width, height: trimmed.height, channels: 4 },
        })
          .resize(sheet.maxFramePx, sheet.maxFramePx, {
            fit: "inside",
            withoutEnlargement: true,
          })
          .png()
          .toBuffer();

        const fMeta = await sharp(pngBuf).metadata();
        const item = { name, buf: pngBuf, w: fMeta.width, h: fMeta.height };
        if (!buckets.has(sheet.atlas)) buckets.set(sheet.atlas, []);
        buckets.get(sheet.atlas).push(item);
        frameMap.set(name, item);
      }
    }
  }

  for (const item of await alignUnitFrames(rawUnitFrames, unitMaxPx)) {
    if (!buckets.has(item.atlas)) buckets.set(item.atlas, []);
    buckets.get(item.atlas).push(item);
    frameMap.set(item.name, item);
  }

  if (frameMap.size === 0) {
    console.log(`No sprite sheets found in ${SRC_DIR}.`);
    return;
  }

  const atlases = [];
  for (const [atlasName, list] of buckets.entries()) {
    await writeAtlas(atlasName, list);
    atlases.push(`/art/legion-claim/${atlasName}.json`);
  }

  writeFileSync(
    join(OUT_DIR, "manifest.json"),
    JSON.stringify({ atlases, frameCount: frameMap.size }, null, 2),
  );
  await buildHomeThumb(frameMap);

  console.log(
    `Done! Packed ${frameMap.size} frames from ${sheetsFound} sheets across ${atlases.length} atlases.`,
  );
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
