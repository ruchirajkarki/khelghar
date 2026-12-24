/** What a place is made of. Places are written with `Build` (build.ts). */
import type { Fuel } from "./fire";
import type { FolkKind } from "./folk";
import type { Vec } from "./vec";

/** Surfaces the picture knows. The rules don't care which is which. */
export type Mat =
  | "brick"
  | "stone"
  | "plaster"
  | "cobble"
  | "asphalt"
  | "paving"
  | "planks"
  | "parquet"
  | "painted"
  | "crate"
  | "tiles"
  | "slate"
  | "steel"
  | "rust"
  | "tin"
  | "concrete"
  | "velvet"
  | "canvas"
  | "marble"
  | "forest"
  | "gravel"
  | "bark"
  | "paper"
  | "brass"
  | "checker"
  | "leather";

export interface Look {
  mat: Mat;
  /** Multiplies the surface's colour, "#rrggbb". */
  tint?: string;
  /** Not drawn: a model stands here instead. */
  unseen?: boolean;
}

export interface SolidDef {
  shape: "box" | "cyl";
  c: Vec;
  h: Vec;
  yaw: number;
  tip: number;
  look: Look;
  fuel?: Fuel;
  /** Only these sides can burn: any of x X y Y z Z (small is the low side). */
  burns?: string;
  belt?: Vec;
  thin?: boolean;
  /** Breaks when sprayed hard, flown through or left by a fire. */
  glass?: boolean;
  name?: string;
}

export interface PropDef {
  model: string;
  at: Vec;
  yaw: number;
  scale: number;
  tint?: string;
}

/** A closed-in space. Smoke gathers in it and its doors feed the fire. */
export interface RoomDef {
  name: string;
  lo: Vec;
  hi: Vec;
  /** How open it is with every door shut, 0 to 1. */
  air: number;
}

export interface DoorDef {
  /** Hinge foot, the way it reaches when shut, and its size. */
  at: Vec;
  yaw: number;
  wide: number;
  tall: number;
  open: boolean;
  rooms: string[];
  /** Too heavy or locked: opens only through its wheel. */
  shut?: boolean;
  name?: string;
  look?: "door" | "shutter" | "hatch";
}

export type WheelJob =
  | { do: "door"; door: string }
  | { do: "sprinkler"; lo: Vec; hi: Vec }
  | { do: "curtain"; mover: string }
  | { do: "stop"; mover: string }
  | { do: "belt"; names: string[] };

/** A hand wheel: play the jet on it and it turns, then it does its job. */
export interface WheelDef {
  at: Vec;
  yaw: number;
  job: WheelJob;
  hint: string;
}

/** Water hanging about, waiting to be let go. */
export interface TankDef {
  at: Vec;
  /** Where it lands. */
  lo: Vec;
  hi: Vec;
  /** A bucket under a helicopter goes round these points. */
  tour?: Vec[];
  hint: string;
}

/** A floor that can only take so much water. */
export interface WeakDef {
  solid: string;
  holds: number;
}

export interface MoverDef {
  name: string;
  solids: { c: Vec; h: Vec; look: Look }[];
  /** Goes to and fro along these points, or once when told to. */
  path: Vec[];
  speed: number;
  rest: number;
  /** Waits for its wheel. */
  waits?: boolean;
  model?: string;
}

export interface FolkDef {
  kind: FolkKind;
  at: Vec;
  yaw?: number;
  name: string;
  /** Said now and then until fetched. */
  calls: string[];
  /** Won't come until something is done. */
  wants?: "bread" | "piano";
  /** Cats: where they jump to when splashed. */
  perches?: Vec[];
  secret?: boolean;
}

/** Things the jet can shove about. */
export interface LooseDef {
  model: string;
  at: Vec;
  r: number;
  heavy: number;
  yaw?: number;
  tint?: string;
  name?: string;
}

/** Something big the jet can push along the floor. */
export interface PushDef {
  name: string;
  model: string;
  at: Vec;
  h: Vec;
  yaw: number;
  heavy: number;
  /** Home and dry here. */
  goal?: { at: Vec; r: number };
}

export interface ShellDef {
  at: Vec;
  /** Seconds from catching fire to going up. */
  fuse: number;
  power: number;
  colour: string;
}

/** A sight of the thing that has been starting all this. */
export interface GlimpseDef {
  path: Vec[];
  /** Shown when you come this close to the first point, or when this many are out. */
  near?: number;
  after?: number;
  line: string;
}

export interface GustDef {
  /** Blows this way, every so many seconds, for so long. */
  v: Vec;
  every: number;
  lasts: number;
  above: number;
}

/** The fire's next idea. */
export interface WaveDef {
  /** Comes when this many are out, or at this many seconds, whichever is first. */
  saved: number;
  time: number;
  fires: { at: Vec; r: number }[];
  /** Starts with a bang here. */
  bang?: Vec;
  who?: string;
  line: string;
}

export interface Line {
  /** When it is said. */
  on: "start" | "near" | "saved" | "fires" | "wheel" | "end";
  n?: number;
  at?: Vec;
  r?: number;
  who: string;
  text: string;
}

export interface Place {
  id: string;
  name: string;
  /** One line for the town map. */
  about: string;
  lo: Vec;
  hi: Vec;
  sky: "dawn" | "day" | "dusk" | "night" | "storm";
  wind: Vec;
  start: { at: Vec; yaw: number };
  solids: SolidDef[];
  props: PropDef[];
  rooms: RoomDef[];
  doors: DoorDef[];
  wheels: WheelDef[];
  tanks: TankDef[];
  weak: WeakDef[];
  movers: MoverDef[];
  folk: FolkDef[];
  loose: LooseDef[];
  push: PushDef[];
  shells: ShellDef[];
  glimpses: GlimpseDef[];
  gusts: GustDef[];
  waves: WaveDef[];
  lines: Line[];
  hydrants: { at: Vec; hose: number }[];
  /** Foam canisters. */
  foam: Vec[];
  /** Where the two with the blanket can run. */
  blanket: Vec[];
  lamps: { at: Vec; colour: string; power: number }[];
  fires: { at: Vec; r: number }[];
  /** Water you can fall in: a box. Falling anywhere else out of the place counts too. */
  sea?: number;
  /** Seconds for the third star, and how much must still stand for the second. */
  par: number;
  keep: number;
  /** How fast fire spreads here: 1 is usual. */
  pace?: number;
  /** The last place plays by its own rule: keep the little one warm. */
  /** Only looked at (the town map): nothing burns down and nothing ends. */
  scene?: boolean;
  finale?: { lamp: Vec; warmth: Vec[] };
}
