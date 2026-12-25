/** What a fighter is made of: its places for parts, where a new part goes, and what the parts make of it. */

import { clamp, copy, copyQ, type Quat, quat, type V3, v3 } from "./math";
import { has, PIECES, type PieceId, type SlotKind, type Trait } from "./pieces";

export type Plan = "biped" | "quad" | "crane" | "chain" | "swarm";

export type SlotId =
  | "chest"
  | "head"
  | "back"
  | "armR"
  | "armL"
  | "legR"
  | "legL"
  | "hindR"
  | "hindL"
  | "shR"
  | "shL"
  | "hip"
  | "thR"
  | "thL"
  | `seg${number}`
  | `unit${number}`;

export interface Part {
  /** The same for as long as the piece exists, on a body or off it. */
  uid: number;
  id: PieceId;
  slot: SlotId;
  hp: number;
  max: number;
  /** Times it has been knocked off. */
  wear: number;
  /** Seconds it stays glowing hot. */
  heat: number;
  /** Where it is in the world. */
  p: V3;
  q: Quat;
  /** 0 to 1 while it flies the last bit into place. */
  in: number;
  from: V3;
  fromQ: Quat;
  /** Wobble in its fixing: two angles and their speeds. */
  wob: [number, number, number, number];
}

const KIND: Record<string, SlotKind> = {
  chest: "chest",
  head: "head",
  back: "back",
  armR: "arm",
  armL: "arm",
  legR: "leg",
  legL: "leg",
  hindR: "leg",
  hindL: "leg",
  shR: "plate",
  shL: "plate",
  hip: "plate",
  thR: "plate",
  thL: "plate",
};
export const kindOf = (slot: SlotId): SlotKind =>
  KIND[slot] ?? (slot.startsWith("seg") ? "chest" : "head");

export const SLOTS: Record<Plan, SlotId[]> = {
  biped: [
    "legR",
    "legL",
    "armR",
    "armL",
    "chest",
    "head",
    "shR",
    "shL",
    "back",
    "hip",
    "thR",
    "thL",
  ],
  quad: ["chest", "legR", "legL", "hindR", "hindL", "shR", "shL", "head", "back"],
  crane: ["chest", "legR", "legL", "armR", "armL", "back", "head"],
  chain: ["chest", "seg1", "seg2", "seg3", "seg4", "seg5", "seg6", "head"],
  swarm: [],
};

/** How much a body wants each kind of part next. */
const WANT: Record<SlotKind, number> = {
  arm: 1.1,
  leg: 1.05,
  chest: 1.1,
  head: 0.8,
  back: 0.7,
  plate: 0.55,
};

/** The sum of what a piece brings, for deciding whether it beats the one already there. */
export const worth = (id: PieceId) => PIECES[id].hp + PIECES[id].mass * 2;

const giant = (id: PieceId) => has(id, "giant");

/** Where a piece would go on this body, and which part it would push out. Null if it's no use. */
export function placeFor(
  parts: readonly Part[],
  plan: Plan,
  id: PieceId,
): { slot: SlotId; out: Part | null } | null {
  const piece = PIECES[id];
  let best: SlotId | null = null;
  let top = 0;
  const at = (slot: SlotId) => parts.find((p) => p.slot === slot) ?? null;
  const legs = +!!at("legR") + +!!at("legL");
  const arms = +!!at("armR") + +!!at("armL");
  for (const slot of SLOTS[plan]) {
    const kind = kindOf(slot);
    const fit = piece.fits[kind];
    if (!fit || at(slot)) continue;
    let want = WANT[kind];
    // The first few pieces make something that can stand and hit.
    if (kind === "leg" && legs === 0 && arms > 0) want += 0.35;
    if (kind === "leg" && legs === 1) want += 0.5;
    if (kind === "arm" && arms === 0) want += 0.45;
    if (kind === "plate") {
      const wide = piece.size[0] > 1.1;
      if (slot === "hip") want += wide ? 0.3 : -0.1;
      else if (wide) want -= 0.4;
      if ((slot === "thR" || slot === "thL") && (legs < 2 || piece.size[1] > 0.8)) continue;
      if ((slot === "shR" || slot === "shL") && !at("chest")) want -= 0.25;
    }
    const score = fit * want;
    if (score > top) {
      top = score;
      best = slot;
    }
  }
  if (best && top > 0.2) return { slot: best, out: null };
  // No room: a clearly better piece takes the place of a worn or lesser one.
  let out: Part | null = null;
  let gain = 1.35;
  for (const p of parts) {
    const kind = kindOf(p.slot);
    const fit = piece.fits[kind];
    if (!fit || fit < 0.6 || giant(p.id)) continue;
    const g = (worth(id) * fit) / (worth(p.id) * (0.25 + (0.75 * p.hp) / p.max));
    if (g > gain) {
      gain = g;
      out = p;
    }
  }
  return out ? { slot: out.slot, out } : null;
}

