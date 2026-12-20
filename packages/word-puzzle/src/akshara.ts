/**
 * Devanagari text split into aksharas (written syllables), the "letters" of
 * this game. Comparing raw Unicode code points doesn't work for Nepali: "कि"
 * is two code points (क + ि) but one letter on screen, and "क्ष" is three.
 *
 * An akshara here is:
 *   - a consonant, plus any consonants joined to it by a halant (्) to make
 *     a conjunct, then at most one vowel sign (matra) and any of ँ ं ः; or
 *   - an independent vowel (अ आ इ ...) with any of ँ ं ः.
 * A halant at the end of a word stays on the last akshara ("छन्" is छ + न्).
 */

const ZWNJ = "\u200C";
const ZWJ = "\u200D";
export const HALANT = "\u094D";
export const NUKTA = "\u093C";

const cp = (ch: string) => ch.codePointAt(0)!;

export function isConsonant(ch: string): boolean {
  const c = cp(ch);
  return (
    (c >= 0x0915 && c <= 0x0939) || (c >= 0x0958 && c <= 0x095f) || (c >= 0x0978 && c <= 0x097f)
  );
}

export function isIndependentVowel(ch: string): boolean {
  const c = cp(ch);
  return (
    (c >= 0x0904 && c <= 0x0914) || c === 0x0960 || c === 0x0961 || (c >= 0x0972 && c <= 0x0977)
  );
}

/** Dependent vowel signs (matras), e.g. ा ि ी ु ू ृ े ै ो ौ. */
export function isVowelSign(ch: string): boolean {
  const c = cp(ch);
  return (
    (c >= 0x093a && c <= 0x093b) ||
    (c >= 0x093e && c <= 0x094c) ||
    (c >= 0x094e && c <= 0x094f) ||
    (c >= 0x0955 && c <= 0x0957) ||
    c === 0x0962 ||
    c === 0x0963
  );
}

/** Chandrabindu ँ, anusvara ं, visarga ः. */
export function isModifier(ch: string): boolean {
  const c = cp(ch);
  return c >= 0x0901 && c <= 0x0903;
}

/** Any character that can be part of an akshara. */
export function isAksharaChar(ch: string): boolean {
  return (
    isConsonant(ch) ||
    isIndependentVowel(ch) ||
    isVowelSign(ch) ||
    isModifier(ch) ||
    ch === HALANT ||
    ch === NUKTA
  );
}

/**
 * The one spelling we compare: NFC, without zero-width joiners (phone
 * keyboards put them in different places for the same word).
 */
export function normalize(text: string): string {
  return text.normalize("NFC").replaceAll(ZWJ, "").replaceAll(ZWNJ, "").normalize("NFC");
}

/** Only the Devanagari letters of some typed text, normalized. */
export function cleanInput(text: string): string {
  let out = "";
  for (const ch of normalize(text)) if (isAksharaChar(ch)) out += ch;
  return out;
}

/** Split Devanagari text into aksharas. Other characters end an akshara and are dropped. */
export function splitAksharas(text: string): string[] {
  const out: string[] = [];
  let cur = "";
  let prev = "";
  for (const ch of normalize(text)) {
    if (!isAksharaChar(ch)) {
      if (cur) out.push(cur);
      cur = "";
      prev = "";
      continue;
    }
    const joins =
      cur !== "" &&
      (isVowelSign(ch) ||
        isModifier(ch) ||
        ch === HALANT ||
        ch === NUKTA ||
        (isConsonant(ch) && prev === HALANT));
    if (joins) {
      cur += ch;
    } else {
      if (cur) out.push(cur);
      cur = ch;
    }
    prev = ch;
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * A well-formed akshara: starts with a consonant or independent vowel, has at
 * most one vowel sign, no vowel sign on an independent vowel or right after a
 * halant, and every later consonant follows a halant.
 */
export function isWellFormed(akshara: string): boolean {
  const chars = [...akshara];
  const first = chars[0];
  if (!first || (!isConsonant(first) && !isIndependentVowel(first))) return false;
  let matras = 0;
  let sawModifier = false;
  for (let i = 1; i < chars.length; i++) {
    const ch = chars[i]!;
    const before = chars[i - 1]!;
    if (isIndependentVowel(ch)) return false;
    if (isConsonant(ch) && before !== HALANT) return false;
    if (isVowelSign(ch)) {
      if (isIndependentVowel(first) || before === HALANT || sawModifier) return false;
      matras++;
    }
    if (ch === HALANT && (isIndependentVowel(first) || isVowelSign(before) || sawModifier))
      return false;
    if (isModifier(ch)) sawModifier = true;
  }
  return matras <= 1;
}

/** Long and short independent vowels share a base, like a consonant with different matras. */
const VOWEL_FAMILY: Record<string, string> = { आ: "अ", ई: "इ", ऊ: "उ", ऐ: "ए", औ: "ओ", ॠ: "ऋ" };

/**
 * The akshara without its vowel sign and without ँ ं ः: the consonant (or
 * conjunct) at its core. "कि", "का" and "कँ" all have the base "क".
 */
export function baseOf(akshara: string): string {
  let out = "";
  for (const ch of normalize(akshara)) {
    if (isVowelSign(ch) || isModifier(ch)) continue;
    out += ch;
  }
  return VOWEL_FAMILY[out] ?? out;
}
