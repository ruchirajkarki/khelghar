import { describe, expect, it } from "vitest";
import { BASE, COLUMN_START, ENTRY, HOME, LOOP_END, squareOf } from "./board";
import { chooseMove } from "./bots";
import { seededDice, seededRng } from "./dice";
import { cleanName, NAME_MAX } from "./protocol";
import {
  applyMove,
  applyRoll,
  BOT_LEVELS,
  createGame,
  DEFAULT_RULES,
  describeRules,
  type GameState,
  type LudoRules,
  legalMoves,
  PRESETS,
  presetOf,
  RuleError,
  sanitizeRules,
  standings,
  summarize,
} from "./rules";

function game(rules: Partial<LudoRules> = {}, n = 4): GameState {
  const r = sanitizeRules({ ...DEFAULT_RULES, ...rules, players: n });
  return createGame(
    Array.from({ length: n }, (_, i) => ({ id: String(i), name: `P${i}`, isBot: true })),
    r,
  );
}

/** Put tokens where a test wants them. */
function place(s: GameState, positions: number[][], turn = 0): GameState {
  return {
    ...s,
    turn,
    players: s.players.map((p, i) => ({
      ...p,
      tokens: positions[i] ? [...positions[i]] : p.tokens,
    })),
  };
}

const roll = (s: GameState, v: number) => applyRoll(s, v);

describe("house rules", () => {
  it("cleans anything from outside, falling back to the defaults", () => {
    expect(sanitizeRules(null)).toEqual(DEFAULT_RULES);
    expect(sanitizeRules("junk")).toEqual(DEFAULT_RULES);
    const r = sanitizeRules({
      players: 7,
      tokens: 1,
      enterOn: "five",
      sixAgain: "yes",
      turnSeconds: 17,
      botLevel: "genius",
      blocks: true,
      tokensExtra: 3,
    });
    expect(r).toEqual({ ...DEFAULT_RULES, blocks: true });
    expect(sanitizeRules({ turnSeconds: 0 }).turnSeconds).toBe(0);
    expect(sanitizeRules({ tokens: 2, players: 3, enterOn: "oneOrSix" })).toMatchObject({
      tokens: 2,
      players: 3,
      enterOn: "oneOrSix",
    });
  });

  it("only allows partners with four players", () => {
    expect(sanitizeRules({ players: 4, teams: true }).teams).toBe(true);
    expect(sanitizeRules({ players: 3, teams: true }).teams).toBe(false);
    expect(sanitizeRules({ players: 2, teams: true }).teams).toBe(false);
  });

  it("keeps a base's values for anything not given", () => {
    const base = { ...DEFAULT_RULES, blocks: true, tokens: 3 as const };
    expect(sanitizeRules({ safeSquares: false }, base)).toEqual({ ...base, safeSquares: false });
  });

  it("has presets that are already clean, and recognises them", () => {
    for (const p of PRESETS) {
      expect(sanitizeRules(p.rules)).toEqual(p.rules);
      expect(presetOf(p.rules)).toBe(p.id);
    }
    expect(presetOf({ ...DEFAULT_RULES, players: 2, botLevel: "hard", turnSeconds: 0 })).toBe(
      "classic",
    );
    expect(presetOf({ ...DEFAULT_RULES, safeSquares: false })).toBeNull();
  });

  it("describes the rules in plain lines", () => {
    const d = describeRules(DEFAULT_RULES).join(" ");
    expect(d).toContain("A 6 brings a token out.");
    expect(d).toContain("third 6");
    expect(d).toContain("safe");
    expect(d).toContain("Exact roll");
    expect(d).toContain("First side home wins.");
    const e = describeRules({
      ...DEFAULT_RULES,
      teams: true,
      enterOn: "oneOrSix",
      sixAgain: false,
      captureBonus: false,
      homeBonus: false,
      safeSquares: false,
      blocks: true,
      exactFinish: false,
      captureToEnter: true,
      turnSeconds: 0,
    }).join(" ");
    expect(e).toContain("Partners");
    expect(e).toContain("A 1 or a 6");
    expect(e).toContain("No extra roll on a 6.");
    expect(e).not.toContain("Another roll");
    expect(e).toContain("No safe squares.");
    expect(e).toContain("block");
    expect(e).toContain("Any roll that gets home");
    expect(e).toContain("Capture someone");
    expect(e).toContain("No turn clock.");
    expect(e).not.toContain("First side home");
  });
});

