/**
 * The animals you can meet on a Chitwan safari. Every one of them lives in
 * Chitwan National Park; the line under each says where that was checked.
 *
 * Sources (read Dec 2026):
 *  - Wikipedia, "Chitwan National Park" (en.wikipedia.org/wiki/Chitwan_National_Park):
 *    rhino, tiger, leopard (mostly at the edges of the park), sloth bear
 *    (highest density), gaur (188 to 368 between 1997 and 2016), chital,
 *    wild boar, rhesus macaque, grey langur, gharial (38 in the wild in 2003,
 *    Narayani river), mugger crocodile, peafowl on the forest floor, Bengal
 *    florican (critically endangered, grasslands), kingfishers and storks
 *    around the lakes; sal forest ~70% of the park, grassland ~20%.
 *  - BirdLife International, Chitwan National Park IBA factsheet: Bengal
 *    florican, lesser adjutant, rhino, tiger, gharial, mugger.
 *
 * Animals are photographed, never chased or harmed. Keep the facts true and
 * add a source when you add an animal.
 */

export type Rarity = "common" | "uncommon" | "rare" | "very-rare";

/** Where in the scene an animal shows up. */
export type Habitat = "trees" | "grass" | "river";

export type SpeciesId =
  | "chital"
  | "boar"
  | "macaque"
  | "langur"
  | "peafowl"
  | "kingfisher"
  | "mugger"
  | "adjutant"
  | "rhino"
  | "gaur"
  | "gharial"
  | "sloth-bear"
  | "florican"
  | "leopard"
  | "tiger";

export interface Species {
  id: SpeciesId;
  name: string;
  /** Nepali name in Devanagari, shown small under the English one (left out when not sure). */
  nepali?: string;
  rarity: Rarity;
  habitat: Habitat;
  /** Size in scene units at the middle of its band (the scene is VIEW_W x VIEW_H). */
  w: number;
  h: number;
  /** Own speed in scene units per second (+ walks with the jeep, - walks against it). */
  speed: [number, number];
  /**
   * Visible for only part of the crossing (ms), e.g. a tiger stepping out of
   * the grass or a gharial surfacing. Undefined: visible the whole crossing.
   */
  peek?: [number, number];
  /** The moment to catch. */
  pose: string;
  /** How long the pose lasts (ms, the width of the timing curve). */
  poseMs: number;
  fact: string;
}

export const POINTS: Record<Rarity, number> = {
  common: 100,
  uncommon: 250,
  rare: 500,
  "very-rare": 1000,
};

export const RARITY_LABEL: Record<Rarity, string> = {
  common: "Common",
  uncommon: "Uncommon",
  rare: "Rare",
  "very-rare": "Very rare",
};

