import { describe, expect, it } from "vitest";
import { randomBot } from "./players";
import {
  ADJACENT,
  applyMove,
  createInitialState,
  type GameState,
  goatsInHand,
  goatsOnBoard,
  isLegal,
  JUMPS,
  LINES,
  legalMoves,
  movesFrom,
  type Piece,
  pointAt,
  positionKey,
  TOTAL_GOATS,
  trappedTigers,
} from "./rules";

/** Build a state from a 5-row picture: T = tiger, G = goat, . = empty. */
function fromPicture(rows: string[], extra: Partial<GameState> = {}): GameState {
  const board: Piece[] = rows
    .join("")
    .split("")
    .map((ch) => (ch === "T" ? "T" : ch === "G" ? "G" : null));
  return { ...createInitialState(), board, ...extra };
}

function seededRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

describe("board geometry", () => {
  it("has the standard Baghchal lines", () => {
    // 40 orthogonal segments + 16 diagonal segments.
    expect(LINES).toHaveLength(56);
    // Centre point connects to all 8 neighbours.
    expect(ADJACENT[pointAt(2, 2)]).toHaveLength(8);
    // An odd point (0,1) has no diagonals: left, right, down.
    expect([...ADJACENT[pointAt(0, 1)]].sort((a, b) => a - b)).toEqual([0, 2, 6]);
    // Corner has 3 neighbours including the diagonal.
    expect([...ADJACENT[0]].sort((a, b) => a - b)).toEqual([1, 5, 6]);
  });

  it("only jumps in straight lines along the board", () => {
    expect(JUMPS[0].map(([, to]) => to).sort((a, b) => a - b)).toEqual([2, 10, 12]);
    // (0,1) can't jump diagonally.
    expect(JUMPS[pointAt(0, 1)].map(([, to]) => to).sort((a, b) => a - b)).toEqual([
      3,
      pointAt(2, 1),
    ]);
  });
});

describe("start of game", () => {
  it("puts 4 tigers on the corners and lets goats move first", () => {
    const s = createInitialState();
    expect(s.board.filter((p) => p === "T")).toHaveLength(4);
    expect([0, 4, 20, 24].every((p) => s.board[p] === "T")).toBe(true);
    expect(s.turn).toBe("goat");
    expect(goatsInHand(s)).toBe(TOTAL_GOATS);
  });

  it("goats can only place during the placement phase", () => {
    const s = createInitialState();
    const moves = legalMoves(s);
    expect(moves).toHaveLength(21);
    expect(moves.every((m) => m.type === "place")).toBe(true);
  });

  it("rejects illegal moves", () => {
    const s = createInitialState();
    expect(() => applyMove(s, { type: "place", to: 0 })).toThrow();
    expect(() => applyMove(s, { type: "move", from: 0, to: 1 })).toThrow();
  });
});

describe("tigers", () => {
  it("move one step and capture by jumping during placement", () => {
    let s = applyMove(createInitialState(), { type: "place", to: 1 });
    expect(s.turn).toBe("tiger");
    expect(isLegal(s, { type: "jump", from: 0, over: 1, to: 2 })).toBe(true);
    expect(isLegal(s, { type: "move", from: 0, to: 5 })).toBe(true);
    s = applyMove(s, { type: "jump", from: 0, over: 1, to: 2 });
    expect(s.board[1]).toBeNull();
    expect(s.board[2]).toBe("T");
    expect(s.goatsCaptured).toBe(1);
    expect(goatsOnBoard(s)).toBe(0);
  });

  it("can't jump over tigers or onto occupied points", () => {
    const s = fromPicture(["TTG..", ".....", ".....", ".....", "T...T"], {
      turn: "tiger",
      goatsPlaced: 1,
    });
    expect(isLegal(s, { type: "jump", from: 0, over: 1, to: 2 })).toBe(false);
    expect(isLegal(s, { type: "jump", from: 1, over: 2, to: 3 })).toBe(true);
  });

  it("win after capturing five goats", () => {
    const s = fromPicture(["TG...", ".....", ".....", ".....", "T...T"], {
      turn: "tiger",
      goatsPlaced: 10,
      goatsCaptured: 4,
    });
    const after = applyMove(s, { type: "jump", from: 0, over: 1, to: 2 });
    expect(after.winner).toBe("tiger");
    expect(legalMoves(after)).toEqual([]);
  });
});