describe("setting up", () => {
  it("seats 2 players opposite, 3 or 4 clockwise, all tokens in the yard", () => {
    expect(game({}, 2).players.map((p) => p.corner)).toEqual([0, 2]);
    expect(game({}, 3).players.map((p) => p.corner)).toEqual([0, 1, 2]);
    const g = game({ tokens: 3 }, 4);
    expect(g.players.map((p) => p.corner)).toEqual([0, 1, 2, 3]);
    expect(g.players[0].tokens).toEqual([BASE, BASE, BASE]);
    expect(g.phase).toBe("roll");
    expect(g.turn).toBe(0);
  });

  it("refuses too few or too many players, and partners without four", () => {
    expect(() => createGame([{ id: "a", name: "a", isBot: false }], DEFAULT_RULES)).toThrow(
      RuleError,
    );
    const three = Array.from({ length: 3 }, (_, i) => ({ id: `${i}`, name: "x", isBot: true }));
    expect(() => createGame(three, { ...DEFAULT_RULES, teams: true })).toThrow(RuleError);
  });
});

describe("coming out of the yard", () => {
  it("needs a 6 by default; anything else passes the turn", () => {
    let g = game({}, 2);
    g = roll(g, 5);
    expect(g.lastRoll).toEqual({ player: 0, value: 5, outcome: "none" });
    expect(g.turn).toBe(1);
    expect(g.phase).toBe("roll");
    g = roll(g, 6);
    expect(g.phase).toBe("move");
    expect(g.legal).toHaveLength(1); // four tokens in the yard: one move
    expect(g.legal[0]).toMatchObject({ from: BASE, to: 0, entered: true, path: [0] });
  });

  it("with oneOrSix, a 1 brings a token out too", () => {
    let g = game({ enterOn: "oneOrSix" }, 2);
    g = roll(g, 1);
    expect(g.phase).toBe("move");
    g = applyMove(g, 0);
    expect(g.players[0].tokens[0]).toBe(0);
    expect(g.turn).toBe(1); // a 1 gives no extra roll
    g = roll(g, 2);
    expect(g.lastRoll?.outcome).toBe("none");
  });

  it("can't come out onto a rival's block on the start square", () => {
    let g = game({ blocks: true }, 4);
    // Player 1's tokens on player 0's start square (square 0) = their position 39.
    g = place(g, [
      [BASE, BASE, BASE, BASE],
      [39, 39, BASE, BASE],
    ]);
    expect(legalMoves(g, 0, 6)).toEqual([]);
  });
});

describe("moving", () => {
  it("walks the rolled number of squares and passes the turn", () => {
    let g = place(game({}, 2), [[10, BASE, BASE, BASE]]);
    g = roll(g, 4);
    // Only one token can move, but the rules still wait for the move.
    expect(g.phase).toBe("move");
    g = applyMove(g, 0);
    expect(g.players[0].tokens[0]).toBe(14);
    expect(g.lastMove?.path).toEqual([11, 12, 13, 14]);
    expect(g.turn).toBe(1);
    expect(g.moves).toBe(1);
    expect(g.rolls).toBe(1);
  });

  it("lists tokens on the same position once", () => {
    const g = place(game({}, 2), [[10, 10, 20, BASE]]);
    const moves = legalMoves(g, 0, 3);
    expect(moves.map((m) => m.from)).toEqual([10, 20]);
    // Either token on 10 can be named.
    const after = applyMove(roll(g, 3), 1);
    expect(after.players[0].tokens).toEqual([10, 13, 20, BASE]);
  });

  it("turns into the home column after square 50 and reaches home on an exact roll", () => {
    let g = place(game({}, 2), [[48, BASE, BASE, BASE]]);
    g = applyMove(roll(g, 5), 0);
    expect(g.lastMove?.path).toEqual([49, 50, COLUMN_START, COLUMN_START + 1, COLUMN_START + 2]);
    g = place(game({}, 2), [[COLUMN_START + 2, 30, HOME, HOME]]);
    expect(legalMoves(g, 0, 6).map((m) => m.from)).toEqual([30]); // 6 overshoots home
    const home = legalMoves(g, 0, 3).find((m) => m.from === COLUMN_START + 2)!;
    expect(home).toMatchObject({ to: HOME, home: true });
  });

  it("without exact finish, a bigger roll still gets home", () => {
    const g = place(game({ exactFinish: false }, 2), [[COLUMN_START + 2, BASE, BASE, BASE]]);
    const m = legalMoves(g, 0, 6)[0];
    expect(m).toMatchObject({ to: HOME, home: true });
    expect(m.path.at(-1)).toBe(HOME);
    expect(m.path).toHaveLength(3);
  });

  it("refuses moves out of turn or of tokens that can't move", () => {
    let g = place(game({}, 2), [[10, BASE, BASE, BASE]]);
    expect(() => applyMove(g, 0)).toThrow(RuleError);
    g = roll(g, 3);
    expect(() => roll(g, 3)).toThrow(RuleError);
    expect(() => applyMove(g, 1)).toThrow(RuleError);
    expect(() => applyMove(g, 9)).toThrow(RuleError);
    expect(() => applyRoll(game(), 7)).toThrow(RuleError);
    expect(() => applyRoll(game(), 0)).toThrow(RuleError);
    expect(() => applyRoll(game(), 2.5)).toThrow(RuleError);
  });
});

