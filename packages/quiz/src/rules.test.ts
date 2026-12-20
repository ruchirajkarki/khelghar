import { describe, expect, it } from "vitest";
import {
  ANSWER_MS,
  addPlayer,
  allAnswered,
  BUILT_IN_QUESTIONS,
  CATEGORIES,
  countFor,
  createGame,
  isCategoryChoice,
  MAX_POINTS,
  MIN_POINTS,
  nextQuestion,
  openQuestion,
  pickQuestions,
  pointsFor,
  prepareQuestion,
  QUESTIONS_PER_GAME,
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
