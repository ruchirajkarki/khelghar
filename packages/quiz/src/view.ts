/**
 * What one player is allowed to see. The server sends each player only this,
 * so the right answer never leaves the server before the reveal, and the
 * question text never leaves it before the question opens.
 */
import type { Category } from "./questions";
import { type Answer, currentQuestion, type Phase, type QuizState, standings } from "./rules";

export interface ScoreLine {
  id: string;
  name: string;
  score: number;
  rank: number;
  /** Has answered the current question (shown as a tick, not the pick). */
  answered: boolean;
  /** Only after the reveal: this question's answer. */
  last: Answer | null;
}

export interface QuizView {
  /** 0-based question number. */
  index: number;
  total: number;
  phase: Phase;
  category: Category;
  /** Null during "ready": only the category and number are known. */
  question: { prompt: string; sample?: { text: string; lang?: string }; options: string[] } | null;
  /** The right option; null until the reveal. */
  answer: number | null;
  note: string | null;
  /** This player's pick for the current question, once made. */
  myChoice: number | null;
  scoreboard: ScoreLine[];
}

export function viewFor(s: QuizState, playerId: string): QuizView {
  const q = currentQuestion(s);
  const revealed = s.phase === "reveal" || s.phase === "finished";
  const ranks = new Map(standings(s).map((r) => [r.id, r]));
  const me = s.players.find((p) => p.id === playerId);
  return {
    index: s.index,
    total: s.questions.length,
    phase: s.phase,
    category: q.category,
    question:
      s.phase === "ready" ? null : { prompt: q.prompt, sample: q.sample, options: q.options },
    answer: revealed ? q.answer : null,
    note: revealed ? (q.note ?? null) : null,
    myChoice: me?.answers[s.index]?.choice ?? null,
    scoreboard: s.players
      .map((p) => ({
        id: p.id,
        name: p.name,
        score: p.score,
        rank: ranks.get(p.id)!.rank,
        answered: p.answers[s.index] != null,
        last: revealed ? (p.answers[s.index] ?? null) : null,
      }))
      .sort((a, b) => a.rank - b.rank),
  };
}
