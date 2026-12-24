/** Pick every chapter up at every beat, and see that it can still be finished. */
import { CHAPTERS, Game, makeTown, play, SKILLS } from "../src";

for (const c of CHAPTERS)
  for (let i = 1; i < c.beats.length; i++) {
    const g = new Game(c, makeTown());
    g.skipTo(i);
    const r = play(g, SKILLS.average, i, 300);
    if (!r.done)
      console.log(c.number, c.beats[i].id, "->", r.beat, r.time.toFixed(0), `falls ${r.falls}`);
  }
console.log("ok");
