/** How each place looks: the ground's shape, what grows, the light and the air. */

export interface Growth {
  prop: string;
  /** How many every ten units, both sides together. */
  per: number;
  /** Nearest and farthest from the way. */
  near: number;
  far: number;
  size: [number, number];
  /** Where it stands: on the ground, on trunks' tops, or on the tunnel's sides. */
  on?: "ground" | "high" | "side";
  tint?: string;
}

export interface Scenery {
  sky: "dawn" | "noon" | "sea" | "storm" | "dusk" | "gold";
  /** Turns the sky so its sun sits where the lamp is. Degrees in the picture. */
  sunAt: number;
  sun: { azimuth: number; height: number; colour: string; power: number };
  /** The sky picture's own brightness and colour, evened out between places. */
  skyTint: string;
  skyLevel: number;
  ambient: number;
  exposure: number;
  haze: string;
  sunHaze: string;
  /** Thickness, thinning with height, height it lies at (from the way). */
  air: [number, number, number];
  ground: { surface: string; tint: string; wet?: number; moss: number };
  wall: { surface: string; tint: string };
  /** One side of the ground, from below the way outward: across, up. Mirrored unless left is given. */
  right: [number, number][];
  left?: [number, number][];
  rough: number;
  bone: "rib" | "spur" | "antler";
  growth: Growth[];
  leaf: string;
  outside: "plain" | "sea" | "none";
  rain?: number;
  /** How the family's far-off giant ahead shows: distance, or 0 for none. */
  giant: number;
}

const TREES = (per: number, tint = "#ffffff"): Growth[] => [
  { prop: "trunk_a", per: per * 0.55, near: 12, far: 42, size: [0.8, 1.25] },
  { prop: "trunk_b", per: per * 0.45, near: 14, far: 42, size: [0.8, 1.2] },
  { prop: "crown_a", per: per * 1.5, near: 9, far: 42, size: [0.8, 1.35], on: "high", tint },
  { prop: "crown_b", per: per * 1.2, near: 9, far: 42, size: [0.7, 1.3], on: "high", tint },
];
const UNDER = (k: number): Growth[] => [
  { prop: "grass", per: 9 * k, near: 0, far: 15, size: [0.5, 1.1] },
  { prop: "fern", per: 5.5 * k, near: 1, far: 26, size: [0.9, 1.9] },
  { prop: "broad", per: 3.6 * k, near: 2, far: 26, size: [0.9, 2.1] },
  { prop: "mixed", per: 3.6 * k, near: 1, far: 24, size: [0.9, 1.7] },
  { prop: "grass", per: 3 * k, near: 0, far: 20, size: [0.8, 1.5] },
  { prop: "rock_a", per: 0.35 * k, near: 3, far: 26, size: [0.7, 2] },
  { prop: "rock_b", per: 0.3 * k, near: 3, far: 26, size: [0.7, 2.4] },
];

