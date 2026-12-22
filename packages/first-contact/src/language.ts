import { seededRandom } from "./random";

/** What can be done to a thing in the bay. */
export const VERBS = ["give", "open", "light"] as const;
export const COLOURS = ["red", "blue"] as const;
export const NOUNS = ["crate", "jar"] as const;
/** Every meaning in the language: one word each, and the player is told so. */
export const MEANINGS = [...VERBS, ...COLOURS, ...NOUNS, "not"] as const;

export type Verb = (typeof VERBS)[number];
export type Colour = (typeof COLOURS)[number];
export type Noun = (typeof NOUNS)[number];
export type Meaning = (typeof MEANINGS)[number];

export interface Command {
  verb: Verb;
  colour: Colour;
  noun: Noun;
}

/** "Open the red jar", or "do not open the red jar". */
export interface Statement extends Command {
  not: boolean;
}

/** A word of the alien language: an index into its glyphs, 0 to 7. */
export type Glyph = number;

export interface Grammar {
  /** The verb comes before the thing, or after it. */
  verbFirst: boolean;
  /** The colour comes before the noun, or after it. */
  colourFirst: boolean;
  /** "Not" opens the sentence, or closes it. */
  notFirst: boolean;
}

export interface Language {
  words: Record<Meaning, Glyph>;
  grammar: Grammar;
}

export function shuffled<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function makeLanguage(seed: string): Language {
  const rand = seededRandom(`${seed}:language`);
  const glyphs = shuffled(
    MEANINGS.map((_, i) => i),
    rand,
  );
  const words = Object.fromEntries(MEANINGS.map((m, i) => [m, glyphs[i]])) as Language["words"];
  return {
    words,
    grammar: {
      verbFirst: rand() < 0.5,
      colourFirst: rand() < 0.5,
      notFirst: rand() < 0.5,
    },
  };
}

/** The meanings of a statement, in the order this grammar says them. */
export function wordOrder(s: Statement, g: Grammar): Meaning[] {
  const thing: Meaning[] = g.colourFirst ? [s.colour, s.noun] : [s.noun, s.colour];
  const core: Meaning[] = g.verbFirst ? [s.verb, ...thing] : [...thing, s.verb];
  if (!s.not) return core;
  return g.notFirst ? ["not", ...core] : [...core, "not"];
}

export function say(lang: Language, s: Statement): Glyph[] {
  return wordOrder(s, lang.grammar).map((m) => lang.words[m]);
}

export const ALL_COMMANDS: Command[] = VERBS.flatMap((verb) =>
  COLOURS.flatMap((colour) => NOUNS.map((noun) => ({ verb, colour, noun }))),
);

export const ALL_STATEMENTS: Statement[] = ALL_COMMANDS.flatMap((c) => [
  { ...c, not: false },
  { ...c, not: true },
]);

/** What a string of glyphs says, or null when it isn't a sentence in this language. */
export function understand(lang: Language, glyphs: readonly Glyph[]): Statement | null {
  const key = glyphs.join(" ");
  return ALL_STATEMENTS.find((s) => say(lang, s).join(" ") === key) ?? null;
}

export const sameCommand = (a: Command, b: Command) =>
  a.verb === b.verb && a.colour === b.colour && a.noun === b.noun;

export const sameStatement = (a: Statement, b: Statement) => a.not === b.not && sameCommand(a, b);

export const meaningsOf = (s: Statement): Meaning[] => [
  s.verb,
  s.colour,
  s.noun,
  ...(s.not ? (["not"] as const) : []),
];
