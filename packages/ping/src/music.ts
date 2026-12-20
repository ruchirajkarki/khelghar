/**
 * Music for the ping, as data. The browser turns it into sound with the
 * Web Audio API (apps/web/src/app/ping/audio.ts), so there are no audio
 * files and nothing copied from a recording.
 *
 * "Dashain Ping" is an original tune written for Khelghar in a festive
 * Dashain style: a bansuri-like flute over a madal-style drum, cymbal on
 * every beat and a harmonium drone. It is not the traditional Malshree
 * dhun, and no recording was used.
 *
 * Tracks are swappable. A track either plays a synth song from this file
 * or an audio file (for example a recording you own the rights to, put in
 * apps/web/public/audio/ping/). The game only needs each track's tempo and
 * where its beats are, so the swing stays in time with whatever plays.
 */

/** One melody note. Times and lengths are in beats from the start of the song. */
export interface SynthNote {
  at: number;
  len: number;
  /** Semitones above the tonic (Sa). 12 = Sa an octave up. */
  step: number;
}

export type DrumHit = "dhin" | "ta" | "ge";

export interface SynthSong {
  /** MIDI note of Sa (the tonic). 62 = D4. */
  tonic: number;
  /** Beats in one pass of the tune; the melody loops if the song is longer. */
  loopBeats: number;
  melody: SynthNote[];
  /** Madal-style pattern for one 4-beat bar, in eighth notes (8 steps). null = rest. */
  drumBar: (DrumHit | null)[];
  /** Drone notes held through the song (semitones above Sa, usually Sa and Pa). */
  drone: number[];
}

export interface TrackInfo {
  id: string;
  name: string;
  /** Who made it and the licence, shown under the game. */
  credit: string;
  bpm: number;
  /** Beats of count-in before the run starts (t = 0 is the beat after them). */
  countIn: number;
  source:
    | { kind: "synth"; song: SynthSong }
    /**
     * An audio file served by the site. firstBeatSec is where the first
     * count-in beat falls in the file, in seconds. The file's tempo must
     * be steady and match bpm.
     */
    | { kind: "file"; url: string; firstBeatSec: number };
}

// Sargam steps above Sa.
const Sa = 0,
  Re = 2,
  Ga = 4,
  Ma = 5,
  Pa = 7,
  Dha = 9,
  Ni = 11;
const SA = 12,
  RE = 14,
  GA = 16;

/** Build notes from [step, beats] pairs played one after another. null step = rest. */
function phrase(start: number, notes: [number | null, number][]): SynthNote[] {
  const out: SynthNote[] = [];
  let at = start;
  for (const [step, len] of notes) {
    if (step !== null) out.push({ at, len, step });
    at += len;
  }
  return out;
}

// Original melody, 64 beats (16 bars of 4/4). Mostly Sa Re Ga Pa Dha, with a
// touch of Ma and Ni for colour. The count-in is 4 bars of drums before it.
const A1: [number | null, number][] = [
  [Pa, 1],
  [Dha, 0.5],
  [Pa, 0.5],
  [Ga, 1],
  [Re, 0.5],
  [Ga, 0.5],
  [Pa, 1.5],
  [Ga, 0.5],
  [Re, 1],
  [Sa, 1],
  [Re, 0.5],
  [Ga, 0.5],
  [Pa, 1],
  [Dha, 0.5],
  [SA, 0.5],
  [Dha, 1],
  [Pa, 2],
  [Ga, 1],
  [Re, 1],
];
const A2: [number | null, number][] = [
  [Pa, 1],
  [Dha, 0.5],
  [Pa, 0.5],
  [Ga, 1],
  [Re, 0.5],
  [Ga, 0.5],
  [Pa, 1.5],
  [Ma, 0.5],
  [Ga, 1],
  [Re, 1],
  [Ga, 0.5],
  [Pa, 0.5],
  [Dha, 1],
  [Pa, 0.5],
  [Ga, 0.5],
  [Re, 1],
  [Sa, 3],
  [null, 1],
];
const B1: [number | null, number][] = [
  [SA, 1],
  [RE, 0.5],
  [SA, 0.5],
  [Dha, 1],
  [Pa, 0.5],
  [Dha, 0.5],
  [SA, 2],
  [Dha, 0.5],
  [Pa, 0.5],
  [Ga, 1],
  [Pa, 0.5],
  [Dha, 0.5],
  [SA, 1],
  [RE, 0.5],
  [GA, 0.5],
  [RE, 1],
  [SA, 1],
  [Ni, 0.5],
  [Dha, 0.5],
  [Pa, 2],
];

export const DASHAIN_PING_SONG: SynthSong = {
  tonic: 62,
  loopBeats: 64,
  melody: [...phrase(0, A1), ...phrase(16, A2), ...phrase(32, B1), ...phrase(48, A2)],
  drumBar: ["dhin", null, "ta", "ge", "dhin", "ta", "ta", "ge"],
  drone: [Sa, Pa],
};

export const TRACKS: TrackInfo[] = [
  {
    id: "dashain-ping",
    name: "Dashain Ping",
    credit: "Original tune made for Khelghar, played by the browser.",
    bpm: 90,
    countIn: 4,
    source: { kind: "synth", song: DASHAIN_PING_SONG },
  },
  // To use a recording you own the rights to, put the file in
  // apps/web/public/audio/ping/ and add an entry like this:
  // {
  //   id: "my-dhun",
  //   name: "My Dashain dhun",
  //   credit: "Played by ..., used with permission.",
  //   bpm: 96,             // the recording's steady tempo
  //   countIn: 4,
  //   source: { kind: "file", url: "/audio/ping/my-dhun.mp3", firstBeatSec: 1.25 },
  // },
];

export const DEFAULT_TRACK_ID = TRACKS[0].id;

export function getTrack(id: string | undefined): TrackInfo {
  return TRACKS.find((t) => t.id === id) ?? TRACKS[0];
}

/** Seconds of music before the run starts (the count-in). */
export function leadInMs(track: TrackInfo): number {
  return (track.countIn * 60_000) / track.bpm;
}
