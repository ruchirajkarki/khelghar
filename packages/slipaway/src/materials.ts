/** Layers of the material textures. The octopus's skin reads the same layers. */
export const MAT = {
  plaster: 0,
  darkTile: 1,
  whiteTile: 2,
  steel: 3,
  paint: 4,
  wood: 5,
  concrete: 6,
  rock: 7,
  sand: 8,
  fabric: 9,
  plastic: 10,
  duct: 11,
  ice: 12,
  tar: 13,
  card: 14,
  coral: 15,
} as const;
export type Mat = (typeof MAT)[keyof typeof MAT];

/** Metres one repeat of each texture covers. */
export const REPEAT = [
  2.4, 1.6, 1.2, 1.1, 1.3, 1.5, 2.2, 1.8, 1.4, 0.7, 0.6, 1.2, 1.8, 2, 0.8, 0.7,
];
