/**
 * Baghchal (tigers and goats) rules. Pure TypeScript: no React, no PixiJS,
 * no DOM. Every function takes a state and returns a new one, so the same
 * code can run in the browser, on a game server, or inside an AI search.
 *
 * Rules used (standard Nepali rules, as on Wikipedia's Bagh-chal page):
 * - 5x5 grid of points. Orthogonal lines everywhere; diagonal lines on the
 *   points where (row + col) is even.
 * - 4 tigers start on the corners. Goats move first.
 * - Placement phase: goats place one goat per turn (20 in total) and can't
 *   move until all are placed. Tigers move and capture during this phase.
 * - A tiger moves one step along a line, or jumps over an adjacent goat to
 *   the empty point straight beyond it, capturing the goat. Capture is
 *   optional. Goats never jump.
 * - Tigers win after capturing 5 goats. Goats win when no tiger can move.
 * - Repetition: once all goats are placed, no move may recreate a position
 *   that has already occurred (same pieces, same side to move).
 * - Our choice where sources are silent: a side with no legal move loses.
 *   (For tigers that is the normal goat win; for goats it is very rare.)
 */

export const SIZE = 5;
export const POINTS = SIZE * SIZE;
export const TOTAL_GOATS = 20;
export const GOATS_TO_CAPTURE = 5;
export const TIGER_START = [0, 4, 20, 24] as const;

export type Side = "tiger" | "goat";
export type Piece = "T" | "G" | null;

export type Move =
  | { type: "place"; to: number }
  | { type: "move"; from: number; to: number }
  | { type: "jump"; from: number; over: number; to: number };

export interface GameState {
  /** 25 points, index = row * 5 + col. */
  readonly board: readonly Piece[];
  readonly turn: Side;
  readonly goatsPlaced: number;
  readonly goatsCaptured: number;
  /** Position keys seen since all goats were placed (for the repetition rule). */
  readonly history: readonly string[];
  readonly winner: Side | null;
  readonly moveCount: number;
}

export const rowOf = (p: number) => Math.floor(p / SIZE);
export const colOf = (p: number) => p % SIZE;
export const pointAt = (row: number, col: number) => row * SIZE + col;
const onBoard = (r: number, c: number) =>
  r >= 0 && r < SIZE && c >= 0 && c < SIZE;

/** True if this point has diagonal lines through it. */
export const hasDiagonals = (p: number) => (rowOf(p) + colOf(p)) % 2 === 0;

const ORTHO = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;
const DIAG = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
] as const;

function directionsFrom(p: number) {
  return hasDiagonals(p) ? [...ORTHO, ...DIAG] : [...ORTHO];
}

/** Neighbours of each point along the board lines. */
export const ADJACENT: readonly (readonly number[])[] = Array.from(
  { length: POINTS },
  (_, p) => {
    const r = rowOf(p);
    const c = colOf(p);
    return directionsFrom(p)
      .filter(([dr, dc]) => onBoard(r + dr, c + dc))
      .map(([dr, dc]) => pointAt(r + dr, c + dc));
  },
);

/** For each point, the straight-line jumps a tiger could make: [over, to]. */
export const JUMPS: readonly (readonly (readonly [number, number])[])[] =
  Array.from({ length: POINTS }, (_, p) => {
    const r = rowOf(p);
    const c = colOf(p);
    return directionsFrom(p)
      .filter(([dr, dc]) => onBoard(r + 2 * dr, c + 2 * dc))
      .map(
        ([dr, dc]) =>
          [pointAt(r + dr, c + dc), pointAt(r + 2 * dr, c + 2 * dc)] as const,
      );
  });

/** Every board line segment between neighbouring points, each once. */
export const LINES: readonly (readonly [number, number])[] = ADJACENT.flatMap(
  (ns, p) => ns.filter((n) => n > p).map((n) => [p, n] as const),
);

export function positionKey(board: readonly Piece[], turn: Side): string {
  return board.map((x) => x ?? ".").join("") + (turn === "tiger" ? "t" : "g");
}

export function createInitialState(): GameState {
  const board: Piece[] = Array(POINTS).fill(null);
  for (const p of TIGER_START) board[p] = "T";
  return {
    board,
    turn: "goat",
    goatsPlaced: 0,
    goatsCaptured: 0,
    history: [],
    winner: null,
    moveCount: 0,
  };
}

