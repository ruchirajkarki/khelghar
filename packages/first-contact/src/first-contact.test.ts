import { describe, expect, it } from "vitest";
import {
  ALL_COMMANDS,
  ALL_STATEMENTS,
  candidates,
  canRead,
  dailyNumber,
  type Evidence,
  evidenceBefore,
  exchangeOf,
  type GameState,
  goodSamples,
  heard,
  isFair,
  isNew,
  MEANINGS,
  type Move,
  makeGlyphs,
  makeLanguage,
  makeSignal,
  nepalDateKey,
  newGame,
  play,
  SAMPLES,
  type Signal,
  START_TRUST,
  type Statement,
  sameCommand,
  say,
  seen,
  stepDone,
  understand,
  wordOrder,
} from "./index";

const SEEDS = Array.from({ length: 300 }, (_, i) => `test:${i}`);

/** The right move for the current step. */
function rightMove(signal: Signal, state: GameState): Move {
  const step = signal.steps[state.step];
  switch (step.kind) {
    case "show":
      return { kind: "next" };
    case "ask":
      return { kind: "do", command: step.said };
    case "judge":
      return { kind: "judge", stop: step.stop };
    case "explore":
      // Repeating what it just showed you is free, so it doesn't count.
      return {
        kind: "sample",
        command: isNew(signal, state, ALL_COMMANDS[0]) ? ALL_COMMANDS[0] : ALL_COMMANDS[1],
      };
    case "orders": {
      const next = step.said.find((s, i) => !s.not && !state.done.includes(i));
      if (!next) throw new Error("no orders left");
      return { kind: "do", command: next };
    }
    case "speak":
      return { kind: "speak", glyphs: say(signal.language, step.goal) };
  }
}

/** Play correctly up to the first step of a kind. */
function reach(signal: Signal, kind: string): GameState {
  let state = newGame(signal.seed);
  while (signal.steps[state.step].kind !== kind) {
    state = play(
      signal,
      state,
      stepDone(signal, state) ? { kind: "next" } : rightMove(signal, state),
    );
  }
  return state;
}

describe("language", () => {
  it("gives every meaning its own word", () => {
    for (const seed of SEEDS)
      expect(new Set(Object.values(makeLanguage(seed).words)).size).toBe(MEANINGS.length);
  });

  it("is the same for the same seed, and differs between seeds", () => {
    expect(makeSignal("a")).toEqual(makeSignal("a"));
    expect(makeLanguage("a")).not.toEqual(makeLanguage("b"));
  });

  it("uses all eight grammars", () => {
    expect(new Set(SEEDS.map((s) => JSON.stringify(makeLanguage(s).grammar))).size).toBe(8);
  });

  it("orders words by the grammar", () => {
    const s: Statement = { verb: "open", colour: "red", noun: "jar", not: true };
    expect(wordOrder(s, { verbFirst: true, colourFirst: true, notFirst: true })).toEqual([
      "not",
      "open",
      "red",
      "jar",
    ]);
    expect(wordOrder(s, { verbFirst: false, colourFirst: false, notFirst: false })).toEqual([
      "jar",
      "red",
      "open",
      "not",
    ]);
  });

  it("understands every sentence it can say, and nothing else", () => {
    const lang = makeLanguage("x");
    for (const s of ALL_STATEMENTS) expect(understand(lang, say(lang, s))).toEqual(s);
    expect(understand(lang, [])).toBeNull();
    const open = say(lang, ALL_STATEMENTS[0]);
    expect(understand(lang, [...open].reverse())).toBeNull();
    expect(understand(lang, open.slice(1))).toBeNull();
  });
});

describe("solver", () => {
  it("agrees with trying every possible dictionary", () => {
    const lang = makeLanguage("brute");
    const permutations = (n: number[]): number[][] =>
      n.length < 2
        ? [n]
        : n.flatMap((x, i) =>
            permutations([...n.slice(0, i), ...n.slice(i + 1)]).map((p) => [x, ...p]),
          );
    const all = permutations([0, 1, 2, 3, 4, 5, 6, 7]);
    const evidence: Evidence[] = [ALL_STATEMENTS[0], ALL_STATEMENTS[6], ALL_STATEMENTS[11]].map(
      (meant) => ({ meant, glyphs: say(lang, meant) }),
    );
    const possible = MEANINGS.map(() => new Set<string>());
    for (const p of all) {
      const fits = evidence.every((e) => {
        const want = new Set<string>([e.meant.verb, e.meant.colour, e.meant.noun]);
        if (e.meant.not) want.add("not");
        return e.glyphs.length === want.size && e.glyphs.every((g) => want.has(MEANINGS[p[g]]));
      });
      if (fits) for (const [g, m] of p.entries()) possible[g].add(MEANINGS[m]);
    }
    const found = candidates(evidence);
    for (const [g, set] of possible.entries()) expect(new Set(found.get(g))).toEqual(set);
  });

  it("knows nothing before anything is heard", () => {
    expect(canRead([], [0])).toBe(false);
  });
});

