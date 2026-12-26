/** The baked valley, for tests: the same file the game loads. */
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { readHeights, Valley } from "./valley";

const file = new URL("../../../apps/web/public/models/skyherd/valley.bin", import.meta.url);

export const valley = new Valley(readHeights(new Uint8Array(inflateRawSync(readFileSync(file)))));
