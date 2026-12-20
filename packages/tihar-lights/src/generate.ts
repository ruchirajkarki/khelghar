import { type Board, buildBoard, type Difficulty, type House, type Puzzle } from "./board";
import { randInt, seededRandom } from "./random";
import { solve } from "./solver";

export interface Recipe {
  width: number;
  height: number;
  minHouses: number;
  maxHouses: number;
  /** Chance a string comes as a pair. */
  doubleChance: number;
  /** Chance of extra strings that make loops (harder to see). */
  loopChance: number;
  /** Guesses the solver may need: [min, max]. */
  guesses: [number, number];
}

export const RECIPES: Record<Difficulty, Recipe> = {
  gentle: {
    width: 5,
    height: 5,
    minHouses: 5,
    maxHouses: 6,
    doubleChance: 0.3,
    loopChance: 0,
    guesses: [0, 0],
  },
  easy: {
    width: 7,
    height: 7,
    minHouses: 8,
    maxHouses: 10,
    doubleChance: 0.35,
    loopChance: 0.1,
    guesses: [0, 0],
  },
  medium: {
    width: 9,
    height: 9,
    minHouses: 14,
    maxHouses: 17,
    doubleChance: 0.4,
    loopChance: 0.25,
    guesses: [0, 2],
  },
  hard: {
    width: 11,
    height: 11,
    minHouses: 22,
    maxHouses: 26,
    doubleChance: 0.4,
    loopChance: 0.35,
    guesses: [1, 12],
  },
  expert: {
    width: 13,
    height: 13,
    minHouses: 32,
    maxHouses: 38,
    doubleChance: 0.4,
    loopChance: 0.4,
    guesses: [3, 60],
  },
};

export interface Generated {
  puzzle: Puzzle;
  board: Board;
  /** The one and only answer: strings per link. */
  solution: number[];
}

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/**
 * Make a puzzle with exactly one answer. The same seed and difficulty
 * always give the same puzzle, so everyone gets the same daily puzzle.
 */
export function generate(seed: string, difficulty: Difficulty): Generated {
  const recipe = RECIPES[difficulty];
  let fallback: Generated | null = null;
  for (let attempt = 0; attempt < 400; attempt++) {
    const rand = seededRandom(`${seed}#${difficulty}#${attempt}`);
    const grown = grow(rand, recipe);
    if (!grown) continue;
    const puzzle: Puzzle = {
      width: recipe.width,
      height: recipe.height,
      houses: grown,
      difficulty,
      seed,
    };
    const board = buildBoard(puzzle);
    const res = solve(board, 2);
    if (res.count !== 1 || res.gaveUp || !res.solution) continue;
    const g = { puzzle, board, solution: res.solution };
    const [min, max] = recipe.guesses;
    if (res.guesses >= min && res.guesses <= max) return g;
    fallback ??= g;
    // After enough tries, take any unique puzzle rather than spin.
    if (attempt > 120 && fallback) return fallback;
  }
  if (fallback) return fallback;
  throw new Error(`Could not make a ${difficulty} puzzle for ${seed}`);
}

/**
 * Grow a neighbourhood: start from one house, keep running a string out
 * from a random house in a straight line to a new house. The strings laid
 * while growing are one answer; the house numbers come from them.
 */
function grow(rand: () => number, r: Recipe): House[] | null {
  const { width: w, height: h } = r;
  const target = randInt(rand, r.minHouses, r.maxHouses);
  const houseAt = new Int16Array(w * h).fill(-1);
  const used = new Uint8Array(w * h); // cells a string passes over
  const houses: { x: number; y: number }[] = [];
  const pairs = new Map<string, number>();

  const free = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < w && y < h && houseAt[y * w + x] === -1 && !used[y * w + x];
  const crowded = (x: number, y: number, from: number) => {
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const o = houseAt[ny * w + nx];
      if (o !== -1 && o !== from) return true;
    }
    return false;
  };
  const add = (x: number, y: number) => {
    houseAt[y * w + x] = houses.length;
    houses.push({ x, y });
  };

  add(randInt(rand, 0, w - 1), randInt(rand, 0, h - 1));
  let tries = 0;
  while (houses.length < target && tries++ < 3000) {
    const from = randInt(rand, 0, houses.length - 1);
    const [dx, dy] = DIRS[randInt(rand, 0, 3)];
    const start = houses[from];
    // How far can we go?
    let max = 0;
    for (let d = 1; ; d++) {
      if (!free(start.x + dx * d, start.y + dy * d)) break;
      max = d;
    }
    if (max < 2) continue;
    const dist = randInt(rand, 2, Math.min(max, Math.max(2, Math.ceil(Math.max(w, h) * 0.6))));
    const tx = start.x + dx * dist;
    const ty = start.y + dy * dist;
    if (crowded(tx, ty, from)) continue;
    for (let d = 1; d < dist; d++) used[(start.y + dy * d) * w + start.x + dx * d] = 1;
    add(tx, ty);
    const to = houses.length - 1;
    pairs.set(key(from, to), rand() < r.doubleChance ? 2 : 1);
  }
  if (houses.length < r.minHouses) return null;

  // Number the houses top-to-bottom, left-to-right, so ids match positions.
  const order = houses.map((p, i) => ({ ...p, old: i })).sort((a, b) => a.y - b.y || a.x - b.x);
  const newId = new Map(order.map((p, i) => [p.old, i]));
  const out: House[] = order.map((p, i) => ({ id: i, x: p.x, y: p.y, need: 0 }));
  const strings = new Map<string, number>();
  for (const [k, v] of pairs) {
    const [a, b] = k.split("-").map(Number);
    strings.set(key(newId.get(a)!, newId.get(b)!), v);
  }

  // Extra strings on free links that cross nothing laid: makes loops.
  const probe = buildBoard({ width: w, height: h, houses: out, difficulty: "easy", seed: "" });
  const laid = new Set<number>();
  for (const l of probe.links) if (strings.has(key(l.a, l.b))) laid.add(l.id);
  for (const l of probe.links) {
    if (laid.has(l.id) || rand() >= r.loopChance) continue;
    if (probe.crosses[l.id].some((c) => laid.has(c))) continue;
    laid.add(l.id);
    strings.set(key(l.a, l.b), rand() < r.doubleChance ? 2 : 1);
  }

  for (const [k, v] of strings) {
    const [a, b] = k.split("-").map(Number);
    out[a].need += v;
    out[b].need += v;
  }
  return out;
}

function key(a: number, b: number) {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}
