/**
 * Antakshari rules: turns, lives, votes and the winner. Pure functions on a
 * plain GameState; the game server calls them and owns the clocks.
 *
 * A turn: the singer gets a letter (think) → starts singing over voice chat
 * (sing) → says which letter the song ended on → everyone else votes thumbs
 * up or down (vote) → result. A song that counts scores 1 and its last letter
 * goes to the next singer. A song voted down, or no song in time, costs a
 * life, and the next singer gets the same letter. No lives left: out.
 */
import {
  type Alphabet,
  canonicalLetter,
  choicesAfter,
  isAlphabet,
  randomStartLetter,
} from "./letters";

export class RuleError extends Error {}

/** How many thumbs up a song needs, out of the players voting. */
export type Threshold = "half" | "most" | "all";

export interface Settings {
  alphabet: Alphabet;
  /** Seconds to start singing once it's your turn. */
  thinkSeconds: number;
  lives: number;
  /** The game ends after everyone still in has had this many turns. */
  rounds: number;
  threshold: Threshold;
}

export const THINK_CHOICES = [5, 10, 15, 20] as const;
export const LIVES_CHOICES = [1, 2, 3, 5] as const;
export const ROUND_CHOICES = [3, 5, 10] as const;
export const THRESHOLDS: readonly { id: Threshold; label: string; blurb: string }[] = [
  { id: "half", label: "Half", blurb: "At least half say yes" },
  { id: "most", label: "Most", blurb: "More than half say yes" },
  { id: "all", label: "Everyone", blurb: "Everyone says yes" },
];

export const DEFAULT_SETTINGS: Settings = {
  alphabet: "devanagari",
  thinkSeconds: 10,
  lives: 3,
  rounds: 5,
  threshold: "half",
};

const pick = <T>(choices: readonly T[], x: unknown, fallback: T): T =>
  choices.includes(x as T) ? (x as T) : fallback;

/** Settings from the browser, with anything unknown replaced by the default. */
export function cleanSettings(input: unknown, base: Settings = DEFAULT_SETTINGS): Settings {
  const s = (input && typeof input === "object" ? input : {}) as Partial<
    Record<keyof Settings, unknown>
  >;
  return {
    alphabet: isAlphabet(s.alphabet) ? s.alphabet : base.alphabet,
    thinkSeconds: pick(
      THINK_CHOICES,
      s.thinkSeconds,
      base.thinkSeconds as (typeof THINK_CHOICES)[number],
    ),
    lives: pick(LIVES_CHOICES, s.lives, base.lives as (typeof LIVES_CHOICES)[number]),
    rounds: pick(ROUND_CHOICES, s.rounds, base.rounds as (typeof ROUND_CHOICES)[number]),
    threshold: pick(
      THRESHOLDS.map((t) => t.id),
      s.threshold,
      base.threshold,
    ),
  };
}

export type Phase = "think" | "sing" | "vote" | "result" | "finished";

export interface Player {
  seat: number;
  lives: number;
  /** Songs that counted. */
  songs: number;
  /** No lives left, or left the table. */
  out: boolean;
  left: boolean;
}

export type Outcome = "counted" | "voted-down" | "too-slow" | "left";

export interface TurnResult {
  seat: number;
  outcome: Outcome;
  /** The letter the song had to start with. */
  letter: string | null;
  /** The letter the singer said their song ended on. */
  endLetter: string | null;
  yes: number;
  no: number;
  /** The singer lost their last life on this turn. */
  knockedOut: boolean;
}

export interface GameState {
  settings: Settings;
  /** Players in singing order. */
  players: Player[];
  /** Index in players of the singer. */
  turn: number;
  /** 1-based. */
  round: number;
  phase: Phase;
  /** Letters the singer may start with (one, or a few after an ending like क्ष). */
  choices: string[];
  /** The letter the singer chose, once singing. */
  letter: string | null;
  endLetter: string | null;
  /** Seats voting on this song (everyone at the table but the singer). */
  voters: number[];
  votes: Record<number, boolean>;
  last: TurnResult | null;
  /** Recent turns, newest last. */
  history: TurnResult[];
  /** Set when finished. */
  winners: number[];
}

