/**
 * The two boards. Both are 10 x 10, squares 1 to 100, numbered in a
 * zig-zag from the bottom left (row 1 runs left to right, row 2 right to
 * left, and so on), the way most printed boards run today.
 *
 * Mokshapat board: in the old Indian game (Moksha Patam, Mokshapat, Gyan
 * Chaupar) ladders stood for virtues and snakes for vices, and boards had
 * more snakes than ladders, because the good path is the harder one.
 * The layout and the words here are our own, written for Khelghar; they
 * are not copied from any historic board.
 *
 * Classic board: the same game with no labels, equal snakes and ladders.
 */

export const SIZE = 10;
export const LAST = SIZE * SIZE; // 100

export type JumpKind = "ladder" | "snake";

/** A virtue (on a ladder) or a vice (on a snake). */
export interface Quality {
  id: string;
  /** English word shown on the board. */
  en: string;
  /** Romanised Nepali. */
  ne: string;
  /** Nepali in Devanagari. */
  dev: string;
  /** One short line shown when someone lands on it. */
  line: string;
}

export interface Jump {
  kind: JumpKind;
  /** Ladder foot or snake head: where you land to take it. */
  from: number;
  /** Ladder top or snake tail. */
  to: number;
  /** Mokshapat board only. */
  quality?: Quality;
}

export interface Board {
  id: "mokshapat" | "classic";
  name: string;
  jumps: Jump[];
  /** What the last square is called on this board. */
  goal: { en: string; ne: string; dev: string };
}

const q = (id: string, en: string, ne: string, dev: string, line: string): Quality => ({
  id,
  en,
  ne,
  dev,
  line,
});

export const MOKSHAPAT_BOARD: Board = {
  id: "mokshapat",
  name: "Mokshapat",
  goal: { en: "Moksha", ne: "Moksha", dev: "मोक्ष" },
  jumps: [
    // Ladders: virtues lift you up.
    {
      kind: "ladder",
      from: 3,
      to: 22,
      quality: q("generosity", "Generosity", "Daan", "दान", "Giving lifts you up."),
    },
    {
      kind: "ladder",
      from: 8,
      to: 30,
      quality: q("kindness", "Kindness", "Daya", "दया", "Kindness carries you higher."),
    },
    {
      kind: "ladder",
      from: 20,
      to: 41,
      quality: q("truth", "Truth", "Satya", "सत्य", "Speaking the truth lifts you."),
    },
    {
      kind: "ladder",
      from: 28,
      to: 55,
      quality: q("knowledge", "Knowledge", "Gyan", "ज्ञान", "Learning takes you a long way."),
    },
    {
      kind: "ladder",
      from: 36,
      to: 57,
      quality: q("hard-work", "Hard work", "Parishram", "परिश्रम", "Hard work pays off."),
    },
    {
      kind: "ladder",
      from: 51,
      to: 67,
      quality: q("humility", "Humility", "Namrata", "नम्रता", "Humility raises you."),
    },
    {
      kind: "ladder",
      from: 63,
      to: 81,
      quality: q("service", "Service", "Seva", "सेवा", "Serving others lifts you."),
    },
    {
      kind: "ladder",
      from: 71,
      to: 92,
      quality: q("faith", "Faith", "Shraddha", "श्रद्धा", "Faith carries you near the top."),
    },
    {
      kind: "ladder",
      from: 78,
      to: 96,
      quality: q("patience", "Patience", "Dhairya", "धैर्य", "Patience brings you close."),
    },
    // Snakes: vices pull you down.
    {
      kind: "snake",
      from: 17,
      to: 7,
      quality: q("laziness", "Laziness", "Aalasya", "आलस्य", "Laziness lets you slip."),
    },
    {
      kind: "snake",
      from: 32,
      to: 10,
      quality: q("lying", "Lying", "Jhut", "झुट", "A lie pulls you down."),
    },
    {
      kind: "snake",
      from: 48,
      to: 26,
      quality: q("jealousy", "Jealousy", "Irshya", "ईर्ष्या", "Jealousy drags you back."),
    },
    {
      kind: "snake",
      from: 54,
      to: 34,
      quality: q("theft", "Theft", "Chori", "चोरी", "Theft costs you."),
    },
    {
      kind: "snake",
      from: 62,
      to: 19,
      quality: q("greed", "Greed", "Lobh", "लोभ", "Greed swallows your progress."),
    },
    {
      kind: "snake",
      from: 64,
      to: 43,
      quality: q("attachment", "Attachment", "Moh", "मोह", "Clinging holds you back."),
    },
    {
      kind: "snake",
      from: 87,
      to: 24,
      quality: q("anger", "Anger", "Krodh", "क्रोध", "Anger throws it all away."),
    },
    {
      kind: "snake",
      from: 93,
      to: 73,
      quality: q("pride", "Pride", "Ahankar", "अहंकार", "Pride comes before a fall."),
    },
    {
      kind: "snake",
      from: 95,
      to: 75,
      quality: q("gossip", "Gossip", "Ninda", "निन्दा", "Gossip drags you down."),
    },
    {
      kind: "snake",
      from: 98,
      to: 79,
      quality: q("hatred", "Hatred", "Ghrina", "घृणा", "Hatred, so close to the end."),
    },
  ],
};

