/**
 * Bots that fill empty seats. A bot only picks bets; whoever runs the game
 * (the server room, or the browser in a local game) applies them with
 * setBets + setReady like any player.
 */
import { type Bets, canBet, FACES, type Face, type GameState } from "./rules";

export interface Bot {
  readonly name: string;
  chooseBets(state: GameState, playerId: string, rng?: () => number): Bets;
}

export const BOT_NAMES = [
  "Hari Bot",
  "Sita Bot",
  "Ram Bot",
  "Gita Bot",
  "Bikash Bot",
  "Maya Bot",
] as const;

function pick<T>(items: readonly T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length) % items.length];
}

/**
 * A casual player: puts 5 to 20% of its points on one to three faces,
 * sometimes chasing a face that came up a lot last roll.
 */
export const casualBot: Bot = {
  name: "Casual",
  chooseBets(state, playerId, rng = Math.random) {
    const me = state.players.find((p) => p.id === playerId);
    if (!me || !canBet(state, me)) return {};
    const { minBet } = state.config;
    const share = 0.05 + rng() * 0.15;
    let budget = Math.floor((me.points * share) / minBet) * minBet;
    if (budget < minBet) budget = minBet;
    if (budget > me.points) budget = Math.floor(me.points / minBet) * minBet;

    const faceCount = 1 + Math.floor(rng() * 3);
    const chosen = new Set<Face>();
    if (state.lastRoll && rng() < 0.4) {
      // "Hot" face: the one that showed most last roll.
      const counts = FACES.map((f) => [f, state.lastRoll!.filter((x) => x === f).length] as const);
      counts.sort((a, b) => b[1] - a[1]);
      chosen.add(counts[0][0]);
    }
    while (chosen.size < faceCount) chosen.add(pick(FACES, rng));

    const faces = [...chosen];
    const bets: Bets = {};
    let left = budget;
    faces.forEach((face, i) => {
      const isLast = i === faces.length - 1;
      const raw = isLast ? left : Math.floor(left / (faces.length - i) / minBet) * minBet;
      const amount = Math.max(0, Math.min(left, raw));
      if (amount >= minBet) {
        bets[face] = (bets[face] ?? 0) + amount;
        left -= amount;
      }
    });
    return bets;
  },
};
