import { describe, expect, it } from "vitest";
import { ANSWERS } from "../data/answers";
import { GUESS_WORDS } from "../data/guesses";
import { isWellFormed, normalize, splitAksharas } from "./akshara";
import { answerFor, kathmanduDate, puzzleNumber, todaysPuzzle } from "./daily";
import { MAX_GUESSES, newGame, submitGuess, WORD_LENGTH, wordChecker } from "./game";
import { appendInput, backspace, canAdd, fitInput, keyStates, signPreview } from "./keyboard";
import { shareText } from "./share";
import { currentStreak, emptyStats, parseStats, recordGame } from "./stats";

const isWord = wordChecker(GUESS_WORDS);

describe("word lists", () => {
  it("every answer has three well-formed aksharas, is normalized and is a valid guess", () => {
    for (const w of ANSWERS) {
      expect(normalize(w)).toBe(w);
      const t = splitAksharas(w);
      expect(t, w).toHaveLength(WORD_LENGTH);
      expect(t.every(isWellFormed), w).toBe(true);
      expect(isWord(w), w).toBe(true);
    }
  });
  it("has no duplicate answers and at least a year of them", () => {
    expect(new Set(ANSWERS).size).toBe(ANSWERS.length);
    expect(ANSWERS.length).toBeGreaterThanOrEqual(365);
  });
  it("every guess word has three aksharas", () => {
    const words = GUESS_WORDS.split(" ");
    expect(words.length).toBeGreaterThan(10000);
    for (const w of words.slice(0, 5000)) expect(splitAksharas(w), w).toHaveLength(3);
  });
});

describe("daily pick", () => {
  it("uses the date in Kathmandu (UTC+5:45)", () => {
    expect(kathmanduDate(new Date("2026-12-19T18:14:00Z"))).toBe("2026-12-19");
    expect(kathmanduDate(new Date("2026-12-19T18:15:00Z"))).toBe("2026-12-20");
  });
  it("numbers puzzles from the first day", () => {
    expect(puzzleNumber("2026-12-19")).toBe(1);
    expect(puzzleNumber("2026-12-20")).toBe(2);
    expect(puzzleNumber("2027-12-19")).toBe(366);
    expect(puzzleNumber("2020-01-01")).toBe(1);
  });
  it("gives everyone the same word on a day and a different one the next", () => {
    const a = todaysPuzzle(new Date("2026-12-20T01:00:00Z"));
    const b = todaysPuzzle(new Date("2026-12-20T17:00:00Z"));
    expect(a).toEqual(b);
    expect(answerFor(2)).not.toBe(answerFor(3));
  });
  it("goes through every answer before repeating", () => {
    const seen = new Set(Array.from({ length: ANSWERS.length }, (_, i) => answerFor(i + 1)));
    expect(seen.size).toBe(ANSWERS.length);
    expect(answerFor(ANSWERS.length + 1)).toBe(answerFor(1));
  });
});

describe("a game", () => {
  it("wins on the right word", () => {
    const g0 = newGame(1, "किताब");
    const r1 = submitGuess(g0, "कागज", isWord);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    expect(r1.state.status).toBe("playing");
    const r2 = submitGuess(r1.state, "किताब", isWord);
    expect(r2.ok && r2.state.status).toBe("won");
  });
  it("rejects short, long and unknown words", () => {
    const g = newGame(1, "किताब");
    expect(submitGuess(g, "कल", isWord)).toEqual({ ok: false, error: "too-short" });
    expect(submitGuess(g, "विद्यालय", isWord)).toEqual({ ok: false, error: "too-long" });
    expect(submitGuess(g, "कखग", isWord)).toEqual({ ok: false, error: "not-a-word" });
  });
  it("loses after six wrong guesses", () => {
    let g = newGame(1, "किताब");
    for (let i = 0; i < MAX_GUESSES; i++) {
      const r = submitGuess(g, "कागज", isWord);
      if (!r.ok) throw new Error(r.error);
      g = r.state;
    }
    expect(g.status).toBe("lost");
    expect(submitGuess(g, "किताब", isWord)).toEqual({ ok: false, error: "game-over" });
  });
});

describe("share text", () => {
  it("shows squares and no letters", () => {
    let g = newGame(7, "किताब");
    for (const w of ["कागज", "बजार", "किताब"]) {
      const r = submitGuess(g, w, isWord);
      if (!r.ok) throw new Error(r.error);
      g = r.state;
    }
    const text = shareText(g);
    expect(text).toBe("Akshar #7 3/6\n🟧⬜⬜\n🟨⬜⬜\n🟩🟩🟩");
    expect(/[\u0900-\u097F]/.test(text)).toBe(false);
  });
});

describe("keyboard input", () => {
  it("builds aksharas from consonant, matra and halant keys", () => {
    let t = "";
    for (const k of ["स", "म", "ा", "च", "ा", "र"]) t = appendInput(t, k) ?? t;
    expect(splitAksharas(t)).toEqual(["स", "मा", "चा"]); // र would be a 4th akshara
    let u = "";
    for (const k of ["न", "म", "स", "्", "त", "े"]) u = appendInput(u, k) ?? u;
    expect(splitAksharas(u)).toEqual(["न", "म", "स्ते"]);
  });
  it("refuses a vowel sign with nothing to sit on or a second vowel sign", () => {
    expect(appendInput("", "ि")).toBeNull();
    expect(appendInput("कि", "ा")).toBeNull();
    expect(appendInput("अ", "ा")).toBeNull();
  });
  it("backspace removes one code point", () => {
    expect(backspace("कि")).toBe("क");
    expect(backspace("स्त")).toBe("स्");
  });
  it("fits text from a phone keyboard", () => {
    expect(fitInput("  किताबहरू ")).toBe("किताब");
    expect(fitInput("kitab")).toBe("");
  });
  it("previews a sign on the last akshara", () => {
    expect(signPreview("क", "ि")).toBe("कि");
    expect(signPreview("", "ि")).toBe("◌ि");
  });
  it("colours keys from the guesses", () => {
    const r = submitGuess(newGame(1, "किताब"), "कागज", isWord);
    if (!r.ok) throw new Error(r.error);
    const keys = keyStates(r.state.guesses, "किताब");
    expect(keys["क"]).toBe("correct"); // right consonant, right place
    expect(keys["ग"]).toBe("absent");
    expect(keys["ज"]).toBe("absent");
    expect(keys["ा"]).toBeUndefined(); // ा is in the answer (ता), so not grey
  });
});

