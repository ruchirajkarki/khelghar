/**
 * Every piece of junk: how big it is, how heavy, what it's good for on a body
 * and what it does there. The models are built to exactly these sizes
 * (apps/web/scripts/art/scrapheart), so what you see is what hits.
 *
 * Each piece stands on its own axes: +Y is its long way with the business end
 * up (a hook's hook, a leg's foot), +Z is its outside face.
 */

export type SlotKind = "leg" | "arm" | "chest" | "head" | "back" | "plate";

export type Trait =
  /** Held in front, it takes the hits. */
  | "shield"
  /** Bounces: longer dashes, and what hits it is thrown back. */
  | "spring"
  /** Carries weight: a heavy body stays quick. */
  | "engine"
  /** Tears parts loose. */
  | "sharp"
  /** Burns: softens what it hits. */
  | "hot"
  /** A bigger, more frequent pulse. */
  | "loud"
  /** Rolls: quick on its feet. */
  | "wheel"
  /** The pulse stuns. */
  | "shock"
  /** So big that it changes what you are. */
  | "giant";

export interface Piece {
  id: PieceId;
  name: string;
  /** Width, height, depth in metres. */
  size: readonly [number, number, number];
  mass: number;
  hp: number;
  /** How well it serves in each place, 0 to 1. */
  fits: Partial<Record<SlotKind, number>>;
  traits: readonly Trait[];
  /** What it sounds like. */
  sound: Sound;
  /** Where the heart sits in it as a chest, as a share of its half size (default: front, middle). */
  heart?: readonly [number, number, number];
  /** Never lying about: only fighters bring them. */
  special?: boolean;
}

export type Sound =
  "sheet" | "iron" | "hollow" | "wood" | "rubber" | "spring" | "glass" | "bell" | "piano";

type Row = [
  size: [number, number, number],
  mass: number,
  hp: number,
  fits: Partial<Record<SlotKind, number>>,
  sound: Sound,
  traits?: Trait[],
  name?: string,
  more?: Partial<Piece>,
];

