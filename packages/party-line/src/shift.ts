/**
 * One night at the switchboard, in seconds. `tick` moves time on, `act` is
 * everything the operator can do with their hands. Nothing here is random: the
 * same hands at the same moments always make the same night.
 */

import {
  type Call,
  FILLERS,
  factOf,
  JOINS,
  MISSING,
  NEEDS,
  type Need,
  NIGHTS,
  PARTY,
  type Talk,
} from "./script";
import { type Fact, LINES, type LineId, TOWN } from "./town";
import { copyWorld, type Flag, LAST_NIGHT, type World } from "./world";

export type Pace = "normal" | "relaxed";
/** Relaxed: people talk slower, wait far longer, and don't all ring at once. */
const PACES = {
  normal: { talk: 1, wait: 1, spread: 1, queue: 4, party: 120 },
  relaxed: { talk: 1.35, wait: 3, spread: 1.15, queue: 2, party: 260 },
};

/** How long someone waits with their lamp lit, then for you to connect them. */
export const WAIT = 28;
/** The breath between two lines. Open the key in it and they hear the click. */
export const BREATH = 1;
const RING = 1.7;
const NO_ANSWER = 3.6;
/** How long a caller waits before saying it again more plainly. */
const AGAIN = 8;
/** The quiet after the last call, for joining people who ought to talk. */
const QUIET = 45;
export const MAX_CORDS = 4;

export const speakTime = (text: string) => 0.8 + text.replace(/\s+/g, " ").length * 0.045;

export interface Line {
  who: LineId;
  text: string;
  fact: Fact | null;
}

/** Somebody trying to get through. */
export interface Ring {
  call: Call;
  waited: number;
  limit: number;
  /** Wrong numbers and cut-offs so far. */
  tries: number;
  /** They've been kept waiting, and will say so. */
  late: boolean;
  /** Seconds until the lamp lights (again). */
  delay: number;
}

export type Phase = "free" | "lone" | "asking" | "ringing" | "talking" | "done";
type Kind = "call" | "join" | "muddle" | "word";

export interface Pair {
  ends: [LineId | null, LineId | null];
  key: boolean;
  phase: Phase;
  ring: Ring | null;
  kind: Kind;
  lines: Line[];
  sets: Flag[];
  /** Which line is being said, and how far into it we are. */
  i: number;
  t: number;
  /** Asked again, in plainer words. */
  plain: boolean;
  /** They heard a click and are minding what they say. */
  guarded: boolean;
}

export interface Party {
  /** Seconds left. Stops once everyone who's needed is on the line. */
  left: number;
  /** Tob Reed has said what's wrong. */
  begun: boolean;
  met: Need[];
  spoke: LineId[];
  queue: Line[];
  now: Line | null;
  t: number;
  /** Seconds since anything helpful happened. */
  idle: number;
  /** How long each plugged-in phone has been ringing. */
  rung: Partial<Record<LineId, number>>;
}

export type Event =
  | { type: "lamp" | "plug" | "unplug" | "pickup" | "missed" | "noanswer"; line: LineId }
  | { type: "ring" | "key" | "click" | "done" | "blocked"; pair: number }
  | { type: "fact"; fact: Fact }
  | { type: "thump" | "quiet" | "begun" | "over" };

export type Action =
  | { type: "plug"; pair: number; end: 0 | 1; line: LineId }
  | { type: "pull"; pair: number; end: 0 | 1 }
  | { type: "key"; pair: number }
  | { type: "again"; pair: number }
  | { type: "leave" };

export interface Shift {
  world: World;
  pace: Pace;
  /** Seconds since you sat down, and the clock the calls run on. */
  t: number;
  clock: number;
  phase: "work" | "quiet" | "party" | "over";
  pending: Call[];
  rings: Partial<Record<LineId, Ring>>;
  pairs: Pair[];
  joined: string[];
  quietFor: number;
  idleFor: number;
  party: Party | null;
  events: Event[];
  /** For the morning after. */
  report: { calls: number; missed: string[]; clicks: number; facts: Fact[]; before: Flag[] };
}

const freePair = (): Pair => ({
  ends: [null, null],
  key: false,
  phase: "free",
  ring: null,
  kind: "call",
  lines: [],
  sets: [],
  i: 0,
  t: 0,
  plain: false,
  guarded: false,
});

