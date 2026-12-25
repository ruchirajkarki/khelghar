// shrink.mjs <in.png> <out.png> <size>: a smaller copy of a texture. sharp comes with Next.js.
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const next = createRequire(
  createRequire(resolve(web, "package.json")).resolve("next/package.json"),
);
const [, , from, to, size] = process.argv;
await next("sharp")(from).removeAlpha().resize(+size, +size).png().toFile(to);