describe("visits", () => {
  it("are always fair", () => {
    for (const seed of SEEDS) {
      const signal = makeSignal(seed);
      expect(isFair(signal.language, signal.steps)).toBe(true);
    }
  });

  it("can be learned with four experiments, but not from the first sentence", () => {
    for (const seed of SEEDS) {
      const { steps, language } = makeSignal(seed);
      const first = evidenceBefore(steps, 1);
      const basics = MEANINGS.filter((m) => m !== "not").map((m) => language.words[m]);
      expect(canRead(first, basics)).toBe(false);
      const samples = goodSamples(first[0].meant).map((c) => {
        const meant = { ...c, not: false };
        return { meant, glyphs: say(language, meant) };
      });
      expect(samples.length).toBeLessThan(SAMPLES);
      expect(canRead([...first, ...samples], basics)).toBe(true);
    }
  });

  it("use all eight words before you have to answer", () => {
    for (const seed of SEEDS) {
      const signal = makeSignal(seed);
      const answer = signal.steps.findIndex((s) => s.kind === "speak");
      expect(heard(signal, { ...newGame(seed), step: answer })).toHaveLength(8);
    }
  });

  it("give orders that never contradict each other", () => {
    for (const seed of SEEDS)
      for (const s of makeSignal(seed).steps)
        if (s.kind === "orders") {
          expect(s.said.filter((x) => x.not)).toHaveLength(1);
          const [a, b, c] = s.said;
          expect(sameCommand(a, b) || sameCommand(b, c) || sameCommand(a, c)).toBe(false);
        }
  });

  it("show the new word with two different actions", () => {
    for (const seed of SEEDS) {
      const refused = makeSignal(seed).steps.flatMap((s) =>
        s.kind === "show" && s.said.not ? [s.said.verb] : [],
      );
      expect(new Set(refused).size).toBe(2);
    }
  });

  it("have five exchanges, all kinds of step, and both answers for the arm", () => {
    for (const seed of SEEDS) {
      const { steps, exchanges } = makeSignal(seed);
      expect(exchanges).toEqual([0, 2, 5, 10, 12]);
      expect(steps).toHaveLength(15);
      const stops = steps.flatMap((s) => (s.kind === "judge" ? [s.stop] : []));
      expect(stops.filter(Boolean)).toHaveLength(1);
      expect(stops).toHaveLength(3);
    }
  });

  it("rejects a visit that asks before showing", () => {
    const signal = makeSignal("a");
    expect(isFair(signal.language, [...signal.steps].reverse())).toBe(false);
  });
});

describe("glyphs", () => {
  it("are all different within a language", () => {
    for (const seed of SEEDS)
      expect(new Set(makeGlyphs(seed).map((g) => g.path)).size).toBe(MEANINGS.length);
  });
});

