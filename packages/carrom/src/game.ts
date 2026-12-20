/**
 * Carrom game state and rules, as pure functions: rack the board, check a
 * shot, play it (with the deterministic physics) and work out what it
 * means: coins scored, the queen, fouls, whose turn, board and match end.
 */
import {
  BOARD,
  CENTER,
  COIN_RADIUS,
  type Side,
  STRIKER_RADIUS,
  sideOfSeat,
  strikerSpot,
  toLocalDir,
} from "./board";
import { type Disc, type DiscKind, MAX_SPEED, simulate } from "./physics";
import type { CarromRules } from "./rules";

export class RuleError extends Error {}

export type CoinKind = Exclude<DiscKind, "striker">;
export const STRIKER_ID = 0;
export const QUEEN_ID = 1;
export const COINS_PER_COLOUR = 9;

export interface Player {
  id: string;
  name: string;
  isBot: boolean;
}

/** A shot as a player sends it. */
export interface Shot {
  /** Striker place along your base line, 0 (your left) to 1 (your right). */
  t: number;
  /** Direction on the board (any length; it is normalised). */
  dx: number;
  dy: number;
  /** 0..1 of the hardest shot. */
  power: number;
}

export type QueenState =
  | { state: "board" }
  /** Pocketed; the owner must cover it with their next shot. */
  | { state: "pending"; owner: number }
  | { state: "covered"; owner: number };

export interface ShotRecord {
  /** Counts shots in this match; the browser uses it to know a new shot arrived. */
  n: number;
  seat: number;
  shot: Shot;
  /** The discs as they were when the striker left, striker moving: replay from here. */
  start: Disc[];
  /** What happened, in plain words. */
  notes: string[];
  foul: boolean;
  pocketed: number[];
  /** Physics steps the shot took (STEP_HZ per second): how long to animate it. */
  steps: number;
}

export interface BoardResult {
  /** classic: winning side (0 whites, 1 blacks); points: winning seats. */
  winners: number[];
  /** Points this board added to the match score, per side (classic) or seat (points). */
  points: number[];
  notes: string[];
}

export interface GameState {
  rules: CarromRules;
  players: Player[];
  /** Coins (ids 1..19, 1 is the queen). The striker is not on the board between shots. */
  discs: Disc[];
  turn: number;
  /** Board number, from 1. */
  board: number;
  breaker: number;
  phase: "aim" | "boardOver" | "finished";
  /** Classic: per side (0 whites, 1 blacks). Points: per seat, this board. */
  score: number[];
  /** Coins owed after a foul, per side (classic) or seat (points). */
  owed: number[];
  queen: QueenState;
  /** Who each pocketed coin counts for, by disc id (side in classic, seat in points). */
  credit: (number | null)[];
  /** Order coins were pocketed, so a penalty returns the latest. */
  creditOrder: number[];
  shots: number;
  lastShot: ShotRecord | null;
  boardResult: BoardResult | null;
  /** True for the first shot of a board (the break). */
  breakShot: boolean;
}

// ---- who is who ----------------------------------------------------------

/** Classic: side 0 plays white, side 1 black; partners share a side. Points: every seat is its own. */
export function teamOf(rules: CarromRules, seat: number): number {
  if (rules.variant === "points") return seat;
  return seat % 2;
}

export function teamCount(rules: CarromRules) {
  return rules.variant === "points" ? rules.seats : 2;
}

export function colourOfTeam(team: number): CoinKind {
  return team === 0 ? "white" : "black";
}

export function sideOf(state: GameState, seat: number): Side {
  return sideOfSeat(seat, state.rules.seats);
}

// ---- the rack --------------------------------------------------------------

const GAP = 2 * COIN_RADIUS + 0.4;
const H = (GAP * Math.sqrt(3)) / 2;

/** Inner ring then outer ring, each in turning order, so colours alternate. */
const INNER: [number, number][] = [
  [GAP, 0],
  [GAP / 2, -H],
  [-GAP / 2, -H],
  [-GAP, 0],
  [-GAP / 2, H],
  [GAP / 2, H],
];
const OUTER: [number, number][] = [
  [2 * GAP, 0],
  [1.5 * GAP, -H],
  [GAP, -2 * H],
  [0, -2 * H],
  [-GAP, -2 * H],
  [-1.5 * GAP, -H],
  [-2 * GAP, 0],
  [-1.5 * GAP, H],
  [-GAP, 2 * H],
  [0, 2 * H],
  [GAP, 2 * H],
  [1.5 * GAP, H],
];

