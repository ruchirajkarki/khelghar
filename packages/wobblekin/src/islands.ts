/** The islands, in sailing order. Each one asks for a different body. */
import { buildCourse, type Course, type Piece } from "./course";
import { hashText, makeRng, type Rng } from "./random";

export interface Island {
  id: string;
  name: string;
  /** What the place asks for, said once on arrival. */
  ask: string;
  look: "meadow" | "wood" | "dune" | "reed" | "burrow" | "cliff" | "ridge" | "nest";
  egg?: boolean;
  /** Genes of the creature found waiting on the beach. Its body suits the place; its rhythm doesn't yet. */
  stray?: string;
  /** Seconds for the silver and gold ribbons. */
  silver: number;
  gold: number;
  pieces: readonly Piece[];
}

export const ISLANDS: readonly Island[] = [
  {
    id: "first-shore",
    name: "First Shore",
    ask: "Nobody here has walked before. Get one of them to the flag.",
    look: "meadow",
    silver: 22,
    gold: 15,
    pieces: [{ kind: "flat", long: 15 }],
  },
  {
    id: "log-wood",
    stray: "VEKZTP9HC7RQRNKQ6J3P7KDJJBNT",
    name: "Log Wood",
    ask: "Logs lie across the path. Long legs step over; round bellies roll.",
    look: "wood",
    silver: 24,
    gold: 17,
    pieces: [
      { kind: "flat", long: 3 },
      { kind: "log", high: 0.2 },
      { kind: "flat", long: 3 },
      { kind: "log", high: 0.3 },
      { kind: "flat", long: 3 },
      { kind: "log", high: 0.36 },
      { kind: "flat", long: 1.2 },
      { kind: "log", high: 0.42 },
      { kind: "flat", long: 3 },
    ],
  },
  {
    id: "long-dune",
    stray: "40DTPZRTWY0YT5SG8B677HYZSPHV",
    name: "Long Dune",
    ask: "Loose sand, uphill. Big feet hold; small feet slide back.",
    look: "dune",
    silver: 26,
    gold: 18,
    pieces: [
      { kind: "flat", long: 1.5 },
      { kind: "dune", high: 0.8, long: 8 },
      { kind: "flat", long: 1 },
      { kind: "dune", high: 1.25, long: 10 },
    ],
  },
  {
    id: "reed-water",
    stray: "1NW0STZ9J238VJPCCX401F7C01EJ",
    name: "Reed Water",
    ask: "Too deep to wade. Light bodies float, and big feet paddle.",
    look: "reed",
    silver: 26,
    gold: 18,
    pieces: [
      { kind: "flat", long: 2 },
      { kind: "stream", long: 5, deep: 0.7 },
      { kind: "flat", long: 2.5 },
      { kind: "stream", long: 7, deep: 1.2 },
      { kind: "flat", long: 1.5 },
    ],
  },
  {
    id: "low-burrow",
    stray: "0T0HD9SYFYWHFBP70DKJ8MBS7CV6",
    name: "Low Burrow",
    ask: "The roof keeps getting lower. Be short, or be squashy.",
    look: "burrow",
    silver: 24,
    gold: 16,
    pieces: [
      { kind: "flat", long: 2 },
      { kind: "tunnel", long: 4, roof: 1.42 },
      { kind: "flat", long: 1.5 },
      { kind: "tunnel", long: 5, roof: 1.26 },
      { kind: "flat", long: 1.5 },
      { kind: "tunnel", long: 5, roof: 1.12 },
      { kind: "flat", long: 1 },
    ],
  },
  {
    id: "broken-causeway",
    stray: "Z3AM4NMP289ZTHQNPZTF1F56EQB6",
    name: "Broken Causeway",
    ask: "Pieces of the path are missing. Leap, or be long enough to bridge.",
    look: "cliff",
    silver: 22,
    gold: 15,
    pieces: [
      { kind: "flat", long: 3.5 },
      { kind: "gap", wide: 0.5 },
      { kind: "flat", long: 4 },
      { kind: "gap", wide: 0.75 },
      { kind: "flat", long: 4 },
      { kind: "gap", wide: 0.95 },
      { kind: "flat", long: 3 },
    ],
  },
  {
    id: "windy-ridge",
    stray: "W0QAPC1Z7W42GFCX7KZRW0ZKN2K0",
    name: "Windy Ridge",
    ask: "The wind blows in your face. Stay low and weigh something.",
    look: "ridge",
    silver: 28,
    gold: 19,
    pieces: [
      { kind: "flat", long: 1.5 },
      { kind: "wind", long: 6, force: 4 },
      { kind: "rubble", long: 3, high: 0.14 },
      { kind: "wind", long: 8, force: 5.5 },
    ],
  },
  {
    id: "egg-hill",
    stray: "Z891ZSCMWQTAZKTCT5DJX080WDZF",
    name: "Egg Hill",
    ask: "Carry the egg home on your back. Fast is fine, bumpy is not.",
    look: "nest",
    egg: true,
    silver: 26,
    gold: 18,
    pieces: [
      { kind: "flat", long: 5 },
      { kind: "rubble", long: 3, high: 0.1 },
      { kind: "flat", long: 3 },
      { kind: "dune", high: 0.9, long: 8 },
      { kind: "flat", long: 2 },
    ],
  },
];

