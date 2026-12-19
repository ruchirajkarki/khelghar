/** Quiz timings. QUIZ_SPEED=10 makes every wait 10x shorter (tests). */
import { ANSWER_MS } from "@khelghar/quiz";

const SPEED = Math.max(0.01, Number(process.env.QUIZ_SPEED ?? 1) || 1);
const ms = (n: number) => Math.round(n / SPEED);

export const TIMING = {
  /** "Question 3 of 10 · Food" shows this long before the question opens. */
  ready: ms(3_000),
  /** Time to answer. The question closes early once everyone has answered. */
  answer: ms(ANSWER_MS),
  /** The right answer and the scoreboard stay up this long. */
  reveal: ms(6_000),
  /** How long a dropped player's place is held. */
  reconnectSeconds: Math.max(1, Math.round(60 / SPEED)),
  /** Rule time: answers are scored against real milliseconds at speed 1. */
  speed: SPEED,
};