describe("goats", () => {
  it("move one step once all goats are placed", () => {
    const s = fromPicture(["T...T", ".G...", ".....", ".....", "T...T"], {
      goatsPlaced: TOTAL_GOATS,
      goatsCaptured: 4,
    });
    const moves = legalMoves(s);
    expect(moves.every((m) => m.type === "move" && m.from === 6)).toBe(true);
    // (1,1) is a diagonal point, so 8 directions minus the tiger corner.
    expect(moves).toHaveLength(7);
  });

  it("win by trapping every tiger", () => {
    // Tiger in the corner; goats block its neighbours and every landing point.
    const s = fromPicture(["T.GGG", "GGGGG", "GGGGG", "GGG..", "....."], { goatsPlaced: 19 });
    const after = applyMove(s, { type: "place", to: 1 });
    expect(after.winner).toBe("goat");
  });
});

describe("repetition rule", () => {
  it("forbids recreating an earlier position after placement", () => {
    let s = fromPicture(["T...T", ".G...", ".....", ".....", "T...T"], {
      goatsPlaced: TOTAL_GOATS,
      goatsCaptured: 4,
    });
    s = { ...s, history: [positionKey(s.board, s.turn)] };
    s = applyMove(s, { type: "move", from: 6, to: 12 }); // goat
    s = applyMove(s, { type: "move", from: 4, to: 3 }); // tiger
    s = applyMove(s, { type: "move", from: 12, to: 6 }); // goat back
    // Tiger moving back would recreate the starting position.
    expect(isLegal(s, { type: "move", from: 3, to: 4 })).toBe(false);
    expect(isLegal(s, { type: "move", from: 3, to: 2 })).toBe(true);
  });
});

describe("random self-play", () => {
  it("always ends and keeps the counts consistent", () => {
    for (let game = 0; game < 200; game++) {
      const rng = seededRng(game + 1);
      const bot = randomBot(rng);
      let s = createInitialState();
      let guard = 0;
      while (!s.winner && guard++ < 5000) {
        s = applyMove(s, bot.chooseMove(s) as never);
        const goats = s.board.filter((p) => p === "G").length;
        expect(goats).toBe(goatsOnBoard(s));
        expect(s.board.filter((p) => p === "T")).toHaveLength(4);
      }
      expect(s.winner).not.toBeNull();
    }
  });
});

// Checks that mutation testing (StrykerJS) showed were missing.
describe("helpers and counters", () => {
  it("counts goats in hand and moves played", () => {
    let s = createInitialState();
    expect(goatsInHand(s)).toBe(TOTAL_GOATS);
    s = applyMove(s, { type: "place", to: 12 });
    s = applyMove(s, { type: "move", from: 0, to: 1 });
    expect(goatsInHand(s)).toBe(TOTAL_GOATS - 1);
    expect(goatsOnBoard(s)).toBe(1);
    expect(s.moveCount).toBe(2);
  });

  it("lists the moves of one piece only", () => {
    const s = fromPicture(["T...T", ".G...", ".....", ".....", "T...T"], {
      goatsPlaced: TOTAL_GOATS,
      goatsCaptured: 4,
      turn: "tiger",
    });
    const from0 = movesFrom(s, 0);
    expect(from0.length).toBeGreaterThan(0);
    expect(from0.every((m) => m.type !== "place" && m.from === 0)).toBe(true);
    // The corner tiger at 0 can jump the goat at 6 onto 12.
    expect(from0).toContainEqual({ type: "jump", from: 0, over: 6, to: 12 });
    expect(movesFrom(s, 6)).toEqual([]);
    expect(movesFrom(createInitialState(), 12)).toEqual([]);
  });

  it("finds trapped tigers, and a tiger that can still jump is not trapped", () => {
    const trapped = fromPicture(["TGG..", "GG...", "G.G..", ".....", "....."]);
    expect(trappedTigers(trapped)).toEqual([0]);
    // Same tiger, but the landing point past the goat at 1 is open: free.
    const canJump = fromPicture(["TG...", "GG...", "G.G..", ".....", "....."]);
    expect(trappedTigers(canJump)).toEqual([]);
    expect(trappedTigers(createInitialState())).toEqual([]);
  });

  it("tells the same board apart by whose turn it is", () => {
    const { board } = createInitialState();
    expect(positionKey(board, "tiger")).not.toBe(positionKey(board, "goat"));
  });

  it("starts the repetition history with the last goat placed", () => {
    const s = fromPicture(["T...T", ".....", ".....", ".....", "T...T"], {
      goatsPlaced: TOTAL_GOATS - 2,
    });
    const a = applyMove(s, { type: "place", to: 12 });
    expect(a.history).toEqual([]);
    const b = applyMove(applyMove(a, { type: "move", from: 0, to: 1 }), { type: "place", to: 18 });
    expect(b.goatsPlaced).toBe(TOTAL_GOATS);
    expect(b.history).toEqual([positionKey(b.board, b.turn)]);
  });
});
