/**
 * Songs as plain data, composed for Khelghar (original, no recordings).
 *
 * A Newari dhime band is a dhime (a two-headed barrel drum), bhusya (big
 * cymbals) and taa (small hand cymbals keeping time), sometimes with a
 * pwanga horn. Each bar here is 16 steps (sixteenth notes) per instrument.
 * The same data drives the music the browser plays and the beat chart the
 * player taps, so you always tap what you hear.
 *
 * Pattern letters:
 * - dhime:  D = bass head stroke (a drum note to tap), d = soft slap (backing)
 * - bhusya: B = open crash (a cymbal note to tap),     b = short choked hit (backing)
 * - taa:    t = small cymbals (backing)
 * - horn:   H = a long low pwanga note starts (backing)
 */

export type Lane = "drum" | "cymbal";
export const LANES: readonly Lane[] = ["drum", "cymbal"];

export type Difficulty = "easy" | "normal";
export const DIFFICULTIES: readonly Difficulty[] = ["easy", "normal"];

export const STEPS_PER_BAR = 16;

export interface BarPattern {
  dhime: string;
  bhusya: string;
  taa: string;
  horn?: string;
}

export interface Song {
  id: string;
  title: string;
  blurb: string;
  bpm: number;
  patterns: Record<string, BarPattern>;
  /** The song from start to end: [pattern, how many bars]. */
  plan: [pattern: string, bars: number][];
}

const procession: Song = {
  id: "indra-jatra",
  title: "Indra Jatra Procession",
  blurb: "A steady walking beat, like a band leading the chariots through the square.",
  bpm: 100,
  patterns: {
    intro: {
      dhime: "D.......D.......",
      bhusya: "B...............",
      taa: "t...t...t...t...",
      horn: "H...............",
    },
    walk: { dhime: "D..dD.d.D..dD.d.", bhusya: "B.......b.......", taa: "t...t...t...t..." },
    sway: { dhime: "D.dDd.D.D.dDd.D.", bhusya: "B...b...B...b...", taa: "t...t...t...t..." },
    call: { dhime: "D.D.D...D.D.D...", bhusya: "....B.......B...", taa: "t...t...t...t..." },
    fill: { dhime: "D.D.D.DdD.D.DDDD", bhusya: "B.......B...B.B.", taa: "t.t.t.t.t.t.t.t." },
    finale: {
      dhime: "D...D...D.D.D...",
      bhusya: "B...B...B.B.B...",
      taa: "t.t.t.t.t.t.t.t.",
      horn: "H...............",
    },
    end: {
      dhime: "D...............",
      bhusya: "B...............",
      taa: "t...............",
      horn: "H...............",
    },
  },
  plan: [
    ["intro", 2],
    ["walk", 4],
    ["sway", 4],
    ["fill", 1],
    ["walk", 2],
    ["call", 4],
    ["sway", 2],
    ["fill", 1],
    ["finale", 2],
    ["end", 1],
  ],
};

const lakhey: Song = {
  id: "lakhey-chase",
  title: "Lakhey's Chase",
  blurb: "Faster and wilder: the mask dancer runs through the crowd and the drums chase after.",
  bpm: 126,
  patterns: {
    intro: {
      dhime: "D...D...D...D...",
      bhusya: "B...............",
      taa: "t.t.t.t.t.t.t.t.",
      horn: "H.......H.......",
    },
    run: { dhime: "D.dDd.D.D.d.D.dd", bhusya: "B.......B.......", taa: "t...t...t...t..." },
    chase: { dhime: "D.D.dDd.D.D.dDd.", bhusya: "....B.......B...", taa: "t.t.t.t.t.t.t.t." },
    stomp: { dhime: "D...D.D.D...D.D.", bhusya: "B...B...B...B...", taa: "t...t...t...t..." },
    fill: { dhime: "D.D.D.D.D.D.DdDd", bhusya: "B.......B.B.B.B.", taa: "t.t.t.t.t.t.t.t." },
    end: {
      dhime: "D...............",
      bhusya: "B...............",
      taa: "t...............",
      horn: "H...............",
    },
  },
  plan: [
    ["intro", 2],
    ["run", 4],
    ["chase", 4],
    ["stomp", 2],
    ["fill", 1],
    ["run", 2],
    ["chase", 4],
    ["stomp", 4],
    ["fill", 1],
    ["end", 1],
  ],
};

