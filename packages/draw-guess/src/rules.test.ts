import { describe, expect, it } from "vitest";
import {
  addPlayer,
  answerKeys,
  applyOp,
  BOARD_H,
  BOARD_W,
  CHAT_MAX,
  checkGuess,
  cleanChat,
  cleanName,
  cleanOp,
  containsAnswer,
  createGame,
  editDistance,
  emptyDrawing,
  type GameState,
  looseKey,
  MAX_POINTS_PER_OP,
  MAX_POINTS_PER_TURN,
  MAX_STROKES_PER_TURN,
  maskWord,
  NAME_MAX,
  nextWakeAt,
  pickWord,
  removePlayer,
  SCORING,
  standings,
  submitGuess,
  TURN_END_MS,
  tick,
  viewFor,
  WORDS,
  type Word,
  wordById,
} from "./index";

/** Same numbers every run. */
const seeded =
  (seed = 1) =>
  () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

const people = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Player ${i}` }));

const T0 = 1_000_000;
const start = (n = 3, opts = {}) => createGame(people(n), T0, seeded(), opts);
const score = (s: GameState, id: string) => s.players.find((p) => p.id === id)!.score;
const word = (s: GameState) => s.turn!.word;
/** Play to the end of the pause after the current turn. */
const skipTurn = (s: GameState) => {
  s = tick(s, s.turn!.endsAt, seeded(9));
  return tick(s, s.nextAt!, seeded(9));
};

describe("word list", () => {
  it("has about 150 words, all different", () => {
    expect(WORDS.length).toBeGreaterThanOrEqual(150);
    expect(new Set(WORDS.map((w) => w.id)).size).toBe(WORDS.length);
    expect(new Set(WORDS.map((w) => w.text.toLowerCase())).size).toBe(WORDS.length);
  });

  it("covers every category", () => {
    const cats = new Set(WORDS.map((w) => w.category));
    expect([...cats].sort()).toEqual(
      ["culture", "everyday", "festivals", "food", "nature", "places"].sort(),
    );
  });

  it("every word accepts its own text", () => {
    for (const w of WORDS) {
      expect(answerKeys(w).length).toBeGreaterThan(0);
      expect(checkGuess(w, w.text)).toBe("correct");
      for (const alt of w.also) expect(checkGuess(w, alt)).toBe("correct");
    }
  });
});

describe("checking guesses", () => {
  const dalBhat = WORDS.find((w) => w.id === "dal-bhat")!;
  const momo = WORDS.find((w) => w.id === "momo")!;

  it("ignores case, spaces, dashes and romanised spellings", () => {
    for (const g of ["dal bhat", "DAL-BHAT", "dalbhat", "daal bhaat", "  Dal  Bhat! "]) {
      expect(checkGuess(dalBhat, g)).toBe("correct");
    }
    expect(checkGuess(momo, "dumplings")).toBe("correct");
  });

  it("calls a one-letter slip close, and other words wrong", () => {
    expect(checkGuess(momo, "mono")).toBe("close");
    expect(checkGuess(dalBhat, "dal bhot")).toBe("close");
    expect(checkGuess(momo, "pizza")).toBe("wrong");
    expect(checkGuess(momo, "")).toBe("wrong");
  });

  it("masks letters but keeps spaces", () => {
    expect(maskWord("Dal Bhat")).toBe("___ ____");
    expect(maskWord("Dal Bhat", [4])).toBe("___ B___");
  });

  it("doesn't repeat words until the list runs out", () => {
    const list: Word[] = WORDS.slice(0, 3);
    const rng = seeded(4);
    const used: string[] = [];
    for (let i = 0; i < 3; i++) used.push(pickWord(used, rng, list).id);
    expect(new Set(used).size).toBe(3);
    expect(list.map((w) => w.id)).toContain(pickWord(used, rng, list).id);
  });
});

describe("a game", () => {
  it("needs 3 to 8 players", () => {
    expect(() => start(2)).toThrow();
    expect(() => start(9)).toThrow();
    expect(start(8).players).toHaveLength(8);
  });

  it("starts with the first player drawing and a hidden word", () => {
    const s = start(3);
    expect(s.phase).toBe("drawing");
    expect(s.turn!.drawerId).toBe("p0");
    expect(s.turn!.endsAt - s.turn!.startedAt).toBe(80_000);

    const drawer = viewFor(s, "p0", T0);
    const guesser = viewFor(s, "p1", T0);
    expect(drawer.turn!.word).toBe(word(s).text);
    expect(guesser.turn!.word).toBeNull();
    expect(JSON.stringify(guesser)).not.toContain(word(s).text);
    expect(guesser.turn!.mask).toBe(maskWord(word(s).text));
  });

  it("scores faster guesses higher, and pays the drawer per guess", () => {
    let s = start(4);
    const w = word(s).text;
    let r = submitGuess(s, "p1", w, T0 + 1_000);
    expect(r.outcome).toMatchObject({ kind: "correct" });
    s = r.state;
    r = submitGuess(s, "p2", w.toLowerCase(), T0 + 60_000);
    s = r.state;
    expect(score(s, "p1")).toBeGreaterThan(score(s, "p2"));
    expect(score(s, "p1")).toBeLessThanOrEqual(SCORING.guessMax);
    expect(score(s, "p2")).toBeGreaterThanOrEqual(SCORING.guessMin);
    expect(score(s, "p0")).toBe(2 * SCORING.drawerPerGuess);
    expect(s.phase).toBe("drawing"); // p3 still guessing
  });

  it("ends the turn early when everyone has guessed", () => {
    let s = start(3);
    const w = word(s).text;
    s = submitGuess(s, "p1", w, T0 + 5_000).state;
    s = submitGuess(s, "p2", w, T0 + 6_000).state;
    expect(s.phase).toBe("turnEnd");
    expect(s.endReason).toBe("allGuessed");
    expect(s.nextAt).toBe(T0 + 6_000 + TURN_END_MS);
    // Once the turn is over, everyone may see the word.
    expect(viewFor(s, "p1", T0 + 6_000).turn!.mask).toBe(w);
  });

  it("only counts a player's first right guess", () => {
    let s = start(4);
    const w = word(s).text;
    s = submitGuess(s, "p1", w, T0 + 1_000).state;
    const again = submitGuess(s, "p1", w, T0 + 2_000);
    expect(again.outcome).toEqual({ kind: "chat", audience: "solved", close: false });
    expect(score(again.state, "p1")).toBe(score(s, "p1"));
  });

  it("keeps the answer out of public chat", () => {
    const s = start(3);
    const w = word(s);
    // The drawer can chat, but not the word.
    expect(submitGuess(s, "p0", `it's ${w.text}`, T0).outcome.kind).toBe("blocked");
    expect(submitGuess(s, "p0", "nearly there", T0).outcome).toMatchObject({
      kind: "chat",
      audience: "all",
    });
    // A guesser hiding the word in a sentence doesn't score, and it's held back.
    expect(submitGuess(s, "p1", `is it ${w.text} lol`, T0).outcome.kind).toBe("blocked");
    expect(submitGuess(s, "p1", "zzzz", T0).outcome).toEqual({
      kind: "chat",
      audience: "all",
      close: false,
    });
  });

  it("shows hint letters as time passes", () => {
    let s = start(3);
    // Use a long word so both hints show.
    s = {
      ...s,
      turn: { ...s.turn!, word: WORDS.find((w) => w.id === "pashupatinath")!, hints: [] },
    };
    s = {
      ...s,
      turn: {
        ...s.turn!,
        hints: [
          { at: T0 + 40_000, index: 0 },
          { at: T0 + 60_000, index: 4 },
        ],
      },
    };
    expect(viewFor(s, "p1", T0 + 39_999).turn!.mask).toBe("_____________");
    expect(viewFor(s, "p1", T0 + 40_000).turn!.mask).toBe("P____________");
    expect(viewFor(s, "p1", T0 + 60_000).turn!.mask).toBe("P___u________");
    expect(nextWakeAt(s, T0)).toBe(T0 + 40_000);
    expect(nextWakeAt(s, T0 + 50_000)).toBe(T0 + 60_000);
    expect(nextWakeAt(s, T0 + 70_000)).toBe(T0 + 80_000);
  });

  it("plans hints from the word length", () => {
    const s = start(3);
    const letters = word(s).text.replace(/[^\p{L}\p{N}]/gu, "").length;
    expect(s.turn!.hints.length).toBe(letters >= 7 ? 2 : letters >= 4 ? 1 : 0);
  });

  it("everyone draws once per round, then the game ends", () => {
    let s = start(3, { rounds: 2, turnSeconds: 60 });
    const drawers: string[] = [];
    while (s.phase !== "finished") {
      drawers.push(s.turn!.drawerId);
      s = skipTurn(s);
    }
    expect(drawers).toEqual(["p0", "p1", "p2", "p0", "p1", "p2"]);
    expect(new Set(s.usedWords).size).toBe(6);
  });

  it("times out a turn with no guesses and no points", () => {
    let s = start(3);
    s = tick(s, T0 + 79_999, seeded());
    expect(s.phase).toBe("drawing");
    s = tick(s, T0 + 80_000, seeded());
    expect(s.phase).toBe("turnEnd");
    expect(s.endReason).toBe("time");
    expect(s.players.every((p) => p.score === 0)).toBe(true);
  });

  it("lets a friend join mid-game and draw later in the round", () => {
    let s = start(3, { rounds: 2 });
    s = addPlayer(s, { id: "late", name: "Late" });
    const drawers: string[] = [];
    while (s.phase !== "finished") {
      drawers.push(s.turn!.drawerId);
      s = skipTurn(s);
    }
    expect(drawers).toEqual(["p0", "p1", "p2", "late", "p0", "p1", "p2", "late"]);
    expect(() => addPlayer(start(8), { id: "x", name: "X" })).toThrow();
  });

  it("moves on when the drawer leaves", () => {
    let s = start(4);
    s = removePlayer(s, "p0", T0 + 10_000);
    expect(s.phase).toBe("turnEnd");
    expect(s.endReason).toBe("drawerLeft");
    s = tick(s, s.nextAt!, seeded());
    expect(s.turn!.drawerId).toBe("p1");
  });

  it("ends the turn if the last player still guessing leaves", () => {
    let s = start(4);
    const w = word(s).text;
    s = submitGuess(s, "p1", w, T0 + 1_000).state;
    s = submitGuess(s, "p2", w, T0 + 2_000).state;
    s = removePlayer(s, "p3", T0 + 3_000);
    expect(s.endReason).toBe("allGuessed");
  });

  it("stops when fewer than 2 players are left", () => {
    let s = start(3);
    s = removePlayer(s, "p1", T0);
    expect(s.phase).not.toBe("finished");
    s = removePlayer(s, "p2", T0);
    expect(s.phase).toBe("finished");
  });

  it("ranks players, ties sharing a place", () => {
    const s = start(3);
    const scored = {
      ...s,
      players: [
        { id: "a", name: "A", score: 50 },
        { id: "b", name: "B", score: 120 },
        { id: "c", name: "C", score: 50 },
      ],
    };
    expect(standings(scored).map((p) => [p.id, p.place])).toEqual([
      ["b", 1],
      ["a", 2],
      ["c", 2],
    ]);
  });
});

