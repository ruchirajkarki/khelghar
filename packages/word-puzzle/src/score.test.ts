import { describe, expect, it } from "vitest";
import { scoreGuess } from "./score";

describe("scoreGuess", () => {
  it("all correct", () => {
    expect(scoreGuess("किताब", "किताब")).toEqual(["correct", "correct", "correct"]);
  });
  it("right akshara in the wrong place is present", () => {
    // ब at the end of किताब; guess has ब first.
    expect(scoreGuess("बजार", "किताब")).toEqual(["present", "absent", "absent"]);
  });
  it("same consonant with another matra is base", () => {
    // का vs कि in place 1
    expect(scoreGuess("कागज", "किताब")).toEqual(["base", "absent", "absent"]);
  });
  it("same consonant with a nasal mark is base", () => {
    expect(scoreGuess(["कँ", "ता", "ब"], ["क", "ता", "ब"])).toEqual(["base", "correct", "correct"]);
  });
  it("a conjunct doesn't match its first consonant", () => {
    expect(scoreGuess(["न", "म", "स"], ["न", "म", "स्ते"])).toEqual(["correct", "correct", "absent"]);
  });
  it("present beats base when the exact akshara is elsewhere", () => {
    // answer: मा मि म ; guess: मि ...
    expect(scoreGuess(["मि", "का", "ल"], ["मा", "मि", "न"])).toEqual([
      "present",
      "absent",
      "absent",
    ]);
  });
  it("repeated aksharas only light up as many times as the answer has them", () => {
    expect(scoreGuess(["क", "क", "क"], ["ख", "क", "ग"])).toEqual(["absent", "correct", "absent"]);
    expect(scoreGuess(["क", "क", "ल"], ["ख", "ग", "क"])).toEqual(["present", "absent", "absent"]);
  });
  it("a used-up copy falls back to base", () => {
    // answer has one "कि" (place 3); place 1 of answer is "का".
    expect(scoreGuess(["कि", "कि", "ल"], ["का", "म", "कि"])).toEqual([
      "present",
      "absent",
      "absent",
    ]);
    expect(scoreGuess(["कि", "म", "कि"], ["का", "म", "कि"])).toEqual([
      "base",
      "correct",
      "correct",
    ]);
  });
  it("vowels of one family are base", () => {
    expect(scoreGuess(["अ", "का", "श"], ["आ", "का", "श"])).toEqual(["base", "correct", "correct"]);
  });
  it("throws on different lengths", () => {
    expect(() => scoreGuess("कलम", "नमस्ते तिमी")).toThrow();
  });
});
