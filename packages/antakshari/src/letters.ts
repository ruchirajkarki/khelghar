/**
 * Letters for antakshari, in two alphabets.
 *
 * The game never sees a song. Players sing over voice chat; the singer only
 * tells us the letter their song ended on (or types the last word, which the
 * browser turns into a letter with lastLetter and never sends).
 *
 * Devanagari is matched by sound, the way people play it out loud:
 * - vowel signs don't count: "मा" ends on म, "मेरो" on र;
 * - a final halanta doesn't count either: "जगत्" ends on त;
 * - letters that sound the same in Nepali speech share one slot:
 *   स/श/ष, इ/ई, उ/ऊ, न/ण (and ङ, ञ, which no song starts with, go to न);
 * - nukta forms count as their base letter (ज़ is ज, ड़ is ड).
 * When an ending could start several ways (क्ष, त्र, ज्ञ, or a hard Latin
 * letter like X), the next singer picks from choicesAfter.
 */

export type Alphabet = "latin" | "devanagari";

export const ALPHABETS: readonly { id: Alphabet; label: string }[] = [
  { id: "devanagari", label: "देवनागरी" },
  { id: "latin", label: "ABC" },
];

export function isAlphabet(x: unknown): x is Alphabet {
  return x === "latin" || x === "devanagari";
}

const LATIN = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

const DEV_VOWELS = ["अ", "आ", "इ", "उ", "ए", "ऐ", "ओ", "औ"];
const DEV_CONSONANTS = [
  "क",
  "ख",
  "ग",
  "घ",
  "च",
  "छ",
  "ज",
  "झ",
  "ट",
  "ठ",
  "ड",
  "ढ",
  "त",
  "थ",
  "द",
  "ध",
  "न",
  "प",
  "फ",
  "ब",
  "भ",
  "म",
  "य",
  "र",
  "ल",
  "व",
  "स",
  "ह",
  "क्ष",
  "त्र",
  "ज्ञ",
];

/** Every letter a song can end on (one per sound slot), in picker order. */
export const LETTERS: Record<Alphabet, readonly string[]> = {
  latin: LATIN,
  devanagari: [...DEV_VOWELS, ...DEV_CONSONANTS],
};

/** Letters hard to start a song with: never dealt as the first letter. */
const HARD: Record<Alphabet, ReadonlySet<string>> = {
  latin: new Set(["Q", "X", "Z"]),
  devanagari: new Set(["ऐ", "औ", "ठ", "ढ", "क्ष", "त्र", "ज्ञ"]),
};

/** Letters the game may deal to start a game (or after a song with no ending given). */
export const START_LETTERS: Record<Alphabet, readonly string[]> = {
  latin: LATIN.filter((l) => !HARD.latin.has(l)),
  devanagari: LETTERS.devanagari.filter((l) => !HARD.devanagari.has(l)),
};

/** Same-sounding Devanagari letters, folded into one slot. */
const DEV_SAME: Record<string, string> = {
  ई: "इ",
  ऊ: "उ",
  ऋ: "र",
  ॠ: "र",
  श: "स",
  ष: "स",
  ण: "न",
  ङ: "न",
  ञ: "न",
  ळ: "ल",
  ऑ: "ओ",
  ऍ: "ए",
};

/** What a slot accepts, for showing: "स / श / ष". */
const DEV_GROUP: Record<string, string> = {
  इ: "इ / ई",
  उ: "उ / ऊ",
  स: "स / श / ष",
  न: "न / ण",
};

/** The next singer's choices after these endings. */
const AFTER: Record<Alphabet, Record<string, string[]>> = {
  latin: { Q: ["Q", "K"], X: ["X", "S"], Z: ["Z", "J", "S"] },
  devanagari: { क्ष: ["क्ष", "क"], त्र: ["त्र", "त"], ज्ञ: ["ज्ञ", "ग", "ज"] },
};