export function rack(): Disc[] {
  const discs: Disc[] = [
    { id: QUEEN_ID, kind: "queen", x: CENTER, y: CENTER, vx: 0, vy: 0, on: true },
  ];
  let id = 2;
  INNER.forEach(([x, y], i) =>
    discs.push({
      id: id++,
      kind: i % 2 === 0 ? "white" : "black",
      x: CENTER + x,
      y: CENTER + y,
      vx: 0,
      vy: 0,
      on: true,
    }),
  );
  OUTER.forEach(([x, y], i) =>
    discs.push({
      id: id++,
      kind: i % 2 === 0 ? "black" : "white",
      x: CENTER + x,
      y: CENTER + y,
      vx: 0,
      vy: 0,
      on: true,
    }),
  );
  return discs;
}

// ---- setting up ------------------------------------------------------------

export function createGame(players: Player[], rules: CarromRules): GameState {
  if (players.length !== rules.seats) throw new RuleError(`Carrom needs ${rules.seats} players.`);
  const teams = teamCount(rules);
  return {
    rules,
    players,
    discs: rack(),
    turn: 0,
    board: 1,
    breaker: 0,
    phase: "aim",
    score: Array(teams).fill(0),
    owed: Array(teams).fill(0),
    queen: { state: "board" },
    credit: Array(20).fill(null),
    creditOrder: [],
    shots: 0,
    lastShot: null,
    boardResult: null,
    breakShot: true,
  };
}

/** After a board ends (classic, not yet won): rack again, next seat breaks. */
export function nextBoard(g: GameState): GameState {
  if (g.phase !== "boardOver") throw new RuleError("The board isn't over.");
  const breaker = (g.breaker + 1) % g.rules.seats;
  return {
    ...g,
    discs: rack(),
    turn: breaker,
    breaker,
    board: g.board + 1,
    phase: "aim",
    owed: g.owed.map(() => 0),
    queen: { state: "board" },
    credit: Array(20).fill(null),
    creditOrder: [],
    lastShot: g.lastShot,
    boardResult: null,
    breakShot: true,
  };
}

// ---- checking a shot -------------------------------------------------------

/** Where the striker would sit for this seat, and whether a coin is in the way. */
export function strikerPlace(g: GameState, seat: number, t: number) {
  const spot = strikerSpot(sideOf(g, seat), t);
  const min = STRIKER_RADIUS + COIN_RADIUS;
  const blocked = g.discs.some(
    (d) => d.on && (d.x - spot.x) ** 2 + (d.y - spot.y) ** 2 < min * min,
  );
  return { ...spot, blocked };
}

/** Nearest free place along the base line to t, or null if the whole line is covered. */
export function nearestFreeT(g: GameState, seat: number, t: number): number | null {
  for (let k = 0; k <= 200; k++) {
    for (const s of k === 0 ? [0] : [k, -k]) {
      const tt = t + s * 0.005;
      if (tt < 0 || tt > 1) continue;
      if (!strikerPlace(g, seat, tt).blocked) return tt;
    }
  }
  return null;
}

export function checkShot(g: GameState, seat: number, shot: Shot): Shot {
  if (g.phase !== "aim") throw new RuleError("Wait for the next board.");
  if (seat !== g.turn) throw new RuleError("It's not your turn.");
  const t = Number(shot?.t);
  const dx = Number(shot?.dx);
  const dy = Number(shot?.dy);
  const power = Number(shot?.power);
  if (![t, dx, dy, power].every(Number.isFinite))
    throw new RuleError("That shot didn't make sense.");
  if (t < 0 || t > 1) throw new RuleError("Put the striker on your base line.");
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < 1e-6) throw new RuleError("Pick a direction.");
  if (power <= 0 || power > 1) throw new RuleError("Pull back to shoot.");
  if (strikerPlace(g, seat, t).blocked)
    throw new RuleError("The striker can't sit on a coin. Slide it along.");
  const dir = { x: dx / len, y: dy / len };
  if (g.rules.forwardOnly && toLocalDir(dir, sideOf(g, seat)).y >= 0) {
    throw new RuleError("Shoot forward, away from your own edge.");
  }
  return { t, dx: dir.x, dy: dir.y, power };
}

// ---- playing a shot --------------------------------------------------------

