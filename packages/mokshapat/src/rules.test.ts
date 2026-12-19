import { describe, expect, it } from "vitest";
import { CLASSIC_BOARD, MOKSHAPAT_BOARD, boardProblems, cellOf } from "./board";
import { MAX_SIXES_IN_A_ROW, applyRoll, cleanOptions, createGame, standings, type GameState, type Options } from "./rules";

const two = [
  { id: "0", name: "Asha", isBot: false },
  { id: "1", name: "Bimal", isBot: false },
];

function game(options: Partial<Options> = {}, positions: number[] = [0, 0]): GameState {
  const g = createGame(two, options);
  return { ...g, players: g.players.map((p, i) => ({ ...p, pos: positions[i] ?? 0 })) };
}

describe("boards", () => {
  it("are sound: ladders go up, snakes go down, no two on a square, no chains", () => {
    expect(boardProblems(MOKSHAPAT_BOARD)).toEqual([]);
    expect(boardProblems(CLASSIC_BOARD)).toEqual([]);
  });

  it("Mokshapat has more snakes than ladders, and every jump has a virtue or vice", () => {
    const ladders = MOKSHAPAT_BOARD.jumps.filter((j) => j.kind === "ladder");
    const snakes = MOKSHAPAT_BOARD.jumps.filter((j) => j.kind === "snake");
    expect(snakes.length).toBeGreaterThan(ladders.length);
    for (const j of MOKSHAPAT_BOARD.jumps) expect(j.quality?.en).toBeTruthy();
    const ids = MOKSHAPAT_BOARD.jumps.map((j) => j.quality!.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("numbers squares in a zig-zag from the bottom left", () => {
    expect(cellOf(1)).toEqual({ row: 0, col: 0 });
    expect(cellOf(10)).toEqual({ row: 0, col: 9 });
    expect(cellOf(11)).toEqual({ row: 1, col: 9 });
    expect(cellOf(20)).toEqual({ row: 1, col: 0 });
    expect(cellOf(100)).toEqual({ row: 9, col: 0 });
  });
});

describe("options", () => {
  it("defaults to Mokshapat, exact finish, 6 again, start on any roll, 4 players", () => {
    expect(cleanOptions(undefined)).toEqual({ mode: "mokshapat", finish: "exact", sixAgain: true, enterOn: "any", players: 4 });
  });
  it("drops bad values", () => {
    expect(cleanOptions({ mode: "chess", finish: "bounce", sixAgain: "yes", players: 9 })).toMatchObject({
      mode: "mokshapat",
      finish: "bounce",
      sixAgain: true,
      players: 4,
    });
  });
  it("needs 2 to 4 players", () => {
    expect(() => createGame([two[0]])).toThrow();
  });
});

describe("moving", () => {
  it("walks the roll and passes the turn", () => {
    const g = applyRoll(game(), 4);
    expect(g.players[0].pos).toBe(4);
    expect(g.lastMove!.path).toEqual([1, 2, 3, 4]);
    expect(g.turn).toBe(1);
  });

  it("climbs a ladder and records the virtue", () => {
    const g = applyRoll(game({}, [1, 0]), 2); // 3 is Generosity, up to 22
    expect(g.players[0].pos).toBe(22);
    expect(g.lastMove!.jump?.kind).toBe("ladder");
    expect(g.players[0].virtues).toEqual(["generosity"]);
    expect(g.players[0].ladders).toBe(1);
  });

  it("slides down a snake and records the vice", () => {
    const g = applyRoll(game({}, [84, 0]), 3); // 87 is Anger, down to 24
    expect(g.players[0].pos).toBe(24);
    expect(g.players[0].vices).toEqual(["anger"]);
  });

  it("uses the classic board without labels", () => {
    const g = applyRoll(game({ mode: "classic" }, [0, 0]), 2); // 2 -> 23
    expect(g.players[0].pos).toBe(23);
    expect(g.players[0].virtues).toEqual([]);
    expect(g.players[0].ladders).toBe(1);
  });

  it("gives another roll on a 6, unless that rule is off", () => {
    expect(applyRoll(game(), 6).turn).toBe(0);
    expect(applyRoll(game({ sixAgain: false }), 6).turn).toBe(1);
  });

  it(`ends the turn on the ${MAX_SIXES_IN_A_ROW + 1}th 6 in a row without moving`, () => {
    let g = game({ mode: "classic" });
    for (let i = 0; i < MAX_SIXES_IN_A_ROW; i++) g = applyRoll(g, 6);
    expect(g.turn).toBe(0);
    const pos = g.players[0].pos;
    g = applyRoll(g, 6);
    expect(g.lastMove!.tooManySixes).toBe(true);
    expect(g.players[0].pos).toBe(pos);
    expect(g.turn).toBe(1);
    expect(g.sixesInRow).toBe(0);
  });

  it("can need a 6 to come onto the board", () => {
    let g = applyRoll(game({ enterOn: "six" }), 5);
    expect(g.players[0].pos).toBe(0);
    expect(g.lastMove!.blocked).toBe("needSix");
    g = applyRoll(g, 6); // Bimal enters on square 1 and rolls again
    expect(g.players[1].pos).toBe(1);
    expect(g.turn).toBe(1);
  });
});

describe("finishing", () => {
  it("exact: a roll past 100 stays put", () => {
    const g = applyRoll(game({ finish: "exact" }, [97, 0]), 5);
    expect(g.players[0].pos).toBe(97);
    expect(g.lastMove!.blocked).toBe("overshoot");
    expect(g.phase).toBe("playing");
  });

  it("exact: the right number wins", () => {
    const g = applyRoll(game({ finish: "exact" }, [97, 0]), 3);
    expect(g.phase).toBe("finished");
    expect(g.winner).toBe(0);
    expect(g.turn).toBe(0);
  });

  it("bounce: walks to 100 and back, and can land on a snake", () => {
    const g = applyRoll(game({ finish: "bounce" }, [97, 0]), 5); // 98,99,100,99,98: Hatred to 79
    expect(g.lastMove!.path).toEqual([98, 99, 100, 99, 98]);
    expect(g.lastMove!.bounced).toBe(true);
    expect(g.players[0].pos).toBe(79);
  });

  it("any: passing 100 wins", () => {
    const g = applyRoll(game({ finish: "any" }, [97, 0]), 6);
    expect(g.winner).toBe(0);
    expect(g.players[0].pos).toBe(100);
    expect(g.lastMove!.again).toBe(false);
  });

  it("refuses rolls after the game ends, and ranks the winner first", () => {
    const g = applyRoll(game({}, [97, 99]), 3);
    expect(() => applyRoll(g, 1)).toThrow();
    expect(standings(g).map((s) => [s.name, s.place])).toEqual([
      ["Asha", 1],
      ["Bimal", 2],
    ]);
  });
});

describe("a whole game", () => {
  it("always ends, under every rule set", () => {
    let seed = 7;
    const die = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return 1 + (seed % 6);
    };
    for (const mode of ["mokshapat", "classic"] as const)
      for (const finish of ["exact", "bounce", "any"] as const)
        for (const enterOn of ["any", "six"] as const) {
          let g = createGame([...two, { id: "2", name: "C", isBot: true }], { mode, finish, enterOn });
          let n = 0;
          while (g.phase === "playing" && n < 20_000) {
            g = applyRoll(g, die());
            n++;
          }
          expect(g.phase).toBe("finished");
        }
  });
});
