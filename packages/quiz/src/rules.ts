/**
 * Quiz battle rules as pure functions. The game server owns the clock and
 * passes `now` in, so these stay easy to test.
 *
 * A game: 10 questions. Each one has a short "get ready" moment (category and
 * number only), then up to 15 seconds to answer, then the reveal with the
 * scoreboard. A right answer scores 500 to 1000 points: the faster, the more.
 */
import { CATEGORIES, type Category, type CategoryChoice, type Question } from "./questions";

export const QUESTIONS_PER_GAME = 10;
export const ANSWER_MS = 15_000;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
export const MAX_POINTS = 1000;
export const MIN_POINTS = 500;

export class RuleError extends Error {}

/** A question as it is played: options shuffled, answer moved to match. */
export interface GameQuestion {
  id: string;
  category: Category;
  prompt: string;
  sample?: Question["sample"];
  options: string[];
  answer: number;
  note?: string;
}

export interface Answer {
  choice: number;
  /** Milliseconds after the question opened. */
  ms: number;
  correct: boolean;
  points: number;
}

export interface QuizPlayer {
  id: string;
  name: string;
  score: number;
  /** One entry per question played so far; null = no answer. */
  answers: (Answer | null)[];
}

export type Phase = "ready" | "question" | "reveal" | "finished";

export interface QuizState {
  questions: GameQuestion[];
  /** Index of the current question. */
  index: number;
  phase: Phase;
  /** When the current question opened (ms since epoch); 0 before it opens. */
  openedAt: number;
  players: QuizPlayer[];
}

// ---- picking questions ----------------------------------------------------

export function shuffle<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Shuffle the options so the right one isn't always in the same place. */
export function prepareQuestion(q: Question, rng: () => number = Math.random): GameQuestion {
  const order = shuffle([0, 1, 2, 3], rng);
  return {
    id: q.id,
    category: q.category,
    prompt: q.prompt,
    sample: q.sample,
    options: order.map((i) => q.options[i]),
    answer: order.indexOf(q.answer),
    note: q.note,
  };
}

/**
 * Pick `count` questions. One category: random questions from it. Mixed:
 * deal categories round-robin in a random order, so a game gets a spread.
 * Questions in `avoid` (played recently in this room) are used last.
 */
export function pickQuestions(
  bank: readonly Question[],
  choice: CategoryChoice,
  count = QUESTIONS_PER_GAME,
  rng: () => number = Math.random,
  avoid: ReadonlySet<string> = new Set(),
): GameQuestion[] {
  const fresh = (qs: readonly Question[]) => [
    ...shuffle(
      qs.filter((q) => !avoid.has(q.id)),
      rng,
    ),
    ...shuffle(
      qs.filter((q) => avoid.has(q.id)),
      rng,
    ),
  ];
  let picked: Question[];
  if (choice !== "mixed") {
    picked = fresh(bank.filter((q) => q.category === choice)).slice(0, count);
  } else {
    const piles = new Map<Category, Question[]>();
    for (const c of shuffle(CATEGORIES, rng)) {
      const pile = fresh(bank.filter((q) => q.category === c));
      if (pile.length) piles.set(c, pile);
    }
    picked = [];
    while (picked.length < count && [...piles.values()].some((p) => p.length)) {
      for (const pile of piles.values()) {
        const q = pile.shift();
        if (q && picked.length < count) picked.push(q);
      }
    }
    picked = shuffle(picked, rng);
  }
  if (picked.length < count) {
    throw new RuleError(`Only ${picked.length} questions for ${choice}; need ${count}.`);
  }
  return picked.map((q) => prepareQuestion(q, rng));
}

/** How many questions a category (or the mix) has. */
export function countFor(bank: readonly Question[], choice: CategoryChoice) {
  return choice === "mixed" ? bank.length : bank.filter((q) => q.category === choice).length;
}

// ---- playing --------------------------------------------------------------

export function createGame(
  players: readonly { id: string; name: string }[],
  questions: GameQuestion[],
): QuizState {
  if (players.length < 1) throw new RuleError("No players.");
  if (players.length > MAX_PLAYERS) throw new RuleError(`At most ${MAX_PLAYERS} players.`);
  if (!questions.length) throw new RuleError("No questions.");
  return {
    questions,
    index: 0,
    phase: "ready",
    openedAt: 0,
    players: players.map((p) => ({ id: p.id, name: p.name, score: 0, answers: [] })),
  };
}