export const SCENERY: Record<string, Scenery> = {
  tail: {
    sky: "dawn",
    sunAt: 218.5,
    sun: { azimuth: -38, height: 24, colour: "#ffd39a", power: 4.2 },
    skyTint: "#fff0e0",
    skyLevel: 0.42,
    ambient: 0.6,
    exposure: 0.88,
    haze: "#8fb0b8",
    sunHaze: "#ffd7a0",
    air: [0.0044, 0.03, -10],
    ground: { surface: "hide.moss", tint: "#c9c2ae", moss: 0.8 },
    wall: { surface: "hide.moss", tint: "#c9c2ae" },
    right: [
      [0, -14.5],
      [6, -14.2],
      [12, -14.6],
      [17, -16.5],
      [22, -20],
      [27, -26],
      [31, -35],
      [34, -48],
      [36, -66],
      [37, -90],
    ],
    rough: 1.3,
    bone: "rib",
    growth: [...TREES(1.5), ...UNDER(1.15)],
    leaf: "#ffffff",
    outside: "plain",
    giant: 520,
  },
  ribs: {
    sky: "noon",
    sunAt: 214.3,
    sun: { azimuth: 28, height: 52, colour: "#fff0d2", power: 4.4 },
    skyTint: "#ffffff",
    skyLevel: 0.8,
    ambient: 0.8,
    exposure: 0.92,
    haze: "#d6c3a0",
    sunHaze: "#ffe9bf",
    air: [0.0039, 0.035, -12],
    ground: { surface: "hide.moss", tint: "#ffd9ae", moss: 0.42 },
    wall: { surface: "hide.moss", tint: "#d9b793" },
    right: [
      [0, -15],
      [5, -14.8],
      [9, -13],
      [12, -8],
      [14, -1],
      [16.5, 6],
      [21, 11],
      [28, 14],
      [36, 13],
      [44, 10],
    ],
    rough: 1.6,
    bone: "rib",
    growth: [
      {
        prop: "crown_b",
        per: 0.9,
        near: 24,
        far: 42,
        size: [0.7, 1.1],
        on: "ground",
        tint: "#dfe0a8",
      },
      { prop: "fern", per: 2, near: 2, far: 34, size: [0.8, 1.5] },
      { prop: "grass", per: 4.2, near: 1, far: 36, size: [0.8, 1.7], tint: "#e6d79a" },
      { prop: "mixed", per: 1.6, near: 10, far: 36, size: [0.8, 1.6] },
      { prop: "rock_a", per: 0.7, near: 2, far: 34, size: [0.6, 2.4], tint: "#e0c8a4" },
      { prop: "rock_b", per: 0.5, near: 2, far: 34, size: [0.6, 1.8], tint: "#e0c8a4" },
      { prop: "trunk_a", per: 0.22, near: 22, far: 40, size: [0.6, 0.8] },
    ],
    leaf: "#f1edc4",
    outside: "plain",
    giant: 420,
  },
  flank: {
    sky: "sea",
    sunAt: 229.6,
    sun: { azimuth: 62, height: 34, colour: "#ffe9c8", power: 4.3 },
    skyTint: "#ffffff",
    skyLevel: 1.0,
    ambient: 1.1,
    exposure: 1.05,
    haze: "#9dbccb",
    sunHaze: "#f6e3c2",
    air: [0.0049, 0.02, -12],
    ground: { surface: "hide.moss", tint: "#a7adA2", wet: 0.75, moss: 0.65 },
    wall: { surface: "hide.moss", tint: "#a7ada2" },
    left: [
      [0, -15],
      [5, -14.5],
      [8.5, -12],
      [10.5, -6],
      [11.5, 2],
      [11.5, 10],
      [10, 17],
      [6.5, 22],
      [9, 28],
      [22, 32],
    ],
    right: [
      [0, -15],
      [6, -15.5],
      [11, -17.5],
      [16, -21],
      [21, -26],
      [26, -33],
      [30, -42],
      [33, -54],
      [35, -70],
      [36, -92],
    ],
    rough: 1.5,
    bone: "rib",
    growth: [
      { prop: "trunk_b", per: 0.55, near: 11, far: 22, size: [0.8, 1.1] },
      {
        prop: "crown_a",
        per: 1.1,
        near: 12,
        far: 26,
        size: [0.8, 1.2],
        on: "high",
        tint: "#dff0d6",
      },
      {
        prop: "crown_b",
        per: 0.9,
        near: 12,
        far: 26,
        size: [0.7, 1.1],
        on: "high",
        tint: "#dff0d6",
      },
      ...UNDER(1.1),
      { prop: "fern", per: 3, near: 7, far: 14, size: [1, 2.2], on: "side" },
    ],
    leaf: "#e6f3dd",
    outside: "sea",
    giant: 330,
  },
  spine: {
    sky: "storm",
    sunAt: 212.7,
    sun: { azimuth: -55, height: 48, colour: "#b9c8dc", power: 1.7 },
    skyTint: "#e6eefc",
    skyLevel: 0.34,
    ambient: 0.55,
    exposure: 0.95,
    haze: "#66727f",
    sunHaze: "#94a2b0",
    air: [0.0065, 0.012, -12],
    ground: { surface: "hide.rock", tint: "#8f9296", wet: 0.9, moss: 0.55 },
    wall: { surface: "hide.rock", tint: "#8f9296" },
    right: [
      [0, -13.5],
      [4, -14],
      [8, -16.5],
      [12, -21],
      [16, -27],
      [20, -34],
      [24, -43],
      [27, -54],
      [30, -68],
      [32, -90],
    ],
    rough: 1.4,
    bone: "spur",
    growth: [
      { prop: "grass", per: 6, near: 1, far: 18, size: [0.8, 1.6], tint: "#a8b08a" },
      { prop: "mixed", per: 1.4, near: 2, far: 16, size: [0.7, 1.3], tint: "#b6c2ac" },
      { prop: "rock_a", per: 1.3, near: 2, far: 18, size: [0.7, 2.6], tint: "#9aa0a6" },
      { prop: "rock_b", per: 1.1, near: 2, far: 18, size: [0.7, 2.2], tint: "#9aa0a6" },
      { prop: "trunk_a", per: 0.3, near: 10, far: 20, size: [0.45, 0.7] },
      { prop: "spur", per: 0.5, near: 10, far: 16, size: [1, 2.2] },
    ],
    leaf: "#a9b89f",
    outside: "plain",
    rain: 1,
    giant: 260,
  },
  ears: {
    sky: "dusk",
    sunAt: 217.6,
    sun: { azimuth: 170, height: 40, colour: "#9fc8d8", power: 0.85 },
    skyTint: "#ffffff",
    skyLevel: 0.5,
    ambient: 0.5,
    exposure: 1.1,
    haze: "#2b2a3a",
    sunHaze: "#4a5468",
    air: [0.0099, 0.0, 0],
    ground: { surface: "hide.moss", tint: "#c49a92", wet: 0.35, moss: 0.2 },
    wall: { surface: "hide.moss", tint: "#c49a92" },
    right: [
      [0, -14.5],
      [7, -14],
      [12.5, -11],
      [16.5, -5],
      [18, 2],
      [17, 9],
      [13.5, 14.5],
      [8, 18],
      [3, 19.5],
      [0, 20],
    ],
    rough: 2.2,
    bone: "rib",
    growth: [
      { prop: "mushrooms", per: 2.2, near: 5, far: 15, size: [0.9, 3.2] },
      { prop: "mushrooms", per: 2.4, near: 12, far: 18, size: [0.8, 2.2], on: "side" },
      { prop: "fern", per: 1.4, near: 2, far: 13, size: [0.8, 1.6], tint: "#8fb0b0" },
      { prop: "fur", per: 1.5, near: 7, far: 14, size: [0.5, 1.0], on: "high" },
    ],
    leaf: "#8fb0a8",
    outside: "none",
    giant: 0,
  },
  crown: {
    sky: "gold",
    sunAt: 215.9,
    sun: { azimuth: 18, height: 17, colour: "#ffc078", power: 5.2 },
    skyTint: "#ffd9a6",
    skyLevel: 0.3,
    ambient: 0.5,
    exposure: 0.95,
    haze: "#a5917f",
    sunHaze: "#ffb765",
    air: [0.0039, 0.028, -10],
    ground: { surface: "litter.moss", tint: "#e2d2b4", moss: 0.6 },
    wall: { surface: "hide.moss", tint: "#cdb79a" },
    right: [
      [0, -14.5],
      [6, -14.2],
      [12, -13.5],
      [18, -13.5],
      [24, -15],
      [29, -19],
      [33, -27],
      [36, -40],
      [38, -60],
      [39, -90],
    ],
    rough: 1.2,
    bone: "antler",
    growth: [
      ...TREES(1.3, "#fff2cc"),
      ...UNDER(1.2),
      { prop: "antler", per: 0.25, near: 12, far: 22, size: [1.2, 2] },
    ],
    leaf: "#fff0c8",
    outside: "plain",
    giant: 0,
  },
};
