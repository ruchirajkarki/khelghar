// slopes.mjs <normal map.png> <out.png>: keep the two slopes apart, x in colour and y in alpha,
// so squeezing the file can't mix them. sharp comes with Next.js.
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const next = createRequire(createRequire(resolve(web, "package.json")).resolve("next/package.json"));
const sharp = next("sharp");
const [, , from, to] = process.argv;
const { data, info } = await sharp(from).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const out = Buffer.alloc(info.width * info.height * 4);
for (let i = 0; i < info.width * info.height; i++) {
  const x = data[i * info.channels];
  out[i * 4] = x;
  out[i * 4 + 1] = x;
  out[i * 4 + 2] = x;
  out[i * 4 + 3] = data[i * info.channels + 1];
}
await sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toFile(to);
