/** Who needs fetching, and what they are like about it. */
import type { FolkDef } from "./place";
import { copy, type Vec, vec } from "./vec";

export type FolkKind =
  | "baker"
  | "granny"
  | "twin"
  | "pianist"
  | "actor"
  | "sailor"
  | "builder"
  | "driver"
  | "cat"
  | "tortoise"
  | "spark";

export interface FolkStats {
  /** Of the push you keep while carrying them. */
  weight: number;
  tall: number;
  /** Seconds they will put up with being next to a flame. */
  nerve: number;
}

export const FOLK: Record<FolkKind, FolkStats> = {
  baker: { weight: 0.86, tall: 1.6, nerve: 34 },
  granny: { weight: 0.92, tall: 1.45, nerve: 40 },
  twin: { weight: 0.95, tall: 1.0, nerve: 34 },
  pianist: { weight: 0.88, tall: 1.75, nerve: 40 },
  actor: { weight: 0.88, tall: 1.7, nerve: 30 },
  sailor: { weight: 0.86, tall: 1.7, nerve: 36 },
  builder: { weight: 0.86, tall: 1.7, nerve: 36 },
  driver: { weight: 0.88, tall: 1.65, nerve: 40 },
  cat: { weight: 0.985, tall: 0.4, nerve: 45 },
  tortoise: { weight: 0.9, tall: 0.35, nerve: 1e9 },
  spark: { weight: 0.98, tall: 0.45, nerve: 1e9 },
};

export type FolkState =
  | "wait"
  /** Hidden until you come close. */
  | "hide"
  | "held"
  | "thrown"
  /** Sat down where they landed. */
  | "sit"
  /** A cat on its way to the next perch. */
  | "dash"
  | "safe"
  /** Got themselves out, sooty and cross. */
  | "cross";

export class Folk {
  readonly id: number;
  readonly def: FolkDef;
  readonly stats: FolkStats;
  p: Vec;
  v = vec();
  yaw: number;
  state: FolkState;
  /** 1 calm, 0 has had enough. */
  nerve = 1;
  /** Soot, 0 to 1. */
  soot = 0;
  wet = 0;
  bumps = 0;
  /** Seconds in this state. */
  t = 0;
  /** What they are waiting for has been done. */
  content: boolean;
  perch = 0;
  home: Vec;

  constructor(id: number, def: FolkDef) {
    this.id = id;
    this.def = def;
    this.stats = FOLK[def.kind];
    this.p = { ...def.at };
    this.home = { ...def.at };
    this.yaw = def.yaw ?? 0;
    this.state = def.kind === "twin" ? "hide" : "wait";
    this.content = !def.wants;
  }

  get out() {
    return this.state === "safe" || this.state === "cross";
  }

  go(state: FolkState) {
    this.state = state;
    this.t = 0;
  }

  put(p: Vec) {
    copy(this.p, p);
  }
}
