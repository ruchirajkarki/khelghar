import {
  type Command,
  type Glyph,
  type Meaning,
  type Statement,
  sameCommand,
  sameStatement,
  say,
  understand,
} from "./language";
import { glyphsIn, type Signal, type Step } from "./signal";
import type { Evidence } from "./solver";

/** Mistakes the visitor puts up with. At zero it leaves. */
export const START_TRUST = 5;
/** Experiments you can do in a visit. Four well-chosen ones are enough. */
export const SAMPLES = 6;

/** What the visitor did about your last move. */
export type Reply =
  /** You got it; `event` is what happened. */
  | { kind: "right"; event: Statement }
  /** One of its orders done; more to go. */
  | { kind: "partly"; event: Statement }
  /** You did something, and it told you its words for that. */
  | { kind: "named"; event: Statement; glyphs: Glyph[] }
  /** You did something it didn't want. Try again. */
  | { kind: "wrong"; event: Statement }
  /** The arm question has only two answers, so a wrong one shows the truth and moves on. */
  | { kind: "misjudged" }
  /** You said something else, and it took you at your word. */
  | { kind: "misunderstood"; event: Statement }
  /** That wasn't a sentence in its language. */
  | { kind: "gibberish" };

export interface GameState {
  seed: string;
  step: number;
  trust: number;
  mistakes: number;
  status: "playing" | "done" | "left";
  reply: Reply | null;
  /** Your experiments, and the step you did each on. */
  samples: { command: Command; step: number }[];
  /** Which of this step's orders are done. */
  done: number[];
  /** The player's own guesses. The game never says whether they're right. */
  notes: Partial<Record<Glyph, Meaning>>;
}

export type Move =
  | { kind: "next" }
  | { kind: "do"; command: Command }
  | { kind: "judge"; stop: boolean }
  | { kind: "sample"; command: Command }
  | { kind: "speak"; glyphs: Glyph[] }
  | { kind: "note"; glyph: Glyph; meaning: Meaning | null };

export const newGame = (seed: string): GameState => ({
  seed,
  step: 0,
  trust: START_TRUST,
  mistakes: 0,
  status: "playing",
  reply: null,
  samples: [],
  done: [],
  notes: {},
});

/** Is this step finished, so the player can go on? */
export function stepDone(signal: Signal, state: GameState): boolean {
  return (
    signal.steps[state.step].kind === "show" ||
    (signal.steps[state.step].kind === "explore" && state.samples.length > 0) ||
    state.reply?.kind === "right" ||
    state.reply?.kind === "misjudged"
  );
}

/** Which of the five exchanges a step belongs to, from 0. */
export const exchangeOf = (signal: Signal, step: number) =>
  signal.exchanges.filter((start) => start <= step).length - 1;

/** Every sentence whose meaning you've seen so far, in order, once each. */
export function seen(signal: Signal, state: GameState): Evidence[] {
  const all = signal.steps.slice(0, state.step + 1).flatMap((s, i) => {
    const tried = state.samples
      .filter((x) => x.step === i)
      .map(({ command }) => {
        const meant = { ...command, not: false };
        return { meant, glyphs: say(signal.language, meant) };
      });
    const answered = i < state.step || state.reply?.kind === "right";
    const own = s.kind === "show" || (s.kind === "ask" && answered);
    return own ? [{ meant: s.said, glyphs: s.glyphs }, ...tried] : tried;
  });
  return all.filter((e, i) => all.findIndex((x) => sameStatement(x.meant, e.meant)) === i);
}

/** Glyphs heard so far, in the order they were first heard. */
export function heard(signal: Signal, state: GameState): Glyph[] {
  const said = signal.steps.slice(0, state.step + 1).flatMap(glyphsIn);
  return [...new Set([...said, ...seen(signal, state).flatMap((e) => e.glyphs)])];
}

/** Doing something again that you've already seen named costs nothing. */
export const isNew = (signal: Signal, state: GameState, command: Command) =>
  !seen(signal, state).some((e) => !e.meant.not && sameCommand(e.meant, command));

function mistake(state: GameState, reply: Reply): GameState {
  const trust = state.trust - 1;
  return {
    ...state,
    trust,
    mistakes: state.mistakes + 1,
    reply,
    status: trust <= 0 ? "left" : "playing",
  };
}

function note(state: GameState, glyph: Glyph, meaning: Meaning | null): GameState {
  const notes = { ...state.notes };
  // One word, one meaning: moving a meaning takes it off the old glyph.
  for (const g of Object.keys(notes).map(Number)) if (notes[g] === meaning) delete notes[g];
  if (meaning) notes[glyph] = meaning;
  else delete notes[glyph];
  return { ...state, notes };
}

function answer(signal: Signal, step: Step, state: GameState, move: Move): GameState {
  if (step.kind === "ask" && move.kind === "do")
    return sameCommand(move.command, step.said)
      ? { ...state, reply: { kind: "right", event: step.said } }
      : mistake(state, { kind: "wrong", event: { ...move.command, not: false } });

  if (step.kind === "judge" && move.kind === "judge")
    return move.stop === step.stop
      ? { ...state, reply: { kind: "right", event: { ...step.arm, not: step.stop } } }
      : mistake(state, { kind: "misjudged" });

  if (step.kind === "orders" && move.kind === "do") {
    const i = step.said.findIndex((s) => sameCommand(s, move.command));
    // Doing one of them twice changes nothing.
    if (state.done.includes(i)) return state;
    if (i < 0 || step.said[i].not)
      return mistake(state, { kind: "wrong", event: { ...move.command, not: false } });
    const done = [...state.done, i];
    const finished = done.length === step.said.filter((s) => !s.not).length;
    return { ...state, done, reply: { kind: finished ? "right" : "partly", event: step.said[i] } };
  }

  if (step.kind === "speak" && move.kind === "speak") {
    const said = understand(signal.language, move.glyphs);
    if (!said) return mistake(state, { kind: "gibberish" });
    return sameStatement(said, step.goal)
      ? { ...state, reply: { kind: "right", event: said } }
      : mistake(state, { kind: "misunderstood", event: said });
  }
  return state;
}

function sample(signal: Signal, state: GameState, command: Command): GameState {
  const fresh = isNew(signal, state, command);
  if (fresh && state.samples.length >= SAMPLES) return state;
  const event = { ...command, not: false };
  return {
    ...state,
    samples: fresh ? [...state.samples, { command, step: state.step }] : state.samples,
    reply: { kind: "named", event, glyphs: say(signal.language, event) },
  };
}

/** Apply a move. Moves that don't fit the current step change nothing. */
export function play(signal: Signal, state: GameState, move: Move): GameState {
  if (state.status !== "playing") return state;
  if (move.kind === "note") return note(state, move.glyph, move.meaning);
  if (move.kind === "next") {
    if (!stepDone(signal, state)) return state;
    if (state.step === signal.steps.length - 1) return { ...state, status: "done" };
    return { ...state, step: state.step + 1, reply: null, done: [] };
  }
  // Experiments fit in anywhere, except after a step is answered.
  const { kind } = signal.steps[state.step];
  if (move.kind === "sample" && (kind === "explore" || !stepDone(signal, state)))
    return sample(signal, state, move.command);
  if (stepDone(signal, state)) return state;
  return answer(signal, signal.steps[state.step], state, move);
}
