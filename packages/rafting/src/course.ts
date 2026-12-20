/**
 * The river: a stretch of the Trishuli from the Charaudi put-in down to the
 * Kuringhat beach, cut into a few sections. Same seed and grade give the
 * same river on every computer, so the server only sends those two values.
 *
 * Units are metres. y grows downstream from the put-in (y = 0) to the
 * finish (y = length). x is across the river; 0 is the middle at the put-in.
 */

export type Grade = "II" | "III" | "IV";
export const GRADES: readonly Grade[] = ["II", "III", "IV"];
export const DEFAULT_GRADE: Grade = "III";

export function isGrade(g: unknown): g is Grade {
  return (GRADES as readonly unknown[]).includes(g);
}

export interface GradeInfo {
  grade: Grade;
  label: string;
  blurb: string;
  /** Downstream current in the main channel, m/s. */
  current: number;
  /** More rocks and whirlpools when higher. */
  density: number;
  /** How hard holes and big waves hit (and how easily people fall out). */
  wave: number;
  /** How hard whirlpools spin the raft. */
  swirl: number;
  /** Time for gold, s (about what a crew of good bots does). Silver and bronze are a bit slower. */
  par: number;
}

export const GRADE_INFO: Record<Grade, GradeInfo> = {
  II: {
    grade: "II",
    label: "Grade II",
    blurb: "Gentle. Good for learning to paddle together.",
    current: 3.0,
    density: 0.6,
    wave: 0.55,
    swirl: 0.65,
    par: 152,
  },
  III: {
    grade: "III",
    label: "Grade III",
    blurb: "Proper rapids. You will need to steer.",
    current: 3.8,
    density: 1,
    wave: 1,
    swirl: 1,
    par: 135,
  },
  IV: {
    grade: "IV",
    label: "Grade IV",
    blurb: "Big water. Paddle hard and stay in the boat.",
    current: 4.5,
    density: 1.35,
    wave: 1.4,
    swirl: 1.3,
    par: 125,
  },
};

export type SectionKind = "putin" | "rocks" | "waves" | "whirlpools" | "takeout";

export interface Section {
  kind: SectionKind;
  name: string;
  /** Where it starts and ends, metres downstream. */
  from: number;
  to: number;
  /** River width here. */
  width: number;
  /** Current as a share of the grade's current. */
  flow: number;
}

export interface Rock {
  x: number;
  y: number;
  r: number;
}

/** A hole or big wave across part of the river: hit it straight and fast. */
export interface Hole {
  y: number;
  x0: number;
  x1: number;
  /** 0.6 .. 1.4, times the grade's wave strength. */
  power: number;
}

export interface Whirlpool {
  x: number;
  y: number;
  r: number;
  /** +1 turns clockwise (seen from above, downstream up the screen), -1 the other way. */
  spin: 1 | -1;
}

export interface Course {
  seed: number;
  grade: Grade;
  info: GradeInfo;
  length: number;
  sections: Section[];
  rocks: Rock[];
  holes: Hole[];
  whirlpools: Whirlpool[];
  /** Bend shape (internal; use centerAt). */
  bends: { amp: number; wave: number; phase: number }[];
}

/** Section plan, top to bottom. Lengths in metres. */
const PLAN: { kind: SectionKind; name: string; length: number; width: number; flow: number }[] = [
  { kind: "putin", name: "Charaudi put-in", length: 70, width: 26, flow: 0.8 },
  { kind: "rocks", name: "Rock garden", length: 210, width: 21, flow: 1 },
  { kind: "waves", name: "Wave train", length: 190, width: 23, flow: 1.12 },
  { kind: "whirlpools", name: "Whirlpool bend", length: 200, width: 27, flow: 0.95 },
  { kind: "takeout", name: "Kuringhat beach", length: 50, width: 30, flow: 0.7 },
];

export const RIVER_LENGTH = PLAN.reduce((n, s) => n + s.length, 0);