export const CLASSIC_BOARD: Board = {
  id: "classic",
  name: "Classic",
  goal: { en: "Home", ne: "Ghar", dev: "घर" },
  jumps: [
    { kind: "ladder", from: 2, to: 23 },
    { kind: "ladder", from: 7, to: 29 },
    { kind: "ladder", from: 15, to: 44 },
    { kind: "ladder", from: 33, to: 52 },
    { kind: "ladder", from: 46, to: 65 },
    { kind: "ladder", from: 58, to: 77 },
    { kind: "ladder", from: 69, to: 88 },
    { kind: "ladder", from: 76, to: 97 },
    { kind: "snake", from: 27, to: 5 },
    { kind: "snake", from: 39, to: 18 },
    { kind: "snake", from: 49, to: 31 },
    { kind: "snake", from: 56, to: 37 },
    { kind: "snake", from: 74, to: 53 },
    { kind: "snake", from: 85, to: 62 },
    { kind: "snake", from: 91, to: 70 },
    { kind: "snake", from: 99, to: 80 },
  ],
};

export const BOARDS = { mokshapat: MOKSHAPAT_BOARD, classic: CLASSIC_BOARD } as const;

export function jumpAt(board: Board, square: number): Jump | undefined {
  return board.jumps.find((j) => j.from === square);
}

/** Row (0 = bottom) and column (0 = left) of a square, 1..100. */
export function cellOf(square: number): { row: number; col: number } {
  const i = square - 1;
  const row = Math.floor(i / SIZE);
  const inRow = i % SIZE;
  const col = row % 2 === 0 ? inRow : SIZE - 1 - inRow;
  return { row, col };
}

/** Problems with a board layout, for tests. Empty when it is sound. */
export function boardProblems(board: Board): string[] {
  const out: string[] = [];
  const froms = new Set<number>();
  for (const j of board.jumps) {
    if (j.from < 2 || j.from > LAST - 1 || j.to < 1 || j.to > LAST)
      out.push(`${j.from}->${j.to} off the board`);
    if (j.kind === "ladder" && j.to <= j.from) out.push(`ladder ${j.from} does not go up`);
    if (j.kind === "snake" && j.to >= j.from) out.push(`snake ${j.from} does not go down`);
    if (froms.has(j.from)) out.push(`two jumps start on ${j.from}`);
    froms.add(j.from);
  }
  // No chains: a jump never ends where another one starts.
  for (const j of board.jumps)
    if (froms.has(j.to)) out.push(`${j.from}->${j.to} ends on another jump`);
  return out;
}