/** Find a free spot as near the centre as possible for a returned coin. */
function placeNearCentre(discs: Disc[], d: Disc) {
  const free = (x: number, y: number) =>
    x > COIN_RADIUS + 30 &&
    x < BOARD - COIN_RADIUS - 30 &&
    y > COIN_RADIUS + 30 &&
    y < BOARD - COIN_RADIUS - 30 &&
    discs.every(
      (o) => o === d || !o.on || (o.x - x) ** 2 + (o.y - y) ** 2 >= (2 * COIN_RADIUS + 0.2) ** 2,
    );
  for (const [x, y] of CENTRE_SPOTS) {
    if (free(CENTER + x, CENTER + y)) {
      d.x = CENTER + x;
      d.y = CENTER + y;
      d.vx = 0;
      d.vy = 0;
      d.on = true;
      return;
    }
  }
  // Board jammed (shouldn't happen): drop it on the centre anyway.
  Object.assign(d, { x: CENTER, y: CENTER, vx: 0, vy: 0, on: true });
}

/** Spots on a fine lattice around the centre, nearest first. */
const CENTRE_SPOTS: [number, number][] = (() => {
  const out: [number, number, number][] = [];
  const step = 4;
  for (let i = -60; i <= 60; i++) {
    for (let j = -60; j <= 60; j++) {
      const x = i * step;
      const y = j * step;
      out.push([x, y, x * x + y * y]);
    }
  }
  out.sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
  return out.map(([x, y]) => [x, y]);
})();

export interface ShotOutcome {
  game: GameState;
  record: ShotRecord;
}

/** Play a shot: physics, then the rules. Throws RuleError for an illegal shot. */
export function playShot(g0: GameState, seat: number, rawShot: Shot): ShotOutcome {
  const shot = checkShot(g0, seat, rawShot);
  const spot = strikerPlace(g0, seat, shot.t);
  const speed = shot.power * MAX_SPEED;
  const start: Disc[] = [
    {
      id: STRIKER_ID,
      kind: "striker",
      x: spot.x,
      y: spot.y,
      vx: shot.dx * speed,
      vy: shot.dy * speed,
      on: true,
    },
    ...g0.discs.map((d) => ({ ...d })),
  ];
  const sim = simulate(start);
  const discs = sim.discs.filter((d) => d.kind !== "striker");
  const strikerIn = sim.pocketed.includes(STRIKER_ID);
  const coinsIn = sim.pocketed.filter((id) => id !== STRIKER_ID);
  const result = resolve(g0, seat, discs, coinsIn, strikerIn);
  const record: ShotRecord = {
    n: g0.shots + 1,
    seat,
    shot,
    start,
    notes: result.notes,
    foul: result.foul,
    pocketed: sim.pocketed,
    steps: sim.steps,
  };
  return {
    game: { ...result.game, shots: g0.shots + 1, lastShot: record, breakShot: false },
    record,
  };
}

/** A turn that ran out of time: the shot is lost, nothing else changes (a pending queen goes back). */
export function skipTurn(g: GameState, seat: number): GameState {
  if (g.phase !== "aim" || g.turn !== seat) return g;
  const discs = g.discs.map((d) => ({ ...d }));
  let queen = g.queen;
  const credit = [...g.credit];
  let creditOrder = [...g.creditOrder];
  if (queen.state === "pending" && queen.owner === teamOf(g.rules, seat)) {
    placeNearCentre(discs, discs.find((d) => d.id === QUEEN_ID)!);
    credit[QUEEN_ID] = null;
    creditOrder = creditOrder.filter((id) => id !== QUEEN_ID);
    queen = { state: "board" };
  }
  return {
    ...g,
    discs,
    queen,
    credit,
    creditOrder,
    turn: (seat + 1) % g.rules.seats,
    breakShot: false,
  };
}

