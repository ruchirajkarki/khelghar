/** Many simulated players at once: tune.ts [chapter|all] [seeds] [limit]. Prints one line per chapter and skill. */
import { CHAPTERS, Game, makeTown, play, SKILLS, type Skill } from "../src";

const [which = "all", seeds = "4", limit = "500"] = process.argv.slice(2);
for (const c of CHAPTERS) {
  if (which !== "all" && c.number !== +which) continue;
  for (const skill of Object.values(SKILLS) as Skill[]) {
    let done = 0;
    let time = 0;
    let falls = 0;
    const beat = new Map<string, [number, number]>();
    const stuck: string[] = [];
    for (let s = 1; s <= +seeds; s++) {
      const r = play(new Game(c, makeTown()), skill, s, +limit);
      if (r.done) done++;
      else stuck.push(`${s}:${r.beat}`);
      time += r.time;
      falls += r.falls;
      for (const l of r.log) {
        const b = beat.get(l.id) ?? [0, 0];
        beat.set(l.id, [b[0] + l.time, b[1] + l.falls]);
      }
    }
    const n = +seeds;
    console.log(
      `${c.number} ${skill.name.padEnd(8)} ${done}/${n} ${(time / n).toFixed(0)}s falls ${(falls / n).toFixed(1)} ${stuck.join(" ")} | ${[...beat].map(([id, [t, f]]) => `${id} ${(t / n).toFixed(0)}${f ? `x${(f / n).toFixed(1)}` : ""}`).join(" ")}`,
    );
  }
}
