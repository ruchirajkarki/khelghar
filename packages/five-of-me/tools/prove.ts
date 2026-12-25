import { ROOMS } from "../src/rooms";
import { Planner } from "../src/solver";

const only = process.argv.slice(2);
for (const def of ROOMS) {
  if (only.length && !only.includes(def.id)) continue;
  try {
    const p = new Planner(def);
    for (let k = 1; k <= 5; k++) {
      const t0 = Date.now();
      const v = p.solve(k);
      if (v.solved || k === 5) {
        console.log(
          `${v.solved && k === def.needs ? "ok " : "BAD"} ${def.id}: claims ${def.needs}, finds ${v.solved ? k : "none"} (${v.states} states, ${Date.now() - t0} ms)\n      ${v.plan.join("; ")}`,
        );
        break;
      }
    }
  } catch (e) {
    console.log("ERR", def.id, (e as Error).message);
  }
}