const table = {
  // Long things: legs, and arms with reach.
  pipe: [[0.24, 1.0, 0.24], 7, 34, { leg: 0.9, arm: 0.6 }, "hollow", [], "drain pipe"],
  exhaust: [[0.26, 1.25, 0.24], 5, 26, { leg: 0.8, arm: 0.6 }, "hollow", [], "exhaust"],
  shock: [[0.24, 0.9, 0.24], 5, 30, { leg: 1, arm: 0.3 }, "spring", ["spring"], "shock absorber"],
  girder: [[0.26, 1.2, 0.24], 14, 52, { leg: 0.85, arm: 0.75 }, "iron", [], "girder"],
  stool: [[0.42, 0.85, 0.42], 4, 22, { leg: 0.7, head: 0.2 }, "wood", [], "bar stool"],
  ladder: [[0.42, 1.7, 0.1], 5, 24, { arm: 0.65, leg: 0.4, back: 0.3 }, "hollow", [], "ladder"],
  plank: [[0.24, 1.5, 0.09], 3, 16, { arm: 0.6, leg: 0.5 }, "wood", [], "plank with nails"],
  hydrant: [
    [0.46, 0.85, 0.42],
    15,
    56,
    { leg: 0.95, arm: 0.55, head: 0.3 },
    "iron",
    [],
    "fire hydrant",
  ],
  cone: [
    [0.42, 0.7, 0.42],
    2,
    20,
    { head: 0.75, leg: 0.5, arm: 0.35 },
    "rubber",
    [],
    "traffic cone",
  ],
  lamp: [[0.4, 2.1, 0.34], 9, 34, { arm: 0.8, leg: 0.3 }, "hollow", ["shock"], "street lamp"],
  extinguisher: [
    [0.26, 0.66, 0.24],
    4,
    24,
    { arm: 0.5, leg: 0.6, plate: 0.3 },
    "hollow",
    ["loud"],
    "fire extinguisher",
  ],
  gas: [
    [0.36, 1.0, 0.36],
    9,
    34,
    { leg: 0.85, arm: 0.6, back: 0.6 },
    "bell",
    ["hot"],
    "gas bottle",
  ],
  meter: [
    [0.28, 1.25, 0.24],
    7,
    32,
    { leg: 0.7, arm: 0.65, head: 0.4 },
    "iron",
    [],
    "parking meter",
  ],
  bedpost: [[0.2, 1.15, 0.2], 4, 24, { leg: 0.85, arm: 0.6 }, "wood", [], "bedpost"],
  // Fists and blades.
  hook: [[0.6, 1.0, 0.24], 13, 50, { arm: 1 }, "iron", [], "crane hook"],
  spanner: [[0.36, 1.25, 0.12], 8, 44, { arm: 0.95, leg: 0.4 }, "iron", [], "giant spanner"],
  anchor: [[0.95, 1.25, 0.28], 17, 60, { arm: 1 }, "iron", [], "anchor"],
  sledge: [[0.44, 1.2, 0.2], 10, 40, { arm: 1 }, "iron", [], "sledgehammer"],
  sawblade: [[0.9, 0.9, 0.1], 5, 34, { arm: 0.95, plate: 0.4 }, "bell", ["sharp"], "saw blade"],
  propeller: [
    [0.95, 0.95, 0.32],
    9,
    44,
    { arm: 0.95, back: 0.4 },
    "bell",
    ["sharp"],
    "ship's propeller",
  ],
  pickaxe: [[0.85, 1.1, 0.14], 7, 36, { arm: 1 }, "iron", ["sharp"], "pickaxe"],
  digger: [[0.9, 0.85, 0.75], 18, 64, { arm: 1, head: 0.35 }, "iron", [], "digger bucket"],
  pan: [[0.42, 0.85, 0.12], 4, 34, { arm: 0.85, head: 0.2 }, "bell", ["hot"], "frying pan"],
  guitar: [[0.4, 1.1, 0.12], 3, 18, { arm: 0.8, back: 0.4 }, "wood", ["loud"], "electric guitar"],
  toaster: [
    [0.44, 0.32, 0.28],
    3,
    18,
    { arm: 0.8, head: 0.4, plate: 0.5 },
    "sheet",
    ["hot"],
    "toaster",
  ],
  drill: [[0.5, 1.15, 0.24], 10, 38, { arm: 0.95 }, "iron", ["sharp"], "road drill"],
  ball: [[0.75, 0.95, 0.75], 26, 80, { arm: 1 }, "iron", [], "wrecking ball"],
  stopsign: [[0.76, 1.7, 0.12], 6, 34, { arm: 0.9 }, "sheet", ["shield"], "stop sign"],
  bell: [
    [0.62, 0.7, 0.62],
    13,
    60,
    { arm: 0.7, head: 0.85, chest: 0.2 },
    "bell",
    ["loud"],
    "bronze bell",
  ],
  // Shields and plates.
  door: [
    [1.05, 1.0, 0.2],
    9,
    62,
    { arm: 0.9, plate: 0.6, back: 0.4 },
    "sheet",
    ["shield"],
    "car door",
  ],
  bonnet: [
    [1.25, 1.05, 0.2],
    8,
    48,
    { back: 0.9, plate: 0.6, arm: 0.5 },
    "sheet",
    ["shield"],
    "car bonnet",
  ],
  manhole: [
    [0.75, 0.75, 0.09],
    16,
    90,
    { arm: 0.8, plate: 0.75, back: 0.4 },
    "iron",
    ["shield"],
    "manhole cover",
  ],
  hubcap: [[0.44, 0.44, 0.09], 1.5, 16, { plate: 0.9, arm: 0.2 }, "bell", [], "hubcap"],
  sign: [
    [0.8, 0.72, 0.06],
    3,
    24,
    { plate: 0.85, arm: 0.5, back: 0.5 },
    "sheet",
    ["shield"],
    "road sign",
  ],
  tin: [
    [0.85, 1.15, 0.08],
    4,
    26,
    { back: 0.85, plate: 0.7, arm: 0.4 },
    "sheet",
    [],
    "corrugated iron",
  ],
  radiator: [
    [0.9, 0.72, 0.18],
    14,
    60,
    { back: 0.7, plate: 0.8, chest: 0.4 },
    "iron",
    [],
    "radiator",
  ],
  binlid: [
    [0.56, 0.56, 0.14],
    3,
    32,
    { arm: 0.7, plate: 0.8, head: 0.3 },
    "sheet",
    ["shield"],
    "bin lid",
  ],
  bumper: [[1.4, 0.26, 0.32], 6, 40, { plate: 0.7, back: 0.4 }, "sheet", [], "chrome bumper"],
  dish: [
    [0.9, 0.9, 0.36],
    5,
    28,
    { head: 0.6, arm: 0.6, plate: 0.6, back: 0.5 },
    "sheet",
    ["loud"],
    "satellite dish",
  ],
  // Bodies.
  engine: [
    [0.75, 0.75, 0.72],
    26,
    90,
    { chest: 1, back: 0.7 },
    "iron",
    ["engine"],
    "car engine",
    { heart: [0, 0, 1] },
  ],
  washer: [
    [0.72, 0.95, 0.68],
    15,
    70,
    { chest: 1 },
    "sheet",
    [],
    "washing machine",
    { heart: [0, -0.02, 0.94] },
  ],
  oven: [
    [0.74, 0.95, 0.68],
    17,
    74,
    { chest: 0.95 },
    "sheet",
    ["hot"],
    "oven",
    { heart: [0, -0.2, 0.92] },
  ],
  fridge: [
    [0.74, 1.5, 0.7],
    18,
    84,
    { chest: 0.95 },
    "sheet",
    [],
    "fridge",
    { heart: [0, 0.3, 0.98] },
  ],
  drum: [[0.62, 0.92, 0.62], 9, 54, { chest: 0.85, leg: 0.4 }, "hollow", ["loud"], "oil drum"],
  trolley: [
    [0.6, 0.98, 0.95],
    8,
    44,
    { chest: 0.8, back: 0.5 },
    "spring",
    ["wheel"],
    "shopping trolley",
    { heart: [0, 0.35, 0.1] },
  ],
  tyre: [
    [0.74, 0.74, 0.26],
    7,
    60,
    { chest: 0.45, plate: 0.8, leg: 0.6, arm: 0.4, back: 0.3 },
    "rubber",
    ["spring", "wheel"],
    "tyre",
    { heart: [0, 0, 0.3] },
  ],
  trampoline: [
    [1.4, 1.4, 0.3],
    8,
    44,
    { back: 0.7, arm: 0.6, chest: 0.6 },
    "spring",
    ["spring", "shield"],
    "trampoline",
  ],
  springs: [
    [0.95, 1.45, 0.22],
    7,
    40,
    { chest: 0.7, back: 0.7 },
    "spring",
    ["spring"],
    "bed springs",
  ],
  bath: [[0.74, 1.5, 0.56], 22, 96, { back: 0.95, chest: 0.6 }, "bell", ["shield"], "bathtub"],
  barrow: [
    [0.66, 1.3, 0.56],
    8,
    44,
    { chest: 0.6, back: 0.7, arm: 0.5 },
    "sheet",
    ["wheel"],
    "wheelbarrow",
  ],
  boiler: [[0.66, 1.45, 0.66], 20, 84, { chest: 0.95 }, "bell", ["hot"], "copper boiler"],
  vending: [
    [0.98, 1.75, 0.78],
    30,
    110,
    { chest: 0.9 },
    "sheet",
    ["shock"],
    "vending machine",
    { heart: [0, 0.15, 0.96] },
  ],
  cabinet: [
    [0.5, 1.3, 0.62],
    12,
    62,
    { chest: 0.7, leg: 0.3, arm: 0.35 },
    "sheet",
    [],
    "filing cabinet",
  ],
  car: [
    [1.5, 3.1, 1.3],
    70,
    190,
    { chest: 1 },
    "sheet",
    ["giant", "engine"],
    "little car",
    { heart: [0, 0.05, 0.95] },
  ],
  bus: [
    [2.1, 5.8, 2.1],
    150,
    340,
    { chest: 1 },
    "sheet",
    ["giant", "engine"],
    "bus",
    { heart: [0, 0.3, 0.96] },
  ],
  // Faces.
  telly: [
    [0.62, 0.56, 0.5],
    7,
    34,
    { head: 1, chest: 0.3, arm: 0.3 },
    "glass",
    ["shock"],
    "television",
  ],
  trafficlight: [
    [0.36, 0.98, 0.36],
    7,
    36,
    { head: 0.9, arm: 0.6 },
    "sheet",
    ["shock"],
    "traffic light",
  ],
  headlamp: [[0.36, 0.36, 0.3], 2, 16, { head: 0.8, plate: 0.5 }, "glass", [], "headlamp"],
  kettle: [[0.38, 0.36, 0.3], 2, 16, { head: 0.8, arm: 0.4 }, "bell", ["hot"], "kettle"],
  bucket: [[0.36, 0.36, 0.36], 2, 18, { head: 0.85, arm: 0.3 }, "sheet", [], "bucket"],
  speaker: [
    [0.48, 0.8, 0.42],
    8,
    36,
    { head: 0.6, chest: 0.5, back: 0.5 },
    "wood",
    ["loud"],
    "speaker",
  ],
  horse: [[0.4, 1.05, 0.95], 9, 46, { head: 0.9, chest: 0.3 }, "wood", [], "fairground horse"],
  clock: [
    [0.8, 0.8, 0.26],
    8,
    36,
    { head: 0.8, plate: 0.6, arm: 0.4 },
    "glass",
    ["loud"],
    "station clock",
  ],
  // Bullbar.
  carfront: [
    [1.5, 1.7, 1.05],
    45,
    170,
    { chest: 1 },
    "sheet",
    ["engine"],
    "front half of a car",
    { special: true, heart: [0, -0.7, 0.9] },
  ],
  horn: [
    [0.3, 1.0, 0.36],
    9,
    50,
    { arm: 0.8, plate: 0.5 },
    "iron",
    ["sharp"],
    "bull bar",
    { special: true },
  ],
  // The piano.
  pianocase: [
    [1.5, 1.3, 0.66],
    40,
    150,
    { chest: 1 },
    "piano",
    ["loud"],
    "piano",
    { special: true, heart: [0, 0.35, 0.95] },
  ],
  keyboard: [
    [1.35, 0.26, 0.3],
    9,
    60,
    { plate: 0.7, arm: 0.6 },
    "piano",
    ["loud"],
    "keyboard",
    { special: true },
  ],
  pianoleg: [
    [0.26, 0.85, 0.26],
    8,
    44,
    { leg: 1, arm: 0.8 },
    "wood",
    [],
    "piano leg",
    { special: true },
  ],
  pianolid: [
    [1.4, 1.0, 0.1],
    10,
    56,
    { back: 1, plate: 0.6, arm: 0.6 },
    "wood",
    ["shield"],
    "piano lid",
    { special: true },
  ],
  metronome: [[0.32, 0.5, 0.3], 3, 26, { head: 1 }, "wood", [], "metronome", { special: true }],
  // The crane.
  cranecab: [
    [1.25, 1.45, 1.35],
    40,
    150,
    { chest: 1 },
    "sheet",
    ["engine"],
    "crane cab",
    { special: true, heart: [0, 0.2, 0.9] },
  ],
  boom: [
    [0.42, 2.3, 0.42],
    16,
    70,
    { arm: 1, leg: 0.4 },
    "iron",
    [],
    "crane jib",
    { special: true },
  ],
  magnet: [[0.9, 2.2, 0.9], 22, 90, { arm: 1 }, "iron", ["loud"], "magnet arm", { special: true }],
  tracks: [
    [0.5, 0.72, 1.8],
    30,
    120,
    { leg: 1 },
    "iron",
    ["wheel"],
    "crawler track",
    { special: true },
  ],
  ballast: [[1.2, 0.8, 0.5], 28, 110, { back: 1 }, "iron", [], "counterweight", { special: true }],
  // The King.
  terrace: [
    [4.4, 5.0, 2.7],
    320,
    620,
    { chest: 1 },
    "iron",
    ["giant"],
    "terraced house",
    { special: true, heart: [0, -0.25, 0.97] },
  ],
  cottage: [
    [2.1, 2.7, 2.1],
    120,
    260,
    { arm: 1, head: 0.4 },
    "iron",
    ["giant"],
    "cottage",
    { special: true },
  ],
  spire: [
    [1.5, 3.3, 1.5],
    70,
    200,
    { head: 1 },
    "iron",
    ["loud", "giant"],
    "church spire",
    { special: true },
  ],
  chimney: [
    [1.25, 3.4, 1.25],
    110,
    280,
    { leg: 1, arm: 0.6 },
    "iron",
    ["giant"],
    "factory chimney",
    { special: true },
  ],
  watertower: [
    [1.7, 2.2, 1.7],
    60,
    160,
    { plate: 1, arm: 0.6 },
    "hollow",
    ["giant"],
    "water tower",
    { special: true },
  ],
  shopfront: [
    [2.6, 2.2, 0.6],
    60,
    180,
    { plate: 1, back: 1 },
    "wood",
    ["giant", "shield"],
    "shop front",
    { special: true },
  ],
} satisfies Record<string, Row>;

export type PieceId = keyof typeof table;

export const PIECES = Object.fromEntries(
  Object.entries(table as Record<string, Row>).map(
    ([id, [size, mass, hp, fits, sound, traits, name, more]]) => [
      id,
      { id, name: name ?? id, size, mass, hp, fits, sound, traits: traits ?? [], ...more },
    ],
  ),
) as unknown as Record<PieceId, Piece>;

export const PIECE_IDS = Object.keys(table) as PieceId[];
export const JUNK = PIECE_IDS.filter((id) => !PIECES[id].special);
export const has = (id: PieceId, trait: Trait) => PIECES[id].traits.includes(trait);
