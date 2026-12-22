/**
 * Plays the game: every island is beaten by breeding alone, with no clay, by a
 * keeper who just picks the ones that get furthest. These take a while.
 */
import { describe, expect, it } from "vitest";
import { courseOf, ISLANDS, TIDES, VOYAGE } from "./islands";
import { winIsland } from "./keeper";
import { genomeOf, newGame, type State, sail } from "./state";
import { runTrial } from "./trial";

const LIMIT = 40;
const median = (list: number[]) => [...list].sort((a, b) => a - b)[list.length >> 1];

describe("breeding", () => {
  it("wins the whole voyage, for one player after another", { timeout: 600000 }, () => {
    const nests: Record<string, number[]> = Object.fromEntries(VOYAGE.map((i) => [i.id, []]));
    const champions: Record<string, string[]> = Object.fromEntries(VOYAGE.map((i) => [i.id, []]));
    for (const seed of [1, 2, 3]) {
      let s: State = newGame(seed);
      for (const island of VOYAGE) {
        s = sail(s, island.id);
        expect(s.island).toBe(island.id);
        const visit = winIsland(s, seed, "sensible", LIMIT);
        expect(visit.won, `player ${seed} on ${island.name}`).toBe(true);
        s = visit.state;
        nests[island.id].push(visit.nests);
        champions[island.id].push(s.wins[island.id].genes);
      }
    }
    for (const island of VOYAGE)
      expect(median(nests[island.id]), island.name).toBeLessThanOrEqual(12);
    // First Shore teaches: never won without breeding, always won soon.
    expect(Math.min(...nests[ISLANDS[0].id])).toBeGreaterThan(0);
    expect(Math.max(...nests[ISLANDS[0].id])).toBeLessThanOrEqual(5);

    // No body is best at everything: nobody who won one island can win them all.
    for (const island of ISLANDS)
      for (const genes of champions[island.id]) {
        const wins = ISLANDS.filter(
          (other) => runTrial(genomeOf({ genes }), courseOf(other)).time !== null,
        );
        expect(wins.length).toBeLessThan(ISLANDS.length);
      }
  });

  it("is much quicker with sensible picks than random ones", { timeout: 600000 }, () => {
    let sensible = 0;
    let random = 0;
    for (const seed of [11, 12, 13, 14]) {
      // The same camp on the same beach; only the choosing differs.
      const ready = winIsland(newGame(seed), seed).state;
      for (const id of ["log-wood", "tide-10", "tide-14"]) {
        const s = sail(ready, id);
        sensible += winIsland(s, seed, "sensible", 20).nests;
        random += winIsland(s, seed, "random", 20).nests;
      }
    }
    console.info(`nests needed: ${sensible} with sensible picks, ${random} with random ones`);
    expect(sensible * 1.6).toBeLessThan(random);
  });

  it("wins every tide island, so no day is impossible", { timeout: 600000 }, () => {
    // As soon as tide islands open: with only the First Shore family.
    const ready = winIsland(newGame(7), 7).state;
    for (let t = 0; t < TIDES; t++) {
      const s = sail(ready, `tide-${t}`);
      const won = [7, 8, 9].some((seed) => winIsland(s, seed, "sensible", LIMIT).won);
      expect(won, `tide ${t}`).toBe(true);
    }
  });
});
