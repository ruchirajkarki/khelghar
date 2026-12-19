/**
 * Checking guesses. Forgiving on purpose: case, spaces, dashes and the usual
 * romanised-Nepali spelling swaps (aa/a, ee/i, w/v, ph/f, sh/s, chh/ch...)
 * don't matter, so "daal bhaat", "Dal-Bhat" and "dalbhat" all count.
 */
import type { Word } from "./words";

/** Lower-case letters and digits only, accents dropped. Keeps non-Latin letters. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

/** A looser key that folds common romanisation differences together. */
export function looseKey(text: string): string {
  return normalize(text)
    .replace(/chh/g, "ch")
    .replace(/ph/g, "f")
    .replace(/sh/g, "s")
    .replace(/w/g, "v")
    .replace(/aa/g, "a")
    .replace(/ee/g, "i")
    .replace(/ii/g, "i")
    .replace(/oo/g, "u")
    .replace(/uu/g, "u")
    .replace(/(.)\1+/g, "$1");
}

/** Every accepted answer for a word, as loose keys. */
export function answerKeys(word: Word): string[] {
  return [...new Set([word.text, ...word.also].map(looseKey).filter(Boolean))];
}

/** Edit distance, stopping early once it passes `max`. */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      cur.push(v);
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

export type GuessCheck = "correct" | "close" | "wrong";

/**
 * Is this guess right? "close" means one letter off (only for answers of 4+
 * letters), so we can whisper "so close!" to the guesser alone.
 */
export function checkGuess(word: Word, guess: string): GuessCheck {
  const key = looseKey(guess);
  if (!key) return "wrong";
  const keys = answerKeys(word);
  if (keys.includes(key)) return "correct";
  if (keys.some((k) => k.length >= 4 && editDistance(k, key, 1) <= 1)) return "close";
  return "wrong";
}

/**
 * Does a chat line give the answer away? Used for lines that only some
 * players see, and to stop the drawer typing the word.
 */
export function containsAnswer(word: Word, text: string): boolean {
  const key = looseKey(text);
  return answerKeys(word).some((k) => k.length >= 3 && key.includes(k));
}
