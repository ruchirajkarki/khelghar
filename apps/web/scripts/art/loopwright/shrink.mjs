// shrink.mjs <in.png> <out> <width>: resize every channel on its own, since the
// fourth one here is data and not see-through.
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const next = createRequire(
  createRequire(resolve(web, "package.json")).resolve("next/package.json"),
);
const sharp = next("sharp");
const [, , from, to, w] = process.argv;
const { data, info } = await sharp(from).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const width = Number(w);
const height = Math.round((width * info.height) / info.width);
const out = Buffer.alloc(width * height * 4);
for (let k = 0; k < 4; k++) {
  const one = Buffer.alloc(info.width * info.height);
  for (let i = 0; i < one.length; i++) one[i] = data[i * 4 + k];
  const small = await sharp(one, { raw: { width: info.width, height: info.height, channels: 1 } })
    .resize(width, height)
    .raw()
    .toBuffer({ resolveWithObject: true });
  for (let i = 0; i < width * height; i++) out[i * 4 + k] = small.data[i * small.info.channels];
}
const image = sharp(out, { raw: { width, height, channels: 4 } });
await (to.endsWith(".webp") ? image.webp({ quality: 84, exact: true }) : image.png()).toFile(to);
