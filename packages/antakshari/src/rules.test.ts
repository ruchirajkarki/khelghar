import { describe, expect, it } from "vitest";
import { cleanName, NAME_MAX } from "./protocol";
import {
  castVote,
  cleanSettings,
  closeVote,
  createGame,
  DEFAULT_SETTINGS,
  finish,
  finishSong,
  type GameState,
  nextTurn,
  RuleError,
  removePlayer,
  type Settings,
  singerSeat,
  standings,
  startSinging,
  tooSlow,
  voteDecision,
  votesNeeded,
  winnersOf,
} from "./rules";
import { TURN_TIMING } from "./timing";

const settings = (s: Partial<Settings> = {}): Settings => ({ ...DEFAULT_SETTINGS, ...s });
const fixed = () => 0;

/** Sing a song that counts (everyone votes yes) and move to the next turn. */
function goodSong(g: GameState, end: string, voters: number[]) {
  g = startSinging(g, g.choices[0]);
  g = finishSong(g, end, voters);
  for (const v of g.voters) g = castVote(g, v, true);
  return nextTurn(closeVote(g));
}

describe("settings", () => {
  it("defaults to 10 s, 3 lives, 5 rounds, half the votes", () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      thinkSeconds: 10,
      lives: 3,
      rounds: 5,
      threshold: "half",
    });
  });
  it("keeps known choices and drops anything else", () => {
    expect(cleanSettings({ thinkSeconds: 15, lives: 1, alphabet: "latin" })).toMatchObject({
      thinkSeconds: 15,
      lives: 1,
      alphabet: "latin",
      rounds: 5,
    });
    expect(cleanSettings({ thinkSeconds: 999, lives: -1, threshold: "nope" })).toEqual(
      DEFAULT_SETTINGS,
    );
    expect(cleanSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
});

describe("a turn", () => {
  it("needs two singers", () => {
    expect(() => createGame([0])).toThrow(RuleError);
  });

  it("a counted song scores and passes its last letter on", () => {
    let g = createGame([0, 1, 2], settings({ alphabet: "devanagari" }), fixed);
    expect(g.phase).toBe("think");
    expect(g.choices).toHaveLength(1);
    g = startSinging(g);
    expect(g.phase).toBe("sing");
    g = finishSong(g, "म", [0, 1, 2]);
    expect(g.voters).toEqual([1, 2]);
    expect(g.endLetter).toBe("म");
    g = castVote(g, 1, true);
    expect(voteDecision(g)).toBe("counted"); // 1 of 2 is half
    g = closeVote(g);
    expect(g.last).toMatchObject({ seat: 0, outcome: "counted", endLetter: "म" });
    expect(g.players[0].songs).toBe(1);
    expect(g.choices).toEqual(["म"]);
    g = nextTurn(g);
    expect(singerSeat(g)).toBe(1);
  });

  it("uses the letter the singer names (folded by sound)", () => {
    let g = createGame([0, 1], settings(), fixed);
    g = startSinging(g);
    g = finishSong(g, "श", [0, 1]);
    expect(g.endLetter).toBe("स");
    g = closeVote(g); // nobody voted: counts
    expect(g.choices).toEqual(["स"]);
  });

  it("an ambiguous ending lets the next singer pick", () => {
    let g = createGame([0, 1], settings(), fixed);
    g = startSinging(g);
    g = finishSong(g, "ज्ञ", [1]);
    g = nextTurn(closeVote(g));
    expect(g.choices).toEqual(["ज्ञ", "ग", "ज"]);
    expect(() => startSinging(g)).toThrow(RuleError);
    expect(() => startSinging(g, "म")).toThrow(RuleError);
    g = startSinging(g, "ग");
    expect(g.letter).toBe("ग");
  });

  it("a song voted down costs a life and the same letter goes on", () => {
    let g = createGame([0, 1, 2], settings({ threshold: "most" }), fixed);
    const letter = g.choices[0];
    g = finishSong(startSinging(g), "र", [1, 2]);
    g = castVote(g, 1, false);
    expect(voteDecision(g)).toBe("voted-down"); // needs 2 of 2 now
    g = closeVote(g);
    expect(g.last?.outcome).toBe("voted-down");
    expect(g.players[0].lives).toBe(2);
    expect(g.choices).toEqual([letter]);
  });

  it("no song in time costs a life", () => {
    let g = createGame([0, 1], settings(), fixed);
    g = tooSlow(g);
    expect(g.last?.outcome).toBe("too-slow");
    expect(g.players[0].lives).toBe(2);
    expect(g.phase).toBe("result");
  });

  it("only voters vote, only during the vote", () => {
    let g = createGame([0, 1, 2], settings(), fixed);
    expect(() => castVote(g, 1, true)).toThrow(RuleError);
    g = finishSong(startSinging(g), null, [0, 1, 2]);
    expect(() => castVote(g, 0, true)).toThrow(RuleError);
    expect(() => finishSong(g, "म", [1])).toThrow(RuleError);
  });

  it("rejects an ending letter from the other alphabet", () => {
    const g = startSinging(createGame([0, 1], settings({ alphabet: "latin" }), fixed));
    expect(() => finishSong(g, "म", [1])).toThrow(RuleError);
    expect(finishSong(g, "m", [1]).endLetter).toBe("M");
  });
});

describe("votes needed", () => {
  it("half, most, everyone", () => {
    expect(votesNeeded("half", 4)).toBe(2);
    expect(votesNeeded("most", 4)).toBe(3);
    expect(votesNeeded("all", 4)).toBe(4);
    expect(votesNeeded("half", 1)).toBe(1);
    expect(votesNeeded("half", 0)).toBe(0);
  });
  it("silence counts as yes when the vote closes", () => {
    let g = createGame([0, 1, 2, 3], settings({ threshold: "all" }), fixed);
    g = finishSong(startSinging(g), "म", [1, 2, 3]);
    g = castVote(g, 1, true);
    expect(voteDecision(g)).toBeNull();
    expect(closeVote(g).last?.outcome).toBe("counted");
  });
});

describe("the end", () => {
  it("out of lives means out; the last singer in wins", () => {
    let g = createGame([0, 1, 2], settings({ lives: 1 }), fixed);
    g = nextTurn(tooSlow(g)); // seat 0 out
    expect(g.players[0].out).toBe(true);
    expect(singerSeat(g)).toBe(1);
    g = nextTurn(tooSlow(g)); // seat 1 out
    expect(g.phase).toBe("finished");
    expect(g.winners).toEqual([2]);
  });

  it("skips singers who are out", () => {
    let g = createGame([0, 1, 2], settings({ lives: 1 }), fixed);
    g = nextTurn(tooSlow(g)); // 0 out
    g = goodSong(g, "म", [0, 1, 2]); // 1 sings
    g = goodSong(g, "न", [0, 1, 2]); // 2 sings
    expect(singerSeat(g)).toBe(1);
    expect(g.round).toBe(2);
  });

  it("ends after the last round; most songs win, then most lives", () => {
    let g = createGame([0, 1], settings({ rounds: 3 }), fixed);
    g = goodSong(g, "म", [0, 1]); // 0: 1 song
    g = nextTurn(tooSlow(g)); // 1: a life lost
    g = goodSong(g, "न", [0, 1]); // 0: 2
    g = goodSong(g, "क", [0, 1]); // 1: 1
    g = goodSong(g, "ग", [0, 1]); // 0: 3
    expect(g.phase).toBe("think");
    g = goodSong(g, "ल", [0, 1]); // 1: 2, round 3 done
    expect(g.phase).toBe("finished");
    expect(g.winners).toEqual([0]);
  });

  it("a tie on songs goes to lives, then is shared", () => {
    const g = createGame([0, 1], settings(), fixed);
    const tied = { ...g, players: g.players.map((p) => ({ ...p, songs: 2 })) };
    expect(winnersOf(tied)).toEqual([0, 1]);
    tied.players[1].lives = 1;
    expect(winnersOf(tied)).toEqual([0]);
  });
});

describe("leaving", () => {
  it("a singer who leaves ends their turn without losing a life; the letter goes on", () => {
    let g = createGame([0, 1, 2], settings(), fixed);
    g = startSinging(g);
    const letter = g.letter;
    g = removePlayer(g, 0);
    expect(g.phase).toBe("result");
    expect(g.last?.outcome).toBe("left");
    expect(g.choices).toEqual([letter]);
    g = nextTurn(g);
    expect(singerSeat(g)).toBe(1);
  });

  it("a voter who leaves stops counting", () => {
    let g = createGame([0, 1, 2], settings({ threshold: "all" }), fixed);
    g = finishSong(startSinging(g), "म", [1, 2]);
    g = castVote(g, 1, true);
    g = removePlayer(g, 2);
    expect(g.voters).toEqual([1]);
    expect(voteDecision(g)).toBe("counted");
  });

  it("the game ends when one singer is left", () => {
    let g = createGame([0, 1], settings(), fixed);
    g = removePlayer(g, 1);
    g = nextTurn(tooSlow(g));
    expect(g.phase).toBe("finished");
    expect(g.winners).toEqual([0]);
  });

  it("ignores unknown, already-left or finished-game removals, and keeps choices during think", () => {
    let g = createGame([0, 1, 2], settings(), fixed);
    g = finishSong(startSinging(g), "ज्ञ", [1, 2]);
    g = nextTurn(closeVote(g));
    expect(g.choices).toEqual(["ज्ञ", "ग", "ज"]);
    expect(removePlayer(g, 99)).toBe(g);
    g = removePlayer(g, 1);
    expect(g.phase).toBe("result");
    expect(g.choices).toEqual(["ज्ञ", "ग", "ज"]);
    expect(removePlayer(g, 1)).toBe(g);
    const done = finish(g);
    expect(removePlayer(done, 0)).toBe(done);
  });

  it("removes a singer during vote and keeps the sung letter", () => {
    let g = createGame([0, 1, 2], settings(), fixed);
    const letter = g.choices[0];
    g = finishSong(startSinging(g), "र", [1, 2]);
    g = castVote(g, 1, true);
    g = removePlayer(g, 0);
    expect(g.phase).toBe("result");
    expect(g.last?.outcome).toBe("left");
    expect(g.choices).toEqual([letter]);
    expect(g.voters).toEqual([]);
  });
});

describe("protocol, timing, phase guards and standings", () => {
  it("cleans player names and exposes positive turn timings", () => {
    expect(cleanName("  Asha   Rai  ")).toBe("Asha Rai");
    expect(cleanName("A".repeat(30))).toHaveLength(NAME_MAX);
    expect(cleanName(42)).toBe("");
    expect(TURN_TIMING.singMs).toBeGreaterThan(TURN_TIMING.voteMs);
    expect(TURN_TIMING.resultMs).toBeGreaterThan(0);
  });

  it("preserves custom base settings when input fields are invalid", () => {
    const base = settings({
      alphabet: "latin",
      thinkSeconds: 20,
      lives: 5,
      rounds: 10,
      threshold: "all",
    });
    expect(
      cleanSettings(
        { alphabet: "bad", thinkSeconds: 7, lives: 9, rounds: 4, threshold: "bad" },
        base,
      ),
    ).toEqual(base);
  });

  it("rejects duplicate seats and invalid phase transitions", () => {
    expect(() => createGame([0, 0])).toThrow(RuleError);
    const g = createGame([0, 1], settings(), fixed);
    expect(() => closeVote(g)).toThrow(RuleError);
    expect(() => nextTurn(g)).toThrow(RuleError);
    expect(voteDecision(g)).toBeNull();
    const singing = startSinging(g);
    expect(() => startSinging(singing)).toThrow(RuleError);
    expect(() => tooSlow(singing)).toThrow(RuleError);
  });

  it("decides unanimous down-votes, random letter after null ending, and voted-down tallies", () => {
    let g = createGame([0, 1, 2], settings({ threshold: "half", lives: 2 }), fixed);
    g = finishSong(startSinging(g), null, [1, 2]);
    g = castVote(g, 1, false);
    expect(voteDecision(g)).toBeNull();
    g = castVote(g, 2, false);
    expect(voteDecision(g)).toBe("voted-down");
    const down = closeVote(g);
    expect(down.last).toMatchObject({
      outcome: "voted-down",
      endLetter: null,
      yes: 0,
      no: 2,
      knockedOut: false,
    });

    let g2 = createGame([0, 1, 2], settings({ threshold: "half" }), fixed);
    g2 = finishSong(startSinging(g2), null, [1, 2]);
    g2 = castVote(g2, 1, false);
    const passed = closeVote(g2, fixed);
    expect(passed.last).toMatchObject({
      outcome: "counted",
      endLetter: null,
      yes: 1,
      no: 1,
      knockedOut: false,
    });
    expect(passed.choices).toHaveLength(1);
  });

  it("caps history at 20 turns, sorts standings, and filters top songs before comparing lives", () => {
    let g = createGame([0, 1, 2], settings({ rounds: 10 }), fixed);
    for (let i = 0; i < 23; i++) {
      g = startSinging(g, g.choices[0]);
      g = finishSong(g, "क", [0, 1, 2]);
      for (const v of g.voters) g = castVote(g, v, true);
      g = closeVote(g);
      if (i < 22) g = nextTurn(g);
    }
    expect(g.history).toHaveLength(20);

    const custom: GameState = {
      ...createGame([0, 1, 2], settings(), fixed),
      players: [
        { seat: 0, songs: 0, lives: 3, out: false, left: false },
        { seat: 1, songs: 2, lives: 1, out: false, left: false },
        { seat: 2, songs: 2, lives: 2, out: false, left: false },
      ],
    };
    expect(winnersOf(custom)).toEqual([2]);
    expect(
      standings({
        ...custom,
        players: [
          { seat: 0, songs: 5, lives: 0, out: true, left: false },
          ...custom.players.slice(1),
          custom.players[0],
        ],
      }).map((p) => p.seat),
    ).toEqual([2, 1, 0, 0]);
    expect(
      winnersOf({ ...custom, players: custom.players.map((p) => ({ ...p, out: true })) }),
    ).toEqual([]);
  });
});
