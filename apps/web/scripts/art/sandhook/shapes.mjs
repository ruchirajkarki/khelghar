/** Writes the beasts' sizes from the rules as JSON, for the sculpting scripts: node shapes.mjs > shapes.json (needs tsx). */
import { BEASTS } from "../../../../../packages/sandhook/src/beasts.ts";

console.log(JSON.stringify(BEASTS));