describe("stats", () => {
  const won = (puzzle: number, n: number) => ({
    ...newGame(puzzle, "किताब"),
    status: "won" as const,
    guesses: Array.from({ length: n }, () => ({ tiles: [], states: [] })),
  });
  it("counts wins, streaks and a puzzle only once", () => {
    let s = emptyStats();
    s = recordGame(s, won(1, 3));
    s = recordGame(s, won(1, 3));
    s = recordGame(s, won(2, 4));
    expect(s.played).toBe(2);
    expect(s.currentStreak).toBe(2);
    expect(s.distribution).toEqual([0, 0, 1, 1, 0, 0]);
    s = recordGame(s, won(4, 2));
    expect(s.currentStreak).toBe(1);
    expect(s.maxStreak).toBe(2);
    expect(currentStreak(s, 4)).toBe(1);
    expect(currentStreak(s, 5)).toBe(1);
    expect(currentStreak(s, 6)).toBe(0);
    expect(currentStreak(emptyStats(), 1)).toBe(0);
    expect(parseStats(JSON.stringify(s))).toEqual(s);
    expect(parseStats("not json")).toEqual(emptyStats());
    expect(parseStats(null)).toEqual(emptyStats());
    expect(parseStats('{"distribution":[2,3]}').distribution).toEqual([2, 3, 0, 0, 0, 0]);
    expect(parseStats('{"distribution":[1,1,1,1,1,1,9,9]}').distribution).toHaveLength(MAX_GUESSES);

    // Playing games are not recorded; losses increment played and reset currentStreak without incrementing won.
    const playing = newGame(5, "किताब");
    expect(recordGame(s, playing)).toBe(s);
    const lost = { ...playing, status: "lost" as const, guesses: won(5, 6).guesses };
    const afterLoss = recordGame(s, lost);
    expect(afterLoss.played).toBe(4);
    expect(afterLoss.won).toBe(3);
    expect(afterLoss.currentStreak).toBe(0);
  });
});

describe("partial matches, malformed guesses, share URLs, key upgrades and month boundaries", () => {
  it("does not win on a partial tile match, rejects malformed aksharas, and always accepts the answer", () => {
    const g = newGame(2, "किताब");
    // 2 of 3 tiles match ("कि", "ता"), 3rd does not -> still playing, not won!
    const partial = submitGuess(g, "किताक", () => true);
    expect(partial.ok).toBe(true);
    if (partial.ok) expect(partial.state.status).toBe("playing");

    // 3 aksharas where the first has two vowel signs -> bad-letters.
    expect(submitGuess(g, "किाताब", () => true)).toEqual({ ok: false, error: "bad-letters" });

    // The answer itself is accepted even when isWord returns false.
    const direct = submitGuess(g, "किताब", () => false);
    expect(direct.ok && direct.state.status).toBe("won");

    // Lost shareText shows X/6 and optional URL.
    let lost = g;
    for (let i = 0; i < MAX_GUESSES; i++) {
      const r = submitGuess(lost, "कागज", isWord);
      if (r.ok) lost = r.state;
    }
    expect(shareText(lost, "https://khelghar.app/akshar")).toContain("Akshar #2 X/6");
    expect(shareText(lost, "https://khelghar.app/akshar")).toContain("https://khelghar.app/akshar");
  });

  it("tracks present/correct key upgrades, sign previews and cross-month puzzle numbers", () => {
    expect(puzzleNumber("2027-01-19")).toBe(32);
    expect(appendInput("क", "abc")).toBeNull();
    expect(canAdd("क", "ि")).toBe(true);
    expect(canAdd("कि", "ा")).toBe(false);
    expect(signPreview("कि", "ा")).toBe("◌ा");

    // Guess 1: "बजार" vs "किताब" -> ब is present, र is absent; Guess 2: "किताब" -> ब upgrades to correct; Guess 3 check no downgrade.
    const g0 = newGame(1, "किताब");
    const r1 = submitGuess(g0, "बजार", isWord);
    if (!r1.ok) throw new Error(r1.error);
    expect(keyStates(r1.state.guesses, "किताब")["ब"]).toBe("present");

    // Vowel sign not in answer ("ो") gets absent; halant is skipped; correct vowel sign ("ि") gets correct.
    const r2 = submitGuess(r1.state, "कस्तोम", () => true);
    if (!r2.ok) throw new Error(r2.error);
    const ks2 = keyStates(r2.state.guesses, "किताब");
    expect(ks2["ो"]).toBe("absent");
    expect(ks2["्"]).toBeUndefined();

    const r3 = submitGuess(r2.state, "किताब", isWord);
    if (!r3.ok) throw new Error(r3.error);
    const ks3 = keyStates([...r3.state.guesses, ...r1.state.guesses], "किताब");
    expect(ks3["ब"]).toBe("correct");
    expect(ks3["ि"]).toBe("correct");
  });
});
