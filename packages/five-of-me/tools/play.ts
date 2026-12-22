import { perform, sketch } from "../src/director";
import { ROOMS } from "../src/rooms";
import { SOLUTIONS } from "../src/solutions";

const only = process.argv.slice(2);
const verbose = !!process.env.V;
for (const def of ROOMS) {
  if (only.length && !only.includes(def.id)) continue;
  const s = SOLUTIONS[def.id];
  if (!s) {
    console.log("--", def.id);
    continue;
  }
  const log = (n: number) => {
    try {
      const { world: w, takes } = perform(def, s.slice(0, n));
      console.log(
        `${w.wonBy >= 0 ? "WON" : "no "} ${def.id} takes=${n} t=${w.t} (${(w.t / 60).toFixed(1)}s) by ${w.wonBy + 1} [${takes.map((k) => k.keys.length)}] ${w.actors.map((a) => `${a.slot + 1}:${((a.x + 350) / 1024).toFixed(2)},${(a.y / 1024).toFixed(2)}${a.lost ? "!" : ""}${a.held >= 0 ? "*" : ""}${a.out ? "X" : ""}`).join(" ")} on=${[...w.on]}`,
      );
      if (w.wonBy < 0 || verbose) console.log(sketch(w));
      return w.wonBy >= 0;
    } catch (e) {
      console.log("THROW", def.id, n, (e as Error).message);
      return false;
    }
  };
  if (!log(s.length)) for (let n = 1; n < s.length; n++) log(n);
}
