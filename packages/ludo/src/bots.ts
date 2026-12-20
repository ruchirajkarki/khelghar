/**
 * Ludo bots. Each one picks among the legal moves after a roll:
 *
 * - easy: mostly random, takes a capture or a token home about half the time.
 * - medium: scores each move (capture, home, out of the yard, into the home
 *   column, safe squares) and counts the rivals within one roll behind.
 * - hard: the same, but weighs danger by real odds (including a 6 and
 *   another roll), values what a capture costs the rival, and keeps blocks.
 *
 * They see only the board, which is public; the die is rolled before they choose.
 */
import {
  BASE,
  COLUMN_START,
  ENTRY,
  HOME,
  isSafeSquare,
  squareOf,
  startSquare,
  TRACK,
} from "./board";
import {
  applyMove,
  type BotLevel,
  type GameState,
  type Move,
  mayGoHome,
  progressOf,
  sameTeam,
} from "./rules";

/** How likely rivals are to land on this token next round (or a count of them, for medium). */
export function threatTo(state: GameState, owner: number, pos: number, weighted: boolean): number {
  const me = state.players[owner];
  const sq = squareOf(me.corner, pos);
  if (sq === null) return 0;
  if (state.rules.safeSquares && isSafeSquare(sq)) return 0;
  let threat = 0;
  state.players.forEach((p, pi) => {
    if (sameTeam(state, owner, pi)) return;
    const relSq = (sq - startSquare(p.corner) + TRACK) % TRACK;
    const goesHome = mayGoHome(state, pi);
    let fromYard = false;
    for (const t of p.tokens) {
      if (t === BASE) {
        if (relSq === 0) fromYard = true;
        continue;
      }
      if (t > ENTRY + 1) continue; // in the home column or home
      const d = (relSq - t + TRACK) % TRACK;
      if (d < 1) continue;
      // They turn off into their home column before getting here.
      if (goesHome && t <= ENTRY && t + d > ENTRY) continue;
      if (d <= 6) threat += weighted ? 1 / 6 : 1;
      else if (weighted && d <= 12 && state.rules.sixAgain) threat += 1 / 36;
    }
    if (fromYard) threat += weighted ? (state.rules.enterOn === "six" ? 1 / 6 : 1 / 3) : 1;
  });
  return threat;
}

function scoreMove(state: GameState, m: Move, hard: boolean): number {
  const after = applyMove(state, m.token);
  const r = state.rules;
  const owner = m.owner;
  let score = 0;
  for (const c of m.captures) {
    score += 60;
    if (hard) score += progressOf(state.players[c.player].tokens[c.token]) * 0.8;
  }
  if (m.home) score += 45;
  if (m.entered) score += hard ? 34 : 30;
  if (m.from < COLUMN_START && m.to >= COLUMN_START && m.to !== HOME) score += 24;
  if (after.phase === "finished" && after.winners.includes(owner)) score += 1000;

  const sqTo = squareOf(state.players[owner].corner, m.to);
  if (sqTo !== null && r.safeSquares && isSafeSquare(sqTo)) score += hard ? 14 : 12;

  const before = threatTo(state, owner, m.from, hard);
  const later = threatTo(after, owner, m.to, hard);
  const risk = hard ? progressOf(m.to) * 0.6 + 12 : 22;
  score += before * (hard ? progressOf(m.from) * 0.6 + 12 : 18);
  score -= later * risk;

  // Plain progress: prefer moving further along.
  score += (progressOf(m.to) - progressOf(m.from)) * 0.5;

  if (r.blocks && sqTo !== null) {
    const mine = state.players[owner].tokens.filter(
      (t) => squareOf(state.players[owner].corner, t) === sqTo,
    ).length;
    if (mine >= 1) score += hard ? 14 : 8;
    const left = state.players[owner].tokens.filter((t) => t === m.from).length;
    if (m.from !== BASE && left === 2) score -= hard ? 10 : 6;
  }

  if (hard) {
    // Other tokens left standing in danger after this move.
    const others = after.players[owner].tokens
      .map((t, i) => ({ t, i }))
      .filter(({ i }) => i !== m.token);
    for (const { t } of others) score -= threatTo(after, owner, t, true) * (progressOf(t) * 0.25);
  }
  return score;
}

/** The token a bot moves this turn. Call only in phase "move". */
export function chooseMove(state: GameState, level: BotLevel, rng: () => number): number {
  const legal = state.legal;
  if (legal.length === 0) throw new Error("No legal moves.");
  if (legal.length === 1) return legal[0].token;
  if (level === "easy") {
    const good = legal.filter((m) => m.captures.length > 0 || m.home);
    if (good.length && rng() < 0.5) return good[Math.floor(rng() * good.length)].token;
    return legal[Math.floor(rng() * legal.length)].token;
  }
  const hard = level === "hard";
  let best = legal[0];
  let bestScore = -Infinity;
  for (const m of legal) {
    // A touch of noise so medium bots don't all play the same.
    const s = scoreMove(state, m, hard) + (hard ? 0 : rng() * 4);
    if (s > bestScore) {
      bestScore = s;
      best = m;
    }
  }
  return best.token;
}
