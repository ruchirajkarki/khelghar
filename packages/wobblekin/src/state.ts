/** A player's whole voyage: who has been born, who is in camp, which islands are done. */
import { CLUTCH, child, clutch } from "./breed";
import { packGenes, unpackGenes } from "./code";
import { clampGene, GENE_INDEX, GENES, type GeneName, type Genome } from "./genes";
import { ISLANDS, type Island, islandById, RELAY, VOYAGE } from "./islands";
import { childName, freshName, type Name } from "./names";
import { hashText, makeRng } from "./random";
import type { Result } from "./trial";

export const CAMP_SIZE = 6;
/** How many creatures are remembered. The oldest unremarkable ones wander off for good. */
export const MEMORY = 110;
/** On an island nobody has won yet, every so many nests hold a strange egg. */
export const STRANGE_EGG = 3;
export const CLAY_MAX = 12;
export const CLAY_PER_RACE = 4;

export interface Kin {
  id: number;
  genes: string;
  name: Name;
  /** 0 for the first six and for strays. */
  gen: number;
  mum: number | null;
  dad: number | null;
  /** Island it was born on or found on. */
  from: string;
  /** Shaped by hand since it hatched. */
  clay?: boolean;
  /** Best go on each island: how far, and the time if it got home. */
  runs: Record<string, { far: number; time: number | null }>;
}

export interface Win {
  time: number;
  genes: string;
  name: Name;
  /** The kin's id, while it is still remembered. */
  kin: number;
  /** Nests made on the island before the first one got home. */
  nests: number;
}

export interface State {
  v: 1;
  seed: number;
  next: number;
  island: string;
  kin: Kin[];
  camp: number[];
  /** Nests made on each island so far. */
  nests: Record<string, number>;
  wins: Record<string, Win>;
  clay: number;
  races: number;
  /** Islands whose stray has joined. */
  met: string[];
  /** Best relay time, all three stretches together. */
  relay: number | null;
}

/** The six found asleep on First Shore. None of them can walk as far as the flag. */
export const STARTERS: readonly { genes: string; name: Name }[] = [
  { genes: "SSJJW5Z4Z20ZVSRAW6YXT2K29QBZ", name: [0, 6] },
  { genes: "509S4EZX9SR8QTV4QA4Z9DSM46AP", name: [2, 2] },
  { genes: "2ZZNHW2NSGDJRFCR1TF0SREBWCAH", name: [14, 27] },
  { genes: "A8G4T0110BVCCV4Q346B6BFV2J7P", name: [26, 1] },
  { genes: "Q83XZTEHH1B0Q0H9ZJTA1CQ6JDCK", name: [23, 24] },
  { genes: "Q5X63C9ZG2FQ0JSGNC6Y9R8FYPRS", name: [5, 22] },
];

export function newGame(seed: number): State {
  const kin = STARTERS.map(
    (s, i): Kin => ({
      id: i + 1,
      genes: s.genes,
      name: s.name,
      gen: 0,
      mum: null,
      dad: null,
      from: ISLANDS[0].id,
      runs: {},
    }),
  );
  return {
    v: 1,
    seed: seed >>> 0,
    next: kin.length + 1,
    island: ISLANDS[0].id,
    kin,
    camp: kin.map((k) => k.id),
    nests: {},
    wins: {},
    clay: CLAY_MAX,
    races: 0,
    met: [ISLANDS[0].id],
    relay: null,
  };
}

export const genomeOf = (k: { genes: string }): Genome => unpackGenes(k.genes) as Genome;
export const kinById = (s: State, id: number | null) => s.kin.find((k) => k.id === id) ?? null;
export const campOf = (s: State): Kin[] =>
  s.camp.map((id) => kinById(s, id)).filter((k) => k !== null);
export const meadowOf = (s: State): Kin[] => s.kin.filter((k) => !s.camp.includes(k.id)).reverse();
export const islandOf = (s: State): Island => islandById(s.island) ?? ISLANDS[0];

/** The first voyage island not yet won, or null when all are. */
export const nextIsland = (s: State): Island | null => VOYAGE.find((i) => !s.wins[i.id]) ?? null;
export const isOpen = (s: State, id: string): boolean => {
  if (id.startsWith("tide-")) return Boolean(s.wins[ISLANDS[0].id]) && islandById(id) !== null;
  const i = VOYAGE.findIndex((v) => v.id === id);
  return i === 0 || (i > 0 && Boolean(s.wins[VOYAGE[i - 1].id]));
};
export const relayReady = (s: State) => RELAY.every((i) => s.wins[i.id]);

const rngFor = (s: State, why: string) => makeRng(hashText(`${s.seed}:${why}`));

/** How well a creature did here, for sorting. Unraced ones come last. */
export function standing(k: Kin, island: string): number {
  const r = k.runs[island];
  return r ? (r.time === null ? r.far : 1000 - r.time) : -1;
}

