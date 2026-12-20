import { describe, expect, it } from "vitest";
import { baseOf, cleanInput, isWellFormed, normalize, splitAksharas } from "./akshara";

describe("splitAksharas", () => {
  it.each([
    ["किताब", ["कि", "ता", "ब"]],
    ["नमस्ते", ["न", "म", "स्ते"]],
    ["विद्यार्थी", ["वि", "द्या", "र्थी"]],
    ["क्यामेरा", ["क्या", "मे", "रा"]],
    ["अँध्यारो", ["अँ", "ध्या", "रो"]],
    ["सङ्गीत", ["स", "ङ्गी", "त"]],
    ["गौँथली", ["गौँ", "थ", "ली"]],
    ["चन्द्रमा", ["च", "न्द्र", "मा"]],
    ["इन्द्रेणी", ["इ", "न्द्रे", "णी"]],
    ["छन्", ["छ", "न्"]],
    ["दुःख", ["दुः", "ख"]],
    ["आकाश", ["आ", "का", "श"]],
    ["ज्ञान", ["ज्ञा", "न"]],
  ])("%s", (word, parts) => {
    expect(splitAksharas(word)).toEqual(parts);
  });

  it("drops spaces and Latin letters", () => {
    expect(splitAksharas("कि ता-ब x")).toEqual(["कि", "ता", "ब"]);
  });

  it("treats joiners the same way (eyelash ra)", () => {
    expect(splitAksharas("र्\u200Dय")).toEqual(splitAksharas("र्य"));
  });

  it("treats precomposed and decomposed nukta letters the same", () => {
    expect(normalize("\u095B")).toBe(normalize("\u091C\u093C"));
  });
});

describe("isWellFormed", () => {
  it.each(["क", "कि", "क्ष", "स्ते", "अँ", "दुः", "न्", "कँ"])("accepts %s", (a) =>
    expect(isWellFormed(a)).toBe(true),
  );
  it.each(["ि", "किा", "आा", "क्ि", "अ्", "का्", "कँा"])("rejects %s", (a) =>
    expect(isWellFormed(a)).toBe(false),
  );
});

describe("baseOf", () => {
  it("strips vowel signs and nasal marks", () => {
    expect(baseOf("कि")).toBe("क");
    expect(baseOf("का")).toBe("क");
    expect(baseOf("कँ")).toBe("क");
    expect(baseOf("स्ते")).toBe("स्त");
  });
  it("groups long and short vowels", () => {
    expect(baseOf("आ")).toBe(baseOf("अ"));
    expect(baseOf("ई")).toBe(baseOf("इँ"));
  });
  it("keeps different conjuncts apart", () => {
    expect(baseOf("स्त")).not.toBe(baseOf("स"));
  });
});

describe("cleanInput", () => {
  it("keeps Devanagari letters only", () => {
    expect(cleanInput(" कि ता ब 123 abc ")).toBe("किताब");
  });
});