describe("captures and safe squares", () => {
  it("landing on a rival sends them back to the yard and gives another roll", () => {
    // Player 1 (corner 2) at their position 4 = square 30. Player 0 at 27 rolls 3.
    let g = place(game({}, 2), [
      [27, BASE, BASE, BASE],
      [4, BASE, BASE, BASE],
    ]);
    expect(squareOf(2, 4)).toBe(30);
    g = applyMove(roll(g, 3), 0);
    expect(g.lastMove?.captures).toEqual([{ player: 1, token: 0 }]);
    expect(g.players[1].tokens[0]).toBe(BASE);
    expect(g.players[0].captures).toBe(1);
    expect(g.players[1].lost).toBe(1);
    expect(g.turn).toBe(0);
    expect(g.again).toBe(true);
    expect(g.phase).toBe("roll");
  });

  it("without the capture bonus, the turn passes after a capture", () => {
    let g = place(game({ captureBonus: false }, 2), [
      [27, BASE, BASE, BASE],
      [4, BASE, BASE, BASE],
    ]);
    g = applyMove(roll(g, 3), 0);
    expect(g.players[1].tokens[0]).toBe(BASE);
    expect(g.turn).toBe(1);
  });

  it("nobody is captured on a start or star square, unless safe squares are off", () => {
    // Square 8 is a star. Player 1 (corner 2) stands there at position 34.
    const setup = (rules: Partial<LudoRules>) =>
      place(game(rules, 2), [
        [5, BASE, BASE, BASE],
        [34, BASE, BASE, BASE],
      ]);
    expect(squareOf(2, 34)).toBe(8);
    expect(legalMoves(setup({}), 0, 3)[0].captures).toEqual([]);
    expect(legalMoves(setup({ safeSquares: false }), 0, 3)[0].captures).toHaveLength(1);
    // Coming out onto your start square: safe by default, a capture with safe squares off.
    const start = (rules: Partial<LudoRules>) =>
      place(game(rules, 2), [
        [BASE, BASE, BASE, BASE],
        [26, BASE, BASE, BASE],
      ]);
    expect(legalMoves(start({}), 0, 6)[0].captures).toEqual([]);
    expect(legalMoves(start({ safeSquares: false }), 0, 6)[0].captures).toHaveLength(1);
  });

  it("captures every rival token on the square when blocks are off", () => {
    const g = place(game({}, 2), [
      [27, BASE, BASE, BASE],
      [4, 4, BASE, BASE],
    ]);
    expect(legalMoves(g, 0, 3)[0].captures).toHaveLength(2);
  });

  it("never captures your own tokens", () => {
    const g = place(game({}, 2), [[10, 13, BASE, BASE]]);
    expect(legalMoves(g, 0, 3)[0].captures).toEqual([]);
  });
});

