/** Walk many parcel rounds: daily.ts [days] [skill] */
import { dailyRound, Game, makeTown, play, SKILLS } from "../src";

const [days = "10", skill = "average"] = process.argv.slice(2);
const bad = new Map<string, number>();
for (let i = 0; i < +days; i++) {
  const key = new Date(Date.UTC(2026, 11, 24 + i)).toISOString().slice(0, 10);
  const c = dailyRound(key);
  const r = play(new Game(c, makeTown()), SKILLS[skill as keyof typeof SKILLS], i + 1, 600);
  if (!r.done) bad.set(c.beats[r.log.length].say, (bad.get(c.beats[r.log.length].say) ?? 0) + 1);
  console.log(
    key,
    r.done ? "done" : `STUCK ${c.beats[r.log.length].say}`,
    r.time.toFixed(0),
    `gold ${c.gold} silver ${c.silver}`,
    `falls ${r.falls}`,
  );
}
console.log([...bad]);
