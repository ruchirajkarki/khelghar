import { SLOTS } from "./constants";
import type { Recording } from "./recording";
import type { RoomDef } from "./room";
import { type Actor, World, type WorldEvent } from "./world";

/** Everything needed to draw one moment. Frames are kept, so a run can be played backwards. */
export interface Frame {
  t: number;
  actors: {
    slot: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    face: 1 | -1;
    held: number;
    charge: number;
    reaching: boolean;
    air: boolean;
    lost: boolean;
    out: boolean;
  }[];
  cogs: { x: number; y: number; holder: number; seated: boolean; out: boolean }[];
  solids: { x: number; y: number; h: number; gone: boolean; timer: number }[];
  /** Signals that are on. */
  on: string[];
  /** Letters of the plates that are down. */
  down: string[];
  /** Steps left on each lever, by letter. */
  levers: Record<string, number>;
}

export function snapshot(w: World): Frame {
  return {
    t: w.t,
    actors: w.actors.map((a) => ({
      slot: a.slot,
      x: a.x,
      y: a.y,
      vx: a.vx,
      vy: a.vy,
      face: a.face,
      held: a.held,
      charge: a.charge,
      reaching: a.held < 0 && !!(a.keys & 8),
      air: a.base.on === "air",
      lost: a.lost,
      out: a.out,
    })),
    cogs: w.cogs.map(({ x, y, holder, seated, out }) => ({ x, y, holder, seated, out })),
    solids: w.solids.map(({ x, y, h, gone, timer }) => ({ x, y, h, gone, timer })),
    on: [...w.on],
    down: [...w.down].map((p) => p.letter),
    levers: Object.fromEntries([...w.levers].map(([p, n]) => [p.letter, n])),
  };
}

/** What someone is up to on one step, for the strip that shows its plan. */
export const DOING = { nothing: 0, still: 1, walking: 2, air: 3, plate: 4, lost: 5 } as const;
export interface PlanMark {
  t: number;
  kind: "throw" | "catch" | "take" | "drop" | "lever" | "socket" | "out";
}
export interface Plan {
  doing: number[];
  marks: PlanMark[];
}
const MARKED = new Set(["throw", "catch", "take", "drop", "lever", "socket", "out"]);

/**
 * ready: nothing moves until you do. running: your life, with the copies.
 * over: it ended by itself (time ran out, or you fell). won: someone got out.
 */
export type Phase = "ready" | "running" | "over" | "won";

/** Runs shorter than this are slips of the thumb, not worth keeping. */
const TOO_SHORT = 12;

/** One visit to a room: which of you are recorded, whose turn it is, and the run in progress. */
export class Session {
  recordings: (Recording | null)[] = new Array(SLOTS).fill(null);
  /** The one you are about to be (0 to 4), or -1 to only watch. */
  slot = 0;
  phase: Phase = "ready";
  world!: World;
  frames: Frame[] = [];
  /** What happened on the way to each frame, so the dance can be heard again. */
  heard: (readonly WorldEvent[])[] = [];
  plans: (Plan | null)[] = new Array(SLOTS).fill(null);
  private keys: number[] = [];
  private path: number[] = [];
  private oldPlan: Plan | null = null;

  constructor(readonly def: RoomDef) {
    this.reset();
  }

  get ticks() {
    return this.world.room.ticks;
  }
  /** How many of you there are, counting the one playing. */
  get copies() {
    return this.recordings.filter((r, i) => r && i !== this.slot).length + (this.slot < 0 ? 0 : 1);
  }
  get full() {
    return this.recordings.every(Boolean);
  }

  /** One step. Returns what happened, for the sounds. The array is reused. */
  step(keys: number): readonly WorldEvent[] {
    if (this.phase === "ready") {
      if (!keys) return [];
      this.phase = "running";
      if (this.slot >= 0) {
        this.oldPlan = this.plans[this.slot];
        this.plans[this.slot] = { doing: [], marks: [] };
      }
    }
    if (this.phase !== "running") return [];
    const w = this.world;
    w.step(this.slot < 0 ? 0 : keys);
    const me = this.slot < 0 ? undefined : w.actor(this.slot);
    if (me) {
      this.keys.push(keys);
      this.path.push(me.x, me.y);
    }
    this.frames.push(snapshot(w));
    this.heard.push(w.events.slice());
    this.note(w);
    if (w.wonBy >= 0) {
      this.keep();
      this.phase = "won";
    } else if (w.t >= this.ticks || me?.out) this.phase = "over";
    return w.events;
  }

  /** Write down what everyone is doing, over what they did on this step the last time. */
  private note(w: World) {
    const t = w.t - 1;
    for (const a of w.actors) {
      this.plans[a.slot] ??= { doing: [], marks: [] };
      const plan = this.plans[a.slot]!;
      plan.doing[t] = doing(w, a);
      if (plan.marks.some((m) => m.t === t)) plan.marks = plan.marks.filter((m) => m.t !== t);
    }
    for (const e of w.events)
      if (e.slot >= 0 && MARKED.has(e.kind))
        this.plans[e.slot]?.marks.push({ t, kind: e.kind as PlanMark["kind"] });
  }

  private keep() {
    if (this.slot >= 0) this.recordings[this.slot] = { keys: this.keys, path: this.path };
  }

  /**
   * End this life and go back to the start. A run worth keeping becomes a copy
   * and the next free one of you is up; a fall or a slip is simply forgotten.
   */
  rewind(): { kept: boolean } {
    const fell = this.slot >= 0 && !!this.world.actor(this.slot)?.out;
    const kept = this.slot >= 0 && this.phase !== "ready" && !fell && this.keys.length >= TOO_SHORT;
    if (kept) {
      this.keep();
      this.slot = this.nextFree();
    } else if (this.slot >= 0 && this.phase !== "ready") this.plans[this.slot] = this.oldPlan;
    this.reset();
    return { kept };
  }

  private nextFree() {
    return this.recordings.indexOf(null);
  }

  /** Be this one next: a new one, or an old one over again (kept until the new run is). */
  pick(slot: number) {
    this.slot = slot;
    this.reset();
  }

  /** Forget one copy. */
  wipe(slot: number) {
    this.recordings[slot] = null;
    this.plans[slot] = null;
    this.slot = slot;
    this.reset();
  }

  private reset() {
    this.world = new World(this.def, this.recordings, this.slot);
    this.frames = [snapshot(this.world)];
    this.heard = [[]];
    this.keys = [];
    this.path = [];
    this.phase = "ready";
  }
}

function doing(w: World, a: Actor): number {
  if (a.out) return DOING.nothing;
  if (a.lost) return DOING.lost;
  if (a.base.on === "air") return DOING.air;
  for (const p of w.down)
    if (
      p.def.kind === "plate" &&
      a.y === p.y * 1024 &&
      a.x < (p.x + p.w) * 1024 &&
      a.x + a.w > p.x * 1024
    )
      return DOING.plate;
  return Math.abs(a.vx) > 20 ? DOING.walking : DOING.still;
}
