import type { Command, Meaning, Statement, Verb } from "@khelghar/first-contact";

export const MEANING_LABEL: Record<Meaning, string> = {
  give: "give",
  open: "open",
  light: "light up",
  red: "red",
  blue: "blue",
  crate: "crate",
  jar: "jar",
  not: "not",
};

export const thing = (c: Command) => `the ${c.colour} ${c.noun}`;

/** "open the red jar" */
export const phrase = (c: Command) => `${MEANING_LABEL[c.verb]} ${thing(c)}`;

const VISITOR: Record<Verb, (t: string) => string> = {
  give: (t) => `It hands you ${t}.`,
  open: (t) => `It opens ${t}.`,
  light: (t) => `It lights up ${t}.`,
};
const REFUSES: Record<Verb, (t: string) => string> = {
  give: (t) => `It starts to hand you ${t}, stops, and covers it with one hand.`,
  open: (t) => `It starts to open ${t}, stops, and covers it with one hand.`,
  light: (t) => `It starts to light up ${t}, stops, and covers it with one hand.`,
};
const YOU: Record<Verb, (t: string) => string> = {
  give: (t) => `You give it ${t}.`,
  open: (t) => `You open ${t}.`,
  light: (t) => `You light up ${t}.`,
};

export const visitorDoes = (s: Statement) => (s.not ? REFUSES : VISITOR)[s.verb](thing(s));
export const youDo = (c: Command) => YOU[c.verb](thing(c));

/** One line for the log. */
export const logLine = (s: Statement) => (s.not ? `It refuses to ${phrase(s)}.` : visitorDoes(s));

export const goalText = (s: Statement) =>
  s.not
    ? `Tell it not to ${phrase(s)}.`
    : s.verb === "give"
      ? `Ask it to give you ${thing(s)}.`
      : `Ask it to ${phrase(s)}.`;