/** Points for an answer: 0 if wrong, else 1000 at once down to 500 at the buzzer. */
export function pointsFor(correct: boolean, ms: number, limit = ANSWER_MS): number {
  if (!correct) return 0;
  const left = 1 - Math.min(Math.max(ms, 0), limit) / limit;
  return MIN_POINTS + Math.round((MAX_POINTS - MIN_POINTS) * left);
}

export const currentQuestion = (s: QuizState) => s.questions[s.index];

export function openQuestion(s: QuizState, now: number): QuizState {
  if (s.phase !== "ready") throw new RuleError("Not ready for a question.");
  return { ...s, phase: "question", openedAt: now };
}

export const hasAnswered = (s: QuizState, playerId: string) =>
  s.players.find((p) => p.id === playerId)?.answers[s.index] != null;

export function submitAnswer(
  s: QuizState,
  playerId: string,
  choice: number,
  now: number,
): QuizState {
  if (s.phase !== "question") throw new RuleError("This question is closed.");
  const player = s.players.find((p) => p.id === playerId);
  if (!player) throw new RuleError("You're not in this game.");
  if (player.answers[s.index] != null) throw new RuleError("You already answered.");
  const q = currentQuestion(s);
  if (!Number.isInteger(choice) || choice < 0 || choice >= q.options.length) {
    throw new RuleError("Pick one of the options.");
  }
  const ms = Math.max(0, now - s.openedAt);
  if (ms > ANSWER_MS) throw new RuleError("Time's up.");
  const correct = choice === q.answer;
  const answer: Answer = { choice, ms, correct, points: pointsFor(correct, ms) };
  return {
    ...s,
    players: s.players.map((p) => {
      if (p.id !== playerId) return p;
      const answers = [...p.answers];
      answers[s.index] = answer;
      return { ...p, answers };
    }),
  };
}

/** True when everyone still in `activeIds` has answered. */
export function allAnswered(s: QuizState, activeIds: readonly string[]): boolean {
  return activeIds.length > 0 && activeIds.every((id) => hasAnswered(s, id));
}

/** Close the question: unanswered count as null, points are added. */
export function revealAnswer(s: QuizState): QuizState {
  if (s.phase !== "question") throw new RuleError("No open question.");
  return {
    ...s,
    phase: "reveal",
    players: s.players.map((p) => {
      const answers = [...p.answers];
      const a = answers[s.index] ?? null;
      answers[s.index] = a;
      return { ...p, answers, score: p.score + (a?.points ?? 0) };
    }),
  };
}

export const isLastQuestion = (s: QuizState) => s.index >= s.questions.length - 1;

export function nextQuestion(s: QuizState): QuizState {
  if (s.phase !== "reveal") throw new RuleError("Reveal the answer first.");
  if (isLastQuestion(s)) return { ...s, phase: "finished" };
  return { ...s, index: s.index + 1, phase: "ready", openedAt: 0 };
}

/** Someone joins mid-game: they start at 0 with no answers so far. */
export function addPlayer(s: QuizState, player: { id: string; name: string }): QuizState {
  if (s.players.some((p) => p.id === player.id)) return s;
  if (s.players.length >= MAX_PLAYERS) throw new RuleError("This room is full.");
  return { ...s, players: [...s.players, { ...player, score: 0, answers: [] }] };
}

// ---- results --------------------------------------------------------------

export interface Standing {
  id: string;
  name: string;
  score: number;
  rank: number;
  correct: number;
}

/** Best first; ties share a rank and are split by total answer time. */
export function standings(s: QuizState): Standing[] {
  const time = (p: QuizPlayer) =>
    p.answers.reduce((t, a) => t + (a?.correct ? a.ms : ANSWER_MS), 0);
  const sorted = [...s.players].sort((a, b) => b.score - a.score || time(a) - time(b));
  let rank = 0;
  let last = Number.NaN;
  return sorted.map((p, i) => {
    if (p.score !== last) rank = i + 1;
    last = p.score;
    return {
      id: p.id,
      name: p.name,
      score: p.score,
      rank,
      correct: p.answers.filter((a) => a?.correct).length,
    };
  });
}

/** Ids of the players with the top score. */
export function winners(s: QuizState): string[] {
  const top = Math.max(...s.players.map((p) => p.score));
  return s.players.filter((p) => p.score === top).map((p) => p.id);
}
