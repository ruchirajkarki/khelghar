// Cuts one picture for the packer. resize.mjs <what> <in> <out> <size>
//   colour: baked colour, with paint-that-takes-a-tint and lamps in alpha.  normal, orm: as baked.
//   quarters: resize.mjs quarters <folder> <out name> <atlas>.
//   stack: the mound above the ridge, in one square.  plain: a scan, resized.
//   sky: an .hdr panorama, tone mapped for the dome and shrunk to light the scene.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const sharp = createRequire(
  createRequire(resolve(web, "package.json")).resolve("next/package.json"),
)("sharp");
const [, , what, from, to, last] = process.argv;
const size = +last;
const raw = async (file, w = size, h = size) =>
  (await sharp(file).removeAlpha().resize(w, h).raw().toBuffer({ resolveWithObject: true })).data;

if (what === "colour") {
  const c = await raw(`${from}-colour.png`);
  const t = await raw(`${from}-tint.png`);
  const out = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    for (let k = 0; k < 3; k++) out[i * 4 + k] = c[i * 3 + k];
    out[i * 4 + 3] = t[i * 3];
  }
  await sharp(out, { raw: { width: size, height: size, channels: 4 } })
    .png()
    .toFile(to);
} else if (what === "normal" || what === "orm") {
  await sharp(`${from}-${what}.png`).removeAlpha().resize(size, size).png().toFile(to);
} else if (what === "plain") {
  await sharp(from).removeAlpha().resize(size, size).png().toFile(to);
} else if (what === "quarters") {
  // Four baked quarters in one picture; the first is bottom left.
  const atlas = last;
  for (const k of ["colour", "normal", "orm", "tint"]) {
    const input = await Promise.all(
      [0, 1, 2, 3].map((i) =>
        sharp(`${from}/${atlas}${i}-${k}.png`).removeAlpha().png().toBuffer(),
      ),
    );
    await sharp({ create: { width: 2048, height: 2048, channels: 3, background: "#000" } })
      .composite(input.map((b, i) => ({ input: b, left: (i % 2) * 1024, top: i < 2 ? 1024 : 0 })))
      .png()
      .toFile(`${to}-${k}.png`);
  }
} else if (what === "stack") {
  for (const k of ["colour", "normal", "orm", "tint"]) {
    const [a, b] = await Promise.all(
      ["mound", "ridge"].map((n) =>
        sharp(`${from}/${n}-${k}.png`).removeAlpha().resize(1024, 512).png().toBuffer(),
      ),
    );
    await sharp({ create: { width: 1024, height: 1024, channels: 3, background: "#000" } })
      .composite([
        { input: a, top: 0, left: 0 },
        { input: b, top: 512, left: 0 },
      ])
      .png()
      .toFile(`${to}-${k}.png`);
  }
} else if (what === "sky") {
  const { w, h, px } = readHdr(readFileSync(from));
  // The dome: filmic, so the sun doesn't burn out the whole sky.
  let sum = 0;
  for (let i = 0; i < w * h; i++)
    sum += Math.log(1e-4 + 0.3 * px[i * 3] + 0.6 * px[i * 3 + 1] + 0.1 * px[i * 3 + 2]);
  const key = 0.32 / Math.exp(sum / (w * h));
  const out = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h * 3; i++) {
    const v = px[i] * key;
    const f = (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14);
    out[i] = Math.min(255, 255 * Math.max(0, f) ** (1 / 2.2));
  }
  await sharp(out, { raw: { width: w, height: h, channels: 3 } })
    .resize(2048, 1024)
    .webp({ quality: 72 })
    .toFile(to);
  // The light: tiny, evened out so every place starts from the same strength, the sun itself held back (the game adds its own).
  const W = 128;
  const H = 64;
  const small = new Float32Array(W * H * 3);
  const s = w / W;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      for (let k = 0; k < 3; k++) {
        let a = 0;
        for (let j = 0; j < s; j++)
          for (let i = 0; i < s; i++)
            a += Math.min(14 / key, px[((y * s + j) * w + x * s + i) * 3 + k]);
        small[(y * W + x) * 3 + k] = (a / (s * s)) * key * 1.5;
      }
    }
  }
  writeFileSync(last, writeHdr(small, W, H));
}

function readHdr(b) {
  let p = 0;
  const line = () => {
    const e = b.indexOf(10, p);
    const t = b.toString("latin1", p, e);
    p = e + 1;
    return t;
  };
  let t = line();
  while (!/^-Y/.test(t)) t = line();
  const [, hh, , ww] = t.split(" ");
  const w = +ww;
  const h = +hh;
  const px = new Float32Array(w * h * 3);
  const row = new Uint8Array(w * 4);
  for (let y = 0; y < h; y++) {
    p += 4;
    for (let c = 0; c < 4; c++) {
      let x = 0;
      while (x < w) {
        const n = b[p++];
        if (n > 128) {
          row.fill(b[p++], c * w + x, c * w + x + n - 128);
          x += n - 128;
        } else {
          for (let i = 0; i < n; i++) row[c * w + x++] = b[p++];
        }
      }
    }
    for (let x = 0; x < w; x++) {
      const f = 2 ** (row[3 * w + x] - 136);
      for (let c = 0; c < 3; c++) px[(y * w + x) * 3 + c] = row[c * w + x] * f;
    }
  }
  return { w, h, px };
}
function writeHdr(px, w, h) {
  const head = Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`, "latin1");
  const out = [];
  for (let y = 0; y < h; y++) {
    out.push(2, 2, w >> 8, w & 255);
    const line = [[], [], [], []];
    for (let x = 0; x < w; x++) {
      const c = [0, 1, 2].map((k) => px[(y * w + x) * 3 + k]);
      const m = Math.max(...c);
      if (m < 1e-32) for (const l of line) l.push(0);
      else {
        const e = Math.ceil(Math.log2(m) + 1e-9);
        c.forEach((v, k) => line[k].push(Math.min(255, Math.floor((v / 2 ** e) * 256))));
        line[3].push(e + 128);
      }
    }
    for (const l of line) {
      for (let i = 0; i < l.length; i += 128) {
        const part = l.slice(i, i + 128);
        out.push(part.length, ...part);
      }
    }
  }
  return Buffer.concat([head, Buffer.from(out)]);
}