describe("blocks", () => {
  const setup = (rules: Partial<LudoRules>) =>
    // Player 1 (corner 2) has two tokens on square 30 (their position 4).
    place(game(rules, 2), [
      [27, 20, BASE, BASE],
      [4, 4, BASE, BASE],
    ]);

  it("two rival tokens on a square can't be passed or landed on", () => {
    const g = setup({ blocks: true });
    expect(legalMoves(g, 0, 3).map((m) => m.from)).toEqual([20]); // 27 can't land on 30
    expect(legalMoves(g, 0, 5).map((m) => m.from)).toEqual([20]); // nor pass it
    expect(legalMoves(g, 0, 2).map((m) => m.from)).toEqual([27, 20]); // stopping short is fine
  });

  it("your own pair doesn't stop you", () => {
    const g = place(game({ blocks: true }, 2), [[10, 12, 12, BASE]]);
    expect(legalMoves(g, 0, 4).map((m) => m.from)).toContain(10);
  });

  it("with blocks off, pairs can be passed", () => {
    const g = setup({});
    expect(legalMoves(g, 0, 5).map((m) => m.from)).toEqual([27, 20]);
  });
});

describe("extra rolls", () => {
  it("a 6 rolls again; a third 6 in a row is not played", () => {
    let g = place(game({}, 2), [[10, BASE, BASE, BASE]]);
    g = applyMove(roll(g, 6), 0);
    expect(g.turn).toBe(0);
    expect(g.sixesInRow).toBe(1);
    g = applyMove(roll(g, 6), 1);
    expect(g.sixesInRow).toBe(2);
    const before = g.players[0].tokens;
    g = roll(g, 6);
    expect(g.lastRoll?.outcome).toBe("threeSixes");
    expect(g.players[0].tokens).toEqual(before);
    expect(g.turn).toBe(1);
    expect(g.sixesInRow).toBe(0);
  });

  it("without the three-sixes rule, sixes keep coming", () => {
    let g = place(game({ threeSixes: false }, 2), [[10, BASE, BASE, BASE]]);
    for (let i = 0; i < 4; i++) {
      g = roll(g, 6);
      expect(g.phase).toBe("move");
      g = applyMove(g, g.legal[0].token);
      expect(g.turn).toBe(0);
    }
  });

  it("without sixAgain, a 6 passes the turn like any roll", () => {
    let g = place(game({ sixAgain: false }, 2), [[10, BASE, BASE, BASE]]);
    g = applyMove(roll(g, 6), 0);
    expect(g.turn).toBe(1);
    // A 6 with nothing to move also passes.
    let h = place(game({ sixAgain: false, blocks: true }, 4), [
      [BASE, BASE, BASE, BASE],
      [39, 39],
    ]);
    h = roll(h, 6);
    expect(h.turn).toBe(1);
  });

  it("a 6 with nothing to move still rolls again", () => {
    let g = place(game({ blocks: true }, 4), [
      [BASE, BASE, BASE, BASE],
      [39, 39],
    ]);
    g = roll(g, 6);
    expect(g.lastRoll?.outcome).toBe("none");
    expect(g.turn).toBe(0);
    expect(g.again).toBe(true);
  });

  it("the 6 streak resets after a non-6 extra roll", () => {
    let g = place(game({}, 2), [
      [24, 10, BASE, BASE],
      [4, BASE, BASE, BASE],
    ]);
    g = applyMove(roll(g, 6), 1); // 10 -> 16, sixes 1
    expect(g.sixesInRow).toBe(1);
    g = applyMove(roll(g, 6), 0); // 24 -> 30, captures (square 30), sixes 2
    expect(g.sixesInRow).toBe(2);
    expect(g.lastMove?.captures).toHaveLength(1);
    g = applyMove(roll(g, 2), 0); // a 2: no capture, turn passes
    expect(g.turn).toBe(1);
    expect(g.sixesInRow).toBe(0);
  });

  it("reaching home rolls again, unless the home bonus is off", () => {
    let g = place(game({}, 2), [[COLUMN_START + 3, 10, BASE, BASE]]);
    g = applyMove(roll(g, 2), 0);
    expect(g.players[0].tokens[0]).toBe(HOME);
    expect(g.turn).toBe(0);
    let h = place(game({ homeBonus: false }, 2), [[COLUMN_START + 3, 10, BASE, BASE]]);
    h = applyMove(roll(h, 2), 0);
    expect(h.turn).toBe(1);
  });
});