describe("drawing ops", () => {
  it("builds strokes, undoes and clears", () => {
    let d = emptyDrawing();
    d = applyOp(d, cleanOp({ t: "start", id: 1, color: 3, size: 10, x: 5, y: 5 })!)!;
    d = applyOp(d, cleanOp({ t: "add", id: 1, pts: [10, 10, 20, 20] })!)!;
    d = applyOp(d, cleanOp({ t: "start", id: 2, color: 0, size: 40, x: 1, y: 1 })!)!;
    expect(d.strokes.map((s) => s.points)).toEqual([
      [5, 5, 10, 10, 20, 20],
      [1, 1],
    ]);
    d = applyOp(d, { t: "undo" })!;
    expect(d.strokes).toHaveLength(1);
    d = applyOp(d, { t: "clear" })!;
    expect(d.strokes).toHaveLength(0);
    expect(applyOp(d, { t: "undo" })).toBeNull();
  });

  it("drops bad ops and clamps points to the board", () => {
    expect(cleanOp({ t: "start", id: 1, color: 99, size: 10, x: 0, y: 0 })).toMatchObject({
      color: 11,
    });
    expect(cleanOp({ t: "start", id: 1, color: 1, size: 7, x: 0, y: 0 })).toBeNull();
    expect(cleanOp({ t: "add", id: 1, pts: [1] })).toBeNull();
    expect(
      cleanOp({ t: "add", id: 1, pts: new Array(MAX_POINTS_PER_OP * 2 + 2).fill(1) }),
    ).toBeNull();
    expect(cleanOp({ t: "add", id: 1, pts: [-5, 99999] })).toEqual({
      t: "add",
      id: 1,
      pts: [0, BOARD_H],
    });
    expect(cleanOp({ t: "start", id: 1, color: 1, size: 4, x: 5000, y: 3 })).toMatchObject({
      x: BOARD_W,
    });
    expect(cleanOp({ t: "nope" })).toBeNull();
    expect(cleanOp("start")).toBeNull();
    // Points only go on the stroke being drawn.
    let d = applyOp(emptyDrawing(), { t: "start", id: 1, color: 1, size: 4, x: 0, y: 0 })!;
    d = applyOp(d, { t: "start", id: 2, color: 1, size: 4, x: 0, y: 0 })!;
    expect(applyOp(d, { t: "add", id: 1, pts: [1, 1] })).toBeNull();
  });

  it("cleans undo/clear ops and enforces stroke, point-budget and duplicate-id limits", () => {
    expect(cleanOp(null)).toBeNull();
    expect(cleanOp({ t: "undo" })).toEqual({ t: "undo" });
    expect(cleanOp({ t: "clear" })).toEqual({ t: "clear" });
    expect(cleanOp({ t: "add", id: 1, pts: [] })).toBeNull();
    expect(cleanOp({ t: "add", id: 1, pts: [10, "bad"] })).toBeNull();
    expect(
      cleanOp({ t: "add", id: 1, pts: new Array(MAX_POINTS_PER_OP * 2).fill(5) }),
    ).not.toBeNull();

    expect(applyOp(emptyDrawing(), { t: "clear" })).toBeNull();
    let d = applyOp(emptyDrawing(), { t: "start", id: 7, color: 1, size: 4, x: 2, y: 3 })!;
    expect(d.pointBudgetUsed).toBe(1);
    expect(applyOp(d, { t: "start", id: 7, color: 1, size: 4, x: 0, y: 0 })).toBeNull();
    d = applyOp(d, { t: "add", id: 7, pts: [4, 5, 6, 7] })!;
    expect(d.pointBudgetUsed).toBe(3);

    const atStrokeCap = {
      strokes: Array.from({ length: MAX_STROKES_PER_TURN }, (_, i) => ({
        id: i,
        color: 1,
        size: 4,
        points: [0, 0],
      })),
      pointBudgetUsed: 100,
    };
    expect(
      applyOp(atStrokeCap, { t: "start", id: 999999, color: 1, size: 4, x: 0, y: 0 }),
    ).toBeNull();

    const nearBudget = {
      strokes: [{ id: 1, color: 1, size: 4, points: [0, 0] }],
      pointBudgetUsed: MAX_POINTS_PER_TURN - 1,
    };
    expect(
      applyOp(nearBudget, { t: "start", id: 2, color: 1, size: 4, x: 0, y: 0 })?.pointBudgetUsed,
    ).toBe(MAX_POINTS_PER_TURN);
    expect(
      applyOp(
        { ...nearBudget, pointBudgetUsed: MAX_POINTS_PER_TURN },
        { t: "start", id: 2, color: 1, size: 4, x: 0, y: 0 },
      ),
    ).toBeNull();
    expect(applyOp(nearBudget, { t: "add", id: 1, pts: [1, 1] })?.pointBudgetUsed).toBe(
      MAX_POINTS_PER_TURN,
    );
    expect(applyOp(nearBudget, { t: "add", id: 1, pts: [1, 1, 2, 2] })).toBeNull();
  });
});

