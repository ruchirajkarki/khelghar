/** What the planet is made of, and how each kind of ground takes the drill. */

export const MAT = {
  loam: 0,
  sandstone: 1,
  sand: 2,
  ice: 3,
  slate: 4,
  crystal: 5,
  iron: 6,
  basalt: 7,
  rubble: 8,
  cast: 9,
  brick: 10,
  bone: 11,
  turf: 12,
  snow: 13,
  /** The builders' plate round the core. No drill touches it. */
  plate: 14,
} as const;
export type Mat = (typeof MAT)[keyof typeof MAT];

export interface GroundKind {
  name: string;
  /** Metres a second through it, with a cool drill. */
  speed: number;
  /** The same with the drill driven hard. */
  hard: number;
  /** Heat a second while cutting, out of 100. */
  heat: number;
  /** How much the machine shudders. */
  shake: number;
  /** How far off the noise is heard, in metres. */
  loud: number;
  /** Strikes sparks, which light gas. */
  sparks?: boolean;
}

export const GROUND: GroundKind[] = [
  { name: "loam", speed: 6.6, hard: 9.6, heat: 3, shake: 0.22, loud: 24 },
  { name: "sandstone", speed: 5.2, hard: 8.2, heat: 6.5, shake: 0.42, loud: 34 },
  { name: "sand", speed: 6, hard: 8.6, heat: 2, shake: 0.12, loud: 14 },
  { name: "ice", speed: 6, hard: 9.6, heat: -5, shake: 0.32, loud: 30 },
  { name: "slate", speed: 4.4, hard: 7.4, heat: 8.5, shake: 0.5, loud: 40 },
  { name: "crystal", speed: 4.2, hard: 7.6, heat: 8, shake: 0.6, loud: 50, sparks: true },
  { name: "iron", speed: 2.4, hard: 5.2, heat: 10, shake: 0.95, loud: 60, sparks: true },
  { name: "basalt", speed: 3.8, hard: 6.8, heat: 10, shake: 0.6, loud: 42 },
  { name: "rubble", speed: 5.4, hard: 8, heat: 5, shake: 0.7, loud: 34 },
  { name: "worm cast", speed: 7.4, hard: 10.5, heat: 1, shake: 0.12, loud: 14 },
  { name: "old brick", speed: 4.4, hard: 7.4, heat: 8, shake: 0.6, loud: 44 },
  { name: "bone", speed: 2.8, hard: 5.4, heat: 8, shake: 0.6, loud: 40 },
  { name: "turf", speed: 6.6, hard: 9.6, heat: 2, shake: 0.2, loud: 22 },
  { name: "snow", speed: 7, hard: 10, heat: -4, shake: 0.12, loud: 12 },
  { name: "plate", speed: 0, hard: 0, heat: 20, shake: 1, loud: 70, sparks: true },
];
