/**
 * Carrom bots. A bot lines up "cut" shots (striker into a coin, coin into a
 * pocket) from several places on its base line, tries the most promising
 * ones with the real physics, and plays the best. Easier bots try fewer
 * shots and have a shakier hand.
 */
import {
  COIN_MASS,
  COIN_RADIUS,
  POCKETS,
  STRIKER_MASS,
  STRIKER_RADIUS,
  toLocalDir,
  type Vec,
} from "./board";
import {
  boardPoints,
  colourOfTeam,
  type GameState,
  playShot,
  QUEEN_ID,
  type Shot,
  sideOf,
  strikerPlace,
  teamOf,
} from "./game";
import { DISC_BOUNCE, FRICTION, MAX_SPEED } from "./physics";
import type { BotLevel } from "./rules";

export const BOT_NAMES = ["Kanchha", "Maili", "Dai", "Bahini", "Thulo Ba", "Sanu", "Didi", "Saila"];

interface Settings {
  /** Shots tried with the physics. */
  tries: number;
  /** Aim wobble (radians, roughly) and power wobble (fraction). */
  aimNoise: number;
  powerNoise: number;
}

const LEVELS: Record<BotLevel, Settings> = {
  easy: { tries: 5, aimNoise: 0.07, powerNoise: 0.22 },
  medium: { tries: 14, aimNoise: 0.035, powerNoise: 0.1 },
  hard: { tries: 36, aimNoise: 0.006, powerNoise: 0.03 },
};

const T_STEPS = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];

function norm(v: Vec): Vec {
  const l = Math.sqrt(v.x * v.x + v.y * v.y) || 1;
  return { x: v.x / l, y: v.y / l };
}

/** How good a shot's result is for the bot's side. */
function value(before: GameState, after: GameState, seat: number): number {
  const r = before.rules;
  const team = teamOf(r, seat);
  const rec = after.lastShot!;
  let v = 0;
  if (rec.foul) v -= 12;
  if (r.variant === "points") {
    v += (boardPoints(after)[team] - boardPoints(before)[team]) / 5;
  } else {
    const mine = colourOfTeam(team);
    const theirs = colourOfTeam(1 - team);
    const left = (g: GameState, k: string) => g.discs.filter((d) => d.on && d.kind === k).length;
    v += (left(before, mine) - left(after, mine)) * 5;
    v -= (left(before, theirs) - left(after, theirs)) * 3;
    if (
      after.queen.state !== "board" &&
      before.queen.state === "board" &&
      after.queen.owner === team
    )
      v += 6;
    if (after.queen.state === "covered" && before.queen.state === "pending") v += 4;
    if (after.phase !== "aim" && after.score[team] > before.score[team]) v += 20;
  }
  if (after.turn === seat && after.phase === "aim") v += 2;
  return v;
}

function jitter(shot: Shot, s: Settings, rng: () => number): Shot {
  const a = (rng() * 2 - 1) * s.aimNoise;
  // Small-angle turn without trig: add a bit of the perpendicular.
  const d = norm({ x: shot.dx - shot.dy * a, y: shot.dy + shot.dx * a });
  const p = Math.min(1, Math.max(0.05, shot.power * (1 + (rng() * 2 - 1) * s.powerNoise)));
  return { ...shot, dx: d.x, dy: d.y, power: p };
}

/** Rough striker power for a cut shot, from distances and the angle. */
function powerFor(strikerToGhost: number, coinToPocket: number, cos: number) {
  const transfer = ((1 + DISC_BOUNCE) * STRIKER_MASS) / (STRIKER_MASS + COIN_MASS);
  const coinSpeed = Math.sqrt(2 * FRICTION * (coinToPocket + 40));
  const atContact = coinSpeed / (transfer * Math.max(0.25, cos));
  const start = Math.sqrt(atContact * atContact + 2 * FRICTION * strikerToGhost);
  return Math.min(1, Math.max(0.12, (start * 1.15) / MAX_SPEED));
}

