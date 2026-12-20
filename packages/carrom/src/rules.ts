/**
 * The rules a table plays by. Every table starts from DEFAULT_RULES (or a
 * preset); in a room the host can change any of them in the lobby, and
 * they lock once the match starts. Solo games use the same rules.
 *
 * sanitizeRules() is the only way rules get in from outside: anything
 * missing or out of range falls back to the default.
 */

export type Variant = "classic" | "points";
export type BotLevel = "easy" | "medium" | "hard";

export interface CarromRules {
  /**
   * classic: whites against blacks (2 players, or 2 teams of 2 partners
   * sitting opposite). points: every player for themselves, any coin you
   * pocket scores for you (white 20, black 10, queen 50 by default).
   */
  variant: Variant;
  /** 2 or 4 players. Bots fill empty seats. */
  seats: 2 | 4;
  /** Classic: first to this many points wins; 0 plays a single board. */
  pointsToWin: number;
  /** The queen must be covered: pocket one more of your coins right after, or it goes back. */
  queenCover: boolean;
  /** Classic: you may only pocket the queen once you've pocketed one of your own coins. */
  queenAfterOwnCoin: boolean;
  /** Classic: points for the board winner if their side covered the queen. */
  queenBonus: number;
  /** Coins you give back (to the centre) when the striker goes in a pocket. Owed if you have none yet. */
  foulPenalty: number;
  /** No shooting backwards, towards your own edge. */
  forwardOnly: boolean;
  /** Seconds per shot online, 0 for no clock. A shot not taken in time passes the turn. */
  turnSeconds: number;
  /** How well bots play. */
  botLevel: BotLevel;
  /** Points variant: what each coin is worth. */
  whitePoints: number;
  blackPoints: number;
  queenPoints: number;
}

export const POINTS_TO_WIN_CHOICES = [0, 9, 13, 25] as const;
export const TURN_SECONDS_CHOICES = [0, 15, 20, 30, 45, 60] as const;
export const FOUL_PENALTY_CHOICES = [0, 1, 2] as const;
export const QUEEN_BONUS_CHOICES = [0, 1, 2, 3, 5] as const;
export const BOT_LEVELS: readonly BotLevel[] = ["easy", "medium", "hard"];
export const VARIANTS: readonly Variant[] = ["classic", "points"];
export const COIN_VALUE_MAX = 100;

export const DEFAULT_RULES: CarromRules = {
  variant: "classic",
  seats: 2,
  pointsToWin: 0,
  queenCover: true,
  queenAfterOwnCoin: true,
  queenBonus: 3,
  foulPenalty: 1,
  forwardOnly: true,
  turnSeconds: 30,
  botLevel: "medium",
  whitePoints: 20,
  blackPoints: 10,
  queenPoints: 50,
};

export interface Preset {
  id: string;
  name: string;
  blurb: string;
  rules: CarromRules;
}

export const PRESETS: readonly Preset[] = [
  {
    id: "quick",
    name: "Quick board",
    blurb: "One board of classic carrom, about five minutes. The default.",
    rules: DEFAULT_RULES,
  },
  {
    id: "club",
    name: "Club match",
    blurb: "Classic rules, boards until someone reaches 25 points.",
    rules: { ...DEFAULT_RULES, pointsToWin: 25 },
  },
  {
    id: "relaxed",
    name: "Relaxed",
    blurb: "No queen cover, queen any time, no foul coins, shoot any way, no clock.",
    rules: {
      ...DEFAULT_RULES,
      queenCover: false,
      queenAfterOwnCoin: false,
      foulPenalty: 0,
      forwardOnly: false,
      turnSeconds: 0,
    },
  },
  {
    id: "points",
    name: "Point carrom",
    blurb: "Everyone for themselves. Any coin is yours: white 20, black 10, queen 50.",
    rules: { ...DEFAULT_RULES, variant: "points" },
  },
];

