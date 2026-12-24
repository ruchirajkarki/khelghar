/**
 * The daily crossing: the same for everyone, made from its number. Phrases
 * known to work are strung together at random in one of the places; the tests
 * play years of them.
 */
import { Builder, type Course } from "./course";
import { hash, type Rng, rng } from "./random";

const FIRST = "2026-12-24";

/** Kathmandu's date (UTC+5:45), as 2026-12-24. */
export function nepalDateKey(now: Date = new Date()): string {
  return new Date(now.getTime() + (5 * 60 + 45) * 60_000).toISOString().slice(0, 10);
}
export function dailyNumber(key: string = nepalDateKey()): number {
  return Math.round((Date.parse(key) - Date.parse(FIRST)) / 86_400_000) + 1;
}

export interface Daily {
  key: string;
  number: number;
  /** Whose forest it's in. */
  look: string;
  /** What's odd about today. */
  twist: "calm" | "heavy" | "windy" | "leaning" | "quick";
  course: Course;
}

export const TWISTS: Record<Daily["twist"], string> = {
  calm: "An easy walk today.",
  heavy: "It's stamping today: every step throws far.",
  windy: "A wind behind you, in gusts.",
  leaning: "It can't walk straight today.",
  quick: "It's in a hurry: quick steps.",
};

export function daily(key: string = nepalDateKey()): Daily {
  const r = rng(hash(`swingback ${key}`));
  const looks = ["tail", "ribs", "flank", "spine", "crown"];
  const look = looks[Math.floor(r() * looks.length)];
  const twists = Object.keys(TWISTS) as Daily["twist"][];
  const twist = twists[Math.floor(r() * twists.length)];
  return {
    key,
    number: dailyNumber(key),
    look,
    twist,
    course: crossing(`daily-${key}`, look, twist, r),
  };
}

function crossing(id: string, look: string, twist: Daily["twist"], r: Rng): Course {
  const b = new Builder(id);
  const pick = (lo: number, hi: number) => lo + (hi - lo) * r();
  const side = () => (r() < 0.5 ? -1 : 1);
  const every = twist === "quick" ? 2.9 : twist === "heavy" ? 3.6 : 3.4;
  const heave = twist === "heavy" ? 1.2 : twist === "calm" ? 0.9 : 1;
  // Back toward the middle whenever it has wandered.
  const across = (k: number) => (Math.abs(b.u) > 2.5 ? -Math.sign(b.u) * k : side() * k);
  const plain = (gap: number, o = {}) =>
    look === "ribs" || look === "spine" ? b.bone(gap, o) : b.branch(gap, o);
  b.into(look === "ribs" || look === "spine" ? "mud" : look === "flank" ? "pool" : "moss");
  b.gait(every, heave).branch(0, { wide: 7 }).call();
  plain(9);
  plain(10, { u: across(1.5) });
  const phrases: (() => void)[] = [
    () => {
      for (let i = 0; i < 3; i++) b.branch(pick(9.5, 10.5), { u: across(pick(1, 2)) });
      plain(17, { wide: 9 });
    },
    () => {
      b.liana(11, { long: pick(9, 12), h: -0.4 });
      b.liana(13, { u: across(2), long: pick(9, 12) });
      b.branch(12, { h: 0.8, wide: 7 });
    },
    () => {
      b.springy(10, { h: 0.5 }).springy(10.5, { u: across(1.5), h: 0.3 });
      b.branch(11, { u: across(1.5) }).fruit("leaf", 5);
    },
    () => {
      const s = side() as 1 | -1;
      b.wall(8, 17, s, 3).wall(4, 17, -s as 1 | -1, 3.1, 0.6);
      plain(9, { u: 0, wide: 8 });
      plain(10);
    },
    () => {
      const w = pick(0.5, 2) * side();
      b.slide("trunk", [
        [5, 0, -3],
        [13, w, -6],
        [25, -w, -10.5],
        [37, w * 0.5, -13],
        [45, 0, -12.8],
      ]);
      b.branch(9.3, { h: 3, wide: 8 }).branch(10);
    },
    () => {
      const w = pick(1, 3) * side();
      b.bird(12, [
        [9, w * 0.4, 0],
        [18, w, 1.8],
        [27, w * 0.6, 4],
      ]);
      b.branch(11, { h: -3.6, wide: 9 }).branch(10, { u: across(1.5) });
    },
    () => {
      for (let i = 0; i < 3; i++) plain(pick(16.5, 17.8), { wide: 10, h: 0.4 });
      b.branch(10, { u: across(1) });
    },
    () => {
      b.dead(10, { u: across(1) }).dead(10, { u: across(1) });
      plain(10, { wide: 8 });
      plain(17, { wide: 9 });
    },
    () => {
      b.fur(10, { u: across(1.2) })
        .fur(9.5, { u: across(1), h: 0.4 })
        .fur(9.5, { u: across(1), h: 0.4 });
      plain(10.5, { wide: 8 });
    },
  ];
  // Every kind comes round before any comes back.
  let bag: number[] = [];
  const suns = new Set([2, 4, 6]);
  for (let n = 0; n < 8; n++) {
    if (!bag.length) bag = phrases.map((_, i) => i);
    const [k] = bag.splice(Math.floor(r() * bag.length), 1);
    if (twist === "leaning" && n % 2 === 1) b.lean(pick(0.2, 0.32) * side(), 45);
    if (twist === "windy") b.wind(40, { along: pick(3, 5), every: 4.4 });
    b.turn(pick(-0.5, 0.5), 60);
    phrases[k]();
    if (suns.has(n)) {
      b.side(`sun${n}`)
        .springy(8, { u: 4 * side(), h: 2.8 })
        .fruit("sun", 5, 0.6, 1.3)
        .back();
      b.branch(10, { wide: 8 });
    }
    if (n === 4) b.rest().call();
  }
  b.branch(10, { wide: 8 });
  return b.done();
}
