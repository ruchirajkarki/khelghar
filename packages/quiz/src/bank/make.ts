import type { Category, Question } from "../questions";

type Extra = Pick<Question, "sample" | "note">;

/**
 * Shorthand for writing a category's questions: the right answer first, then
 * three wrong ones. Options are shuffled when a game is dealt, so the order
 * here doesn't matter. `source` says where the fact was checked.
 */
export function maker(category: Category, prefix: string) {
  return (
    n: number,
    prompt: string,
    right: string,
    wrong: readonly [string, string, string],
    source: string,
    extra: Extra = {},
  ): Question => ({
    id: `${prefix}-${String(n).padStart(3, "0")}`,
    category,
    prompt,
    options: [right, ...wrong],
    answer: 0,
    source,
    author: "khelghar",
    ...extra,
  });
}

export const wiki = (page: string) => `Wikipedia: ${page}`;
export const omniglot = (page: string) => `Omniglot: ${page}`;
