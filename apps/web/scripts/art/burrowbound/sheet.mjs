// sheet.mjs <in.png> <out.png> <size> [slopes]: cut a baked sheet to size.
// With "slopes" a normal map keeps x in colour and y in alpha, so squeezing the
// file can't mix the two. sharp comes with Next.js.
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const next = createRequire(
  createRequire(resolve(web, "package.json")).resolve("next/package.json"),
);
const sharp = next("sharp");
const [, , from, to, size, slopes] = process.argv;
const small = sharp(from).removeAlpha().resize(+size, +size, { kernel: "mitchell" });
if (!slopes) {
  await small.png().toFile(to);
} else {
  const { data, info } = await small.raw().toBuffer({ resolveWithObject: true });
  const n = info.width * info.height;
  const out = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    const x = data[i * info.channels];
    out.set([x, x, x, data[i * info.channels + 1]], i * 4);
  }
  await sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png()
    .toFile(to);
}
