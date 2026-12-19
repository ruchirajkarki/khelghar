/**
 * Bots for empty seats. A bot only gets its own PlayerView, the same thing a
 * human sees, so it can't cheat. Its Mantri guesses are a coin toss; as Chor
 * or Sipahi it says the same kind of things, so its chat gives nothing away.
 */
import type { Rng, Role } from "./rules";
import type { PlayerView } from "./view";

export const BOT_NAMES = [
  "Kancha",
  "Maya",
  "Hari",
  "Sita",
  "Bikash",
  "Gita",
  "Ramesh",
  "Sanu",
] as const;

/** Pick bot names that don't clash with names already at the table. */
export function pickBotNames(count: number, taken: string[], rng: Rng = Math.random): string[] {
  const lower = new Set(taken.map((n) => n.toLowerCase()));
  const pool = BOT_NAMES.filter((n) => !lower.has(n.toLowerCase()));
  const names: string[] = [];
  while (names.length < count) {
    if (pool.length === 0) {
      names.push(`Bot ${names.length + 1}`);
      continue;
    }
    names.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  }
  return names;
}

/** The Mantri bot's pick: one of the two suspects. */
export function botGuess(view: PlayerView, rng: Rng = Math.random): number {
  if (view.phase !== "guess" || view.myRole !== "mantri" || !view.suspects) {
    throw new Error("Only the Mantri guesses, during the guess");
  }
  return view.suspects[rng() < 0.5 ? 0 : 1];
}

const LINES: Record<Role, string[]> = {
  raja: [
    "Mantri, find the Chor!",
    "Mantri ji, catch that thief.",
    "Come on Mantri, don't let me down.",
  ],
  mantri: [
    "Hmm... one of you is lying.",
    "Let me look at your faces 👀",
    "I already know who it is.",
    "Don't blink.",
  ],
  // Chor and Sipahi share their lines, so a bot's chat is a bluff either way.
  chor: [],
  sipahi: [],
};
const SUSPECT_LINES = [
  "Not me! I'm the Sipahi.",
  "I'm clean, check the other one.",
  "Mantri ji, trust me 🙏",
  "Why is everyone looking at me?",
  "100% Sipahi here.",
  "Hehe",
  "Pick wisely...",
];

/**
 * Something for a bot to say when the guess starts, or null to stay quiet.
 * Chor and Sipahi bots talk about as often and say the same kind of thing.
 */
export function botChatLine(view: PlayerView, rng: Rng = Math.random): string | null {
  if (view.phase !== "guess" || !view.myRole) return null;
  const role = view.myRole;
  const chance = role === "raja" ? 0.35 : role === "mantri" ? 0.5 : 0.6;
  if (rng() >= chance) return null;
  const lines = role === "chor" || role === "sipahi" ? SUSPECT_LINES : LINES[role];
  return lines[Math.floor(rng() * lines.length)];
}
