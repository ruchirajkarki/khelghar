import { Bot, Game, SKILLS, courseOf } from "./src/index";
const [id, sk, seed, from, to] = process.argv.slice(2);
const c = courseOf(id); const g = new Game(c); const bot = new Bot(g, (SKILLS as any)[sk], +seed);
let last = 0;
for (let i = 0; i < 120 * 900 && g.mode !== "done"; i++) { g.step(bot.step());
 for (const e of g.events) if (g.s >= +from && g.s <= +to && !["points","fruit","step","moment","rest","call"].includes(e.type)) { const x = e as any; const h = x.hold ?? g.lastHold; console.log(g.time.toFixed(2), e.type.padEnd(7), "s", g.s.toFixed(1), "u", c.path.across(g.p, g.s).toFixed(1), "hold", h.kind, h.s.toFixed(0), "y", (g.p.y - c.path.yAt(g.s)).toFixed(1), "v", (g.v.x*g.fwd.x+g.v.z*g.fwd.z).toFixed(1), g.v.y.toFixed(1), x.sweet?"sweet":"", x.thrown?"THROWN":"", "step", g.sinceStep.toFixed(2), "after", (g.time - last).toFixed(2)); last = g.time; }
 g.events.length = 0; }