export function chooseShot(g: GameState, seat: number, level: BotLevel, rng: () => number): Shot {
  const s = LEVELS[level];
  const side = sideOf(g, seat);
  const forwardOk = (d: Vec) => !g.rules.forwardOnly || toLocalDir(d, side).y < -0.02;
  const freeTs = T_STEPS.filter((t) => !strikerPlace(g, seat, t).blocked);

  // The break: straight at the middle, hard.
  if (g.breakShot) {
    const t = strikerPlace(g, seat, 0.5).blocked ? (freeTs[0] ?? 0.5) : 0.5;
    const from = strikerPlace(g, seat, t);
    const d = norm({ x: 370 - from.x, y: 370 - from.y });
    return jitter({ t, dx: d.x, dy: d.y, power: 0.95 }, s, rng);
  }

  const r = g.rules;
  const team = teamOf(r, seat);
  const targets = g.discs.filter((d) => {
    if (!d.on) return false;
    if (r.variant === "points") return true;
    if (d.id === QUEEN_ID) {
      const own = g.credit.some((c, id) => c === team && id !== QUEEN_ID);
      return own || !r.queenAfterOwnCoin;
    }
    return d.kind === colourOfTeam(team);
  });

  type Cand = { shot: Shot; guess: number };
  const cands: Cand[] = [];
  for (const t of freeTs) {
    const from = strikerPlace(g, seat, t);
    for (const c of targets) {
      for (const p of POCKETS) {
        const toPocket = { x: p.x - c.x, y: p.y - c.y };
        const distCP = Math.sqrt(toPocket.x ** 2 + toPocket.y ** 2);
        const u = norm(toPocket);
        const ghost = {
          x: c.x - u.x * (COIN_RADIUS + STRIKER_RADIUS),
          y: c.y - u.y * (COIN_RADIUS + STRIKER_RADIUS),
        };
        const aim = { x: ghost.x - from.x, y: ghost.y - from.y };
        const distSG = Math.sqrt(aim.x ** 2 + aim.y ** 2);
        const dir = norm(aim);
        if (!forwardOk(dir)) continue;
        const cos = dir.x * u.x + dir.y * u.y;
        if (cos < 0.35) continue;
        // Anything sitting on the straight path to the ghost spot?
        const blocked = g.discs.some((o) => {
          if (!o.on || o.id === c.id) return false;
          const ox = o.x - from.x;
          const oy = o.y - from.y;
          const along = ox * dir.x + oy * dir.y;
          if (along <= 0 || along >= distSG) return false;
          const off = Math.abs(ox * dir.y - oy * dir.x);
          return off < COIN_RADIUS + STRIKER_RADIUS - 1;
        });
        const guess =
          cos * 3 - distCP / 300 - distSG / 500 - (blocked ? 4 : 0) + (c.id === QUEEN_ID ? 1 : 0);
        cands.push({
          shot: { t, dx: dir.x, dy: dir.y, power: powerFor(distSG, distCP, cos) },
          guess,
        });
      }
    }
  }
  cands.sort((a, b) => b.guess - a.guess);

  let best: Shot | null = null;
  let bestValue = -Infinity;
  for (const c of cands.slice(0, s.tries)) {
    try {
      const after = playShot(g, seat, c.shot).game;
      const v = value(g, after, seat) + c.guess * 0.1;
      if (v > bestValue) {
        bestValue = v;
        best = c.shot;
      }
    } catch {
      // illegal (shouldn't happen): skip
    }
  }
  if (!best) {
    // Nothing lines up: a firm shot at the nearest coin to break things up.
    const t = freeTs[Math.floor(rng() * freeTs.length)] ?? 0.5;
    const from = strikerPlace(g, seat, t);
    const near = [...g.discs]
      .filter((d) => d.on && forwardOk(norm({ x: d.x - from.x, y: d.y - from.y })))
      .sort(
        (a, b) =>
          (a.x - from.x) ** 2 + (a.y - from.y) ** 2 - ((b.x - from.x) ** 2 + (b.y - from.y) ** 2),
      )[0];
    const d = near ? norm({ x: near.x - from.x, y: near.y - from.y }) : toBoardForward(g, seat);
    best = { t, dx: d.x, dy: d.y, power: 0.6 };
  }
  const shaken = jitter(best, s, rng);
  return forwardOk({ x: shaken.dx, y: shaken.dy }) ? shaken : best;
}

function toBoardForward(g: GameState, seat: number): Vec {
  const side = sideOf(g, seat);
  // Forward for the bottom side is up; turn it to this side.
  const local = { x: 0, y: -1 };
  return side === 0
    ? local
    : side === 1
      ? { x: -1, y: 0 }
      : side === 2
        ? { x: 0, y: 1 }
        : { x: 1, y: 0 };
}