/** Small fast seeded random numbers (mulberry32). */
export function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeCourse(seed: number, grade: Grade = DEFAULT_GRADE): Course {
  const info = GRADE_INFO[grade];
  const rng = seededRng(seed);
  const between = (lo: number, hi: number) => lo + rng() * (hi - lo);

  let y = 0;
  const sections: Section[] = PLAN.map((p) => {
    const s = {
      kind: p.kind,
      name: p.name,
      from: y,
      to: y + p.length,
      width: p.width,
      flow: p.flow,
    };
    y += p.length;
    return s;
  });

  const course: Course = {
    seed,
    grade,
    info,
    length: y,
    sections,
    rocks: [],
    holes: [],
    whirlpools: [],
    bends: [
      { amp: between(5, 8), wave: between(90, 130), phase: between(0, Math.PI * 2) },
      { amp: between(2, 4), wave: between(38, 55), phase: between(0, Math.PI * 2) },
    ],
  };

  for (const s of sections) {
    if (s.kind === "rocks") addRockRows(course, s, rng, 1);
    if (s.kind === "waves") {
      addHoles(course, s, rng);
      addScatter(course, s, rng, Math.round(3 * info.density));
    }
    if (s.kind === "whirlpools") {
      addWhirlpools(course, s, rng);
      addScatter(course, s, rng, Math.round(3 * info.density));
    }
    if (s.kind === "putin") addScatter(course, s, rng, 1);
  }
  return course;
}

// ---- river shape --------------------------------------------------------

export function sectionAt(course: Course, y: number): Section {
  const s = course.sections;
  for (const sec of s) if (y < sec.to) return sec;
  return s[s.length - 1];
}

/** The middle of the river at y. Starts at x = 0. */
export function centerAt(course: Course, y: number): number {
  let x = 0;
  for (const b of course.bends)
    x += b.amp * (Math.sin((y / b.wave) * Math.PI * 2 + b.phase) - Math.sin(b.phase));
  return x;
}

/** Slope of the middle line (dx/dy), for the current following the bends. */
export function centerSlope(course: Course, y: number): number {
  let d = 0;
  for (const b of course.bends)
    d += b.amp * Math.cos((y / b.wave) * Math.PI * 2 + b.phase) * ((Math.PI * 2) / b.wave);
  return d;
}

/** Width and current share at y, blended over 20 m where sections meet. */
function blend(course: Course, y: number, pick: (s: Section) => number): number {
  const BLEND = 20;
  const secs = course.sections;
  for (let i = 0; i < secs.length; i++) {
    const s = secs[i];
    if (y < s.to || i === secs.length - 1) {
      const next = secs[i + 1];
      if (next && y > s.to - BLEND / 2) {
        const t = Math.min(1, (y - (s.to - BLEND / 2)) / BLEND);
        return pick(s) + (pick(next) - pick(s)) * t;
      }
      const prev = secs[i - 1];
      if (prev && y < s.from + BLEND / 2) {
        const t = 0.5 + (y - s.from) / BLEND;
        return pick(prev) + (pick(s) - pick(prev)) * t;
      }
      return pick(s);
    }
  }
  return pick(secs[secs.length - 1]);
}

export function widthAt(course: Course, y: number): number {
  return blend(course, Math.max(0, y), (s) => s.width);
}

/** Left and right bank x at y. */
export function banksAt(course: Course, y: number): [number, number] {
  const c = centerAt(course, y);
  const w = widthAt(course, y) / 2;
  return [c - w, c + w];
}

/** Water velocity at a point (no whirlpools or holes), m/s. */
export function flowAt(course: Course, x: number, y: number): { vx: number; vy: number } {
  const c = centerAt(course, y);
  const half = widthAt(course, y) / 2;
  const off = Math.min(1, Math.abs(x - c) / half);
  // Fastest in the middle, slower near the banks.
  const vy =
    course.info.current * blend(course, Math.max(0, y), (s) => s.flow) * (1 - 0.4 * off * off);
  return { vx: vy * centerSlope(course, y), vy };
}

// ---- obstacles ------------------------------------------------------------