describe("romanisation, hint planning, chat sanitising and viewer permissions", () => {
  it("folds romanised Nepali spellings, edit distance bounds and short-word checks", () => {
    expect(looseKey("Chhaang")).toBe(looseKey("chang"));
    expect(looseKey("Phul")).toBe(looseKey("ful"));
    expect(looseKey("Sherpa")).toBe(looseKey("serpa"));
    expect(looseKey("Woda")).toBe(looseKey("voda"));
    expect(looseKey("Pani")).toBe(looseKey("paanee"));
    expect(looseKey("Tika")).toBe(looseKey("tiika"));
    expect(looseKey("Kukur")).toBe(looseKey("kookoor"));
    expect(looseKey("Puja")).toBe(looseKey("puujaaa"));

    expect(editDistance("abcd", "ab", 2)).toBe(2);
    expect(editDistance("abcde", "ab", 2)).toBe(3);

    const short3: Word = { id: "tea", text: "Tea", also: [], category: "food" };
    const short2: Word = { id: "om", text: "Om", also: [], category: "culture" };
    expect(checkGuess(short3, "ten")).toBe("wrong");
    expect(containsAnswer(short3, "hot tea here")).toBe(true);
    expect(containsAnswer(short2, "say om now")).toBe(false);
    expect(wordById("momo")?.id).toBe("momo");
    expect(wordById("missing")).toBeUndefined();
  });

  it("cleans names and chat lines, and handles viewFor, late guesses and edge removals", () => {
    expect(cleanName("  Sita   Devi  ")).toBe("Sita Devi");
    expect(cleanName("X".repeat(40))).toHaveLength(NAME_MAX);
    expect(cleanName(null)).toBe("");
    expect(cleanChat("  hello   world ")).toBe("hello world");
    expect(cleanChat("Y".repeat(120))).toHaveLength(CHAT_MAX);
    expect(cleanChat(123)).toBe("");

    let s = start(4);
    const longWord: Word = {
      id: "test-long",
      text: "Everest",
      also: ["Sagarmatha", "Chomolungma", "Peak15", "ExtraAlt"],
      category: "places",
    };
    s = { ...s, turn: { ...s.turn!, word: longWord } };
    expect(submitGuess(s, "stranger", "Everest", T0).outcome).toEqual({
      kind: "blocked",
      reason: "You're not in this game.",
    });
    expect(submitGuess(s, "p1", "Everes", T0 + 1000).outcome).toEqual({
      kind: "chat",
      audience: "all",
      close: true,
    });

    const solved = submitGuess(s, "p1", "Everest", T0 + 2000).state;
    expect(solved.turn!.guessed[0].after).toBe(2000);
    expect(solved.turn!.drawerPoints).toBe(SCORING.drawerPerGuess);

    const vGuesserSolved = viewFor(solved, "p1", T0 + 2000);
    expect(vGuesserSolved.turn!.word).toBe("Everest");
    expect(vGuesserSolved.turn!.also).toHaveLength(3);
    expect(vGuesserSolved.you).toEqual({ isDrawer: false, hasGuessed: true });
    expect(viewFor(solved, "p0", T0 + 2000).you).toEqual({ isDrawer: true, hasGuessed: false });
    expect(viewFor(solved, "p2", T0 + 2000).turn!.also).toEqual([]);
    expect(viewFor(solved, null, T0 + 2000).you).toBeNull();
    expect(viewFor(solved, "stranger", T0 + 2000).you).toBeNull();

    // Duplicate addPlayer is a no-op; unknown removePlayer is a no-op; leaving with 1 guesser left keeps drawing.
    expect(addPlayer(solved, { id: "p1", name: "Dup" })).toBe(solved);
    expect(removePlayer(solved, "nobody", T0 + 2500)).toBe(solved);
    const afterLeave = removePlayer(solved, "p2", T0 + 2500);
    expect(afterLeave.phase).toBe("drawing");

    // During turnEnd, chat is normal, nextWakeAt returns nextAt, and tick before nextAt does nothing.
    const ended = tick(afterLeave, afterLeave.turn!.endsAt, seeded(2));
    expect(nextWakeAt(ended, ended.turn!.endsAt)).toBe(ended.nextAt);
    expect(tick(ended, ended.nextAt! - 1, seeded(2))).toBe(ended);
    expect(submitGuess(ended, "p1", "Everest", ended.turn!.endsAt).outcome).toEqual({
      kind: "chat",
      audience: "all",
      close: false,
    });

    const finished: GameState = { ...ended, phase: "finished", nextAt: null };
    expect(nextWakeAt(finished, T0)).toBeNull();
    expect(() => addPlayer(finished, { id: "late", name: "Late" })).toThrow();
    expect(removePlayer(finished, "p1", T0).phase).toBe("finished");
  });
});
