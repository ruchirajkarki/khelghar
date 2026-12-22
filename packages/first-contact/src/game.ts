import {
  type Command,
  type Glyph,
  type Meaning,
  type Statement,
  sameCommand,
  sameStatement,
  understand,
} from "./language";
import type { Signal, Step } from "./signal";

/** Mistakes the visitor puts up with. At zero it leaves. */
export const START_TRUST = 5;

/** What the visitor did about your last move. */
export type Reply =
  /** You got it; `event` is what happened. */
  | { kind: "right"; event: Statement | null }
  /** Wrong: it recoils. Try again. */
  | { kind: "wrong" }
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
  /** The player's own guesses. The game never says whether they're right. */
  notes: Partial<Record<Glyph, Meaning>>;
}

export type Move =
  | { kind: "next" }
  | { kind: "do"; command: Command }
  | { kind: "judge"; stop: boolean }
  | { kind: "read"; meant: [Statement, Statement] }
  | { kind: "speak"; glyphs: Glyph[] }
  | { kind: "note"; glyph: Glyph; meaning: Meaning | null };

export const newGame = (seed: string): GameState => ({
  seed,
  step: 0,
  trust: START_TRUST,
  mistakes: 0,
  status: "playing",
  reply: null,
  notes: {},
});

/** Is this step finished, so the player can go on? */
export function stepDone(signal: Signal, state: GameState): boolean {
  return (
    signal.steps[state.step].kind === "show" ||
    state.reply?.kind === "right" ||
    state.reply?.kind === "misjudged"
  );
}

/** Which of the five exchanges a step belongs to, from 0. */
export const exchangeOf = (signal: Signal, step: number) =>
  signal.exchanges.filter((start) => start <= step).length - 1;

/** Glyphs heard so far, in the order they were first heard. */
export function heard(signal: Signal, step: number): Glyph[] {
  const all = signal.steps
    .slice(0, step + 1)
    .flatMap((s) => (s.kind === "speak" ? [] : s.glyphs.flat()));
  return [...new Set(all)];
}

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
      : mistake(state, { kind: "wrong" });

  if (step.kind === "judge" && move.kind === "judge")
    return move.stop === step.stop
      ? { ...state, reply: { kind: "right", event: { ...step.arm, not: step.stop } } }
      : mistake(state, { kind: "misjudged" });

  if (step.kind === "read" && move.kind === "read")
    return step.said.every((s, i) => sameStatement(s, move.meant[i]))
      ? { ...state, reply: { kind: "right", event: null } }
      : mistake(state, { kind: "wrong" });

  if (step.kind === "speak" && move.kind === "speak") {
    const said = understand(signal.language, move.glyphs);
    if (!said) return mistake(state, { kind: "gibberish" });
    return sameStatement(said, step.goal)
      ? { ...state, reply: { kind: "right", event: said } }
      : mistake(state, { kind: "misunderstood", event: said });
  }
  return state;
}

/** Apply a move. Moves that don't fit the current step change nothing. */
export function play(signal: Signal, state: GameState, move: Move): GameState {
  if (state.status !== "playing") return state;
  if (move.kind === "note") return note(state, move.glyph, move.meaning);
  if (move.kind === "next") {
    if (!stepDone(signal, state)) return state;
    if (state.step === signal.steps.length - 1) return { ...state, status: "done" };
    return { ...state, step: state.step + 1, reply: null };
  }
  if (stepDone(signal, state)) return state;
  return answer(signal, signal.steps[state.step], state, move);
}