/** Rows of rocks with a clear gap in every row, so there is always a line. */
function addRockRows(course: Course, s: Section, rng: () => number, scale: number) {
  const d = course.info.density * scale;
  const gapRows = 15 / Math.max(0.5, d);
  for (let y = s.from + 18; y < s.to - 10; y += gapRows * (0.75 + rng() * 0.5)) {
    const [l, r] = banksAt(course, y);
    const width = r - l;
    // One open lane, about 7 m, somewhere across the river.
    const lane = 3.5 + 1.2 + rng() * (width - 9.4);
    const laneLo = l + lane - 3.6;
    const laneHi = l + lane + 3.6;
    const count = 1 + Math.floor(rng() * (d > 1 ? 3 : 2.2));
    for (let i = 0; i < count; i++) {
      const rr = 0.8 + rng() * 1.0;
      const leftSide = rng() < (laneLo - l) / Math.max(1, width - (laneHi - laneLo));
      const lo = leftSide ? l + rr * 0.5 : laneHi + rr;
      const hi = leftSide ? laneLo - rr : r - rr * 0.5;
      if (hi <= lo) continue;
      let x = lo + rng() * (hi - lo);
      // Against a bank: either into it, or with room for the raft behind.
      if (x - rr - l < 4.4) x = Math.min(x, l + rr * 0.5);
      if (r - (x + rr) < 4.4) x = Math.max(x, r - rr * 0.5);
      const rock = { x, y: y + (rng() - 0.5) * 3, r: rr };
      if (fitsWith(course, rock)) course.rocks.push(rock);
    }
  }
}

function addScatter(course: Course, s: Section, rng: () => number, count: number) {
  for (let i = 0; i < count; i++) {
    const y = s.from + 15 + rng() * (s.to - s.from - 30);
    const [l, r] = banksAt(course, y);
    // Near a bank, so the middle stays open.
    const nearLeft = rng() < 0.5;
    const rr = 0.7 + rng() * 0.7;
    // Hug the bank, or leave room for a raft: never a gap that traps one.
    const gap = rng() < 0.5 ? 0.1 : 4.2 + rng() * 2;
    const x = nearLeft ? l + rr + gap : r - rr - gap;
    if (course.whirlpools.some((w) => Math.hypot(w.x - x, w.y - y) < w.r + rr + 2)) continue;
    if (course.holes.some((h) => Math.abs(h.y - y) < rr + 2)) continue;
    if (fitsWith(course, { x, y, r: rr })) course.rocks.push({ x, y, r: rr });
  }
}

/**
 * Rocks either touch (a wall the water slides along) or leave a gap wide
 * enough for the raft. A gap in between would trap it.
 */
function fitsWith(course: Course, rock: Rock) {
  return course.rocks.every((o) => {
    const gap = Math.hypot(o.x - rock.x, o.y - rock.y) - o.r - rock.r;
    return gap < 0 || gap > 4.4;
  });
}

function addHoles(course: Course, s: Section, rng: () => number) {
  let side = rng() < 0.5 ? -1 : 1;
  const step = 26 / Math.sqrt(course.info.density);
  for (let y = s.from + 20; y < s.to - 12; y += step * (0.8 + rng() * 0.4)) {
    const [l, r] = banksAt(course, y);
    const w = r - l;
    // Every hole leaves part of the river open; going round it is allowed.
    const span = w * (0.45 + rng() * 0.3);
    const x0 = side < 0 ? l : r - span;
    course.holes.push({ y, x0, x1: x0 + span, power: 0.7 + rng() * 0.6 });
    side = -side;
  }
}

function addWhirlpools(course: Course, s: Section, rng: () => number) {
  const count = Math.max(2, Math.round(3 * course.info.density));
  const step = (s.to - s.from - 40) / count;
  for (let i = 0; i < count; i++) {
    const y = s.from + 25 + step * i + rng() * step * 0.5;
    const [l, r] = banksAt(course, y);
    const radius = 3.6 + rng() * 1.8;
    // On the outside of the bend, where they really form, but never across the whole river.
    const outside = centerSlope(course, y) > 0 ? 1 : -1;
    const x = outside > 0 ? r - radius - 1 - rng() * 3 : l + radius + 1 + rng() * 3;
    course.whirlpools.push({ x, y, r: radius, spin: rng() < 0.5 ? 1 : -1 });
  }
}

export type Medal = "gold" | "silver" | "bronze" | "none";

export function medalFor(grade: Grade, time: number): Medal {
  const par = GRADE_INFO[grade].par;
  if (time <= par) return "gold";
  if (time <= par * 1.12) return "silver";
  if (time <= par * 1.3) return "bronze";
  return "none";
}