function resolve(
  g: GameState,
  seat: number,
  discs: Disc[],
  coinsIn: number[],
  strikerIn: boolean,
): { game: GameState; notes: string[]; foul: boolean } {
  const r = g.rules;
  const classic = r.variant === "classic";
  const team = teamOf(r, seat);
  const name = g.players[seat].name;
  const notes: string[] = [];
  const credit = [...g.credit];
  let creditOrder = [...g.creditOrder];
  const owed = [...g.owed];
  let queen: QueenState = g.queen;
  let foul = false;
  let penalty = 0;
  const byId = (id: number) => discs.find((d) => d.id === id)!;
  const kindOf = (id: number) => byId(id).kind as CoinKind;
  /** Who a pocketed coin counts for. */
  const ownerOf = (id: number) => (classic ? (kindOf(id) === "white" ? 0 : 1) : team);
  const isMine = (id: number) =>
    classic ? kindOf(id) === colourOfTeam(team) : kindOf(id) !== "queen";

  const returnCoin = (id: number) => {
    placeNearCentre(discs, byId(id));
    credit[id] = null;
    creditOrder = creditOrder.filter((c) => c !== id);
  };
  const giveBack = (t: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const latest = [...creditOrder].reverse().find((id) => credit[id] === t && id !== QUEEN_ID);
      if (latest !== undefined) returnCoin(latest);
      else owed[t]++;
    }
  };

  // Count every coin that dropped.
  for (const id of coinsIn) {
    if (id === QUEEN_ID) continue;
    credit[id] = ownerOf(id);
    creditOrder.push(id);
  }
  const mineIn = coinsIn.filter((id) => id !== QUEEN_ID && isMine(id));
  const othersIn = coinsIn.filter((id) => id !== QUEEN_ID && !isMine(id));
  const queenIn = coinsIn.includes(QUEEN_ID);
  let keepTurn = false;

  if (strikerIn) {
    foul = true;
    penalty += r.foulPenalty;
    notes.push(`Foul: the striker went in.${r.foulPenalty ? "" : " The turn passes."}`);
    for (const id of mineIn) returnCoin(id);
    if (mineIn.length)
      notes.push(
        `${mineIn.length === 1 ? "That coin goes" : "Those coins go"} back to the centre.`,
      );
    if (queenIn) {
      returnCoin(QUEEN_ID);
      notes.push("The queen goes back too.");
    }
    if (queen.state === "pending" && queen.owner === team) {
      returnCoin(QUEEN_ID);
      queen = { state: "board" };
      notes.push("The queen wasn't covered, so it goes back.");
    }
  } else {
    // Covering a queen pocketed on the last shot.
    if (queen.state === "pending" && queen.owner === team) {
      if (mineIn.length > 0 || (!classic && othersIn.length > 0)) {
        queen = { state: "covered", owner: team };
        credit[QUEEN_ID] = team;
        notes.push(`${name} covered the queen!`);
      } else {
        returnCoin(QUEEN_ID);
        queen = { state: "board" };
        notes.push("The queen wasn't covered, so it goes back to the centre.");
      }
    }
    if (queenIn) {
      const ownBefore = creditOrder.filter(
        (id) => credit[id] === team && !coinsIn.includes(id),
      ).length;
      const coveredNow = mineIn.length > 0 || (!classic && othersIn.length > 0);
      const coinsLeft = discs.some((d) => d.on && d.id !== QUEEN_ID);
      if (classic && r.queenAfterOwnCoin && ownBefore + mineIn.length === 0) {
        returnCoin(QUEEN_ID);
        notes.push("Too soon for the queen: pocket one of your own coins first. It goes back.");
      } else if (!r.queenCover || coveredNow || !coinsLeft) {
        queen = { state: "covered", owner: team };
        credit[QUEEN_ID] = team;
        creditOrder.push(QUEEN_ID);
        notes.push(
          r.queenCover && coveredNow
            ? `${name} pocketed and covered the queen!`
            : `${name} pocketed the queen!`,
        );
        keepTurn = true;
      } else {
        queen = { state: "pending", owner: team };
        credit[QUEEN_ID] = team;
        creditOrder.push(QUEEN_ID);
        notes.push(`${name} pocketed the queen. Cover it with the next shot!`);
        keepTurn = true;
      }
    }
    if (mineIn.length) {
      keepTurn = true;
      notes.push(
        `${name} pocketed ${mineIn.length} ${classic ? colourOfTeam(team) : "coin"}${mineIn.length > 1 ? "s" : ""}.`,
      );
    }
    if (classic && othersIn.length) {
      notes.push(
        `${othersIn.length} ${colourOfTeam(1 - team)}${othersIn.length > 1 ? "s" : ""} went in for the other side.`,
      );
    }
  }

  // Classic: the queen must be off the board before anyone's last coin.
  if (classic && queen.state !== "covered") {
    for (const side of [team, 1 - team]) {
      const left = discs.filter((d) => d.on && d.kind === colourOfTeam(side)).length;
      if (left > 0) continue;
      const lastIn = [...coinsIn].reverse().find((id) => kindOf(id) === colourOfTeam(side));
      if (lastIn === undefined) continue;
      returnCoin(lastIn);
      foul = true;
      penalty += Math.max(1, r.foulPenalty);
      keepTurn = false;
      notes.push(
        side === team
          ? "Foul: the last coin went in before the queen was covered. It comes back."
          : "Foul: you pocketed the other side's last coin. It comes back.",
      );
    }
  }
  // Classic: sinking the other side's last coin always counts as a foul.
  if (classic && !foul) {
    const theirsLeft = discs.filter((d) => d.on && d.kind === colourOfTeam(1 - team)).length;
    const mineLeft = discs.filter((d) => d.on && d.kind === colourOfTeam(team)).length;
    const lastTheirs = [...coinsIn].reverse().find((id) => kindOf(id) === colourOfTeam(1 - team));
    if (theirsLeft === 0 && mineLeft > 0 && lastTheirs !== undefined) {
      returnCoin(lastTheirs);
      foul = true;
      penalty += Math.max(1, r.foulPenalty);
      keepTurn = false;
      notes.push("Foul: you pocketed the other side's last coin. It comes back.");
    }
  }

  if (penalty > 0) {
    giveBack(team, penalty);
    notes.push(`${name} gives back ${penalty} coin${penalty > 1 ? "s" : ""}.`);
  }
  // Pay coins owed from an earlier foul.
  if (!foul && owed[team] > 0) {
    let paid = 0;
    while (owed[team] > 0) {
      const latest = [...creditOrder]
        .reverse()
        .find((id) => credit[id] === team && id !== QUEEN_ID);
      if (latest === undefined) break;
      // Never pay with the very last coin of a side in classic: that would never end.
      returnCoin(latest);
      owed[team]--;
      paid++;
    }
    if (paid) notes.push(`${name} paid back ${paid} owed coin${paid > 1 ? "s" : ""}.`);
  }
  if (foul) keepTurn = false;

  let game: GameState = {
    ...g,
    discs,
    credit,
    creditOrder,
    owed,
    queen,
    turn: keepTurn ? seat : (seat + 1) % r.seats,
  };
  if (!keepTurn && !foul && notes.length === 0) notes.push("Nothing went in.");
  game = checkBoardEnd(game, notes);
  return { game, notes, foul };
}

