// webp.mjs <raw folder> <out folder>: the skies as WebP. sharp comes with Next.js.
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const next = createRequire(
  createRequire(resolve(web, "package.json")).resolve("next/package.json"),
);
const sharp = next("sharp");
const [, , raw, out] = process.argv;
for (const f of readdirSync(raw).filter((x) => x.startsWith("sky_"))) {
  await sharp(`${raw}/${f}`)
    .webp({ quality: 82 })
    .toFile(`${out}/${f.replace(".png", ".webp")}`);
}
