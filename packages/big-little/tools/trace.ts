/** Follow one simulated player closely: trace.ts chapter beat [skill] [seed] [every] [seconds] */
import { CHAPTERS, dailyRound, Game, makeTown, Pilot, SKILLS } from "../src";

const [c = "1", beat = "", skill = "expert", seed = "1", every = "15", secs = "20"] =
  process.argv.slice(2);
const g = new Game(c.includes("-") ? dailyRound(c) : CHAPTERS[+c - 1], makeTown());
const p = new Pilot(SKILLS[skill as keyof typeof SKILLS], +seed);
const q = p as unknown as { i: number };
let shown = 0;
for (let n = 0; n < 60 * 400 && !g.done; n++) {
  const input = p.act(g);
  g.step(input);
  const h = g.hero;
  const on = !beat || g.now.id === beat;
  if (!on && shown) break;
  if (!on) continue;
  shown++;
  if (shown > +secs * 60) break;
  const ev = g.events.map((e) => e.type).filter((e) => e !== "step");
  if (shown % +every === 0 || ev.length)
    console.log(
      `${(shown / 60).toFixed(2)} ${g.now.id} w${q.i} ${h.mode} s${h.size} (${h.x.toFixed(2)},${h.y.toFixed(3)},${h.z.toFixed(2)}) v(${h.vx.toFixed(2)},${h.vy.toFixed(2)},${h.vz.toFixed(2)}) in(${input.mx.toFixed(1)},${input.mz.toFixed(1)}${input.jump ? " J" : ""}${input.size ? ` S${input.size}` : ""}) on:${h.on?.tag ?? "-"} ${ev.join(",")}${g.duel ? ` duel:${g.duel.state} s${g.duel.size} (${g.duel.x.toFixed(1)},${g.duel.z.toFixed(1)}) ${g.duel.hits}` : ""}${g.runner ? ` run(${g.runner.x.toFixed(1)},${g.runner.y.toFixed(1)},${g.runner.z.toFixed(1)}) v${g.runner.v.toFixed(1)}` : ""}`,
    );
}
