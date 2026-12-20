import { describe, expect, it } from "vitest";
import { BOT_NAMES, botChatLine, botGuess, pickBotNames } from "./bots";
import { cleanName, normalizeCode } from "./protocol";
import {
  callMantri,
  createGame,
  DEFAULT_ROUNDS,
  dealChits,
  type GameState,
  isLastRound,
  makeGuess,
  nextRound,
  POINTS,
  ROLES,
  type Role,
  RuleError,
  roundPoints,
  seatOf,
  standings,
  suspects,
  winners,
} from "./rules";
import { viewFor } from "./view";

function seededRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** A game where seat 0 is Raja, 1 Mantri, 2 Chor, 3 Sipahi. */
function fixed(chits: Role[] = ["raja", "mantri", "chor", "sipahi"]): GameState {
  return { ...createGame(10), chits };
}

describe("dealing", () => {
  it("gives each seat exactly one of the 4 chits", () => {
    const rng = seededRng(1);
    for (let i = 0; i < 200; i++) {
      const chits = dealChits(rng);
      expect([...chits].sort()).toEqual([...ROLES].sort());
    }
  });

  it("spreads every role across every seat", () => {
    const rng = seededRng(7);
    const counts = new Map<string, number>();
    for (let i = 0; i < 4000; i++) {
      dealChits(rng).forEach((role, seat) => {
        const k = `${seat}:${role}`;
        counts.set(k, (counts.get(k) ?? 0) + 1);
      });
    }
    expect(counts.size).toBe(16);
    for (const n of counts.values()) {
      expect(n).toBeGreaterThan(800);
      expect(n).toBeLessThan(1200);
    }
  });
});

describe("a new game", () => {
  it("starts at round 1 in the reveal phase with zero scores", () => {
    const g = createGame();
    expect(g.totalRounds).toBe(DEFAULT_ROUNDS);
    expect(g.round).toBe(1);
    expect(g.phase).toBe("reveal");
    expect(g.scores).toEqual([0, 0, 0, 0]);
    expect(g.history).toEqual([]);
  });

  it("accepts only 5, 10 or 15 rounds", () => {
    expect(createGame(5).totalRounds).toBe(5);
    expect(createGame(15).totalRounds).toBe(15);
    expect(() => createGame(7)).toThrow(RuleError);
    expect(() => createGame(0)).toThrow(RuleError);
  });
});

describe("a round", () => {
  it("the Mantri can only pick the Chor or the Sipahi", () => {
    const g = callMantri(fixed());
    expect(suspects(g)).toEqual([2, 3]);
    expect(() => makeGuess(g, 0)).toThrow(RuleError); // the Raja
    expect(() => makeGuess(g, 1)).toThrow(RuleError); // the Mantri
    expect(() => makeGuess(g, 9)).toThrow(RuleError);
  });

  it("can't guess before the Raja calls, or twice", () => {
    expect(() => makeGuess(fixed(), 2)).toThrow(RuleError);
    const done = makeGuess(callMantri(fixed()), 2);
    expect(() => makeGuess(done, 3)).toThrow(RuleError);
    expect(() => callMantri(done)).toThrow(RuleError);
  });

  it("right guess: everyone keeps their own points", () => {
    const g = makeGuess(callMantri(fixed()), 2);
    expect(g.phase).toBe("result");
    expect(g.scores).toEqual([1000, 800, 0, 500]);
    expect(g.history[0]).toMatchObject({ round: 1, accused: 2, correct: true });
  });

  it("wrong guess: the Chor takes the Mantri's points", () => {
    const g = makeGuess(callMantri(fixed()), 3);
    expect(g.scores).toEqual([1000, 0, 800, 500]);
    expect(g.history[0]).toMatchObject({ accused: 3, correct: false });
  });

  it("works for any seating of the roles", () => {
    const g = makeGuess(callMantri(fixed(["chor", "sipahi", "mantri", "raja"])), 1);
    expect(g.scores).toEqual([800, 500, 0, 1000]);
  });

  it("hands out 2300 points every round either way", () => {
    for (const correct of [true, false]) {
      const total = roundPoints([...ROLES], correct).reduce((a, b) => a + b, 0);
      expect(total).toBe(POINTS.raja + POINTS.mantri + POINTS.sipahi);
    }
  });
});

describe("rounds and the end of the game", () => {
  it("deals a new round after a result and finishes after the last", () => {
    const rng = seededRng(3);
    let g = createGame(5, rng);
    for (let round = 1; round <= 5; round++) {
      expect(g.round).toBe(round);
      expect(g.phase).toBe("reveal");
      g = callMantri(g);
      g = makeGuess(g, suspects(g)[0]);
      expect(isLastRound(g)).toBe(round === 5);
      g = nextRound(g, rng);
    }
    expect(g.phase).toBe("finished");
    expect(g.history).toHaveLength(5);
    expect(g.scores.reduce((a, b) => a + b, 0)).toBe(5 * 2300);
    expect(() => nextRound(g)).toThrow(RuleError);
  });

  it("can't skip a round before it's over", () => {
    expect(() => nextRound(fixed())).toThrow(RuleError);
  });

  it("ranks by total and finds every winner on a tie", () => {
    expect(standings([500, 1800, 1800, 0])).toEqual([1, 2, 0, 3]);
    expect(winners([500, 1800, 1800, 0])).toEqual([1, 2]);
    expect(winners([3000, 1800, 1800, 0])).toEqual([0]);
  });
});