describe("game", () => {
  const signal = makeSignal("game");

  it("can be finished without a mistake", () => {
    for (const seed of SEEDS.slice(0, 50)) {
      const s = makeSignal(seed);
      let state = newGame(seed);
      for (let i = 0; i < 60 && state.status === "playing"; i++)
        state = play(s, state, stepDone(s, state) ? { kind: "next" } : rightMove(s, state));
      expect(state).toMatchObject({ status: "done", trust: START_TRUST, mistakes: 0 });
    }
  });

  it("won't skip a task", () => {
    const state = reach(signal, "ask");
    expect(play(signal, state, { kind: "next" })).toBe(state);
  });

  it("ignores a move that doesn't fit the step", () => {
    const state = reach(signal, "ask");
    expect(play(signal, state, { kind: "judge", stop: true })).toBe(state);
  });

  it("takes trust for a wrong action and lets you try again", () => {
    const state = reach(signal, "ask");
    const step = signal.steps[state.step];
    if (step.kind !== "ask") throw new Error("expected ask");
    const colour = step.said.colour === "red" ? "blue" : "red";
    const wrong = play(signal, state, { kind: "do", command: { ...step.said, colour } });
    expect(wrong).toMatchObject({ trust: START_TRUST - 1, reply: { kind: "wrong" } });
    expect(stepDone(signal, wrong)).toBe(false);
    expect(play(signal, wrong, rightMove(signal, wrong)).reply?.kind).toBe("right");
  });

  it("moves on after a wrong answer about the arm", () => {
    const state = reach(signal, "judge");
    const step = signal.steps[state.step];
    if (step.kind !== "judge") throw new Error("expected judge");
    const wrong = play(signal, state, { kind: "judge", stop: !step.stop });
    expect(wrong.reply?.kind).toBe("misjudged");
    expect(stepDone(signal, wrong)).toBe(true);
    expect(play(signal, wrong, { kind: "judge", stop: step.stop })).toBe(wrong);
  });

  it("wants every order done, in any order, and the forbidden one left alone", () => {
    const state = reach(signal, "orders");
    const step = signal.steps[state.step];
    if (step.kind !== "orders") throw new Error("expected orders");
    const [a, b] = step.said.filter((s) => !s.not);
    const banned = step.said.filter((s) => s.not)[0];
    expect(play(signal, state, { kind: "do", command: banned })).toMatchObject({
      trust: START_TRUST - 1,
      reply: { kind: "wrong" },
    });
    const half = play(signal, state, { kind: "do", command: b });
    expect(half.reply?.kind).toBe("partly");
    expect(stepDone(signal, half)).toBe(false);
    expect(play(signal, half, { kind: "do", command: b })).toBe(half);
    const both = play(signal, half, { kind: "do", command: a });
    expect(both.reply?.kind).toBe("right");
    expect(play(signal, both, { kind: "next" }).done).toEqual([]);
  });

  it("names what you try, and only charges for something new", () => {
    let state = play(signal, newGame("game"), { kind: "next" });
    expect(play(signal, state, { kind: "next" })).toBe(state);
    const { said } = signal.steps[0] as { said: Statement };
    state = play(signal, state, { kind: "sample", command: said });
    expect(state.reply?.kind).toBe("named");
    expect(state.samples).toHaveLength(0);
    for (const command of ALL_COMMANDS) state = play(signal, state, { kind: "sample", command });
    expect(state.samples).toHaveLength(SAMPLES);
    expect(seen(signal, state)).toHaveLength(SAMPLES + 1);
  });

  it("lets you experiment in the middle of a task, without answering it", () => {
    const state = reach(signal, "ask");
    const step = signal.steps[state.step];
    const command = ALL_COMMANDS.find(
      (c) => step.kind === "ask" && !seen(signal, state).some((e) => sameCommand(e.meant, c)),
    );
    if (!command) throw new Error("expected something new");
    const tried = play(signal, state, { kind: "sample", command });
    expect(tried.trust).toBe(START_TRUST);
    expect(stepDone(signal, tried)).toBe(false);
    expect(tried.samples).toHaveLength(state.samples.length + 1);
  });

  it("takes you at your word when you say the wrong thing", () => {
    const state = reach(signal, "speak");
    const step = signal.steps[state.step];
    if (step.kind !== "speak") throw new Error("expected speak");
    const other: Statement = { ...step.goal, not: !step.goal.not };
    const glyphs = say(signal.language, other);
    expect(play(signal, state, { kind: "speak", glyphs }).reply).toEqual({
      kind: "misunderstood",
      event: other,
    });
    expect(play(signal, state, { kind: "speak", glyphs: [] }).reply?.kind).toBe("gibberish");
  });

  it("ends when trust runs out", () => {
    let state = reach(signal, "speak");
    for (let i = 0; i < START_TRUST; i++) {
      expect(state.status).toBe("playing");
      state = play(signal, state, { kind: "speak", glyphs: [] });
    }
    expect(state).toMatchObject({ status: "left", trust: 0 });
    expect(play(signal, state, rightMove(signal, state))).toBe(state);
  });

  it("keeps one meaning per word in the notebook", () => {
    let state = play(signal, newGame("game"), { kind: "note", glyph: 1, meaning: "red" });
    state = play(signal, state, { kind: "note", glyph: 2, meaning: "red" });
    expect(state.notes).toEqual({ 2: "red" });
    state = play(signal, state, { kind: "note", glyph: 2, meaning: "jar" });
    expect(state.notes).toEqual({ 2: "jar" });
    expect(play(signal, state, { kind: "note", glyph: 2, meaning: null }).notes).toEqual({});
  });

  it("lists only words heard so far", () => {
    const start = newGame("game");
    expect(heard(signal, start)).toHaveLength(3);
    expect(heard(signal, { ...start, step: 5 })).toHaveLength(
      new Set(signal.steps.slice(0, 6).flatMap((s) => ("glyphs" in s ? s.glyphs.flat() : []))).size,
    );
    expect(heard(signal, { ...start, step: 14 })).toHaveLength(8);
  });

  it("knows which exchange a step is in", () => {
    expect([0, 1, 2, 5, 10, 14].map((s) => exchangeOf(signal, s))).toEqual([0, 0, 1, 2, 3, 4]);
  });
});

describe("daily", () => {
  it("changes at midnight in Kathmandu and counts from 1", () => {
    expect(nepalDateKey(new Date("2026-12-22T18:14:00Z"))).toBe("2026-12-22");
    expect(nepalDateKey(new Date("2026-12-22T18:15:00Z"))).toBe("2026-12-23");
    expect(dailyNumber("2026-12-22")).toBe(1);
    expect(dailyNumber("2027-01-01")).toBe(11);
  });
});
