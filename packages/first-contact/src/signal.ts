import {
  ALL_COMMANDS,
  type Command,
  type Glyph,
  type Language,
  MEANINGS,
  makeLanguage,
  type Statement,
  sameCommand,
  say,
  shuffled,
} from "./language";
import { seededRandom } from "./random";
import { canRead, type Evidence } from "./solver";

/**
 * One step of a visit.
 * - show: the visitor says something, then does it (or refuses to).
 * - ask: the visitor asks, and you do it.
 * - judge: the station arm is about to act. Does the visitor object?
 * - read: say in English what a two-sentence message means.
 * - speak: put a sentence together in the visitor's own words.
 */
export type Step =
  | { kind: "show"; said: Statement; glyphs: Glyph[] }
  | { kind: "ask"; said: Statement; glyphs: Glyph[] }
  | { kind: "judge"; arm: Command; said: Statement; glyphs: Glyph[]; stop: boolean }
  | { kind: "read"; said: [Statement, Statement]; glyphs: [Glyph[], Glyph[]] }
  | { kind: "speak"; goal: Statement };

export type StepKind = Step["kind"];

export interface Signal {
  seed: string;
  language: Language;
  steps: Step[];
  /** The step each of the five exchanges starts on. */
  exchanges: number[];
}

const plain = (c: Command): Statement => ({ ...c, not: false });
const never = (c: Command): Statement => ({ ...c, not: true });

/** How many of verb, colour and noun two commands share. */
const overlap = (a: Command, b: Command) =>
  Number(a.verb === b.verb) + Number(a.colour === b.colour) + Number(a.noun === b.noun);

/** Everything the player has been shown before step `index`. Answers to tasks don't count. */
export function evidenceBefore(steps: readonly Step[], index: number): Evidence[] {
  return steps
    .slice(0, index)
    .flatMap((s) => (s.kind === "show" ? [{ glyphs: s.glyphs, meant: s.said }] : []));
}

/** The glyphs a step expects the player to know, apart from the ones it teaches. */
function needed(language: Language, step: Step): Glyph[] {
  if (step.kind === "show") return [];
  return step.kind === "speak" ? say(language, step.goal) : step.glyphs.flat();
}

/** Every task can be worked out from what was shown before it: no step needs a guess. */
export function isFair(language: Language, steps: readonly Step[]): boolean {
  return steps.every((step, i) => canRead(evidenceBefore(steps, i), needed(language, step)));
}

/** How many sentences the visitor opens with. */
const LISTENS = 4;

/** The opening sentences use every word except "not", which comes later. */
function teachesTheBasics(steps: readonly Step[]): boolean {
  const met = new Set(evidenceBefore(steps, LISTENS).flatMap((e) => e.glyphs));
  return met.size === MEANINGS.length - 1;
}

function draft(language: Language, rand: () => number): Pick<Signal, "steps" | "exchanges"> {
  const pick = <T>(items: readonly T[]) => items[Math.floor(rand() * items.length)];
  const show = (said: Statement): Step => ({ kind: "show", said, glyphs: say(language, said) });

  const deck = shuffled(ALL_COMMANDS, rand);
  const listen = deck.slice(0, LISTENS).map((c) => show(plain(c)));

  // Requests the player hasn't simply watched already.
  const asks = deck
    .slice(LISTENS, LISTENS + 3)
    .map((c): Step => ({ kind: "ask", said: plain(c), glyphs: say(language, plain(c)) }));

  const refusals = shuffled(ALL_COMMANDS, rand);
  // Two different actions, so "not" can't be mistaken for part of one of them.
  const second = refusals.findIndex((c) => c.verb !== refusals[0].verb);
  const newWord = [refusals[0], ...refusals.splice(second, 1)].map((c) => show(never(c)));
  const judge = (arm: Command, said: Statement): Step => ({
    kind: "judge",
    arm,
    said,
    glyphs: say(language, said),
    stop: said.not && sameCommand(arm, said),
  });
  const [a, b, c] = refusals.slice(1, 4);
  const nearMiss = pick(ALL_COMMANDS.filter((x) => overlap(x, b) === 2));
  const judges = shuffled(
    [judge(a, never(a)), judge(b, never(nearMiss)), judge(c, plain(c))],
    rand,
  );

  const reads = [0, 1].map((): Step => {
    const [x, y] = shuffled(ALL_COMMANDS, rand);
    const said: [Statement, Statement] = rand() < 0.5 ? [plain(x), never(y)] : [never(x), plain(y)];
    return { kind: "read", said, glyphs: [say(language, said[0]), say(language, said[1])] };
  });

  const goals = shuffled(ALL_COMMANDS, rand);
  const speaks: Step[] = [plain(goals[0]), never(goals[1]), plain(goals[2])].map((goal) => ({
    kind: "speak",
    goal,
  }));

  const groups = [listen, asks, [...newWord, ...judges], reads, speaks];
  const exchanges: number[] = [];
  let at = 0;
  for (const g of groups) {
    exchanges.push(at);
    at += g.length;
  }
  return { steps: groups.flat(), exchanges };
}

/** The whole visit for a seed. Drafts that would need a guess are thrown away. */
export function makeSignal(seed: string): Signal {
  const language = makeLanguage(seed);
  const rand = seededRandom(`${seed}:visit`);
  for (let tries = 0; tries < 5000; tries++) {
    const visit = draft(language, rand);
    if (teachesTheBasics(visit.steps) && isFair(language, visit.steps))
      return { seed, language, ...visit };
  }
  throw new Error(`No fair visit found for seed ${seed}`);
}
