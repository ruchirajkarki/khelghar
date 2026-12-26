/** Where a parcel round gets stuck: where.ts <date> [seed] [skill] */
import { dailyRound, Game, makeTown, Pilot, SKILLS } from "../src";

for (const a of process.argv.slice(2)) {
  const g = new Game(dailyRound(a), makeTown());
  const n = Math.round((Date.parse(a) - Date.parse("2026-12-24")) / 86400000) + 1;
  const p = new Pilot(SKILLS.average, n);
  const q = p as unknown as { i: number };
  while (!g.done && g.clock < 420) g.step(p.act(g));
  const seen: string[] = [];
  for (let k = 0; k < 900; k++) {
    g.step(p.act(g));
    if (k % 90 === 0)
      seen.push(
        `w${q.i}/${g.route().length} s${g.hero.size} ${g.hero.mode} (${g.hero.x.toFixed(1)},${g.hero.y.toFixed(2)},${g.hero.z.toFixed(1)}) on ${g.hero.on?.tag}`,
      );
  }
  const w = g.route()[q.i];
  console.log(
    a,
    g.beat,
    g.now.say,
    "<-",
    g.chapter.beats[g.beat - 1]?.say,
    "want",
    JSON.stringify(w),
  );
  console.log(`   ${[...new Set(seen)].slice(0, 5).join("\n   ")}`);
}
