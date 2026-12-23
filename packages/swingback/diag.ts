import { Bot, Builder, Game, SKILLS } from "./src/index";
const b = new Builder("t"); b.branch(0); for (let i = 0; i < 25; i++) b.branch(11, { u: i % 2 ? 2.5 : -2.5 }); const c = b.done();
const g = new Game(c); const bot = new Bot(g, SKILLS.clumsy, 1);
const modeT: Record<string, number> = {};
let last = 0;
for (let i = 0; i < 120 * 60; i++) { g.step(bot.step()); modeT[g.mode] = (modeT[g.mode] ?? 0) + 1 / 120;
 for (const e of g.events) if (["release","grab","down","leaf","toss"].includes(e.type)) { const x = e as any; console.log(g.time.toFixed(2), e.type, "s", g.s.toFixed(1), "h", g.p.y.toFixed(1), "v", Math.hypot(g.v.x, g.v.z).toFixed(1), g.v.y.toFixed(1), x.sweet ?? "", x.clean ?? "", x.flight?.toFixed(2) ?? "", "after", (g.time - last).toFixed(2)); last = g.time; }
 g.events.length = 0; }
console.log(modeT);