export const MIN_PLAYERS = 2;
const HISTORY = 20;

export function createGame(
  seats: readonly number[],
  settings: Settings = DEFAULT_SETTINGS,
  rng: () => number = Math.random,
): GameState {
  if (seats.length < MIN_PLAYERS) throw new RuleError("Antakshari needs at least 2 singers.");
  if (new Set(seats).size !== seats.length) throw new RuleError("A seat can only play once.");
  return {
    settings,
    players: seats.map((seat) => ({
      seat,
      lives: settings.lives,
      songs: 0,
      out: false,
      left: false,
    })),
    turn: 0,
    round: 1,
    phase: "think",
    choices: [randomStartLetter(settings.alphabet, rng)],
    letter: null,
    endLetter: null,
    voters: [],
    votes: {},
    last: null,
    history: [],
    winners: [],
  };
}

export const singerSeat = (s: GameState) => s.players[s.turn].seat;
export const playerAt = (s: GameState, seat: number) => s.players.find((p) => p.seat === seat);
export const stillIn = (s: GameState) => s.players.filter((p) => !p.out);

/** The singer starts singing, with one of the offered letters. */
export function startSinging(s: GameState, letter?: string | null): GameState {
  if (s.phase !== "think") throw new RuleError("It's not time to start singing.");
  const chosen =
    letter == null
      ? s.choices.length === 1
        ? s.choices[0]
        : null
      : canonicalLetter(s.settings.alphabet, letter);
  if (!chosen || !s.choices.includes(chosen))
    throw new RuleError("Pick one of the offered letters.");
  return { ...s, phase: "sing", letter: chosen };
}

/** The singer didn't start in time: a life lost, same letter for the next singer. */
export function tooSlow(s: GameState): GameState {
  if (s.phase !== "think")
    throw new RuleError("Only a singer who hasn't started can run out of time.");
  return endTurn(s, "too-slow", s.choices, 0, 0);
}

/**
 * The singer is done and says which letter the song ended on (null if they
 * didn't say). Everyone in `voters` but the singer votes.
 */
export function finishSong(
  s: GameState,
  endLetter: string | null,
  voters: readonly number[],
): GameState {
  if (s.phase !== "sing") throw new RuleError("Nobody is singing.");
  let end: string | null = null;
  if (endLetter != null) {
    end = canonicalLetter(s.settings.alphabet, endLetter);
    if (!end) throw new RuleError("That isn't a letter of this game's alphabet.");
  }
  const singer = singerSeat(s);
  return {
    ...s,
    phase: "vote",
    endLetter: end,
    voters: [...new Set(voters)].filter((v) => v !== singer),
    votes: {},
  };
}

export function castVote(s: GameState, seat: number, yes: boolean): GameState {
  if (s.phase !== "vote") throw new RuleError("There's no song to vote on.");
  if (!s.voters.includes(seat)) throw new RuleError("You can't vote on this song.");
  return { ...s, votes: { ...s.votes, [seat]: yes } };
}

export function votesNeeded(threshold: Threshold, voters: number): number {
  if (voters <= 0) return 0;
  if (threshold === "all") return voters;
  if (threshold === "most") return Math.floor(voters / 2) + 1;
  return Math.ceil(voters / 2);
}

export function tally(s: GameState) {
  const cast = s.voters.filter((v) => v in s.votes);
  const yes = cast.filter((v) => s.votes[v]).length;
  const no = cast.length - yes;
  return {
    yes,
    no,
    waiting: s.voters.length - cast.length,
    needed: votesNeeded(s.settings.threshold, s.voters.length),
  };
}

/**
 * Has the vote been decided? Players who don't vote in time count as a
 * thumbs up (benefit of the doubt), so it's decided as soon as enough yes
 * votes are in, or too many no votes for the rest to save it.
 */
export function voteDecision(s: GameState): "counted" | "voted-down" | null {
  if (s.phase !== "vote") return null;
  const { yes, waiting, needed } = tally(s);
  if (yes >= needed) return "counted";
  if (yes + waiting < needed) return "voted-down";
  return waiting === 0 ? "voted-down" : null;
}

