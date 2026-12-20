/**
 * The courtyard: an old Newari chowk seen from above, 1000 x 1000 units.
 * Houses with tiled roofs close it in, a small pagoda temple stands on a
 * stepped plinth in the middle, a sunken stone water spout (hiti) sits in
 * the south-west, and two alleys lead out.
 *
 * The renderer draws the buildings from BLOCKS; the rules only need SPOTS,
 * the places where a prop (or a disguised player) can be.
 */

export const WORLD = { width: 1000, height: 1000 } as const;

export type Zone = "roof" | "steps" | "ground" | "water" | "alley";

export const KINDS = ["pot", "pigeon", "dog", "basket", "cat", "lamp"] as const;
export type Kind = (typeof KINDS)[number];

export const KIND_NAMES: Record<Kind, string> = {
  pot: "Clay pot",
  pigeon: "Pigeon",
  dog: "Sleeping dog",
  basket: "Doko basket",
  cat: "Cat",
  lamp: "Brass lamp",
};

export function isKind(k: unknown): k is Kind {
  return (KINDS as readonly unknown[]).includes(k);
}

/** What can be in each kind of place, and how often decoys are that thing. */
export const ZONE_KINDS: Record<Zone, readonly { kind: Kind; weight: number }[]> = {
  roof: [
    { kind: "pigeon", weight: 7 },
    { kind: "cat", weight: 3 },
  ],
  steps: [
    { kind: "pigeon", weight: 4 },
    { kind: "lamp", weight: 3 },
    { kind: "pot", weight: 2 },
    { kind: "dog", weight: 2 },
  ],
  ground: [
    { kind: "pigeon", weight: 4 },
    { kind: "pot", weight: 3 },
    { kind: "basket", weight: 3 },
    { kind: "dog", weight: 2 },
  ],
  water: [
    { kind: "pot", weight: 6 },
    { kind: "pigeon", weight: 2 },
  ],
  alley: [
    { kind: "dog", weight: 4 },
    { kind: "basket", weight: 3 },
    { kind: "cat", weight: 2 },
    { kind: "pot", weight: 2 },
  ],
};

/** How likely a decoy is to be in a spot of each zone when a round starts. */
export const ZONE_FILL: Record<Zone, number> = {
  roof: 0.5,
  steps: 0.55,
  ground: 0.5,
  water: 0.7,
  alley: 0.6,
};

export function kindsFor(zone: Zone): Kind[] {
  return ZONE_KINDS[zone].map((k) => k.kind);
}

export interface Spot {
  id: number;
  x: number;
  y: number;
  zone: Zone;
}

const RAW: [number, number, Zone][] = [
  // North house roof
  [110, 95, "roof"],
  [290, 80, "roof"],
  [470, 110, "roof"],
  [650, 85, "roof"],
  [830, 100, "roof"],
  [950, 135, "roof"],
  // West house roof
  [85, 320, "roof"],
  [70, 500, "roof"],
  [95, 690, "roof"],
  // East house roofs
  [920, 300, "roof"],
  [905, 480, "roof"],
  [915, 880, "roof"],
  // South house roofs
  [150, 945, "roof"],
  [420, 950, "roof"],
  // Top of the pagoda
  [500, 430, "roof"],
  // Temple steps
  [395, 330, "steps"],
  [605, 330, "steps"],
  [395, 540, "steps"],
  [605, 540, "steps"],
  [500, 572, "steps"],
  [500, 300, "steps"],
  // The sunken water spout
  [245, 720, "water"],
  [325, 755, "water"],
  [270, 815, "water"],
  // Alleys
  [885, 705, "alley"],
  [960, 720, "alley"],
  [600, 925, "alley"],
  [655, 975, "alley"],
  // Open courtyard
  [235, 250, "ground"],
  [380, 225, "ground"],
  [640, 240, "ground"],
  [770, 285, "ground"],
  [250, 440, "ground"],
  [760, 430, "ground"],
  [225, 575, "ground"],
  [310, 600, "ground"],
  [700, 600, "ground"],
  [450, 680, "ground"],
  [565, 760, "ground"],
  [785, 815, "ground"],
  [430, 835, "ground"],
];

export const SPOTS: readonly Spot[] = RAW.map(([x, y, zone], id) => ({ id, x, y, zone }));

export function distance(a: number, b: number): number {
  const p = SPOTS[a],
    q = SPOTS[b];
  return Math.hypot(p.x - q.x, p.y - q.y);
}

export function isSpot(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n < SPOTS.length;
}

/** Buildings and other fixed shapes, for drawing only. */
export interface Block {
  kind: "house" | "plinth" | "temple" | "hiti" | "alley" | "chaitya";
  x: number;
  y: number;
  w: number;
  h: number;
  /** Roof ridge direction for houses. */
  ridge?: "h" | "v";
  /** Sides that face the open courtyard or an alley (eaves and shadows go there). */
  faces?: ("n" | "s" | "e" | "w")[];
}

export const BLOCKS: readonly Block[] = [
  { kind: "alley", x: 830, y: 640, w: 170, h: 140 },
  { kind: "alley", x: 560, y: 870, w: 140, h: 130 },
  { kind: "house", x: 0, y: 0, w: 1000, h: 190, ridge: "h", faces: ["s"] },
  { kind: "house", x: 0, y: 190, w: 170, h: 690, ridge: "v", faces: ["e"] },
  { kind: "house", x: 830, y: 190, w: 170, h: 450, ridge: "v", faces: ["w", "s"] },
  { kind: "house", x: 830, y: 780, w: 170, h: 220, ridge: "v", faces: ["w", "n"] },
  { kind: "house", x: 0, y: 880, w: 560, h: 120, ridge: "h", faces: ["n", "e"] },
  { kind: "house", x: 700, y: 880, w: 130, h: 120, ridge: "h", faces: ["n", "w"] },
  { kind: "hiti", x: 195, y: 670, w: 175, h: 185 },
  { kind: "chaitya", x: 300, y: 300, w: 50, h: 50 },
  { kind: "chaitya", x: 690, y: 700, w: 50, h: 50 },
  { kind: "plinth", x: 370, y: 285, w: 260, h: 305 },
  { kind: "temple", x: 425, y: 355, w: 150, h: 150 },
];
