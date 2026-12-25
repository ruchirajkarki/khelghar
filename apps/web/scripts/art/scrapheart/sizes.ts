// Piece sizes for build.py, from the rules. tsx sizes.ts <folder>
import { writeFileSync } from "node:fs";
import { PIECES } from "../../../../../packages/scrapheart/src/index";

const o: Record<string, readonly number[]> = {};
for (const p of Object.values(PIECES)) o[p.id] = p.size;
o.sinew = [1.6, 1, 1.6];
o.joint = [1, 1, 1];
o.heart = [0.5, 0.62, 0.42];
writeFileSync(`${process.argv[2]}/sizes.json`, JSON.stringify(o));
writeFileSync(
  `${process.argv[2]}/special.json`,
  JSON.stringify(
    Object.values(PIECES)
      .filter((p) => p.special)
      .map((p) => p.id),
  ),
);
