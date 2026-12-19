/**
 * Who controls each side. The game loop asks the controller for the side to
 * move: a human answers through clicks on the board, a bot answers here.
 * To add a computer opponent later, write a Bot and plug it into one side.
 */
import { legalMoves, type GameState, type Move, type Side } from "./rules";

export interface Bot {
  readonly name: string;
  /** Pick one of legalMoves(state). May be async (e.g. a Web Worker search). */
  chooseMove(state: GameState): Move | Promise<Move>;
}

export type Controller = { kind: "human" } | { kind: "bot"; bot: Bot };

export type Players = Record<Side, Controller>;

export const HOT_SEAT: Players = {
  goat: { kind: "human" },
  tiger: { kind: "human" },
};

/** Simplest possible bot. Used in tests; a real AI can replace it. */
export function randomBot(rng: () => number = Math.random): Bot {
  return {
    name: "Random",
    chooseMove(state) {
      const moves = legalMoves(state);
      if (moves.length === 0) throw new Error("No legal moves");
      return moves[Math.floor(rng() * moves.length)];
    },
  };
}