export const SONGS: readonly Song[] = [procession, lakhey];
export const DEFAULT_SONG = procession.id;

export function getSong(id: string): Song {
  return SONGS.find((s) => s.id === id) ?? procession;
}

export function isSongId(id: unknown): id is string {
  return typeof id === "string" && SONGS.some((s) => s.id === id);
}

export function isDifficulty(d: unknown): d is Difficulty {
  return (DIFFICULTIES as readonly unknown[]).includes(d);
}

/** Milliseconds per sixteenth step. */
export function stepMs(song: Song) {
  return 60_000 / song.bpm / 4;
}

/** Every bar of the song in order. */
export function songBars(song: Song): BarPattern[] {
  const bars: BarPattern[] = [];
  for (const [key, count] of song.plan) {
    const p = song.patterns[key];
    if (!p) throw new Error(`Song ${song.id} has no pattern "${key}"`);
    for (let i = 0; i < count; i++) bars.push(p);
  }
  return bars;
}

export type SoundKind = "dhimeBass" | "dhimeSlap" | "bhusyaOpen" | "bhusyaClosed" | "taa" | "horn";

export interface SongEvent {
  /** Ms after the music starts. */
  time: number;
  sound: SoundKind;
  /** Step in the whole song (bar * 16 + step), for accents. */
  step: number;
}

const LETTERS: Record<keyof BarPattern, Record<string, SoundKind>> = {
  dhime: { D: "dhimeBass", d: "dhimeSlap" },
  bhusya: { B: "bhusyaOpen", b: "bhusyaClosed" },
  taa: { t: "taa" },
  horn: { H: "horn" },
};

/** Every sound in the song, sorted by time. The browser plays these. */
export function songEvents(song: Song): SongEvent[] {
  const ms = stepMs(song);
  const out: SongEvent[] = [];
  songBars(song).forEach((bar, b) => {
    for (const row of Object.keys(LETTERS) as (keyof BarPattern)[]) {
      const line = bar[row] ?? "";
      for (let s = 0; s < STEPS_PER_BAR; s++) {
        const sound = LETTERS[row][line[s] ?? "."];
        if (sound) {
          const step = b * STEPS_PER_BAR + s;
          out.push({ time: step * ms, sound, step });
        }
      }
    }
  });
  return out.sort((a, b) => a.time - b.time);
}

/** How long the music lasts, in ms, including the last ringing bar. */
export function songLength(song: Song): number {
  return songBars(song).length * STEPS_PER_BAR * stepMs(song);
}

export interface Note {
  id: number;
  /** Ms after the music starts. */
  time: number;
  lane: Lane;
  /** The note in the other lane at the same moment (a double), if any. */
  pair: number | null;
}

/** Least gap between two notes in one lane, per difficulty. */
const MIN_GAP: Record<Difficulty, number> = { easy: 360, normal: 140 };

/**
 * The beat chart: drum notes on the dhime's bass strokes, cymbal notes on
 * the bhusya's open crashes. Easy keeps the strokes on the beat only.
 */
export function buildChart(song: Song, difficulty: Difficulty): Note[] {
  const ms = stepMs(song);
  const raw: { time: number; lane: Lane; step: number }[] = [];
  songBars(song).forEach((bar, b) => {
    for (let s = 0; s < STEPS_PER_BAR; s++) {
      const step = b * STEPS_PER_BAR + s;
      if (bar.dhime[s] === "D") raw.push({ time: step * ms, lane: "drum", step });
      if (bar.bhusya[s] === "B") raw.push({ time: step * ms, lane: "cymbal", step });
    }
  });
  const kept: typeof raw = [];
  const last: Record<Lane, number> = { drum: -Infinity, cymbal: -Infinity };
  for (const n of raw) {
    if (difficulty === "easy" && n.lane === "drum" && n.step % 4 !== 0) continue;
    if (n.time - last[n.lane] < MIN_GAP[difficulty] - 0.5) continue;
    last[n.lane] = n.time;
    kept.push(n);
  }
  const notes: Note[] = kept.map((n, id) => ({
    id,
    time: Math.round(n.time),
    lane: n.lane,
    pair: null,
  }));
  for (let i = 0; i < notes.length; i++) {
    for (let j = i + 1; j < notes.length && notes[j].time === notes[i].time; j++) {
      if (notes[j].lane !== notes[i].lane) {
        notes[i].pair = notes[j].id;
        notes[j].pair = notes[i].id;
      }
    }
  }
  return notes;
}
