/**
 * The puzzle and its board geometry.
 *
 * A puzzle is a grid with houses on some cells. Each house shows how many
 * light strings must reach it. Strings run straight (across or down)
 * between two houses that face each other with nothing in between, there
 * can be one or two strings between the same pair, strings may not cross,
 * and in the end every house must be joined into one lit neighbourhood.
 */

export interface House {
  id: number;
  /** Column, from 0 on the left. */
  x: number;
  /** Row, from 0 at the top. */
  y: number;
  /** How many strings must reach this house. */
  need: number;
}

export type Difficulty = "gentle" | "easy" | "medium" | "hard" | "expert";

export interface Puzzle {
  width: number;
  height: number;
  houses: House[];
  difficulty: Difficulty;
  /** The seed it was generated from. */
  seed: string;
}

/** A place where strings can go: two houses facing each other. */
export interface Link {
  id: number;
  /** The house on the left (across) or on top (down). */
  a: number;
  b: number;
  dir: "across" | "down";
}

/** A puzzle with its links worked out once. */
export interface Board {
  puzzle: Puzzle;
  links: Link[];
  /** For each link, the links that would cross it. */
  crosses: number[][];
  /** For each house, the links that touch it. */
  linksOf: number[][];
}

/** Strings laid on each link (0, 1 or 2), indexed by link id. */
export type Strings = readonly number[];

export const MAX_STRINGS = 2;

export function buildBoard(puzzle: Puzzle): Board {
  const { width, height, houses } = puzzle;
  const at = new Map<number, number>();
  for (const h of houses) at.set(h.y * width + h.x, h.id);

  const links: Link[] = [];
  for (const h of houses) {
    for (let x = h.x + 1; x < width; x++) {
      const other = at.get(h.y * width + x);
      if (other !== undefined) {
        links.push({ id: links.length, a: h.id, b: other, dir: "across" });
        break;
      }
    }
    for (let y = h.y + 1; y < height; y++) {
      const other = at.get(y * width + h.x);
      if (other !== undefined) {
        links.push({ id: links.length, a: h.id, b: other, dir: "down" });
        break;
      }
    }
  }

  const crosses: number[][] = links.map(() => []);
  for (const l of links) {
    if (l.dir !== "across") continue;
    const row = houses[l.a].y;
    const x1 = houses[l.a].x;
    const x2 = houses[l.b].x;
    for (const m of links) {
      if (m.dir !== "down") continue;
      const col = houses[m.a].x;
      const y1 = houses[m.a].y;
      const y2 = houses[m.b].y;
      if (col > x1 && col < x2 && row > y1 && row < y2) {
        crosses[l.id].push(m.id);
        crosses[m.id].push(l.id);
      }
    }
  }

  const linksOf: number[][] = houses.map(() => []);
  for (const l of links) {
    linksOf[l.a].push(l.id);
    linksOf[l.b].push(l.id);
  }
  return { puzzle, links, crosses, linksOf };
}

export function emptyStrings(board: Board): number[] {
  return board.links.map(() => 0);
}

/** The link between two houses, if they face each other. */
export function linkBetween(board: Board, h1: number, h2: number): Link | undefined {
  return board.links.find((l) => (l.a === h1 && l.b === h2) || (l.a === h2 && l.b === h1));
}
