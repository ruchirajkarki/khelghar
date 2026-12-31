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
  VERBS,
} from "./language";
import { seededRandom } from "./random";
import { canRead, type Evidence } from "./solver";

/**
 * One step of a visit.
 * - show: the visitor says something, then does it (or refuses to).
 * - explore: you do things, and it tells you its words for them.
 * - ask: the visitor asks, and you do it.
 * - judge: the station arm is about to act. Does the visitor object?
 * - orders: three sentences at once. Do what it asks and leave alone what it forbids.
 * - speak: put a sentence together in the visitor's own words.
 */
export type Step =
  | { kind: "show"; said: Statement; glyphs: Glyph[] }
  | { kind: "explore" }
  | { kind: "ask"; said: Statement; glyphs: Glyph[] }
  | { kind: "judge"; arm: Command; said: Statement; glyphs: Glyph[]; stop: boolean }
  | { kind: "orders"; said: Statement[]; glyphs: Glyph[][] }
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

/** Everything the visitor shows of its own accord before step `index`. */
export function evidenceBefore(steps: readonly Step[], index: number): Evidence[] {
  return steps
    .slice(0, index)
    .flatMap((s) => (s.kind === "show" ? [{ glyphs: s.glyphs, meant: s.said }] : []));
}

/** The words the visitor uses on a step. */
export const glyphsIn = (step: Step): Glyph[] => ("glyphs" in step ? step.glyphs.flat() : []);

/** The glyphs a step expects the player to know, apart from the ones it teaches. */
function needed(language: Language, step: Step): Glyph[] {
  if (step.kind === "show") return [];
  return step.kind === "speak" ? say(language, step.goal) : glyphsIn(step);
}

/**
 * Four experiments that settle every word but "not": starting from something
 * already seen, change one thing at a time.
 */
export function goodSamples(from: Command): Command[] {
  return [
    ...VERBS.filter((verb) => verb !== from.verb).map((verb) => ({ ...from, verb })),
    { ...from, colour: from.colour === "red" ? "blue" : "red" },
    { ...from, noun: from.noun === "crate" ? "jar" : "crate" },
  ];
}

/**
 * Every task can be worked out by a player who experiments well: no step needs
 * a guess. The player picks the experiments, so this checks a good choice.
 */
export function isFair(language: Language, steps: readonly Step[]): boolean {
  const [first] = steps;
  if (first.kind !== "show") return false;
  const samples = goodSamples(first.said).map((c) => {
    const meant = { ...c, not: false };
    return { meant, glyphs: say(language, meant) };
  });
  return steps.every((step, i) => {
    const explored = steps.slice(0, i).some((s) => s.kind === "explore");
    const known = [...evidenceBefore(steps, i), ...(explored ? samples : [])];
    return canRead(known, needed(language, step));
  });
}

/** By the time you answer, you've met every word, whatever you experimented with. */
function meetsEveryWord(steps: readonly Step[]): boolean {
  return new Set(steps.flatMap(glyphsIn)).size === MEANINGS.length;
}

function draft(language: Language, rand: () => number): Pick<Signal, "steps" | "exchanges"> {
  const pick = <T>(items: readonly T[]) => items[Math.floor(rand() * items.length)];
  const show = (said: Statement): Step => ({ kind: "show", said, glyphs: say(language, said) });

  const deck = shuffled(ALL_COMMANDS, rand);
  const opening: Step[] = [show(plain(deck[0])), { kind: "explore" }];
  const asks = deck
    .slice(1, 4)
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

  const orders = [0, 1].map((): Step => {
    const [x, y, z] = shuffled(ALL_COMMANDS, rand);
    const said = shuffled([plain(x), plain(y), never(z)], rand);
    return { kind: "orders", said, glyphs: said.map((s) => say(language, s)) };
  });

  const goals = shuffled(ALL_COMMANDS, rand);
  const speaks: Step[] = [plain(goals[0]), never(goals[1]), plain(goals[2])].map((goal) => ({
    kind: "speak",
    goal,
  }));

  const groups = [opening, asks, [...newWord, ...judges], orders, speaks];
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
    if (meetsEveryWord(visit.steps) && isFair(language, visit.steps))
      return { seed, language, ...visit };
  }
  throw new Error(`No fair visit found for seed ${seed}`);
}
