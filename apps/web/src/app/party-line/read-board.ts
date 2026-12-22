/** Turns the state of a night into what the paper on the desk says. */

import {
  allMet,
  away,
  FACTS,
  type Fact,
  heardOn,
  hearing,
  LINES,
  type LineId,
  lampLit,
  NEEDS,
  type Need,
  NIGHTS,
  pairAt,
  type Shift,
  TOWN,
} from "@khelghar/party-line";

export interface Ticket {
  phase: "free" | "lone" | "asking" | "ringing" | "talking" | "done" | "joined";
  /** Written by hand: one line, or a line for each end. */
  slip: string[];
  /** What a tap does, or what's going on. */
  note: string;
  key: boolean;
  tap: "again" | "key" | "down" | null;
}

export interface Paper {
  day: string;
  clock: string;
  phase: Shift["phase"];
  strip: { pair: number | null; who: string; text: string } | null;
  tickets: Ticket[];
  hint: string | null;
  guide: { pair: number; end: 0 | 1; to: LineId } | null;
  guideKey: number | null;
  needs: { need: Need; text: string; short: string; met: boolean }[] | null;
  /** Seconds left on the last call. */
  left: number | null;
  /** What each hole looks like, for screen readers and keyboards. */
  jacks: Record<LineId, string>;
}

/** The same needs in a word, for narrow screens. */
const SHORT: Record<Need, string> = {
  pit: "Pithead",
  hands: "Hands",
  wheels: "Wheels",
  doctor: "Doctor",
  warm: "Warmth",
};

const label = (line: LineId) => TOWN[line].label;

/** The cord in your headset: whoever is speaking to you, or whoever you're listening to. */
export function ear(s: Shift, last: number | null): number | null {
  if (last !== null && s.pairs[last] && hearing(s.pairs[last])) return last;
  const open = s.pairs.findIndex(hearing);
  return open >= 0 ? open : null;
}

function ticket(s: Shift, i: number): Ticket {
  const p = s.pairs[i];
  const { key } = p;
  const [a, b] = p.ends;
  const both = [a, b].filter((x): x is LineId => !!x).map(label);
  if (s.party) {
    if (!both.length)
      return { phase: "free", slip: [], note: key ? "Key open" : "", key, tap: "key" };
    const { rung } = s.party;
    const silent = p.ends.find((l) => l && away(s.world, l, true) && (rung[l] ?? 0) > 3.6);
    return {
      phase: "joined",
      slip: both,
      note: silent ? `${label(silent)}: out` : key ? "On the line" : "Open the key",
      key,
      tap: "key",
    };
  }
  if (p.phase === "free") return { phase: "free", slip: [], note: "", key, tap: null };
  if (p.phase === "lone") return { phase: "lone", slip: both, note: "Put back", key, tap: "down" };
  if (p.phase === "asking" && p.ring)
    return {
      phase: "asking",
      slip: [p.ring.call.slip],
      note: p.ring.call.to ? "Say it again" : "Listening",
      key,
      tap: p.ring.call.to ? "again" : null,
    };
  if (p.phase === "ringing")
    return { phase: "ringing", slip: both, note: "Ringing", key, tap: null };
  if (p.phase === "talking" && p.kind === "word")
    return { phase: "talking", slip: ["You"], note: "Listening", key, tap: null };
  if (p.phase === "talking")
    return {
      phase: "talking",
      slip: both,
      note: key ? (p.guarded ? "They heard you" : "Listening") : "Listen in",
      key,
      tap: "key",
    };
  return { phase: "done", slip: ["Finished"], note: "Take it down", key, tap: "down" };
}

/** The clock over the door: eight in the evening until midnight. */
function clockOf(s: Shift) {
  const last = Math.max(60, ...NIGHTS[s.world.night - 1].calls.map((c) => c.at)) + 40;
  const minutes = 20 * 60 + Math.min(239, Math.floor((s.clock / last) * 225));
  return `${((Math.floor(minutes / 60) + 11) % 12) + 1}:${String(minutes % 60).padStart(2, "0")}`;
}

