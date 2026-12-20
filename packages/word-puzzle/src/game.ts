import { isWellFormed, normalize, splitAksharas } from "./akshara";
import { scoreGuess, type TileState } from "./score";

/** Words are three aksharas long. */
export const WORD_LENGTH = 3;
export const MAX_GUESSES = 6;

export interface Guess {
  /** The guessed word's aksharas. */
  tiles: string[];
  states: TileState[];
}

export interface GameState {
  puzzle: number;
  answer: string;
  guesses: Guess[];
  status: "playing" | "won" | "lost";
}

export function newGame(puzzle: number, answer: string): GameState {
  return { puzzle, answer: normalize(answer), guesses: [], status: "playing" };
}

export type GuessError = "game-over" | "too-short" | "too-long" | "not-a-word" | "bad-letters";

export type GuessResult = { ok: true; state: GameState } | { ok: false; error: GuessError };

/**
 * Try a guess. `isWord` says whether a word is in the guess list (the web
 * app passes a lookup in the big list, which it loads lazily).
 */
export function submitGuess(
  state: GameState,
  word: string,
  isWord: (w: string) => boolean,
): GuessResult {
  if (state.status !== "playing") return { ok: false, error: "game-over" };
  const clean = normalize(word);
  const tiles = splitAksharas(clean);
  if (tiles.length < WORD_LENGTH) return { ok: false, error: "too-short" };
  if (tiles.length > WORD_LENGTH) return { ok: false, error: "too-long" };
  if (!tiles.every(isWellFormed)) return { ok: false, error: "bad-letters" };
  const joined = tiles.join("");
  if (joined !== normalize(state.answer) && !isWord(joined))
    return { ok: false, error: "not-a-word" };

  const states = scoreGuess(tiles, splitAksharas(state.answer));
  const guesses = [...state.guesses, { tiles, states }];
  const won = states.every((s) => s === "correct");
  const status = won ? "won" : guesses.length >= MAX_GUESSES ? "lost" : "playing";
  return { ok: true, state: { ...state, guesses, status } };
}

/** Plain-language message for a guess error. */
export const GUESS_ERROR_TEXT: Record<GuessError, string> = {
  "game-over": "Today's puzzle is finished. Come back tomorrow.",
  "too-short": "Not enough letters. The word has 3 aksharas.",
  "too-long": "Too many letters. The word has 3 aksharas.",
  "not-a-word": "That word isn't in the word list.",
  "bad-letters": "Some letters don't join up. Check the matras and halants.",
};

/** A lookup for a space-separated word list (the guess list is stored that way). */
export function wordChecker(spaceSeparated: string): (word: string) => boolean {
  const set = new Set(spaceSeparated.split(" ").map(normalize));
  return (word) => set.has(normalize(word));
}