describe("capture before going home", () => {
  it("goes round again past the home column until the side has captured", () => {
    let g = place(game({ captureToEnter: true }, 2), [[48, BASE, BASE, BASE]]);
    g = applyMove(roll(g, 5), 0);
    expect(g.lastMove?.path).toEqual([49, 50, LOOP_END, 0, 1]);
    expect(g.players[0].tokens[0]).toBe(1);
  });

  it("after a capture the column opens", () => {
    let g = place(game({ captureToEnter: true }, 2), [[48, BASE, BASE, BASE]]);
    g = { ...g, players: g.players.map((p, i) => (i === 0 ? { ...p, captures: 1 } : p)) };
    g = applyMove(roll(g, 5), 0);
    expect(g.players[0].tokens[0]).toBe(COLUMN_START + 2);
  });

  it("a partner's capture opens it for the team", () => {
    let g = place(game({ captureToEnter: true, teams: true }, 4), [[48, BASE, BASE, BASE]]);
    g = { ...g, players: g.players.map((p, i) => (i === 2 ? { ...p, captures: 1 } : p)) };
    expect(legalMoves(g, 0, 3)[0].to).toBe(COLUMN_START);
  });

  it("is off by default", () => {
    const g = place(game({}, 2), [[ENTRY, BASE, BASE, BASE]]);
    expect(legalMoves(g, 0, 1)[0].to).toBe(COLUMN_START);
  });
});

describe("winning", () => {
  it("first side home wins and the game ends; the rest are ranked by progress", () => {
    let g = place(game({ tokens: 2 }, 3), [
      [HOME, COLUMN_START + 4],
      [10, 30],
      [BASE, 5],
    ]);
    g = applyMove(roll(g, 1), 1);
    expect(g.phase).toBe("finished");
    expect(g.winners).toEqual([0]);
    expect(g.finishOrder).toEqual([0, 1, 2]);
    const rows = standings(g);
    expect(rows.map((r) => [r.player, r.place, r.home])).toEqual([
      [0, 1, 2],
      [1, 2, 0],
      [2, 3, 0],
    ]);
    expect(summarize(g)).toMatchObject({ winners: [0], rolls: 1 });
    expect(() => roll(g, 3)).toThrow(RuleError);
  });

  it("playing for places, a finished side sits out until one side is left", () => {
    let g = place(game({ tokens: 2, playForPlaces: true }, 3), [
      [HOME, COLUMN_START + 4],
      [COLUMN_START + 4, HOME],
      [BASE, 5],
    ]);
    g = applyMove(roll(g, 1), 1);
    expect(g.phase).toBe("roll");
    expect(g.players[0].place).toBe(1);
    expect(g.turn).toBe(1); // no extra roll for a finished side
    g = applyMove(roll(g, 1), 0);
    expect(g.phase).toBe("finished");
    expect(g.finishOrder).toEqual([0, 1, 2]);
    expect(g.winners).toEqual([0]);
  });

  it("the turn skips a finished side", () => {
    let g = place(game({ tokens: 2, playForPlaces: true }, 3), [
      [HOME, COLUMN_START + 4],
      [10, 20],
      [10, 20],
    ]);
    g = applyMove(roll(g, 1), 1); // player 0 finishes
    expect(g.turn).toBe(1);
    g = roll(g, 1);
    g = applyMove(g, g.legal[0].token);
    expect(g.turn).toBe(2);
    g = roll(g, 1);
    g = applyMove(g, g.legal[0].token);
    expect(g.turn).toBe(1);
  });
});

