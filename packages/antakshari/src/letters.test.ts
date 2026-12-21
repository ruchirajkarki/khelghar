import { describe, expect, it } from "vitest";
import {
  canonicalLetter,
  choicesAfter,
  isAlphabet,
  LETTERS,
  lastLetter,
  letterLabel,
  randomStartLetter,
  START_LETTERS,
} from "./letters";

describe("lastLetter, Latin", () => {
  it("takes the last letter, ignoring punctuation and accents", () => {
    expect(lastLetter("latin", "dil")).toBe("L");
    expect(lastLetter("latin", "Resham!")).toBe("M");
    expect(lastLetter("latin", "café")).toBe("E");
    expect(lastLetter("latin", "...")).toBeNull();
  });
});

describe("lastLetter, Devanagari (by sound)", () => {
  it("skips vowel signs: मा ends on म, मेरो on र", () => {
    expect(lastLetter("devanagari", "माया")).toBe("य");
    expect(lastLetter("devanagari", "मेरो")).toBe("र");
    expect(lastLetter("devanagari", "पानी")).toBe("न");
  });
  it("skips a final halanta and nasal marks", () => {
    expect(lastLetter("devanagari", "जगत्")).toBe("त");
    expect(lastLetter("devanagari", "गाऊँ")).toBe("उ");
    expect(lastLetter("devanagari", "हुँ")).toBe("ह");
    expect(lastLetter("devanagari", "संसारं")).toBe("र");
  });
  it("ends on a vowel letter when the word does", () => {
    expect(lastLetter("devanagari", "आओ")).toBe("ओ");
    expect(lastLetter("devanagari", "जाए")).toBe("ए");
    expect(lastLetter("devanagari", "अ")).toBe("अ");
    expect(lastLetter("devanagari", "आऔ")).toBe("औ");
    expect(lastLetter("devanagari", "ॠ")).toBe("र");
  });
  it("handles boundary consonants, visarga, avagraha and joiners", () => {
    expect(lastLetter("devanagari", "एक")).toBe("क");
    expect(lastLetter("devanagari", "राह")).toBe("ह");
    expect(lastLetter("devanagari", "नमोः")).toBe("म");
    expect(lastLetter("devanagari", "कोऽ")).toBe("क");
    expect(lastLetter("devanagari", "म\u200C\u200D")).toBe("म");
    expect(lastLetter("devanagari", "क a\u093E")).toBeNull();
    expect(lastLetter("devanagari", "क a\u094C")).toBeNull();
  });
  it("folds same-sounding letters into one slot", () => {
    expect(lastLetter("devanagari", "देश")).toBe("स");
    expect(lastLetter("devanagari", "वर्ष")).toBe("स");
    expect(lastLetter("devanagari", "प्राण")).toBe("न");
    expect(lastLetter("devanagari", "नदी")).toBe("द");
  });
  it("reads nukta letters as their base letter", () => {
    expect(lastLetter("devanagari", "राज़")).toBe("ज");
    expect(lastLetter("devanagari", "पहाड़")).toBe("ड");
  });
  it("keeps क्ष, त्र and ज्ञ as letters of their own", () => {
    expect(lastLetter("devanagari", "रक्षा")).toBe("क्ष");
    expect(lastLetter("devanagari", "मित्र")).toBe("त्र");
    expect(lastLetter("devanagari", "यज्ञ")).toBe("ज्ञ");
  });
  it("takes the last consonant of other clusters", () => {
    expect(lastLetter("devanagari", "मस्त")).toBe("त");
    expect(lastLetter("devanagari", "प्यार")).toBe("र");
  });
  it("ignores trailing punctuation and text in other scripts", () => {
    expect(lastLetter("devanagari", "घर।")).toBe("र");
    expect(lastLetter("devanagari", "hello")).toBeNull();
  });
});

describe("letters and choices", () => {
  it("every folded letter is a letter of the alphabet", () => {
    expect(isAlphabet("latin")).toBe(true);
    expect(isAlphabet("devanagari")).toBe(true);
    expect(isAlphabet("other")).toBe(false);
    for (const c of ["ई", "ऊ", "श", "ष", "ण", "ङ", "ञ", "ऋ"]) {
      expect(LETTERS.devanagari).toContain(canonicalLetter("devanagari", c));
    }
    expect(canonicalLetter("devanagari", " ज़ ")).toBe("ज");
    expect(canonicalLetter("devanagari", "x")).toBeNull();
    expect(canonicalLetter("latin", 42)).toBeNull();
    expect(canonicalLetter("latin", "q")).toBe("Q");
    expect(canonicalLetter("latin", "qq")).toBeNull();
  });
  it("lets the next singer pick after an ambiguous ending", () => {
    expect(choicesAfter("devanagari", "क्ष")).toEqual(["क्ष", "क"]);
    expect(choicesAfter("devanagari", "ज्ञ")).toEqual(["ज्ञ", "ग", "ज"]);
    expect(choicesAfter("latin", "X")).toEqual(["X", "S"]);
    expect(choicesAfter("devanagari", "म")).toEqual(["म"]);
  });
  it("shows the letters sharing a slot", () => {
    expect(letterLabel("devanagari", "स")).toBe("स / श / ष");
    expect(letterLabel("devanagari", "क")).toBe("क");
    expect(letterLabel("latin", "स")).toBe("स");
    expect(letterLabel("latin", "S")).toBe("S");
  });
  it("never deals a hard letter to start", () => {
    for (const a of ["latin", "devanagari"] as const) {
      for (let i = 0; i < 50; i++) {
        const l = randomStartLetter(a, () => i / 50);
        expect(START_LETTERS[a]).toContain(l);
      }
      expect(START_LETTERS[a].every((l) => LETTERS[a].includes(l))).toBe(true);
    }
    expect(START_LETTERS.latin).not.toContain("X");
    expect(START_LETTERS.devanagari).not.toContain("क्ष");
  });
});
