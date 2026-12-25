/**
 * Plays made-up nights until enough of them can be won, and prints their seeds
 * for src/daily-seeds.ts. Two pilots must finish each: a fair one, and a clumsy one.
 *
 *   pnpm --filter @khelghar/high-pressure exec tsx scripts/check-nights.ts <first seed> <how many>
 */
import { Game, HANDS, makeNight, playOut } from "../src";

const from = Number(process.argv[2] ?? 1);
const want = Number(process.argv[3] ?? 10);
const good: number[] = [];
let tried = 0;
for (let seed = from; good.length < want; seed++) {
  tried++;
  let ok = true;
  const said: string[] = [];
  for (const who of ["fair", "clumsy"] as const) {
    const g = new Game(makeNight(seed));
    playOut(g, HANDS[who], 420, "grips", 1);
    const r = g.result();
    said.push(`${who} ${g.phase} ${r.time.toFixed(0)}s ${r.kept.toFixed(2)} x${r.cross}`);
    if (g.phase !== "won" || r.kept < 0.2) {
      ok = false;
      break;
    }
  }
  if (ok) good.push(seed);
  console.log(seed, ok ? "yes" : "no", said.join(" | "));
}
console.log(`${good.length} of ${tried}`);
console.log(`SEEDS ${good.join(", ")}`);
