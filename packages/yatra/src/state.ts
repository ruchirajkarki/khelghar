/**
 * The whole saved game and every thing you can do in it, as pure functions:
 * act(state, action, now) gives the next state plus events for the view.
 * A future game server can run the same code to keep shared villages honest.
 */
import {
  basketSize,
  type HomeLevels,
  nextStep,
  PART_INFO,
  PARTS,
  type Part,
  startingHome,
} from "./home";
import { dist } from "./math";
import type { Region, ResourceNode } from "./region";
import { getRegion, REGIONS } from "./regions";
import {
  type Bag,
  type Cost,
  emptyBag,
  type Pose,
  RESOURCE_INFO,
  RESOURCES,
  type Resource,
} from "./types";
import { converse, type Memory, VILLAGERS } from "./villagers";
import { partPosition, REACH } from "./world";

export const SAVE_VERSION = 1;
const JOURNAL_MAX = 30;

export interface NodeState {
  /** Gathers left before it's empty. */
  left: number;
  /** When an empty node is full again (ms since 1970); 0 while not empty. */
  refillAt: number;
}

export interface YatraState {
  v: typeof SAVE_VERSION;
  region: string;
  player: Pose;
  bag: Bag;
  home: HomeLevels;
  nodes: Record<string, NodeState>;
  /** What each villager remembers about you. */
  people: Record<string, Memory>;
  journal: { at: number; text: string }[];
  stats: { gathered: Bag; built: number; startedAt: number };
}

export type Action =
  | { type: "gather"; node: string }
  | { type: "build"; part: Part }
  | { type: "talk"; villager: string }
  | { type: "give"; villager: string }
  | { type: "move"; pose: Pose };

export type YatraEvent =
  | { kind: "gathered"; resource: Resource; amount: number; full: boolean }
  | { kind: "built"; part: Part; level: number; name: string }
  | { kind: "said"; villager: string; lines: string[]; gift: Cost | null }
  | { kind: "helped"; villager: string; lines: string[]; reward: string };

export type ActResult =
  { ok: true; state: YatraState; events: YatraEvent[] } | { ok: false; error: string };

export function newGame(now: number, regionId = "bandipur"): YatraState {
  const region = getRegion(regionId);
  return {
    v: SAVE_VERSION,
    region: region.id,
    player: { ...region.spawn },
    bag: emptyBag(),
    home: startingHome(),
    nodes: {},
    people: {},
    journal: [
      {
        at: now,
        text: `You arrived in ${region.name} with nothing but a little mud hut below the bazaar street.`,
      },
    ],
    stats: { gathered: emptyBag(), built: 0, startedAt: now },
  };
}

/** Gathers left at a node right now (empty nodes refill on their own). */
export function nodeLeft(state: YatraState, node: ResourceNode, now: number) {
  const s = state.nodes[node.id];
  if (!s) return node.uses;
  if (s.left <= 0 && s.refillAt > 0 && now >= s.refillAt) return node.uses;
  return s.left;
}

export const hasAll = (bag: Bag, cost: Cost) => RESOURCES.every((r) => bag[r] >= (cost[r] ?? 0));

function spend(bag: Bag, cost: Cost): Bag {
  const out = { ...bag };
  for (const r of RESOURCES) out[r] -= cost[r] ?? 0;
  return out;
}

function addCapped(bag: Bag, items: Cost, cap: number): { bag: Bag; added: Bag } {
  const out = { ...bag };
  const added = emptyBag();
  for (const r of RESOURCES) {
    const want = items[r] ?? 0;
    const room = Math.max(0, cap - out[r]);
    added[r] = Math.min(want, room);
    out[r] += added[r];
  }
  return { bag: out, added };
}

export function costText(cost: Cost) {
  return RESOURCES.filter((r) => (cost[r] ?? 0) > 0)
    .map((r) => `${cost[r]} ${RESOURCE_INFO[r].label.toLowerCase()}`)
    .join(", ");
}

function log(state: YatraState, now: number, text: string): YatraState["journal"] {
  return [...state.journal, { at: now, text }].slice(-JOURNAL_MAX);
}

export type BuildCheck = { ok: true } | { ok: false; reason: string };

