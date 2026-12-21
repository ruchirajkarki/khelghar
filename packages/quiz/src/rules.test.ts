import { describe, expect, it } from "vitest";
import {
  ANSWER_MS,
  addPlayer,
  allAnswered,
  BUILT_IN_QUESTIONS,
  CATEGORIES,
  cleanName,
  countFor,
  createGame,
  isCategoryChoice,
  MAX_PLAYERS,
  MAX_POINTS,
  MIN_POINTS,
  NAME_MAX,
  nextQuestion,
  normalizeCode,
  openQuestion,
  pickQuestions,
  pointsFor,
  prepareQuestion,
  QUESTIONS_PER_GAME,
  type Question,
  type QuizState,
  questionProblems,
  RuleError,
  revealAnswer,
  standings,
  submitAnswer,
  viewFor,
  winners,
} from "./index";

function seededRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const two = [
  { id: "a", name: "Asha" },
  { id: "b", name: "Bimal" },
];

function game(seed = 1): QuizState {
  return createGame(
    two,
    pickQuestions(BUILT_IN_QUESTIONS, "mixed", QUESTIONS_PER_GAME, seededRng(seed)),
  );
}

describe("question bank", () => {
  it("every question passes the checks", () => {
    for (const q of BUILT_IN_QUESTIONS) {
      expect(questionProblems(q), q.id).toEqual([]);
    }
  });

  it("ids are unique", () => {
    const ids = BUILT_IN_QUESTIONS.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("has well over 150 questions and enough in every category for a game", () => {
    expect(BUILT_IN_QUESTIONS.length).toBeGreaterThanOrEqual(150);
    for (const c of CATEGORIES)
      expect(countFor(BUILT_IN_QUESTIONS, c), c).toBeGreaterThanOrEqual(20);
  });

  it("no song lyrics or finish-the-line questions", () => {
    for (const q of BUILT_IN_QUESTIONS) {
      expect(q.prompt.toLowerCase()).not.toMatch(
        /lyric|finish the line|complete the line|next line/,
      );
    }
  });
});

describe("picking questions", () => {
  it("one category gives only that category", () => {
    const qs = pickQuestions(BUILT_IN_QUESTIONS, "languages", 10, seededRng(3));
    expect(qs).toHaveLength(10);
    expect(qs.every((q) => q.category === "languages")).toBe(true);
    expect(new Set(qs.map((q) => q.id)).size).toBe(10);
  });

  it("mixed spreads across all eight categories", () => {
    const qs = pickQuestions(BUILT_IN_QUESTIONS, "mixed", 10, seededRng(4));
    expect(new Set(qs.map((q) => q.category)).size).toBe(CATEGORIES.length);
  });

  it("avoids recently played questions when it can", () => {
    const first = pickQuestions(BUILT_IN_QUESTIONS, "food", 10, seededRng(5));
    const again = pickQuestions(
      BUILT_IN_QUESTIONS,
      "food",
      10,
      seededRng(6),
      new Set(first.map((q) => q.id)),
    );
    expect(again.filter((q) => first.some((f) => f.id === q.id))).toHaveLength(0);
  });

  it("shuffling options keeps the right answer right", () => {
    const original = BUILT_IN_QUESTIONS[0];
    for (let seed = 0; seed < 20; seed++) {
      const g = prepareQuestion(original, seededRng(seed));
      expect(g.options[g.answer]).toBe(original.options[original.answer]);
      expect([...g.options].sort()).toEqual([...original.options].sort());
    }
  });

  it("refuses when a category is too small", () => {
    expect(() => pickQuestions(BUILT_IN_QUESTIONS.slice(0, 3), "geography", 10)).toThrow(RuleError);
  });

  it("knows valid category choices", () => {
    expect(isCategoryChoice("mixed")).toBe(true);
    expect(isCategoryChoice("food")).toBe(true);
    expect(isCategoryChoice("politics")).toBe(false);
  });
});

describe("scoring", () => {
  it("wrong answers score nothing", () => {
    expect(pointsFor(false, 100)).toBe(0);
  });
  it("faster right answers score more, from 1000 down to 500", () => {
    expect(pointsFor(true, 0)).toBe(MAX_POINTS);
    expect(pointsFor(true, ANSWER_MS)).toBe(MIN_POINTS);
    expect(pointsFor(true, 3000)).toBeGreaterThan(pointsFor(true, 9000));
  });
});

describe("a game", () => {
  it("plays ten questions and ranks the players", () => {
    let s = game();
    const t0 = 1_000_000;
    for (let i = 0; i < QUESTIONS_PER_GAME; i++) {
      expect(s.phase).toBe("ready");
      s = openQuestion(s, t0);
      const right = s.questions[s.index].answer;
      s = submitAnswer(s, "a", right, t0 + 2000);
      expect(allAnswered(s, ["a", "b"])).toBe(false);
      s = submitAnswer(s, "b", (right + 1) % 4, t0 + 1000);
      expect(allAnswered(s, ["a", "b"])).toBe(true);
      s = revealAnswer(s);
      s = nextQuestion(s);
    }
    expect(s.phase).toBe("finished");
    const table = standings(s);
    expect(table[0]).toMatchObject({ id: "a", rank: 1, correct: 10 });
    expect(table[1]).toMatchObject({ id: "b", score: 0, correct: 0 });
    expect(winners(s)).toEqual(["a"]);
  });

  it("one answer per question, only while it's open, and only in time", () => {
    let s = game();
    expect(() => submitAnswer(s, "a", 0, 0)).toThrow("closed");
    s = openQuestion(s, 0);
    expect(() => submitAnswer(s, "a", 9, 10)).toThrow("Pick one");
    expect(() => submitAnswer(s, "zz", 0, 10)).toThrow("not in this game");
    expect(() => submitAnswer(s, "a", 0, ANSWER_MS + 1)).toThrow("Time's up");
    s = submitAnswer(s, "a", 0, 10);
    expect(() => submitAnswer(s, "a", 1, 20)).toThrow("already answered");
  });

  it("no answer means no points", () => {
    let s = openQuestion(game(), 0);
    s = revealAnswer(s);
    expect(s.players.map((p) => p.score)).toEqual([0, 0]);
    expect(s.players[0].answers[0]).toBeNull();
  });

  it("a late joiner starts from zero", () => {
    let s = openQuestion(game(), 0);
    s = submitAnswer(s, "a", s.questions[0].answer, 0);
    s = revealAnswer(s);
    s = addPlayer(nextQuestion(s), { id: "c", name: "Chandra" });
    expect(s.players.find((p) => p.id === "c")).toMatchObject({ score: 0 });
    expect(standings(s).at(-1)?.rank).toBe(2);
  });
});

describe("what each player sees", () => {
  it("hides the question until it opens and the answer until the reveal", () => {
    let s = game();
    let v = viewFor(s, "a");
    expect(v.question).toBeNull();
    expect(v.answer).toBeNull();

    s = openQuestion(s, 0);
    v = viewFor(s, "a");
    expect(v.question?.options).toHaveLength(4);
    expect(v.answer).toBeNull();
    expect(JSON.stringify(v)).not.toContain('"answer":' + s.questions[0].answer + ",");

    s = submitAnswer(s, "b", 2, 500);
    const va = viewFor(s, "a");
    expect(va.scoreboard.find((r) => r.id === "b")).toMatchObject({ answered: true, last: null });
    expect(va.myChoice).toBeNull();
    expect(viewFor(s, "b").myChoice).toBe(2);

    s = revealAnswer(s);
    v = viewFor(s, "a");
    expect(v.answer).toBe(s.questions[0].answer);
    expect(v.scoreboard.find((r) => r.id === "b")?.last?.choice).toBe(2);
  });
});

describe("question validation, protocol helpers, tie-breaks and phase guards", () => {
  it("catches every kind of malformed question in questionProblems", () => {
    const valid: Question = {
      id: "geo-999",
      category: "geography",
      prompt: "Which river flows through Pokhara?",
      options: ["Seti", "Bagmati", "Koshi", "Karnali"],
      answer: 0,
      source: "Wikipedia: Seti Gandaki River",
    };
    expect(
      questionProblems({
        ...valid,
        prompt: "x".repeat(160),
        options: ["a".repeat(48), "b", "c", "d"],
      }),
    ).toEqual([]);
    expect(questionProblems({ ...valid, id: "1geo-999" })).toContain(
      'id "1geo-999" should look like geo-001',
    );
    expect(questionProblems({ ...valid, id: "geo-9999" })).toContain(
      'id "geo-9999" should look like geo-001',
    );
    expect(questionProblems({ ...valid, category: "bad" as Question["category"] })).toContain(
      "unknown category",
    );
    expect(questionProblems({ ...valid, prompt: "   " })).toContain("empty prompt");
    expect(questionProblems({ ...valid, prompt: "x".repeat(161) })).toContain(
      "prompt over 160 characters",
    );
    expect(
      questionProblems({ ...valid, options: ["a", "b", "c"] as unknown as Question["options"] }),
    ).toContain("needs exactly 4 options");
    expect(questionProblems({ ...valid, options: ["a", "  ", "c", "d"] })).toContain(
      "empty option",
    );
    expect(questionProblems({ ...valid, options: ["a".repeat(49), "b", "c", "d"] })).toContain(
      "option over 48 characters",
    );
    expect(questionProblems({ ...valid, options: ["Momo", " momo ", "c", "d"] })).toContain(
      "two options are the same",
    );
    expect(questionProblems({ ...valid, answer: 4 as Question["answer"] })).toContain(
      "answer must be 0 to 3",
    );
    expect(questionProblems({ ...valid, source: "   " })).toContain("no source");
    expect(
      questionProblems({
        ...valid,
        category: "languages",
        prompt: "Which language is this?",
        sample: { text: "   " },
      }),
    ).toContain("a guess-the-language question needs a sample");
  });

  it("cleans names/codes, counts mixed bank, falls back to avoided questions and enforces guards", () => {
    expect(cleanName("  Bimal   Gurung ")).toBe("Bimal Gurung");
    expect(cleanName("Q".repeat(30))).toHaveLength(NAME_MAX);
    expect(cleanName(null)).toBe("");
    expect(normalizeCode("qz-12abx")).toBe("QZAB");
    expect(countFor(BUILT_IN_QUESTIONS, "mixed")).toBe(BUILT_IN_QUESTIONS.length);

    // Fallback to avoided questions when fresh ones aren't enough.
    const foodThree = BUILT_IN_QUESTIONS.filter((q) => q.category === "food").slice(0, 3);
    const picked = pickQuestions(
      foodThree,
      "food",
      3,
      seededRng(2),
      new Set([foodThree[0].id, foodThree[1].id]),
    );
    expect(picked).toHaveLength(3);
    expect(picked[0].id).toBe(foodThree[2].id);

    const qs = pickQuestions(BUILT_IN_QUESTIONS, "food", 1, seededRng(1));
    expect(() => createGame([], qs)).toThrow(RuleError);
    expect(() =>
      createGame(
        Array.from({ length: MAX_PLAYERS + 1 }, (_, i) => ({ id: `p${i}`, name: `P${i}` })),
        qs,
      ),
    ).toThrow(RuleError);
    expect(() => createGame(two, [])).toThrow(RuleError);

    let s = createGame(two, qs);
    expect(allAnswered(s, [])).toBe(false);
    expect(() => revealAnswer(s)).toThrow(RuleError);
    expect(() => nextQuestion(s)).toThrow(RuleError);

    s = openQuestion(s, 1000);
    expect(() => openQuestion(s, 1000)).toThrow(RuleError);
    expect(() => submitAnswer(s, "a", -1, 1100)).toThrow(RuleError);
    expect(() => submitAnswer(s, "a", 1.5, 1100)).toThrow(RuleError);
    expect(() => submitAnswer(s, "a", 4, 1100)).toThrow(RuleError);

    // Seat b answers right at buzzer (ANSWER_MS), seat a answers wrong; later check tie-break by time.
    const right = s.questions[0].answer;
    s = submitAnswer(s, "b", right, 1000 + ANSWER_MS);
    s = submitAnswer(s, "a", (right + 1) % 4, 1000);
    s = revealAnswer(s);
    expect(standings(s).map((r) => [r.id, r.rank, r.score])).toEqual([
      ["b", 1, MIN_POINTS],
      ["a", 2, 0],
    ]);
    expect(viewFor(s, "a").scoreboard.map((r) => r.id)).toEqual(["b", "a"]);

    // Finished game keeps answer revealed in viewFor.
    const fin = nextQuestion(s);
    expect(fin.phase).toBe("finished");
    expect(viewFor(fin, "a").answer).toBe(right);

    // Equal score breaks order by faster total time while sharing rank 1, and addPlayer checks duplicates/cap.
    let tie = openQuestion(
      createGame(two, pickQuestions(BUILT_IN_QUESTIONS, "food", 2, seededRng(9))),
      100,
    );
    // Q1: a fast (0ms -> 1000), b slower (5000ms -> 833); Q2: swap speeds so scores match or both at 2000ms vs 2000ms.
    const r0 = tie.questions[0].answer;
    tie = submitAnswer(tie, "a", (r0 + 1) % 4, 500);
    tie = submitAnswer(tie, "b", (r0 + 1) % 4, 200);
    tie = nextQuestion(revealAnswer(tie));
    tie = openQuestion(tie, 1000);
    const r1 = tie.questions[1].answer;
    // Exact same ms -> same points -> test time tie-break with 2 questions where a: 1000+500, b: 1000+500 vs answer times!
    // Wait: at ms=0 (1000 pts) and ms=15000 (500 pts), total time is 15000; at ms=7500 (750 pts) + ms=7500 (750 pts), both score 1500!
    // Even simpler: ms=1 ms rounds to 1000 pts (left = 14999/15000 -> 500 * 14999/15000 = 499.966 -> round = 500 -> 1000 pts)!
    tie = submitAnswer(tie, "b", r1, 1001); // 1 ms -> 1000 pts!
    tie = submitAnswer(tie, "a", r1, 1010); // 10 ms -> 1000 pts!
    tie = revealAnswer(tie);
    expect(tie.players[0].score).toBe(1000);
    expect(tie.players[1].score).toBe(1000);
    expect(standings(tie).map((r) => [r.id, r.rank])).toEqual([
      ["b", 1],
      ["a", 1],
    ]);
    expect(winners(tie)).toEqual(["a", "b"]);

    expect(addPlayer(tie, { id: "a", name: "Dup" })).toBe(tie);
    let full = tie;
    for (let i = full.players.length; i < MAX_PLAYERS; i++) {
      full = addPlayer(full, { id: `x${i}`, name: `X${i}` });
    }
    expect(() => addPlayer(full, { id: "extra", name: "Extra" })).toThrow(/full/);
  });
});