export const cordsFor = (night: number) => (night <= 2 ? 3 : MAX_CORDS);

/** Nobody will pick this phone up tonight. */
export function away(w: World, line: LineId, party = false): boolean {
  const has = (f: Flag) => w.flags.includes(f);
  if (line === "surgery") return w.night === 3 || has("pellAway");
  if (line === "depot") return has("truckGone");
  if (line === "office") return has("truckGone") || (w.night === LAST_NIGHT && !has("craneStays"));
  return party && line === "valley";
}

export function startShift(before: World, pace: Pace = "normal"): Shift {
  const world = copyWorld(before);
  const { spread } = PACES[pace];
  const pending = NIGHTS[world.night - 1].calls.flatMap((c): Call[] => {
    if (!c.id.startsWith("fill")) return [{ ...c, at: c.at * spread }];
    const fits = FILLERS.filter(
      (f) => !world.used.includes(f.id) && !away(world, f.to as LineId) && !away(world, f.from),
    );
    const pick = fits[(world.seed * 31 + world.night * 17) % fits.length];
    world.used.push(pick.id);
    return [{ ...pick, at: c.at * spread }];
  });
  return {
    world,
    pace,
    t: 0,
    clock: 0,
    phase: "work",
    pending,
    rings: {},
    pairs: Array.from({ length: cordsFor(world.night) }, freePair),
    joined: [],
    quietFor: 0,
    idleFor: 0,
    party: null,
    events: [],
    report: { calls: 0, missed: [], clicks: 0, facts: [], before: [...world.flags] },
  };
}

// ---------- looking ----------

export const pairAt = (s: Shift, line: LineId) => s.pairs.findIndex((p) => p.ends.includes(line));

/** The lamp over this jack is lit: somebody wants you. */
export function lampLit(s: Shift, line: LineId): boolean {
  if (s.party) {
    if (s.party.spoke.includes(line) || pairAt(s, line) >= 0) return false;
    return line === "pithead" || (s.party.begun && !away(s.world, line, true));
  }
  const ring = s.rings[line];
  return !!ring && ring.delay <= 0 && !talkingTo(s, line);
}
/** 0 patient, 1 about to hang up. */
export const crossness = (s: Shift, line: LineId) => {
  const r = s.rings[line];
  return r ? Math.min(1, r.waited / r.limit) : 0;
};
const talkingTo = (s: Shift, line: LineId) => {
  const p = s.pairs[pairAt(s, line)];
  return !!p && (p.phase === "ringing" || p.phase === "talking" || p.phase === "asking");
};

/** Somebody on this cord is speaking right now, which hides the click of a key. */
export function speaking(s: Shift, pair: number): boolean {
  const p = s.pairs[pair];
  if (s.party) return !!s.party.now && p.ends.includes(s.party.now.who);
  if (p.phase === "talking") {
    const line = p.lines[p.i];
    return !!line && p.t < speakTime(line.text) * PACES[s.pace].talk;
  }
  return p.phase === "asking" && p.t < speakTime(asked(p)) * PACES[s.pace].talk;
}

function asked(p: Pair): string {
  if (!p.ring) return "";
  const { call, late, tries } = p.ring;
  if (p.plain) return tries ? `That wasn't it. ${call.nudge}` : call.nudge;
  return late ? `At last. ${call.ask}` : call.ask;
}

/** You can hear this cord: they're talking to you, or the key is open. */
export const hearing = (p: Pair) =>
  p.phase === "asking" || (p.phase === "talking" && (p.key || p.kind === "word"));

/** What you can hear on this cord. */
export function heardOn(s: Shift, pair: number): Line | null {
  const p = s.pairs[pair];
  if (!hearing(p)) return null;
  if (p.phase === "asking" && p.ring) return { who: p.ring.call.from, text: asked(p), fact: null };
  return p.lines[p.i] ?? null;
}

const live = (p: Pair) => p.phase === "asking" || p.phase === "ringing" || p.phase === "talking";

// ---------- hands ----------