describe("partners", () => {
  it("never capture each other", () => {
    // Player 2 (corner 2, partner of 0) on square 30 (their position 4).
    const g = place(game({ teams: true }, 4), [[27], [], [4]]);
    expect(legalMoves(g, 0, 3)[0].captures).toEqual([]);
    const solo = place(game({}, 4), [[27], [], [4]]);
    expect(legalMoves(solo, 0, 3)[0].captures).toHaveLength(1);
  });

  it("a player whose tokens are all home moves their partner's", () => {
    let g = place(game({ teams: true, tokens: 2 }, 4), [
      [HOME, COLUMN_START + 4],
      [BASE, BASE],
      [10, 20],
      [BASE, BASE],
    ]);
    g = applyMove(roll(g, 1), 1);
    expect(g.players[0].place).toBe(1);
    expect(g.phase).toBe("roll");
    expect(g.turn).toBe(0); // home bonus
    g = roll(g, 3);
    expect(g.legal.every((m) => m.owner === 2 && m.player === 0)).toBe(true);
    g = applyMove(g, 0);
    expect(g.players[2].tokens).toEqual([13, 20]);
  });

  it("win together when both have every token home", () => {
    let g = place(game({ teams: true, tokens: 2 }, 4), [
      [HOME, HOME],
      [10, 10],
      [HOME, COLUMN_START + 4],
      [10, 10],
    ]);
    g = applyMove(roll(g, 1), 1);
    expect(g.phase).toBe("finished");
    expect(g.winners).toEqual([0, 2]);
    const rows = standings(g);
    expect(rows.filter((r) => r.place === 1).map((r) => r.player)).toEqual([0, 2]);
    expect(rows.filter((r) => r.place === 2).map((r) => r.player)).toEqual([1, 3]);
  });
});

describe("edge cases, rule descriptions and protocol helpers", () => {
  it("cleans player names to single spaces and caps length", () => {
    expect(cleanName(null)).toBe("");
    expect(cleanName(42)).toBe("");
    expect(cleanName("   Aarav   Shrestha  ")).toBe("Aarav Shrestha");
    expect(cleanName("x".repeat(NAME_MAX + 10))).toHaveLength(NAME_MAX);
  });

  it("covers every toggle branch in describeRules", () => {
    const off = describeRules({
      ...DEFAULT_RULES,
      sixAgain: false,
      captureBonus: false,
      homeBonus: false,
      safeSquares: false,
      exactFinish: false,
      playForPlaces: true,
      turnSeconds: 0,
    }).join(" | ");
    expect(off).toContain("No extra roll on a 6.");
    expect(off).not.toContain("Another roll for");
    expect(off).toContain("No safe squares.");
    expect(off).toContain("Any roll that gets home will do.");
    expect(off).toContain("Play on for every place.");
    expect(off).toContain("No turn clock.");

    const capOnly = describeRules({
      ...DEFAULT_RULES,
      threeSixes: false,
      captureBonus: true,
      homeBonus: false,
      blocks: true,
      captureToEnter: true,
      turnSeconds: 15,
    }).join(" | ");
    expect(capOnly).toContain("A 6 rolls again.");
    expect(capOnly).not.toContain("third 6");
    expect(capOnly).toContain("Another roll for a capture.");
    expect(capOnly).toContain("Two tokens of one colour on a square block it.");
    expect(capOnly).toContain("Capture someone before your tokens may go home.");
    expect(capOnly).toContain("15 seconds a turn.");

    const homeOnly = describeRules({
      ...DEFAULT_RULES,
      captureBonus: false,
      homeBonus: true,
    }).join(" | ");
    expect(homeOnly).toContain("Another roll for reaching home.");
  });

  it("validates player counts, team setup, roll values and move calls", () => {
    expect(() => createGame([{ id: "0", name: "A", isBot: false }], DEFAULT_RULES)).toThrow(
      RuleError,
    );
    expect(() =>
      createGame(
        Array.from({ length: 5 }, (_, i) => ({ id: String(i), name: `P${i}`, isBot: false })),
        DEFAULT_RULES,
      ),
    ).toThrow(RuleError);
    expect(() =>
      createGame(
        Array.from({ length: 3 }, (_, i) => ({ id: String(i), name: `P${i}`, isBot: false })),
        { ...DEFAULT_RULES, teams: true },
      ),
    ).toThrow(RuleError);

    const g = game({}, 2);
    expect(() => applyRoll(g, 0)).toThrow(RuleError);
    expect(() => applyRoll(g, 7)).toThrow(RuleError);
    expect(() => applyRoll(g, 2.5)).toThrow(RuleError);
    expect(() => applyMove(g, 0)).toThrow(RuleError);

    const m = roll(place(g, [[10, 10, BASE, BASE]]), 3);
    expect(() => applyMove(m, -1)).toThrow(RuleError);
    expect(() => applyMove(m, 9)).toThrow(RuleError);
    expect(() => applyMove(m, 2)).toThrow(RuleError);
    // Picking the second token sharing square 10 moves token 1, not token 0.
    const movedSecond = applyMove(m, 1);
    expect(movedSecond.players[0].tokens).toEqual([10, 13, BASE, BASE]);
  });

  it("allows overshooting HOME when exactFinish is off and refuses when on", () => {
    const exact = place(game({ exactFinish: true }, 2), [[COLUMN_START + 3, BASE, BASE, BASE]]);
    expect(legalMoves(exact, 0, 5)).toEqual([]);

    const loose = place(game({ exactFinish: false }, 2), [[COLUMN_START + 3, BASE, BASE, BASE]]);
    const moves = legalMoves(loose, 0, 5);
    expect(moves).toHaveLength(1);
    expect(moves[0].to).toBe(HOME);
    expect(moves[0].home).toBe(true);
  });

  it("breaks standings ties by seat order", () => {
    const g = place(game({ tokens: 2 }, 3), [
      [10, BASE],
      [10, BASE],
      [25, BASE],
    ]);
    const rows = standings(g);
    expect(rows.map((r) => [r.player, r.place])).toEqual([
      [2, 1],
      [0, 2],
      [1, 3],
    ]);
  });
});