/** What to say to someone who has just sat down. */
function lesson(s: Shift): Pick<Paper, "hint" | "guide" | "guideKey"> {
  const none = { hint: null, guide: null, guideKey: null };
  const { night } = s.world;
  if (s.party) {
    if (!s.party.begun) {
      const at = pairAt(s, "pithead");
      if (at < 0)
        return {
          ...none,
          hint: "The pithead. Plug it in.",
          guide: { pair: 0, end: 0, to: "pithead" },
        };
      return s.pairs[at].key ? none : { ...none, hint: "Now open its key", guideKey: at };
    }
    if (allMet(s.party)) return { ...none, hint: "They're all on their way" };
    const shut = s.pairs.findIndex((p) => !p.key && p.ends.some(Boolean));
    if (shut >= 0) return { ...none, hint: "Open every key", guideKey: shut };
    return { ...none, hint: "Any plug, any hole. Who does he need?" };
  }
  if (s.phase === "quiet")
    return night >= 3
      ? { ...none, hint: "All quiet. Join two people who ought to talk, or go home." }
      : { ...none, hint: "All quiet." };

  if (night === 1 && s.world.calls === 0 && s.world.missed === 0) {
    const talking = s.pairs.findIndex((p) => p.phase === "talking");
    if (talking >= 0) return { ...none, hint: "Connected. Leave them to it." };
    const asking = s.pairs.findIndex((p) => p.phase === "asking");
    const lit = LINES.find((l) => lampLit(s, l));
    if (asking >= 0) {
      const p = s.pairs[asking];
      return {
        ...none,
        hint: "Take the cord's other plug to the store",
        guide: p.ring?.call.to
          ? { pair: asking, end: p.ends[0] ? 1 : 0, to: p.ring.call.to }
          : null,
      };
    }
    if (lit)
      return {
        ...none,
        hint: `A lamp's lit. Drag a plug up to ${label(lit)}.`,
        guide: { pair: 0, end: 0, to: lit },
      };
    return none;
  }
  if (night === 1 && s.world.calls === 1) {
    const done = s.pairs.findIndex((p) => p.phase === "done");
    if (done >= 0)
      return { ...none, hint: "They've hung up. Tap their ticket to take the cord down." };
  }
  for (const [i, p] of s.pairs.entries()) {
    const call = p.ring?.call;
    if (!call?.teach) continue;
    if (call.id === "oil") {
      if (p.phase === "talking" && !p.key) return { ...none, hint: call.teach, guideKey: i };
    } else if (p.phase === "talking") return { ...none, hint: call.teach };
  }
  const waiting = LINES.some((l) => lampLit(s, l));
  if (waiting && s.pairs.every((p) => p.phase !== "free"))
    return s.pairs.some((p) => p.phase === "done")
      ? { ...none, hint: "Out of cords. Take down a finished one." }
      : none;
  return none;
}

export function readBoard(s: Shift, listening: number | null): Paper {
  const { party } = s;
  let strip: Paper["strip"] = null;
  if (party?.now) {
    const { who, text } = party.now;
    const at = pairAt(s, who);
    strip = { pair: at >= 0 ? at : null, who: TOWN[who].name, text };
  } else if (listening !== null) {
    const line = heardOn(s, listening);
    if (line) strip = { pair: listening, who: TOWN[line.who].name, text: line.text };
  }
  const jacks = {} as Paper["jacks"];
  for (const l of LINES) {
    const at = pairAt(s, l);
    jacks[l] =
      at >= 0
        ? `${label(l)}, on cord ${at + 1}`
        : lampLit(s, l)
          ? `${label(l)}, lamp lit`
          : label(l);
  }
  return {
    day: NIGHTS[s.world.night - 1].day,
    clock: clockOf(s),
    phase: s.phase,
    strip,
    tickets: s.pairs.map((_, i) => ticket(s, i)),
    ...lesson(s),
    needs: party?.begun
      ? (Object.keys(NEEDS) as Need[])
          .filter((n) => n !== "pit")
          .map((need) => ({
            need,
            text: NEEDS[need],
            short: SHORT[need],
            met: party.met.includes(need),
          }))
      : null,
    left: party && !allMet(party) ? Math.ceil(party.left) : null,
    jacks,
  };
}

/** What's written on the back of a label. */
export function cardFor(s: Shift, line: LineId) {
  const facts = (Object.keys(FACTS) as Fact[])
    .filter((f) => FACTS[f].on === line && s.world.heard.includes(f))
    .map((f) => FACTS[f].text);
  return { name: TOWN[line].name, note: TOWN[line].note, facts };
}
