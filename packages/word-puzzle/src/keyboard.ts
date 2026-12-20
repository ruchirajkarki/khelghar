import {
  cleanInput,
  HALANT,
  isConsonant,
  isIndependentVowel,
  isModifier,
  isVowelSign,
  isWellFormed,
  splitAksharas,
} from "./akshara";
import { type Guess, WORD_LENGTH } from "./game";

/** Independent vowels, used at the start of an akshara. */
export const VOWEL_KEYS = ["अ", "आ", "इ", "ई", "उ", "ऊ", "ऋ", "ए", "ऐ", "ओ", "औ"];

/** Vowel signs and marks that go on the akshara being typed, then the halant. */
export const SIGN_KEYS = ["ा", "ि", "ी", "ु", "ू", "ृ", "े", "ै", "ो", "ौ", "ं", "ँ", "ः", HALANT];

/** Consonants in the usual order, a row per group, plus the three common conjuncts. */
export const CONSONANT_ROWS = [
  ["क", "ख", "ग", "घ", "ङ", "च", "छ", "ज", "झ", "ञ"],
  ["ट", "ठ", "ड", "ढ", "ण", "त", "थ", "द", "ध", "न"],
  ["प", "फ", "ब", "भ", "म", "य", "र", "ल", "व"],
  ["श", "ष", "स", "ह", "क्ष", "त्र", "ज्ञ"],
];

/**
 * Add a key (or typed text) to the guess being typed. Returns the new text,
 * or null when it wouldn't make sense: a vowel sign with nothing to sit on,
 * two vowel signs on one akshara, or a fourth akshara.
 */
export function appendInput(current: string, add: string): string | null {
  const next = cleanInput(current + add);
  if (next === cleanInput(current)) return null;
  const tiles = splitAksharas(next);
  if (tiles.length > WORD_LENGTH) return null;
  if (!tiles.every(isWellFormed)) return null;
  return next;
}

/**
 * Take typed text (for example from a phone's Nepali keyboard) and keep as
 * much of it as fits: Devanagari letters only, up to the first character that doesn't fit.
 */
export function fitInput(text: string): string {
  let out = "";
  for (const ch of cleanInput(text)) {
    const next = appendInput(out, ch);
    if (next === null) break;
    out = next;
  }
  return out;
}

/** Remove the last character typed (one code point, so "कि" becomes "क"). */
export function backspace(current: string): string {
  const chars = [...current];
  chars.pop();
  return chars.join("");
}

/** Whether a sign key can go on the end of the current text right now. */
export function canAdd(current: string, key: string): boolean {
  return appendInput(current, key) !== null;
}

/** What the sign key would look like on the akshara being typed, e.g. "क" + "ि" shows "कि". */
export function signPreview(current: string, sign: string): string {
  const tiles = splitAksharas(current);
  const last = tiles[tiles.length - 1];
  if (!last || !canAdd(current, sign)) return "\u25CC" + sign; // ◌ dotted circle
  return last + sign;
}

export type KeyState = "correct" | "present" | "absent";

/**
 * Key colours from the guesses so far, only for keys that were typed:
 * - consonants and vowels: green when they sat in a right-place tile (or a
 *   tile whose consonant was right), yellow when in a "present" tile, grey
 *   when that letter isn't anywhere in the answer.
 * - vowel signs: green when in a right-place tile, grey when not in the answer.
 */
export function keyStates(guesses: readonly Guess[], answer: string): Record<string, KeyState> {
  const rank: Record<KeyState, number> = { absent: 0, present: 1, correct: 2 };
  const out: Record<string, KeyState> = {};
  const answerChars = new Set(cleanInput(answer));
  const set = (key: string, s: KeyState) => {
    const now = out[key];
    if (!now || rank[s] > rank[now]) out[key] = s;
  };
  for (const g of guesses) {
    g.tiles.forEach((tile, i) => {
      const st = g.states[i];
      for (const ch of tile) {
        if (ch === HALANT) continue;
        const letter = isConsonant(ch) || isIndependentVowel(ch);
        const sign = isVowelSign(ch) || isModifier(ch);
        if (!letter && !sign) continue;
        if (st === "correct") set(ch, "correct");
        else if (letter && st === "base") set(ch, "correct");
        else if (letter && st === "present") set(ch, "present");
        if (!answerChars.has(ch)) set(ch, "absent");
      }
    });
  }
  return out;
}