export const SPECIES: Species[] = [
  {
    id: "chital",
    name: "Spotted deer",
    nepali: "चित्तल",
    rarity: "common",
    habitat: "grass",
    w: 97,
    h: 78,
    speed: [-25, 25],
    pose: "looks up, ears forward",
    poseMs: 800,
    fact: "Chital are the deer you meet most; sambar, muntjac and hog deer live here too.",
  },
  {
    id: "boar",
    name: "Wild boar",
    nepali: "बँदेल",
    rarity: "common",
    habitat: "grass",
    w: 94,
    h: 59,
    speed: [-40, 10],
    pose: "stops to sniff the air",
    poseMs: 700,
    fact: "Wild boars are numerous in Chitwan.",
  },
  {
    id: "macaque",
    name: "Rhesus macaque",
    nepali: "रातो बाँदर",
    rarity: "common",
    habitat: "trees",
    w: 54,
    h: 62,
    speed: [-15, 15],
    pose: "sits up on the branch",
    poseMs: 800,
    fact: "Rhesus macaques and grey langurs share Chitwan's forests.",
  },
  {
    id: "langur",
    name: "Grey langur",
    nepali: "लङ्गुर",
    rarity: "common",
    habitat: "trees",
    w: 59,
    h: 81,
    speed: [-15, 15],
    pose: "curls its long tail",
    poseMs: 800,
    fact: "Grey langurs have black faces and very long tails.",
  },
  {
    id: "peafowl",
    name: "Peacock",
    nepali: "मयूर",
    rarity: "common",
    habitat: "grass",
    w: 94,
    h: 81,
    speed: [-20, 20],
    pose: "fans its tail",
    poseMs: 900,
    fact: "Peafowl scratch for food on the forest floor.",
  },
  {
    id: "kingfisher",
    name: "Kingfisher",
    nepali: "माटीकोरे",
    rarity: "uncommon",
    habitat: "river",
    w: 40,
    h: 30,
    speed: [-260, -200],
    pose: "dives for a fish",
    poseMs: 450,
    fact: "Kingfishers, egrets and storks are everywhere around Chitwan's lakes.",
  },
  {
    id: "mugger",
    name: "Mugger crocodile",
    nepali: "मगर गोही",
    rarity: "uncommon",
    habitat: "river",
    w: 162,
    h: 46,
    speed: [0, 0],
    pose: "opens its jaws to cool off",
    poseMs: 900,
    fact: "Muggers bask on the banks of the Narayani and Rapti rivers.",
  },
  {
    id: "adjutant",
    name: "Lesser adjutant",
    rarity: "uncommon",
    habitat: "river",
    w: 62,
    h: 103,
    speed: [-10, 10],
    pose: "spreads its wings",
    poseMs: 800,
    fact: "This big, bald-headed stork is one of the threatened birds Chitwan protects.",
  },
  {
    id: "rhino",
    name: "One-horned rhino",
    nepali: "गैंडा",
    rarity: "uncommon",
    habitat: "grass",
    w: 185,
    h: 124,
    speed: [-15, 15],
    pose: "lifts its head",
    poseMs: 900,
    fact: "Most of Nepal's one-horned rhinos live in Chitwan.",
  },
  {
    id: "gaur",
    name: "Gaur",
    nepali: "गौरी गाई",
    rarity: "uncommon",
    habitat: "grass",
    w: 178,
    h: 124,
    speed: [-20, 10],
    pose: "turns to face you",
    poseMs: 800,
    fact: "Chitwan's gaur, the world's biggest wild cattle, nearly doubled from 1997 to 2016.",
  },
  {
    id: "gharial",
    name: "Gharial",
    nepali: "घडियाल",
    rarity: "rare",
    habitat: "river",
    w: 185,
    h: 32,
    speed: [-10, 10],
    peek: [2600, 3400],
    pose: "lifts its long thin snout",
    poseMs: 600,
    fact: "Only 38 wild gharials were counted in Chitwan in 2003. They eat fish.",
  },
  {
    id: "sloth-bear",
    name: "Sloth bear",
    nepali: "भालु",
    rarity: "rare",
    habitat: "grass",
    w: 124,
    h: 84,
    speed: [-30, 10],
    peek: [3800, 4800],
    pose: "stands up on its back legs",
    poseMs: 700,
    fact: "Chitwan is thought to have the highest density of sloth bears anywhere.",
  },
  {
    id: "florican",
    name: "Bengal florican",
    nepali: "खरमुजुर",
    rarity: "rare",
    habitat: "grass",
    w: 62,
    h: 70,
    speed: [-10, 10],
    peek: [2400, 3200],
    pose: "leaps up in its display",
    poseMs: 500,
    fact: "This critically endangered bustard depends on Chitwan's grasslands.",
  },
  {
    id: "leopard",
    name: "Leopard",
    nepali: "चितुवा",
    rarity: "rare",
    habitat: "trees",
    w: 130,
    h: 57,
    speed: [0, 0],
    peek: [3600, 4600],
    pose: "looks down at you",
    poseMs: 700,
    fact: "Leopards keep mostly to the edges of the park, away from the tigers.",
  },
  {
    id: "tiger",
    name: "Bengal tiger",
    nepali: "बाघ",
    rarity: "very-rare",
    habitat: "grass",
    w: 178,
    h: 97,
    speed: [-20, 0],
    peek: [2400, 3200],
    pose: "looks straight at the camera",
    poseMs: 600,
    fact: "Chitwan's tigers have grown from about 25 when protection began.",
  },
];

const BY_ID = new Map(SPECIES.map((s) => [s.id, s]));

export function getSpecies(id: SpeciesId): Species {
  const s = BY_ID.get(id);
  if (!s) throw new Error(`Unknown animal: ${id}`);
  return s;
}

export function pointsFor(id: SpeciesId): number {
  return POINTS[getSpecies(id).rarity];
}