export interface Dims {
  /** Chest width, height, depth. */
  cw: number;
  ch: number;
  cd: number;
  /** Overall scale, 1 for a person-sized body. */
  s: number;
  /** Lower and upper lengths of each leg: right, left, hind right, hind left. */
  shin: number[];
  thigh: number[];
  hipH: number;
  hipW: number;
  /** Upper arm and forearm (with the piece in it): right, left. */
  upper: [number, number];
  fore: [number, number];
  mass: number;
  /** Metres a second at full stick. */
  speed: number;
  radius: number;
  height: number;
  traits: Record<Trait, number>;
}

export function dims(parts: readonly Part[], plan: Plan): Dims {
  const at = (slot: SlotId) => parts.find((p) => p.slot === slot);
  const chest = at("chest");
  const [w, h, d] = chest ? PIECES[chest.id].size : [0.56, 0.62, 0.4];
  const s = clamp(((w * h * d) / 0.4) ** 0.3, 0.75, 4.2);
  const traits = {
    shield: 0,
    spring: 0,
    engine: 0,
    sharp: 0,
    hot: 0,
    loud: 0,
    wheel: 0,
    shock: 0,
    giant: 0,
  };
  let mass = 5;
  for (const p of parts) {
    mass += PIECES[p.id].mass;
    for (const t of PIECES[p.id].traits) traits[t]++;
  }
  const legSlots: SlotId[] =
    plan === "quad" ? ["legR", "legL", "hindR", "hindL"] : ["legR", "legL"];
  const shin: number[] = [];
  const legs = legSlots.map(at);
  let reach = 0;
  for (const leg of legs) {
    const l = leg ? PIECES[leg.id].size[1] : 0.42 * s;
    shin.push(l);
    reach += l / legs.length;
  }
  // The magnet's own sinews make up the difference, so both hips sit level.
  const up = Math.max(0.3 * s + 0.12, 0.42 * reach);
  const thigh = shin.map((l) => up + (reach - l) * 0.75).map((l) => Math.max(0.16, l));
  const hipH = plan === "crane" ? 0.85 : Math.min(...shin.map((l, i) => l + thigh[i])) * 0.9;
  const upper: [number, number] = [0, 0];
  const fore: [number, number] = [0, 0];
  (["armR", "armL"] as const).forEach((slot, i) => {
    const arm = at(slot);
    upper[i] = (plan === "crane" ? 0.7 : 0.3) * s + 0.14;
    // Round things are held by the rim, long ones by the end.
    fore[i] = arm ? PIECES[arm.id].size[1] * 0.92 + 0.1 : 0.42 * s;
  });
  const bare = parts.length === 0;
  const load = mass * (traits.engine ? 0.5 : 1);
  const legQ = legs.filter(Boolean).length / legs.length;
  let speed =
    7.4 *
    Math.sqrt(60 / (60 + load)) *
    (0.82 + 0.18 * legQ) *
    (1 + 0.1 * Math.min(2, traits.wheel));
  if (bare) speed = 8.2;
  const height = bare
    ? 0.55
    : hipH + h + (at("head") ? PIECES[at("head")!.id].size[1] + 0.15 : 0.1);
  return {
    cw: w,
    ch: h,
    cd: d,
    s,
    shin,
    thigh,
    hipH,
    hipW: Math.max(0.17 * s + 0.05, w * 0.32),
    upper,
    fore,
    mass,
    speed: Math.max(3.4, speed),
    radius: bare ? 0.3 : clamp(0.24 + Math.max(w, d) * 0.5, 0.42, 2.6),
    height,
    traits,
  };
}

let next = 1;
export function makePart(id: PieceId, slot: SlotId, uid = next++, hp = PIECES[id].hp): Part {
  return {
    uid,
    id,
    slot,
    hp,
    max: PIECES[id].hp,
    wear: 0,
    heat: 0,
    p: v3(),
    q: quat(),
    in: 1,
    from: v3(),
    fromQ: quat(),
    wob: [0, 0, 0, 0],
  };
}

export function startClamp(part: Part, p: V3, q: Quat) {
  copy(part.from, p);
  copyQ(part.fromQ, q);
  copy(part.p, p);
  copyQ(part.q, q);
  part.in = 0;
}
