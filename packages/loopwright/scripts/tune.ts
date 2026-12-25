/**
 * Simulated players ride every place, to tune the game by.
 *   pnpm --filter @khelghar/loopwright exec tsx scripts/tune.ts [rides each] [place,place or daily]
 */
import { courseOf, dailyCourse, Pilot, PLACES, Ride, SKILLS } from "../src";

const rides = Number(process.argv[2] ?? 4);
const only = process.argv[3]?.split(",");
const courses =
  only?.[0] === "daily"
    ? Array.from({ length: 12 }, (_, i) => ({ name: `day ${i + 1}`, course: dailyCourse(i + 1) }))
    : PLACES.filter((p) => !only || only.includes(p.id)).map((p) => ({
        name: p.id,
        course: courseOf(p),
      }));

for (const { name, course } of courses) {
  for (const key of ["clumsy", "average", "expert"] as const) {
    const all: Record<string, number> = {};
    const where: Record<string, number> = {};
    let most = 0;
    let least = 0;
    const rows: string[] = [];
    for (let seed = 1; seed <= rides; seed++) {
      const r = new Ride(course);
      const p = new Pilot(SKILLS[key], seed);
      while (r.phase !== "done" && r.time < 600) {
        r.step(p.input(r));
        most = Math.max(most, r.g);
        least = Math.min(least, r.g);
        for (const e of r.events) {
          const n = e.k === "thrill" ? e.what : e.k;
          if (n === "drive") continue;
          all[n] = (all[n] ?? 0) + 1 / rides;
          if (e.k === "fail") {
            const i = Math.min(r.track.n - 1, Math.floor(r.d * 2));
            const w = `${e.why}@${Math.round(r.track.s[i] / 10) * 10}`;
            where[w] = (where[w] ?? 0) + 1;
          }
        }
        r.events = [];
      }
      const joy = r.riders.map((x) => x.joy.toFixed(0)).join("/");
      rows.push(
        `${r.phase === "done" ? "" : "STUCK "}${r.time.toFixed(0)}s fails ${r.fails} torn ${r.snags} closest ${r.tight.toFixed(0)}m ${r.score}pts ${r.stars}* ${joy}`,
      );
    }
    console.log(`${name} ${key}  g ${least.toFixed(1)}..${most.toFixed(1)}`);
    for (const row of rows) console.log(`   ${row}`);
    console.log(
      "  ",
      Object.entries(all)
        .map(([k, v]) => `${k} ${v.toFixed(1)}`)
        .join(", "),
    );
    const worst = Object.entries(where).sort((a, b) => b[1] - a[1]);
    if (worst.length)
      console.log(
        "   fails at",
        worst
          .slice(0, 8)
          .map((x) => x.join(" x"))
          .join(", "),
      );
  }
}