/** Can this part be built (or raised a level) now? The reason says what's missing. */
export function canBuild(state: YatraState, part: Part): BuildCheck {
  const step = nextStep(part, state.home);
  if (!step) return { ok: false, reason: "Already finished." };
  if (step.needsHouse && state.home.house < step.needsHouse) {
    return {
      ok: false,
      reason: `Needs your house to be a ${PART_INFO.house.steps[step.needsHouse - 1].name.toLowerCase()} first.`,
    };
  }
  if (step.needsHelpFrom && !state.people[step.needsHelpFrom]?.helped) {
    const v = VILLAGERS[step.needsHelpFrom];
    return { ok: false, reason: `Help ${v.name} (${v.role}) first.` };
  }
  if (!hasAll(state.bag, step.cost)) return { ok: false, reason: `Needs ${costText(step.cost)}.` };
  return { ok: true };
}

/** Do something. Distance checks use the saved player position. */
export function act(state: YatraState, action: Action, now: number): ActResult {
  const region = getRegion(state.region);
  switch (action.type) {
    case "move": {
      const { x, z, facing } = action.pose;
      if (![x, z, facing].every(Number.isFinite)) return { ok: false, error: "Bad position." };
      return { ok: true, state: { ...state, player: { x, z, facing } }, events: [] };
    }
    case "gather": {
      const node = region.nodes.find((n) => n.id === action.node);
      if (!node) return { ok: false, error: "Nothing to gather there." };
      if (dist(state.player, node) > REACH + 0.5) return { ok: false, error: "Too far away." };
      const left = nodeLeft(state, node, now);
      if (left <= 0) {
        const secs = Math.ceil((state.nodes[node.id].refillAt - now) / 1000);
        return { ok: false, error: `Nothing left here for now. Back in ${secs} s.` };
      }
      const cap = basketSize(state.home);
      if (state.bag[node.kind] >= cap)
        return {
          ok: false,
          error: `Your basket is full of ${RESOURCE_INFO[node.kind].label.toLowerCase()}.`,
        };
      const { bag, added } = addCapped(state.bag, { [node.kind]: node.yield }, cap);
      const nowLeft = left - 1;
      const nodes = {
        ...state.nodes,
        [node.id]: { left: nowLeft, refillAt: nowLeft <= 0 ? now + node.refillMs : 0 },
      };
      const gathered = {
        ...state.stats.gathered,
        [node.kind]: state.stats.gathered[node.kind] + added[node.kind],
      };
      return {
        ok: true,
        state: { ...state, bag, nodes, stats: { ...state.stats, gathered } },
        events: [
          {
            kind: "gathered",
            resource: node.kind,
            amount: added[node.kind],
            full: bag[node.kind] >= cap,
          },
        ],
      };
    }
    case "build": {
      if (!PARTS.includes(action.part)) return { ok: false, error: "Unknown building." };
      if (dist(state.player, region.home) > region.home.radius + REACH)
        return { ok: false, error: "Go to your plot to build." };
      const check = canBuild(state, action.part);
      if (!check.ok) return { ok: false, error: check.reason };
      const step = nextStep(action.part, state.home)!;
      const home = { ...state.home, [action.part]: step.level };
      const next: YatraState = {
        ...state,
        bag: spend(state.bag, step.cost),
        home,
        stats: { ...state.stats, built: state.stats.built + 1 },
      };
      // A new house or shed can't land on top of you: step out to the path.
      const pos = partPosition(region, action.part);
      if (dist(state.player, pos) < 3.2) next.player = { ...region.spawn };
      next.journal = log(next, now, `You built: ${step.name}.`);
      return {
        ok: true,
        state: next,
        events: [{ kind: "built", part: action.part, level: step.level, name: step.name }],
      };
    }
    case "talk": {
      const spot = region.villagers.find((v) => v.id === action.villager);
      const def = VILLAGERS[action.villager];
      if (!spot || !def) return { ok: false, error: "Nobody here by that name." };
      if (dist(state.player, spot) > REACH + 0.5) return { ok: false, error: "Too far away." };
      const before = state.people[def.id];
      const talk = converse(def, before, state.home, now);
      const next: YatraState = { ...state, people: { ...state.people, [def.id]: talk.memory } };
      if (talk.gift) next.bag = addCapped(next.bag, talk.gift, basketSize(next.home)).bag;
      if (!before) next.journal = log(next, now, `You met ${def.name}, who ${def.role}.`);
      return {
        ok: true,
        state: next,
        events: [{ kind: "said", villager: def.id, lines: talk.lines, gift: talk.gift }],
      };
    }
    case "give": {
      const spot = region.villagers.find((v) => v.id === action.villager);
      const def = VILLAGERS[action.villager];
      const mem = state.people[action.villager];
      if (!spot || !def) return { ok: false, error: "Nobody here by that name." };
      if (!mem) return { ok: false, error: `Say namaste to ${def.name} first.` };
      if (mem.helped) return { ok: false, error: "You've already helped." };
      if (dist(state.player, spot) > REACH + 0.5) return { ok: false, error: "Too far away." };
      if (!hasAll(state.bag, def.request.want))
        return { ok: false, error: `You need ${costText(def.request.want)}.` };
      const next: YatraState = {
        ...state,
        bag: spend(state.bag, def.request.want),
        people: {
          ...state.people,
          [def.id]: {
            ...mem,
            helped: true,
            friendship: Math.min(100, mem.friendship + 25),
            lastAt: now,
          },
        },
      };
      next.journal = log(next, now, def.request.reward);
      return {
        ok: true,
        state: next,
        events: [
          {
            kind: "helped",
            villager: def.id,
            lines: [def.request.thanks],
            reward: def.request.reward,
          },
        ],
      };
    }
  }
}

