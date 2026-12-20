/**
 * Draw and guess rules, as pure functions on a plain state object.
 *
 * - 3 to 8 players take turns to draw. Each player draws once per round.
 * - The drawer gets a word (picked here, on the server). Everyone else types
 *   guesses. A right guess scores more the sooner it comes, and the drawer
 *   scores for every player who gets it.
 * - A turn ends when time runs out, when everyone has guessed, or when the
 *   drawer leaves. After the last round, the highest total wins.
 *
 * Time comes in as `now` (ms) and randomness as `rng`, so tests are exact.
 * The state holds the secret word: only the server keeps it. Browsers get
 * `viewFor(state, playerId)`, which leaves the word out for guessers.
 */

import { checkGuess, containsAnswer } from "./guess";
import { WORDS, type Word } from "./words";

export const ROOM_NAME = "draw-guess";
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;
/** Players needed to keep a started game going. */
export const MIN_TO_CONTINUE = 2;

export const ROUND_CHOICES = [2, 3, 4, 5] as const;
export type RoundChoice = (typeof ROUND_CHOICES)[number];
export const DEFAULT_ROUNDS: RoundChoice = 3;

export const TURN_SECONDS_CHOICES = [60, 80, 100] as const;
export type TurnSecondsChoice = (typeof TURN_SECONDS_CHOICES)[number];
export const DEFAULT_TURN_SECONDS: TurnSecondsChoice = 80;

/** How long the word and the turn's scores stay up before the next turn. */
export const TURN_END_MS = 6_000;

export const NAME_MAX = 16;
export const CHAT_MAX = 80;

/** Starting numbers; tune once people play. */
export const SCORING = {
  /** A right guess at the very start of the turn. */
  guessMax: 100,
  /** A right guess in the last second. */
  guessMin: 20,
  /** The drawer gets this for each player who guesses. */
  drawerPerGuess: 25,
} as const;

export type Rng = () => number;

export interface Player {
  id: string;
  name: string;
  score: number;
}

export interface Guessed {
  playerId: string;
  points: number;
  /** ms into the turn. */
  after: number;
}

export interface Turn {
  round: number;
  drawerId: string;
  word: Word;
  startedAt: number;
  endsAt: number;
  guessed: Guessed[];
  drawerPoints: number;
  /** Letters (indices into word.text) shown to guessers as hints, and when. */
  hints: { at: number; index: number }[];
}

export type TurnEndReason = "time" | "allGuessed" | "drawerLeft";

export type Phase = "drawing" | "turnEnd" | "finished";

export interface GameState {
  phase: Phase;
  rounds: number;
  turnMs: number;
  round: number;
  /** In drawing order. Late joiners go on the end. */
  players: Player[];
  /** Who has drawn (or had their turn skipped) in this round. */
  drawnThisRound: string[];
  /** The current turn, or the one that just ended. */
  turn: Turn | null;
  endReason: TurnEndReason | null;
  /** When a finished turn moves on to the next one. */
  nextAt: number | null;
  usedWords: string[];
}

export interface GameOptions {
  rounds?: number;
  turnSeconds?: number;
}

export const isRoundChoice = (v: unknown): v is RoundChoice =>
  (ROUND_CHOICES as readonly unknown[]).includes(v);
export const isTurnSecondsChoice = (v: unknown): v is TurnSecondsChoice =>
  (TURN_SECONDS_CHOICES as readonly unknown[]).includes(v);

export function cleanName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
}

export function cleanChat(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, " ").trim().slice(0, CHAT_MAX);
}

// ---- words ---------------------------------------------------------------

/** A word nobody has had yet in this game (starts over if all are used). */
export function pickWord(used: readonly string[], rng: Rng, list: readonly Word[] = WORDS): Word {
  const fresh = list.filter((w) => !used.includes(w.id));
  const pool = fresh.length ? fresh : list;
  return pool[Math.floor(rng() * pool.length) % pool.length];
}

/** Indices of the letters in a word (not spaces or dashes). */
export const letterIndices = (text: string) =>
  [...text].flatMap((ch, i) => (/\p{L}|\p{N}/u.test(ch) ? [i] : []));

/** "Dal Bhat" -> "_ _ _   _ _ _ _" style mask, with revealed letters shown. */
export function maskWord(text: string, revealed: readonly number[] = []): string {
  return [...text]
    .map((ch, i) => (/\p{L}|\p{N}/u.test(ch) && !revealed.includes(i) ? "_" : ch))
    .join("");
}

/** One letter at half time for 4+ letter words, a second at 3/4 for 7+. */
function planHints(word: Word, startedAt: number, turnMs: number, rng: Rng) {
  const letters = letterIndices(word.text);
  const count = letters.length >= 7 ? 2 : letters.length >= 4 ? 1 : 0;
  const pool = [...letters];
  const hints: Turn["hints"] = [];
  for (let i = 0; i < count; i++) {
    const k = Math.floor(rng() * pool.length) % pool.length;
    const [index] = pool.splice(k, 1);
    hints.push({ at: startedAt + Math.round(turnMs * (i === 0 ? 0.5 : 0.75)), index });
  }
  return hints;
}