/** Close the vote (everyone voted, or time's up) and score the song. */
export function closeVote(s: GameState, rng: () => number = Math.random): GameState {
  if (s.phase !== "vote") throw new RuleError("There's no vote to close.");
  const { yes, no, waiting, needed } = tally(s);
  const counted = yes + waiting >= needed;
  if (counted) {
    const next = s.endLetter
      ? choicesAfter(s.settings.alphabet, s.endLetter)
      : [randomStartLetter(s.settings.alphabet, rng)];
    return endTurn(s, "counted", next, yes + waiting, no);
  }
  return endTurn(s, "voted-down", s.letter ? [s.letter] : s.choices, yes, no);
}

function endTurn(
  s: GameState,
  outcome: Outcome,
  nextChoices: string[],
  yes: number,
  no: number,
): GameState {
  const seat = singerSeat(s);
  let knockedOut = false;
  const players = s.players.map((p) => {
    if (p.seat !== seat) return p;
    if (outcome === "counted") return { ...p, songs: p.songs + 1 };
    if (outcome === "left") return p;
    const lives = p.lives - 1;
    knockedOut = lives <= 0;
    return { ...p, lives: Math.max(0, lives), out: p.out || lives <= 0 };
  });
  const last: TurnResult = {
    seat,
    outcome,
    letter: s.letter ?? (s.choices.length === 1 ? s.choices[0] : null),
    endLetter: outcome === "counted" ? s.endLetter : null,
    yes,
    no,
    knockedOut,
  };
  return {
    ...s,
    players,
    phase: "result",
    choices: nextChoices,
    voters: [],
    votes: {},
    last,
    history: [...s.history, last].slice(-HISTORY),
  };
}

/** A player left the table for good: they're out, and their turn (if it was) ends. */
export function removePlayer(s: GameState, seat: number): GameState {
  const p = playerAt(s, seat);
  if (!p || p.left || s.phase === "finished") return s;
  let next: GameState = {
    ...s,
    players: s.players.map((q) => (q.seat === seat ? { ...q, out: true, left: true } : q)),
  };
  if (next.phase === "vote" && next.voters.includes(seat)) {
    const votes = { ...next.votes };
    delete votes[seat];
    next = { ...next, voters: next.voters.filter((v) => v !== seat), votes };
  }
  const singing =
    singerSeat(s) === seat && (s.phase === "think" || s.phase === "sing" || s.phase === "vote");
  if (singing)
    next = endTurn(next, "left", s.letter && s.phase !== "think" ? [s.letter] : s.choices, 0, 0);
  return next;
}

/** From a turn's result: the next singer still in, or the end of the game. */
export function nextTurn(s: GameState): GameState {
  if (s.phase !== "result") throw new RuleError("The turn isn't over yet.");
  if (stillIn(s).length <= 1) return finish(s);
  let i = s.turn;
  let round = s.round;
  do {
    i++;
    if (i >= s.players.length) {
      i = 0;
      round++;
    }
  } while (s.players[i].out);
  if (round > s.settings.rounds) return finish({ ...s, round: s.settings.rounds });
  return { ...s, turn: i, round, phase: "think", letter: null, endLetter: null };
}

/** End now (the host stopped the game, or too few players are left). */
export function finish(s: GameState): GameState {
  return { ...s, phase: "finished", voters: [], votes: {}, winners: winnersOf(s) };
}

/** Best first: still in, then most songs, then most lives. */
export function standings(s: GameState): Player[] {
  return [...s.players].sort(
    (a, b) => Number(a.out) - Number(b.out) || b.songs - a.songs || b.lives - a.lives,
  );
}

/**
 * The last singer still in wins. Otherwise the most songs that counted, then
 * the most lives left; a tie shares the win.
 */
export function winnersOf(s: GameState): number[] {
  const inGame = stillIn(s);
  if (inGame.length === 0) return [];
  if (inGame.length === 1 && s.players.length > 1) return [inGame[0].seat];
  const best = Math.max(...inGame.map((p) => p.songs));
  const top = inGame.filter((p) => p.songs === best);
  const mostLives = Math.max(...top.map((p) => p.lives));
  return top.filter((p) => p.lives === mostLives).map((p) => p.seat);
}