/**
 * Who makes room when camp is full: the one that got least far here. Those that
 * haven't had a go yet stay, unless nobody has.
 */
export function weakest(s: State): Kin {
  const camp = campOf(s);
  const raced = camp.filter((k) => k.runs[s.island]);
  return (raced.length ? raced : camp).reduce((low, k) =>
    standing(k, s.island) <= standing(low, s.island) ? k : low,
  );
}

/** Sail to an island. The first time, its stray joins and the slowest of the brood stays behind. */
export function sail(s: State, id: string): State {
  const island = islandById(id);
  if (!island || !isOpen(s, id)) return s;
  const out: State = { ...s, island: id };
  if (!island.stray || id.startsWith("tide-") || s.met.includes(id)) return out;
  // No two in the family called the same.
  const rng = rngFor(s, `stray:${id}`);
  const known = new Set(s.kin.map((k) => k.name.join()));
  let name = freshName(rng);
  for (let tries = 0; known.has(name.join()) && tries < 40; tries++) name = freshName(rng);
  const stray: Kin = {
    id: s.next,
    genes: island.stray,
    name,
    gen: 0,
    mum: null,
    dad: null,
    from: id,
    runs: {},
  };
  const leaving = s.camp.length >= CAMP_SIZE ? weakest(s).id : -1;
  out.next = s.next + 1;
  out.met = [...s.met, id];
  out.kin = [...s.kin, stray];
  out.camp = [...s.camp.filter((c) => c !== leaving), stray.id];
  return forget(out);
}

export interface RaceEntry {
  id: number;
  result: Result;
}

/** Write down how a race went. */
export function recordRace(s: State, entries: readonly RaceEntry[]): State {
  const wins = { ...s.wins };
  const kin = s.kin.map((k) => {
    const r = entries.find((e) => e.id === k.id)?.result;
    if (!r) return k;
    const before = k.runs[s.island];
    const time =
      r.time === null ? (before?.time ?? null) : Math.min(r.time, before?.time ?? Infinity);
    if (r.time !== null && r.time < (wins[s.island]?.time ?? Infinity)) {
      wins[s.island] = {
        time: r.time,
        genes: k.genes,
        name: k.name,
        kin: k.id,
        nests: wins[s.island]?.nests ?? s.nests[s.island] ?? 0,
      };
    }
    return {
      ...k,
      runs: { ...k.runs, [s.island]: { far: Math.max(r.far, before?.far ?? 0), time } },
    };
  });
  return {
    ...s,
    kin,
    wins,
    races: s.races + 1,
    clay: Math.min(CLAY_MAX, s.clay + CLAY_PER_RACE),
  };
}

/** Two in the nest, four eggs. The pair stay in camp with their children; the rest retire. */
export function nest(s: State, mumId: number, dadId: number): State {
  const mum = kinById(s, mumId);
  const dad = kinById(s, dadId);
  if (!mum || !dad || mumId === dadId) return s;
  const count = Object.values(s.nests).reduce((a, b) => a + b, 0);
  const rng = rngFor(s, `nest:${count}`);
  const names: Name[] = [mum.name, dad.name];
  const genomes = clutch(genomeOf(mum), genomeOf(dad), rng);
  // A family that keeps missing the flag finds a strange egg in the nest now and
  // then: half one of its own, half the kind of creature that lives here.
  const here = (s.nests[s.island] ?? 0) + 1;
  const local = islandOf(s).stray;
  const strange = here % STRANGE_EGG === 0 && !s.wins[s.island] && local !== undefined;
  if (strange)
    for (let i = here >= 9 ? CLUTCH - 2 : CLUTCH - 1; i < CLUTCH; i++)
      genomes[i] = child(genomeOf({ genes: local }), genomeOf(mum), rng, 1.2);
  const kids = genomes.map((g, i): Kin => {
    const name = childName(mum.name, dad.name, names, rng);
    names.push(name);
    return {
      id: s.next + i,
      genes: packGenes(g),
      name,
      gen: Math.max(mum.gen, dad.gen) + 1,
      mum: mumId,
      dad: dadId,
      from: s.island,
      runs: {},
    };
  });
  return forget({
    ...s,
    next: s.next + kids.length,
    kin: [...s.kin, ...kids],
    camp: [mumId, dadId, ...kids.map((k) => k.id)],
    nests: { ...s.nests, [s.island]: here },
  });
}

/** Fetch someone from the meadow. If camp is full, `leaving` goes there instead. */
export function bringBack(s: State, id: number, leaving?: number): State {
  if (!kinById(s, id) || s.camp.includes(id)) return s;
  if (s.camp.length < CAMP_SIZE) return { ...s, camp: [...s.camp, id] };
  if (leaving === undefined || !s.camp.includes(leaving)) return s;
  return { ...s, camp: s.camp.map((c) => (c === leaving ? id : c)) };
}