// ---- game flow -------------------------------------------------------------

export function createGame(
  players: { id: string; name: string }[],
  now: number,
  rng: Rng,
  options: GameOptions = {},
): GameState {
  if (players.length < MIN_PLAYERS) throw new Error(`Need at least ${MIN_PLAYERS} players.`);
  if (players.length > MAX_PLAYERS) throw new Error(`At most ${MAX_PLAYERS} players.`);
  const rounds = isRoundChoice(options.rounds) ? options.rounds : DEFAULT_ROUNDS;
  const secs = isTurnSecondsChoice(options.turnSeconds)
    ? options.turnSeconds
    : DEFAULT_TURN_SECONDS;
  const state: GameState = {
    phase: "turnEnd",
    rounds,
    turnMs: secs * 1000,
    round: 1,
    players: players.map((p) => ({ id: p.id, name: p.name, score: 0 })),
    drawnThisRound: [],
    turn: null,
    endReason: null,
    nextAt: null,
    usedWords: [],
  };
  return startTurn(state, state.players[0].id, now, rng);
}

function startTurn(state: GameState, drawerId: string, now: number, rng: Rng): GameState {
  const word = pickWord(state.usedWords, rng);
  return {
    ...state,
    phase: "drawing",
    drawnThisRound: [...state.drawnThisRound, drawerId],
    usedWords: [...state.usedWords, word.id],
    endReason: null,
    nextAt: null,
    turn: {
      round: state.round,
      drawerId,
      word,
      startedAt: now,
      endsAt: now + state.turnMs,
      guessed: [],
      drawerPoints: 0,
      hints: planHints(word, now, state.turnMs, rng),
    },
  };
}

function endTurn(state: GameState, reason: TurnEndReason, now: number): GameState {
  return { ...state, phase: "turnEnd", endReason: reason, nextAt: now + TURN_END_MS };
}

/** Who draws next this round, if anyone. */
function nextDrawer(state: GameState): string | null {
  return state.players.find((p) => !state.drawnThisRound.includes(p.id))?.id ?? null;
}

/** Players who still have to guess in the current turn. */
export function stillGuessing(state: GameState): string[] {
  const t = state.turn;
  if (!t || state.phase !== "drawing") return [];
  return state.players
    .filter((p) => p.id !== t.drawerId && !t.guessed.some((g) => g.playerId === p.id))
    .map((p) => p.id);
}

/**
 * Move time on: ends a turn whose time is up, and starts the next turn,
 * round or the end of the game once the pause after a turn is over.
 */
export function tick(state: GameState, now: number, rng: Rng): GameState {
  if (state.phase === "drawing" && state.turn && now >= state.turn.endsAt) {
    return endTurn(state, "time", state.turn.endsAt);
  }
  if (state.phase === "turnEnd" && state.nextAt !== null && now >= state.nextAt) {
    const next = nextDrawer(state);
    if (next) return startTurn(state, next, now, rng);
    if (state.round >= state.rounds) {
      return { ...state, phase: "finished", nextAt: null };
    }
    const nextRound = { ...state, round: state.round + 1, drawnThisRound: [] };
    return startTurn(nextRound, nextRound.players[0].id, now, rng);
  }
  return state;
}

/** When something next changes on its own (a hint, time up, next turn). */
export function nextWakeAt(state: GameState, now: number): number | null {
  const t = state.turn;
  if (state.phase === "drawing" && t) {
    const hints = t.hints.map((h) => h.at).filter((at) => at > now && at < t.endsAt);
    return Math.min(t.endsAt, ...hints);
  }
  if (state.phase === "turnEnd") return state.nextAt;
  return null;
}

export type GuessOutcome =
  /** Right! Only the guesser and the drawer see the text; others see "X got it". */
  | { kind: "correct"; points: number }
  /** A normal chat line. `audience: "solved"` means only the drawer and players who already guessed. */
  | { kind: "chat"; audience: "all" | "solved"; close: boolean }
  /** Not shown to anyone else, with a reason for the sender. */
  | { kind: "blocked"; reason: string };

/**
 * A chat line from a player. During a turn it's also a guess. Returns the new
 * state and what to do with the line.
 */
