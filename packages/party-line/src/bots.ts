/**
 * People to play whole winters in the tests. They see what a player sees:
 * lamps, what is said to them, and lines they have opened. They never read a
 * call's answer.
 */

import {
  act,
  away,
  heardOn,
  hearing,
  lampLit,
  type Pace,
  type Pair,
  pairAt,
  type Shift,
  speaking,
  startShift,
  tick,
} from "./shift";
import { type Fact, LINES, type LineId, TOWN } from "./town";
import { LAST_NIGHT, newWorld, type World } from "./world";

/** The label on the board that these words name, if any. */
export function named(text: string): LineId | null {
  const words = text.toLowerCase();
  let best: LineId | null = null;
  let at = -1;
  for (const line of LINES) {
    const label = TOWN[line].label.toLowerCase().replace(/[s']+$/, "");
    const i = words.indexOf(label);
    // "Stag Hotel" before "hotel", "mine office" before "mine".
    if (i >= 0 && (best === null || label.length > at)) {
      best = line;
      at = label.length;
    }
  }
  return best;
}

export interface Bot {
  /** Seconds between one hand movement and the next. */
  hands: number;
  /** Leave this lamp or caller alone. */
  ignore?: (s: Shift, from: LineId, ask: string) => boolean;
  /** Put a caller through to somebody else on purpose. */
  divert?: (s: Shift, from: LineId, ask: string) => LineId | null;
  /** Lines to join, when there's a cord to spare. */
  join?: (s: Shift) => [LineId, LineId] | null;
  /** Open the key on this pair. `careful` waits until somebody is talking. */
  listen?: "never" | "careful" | "clumsy";
  /** Which conversations are worth it. All of them, unless told. */
  eavesdrop?: (from: LineId | null, to: LineId | null) => boolean;
  /** Let the other lamps wait while a key is open. */
  rapt?: boolean;
  /** Who to ring on the last night, in order. */
  party?: LineId[];
}

/** Play one night to its end. Throws if it never ends. */
export function playNight(world: World, bot: Bot, pace: Pace = "normal"): Shift {
  const s = startShift(world, pace);
  const dt = 0.1;
  let ready = 0;
  const gone = new Set<LineId>();
  while (s.phase !== "over") {
    if (s.t > 1500) throw new Error(`Night ${world.night} never ends (${s.phase})`);
    tick(s, dt);
    ready -= dt;
    if (ready <= 0 && move(s, bot, gone)) ready = bot.hands;
  }
  return s;
}

const free = (p: Pair) => p.phase === "free" || p.phase === "done";

function move(s: Shift, bot: Bot, gone: Set<LineId>): boolean {
  if (s.phase === "party") return moveParty(s, bot, gone);
  // Finish what's in hand: somebody on your ear, waiting to be connected.
  for (const [i, p] of s.pairs.entries()) {
    if (p.phase !== "asking" || !p.ring) continue;
    const said = heardOn(s, i)?.text ?? "";
    // Let them finish the sentence.
    if (speaking(s, i)) continue;
    const from = p.ring.call.from;
    if (bot.ignore?.(s, from, said)) continue;
    const to = bot.divert?.(s, from, said) ?? named(said);
    if (!to || to === from) {
      if (!p.plain) return act(s, { type: "again", pair: i });
      continue;
    }
    const end = p.ends[0] === from ? 1 : 0;
    if (act(s, { type: "plug", pair: i, end, line: to })) return true;
  }
  // Take down finished calls.
  const over = s.pairs.findIndex((p) => p.phase === "done");
  if (over >= 0) return act(s, { type: "pull", pair: over, end: s.pairs[over].ends[0] ? 0 : 1 });
  const spare = s.pairs.findIndex(free);
  if (spare >= 0 && !(bot.rapt && s.pairs.some((p) => p.key))) {
    const lit = LINES.filter((l) => lampLit(s, l) && !bot.ignore?.(s, l, ""));
    if (lit.length) return act(s, { type: "plug", pair: spare, end: 0, line: lit[0] });
  }
  if (bot.listen && bot.listen !== "never") {
    const i = s.pairs.findIndex(
      (p, n) =>
        p.phase === "talking" &&
        p.kind !== "word" &&
        !p.key &&
        !p.guarded &&
        !hearing(p) &&
        (bot.eavesdrop?.(...p.ends) ?? true) &&
        (bot.listen === "clumsy" ? !speaking(s, n) : speaking(s, n)),
    );
    if (i >= 0 && !s.pairs.some((p) => p.key)) return act(s, { type: "key", pair: i });
  }
  const pair = bot.join?.(s);
  if (pair && spare >= 0 && pair.every((l) => pairAt(s, l) < 0 && !lampLit(s, l))) {
    act(s, { type: "plug", pair: spare, end: 0, line: pair[0] });
    return act(s, { type: "plug", pair: spare, end: 1, line: pair[1] });
  }
  return false;
}

function moveParty(s: Shift, bot: Bot, gone: Set<LineId>): boolean {
  const party = s.party;
  if (!party) return false;
  const shut = s.pairs.findIndex((p) => !p.key && p.ends.some(Boolean));
  if (shut >= 0) return act(s, { type: "key", pair: shut });
  const rest = [...(bot.party ?? [])];
  const want = party.begun ? rest : rest.filter((l) => l === "pithead");
  // Nobody there: take that plug out again.
  for (const [i, p] of s.pairs.entries())
    for (const end of [0, 1] as const) {
      const line = p.ends[end];
      if (line && away(s.world, line, true) && (party.rung[line] ?? 0) > 4) {
        gone.add(line);
        return act(s, { type: "pull", pair: i, end });
      }
    }
  for (const line of want) {
    if (gone.has(line) || party.spoke.includes(line) || pairAt(s, line) >= 0) continue;
    for (const [i, p] of s.pairs.entries())
      for (const end of [0, 1] as const)
        if (!p.ends[end]) return act(s, { type: "plug", pair: i, end, line });
  }
  return false;
}

/** Play from Monday to Sunday. */
export function playWinter(bot: Bot, seed = 1, pace: Pace = "normal"): World {
  let w = newWorld(seed);
  while (w.night <= LAST_NIGHT) w = playNight(w, bot, pace).world;
  return w;
}

export const knows = (s: Shift, fact: Fact) => s.world.heard.includes(fact);