const parse = (says: string, a: LineId, b: LineId): Line[] =>
  says
    .trim()
    .split("\n")
    .map((row) => ({
      who: row.startsWith("A:") ? a : b,
      text: row
        .slice(2)
        .replace(/#\w+\s*$/, "")
        .trim(),
      fact: factOf(row),
    }));

const first = (s: Shift, talks: Talk[] | undefined) =>
  talks?.find((t) => !t.when || t.when(s.world));

/** Do something. False if it can't be done (the hole is taken, the key is stiff). */
export function act(s: Shift, a: Action): boolean {
  if (s.phase === "over") return false;
  if (a.type === "leave") {
    if (s.phase !== "quiet") return false;
    end(s);
    return true;
  }
  const p = s.pairs[a.pair];
  if (!p) return false;
  if (a.type === "plug") return plug(s, a.pair, a.end, a.line);
  if (a.type === "pull") {
    if (!p.ends[a.end]) return false;
    pull(s, a.pair, a.end);
    return true;
  }
  if (a.type === "again") {
    if (p.phase !== "asking") return false;
    askAgain(p);
    return true;
  }
  return turnKey(s, a.pair);
}

function plug(s: Shift, index: number, end: 0 | 1, line: LineId): boolean {
  const p = s.pairs[index];
  if (p.phase === "done") hangUp(s, index);
  if (p.ends[end] === line) return false;
  if (p.ring && !p.ring.call.to) {
    // They only want you.
    s.events.push({ type: "blocked", pair: index });
    return false;
  }
  const there = pairAt(s, line);
  if (there >= 0) {
    // A finished call is only in the way; a live one can't be moved aside.
    if (there === index || s.pairs[there].phase !== "done") {
      s.events.push({ type: "blocked", pair: index });
      return false;
    }
    hangUp(s, there);
  }
  if (p.ends[end]) pull(s, index, end);
  p.ends[end] = line;
  s.events.push({ type: "plug", line });
  if (s.party) {
    p.phase = "lone";
    return true;
  }

  const other = p.ends[1 - end];
  if (p.phase === "asking" && p.ring) {
    ringUp(s, index);
    return true;
  }
  const ring = s.rings[line];
  const waiting = ring && ring.delay <= 0 ? ring : null;
  if (waiting && !other) answer(s, index, waiting);
  else if (other) {
    // The end that was in first may have started ringing since.
    const theirs = s.rings[other];
    const caller = waiting ?? (theirs && theirs.delay <= 0 ? theirs : null);
    if (caller?.call.to) {
      p.ring = caller;
      delete s.rings[caller.call.from];
      p.kind = "call";
    } else p.kind = "join";
    ringUp(s, index);
  } else p.phase = "lone";
  return true;
}

/** Pick up a caller: your headset goes to them, so any open key closes. */
function answer(s: Shift, index: number, ring: Ring) {
  const p = s.pairs[index];
  for (const q of s.pairs) q.key = false;
  p.ring = ring;
  delete s.rings[ring.call.from];
  ring.late = ring.waited > ring.limit * 0.6;
  p.phase = "asking";
  p.kind = ring.call.to ? "call" : "word";
  p.plain = ring.tries > 0;
  p.t = 0;
}

function askAgain(p: Pair) {
  p.plain = true;
  p.t = 0;
}

function ringUp(s: Shift, index: number) {
  const p = s.pairs[index];
  p.phase = "ringing";
  p.t = 0;
  p.key = false;
  s.events.push({ type: "ring", pair: index });
}

const callee = (p: Pair): LineId => {
  const from = p.ring?.call.from;
  return (p.ends[0] === from ? p.ends[1] : p.ends[0]) as LineId;
};

const nameOf = (p: Pair) => [...p.ends].sort().join("+");

/** Somebody picked up. Work out what gets said. */
function pickUp(s: Shift, index: number) {
  const p = s.pairs[index];
  p.phase = "talking";
  p.t = 0;
  p.i = 0;
  p.guarded = false;
  p.sets = [];
  if (p.ring) {
    const { call } = p.ring;
    const to = callee(p);
    const talk = first(s, to === call.to ? call.talk : call.wrong?.[to]);
    if (talk) {
      p.kind = "call";
      p.lines = parse(talk.says, call.from, to);
      p.sets = talk.sets ?? [];
    } else {
      p.kind = "muddle";
      p.lines = [
        { who: to, text: TOWN[to].hello, fact: null },
        { who: to, text: TOWN[to].notMe, fact: null },
      ];
    }
    return;
  }
  const [a, b] = p.ends as [LineId, LineId];
  p.kind = "join";
  const name = nameOf(p);
  const night = s.world.night;
  for (const j of JOINS) {
    if ([...j.between].sort().join("+") !== name) continue;
    if (night < j.from || night > (j.to ?? LAST_NIGHT)) continue;
    const talk = s.joined.includes(name) ? undefined : first(s, j.talk);
    if (!talk) continue;
    p.lines = parse(talk.says, j.between[0], j.between[1]);
    p.sets = talk.sets ?? [];
    return;
  }
  const again = s.joined.includes(name);
  const say = (who: LineId, text: string): Line => ({ who, text, fact: null });
  p.lines = again
    ? [say(a, "You again."), say(b, "The exchange is having a night."), say(a, "Goodnight.")]
    : [
        say(a, TOWN[a].hello),
        say(b, "You rang me."),
        say(a, "I didn't. You rang me."),
        say(b, TOWN[b].small[s.world.seed % 2]),
        say(a, TOWN[a].small[(s.world.seed + night) % 2]),
        say(b, "Well. Goodnight, then."),
      ];
}

/** Take one plug out. */
function pull(s: Shift, index: number, end: 0 | 1) {
  const p = s.pairs[index];
  const line = p.ends[end] as LineId;
  if (p.phase === "done") {
    hangUp(s, index);
    return;
  }
  s.events.push({ type: "unplug", line });
  p.ends[end] = null;
  if (s.party) {
    delete s.party.rung[line];
    if (!p.ends[1 - end]) Object.assign(p, freePair());
    return;
  }
  const { ring } = p;
  const wasLive = live(p);
  const cutOff = p.phase === "talking" && p.kind === "call";
  p.key = false;
  if (ring && wasLive) {
    if (cutOff) ring.tries++;
    if (ring.call.from !== line && ring.tries < 3) {
      // They're still on your cord, waiting.
      p.phase = "asking";
      p.plain = true;
      p.t = 0;
      return;
    }
    p.ring = null;
    if (ring.call.from === line) ring.tries++;
    if (ring.tries < 3) {
      // Hung up on. They ring back.
      ring.delay = 3;
      ring.waited = Math.min(ring.waited, ring.limit * 0.6);
      s.rings[ring.call.from] = ring;
    } else giveUp(s, ring);
  }
  if (p.ends[1 - end]) {
    p.phase = ring?.call.from === p.ends[1 - end] && ring && !p.ring ? "done" : "lone";
    p.ring = null;
  } else Object.assign(p, freePair());
}

/** Both plugs down, cord free again. */
function hangUp(s: Shift, index: number) {
  const p = s.pairs[index];
  for (const line of p.ends) if (line) s.events.push({ type: "unplug", line });
  Object.assign(p, freePair());
}

function turnKey(s: Shift, index: number): boolean {
  const p = s.pairs[index];
  if (s.party) {
    p.key = !p.key;
    s.events.push({ type: "key", pair: index });
    return true;
  }
  if (p.phase === "asking") {
    askAgain(p);
    return true;
  }
  // There's nothing to hear yet: the key springs back.
  if (p.phase !== "talking" || p.kind === "word") {
    s.events.push({ type: "blocked", pair: index });
    return false;
  }
  if (p.key) {
    p.key = false;
    s.events.push({ type: "key", pair: index });
    return true;
  }
  for (const q of s.pairs) q.key = false;
  p.key = true;
  s.events.push({ type: "key", pair: index });
  if (!speaking(s, index) && !p.guarded && p.kind !== "muddle") {
    p.guarded = true;
    s.world.clicks++;
    s.report.clicks++;
    s.events.push({ type: "click", pair: index });
    const next = p.lines[p.i + 1]?.who ?? p.lines[p.i].who;
    const other = p.ends.find((e) => e !== next) as LineId;
    p.lines = [
      ...p.lines.slice(0, p.i + 1),
      { who: next, text: "...Did you hear a click?", fact: null },
      { who: other, text: "I did. I'll tell you the rest in person.", fact: null },
    ];
  }
  return true;
}

// ---------- time ----------

function giveUp(s: Shift, ring: Ring) {
  // A word for you is not a call: nobody is left without an answer.
  if (!ring.call.to) return;
  s.world.calls++;
  s.report.calls++;
  s.world.missed++;
  s.report.missed.push(ring.call.id);
  s.events.push({ type: "missed", line: ring.call.from });
}

function addFlags(w: World, flags: Flag[]) {
  for (const f of flags) if (!w.flags.includes(f)) w.flags.push(f);
}

export function tick(s: Shift, dt: number) {
  if (s.phase === "over") return;
  s.t += dt;
  if (s.phase === "party") return tickParty(s, dt);
  s.pairs.forEach((_, i) => {
    tickPair(s, i, dt);
  });
  for (const line of LINES) {
    const r = s.rings[line];
    if (!r) continue;
    if (r.delay > 0) {
      r.delay -= dt;
      if (r.delay <= 0) s.events.push({ type: "lamp", line });
      continue;
    }
    if (talkingTo(s, line)) continue;
    const resting = pairAt(s, line);
    if (resting >= 0 && s.pairs[resting].phase === "lone") {
      // Your plug is already in their hole.
      answer(s, resting, r);
      continue;
    }
    r.waited += dt;
    if (r.waited >= r.limit) {
      delete s.rings[line];
      giveUp(s, r);
    }
  }
  light(s, dt);
}

/** Light the next lamps, and notice when the night is over. */
function light(s: Shift, dt: number) {
  const pace = PACES[s.pace];
  const busy = s.pairs.some(live);
  const waiting = Object.keys(s.rings).length + s.pairs.filter((p) => p.phase === "asking").length;
  s.idleFor = busy || waiting ? 0 : s.idleFor + dt;
  // Nothing on the board: don't make anyone sit and wait for the next lamp.
  s.clock += s.idleFor > 5 ? dt * 3 : dt;
  // Nobody else rings until you've got the hang of the first one.
  const learning = s.world.night === 1 && s.report.calls === 0;
  let room = (learning ? 1 : pace.queue) - waiting;
  s.pending = s.pending.filter((c) => {
    if (c.at > s.clock || room <= 0) return true;
    if (s.rings[c.from] || talkingTo(s, c.from)) return true;
    if (c.when && !c.when(s.world)) return false;
    // The first call of a night waits while you find your chair.
    const limit = WAIT * pace.wait * (s.report.calls === 0 && c.at < 3 ? 3 : 1);
    s.rings[c.from] = { call: c, waited: 0, limit, tries: 0, late: false, delay: 0 };
    s.events.push({ type: "lamp", line: c.from });
    room--;
    return false;
  });
  if (s.pending.length || busy || Object.keys(s.rings).length) {
    if (s.phase === "quiet") s.phase = "work";
    return;
  }
  if (s.world.night === LAST_NIGHT) return startParty(s);
  if (s.phase !== "quiet") {
    s.phase = "quiet";
    s.events.push({ type: "quiet" });
  }
  s.quietFor += dt;
  if (s.quietFor >= (s.world.night >= 3 ? QUIET : 5)) end(s);
}

function tickPair(s: Shift, index: number, dt: number) {
  const p = s.pairs[index];
  const slow = PACES[s.pace].talk;
  if (!live(p)) return;
  p.t += dt;
  if (p.phase === "asking" && p.ring) {
    const { ring } = p;
    if (!ring.call.to) {
      if (p.t < (speakTime(ring.call.ask) + 0.4) * slow) return;
      const talk = first(s, ring.call.talk);
      p.phase = "talking";
      p.t = 0;
      p.i = 0;
      p.lines = talk ? parse(talk.says, ring.call.from, ring.call.from) : [];
      return;
    }
    ring.waited += dt;
    if (!p.plain && p.t > AGAIN * slow) askAgain(p);
    if (ring.waited >= ring.limit + 14 * slow) {
      giveUp(s, ring);
      finish(s, index);
    }
    return;
  }
  if (p.phase === "ringing") {
    const absent = p.ends.some((e) => e && e !== p.ring?.call.from && away(s.world, e));
    if (p.t < (absent ? NO_ANSWER : RING)) return;
    if (!absent) {
      s.events.push({ type: "pickup", line: callee(p) });
      return pickUp(s, index);
    }
    s.events.push({ type: "noanswer", line: callee(p) });
    if (!p.ring) return finish(s, index);
    if (callee(p) !== p.ring.call.to) return backToYou(s, index);
    // The right phone, and nobody home. That isn't your fault.
    s.world.calls++;
    s.report.calls++;
    return finish(s, index);
  }
  const line = p.lines[p.i];
  if (line && p.t < (speakTime(line.text) + BREATH) * slow) return;
  if (line?.fact && (p.key || p.kind === "word") && !p.guarded) learn(s, line.fact);
  p.i++;
  p.t = 0;
  if (p.i < p.lines.length) return;
  if (p.kind === "muddle") return backToYou(s, index);
  addFlags(s.world, p.sets);
  // Said once a night. Cut off halfway, they can be joined again.
  if (p.kind === "join") s.joined.push(nameOf(p));
  if (p.ring?.call.to) {
    s.world.calls++;
    s.report.calls++;
  }
  finish(s, index);
}

/** Wrong number: the caller is back on your ear, and plainer about it. */
function backToYou(s: Shift, index: number) {
  const p = s.pairs[index];
  const ring = p.ring as Ring;
  ring.tries++;
  if (ring.tries >= 3) {
    giveUp(s, ring);
    return finish(s, index);
  }
  const wrong = callee(p);
  p.ends[p.ends.indexOf(wrong)] = null;
  s.events.push({ type: "unplug", line: wrong });
  p.phase = "asking";
  p.key = false;
  p.kind = "call";
  askAgain(p);
}

function finish(s: Shift, index: number) {
  const p = s.pairs[index];
  p.phase = "done";
  p.ring = null;
  p.key = false;
  p.t = 0;
  s.events.push({ type: "done", pair: index });
}

function learn(s: Shift, fact: Fact) {
  if (s.world.heard.includes(fact)) return;
  s.world.heard.push(fact);
  s.report.facts.push(fact);
  s.events.push({ type: "fact", fact });
}

function end(s: Shift) {
  s.phase = "over";
  s.world.night++;
  s.events.push({ type: "over" });
}

// ---------- the last call ----------

function startParty(s: Shift) {
  s.phase = "party";
  s.pairs = s.pairs.map(freePair);
  s.rings = {};
  s.party = {
    left: PACES[s.pace].party,
    begun: false,
    met: [],
    spoke: [],
    queue: [],
    now: null,
    t: 0,
    idle: 0,
    rung: {},
  };
  s.events.push({ type: "thump" });
}

export const allMet = (party: Party) => party.met.length === Object.keys(NEEDS).length;

function tickParty(s: Shift, dt: number) {
  const party = s.party as Party;
  const slow = PACES[s.pace].talk;
  // Everyone on an open cord hears everyone else.
  for (const [i, p] of s.pairs.entries())
    for (const line of p.ends) {
      if (!line) continue;
      const before = party.rung[line] ?? 0;
      party.rung[line] = before + dt;
      if (away(s.world, line, true)) {
        if (before < NO_ANSWER && before + dt >= NO_ANSWER)
          s.events.push({ type: "noanswer", line });
        continue;
      }
      if (before === 0) s.events.push({ type: "ring", pair: i });
      if (before < RING && before + dt >= RING) s.events.push({ type: "pickup", line });
      if (before + dt < RING || !p.key || party.spoke.includes(line)) continue;
      // Nobody talks over the foreman.
      if (!party.begun && line !== "pithead") continue;
      const says = PARTY.find((x) => x.who === line && (!x.when || x.when(s.world)));
      if (!says) continue;
      party.spoke.push(line);
      party.queue.push({ who: line, text: says.says, fact: null });
      if (line === "pithead") {
        party.begun = true;
        s.events.push({ type: "begun" });
      }
      if (says.need && !party.met.includes(says.need)) {
        party.met.push(says.need);
        party.idle = 0;
      }
    }
  party.t += dt;
  if (party.now && party.t >= (speakTime(party.now.text) + 0.5) * slow) party.now = null;
  if (!party.now && party.queue.length) {
    party.now = party.queue.shift() as Line;
    party.t = 0;
  }
  if (party.now) party.idle = 0;
  else party.idle += dt;

  const done = allMet(party);
  if (!done) party.left -= dt;
  if (party.begun && !done && party.idle > 11) {
    const need = (Object.keys(MISSING) as (keyof typeof MISSING)[]).find(
      (n) => !party.met.includes(n),
    );
    if (need) party.queue.push({ who: "pithead", text: MISSING[need], fact: null });
    party.idle = 0;
  }
  // A moment for anyone else you'd like to hear from.
  if (done && !party.now && party.idle > 7) {
    addFlags(s.world, ["rescued"]);
    end(s);
  } else if (party.left <= 0 && !party.now && !party.queue.length) end(s);
}