export function submitGuess(
  state: GameState,
  playerId: string,
  text: string,
  now: number,
): { state: GameState; outcome: GuessOutcome } {
  const t = state.turn;
  if (!state.players.some((p) => p.id === playerId)) {
    return { state, outcome: { kind: "blocked", reason: "You're not in this game." } };
  }
  if (state.phase !== "drawing" || !t) {
    return { state, outcome: { kind: "chat", audience: "all", close: false } };
  }
  if (playerId === t.drawerId) {
    if (containsAnswer(t.word, text)) {
      return { state, outcome: { kind: "blocked", reason: "No giving the word away!" } };
    }
    return { state, outcome: { kind: "chat", audience: "all", close: false } };
  }
  if (t.guessed.some((g) => g.playerId === playerId)) {
    return { state, outcome: { kind: "chat", audience: "solved", close: false } };
  }

  const check = checkGuess(t.word, text);
  if (check === "correct") {
    const after = Math.max(0, now - t.startedAt);
    const left = Math.max(0, t.endsAt - now) / state.turnMs;
    const points = Math.round(SCORING.guessMin + (SCORING.guessMax - SCORING.guessMin) * left);
    const players = state.players.map((p) =>
      p.id === playerId
        ? { ...p, score: p.score + points }
        : p.id === t.drawerId
          ? { ...p, score: p.score + SCORING.drawerPerGuess }
          : p,
    );
    let next: GameState = {
      ...state,
      players,
      turn: {
        ...t,
        guessed: [...t.guessed, { playerId, points, after }],
        drawerPoints: t.drawerPoints + SCORING.drawerPerGuess,
      },
    };
    if (stillGuessing(next).length === 0) next = endTurn(next, "allGuessed", now);
    return { state: next, outcome: { kind: "correct", points } };
  }
  if (containsAnswer(t.word, text)) {
    return {
      state,
      outcome: { kind: "blocked", reason: "Type just the word to guess." },
    };
  }
  return { state, outcome: { kind: "chat", audience: "all", close: check === "close" } };
}

/** A friend joins a game already running. They draw later this round. */
export function addPlayer(state: GameState, player: { id: string; name: string }): GameState {
  if (state.phase === "finished") throw new Error("The game is over.");
  if (state.players.length >= MAX_PLAYERS) throw new Error("This room is full.");
  if (state.players.some((p) => p.id === player.id)) return state;
  return { ...state, players: [...state.players, { ...player, score: 0 }] };
}

/** A player leaves for good. Their points leave with them. */
export function removePlayer(state: GameState, playerId: string, now: number): GameState {
  if (!state.players.some((p) => p.id === playerId)) return state;
  const next: GameState = {
    ...state,
    players: state.players.filter((p) => p.id !== playerId),
  };
  if (next.phase === "finished") return next;
  if (next.players.length < MIN_TO_CONTINUE) {
    return { ...next, phase: "finished", nextAt: null, endReason: next.endReason };
  }
  if (next.phase === "drawing" && next.turn) {
    if (next.turn.drawerId === playerId) return endTurn(next, "drawerLeft", now);
    if (stillGuessing(next).length === 0) return endTurn(next, "allGuessed", now);
  }
  return next;
}

/** Final places, best first. Ties share a place. */
export function standings(state: GameState) {
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  return sorted.map((p) => ({
    ...p,
    place: sorted.findIndex((q) => q.score === p.score) + 1,
  }));
}

// ---- what each player may see ------------------------------------------------

export interface TurnView {
  round: number;
  drawerId: string;
  /** The word, for the drawer, for players who guessed it, and for all once the turn is over. */
  word: string | null;
  /** Other answers we accept, shown with the word. */
  also: string[];
  /** Blanks with any hint letters, for everyone. */
  mask: string;
  startedAt: number;
  endsAt: number;
  guessed: Guessed[];
  drawerPoints: number;
}

export interface GameView {
  phase: Phase;
  round: number;
  rounds: number;
  turnMs: number;
  players: Player[];
  turn: TurnView | null;
  endReason: TurnEndReason | null;
  nextAt: number | null;
  you: { isDrawer: boolean; hasGuessed: boolean } | null;
}

export function viewFor(state: GameState, viewerId: string | null, now: number): GameView {
  const t = state.turn;
  let turn: TurnView | null = null;
  let you: GameView["you"] = null;
  if (t) {
    const isDrawer = viewerId === t.drawerId;
    const hasGuessed = t.guessed.some((g) => g.playerId === viewerId);
    const seesWord = isDrawer || hasGuessed || state.phase !== "drawing";
    const revealed = t.hints.filter((h) => h.at <= now).map((h) => h.index);
    turn = {
      round: t.round,
      drawerId: t.drawerId,
      word: seesWord ? t.word.text : null,
      also: seesWord ? t.word.also.slice(0, 3) : [],
      mask: maskWord(
        t.word.text,
        state.phase === "drawing" ? revealed : letterIndices(t.word.text),
      ),
      startedAt: t.startedAt,
      endsAt: t.endsAt,
      guessed: t.guessed,
      drawerPoints: t.drawerPoints,
    };
    if (viewerId && state.players.some((p) => p.id === viewerId)) you = { isDrawer, hasGuessed };
  }
  return {
    phase: state.phase,
    round: state.round,
    rounds: state.rounds,
    turnMs: state.turnMs,
    players: state.players,
    turn,
    endReason: state.endReason,
    nextAt: state.nextAt,
    you,
  };
}
