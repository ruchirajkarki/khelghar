import type { GameState } from "./game";
import { MAX_GUESSES } from "./game";
import type { TileState } from "./score";

/** The game's name everywhere: "Akshar" (अक्षर, "letter"). */
export const GAME_NAME = "Akshar";

const SQUARE: Record<TileState, string> = {
  correct: "🟩",
  present: "🟨",
  base: "🟧",
  absent: "⬜",
};

/**
 * Text to share after a game: the puzzle number, the score and the coloured
 * squares only, never the letters, so it spoils nothing.
 */
export function shareText(state: GameState, url?: string): string {
  const score = state.status === "won" ? String(state.guesses.length) : "X";
  const rows = state.guesses.map((g) => g.states.map((s) => SQUARE[s]).join(""));
  const lines = [`${GAME_NAME} #${state.puzzle} ${score}/${MAX_GUESSES}`, ...rows];
  if (url) lines.push(url);
  return lines.join("\n");
}
