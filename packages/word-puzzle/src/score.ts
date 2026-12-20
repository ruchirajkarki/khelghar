import { baseOf, normalize, splitAksharas } from "./akshara";

/**
 * How one guessed tile compares with the answer:
 * - correct: the same akshara in the same place.
 * - present: this exact akshara is in the answer, in another place.
 * - base: same place and same consonant (or conjunct), but a different
 *   vowel sign or ँ ं ः. Guess "कि" where the answer has "का".
 * - absent: none of the above.
 */
export type TileState = "correct" | "present" | "base" | "absent";

/**
 * Score a guess. Repeated aksharas work like the classic game: exact
 * matches first, then each remaining copy in the answer can light up one
 * "present" tile. "base" is only about the same position, so it uses no
 * copies. A tile that could be both "present" and "base" shows "present".
 */
export function scoreGuess(
  guess: readonly string[] | string,
  answer: readonly string[] | string,
): TileState[] {
  const g = typeof guess === "string" ? splitAksharas(guess) : guess.map(normalize);
  const a = typeof answer === "string" ? splitAksharas(answer) : answer.map(normalize);
  if (g.length !== a.length)
    throw new Error(`Guess has ${g.length} aksharas, the answer has ${a.length}`);

  const states: TileState[] = g.map(() => "absent");
  const left = new Map<string, number>();
  for (let i = 0; i < a.length; i++) {
    if (g[i] === a[i]) states[i] = "correct";
    else left.set(a[i]!, (left.get(a[i]!) ?? 0) + 1);
  }
  for (let i = 0; i < g.length; i++) {
    if (states[i] === "correct") continue;
    const n = left.get(g[i]!) ?? 0;
    if (n > 0) {
      states[i] = "present";
      left.set(g[i]!, n - 1);
    } else if (baseOf(g[i]!) === baseOf(a[i]!)) {
      states[i] = "base";
    }
  }
  return states;
}
