/** Watch simulated players: npx vite-node tools/play.ts [chapter 1-6|all] [skill] [seeds] [limit] */
import { CHAPTERS, Game, makeTown, play, SKILLS } from "../src";

const [which = "all", skill = "expert", seeds = "1", limit = "400"] = process.argv.slice(2);
for (const c of CHAPTERS) {
  if (which !== "all" && c.number !== +which) continue;
  for (let s = 1; s <= +seeds; s++) {
    const t = Date.now();
    const r = play(new Game(c, makeTown()), SKILLS[skill as keyof typeof SKILLS], s, +limit);
    console.log(
      `${c.number} ${c.id} ${skill}#${s} ${r.done ? "DONE" : `STUCK at ${r.beat}`} ${r.time.toFixed(0)}s falls ${r.falls} (${Date.now() - t} ms, ${r.ticks} ticks)`,
    );
    console.log(
      `  ${r.log.map((l) => `${l.id} ${l.time}s${l.falls ? ` x${l.falls}` : ""}`).join(", ")}`,
    );
  }
}