describe("what each player can see", () => {
  it("hides the Chor and the Sipahi until the round is over", () => {
    const g = callMantri(fixed());
    for (const seat of [0, 1, 2, 3]) {
      const v = viewFor(g, seat);
      expect(v.myRole).toBe(g.chits[seat]);
      expect(v.rajaSeat).toBe(0);
      expect(v.mantriSeat).toBe(1);
      expect(v.suspects).toEqual([2, 3]);
      expect(v.revealed).toBeNull();
      // Nothing in the view names another seat's hidden chit.
      expect(JSON.stringify(v)).not.toContain(seat === 2 ? "sipahi" : "chor");
    }
  });

  it("keeps the Mantri secret until the Raja calls, except from the Mantri", () => {
    const g = fixed();
    expect(viewFor(g, 0).mantriSeat).toBeNull();
    expect(viewFor(g, 2).mantriSeat).toBeNull();
    expect(viewFor(g, 1).mantriSeat).toBe(1);
  });

  it("shows every chit once the round is over", () => {
    const g = makeGuess(callMantri(fixed()), 3);
    expect(viewFor(g, 2).revealed).toEqual(g.chits);
  });

  it("gives a spectator no chit", () => {
    expect(viewFor(fixed(), null).myRole).toBeNull();
  });
});

describe("bots", () => {
  it("a Mantri bot picks one of the two suspects, both over time", () => {
    const g = callMantri(fixed());
    const rng = seededRng(11);
    const picks = new Set<number>();
    for (let i = 0; i < 50; i++) picks.add(botGuess(viewFor(g, 1), rng));
    expect([...picks].sort()).toEqual([2, 3]);
    expect(() => botGuess(viewFor(g, 2), rng)).toThrow();
  });

  it("Chor and Sipahi bots chat the same lines", () => {
    const g = callMantri(fixed());
    const said = (seat: number) => {
      const rng = seededRng(5);
      return Array.from({ length: 30 }, () => botChatLine(viewFor(g, seat), rng));
    };
    expect(said(2)).toEqual(said(3));
    expect(said(2).some((l) => l !== null)).toBe(true);
    expect(botChatLine(viewFor(fixed(), 2))).toBeNull(); // only during the guess
  });

  it("plays a whole game with 4 bots", () => {
    const rng = seededRng(42);
    let g = createGame(15, rng);
    while (g.phase !== "finished") {
      if (g.phase === "reveal") g = callMantri(g);
      else if (g.phase === "guess") {
        g = makeGuess(g, botGuess(viewFor(g, seatOf(g, "mantri")), rng));
      } else g = nextRound(g, rng);
    }
    expect(g.history).toHaveLength(15);
    expect(winners(g.scores).length).toBeGreaterThan(0);
  });

  it("picks bot names that don't clash with players", () => {
    const names = pickBotNames(3, ["maya", "Subash"], seededRng(1));
    expect(names).toHaveLength(3);
    expect(new Set(names).size).toBe(3);
    expect(names.map((n) => n.toLowerCase())).not.toContain("maya");
  });
});

// Checks that mutation testing (StrykerJS) showed were missing.
describe("edges found by mutation testing", () => {
  it("keeps seat order on a tie wherever the tied seats sit", () => {
    expect(standings([100, 0, 0, 100])).toEqual([0, 3, 1, 2]);
    expect(standings([0, 0, 0, 0])).toEqual([0, 1, 2, 3]);
  });

  it("shows every chit and the round history once the game is finished", () => {
    let g = createGame(5, seededRng(3));
    for (let r = 0; r < 5; r++) {
      g = callMantri(g);
      g = makeGuess(g, suspects(g)[0]);
      g = nextRound(g, seededRng(r));
    }
    expect(g.phase).toBe("finished");
    const v = viewFor(g, 0);
    expect(v.revealed).toEqual(g.chits);
    expect(v.history).toHaveLength(5);
    expect(v.history).toEqual(g.history);
    expect(v.history[0].chits).toHaveLength(4);
    expect(v.history[0].points).toHaveLength(4);
  });

  it("takes bot names from the list, skipping taken ones in any case", () => {
    const names = pickBotNames(3, ["MAYA"], seededRng(2));
    for (const n of names) expect(BOT_NAMES as readonly string[]).toContain(n);
    expect(names).not.toContain("Maya");
  });

  it("falls back to numbered bots once the name list runs out", () => {
    const names = pickBotNames(BOT_NAMES.length + 2, [], seededRng(4));
    expect(names.slice(-2)).toEqual([`Bot ${BOT_NAMES.length + 1}`, `Bot ${BOT_NAMES.length + 2}`]);
    expect(new Set(names.slice(0, BOT_NAMES.length))).toEqual(new Set(BOT_NAMES));
  });

  it("cleans room codes and player names typed in the browser", () => {
    expect(normalizeCode(" ab-c d9e ")).toBe("ABCD");
    expect(normalizeCode("xy")).toBe("XY");
    expect(cleanName("  Ram   Bahadur  ")).toBe("Ram Bahadur");
    expect(cleanName("x".repeat(30))).toHaveLength(16);
    expect(cleanName(42)).toBe("");
  });
});