// ---- what's in reach ----

export type Target =
  | {
      kind: "node";
      id: string;
      label: string;
      x: number;
      z: number;
      resource: Resource;
      left: number;
    }
  | { kind: "villager"; id: string; label: string; x: number; z: number }
  | { kind: "spot"; id: string; label: string; x: number; z: number; href: string }
  | { kind: "home"; id: "home"; label: string; x: number; z: number };

/** The nearest thing you can use from where you stand, if any. */
export function targetAt(state: YatraState, region: Region, now: number): Target | null {
  const p = state.player;
  let best: Target | null = null;
  let bestD = REACH;
  const consider = (t: Target) => {
    const d = dist(p, t);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  };
  for (const n of region.nodes)
    consider({
      kind: "node",
      id: n.id,
      label: n.label,
      x: n.x,
      z: n.z,
      resource: n.kind,
      left: nodeLeft(state, n, now),
    });
  for (const v of region.villagers)
    consider({ kind: "villager", id: v.id, label: VILLAGERS[v.id]?.name ?? v.id, x: v.x, z: v.z });
  for (const s of region.spots)
    consider({ kind: "spot", id: s.id, label: s.label, x: s.x, z: s.z, href: s.href });
  if (!best && dist(p, region.home) < region.home.radius) {
    return { kind: "home", id: "home", label: "Build at home", x: region.home.x, z: region.home.z };
  }
  return best;
}

// ---- save checking ----

const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** Is this a save we can load? Checks shapes and ranges so a damaged save can't break the game. */
export function isYatraState(x: unknown): x is YatraState {
  if (!isObj(x) || x.v !== SAVE_VERSION || typeof x.region !== "string" || !(x.region in REGIONS))
    return false;
  const p = x.player;
  if (!isObj(p) || !isNum(p.x) || !isNum(p.z) || !isNum(p.facing)) return false;
  const bagOk = (b: unknown) =>
    isObj(b) &&
    RESOURCES.every((r) => isNum(b[r]) && (b[r] as number) >= 0 && (b[r] as number) <= 1e6);
  if (!bagOk(x.bag)) return false;
  const h = x.home;
  if (
    !isObj(h) ||
    !PARTS.every(
      (part) =>
        isNum(h[part]) &&
        (h[part] as number) >= 0 &&
        (h[part] as number) <= PART_INFO[part].steps.length,
    )
  )
    return false;
  if ((h.house as number) < 1) return false;
  if (
    !isObj(x.nodes) ||
    !Object.values(x.nodes).every((n) => isObj(n) && isNum(n.left) && isNum(n.refillAt))
  )
    return false;
  if (!isObj(x.people)) return false;
  for (const m of Object.values(x.people)) {
    if (
      !isObj(m) ||
      !isNum(m.talks) ||
      !isNum(m.firstAt) ||
      !isNum(m.lastAt) ||
      !isNum(m.friendship)
    )
      return false;
    if (typeof m.helped !== "boolean" || !isNum(m.sawHouse) || !isNum(m.sawHome)) return false;
  }
  if (
    !Array.isArray(x.journal) ||
    !x.journal.every((j) => isObj(j) && isNum(j.at) && typeof j.text === "string")
  )
    return false;
  const s = x.stats;
  if (!isObj(s) || !bagOk(s.gathered) || !isNum(s.built) || !isNum(s.startedAt)) return false;
  return true;
}
