import { Bot, Builder, Game, SKILLS } from "./src/index";
const [kind, gap, sk, seed] = process.argv.slice(2);
const b = new Builder("t"); b.branch(0); if (kind === "step") b.gait(3.4); for (let i = 0; i < 12; i++) b.branch(+gap, { u: kind === "step" ? 0 : i % 2 ? 2.5 : -2.5 }); const c = b.done();
const g = new Game(c); const bot = new Bot(g, (SKILLS as any)[sk], +seed);
let last = 0;
for (let i = 0; i < 120 * 60; i++) { g.step(bot.step());
 for (const e of g.events) if (["release","grab","down","leaf"].includes(e.type)) { const x = e as any; console.log(g.time.toFixed(2), e.type.padEnd(7), "s", g.s.toFixed(1), "hold", g.lastHold!.s, "y", g.p.y.toFixed(1), "v", (g.v.x*g.fwd.x+g.v.z*g.fwd.z).toFixed(1), g.v.y.toFixed(1), x.sweet?"sweet":"", x.thrown?"THROWN":"", "step", g.sinceStep.toFixed(2), "after", (g.time - last).toFixed(2)); last = g.time; }
 g.events.length = 0; }
