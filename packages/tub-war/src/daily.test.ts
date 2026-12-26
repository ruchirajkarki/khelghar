import { expect, it } from "vitest";
import { Battle, Player, SHELF, shelfBattle } from "./index";

/** Every battle on the daily shelf can be won through the real controls, in four tries at most. */
it("can always be won", { timeout: 1_500_000 }, () => {
  const lost: string[] = [];
  let first = 0;
  for (let slot = 0; slot < SHELF; slot++) {
    const { def, fleet } = shelfBattle(slot);
    let won = false;
    for (let seed = 1; seed <= 4 && !won; seed++) {
      const b = new Battle(def, fleet);
      b.water.foamy = false;
      const p = new Player("average", seed);
      while (b.state === "on" && b.time < 260) {
        p.play(b);
        b.step();
      }
      won = b.state === "won";
      if (won && seed === 1) first++;
    }
    if (!won) lost.push(`${slot} (${def.place})`);
  }
  console.info(`${first} of ${SHELF} won at the first try`);
  expect(lost).toEqual([]);
  // Worth coming back for, but not a wall.
  expect(first).toBeGreaterThan(SHELF * 0.6);
});