/** A letter as the player typed or tapped it, folded to its slot; null if it isn't one. */
export function canonicalLetter(alphabet: Alphabet, input: unknown): string | null {
  if (typeof input !== "string") return null;
  if (alphabet === "latin") {
    const l = input
      .normalize("NFD")
      .replace(/[^A-Za-z]/g, "")
      .toUpperCase();
    return l.length === 1 ? l : null;
  }
  const s = input
    .normalize("NFD")
    .replace(/\u093C/g, "")
    .trim();
  const folded = DEV_SAME[s] ?? s;
  return LETTERS.devanagari.includes(folded) ? folded : null;
}

/** How a letter reads on screen, with the letters that share its slot. */
export function letterLabel(alphabet: Alphabet, letter: string): string {
  return alphabet === "devanagari" ? (DEV_GROUP[letter] ?? letter) : letter;
}

/** The letters the next singer may start with after a song ending on `letter`. */
export function choicesAfter(alphabet: Alphabet, letter: string): string[] {
  return AFTER[alphabet][letter] ?? [letter];
}

const isDevConsonant = (c: string) =>
  (c >= "\u0915" && c <= "\u0939") || (c >= "\u0958" && c <= "\u095F");
const isDevVowel = (c: string) => (c >= "\u0904" && c <= "\u0914") || c === "\u0960";
/** Vowel signs (matras), including the rare vocalic ones. */
const isMatra = (c: string) =>
  (c >= "\u093E" && c <= "\u094C") ||
  c === "\u0962" ||
  c === "\u0963" ||
  c === "\u0955" ||
  c === "\u0956" ||
  c === "\u0957";
/** Marks after a syllable that don't change its letter: ँ ं ः ऽ, ZWJ/ZWNJ. */
const isTrailingMark = (c: string) =>
  c === "\u0901" ||
  c === "\u0902" ||
  c === "\u0903" ||
  c === "\u093D" ||
  c === "\u200C" ||
  c === "\u200D";
const HALANT = "\u094D";

const CONJUNCTS: Record<string, string> = {
  क्ष: "क्ष",
  त्र: "त्र",
  ज्ञ: "ज्ञ",
};

/**
 * The letter a word (the last word of a song) ends on, folded to its slot,
 * or null when there is no letter of that alphabet in it.
 */
export function lastLetter(alphabet: Alphabet, word: string): string | null {
  if (alphabet === "latin") {
    const letters = word.normalize("NFD").replace(/[^A-Za-z]/g, "");
    return letters ? letters.at(-1)!.toUpperCase() : null;
  }
  // NFD splits ज़ into ज + nukta; then drop the nukta.
  const chars = [...word.normalize("NFD").replace(/\u093C/g, "")];
  let i = chars.length - 1;
  // Skip anything after the last Devanagari letter (spaces, ।, punctuation).
  while (
    i >= 0 &&
    !isDevConsonant(chars[i]) &&
    !isDevVowel(chars[i]) &&
    !isMatra(chars[i]) &&
    chars[i] !== HALANT
  )
    i--;
  while (i >= 0 && (isTrailingMark(chars[i]) || isMatra(chars[i]) || chars[i] === HALANT)) i--;
  if (i < 0) return null;
  const c = chars[i];
  if (isDevVowel(c)) return canonicalLetter("devanagari", c);
  if (!isDevConsonant(c)) return null;
  // क्ष, त्र and ज्ञ count as letters of their own.
  if (i >= 2 && chars[i - 1] === HALANT) {
    const pair = chars[i - 2] + HALANT + c;
    if (CONJUNCTS[pair]) return CONJUNCTS[pair];
  }
  return canonicalLetter("devanagari", c);
}

/** A random letter to start with. */
export function randomStartLetter(alphabet: Alphabet, rng: () => number = Math.random): string {
  const pool = START_LETTERS[alphabet];
  return pool[Math.floor(rng() * pool.length) % pool.length];
}
