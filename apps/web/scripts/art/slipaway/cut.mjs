// cut.mjs <what> <name without _a.png> <out> <size>: one texture, ready for the packer.
//   colour: _a as it is. relief: the two slopes kept apart (rgb and alpha), so
//   compression can't mix them. picture: a plain image, to webp.
// sharp comes with Next.js.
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

if (what === "picture") {
  await sharp(from).resize(size, size).webp({ quality: 88 }).toFile(to);
} else {
  const file = what === "relief" ? `${from}_b.png` : `${from}_a.png`;
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  const c = info.channels;
  // Every channel on its own: the fourth is data, not see-through.
  const plane = async (k) => {
    const one = Buffer.alloc(info.width * info.height);
    for (let i = 0; i < one.length; i++) one[i] = data[i * c + k];
    const small = await sharp(one, { raw: { width: info.width, height: info.height, channels: 1 } })
      .resize(size, size)
      .raw()
      .toBuffer({ resolveWithObject: true });
    return Uint8Array.from({ length: size * size }, (_, i) => small.data[i * small.info.channels]);
  };
  const p = await Promise.all((what === "relief" ? [0, 0, 0, 1] : [0, 1, 2, 3]).map(plane));
  const out = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) for (let k = 0; k < 4; k++) out[i * 4 + k] = p[k][i];
  await sharp(out, { raw: { width: size, height: size, channels: 4 } })
    .png()
    .toFile(to);
}
