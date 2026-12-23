/** What is kept between visits. A broken or old save becomes a fresh one, piece by piece. */
import { FLIGHTS } from "./flights";
import { GCOLS, GROWS } from "./game";

export interface Mark {
  /** Best time in seconds. */
  time: number;
  /** No cloud lost, and under par. */
  whole: boolean;
  swift: boolean;
}

export interface Save {
  v: 1;
  /** Flights finished, in order. */
  done: number;
  marks: Record<string, Mark>;
  bells: number[];
  /** The ending has been seen. */
  ended: boolean;
  daily: { day: string; time: number; streak: number } | null;
  /** The player's own green, painted by their rain. */
  green: string;
}

export const fresh = (): Save => ({
  v: 1,
  done: 0,
  marks: {},
  bells: [],
  ended: false,
  daily: null,
  green: "",
});

export const BELL_COUNT = 12;

const num = (v: unknown, lo: number, hi: number, or: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or;

export function readSave(text: string | null): Save {
  const s = fresh();
  if (!text) return s;
  let d: Record<string, unknown>;
  try {
    d = JSON.parse(text);
  } catch {
    return s;
  }
  if (!d || typeof d !== "object") return s;
  s.done = Math.floor(num(d.done, 0, FLIGHTS.length, 0));
  s.ended = d.ended === true && s.done >= FLIGHTS.length;
  if (d.marks && typeof d.marks === "object")
    for (const f of FLIGHTS) {
      const m = (d.marks as Record<string, Partial<Mark> | null>)[f.id];
      if (m && typeof m === "object")
        s.marks[f.id] = {
          time: num(m.time, 1, 36000, 3600),
          whole: m.whole === true,
          swift: m.swift === true,
        };
    }
  if (Array.isArray(d.bells))
    s.bells = [
      ...new Set(
        d.bells.filter((b): b is number => Number.isInteger(b) && b >= 0 && b < BELL_COUNT),
      ),
    ];
  const day = d.daily as Partial<NonNullable<Save["daily"]>> | null | undefined;
  const date = /^\d{4}-\d\d-\d\d$/;
  if (day && typeof day === "object" && date.test(String(day.day)))
    s.daily = {
      day: String(day.day),
      time: num(day.time, 1, 36000, 3600),
      streak: Math.floor(num(day.streak, 1, 9999, 1)),
    };
  if (typeof d.green === "string" && d.green.length < 9000) s.green = d.green;
  return s;
}

/** The result of a flight, folded into the save. Keeps the best of each mark. */
export function finished(s: Save, id: string, time: number, whole: boolean, swift: boolean): Save {
  const i = FLIGHTS.findIndex((f) => f.id === id);
  const old = s.marks[id];
  return {
    ...s,
    done: Math.max(s.done, i + 1),
    marks: {
      ...s.marks,
      [id]: {
        time: Math.min(time, old?.time ?? time),
        whole: whole || (old?.whole ?? false),
        swift: swift || (old?.swift ?? false),
      },
    },
  };
}

/** Today's sky finished: the best time of the day, and days in a row. */
export function dailyDone(s: Save, day: string, time: number): Save {
  const d = s.daily;
  if (d?.day === day) return { ...s, daily: { ...d, time: Math.min(d.time, time) } };
  const next = d ? Date.parse(day) - Date.parse(d.day) === 86_400_000 : false;
  return { ...s, daily: { day, time, streak: next && d ? d.streak + 1 : 1 } };
}

const HALF_C = GCOLS / 2;
const HALF_R = GROWS / 2;
const CODE = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** The green grid at half size, three cells to two letters: about 5 KB. */
export function packGreen(green: Float32Array): string {
  let out = "";
  let hold = 0;
  let bits = 0;
  for (let j = 0; j < HALF_R; j++)
    for (let i = 0; i < HALF_C; i++) {
      const k = j * 2 * GCOLS + i * 2;
      const v = (green[k] + green[k + 1] + green[k + GCOLS] + green[k + GCOLS + 1]) / 4;
      hold = (hold << 4) | Math.round(Math.min(1, Math.max(0, v)) * 15);
      bits += 4;
      while (bits >= 6) {
        bits -= 6;
        out += CODE[(hold >> bits) & 63];
      }
      hold &= (1 << bits) - 1;
    }
  if (bits) out += CODE[(hold << (6 - bits)) & 63];
  return out;
}

export function unpackGreen(text: string): Float32Array {
  const out = new Float32Array(GCOLS * GROWS);
  if (text.length !== Math.ceil((HALF_C * HALF_R * 4) / 6)) return out;
  let hold = 0;
  let bits = 0;
  let at = 0;
  for (let j = 0; j < HALF_R; j++)
    for (let i = 0; i < HALF_C; i++) {
      while (bits < 4) {
        hold = (hold << 6) | Math.max(0, CODE.indexOf(text[at++]));
        bits += 6;
      }
      bits -= 4;
      const v = ((hold >> bits) & 15) / 15;
      hold &= (1 << bits) - 1;
      const k = j * 2 * GCOLS + i * 2;
      out[k] = out[k + 1] = out[k + GCOLS] = out[k + GCOLS + 1] = v;
    }
  return out;
}