export const isPlacementPhase = (s: GameState) => s.goatsPlaced < TOTAL_GOATS;
export const goatsOnBoard = (s: GameState) => s.goatsPlaced - s.goatsCaptured;
export const goatsInHand = (s: GameState) => TOTAL_GOATS - s.goatsPlaced;

/** Moves allowed by piece movement alone, before the repetition rule. */
function pseudoLegalMoves(s: GameState): Move[] {
  const { board } = s;
  const moves: Move[] = [];
  if (s.turn === "goat") {
    if (isPlacementPhase(s)) {
      for (let p = 0; p < POINTS; p++)
        if (board[p] === null) moves.push({ type: "place", to: p });
    } else {
      for (let p = 0; p < POINTS; p++) {
        if (board[p] !== "G") continue;
        for (const n of ADJACENT[p])
          if (board[n] === null) moves.push({ type: "move", from: p, to: n });
      }
    }
  } else {
    for (let p = 0; p < POINTS; p++) {
      if (board[p] !== "T") continue;
      for (const n of ADJACENT[p])
        if (board[n] === null) moves.push({ type: "move", from: p, to: n });
      for (const [over, to] of JUMPS[p])
        if (board[over] === "G" && board[to] === null)
          moves.push({ type: "jump", from: p, over, to });
    }
  }
  return moves;
}

function boardAfter(board: readonly Piece[], m: Move): Piece[] {
  const next = board.slice();
  if (m.type === "place") {
    next[m.to] = "G";
  } else {
    next[m.to] = next[m.from];
    next[m.from] = null;
    if (m.type === "jump") next[m.over] = null;
  }
  return next;
}

const other = (side: Side): Side => (side === "tiger" ? "goat" : "tiger");

/** All legal moves for the side to move. Empty once the game is over. */
export function legalMoves(s: GameState): Move[] {
  if (s.winner) return [];
  const moves = pseudoLegalMoves(s);
  if (isPlacementPhase(s)) return moves;
  const seen = new Set(s.history);
  return moves.filter(
    (m) => !seen.has(positionKey(boardAfter(s.board, m), other(s.turn))),
  );
}

export function sameMove(a: Move, b: Move): boolean {
  if (a.type !== b.type || a.to !== b.to) return false;
  if (a.type === "place") return true;
  return a.from === (b as typeof a).from;
}

export function isLegal(s: GameState, m: Move): boolean {
  return legalMoves(s).some((x) => sameMove(x, m));
}

/** Legal moves starting from one point (handy for highlighting in the UI). */
export function movesFrom(s: GameState, from: number): Move[] {
  return legalMoves(s).filter((m) => m.type !== "place" && m.from === from);
}

/**
 * Apply a legal move and return the new state. Throws on an illegal move,
 * so a server can trust the result.
 */
export function applyMove(s: GameState, move: Move): GameState {
  const legal = legalMoves(s).find((m) => sameMove(m, move));
  if (!legal) throw new Error(`Illegal move: ${JSON.stringify(move)}`);

  const board = boardAfter(s.board, legal);
  const goatsPlaced = s.goatsPlaced + (legal.type === "place" ? 1 : 0);
  const goatsCaptured = s.goatsCaptured + (legal.type === "jump" ? 1 : 0);
  const turn = other(s.turn);
  const history =
    goatsPlaced >= TOTAL_GOATS
      ? [...s.history, positionKey(board, turn)]
      : s.history;

  let next: GameState = {
    board,
    turn,
    goatsPlaced,
    goatsCaptured,
    history,
    winner: null,
    moveCount: s.moveCount + 1,
  };

  if (goatsCaptured >= GOATS_TO_CAPTURE) {
    next = { ...next, winner: "tiger" };
  } else if (legalMoves(next).length === 0) {
    // The side to move is stuck, so the other side wins.
    next = { ...next, winner: s.turn };
  }
  return next;
}

/** Tigers with no legal move (useful for highlighting trapped tigers). */
export function trappedTigers(s: GameState): number[] {
  const out: number[] = [];
  for (let p = 0; p < POINTS; p++) {
    if (s.board[p] !== "T") continue;
    const free =
      ADJACENT[p].some((n) => s.board[n] === null) ||
      JUMPS[p].some(([o, t]) => s.board[o] === "G" && s.board[t] === null);
    if (!free) out.push(p);
  }
  return out;
}