const pick = <T>(choices: readonly T[], v: unknown, fallback: T): T =>
  (choices as readonly unknown[]).includes(v) ? (v as T) : fallback;

const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);

const intIn = (v: unknown, lo: number, hi: number, fallback: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : fallback;

/** Clean rules from outside (a browser, saved settings): keep what's valid, default the rest. */
export function sanitizeRules(input: unknown, base: CarromRules = DEFAULT_RULES): CarromRules {
  const r = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  return {
    variant: pick(VARIANTS, r.variant, base.variant),
    seats: pick([2, 4] as const, r.seats, base.seats),
    pointsToWin: pick(POINTS_TO_WIN_CHOICES, r.pointsToWin, base.pointsToWin as 0),
    queenCover: bool(r.queenCover, base.queenCover),
    queenAfterOwnCoin: bool(r.queenAfterOwnCoin, base.queenAfterOwnCoin),
    queenBonus: pick(QUEEN_BONUS_CHOICES, r.queenBonus, base.queenBonus as 3),
    foulPenalty: pick(FOUL_PENALTY_CHOICES, r.foulPenalty, base.foulPenalty as 1),
    forwardOnly: bool(r.forwardOnly, base.forwardOnly),
    turnSeconds: pick(TURN_SECONDS_CHOICES, r.turnSeconds, base.turnSeconds as 30),
    botLevel: pick(BOT_LEVELS, r.botLevel, base.botLevel),
    whitePoints: intIn(r.whitePoints, 0, COIN_VALUE_MAX, base.whitePoints),
    blackPoints: intIn(r.blackPoints, 0, COIN_VALUE_MAX, base.blackPoints),
    queenPoints: intIn(r.queenPoints, 0, COIN_VALUE_MAX, base.queenPoints),
  };
}

/** Which preset these rules are, if any (for the lobby's chips). */
export function presetOf(rules: CarromRules): string | null {
  const same = (a: CarromRules, b: CarromRules) =>
    (Object.keys(a) as (keyof CarromRules)[]).every(
      (k) => k === "seats" || k === "botLevel" || a[k] === b[k],
    );
  return PRESETS.find((p) => same(p.rules, rules))?.id ?? null;
}

/** Short lines describing the rules, shown to everyone before the match. */
export function describeRules(r: CarromRules): string[] {
  const lines: string[] = [];
  if (r.variant === "classic") {
    lines.push(
      r.seats === 4
        ? "Doubles: partners sit opposite. Whites against blacks."
        : "Singles: whites against blacks.",
    );
    lines.push(
      r.pointsToWin === 0 ? "One board decides it." : `First to ${r.pointsToWin} points wins.`,
    );
    lines.push("The board winner scores 1 for each opponent coin still on the board.");
    if (r.queenBonus > 0)
      lines.push(`Queen bonus: ${r.queenBonus} for the board winner if their side covered it.`);
  } else {
    lines.push(`Point carrom, everyone for themselves (${r.seats} players).`);
    lines.push(
      `White ${r.whitePoints}, black ${r.blackPoints}, queen ${r.queenPoints}. Most points when the board is clear wins.`,
    );
  }
  lines.push(
    r.queenCover
      ? "Cover the queen: pocket another coin on your next shot, or it goes back."
      : "No cover needed for the queen.",
  );
  if (r.variant === "classic" && r.queenAfterOwnCoin)
    lines.push("Pocket one of your own coins before the queen.");
  lines.push(
    r.foulPenalty === 0
      ? "Striker in a pocket: your turn ends, no coins given back."
      : `Striker in a pocket: foul, give back ${r.foulPenalty} coin${r.foulPenalty > 1 ? "s" : ""}.`,
  );
  lines.push(
    r.forwardOnly ? "Shots must go forward, not back at your own edge." : "Shoot in any direction.",
  );
  lines.push(r.turnSeconds > 0 ? `${r.turnSeconds} seconds per shot.` : "No shot clock.");
  return lines;
}