/** Play a whole game with bots; returns the final state. */
function playOut(rules: Partial<LudoRules>, n: number, seed: number, levels?: string[]) {
  const dice = seededDice(seed);
  const rng = seededRng(seed + 1);
  let g = game(rules, n);
  let steps = 0;
  while (g.phase !== "finished") {
    if (++steps > 20_000) throw new Error(`game ${seed} never ended`);
    if (g.phase === "roll") g = applyRoll(g, dice());
    else {
      const level = (levels?.[g.turn] ?? g.rules.botLevel) as LudoRules["botLevel"];
      g = applyMove(g, chooseMove(g, level, rng));
    }
  }
  return g;
}

describe("all-bot games", () => {
  it("always finish, with every rule combination we try", () => {
    const rng = seededRng(99);
    const flip = () => rng() < 0.5;
    for (let seed = 1; seed <= 60; seed++) {
      const n = ([2, 3, 4] as const)[seed % 3];
      const rules: Partial<LudoRules> = {
        tokens: ([2, 3, 4] as const)[Math.floor(rng() * 3)],
        enterOn: flip() ? "six" : "oneOrSix",
        sixAgain: flip(),
        threeSixes: flip(),
        captureBonus: flip(),
        homeBonus: flip(),
        safeSquares: flip(),
        blocks: flip(),
        exactFinish: flip(),
        captureToEnter: flip(),
        playForPlaces: flip(),
        teams: n === 4 && flip(),
        botLevel: BOT_LEVELS[seed % 3],
      };
      const g = playOut(rules, n, seed);
      expect(g.phase).toBe("finished");
      expect(g.winners.length).toBeGreaterThan(0);
      const winner = g.players[g.winners[0]];
      expect(winner.tokens.every((t) => t === HOME)).toBe(true);
      // Tokens never end anywhere strange.
      for (const p of g.players)
        for (const t of p.tokens) expect(t === BASE || (t >= 0 && t <= HOME)).toBe(true);
    }
  });

  it("finish with the default rules for every player count and bot level", () => {
    for (const n of [2, 3, 4]) {
      for (const level of BOT_LEVELS) {
        const g = playOut({ botLevel: level }, n, n * 10 + level.length);
        expect(g.phase).toBe("finished");
        expect(g.finishOrder).toHaveLength(n);
      }
    }
  });

  it("hard bots beat easy bots most of the time", () => {
    let hardWins = 0;
    const games = 80;
    for (let seed = 0; seed < games; seed++) {
      // Swap who goes first every other game.
      const hardFirst = seed % 2 === 0;
      const g = playOut({}, 2, 1000 + seed, hardFirst ? ["hard", "easy"] : ["easy", "hard"]);
      const hardSeat = hardFirst ? 0 : 1;
      if (g.winners[0] === hardSeat) hardWins++;
    }
    expect(hardWins / games).toBeGreaterThan(0.7);
  });
});