/** The way home: three stretches, one runner each, then all three as a relay. */
export const RELAY: readonly Island[] = [
  {
    id: "home-water",
    name: "Homeward: the ford",
    ask: "First stretch. Swim the ford, then climb over the drift logs.",
    look: "reed",
    silver: 22,
    gold: 15,
    pieces: [
      { kind: "flat", long: 1.5 },
      { kind: "stream", long: 6, deep: 0.9 },
      { kind: "flat", long: 1.5 },
      { kind: "log", high: 0.2 },
      { kind: "flat", long: 1.5 },
      { kind: "log", high: 0.26 },
      { kind: "flat", long: 1 },
    ],
  },
  {
    id: "home-under",
    name: "Homeward: the old road",
    ask: "Second stretch. Under the roots, and over the breaks in the road.",
    look: "burrow",
    silver: 22,
    gold: 15,
    pieces: [
      { kind: "flat", long: 1.5 },
      { kind: "tunnel", long: 5, roof: 1.34 },
      { kind: "flat", long: 3 },
      { kind: "gap", wide: 0.5 },
      { kind: "flat", long: 3.5 },
      { kind: "gap", wide: 0.6 },
      { kind: "flat", long: 1.5 },
    ],
  },
  {
    id: "home-over",
    name: "Homeward: the last hill",
    ask: "Last stretch. Sand underfoot, wind in the face, home on the other side.",
    look: "ridge",
    silver: 24,
    gold: 17,
    pieces: [
      { kind: "flat", long: 1.5 },
      { kind: "dune", high: 0.8, long: 8 },
      { kind: "flat", long: 1.5 },
      { kind: "wind", long: 6, force: 3.6 },
      { kind: "flat", long: 1 },
    ],
  },
];

export const VOYAGE: readonly Island[] = [...ISLANDS, ...RELAY];

/**
 * Tide islands: one a day, washed up from a fixed shelf of made-up courses.
 * The tests play every one of them, so no day has an island that can't be won.
 */
export const TIDES = 28;
const TIDE_NAMES = ["Mullet", "Barnacle", "Lantern", "Saltpan", "Driftwood", "Samphire", "Limpet"];
const TIDE_ENDS = ["Skerry", "Bank", "Holm", "Spit"];

export function tideIsland(n: number): Island {
  const k = ((n % TIDES) + TIDES) % TIDES;
  const rng = makeRng(hashText(`tide-${k}`));
  const kinds = ["log", "dune", "stream", "tunnel", "gap", "wind", "rubble"] as const;
  const chosen: (typeof kinds)[number][] = [];
  while (chosen.length < 2) {
    const kind = kinds[Math.floor(rng() * kinds.length)];
    // A low roof wants the opposite body from a gap, a log or a wind: too much for one day.
    const clash = ["gap", "log", "wind"];
    if (chosen.includes(kind)) continue;
    if (kind === "tunnel" && clash.includes(chosen[0])) continue;
    if (chosen[0] === "tunnel" && clash.includes(kind)) continue;
    chosen.push(kind);
  }
  const pieces: Piece[] = [{ kind: "flat", long: 1.5 }];
  for (const kind of chosen) pieces.push(tidePiece(kind, rng), { kind: "flat", long: 2.2 });
  // Whose kind lives here (see STRANGE_EGG): the one that suits the first obstacle.
  const kinOf = {
    log: "log-wood",
    dune: "long-dune",
    stream: "reed-water",
    tunnel: "low-burrow",
    gap: "broken-causeway",
    wind: "windy-ridge",
    rubble: "egg-hill",
  } as const;
  const looks = {
    log: "wood",
    dune: "dune",
    stream: "reed",
    tunnel: "burrow",
    gap: "cliff",
    wind: "ridge",
    rubble: "meadow",
  } as const;
  return {
    id: `tide-${k}`,
    name: `${TIDE_NAMES[k % TIDE_NAMES.length]} ${TIDE_ENDS[Math.floor(k / TIDE_NAMES.length)]}`,
    ask: "Washed up this morning, gone tomorrow. Bring whoever suits it.",
    look: looks[chosen[0]],
    stray: ISLANDS.find((i) => i.id === kinOf[chosen[0]])?.stray,
    silver: 24,
    gold: 17,
    pieces,
  };
}

function tidePiece(kind: Exclude<Piece["kind"], "flat">, rng: Rng): Piece {
  const between = (lo: number, hi: number) => Math.round((lo + (hi - lo) * rng()) * 100) / 100;
  switch (kind) {
    case "log":
      return { kind, high: between(0.16, 0.28) };
    case "dune":
      return { kind, high: between(0.5, 0.8), long: 8 };
    case "stream":
      return { kind, long: between(4, 6), deep: between(0.5, 0.9) };
    case "tunnel":
      return { kind, long: between(3, 5), roof: between(1.35, 1.5) };
    case "gap":
      return { kind, wide: between(0.4, 0.65) };
    case "wind":
      return { kind, long: between(4, 6), force: between(2, 3.4) };
    case "rubble":
      return { kind, long: between(3, 5), high: between(0.08, 0.16) };
  }
}

/** The tide island for a day (YYYY-MM-DD), the same for everyone. */
export function tideOfDay(date: string): number {
  const day = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86400000);
  return Number.isFinite(day) ? day % TIDES : 0;
}

export function islandById(id: string): Island | null {
  const found = VOYAGE.find((i) => i.id === id);
  if (found) return found;
  const tide = /^tide-(\d+)$/.exec(id);
  return tide && Number(tide[1]) < TIDES ? tideIsland(Number(tide[1])) : null;
}

const built = new Map<string, Course>();
export function courseOf(island: Island): Course {
  let c = built.get(island.id);
  if (!c) {
    c = buildCourse(island.pieces, island.egg);
    built.set(island.id, c);
  }
  return c;
}

export type Ribbon = 0 | 1 | 2 | 3;
/** 1 for getting home, 2 for a silver time, 3 for a gold one. */
export const ribbonFor = (island: Island, time: number | null): Ribbon =>
  time === null ? 0 : time <= island.gold ? 3 : time <= island.silver ? 2 : 1;
