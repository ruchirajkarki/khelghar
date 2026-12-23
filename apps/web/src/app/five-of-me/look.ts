/**
 * The colours of the tower. It keeps its own look in every site theme: it is
 * a place with its own light, and the five of you must stay easy to tell apart.
 */

/** One of you, in slot order. Each also has its number, so colour is never the only clue. */
export const YOU = [
  { coat: "#d6432a", name: "Red" },
  { coat: "#efad2f", name: "Yellow" },
  { coat: "#2f9d76", name: "Green" },
  { coat: "#4a93d2", name: "Blue" },
  { coat: "#e8e0cf", name: "White" },
] as const;

export interface Finish {
  color: string;
  metal?: number;
  rough?: number;
  /** Shines by itself. */
  glow?: number;
  /** Takes the wearer's colour. */
  tint?: boolean;
}

const COMMON: Record<string, Finish> = {
  brass: { color: "#c9973f", metal: 0.9, rough: 0.34 },
  trim: { color: "#e8c474", metal: 0.85, rough: 0.3 },
  cog: { color: "#e2803a", metal: 0.85, rough: 0.36 },
  iron: { color: "#59626a", metal: 0.75, rough: 0.48 },
  irondark: { color: "#33393f", metal: 0.6, rough: 0.55 },
  bell: { color: "#a8783a", metal: 0.95, rough: 0.32 },
  dial: { color: "#f6ecd2", rough: 0.5 },
  ink: { color: "#1b1a1d", rough: 0.5 },
  leather: { color: "#5a3524", rough: 0.75 },
  coat: { color: "#ffffff", rough: 0.42, tint: true },
  pad: { color: "#d9b25c", metal: 0.75, rough: 0.4 },
  red: { color: "#b23a26", rough: 0.4 },
  door: { color: "#7b4526", rough: 0.7 },
  light: { color: "#ffdf9c", glow: 1.5 },
  lamp: { color: "#ffc766", glow: 2.2 },
  glass: { color: "#ffe6b0", glow: 0.75 },
  hollow: { color: "#141417", rough: 0.9 },
  cloth: { color: "#b79a6a", rough: 0.95 },
};

export interface StoreyLook {
  finishes: Record<string, Finish>;
  /** The plaster of the back wall, and its lower part. */
  wall: string;
  dado: string;
  /** Beyond the cut walls. */
  dark: string;
  sun: string;
  sky: string;
  ground: string;
}

const stone = (stoneColor: string, mortar: string, board: string, beam: string, slab: string) => ({
  ...COMMON,
  stone: { color: stoneColor, rough: 0.92 },
  mortar: { color: mortar, rough: 1 },
  board: { color: board, rough: 0.78 },
  beam: { color: beam, rough: 0.8 },
  slab: { color: slab, rough: 0.9 },
});

export const LOOKS: Record<string, StoreyLook> = {
  stairs: {
    finishes: stone("#7d8a85", "#56625f", "#a5683a", "#5e3c26", "#c9c0a8"),
    wall: "#5f8a83",
    dado: "#3f625f",
    dark: "#131b1c",
    sun: "#ffe3b3",
    sky: "#a9d3cf",
    ground: "#4b3a2c",
  },
  loft: {
    finishes: stone("#927d60", "#64523c", "#b5763f", "#6a4024", "#d3c19c"),
    wall: "#c39a55",
    dado: "#8f6533",
    dark: "#1d140c",
    sun: "#ffdfae",
    sky: "#f0d6a4",
    ground: "#54361f",
  },
  weights: {
    finishes: stone("#717f93", "#4d5869", "#9a6a43", "#4c3a33", "#bcc3c9"),
    wall: "#486a91",
    dado: "#314a6b",
    dark: "#0f141d",
    sun: "#ffe7c4",
    sky: "#a9c4e6",
    ground: "#3a3a44",
  },
  escapement: {
    finishes: stone("#917064", "#644a42", "#a8703f", "#5b3327", "#d2b9a5"),
    wall: "#a5503c",
    dado: "#74342a",
    dark: "#1c0f0d",
    sun: "#ffdcae",
    sky: "#f1bfa2",
    ground: "#50291f",
  },
  belfry: {
    finishes: stone("#a3947c", "#6f6250", "#9c6b42", "#5b4030", "#d8ccb2"),
    wall: "#e9a86a",
    dado: "#c97b56",
    dark: "#1a1720",
    sun: "#ffd29a",
    sky: "#ffcf9e",
    ground: "#54434a",
  },
};
