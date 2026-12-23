// resize.mjs <what> <name without _a.png> <out.png> <size>: cut one texture for the packer.
//   colour: _a as it is. colour-shaded: _a darkened by the baked shade in _b.
//   relief: the two halves of a normal, kept apart so compression can't mix them.
//   wet: roughness. sharp comes with Next.js.
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const next = createRequire(
  createRequire(resolve(web, "package.json")).resolve("next/package.json"),
);
const sharp = next("sharp");
const [, , what, from, to, sizeText] = process.argv;
const size = +sizeText;

// The fourth channel is data, not see-through: resize every channel on its own.
const channel = async (file, k) => {
  // Pull the channel out first: sharp blends colour by alpha as it resizes.
  const { data, info } = await sharp(file)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const one = Buffer.alloc(info.width * info.height);
  for (let i = 0; i < one.length; i++) one[i] = data[i * 4 + k];
  const raw = { width: info.width, height: info.height, channels: 1 };
  const small = await sharp(one, { raw })
    .resize(size, size)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const step = small.info.channels;
  return Uint8Array.from({ length: size * size }, (_, i) => small.data[i * step]);
};
const a = (k) => channel(`${from}_a.png`, k);
const b = (k) => channel(`${from}_b.png`, k);
const out = Buffer.alloc(size * size * 4);
const write = (planes) => {
  for (let i = 0; i < size * size; i++) for (let k = 0; k < 4; k++) out[i * 4 + k] = planes[k][i];
};
if (what === "relief") {
  const [x, y] = await Promise.all([b(0), b(1)]);
  write([x, x, x, y]);
} else if (what === "wet") {
  const r = await b(2);
  write([r, r, r, Buffer.alloc(size * size, 255)]);
} else {
  const planes = await Promise.all([a(0), a(1), a(2), a(3)]);
  if (what === "colour-shaded") {
    const shade = await b(3);
    // Shade is linear light; colour is stored in sRGB.
    for (let k = 0; k < 3; k++) {
      planes[k] = planes[k].map((v, i) => Math.round(v * (shade[i] / 255) ** (1 / 2.2)));
    }
  }
  write(planes);
}
await sharp(out, { raw: { width: size, height: size, channels: 4 } })
  .png()
  .toFile(to);
