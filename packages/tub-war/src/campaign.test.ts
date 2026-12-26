import { expect, it } from "vitest";
import { Battle, CAMPAIGN, fresh, muster, Player, record } from "./index";

/**
 * Every battle can be won through the real controls: a pretend player with a
 * person's delays and wobbles works the one hand, with no other help, and the
 * fleet is only what the battles before it have won. Four tries at each.
 */
const LIMIT = 300;

it("can be sailed from the bath to the sea", { timeout: 1_500_000 }, () => {
  let v = fresh();
  const times: string[] = [];
  for (const [i, { def }] of CAMPAIGN.entries()) {
    const fleet = muster(v, i);
    let won: Battle | null = null;
    let tries = 0;
    while (!won && tries < 4) {
      tries++;
      const b = new Battle(def, fleet);
      b.water.foamy = false;
      const p = new Player("average", tries);
      while (b.state === "on" && b.time < LIMIT) {
        p.play(b);
        b.step();
      }
      if (b.state === "won") won = b;
    }
    expect(won, `${def.name} with ${fleet.join(", ")}`).not.toBeNull();
    if (!won) return;
    times.push(`${def.id} ${won.time.toFixed(0)}s, try ${tries}, ${won.lost} lost`);
    v = record(v, won);
  }
  console.info(times.join("\n"));
  expect(v.ended).toBe(true);
});
