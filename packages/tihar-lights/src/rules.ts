import { type Board, MAX_STRINGS, type Strings } from "./board";

export type HouseState = "dark" | "short" | "lit" | "over";

/** Strings reaching one house. */
export function stringsAt(board: Board, strings: Strings, house: number): number {
  let n = 0;
  for (const l of board.linksOf[house]) n += strings[l];
  return n;
}

/**
 * dark: nothing reaches it yet; short: some, not enough; lit: exactly
 * right; over: too many.
 */
export function houseState(board: Board, strings: Strings, house: number): HouseState {
  const have = stringsAt(board, strings, house);
  const need = board.puzzle.houses[house].need;
  if (have === need) return "lit";
  if (have > need) return "over";
  return have === 0 ? "dark" : "short";
}

/** A link that is blocked right now by a string crossing it. */
export function blockedBy(board: Board, strings: Strings, link: number): number | null {
  for (const c of board.crosses[link]) if (strings[c] > 0) return c;
  return null;
}

export type CycleResult =
  { ok: true; strings: number[]; count: number } | { ok: false; reason: "blocked"; by: number };

/**
 * Tap on a link: 0 → 1 → 2 → 0. Adding a string where another string
 * would be crossed is refused.
 */
export function cycleLink(board: Board, strings: Strings, link: number): CycleResult {
  const now = strings[link];
  const next = now >= MAX_STRINGS ? 0 : now + 1;
  if (now === 0) {
    const by = blockedBy(board, strings, link);
    if (by !== null) return { ok: false, reason: "blocked", by };
  }
  const out = strings.slice();
  out[link] = next;
  return { ok: true, strings: out, count: next };
}

/** Set a link to an exact count (used by hints). Clears crossing strings. */
export function setLink(board: Board, strings: Strings, link: number, count: number): number[] {
  const out = strings.slice();
  out[link] = count;
  if (count > 0) for (const c of board.crosses[link]) out[c] = 0;
  return out;
}

/** Houses joined to house 0 by laid strings. */
export function connectedHouses(board: Board, strings: Strings): Set<number> {
  const seen = new Set<number>([0]);
  const stack = [0];
  while (stack.length) {
    const h = stack.pop()!;
    for (const l of board.linksOf[h]) {
      if (strings[l] === 0) continue;
      const link = board.links[l];
      const o = link.a === h ? link.b : link.a;
      if (!seen.has(o)) {
        seen.add(o);
        stack.push(o);
      }
    }
  }
  return seen;
}

export function litCount(board: Board, strings: Strings): number {
  let n = 0;
  for (let h = 0; h < board.puzzle.houses.length; h++)
    if (houseState(board, strings, h) === "lit") n++;
  return n;
}

/** Every house has exactly its number and they are all joined up. */
export function isSolved(board: Board, strings: Strings): boolean {
  const n = board.puzzle.houses.length;
  if (litCount(board, strings) !== n) return false;
  for (let l = 0; l < board.links.length; l++) {
    if (strings[l] > 0 && blockedBy(board, strings, l) !== null) return false;
  }
  return connectedHouses(board, strings).size === n;
}

/**
 * All houses lit but split into separate groups: nearly there, the player
 * should be told the neighbourhood must be one.
 */
export function allLitButSplit(board: Board, strings: Strings): boolean {
  const n = board.puzzle.houses.length;
  return litCount(board, strings) === n && connectedHouses(board, strings).size !== n;
}

export interface Hint {
  link: number;
  /** What the link should hold. */
  count: number;
  /** wrong: the player's strings here are not in the answer. */
  kind: "wrong" | "missing";
}

/**
 * One step toward the answer: first a string that is wrong, then one that
 * is missing (preferring links next to houses that already have strings).
 */
export function hint(board: Board, strings: Strings, solution: Strings): Hint | null {
  for (let l = 0; l < board.links.length; l++) {
    if (strings[l] > solution[l]) return { link: l, count: solution[l], kind: "wrong" };
  }
  let best: Hint | null = null;
  let bestScore = -1;
  for (let l = 0; l < board.links.length; l++) {
    if (strings[l] >= solution[l]) continue;
    const link = board.links[l];
    const score =
      stringsAt(board, strings, link.a) +
      stringsAt(board, strings, link.b) +
      (solution[l] === 2 ? 0.5 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = { link: l, count: solution[l], kind: "missing" };
    }
  }
  return best;
}
