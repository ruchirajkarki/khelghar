/**
 * What a quiz question is, the categories, and checks every question must
 * pass. The questions themselves live in bank/.
 */

export const CATEGORIES = [
  "geography",
  "history",
  "festivals",
  "food",
  "sport",
  "wildlife",
  "culture",
  "languages",
] as const;

export type Category = (typeof CATEGORIES)[number];

/** What the host can pick for a game: one category, or a mix of all. */
export type CategoryChoice = Category | "mixed";

export const CATEGORY_INFO: Record<Category, { name: string; emoji: string; blurb: string }> = {
  geography: { name: "Geography", emoji: "🏔️", blurb: "Mountains, lakes, rivers and places" },
  history: { name: "History", emoji: "📜", blurb: "Kings, treaties and turning points" },
  festivals: { name: "Festivals", emoji: "🪔", blurb: "Dashain, Tihar, jatras and more" },
  food: { name: "Food", emoji: "🥟", blurb: "Momo, dal bhat and everything in between" },
  sport: { name: "Sport", emoji: "🏏", blurb: "Cricket, football and the mountains" },
  wildlife: { name: "Wildlife", emoji: "🦏", blurb: "Rhinos, tigers, birds and parks" },
  culture: { name: "Everyday Nepal", emoji: "🏠", blurb: "Symbols, crafts, money and daily life" },
  languages: { name: "Guess the language", emoji: "🗣️", blurb: "Read a sample, name the language" },
};

export function isCategoryChoice(x: unknown): x is CategoryChoice {
  return x === "mixed" || (CATEGORIES as readonly unknown[]).includes(x);
}

export interface Question {
  /** Stable id, e.g. "geo-012". Never reuse one for a different question. */
  id: string;
  category: Category;
  /** The question, in English. */
  prompt: string;
  /**
   * Text shown large under the prompt, such as a written language sample.
   * `lang` is a BCP 47 tag so the browser picks the right font.
   */
  sample?: { text: string; lang?: string };
  /** Exactly 4 options; one is right. */
  options: readonly [string, string, string, string];
  /** Index of the right option in `options`. */
  answer: 0 | 1 | 2 | 3;
  /** One line shown after the answer is revealed, e.g. what the sample means. */
  note?: string;
  /** Where the fact was checked. Required, so every question can be traced. */
  source: string;
  /**
   * Who wrote it. Built-in questions are "khelghar"; player-submitted ones
   * (planned) would carry the submitter and only appear once approved.
   */
  author?: string;
}

/** Problems with a question, in words. Empty means it's fine. */
export function questionProblems(q: Question): string[] {
  const p: string[] = [];
  if (!/^[a-z]+-\d{3}$/.test(q.id)) p.push(`id "${q.id}" should look like geo-001`);
  if (!(CATEGORIES as readonly string[]).includes(q.category)) p.push("unknown category");
  if (!q.prompt?.trim()) p.push("empty prompt");
  if (q.prompt.length > 160) p.push("prompt over 160 characters");
  if (q.options.length !== 4) p.push("needs exactly 4 options");
  if (q.options.some((o) => !o.trim())) p.push("empty option");
  if (q.options.some((o) => o.length > 48)) p.push("option over 48 characters");
  const lower = q.options.map((o) => o.trim().toLowerCase());
  if (new Set(lower).size !== lower.length) p.push("two options are the same");
  if (![0, 1, 2, 3].includes(q.answer)) p.push("answer must be 0 to 3");
  if (!q.source?.trim()) p.push("no source");
  if (/which language is this/i.test(q.prompt) && !q.sample?.text.trim()) {
    p.push("a guess-the-language question needs a sample");
  }
  return p;
}

/**
 * Where questions come from. The built-in bank is one source. Player-submitted
 * questions (planned, not built) would be another: read approved rows from
 * Postgres, run each through questionProblems, and add the source to the
 * room's list. Nothing else in the game needs to change.
 */
export interface QuestionSource {
  name: string;
  load(): Promise<readonly Question[]> | readonly Question[];
}