// ---- board and match end ---------------------------------------------------

export function coinsLeft(g: GameState, kind?: CoinKind) {
  return g.discs.filter((d) => d.on && (kind ? d.kind === kind : true)).length;
}

/** Points so far this board (points variant), per seat. */
export function boardPoints(g: GameState): number[] {
  const r = g.rules;
  const pts = Array(r.seats).fill(0);
  g.credit.forEach((owner, id) => {
    if (owner === null || id === STRIKER_ID) return;
    if (id === QUEEN_ID && g.queen.state !== "covered") return;
    const kind = g.discs.find((d) => d.id === id)?.kind;
    pts[owner] +=
      kind === "queen" ? r.queenPoints : kind === "white" ? r.whitePoints : r.blackPoints;
  });
  return pts;
}

function checkBoardEnd(g: GameState, notes: string[]): GameState {
  const r = g.rules;
  if (r.variant === "points") {
    if (coinsLeft(g) > 0) return g;
    const pts = boardPoints(g);
    const best = Math.max(...pts);
    const winners = pts.flatMap((p, i) => (p === best ? [i] : []));
    notes.push(
      `Board clear! ${winners.map((w) => g.players[w].name).join(" and ")} ${winners.length > 1 ? "share the win" : "wins"}.`,
    );
    return {
      ...g,
      score: pts,
      phase: "finished",
      boardResult: { winners, points: pts, notes: [`Most points: ${best}.`] },
    };
  }
  const left = [coinsLeft(g, "white"), coinsLeft(g, "black")];
  const done = left.findIndex((n) => n === 0);
  if (done < 0) return g;
  const winner = done;
  const loser = 1 - winner;
  const bonus = g.queen.state === "covered" && g.queen.owner === winner ? r.queenBonus : 0;
  const pts = left[loser] + bonus;
  const points = [0, 0];
  points[winner] = pts;
  const score = g.score.map((s, i) => s + points[i]);
  const sideName = winner === 0 ? "Whites" : "Blacks";
  const why = [`${left[loser]} coin${left[loser] === 1 ? "" : "s"} left on the board`];
  if (bonus) why.push(`queen ${bonus}`);
  notes.push(`${sideName} clear the board: +${pts} (${why.join(", ")}).`);
  const matchOver = r.pointsToWin === 0 || score[winner] >= r.pointsToWin;
  return {
    ...g,
    score,
    phase: matchOver ? "finished" : "boardOver",
    boardResult: { winners: [winner], points, notes: why },
  };
}

/** Who won the match: sides (classic) or seats (points). */
export function matchWinners(g: GameState): number[] {
  if (g.phase !== "finished") return [];
  if (g.rules.variant === "points") return g.boardResult?.winners ?? [];
  const best = Math.max(...g.score);
  return g.score.flatMap((s, i) => (s === best ? [i] : []));
}

/** Seats on a side (classic) or the seat itself (points). */
export function seatsOfTeam(rules: CarromRules, team: number): number[] {
  if (rules.variant === "points") return [team];
  return Array.from({ length: rules.seats }, (_, s) => s).filter((s) => s % 2 === team);
}