/** Send one to the meadow. Two always stay, so there can be a next generation. */
export function retire(s: State, id: number): State {
  if (s.camp.length <= 2 || !s.camp.includes(id)) return s;
  return { ...s, camp: s.camp.filter((c) => c !== id) };
}

/** Parts that can be pulled about by hand, a step at a time. */
export const CLAY_GENES = [
  "length",
  "chest",
  "rump",
  "legFront",
  "legRear",
  "foot",
  "tail",
] as const satisfies readonly GeneName[];
export type ClayGene = (typeof CLAY_GENES)[number];

/** What a set of pulls would cost, in lumps of clay. */
export const clayCost = (from: Genome, to: Genome) =>
  CLAY_GENES.reduce((sum, g) => sum + Math.abs(from[GENE_INDEX[g]] - to[GENE_INDEX[g]]), 0);

/** Reshape a creature by hand. It keeps its name and family, but must race again. */
export function reshape(s: State, id: number, changes: Partial<Record<ClayGene, number>>): State {
  const k = kinById(s, id);
  if (!k) return s;
  const from = genomeOf(k);
  const to = [...from];
  for (const g of CLAY_GENES) {
    const want = changes[g];
    if (want !== undefined) to[GENE_INDEX[g]] = clampGene(want);
  }
  const cost = clayCost(from, to);
  if (cost === 0 || cost > s.clay) return s;
  const next: Kin = { ...k, genes: packGenes(to), clay: true, runs: {} };
  return { ...s, clay: s.clay - cost, kin: s.kin.map((x) => (x.id === id ? next : x)) };
}

export function recordRelay(s: State, time: number): State {
  return s.relay !== null && s.relay <= time ? s : { ...s, relay: time };
}

function forget(s: State): State {
  if (s.kin.length <= MEMORY) return s;
  const keep = new Set<number>(s.camp);
  for (const w of Object.values(s.wins)) keep.add(w.kin);
  // Grandparents of the camp stay too, so the family tree has somewhere to go.
  for (let round = 0; round < 3; round++)
    for (const k of s.kin)
      if (keep.has(k.id)) for (const p of [k.mum, k.dad]) if (p !== null) keep.add(p);
  let extra = s.kin.length - MEMORY;
  return { ...s, kin: s.kin.filter((k) => keep.has(k.id) || extra-- <= 0) };
}

const isNumber = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);
const isGenes = (x: unknown) =>
  typeof x === "string" && x.length === GENES.length && unpackGenes(x) !== null;
const isName = (x: unknown) =>
  Array.isArray(x) && x.length === 2 && x.every((n) => Number.isInteger(n) && n >= 0 && n < 32);
const isTime = (x: unknown) => x === null || (isNumber(x) && x > 0);

/** True only for a save this version can carry on with. */
export function isState(x: unknown): x is State {
  if (!isObject(x) || x.v !== 1) return false;
  if (![x.seed, x.next, x.clay, x.races].every((n) => Number.isInteger(n) && (n as number) >= 0))
    return false;
  if ((x.clay as number) > CLAY_MAX) return false;
  if (typeof x.island !== "string" || !islandById(x.island) || !isTime(x.relay)) return false;
  if (!Array.isArray(x.met) || !x.met.every((m) => typeof m === "string")) return false;
  if (!isObject(x.nests) || !Object.values(x.nests).every(isNumber)) return false;
  if (!isObject(x.wins)) return false;
  for (const w of Object.values(x.wins))
    if (
      !isObject(w) ||
      !isNumber(w.time) ||
      !isGenes(w.genes) ||
      !isName(w.name) ||
      !isNumber(w.kin) ||
      !isNumber(w.nests)
    )
      return false;
  if (!Array.isArray(x.kin) || x.kin.length > MEMORY + 60) return false;
  const ids = new Set<number>();
  for (const k of x.kin) {
    if (!isObject(k) || !Number.isInteger(k.id) || ids.has(k.id as number)) return false;
    if (!isGenes(k.genes) || !isName(k.name) || !isNumber(k.gen) || typeof k.from !== "string")
      return false;
    if (![k.mum, k.dad].every((p) => p === null || Number.isInteger(p))) return false;
    if (!isObject(k.runs)) return false;
    for (const r of Object.values(k.runs))
      if (!isObject(r) || !isNumber(r.far) || !isTime(r.time)) return false;
    ids.add(k.id as number);
  }
  if (!Array.isArray(x.camp) || x.camp.length < 2 || x.camp.length > CAMP_SIZE) return false;
  if (new Set(x.camp).size !== x.camp.length || !x.camp.every((id) => ids.has(id))) return false;
  return [...ids].every((id) => id < (x.next as number));
}
