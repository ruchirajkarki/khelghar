/**
 * The built-in question bank. Every question names the page it was checked
 * against. To add questions, add them to the category's file with the next
 * free number; never reuse or renumber an id.
 */
import type { Question, QuestionSource } from "../questions";
import { culture } from "./culture";
import { festivals } from "./festivals";
import { food } from "./food";
import { geography } from "./geography";
import { history } from "./history";
import { languages } from "./languages";
import { sport } from "./sport";
import { wildlife } from "./wildlife";

export const BUILT_IN_QUESTIONS: readonly Question[] = [
  ...geography,
  ...history,
  ...festivals,
  ...food,
  ...sport,
  ...wildlife,
  ...culture,
  ...languages,
];

export const builtInSource: QuestionSource = {
  name: "khelghar",
  load: () => BUILT_IN_QUESTIONS,
};
