import { SLOTS } from "./constants";
import { packKeys, packPath, type Recording, unpackKeys, unpackPath } from "./recording";
import type { RoomDef } from "./room";
import { ROOMS } from "./rooms";

/** What you have done in one room. */
export interface RoomRecord {
  /** Fewest of you that finished it. */
  copies: number;
  /** Quickest finish, in steps. */
  ticks: number;
  /** The last dance that finished it, ready to watch again: [keys, path] for each of you. */
  dance?: ([string, string] | null)[];
}

export interface Progress {
  v: 1;
  rooms: Record<string, RoomRecord>;
}

export const newProgress = (): Progress => ({ v: 1, rooms: {} });

const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);
const isCount = (x: unknown, lo: number, hi: number): x is number =>
  Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi;

/** Read a save. Anything that doesn't make sense is left out; it never throws. */
export function readProgress(raw: unknown): Progress {
  const out = newProgress();
  if (!isObject(raw) || !isObject(raw.rooms)) return out;
  for (const { id } of ROOMS) {
    const r = Object.hasOwn(raw.rooms, id) ? raw.rooms[id] : null;
    if (!isObject(r) || !isCount(r.copies, 1, SLOTS) || !isCount(r.ticks, 1, 3600)) continue;
    const dance = readDance(r.dance);
    out.rooms[id] = { copies: r.copies, ticks: r.ticks, ...(dance && { dance }) };
  }
  return out;
}

function readDance(raw: unknown): RoomRecord["dance"] {
  if (!Array.isArray(raw) || raw.length !== SLOTS) return undefined;
  const ok = raw.every(
    (d) =>
      d === null ||
      (Array.isArray(d) &&
        d.length === 2 &&
        /^(\d+x\d{1,4} ?)*$/.test(String(d[0])) &&
        /^(-?\d+,-?\d+(x\d{1,4})? ?)*$/.test(String(d[1]))),
  );
  return ok ? (raw as RoomRecord["dance"]) : undefined;
}

export const packDance = (recs: readonly (Recording | null)[]): RoomRecord["dance"] =>
  recs.map((r) => r && [packKeys(r.keys), packPath(r.path)]);

/** Null if the saved dance is damaged. */
export function unpackDance(dance: NonNullable<RoomRecord["dance"]>): (Recording | null)[] | null {
  const recs = dance.map((d) => d && { keys: unpackKeys(d[0]), path: unpackPath(d[1]) });
  return recs.every((r) => !r || (r.path.length === 2 * r.keys.length && r.keys.length < 3600))
    ? recs
    : null;
}

/** Each room is worth three minutes on the tower clock; all twenty make the hour. */
export interface Marks {
  done: boolean;
  /** As few of you as it can be done with. */
  few: boolean;
  /** Within the quick time. */
  quick: boolean;
}
export const MARKS_IN_ALL = ROOMS.length * 3;

export function marksOf(def: RoomDef, record: RoomRecord | undefined): Marks {
  return {
    done: !!record,
    few: !!record && record.copies <= def.needs,
    quick: !!record && record.ticks <= def.par * 60,
  };
}
export const countMarks = (m: Marks) => Number(m.done) + Number(m.few) + Number(m.quick);
export const allMarks = (p: Progress) =>
  ROOMS.reduce((n, def) => n + countMarks(marksOf(def, p.rooms[def.id])), 0);

/** Add a finish to the record. The best of each kind counts, even from different goes. */
export function addFinish(
  p: Progress,
  def: RoomDef,
  finish: { copies: number; ticks: number; dance?: RoomRecord["dance"] },
): Progress {
  const old = p.rooms[def.id];
  return {
    ...p,
    rooms: {
      ...p.rooms,
      [def.id]: {
        copies: Math.min(finish.copies, old?.copies ?? SLOTS),
        ticks: Math.min(finish.ticks, old?.ticks ?? 3600),
        dance: finish.dance ?? old?.dance,
      },
    },
  };
}

/** Rooms open in order, and always two that you haven't finished, so nobody gets stuck on one. */
export function openRooms(p: Progress): Set<string> {
  const open = new Set<string>();
  let unfinished = 0;
  for (const def of ROOMS) {
    if (!p.rooms[def.id] && ++unfinished > 2) break;
    open.add(def.id);
  }
  return open;
}
