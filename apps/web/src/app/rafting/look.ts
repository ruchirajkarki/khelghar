/**
 * How the river looks, worked out from the current site theme, so every
 * theme gets a matching river with no colours of the game's own.
 * If the theme system later gets a `games.rafting` block, read it here.
 */
import { type SoundRecipe, type Theme, toHex } from "@khelghar/themes";

export function luminance(c: number) {
  const r = (c >> 16) & 255,
    g = (c >> 8) & 255,
    b = c & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

export function mix(a: number, b: number, t: number) {
  const ch = (c: number, s: number) => (c >> s) & 255;
  const m = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}

/** Move `c` toward `ink` until it stands out on `bg`. */
function readable(c: number, bg: number, ink: number, gap = 60) {
  let out = c;
  for (let t = 0.15; Math.abs(luminance(out) - luminance(bg)) < gap && t <= 1; t += 0.15)
    out = mix(c, ink, t);
  return out;
}

export interface RaftLook {
  land: number;
  landTexture: number[];
  shore: number;
  water: number;
  waterDeep: number;
  waterLight: number;
  foam: number;
  rock: number;
  rockLight: number;
  rockShadow: number;
  raft: number;
  raftEdge: number;
  raftFloor: number;
  paddle: number;
  /** Helmet colour per seat. */
  seats: number[];
  you: number;
  aim: number;
  flags: number[];
  text: number;
  /** Trees and bushes on the banks. */
  tree: number;
  treeDark: number;
  /** Wet sand at the water's edge. */
  sand: number;
}

export function raftLook(theme: Theme): RaftLook {
  const { ui, board, highlights } = theme;
  const dark = luminance(ui.background) < luminance(ui.text) ? ui.background : ui.text;
  const light = dark === ui.background ? ui.text : ui.background;
  // The Trishuli runs green-grey: the theme's "go" colour sunk into its background.
  const water = mix(highlights.move, ui.background, luminance(ui.background) > 128 ? 0.35 : 0.55);
  const waterDeep = mix(water, dark, 0.35);
  const land = board.base;
  const rock = readable(mix(board.rim, dark, 0.35), water, dark, 35);
  const raft = readable(ui.accent, water, light, 50);
  return {
    land,
    landTexture: board.texture,
    shore: mix(land, water, 0.45),
    water,
    waterDeep,
    waterLight: mix(water, light, 0.25),
    foam: mix(light, water, 0.12),
    rock,
    rockLight: mix(rock, light, 0.25),
    rockShadow: mix(rock, dark, 0.5),
    raft,
    raftEdge: mix(raft, dark, 0.35),
    raftFloor: mix(raft, dark, 0.55),
    paddle: mix(board.rim, dark, 0.2),
    seats: [highlights.selected, ui.danger, highlights.placeHint, highlights.lastMove].map((c) =>
      readable(c, mix(raft, dark, 0.55), light, 45),
    ),
    you: light,
    aim: mix(light, water, 0.4),
    flags: [ui.accent, ui.danger, highlights.move, highlights.selectable, light],
    text: light,
    tree: mix(highlights.move, dark, 0.45),
    treeDark: mix(highlights.move, dark, 0.7),
    sand: mix(mix(land, ui.accent, 0.1), light, 0.2),
  };
}

export const css = (c: number) => toHex(c);

/** Game sounds, synthesised. The finish uses the theme's own win sound. */
export const SOUNDS: Record<
  "stroke" | "synced" | "bump" | "wave" | "overboard" | "rescued" | "beep" | "go",
  SoundRecipe
> = {
  stroke: { notes: [{ wave: "noise", freq: 0, duration: 0.12, gain: 0.18 }] },
  synced: {
    notes: [
      { wave: "noise", freq: 0, duration: 0.14, gain: 0.22 },
      { wave: "triangle", freq: 520, toFreq: 640, duration: 0.09, gain: 0.07, at: 0.02 },
    ],
  },
  bump: {
    notes: [
      { wave: "sine", freq: 110, toFreq: 48, duration: 0.22, gain: 0.5 },
      { wave: "noise", freq: 0, duration: 0.08, gain: 0.15, at: 0 },
    ],
  },
  wave: { notes: [{ wave: "noise", freq: 0, duration: 0.45, gain: 0.35 }] },
  overboard: {
    notes: [
      { wave: "noise", freq: 0, duration: 0.35, gain: 0.4 },
      { wave: "sine", freq: 600, toFreq: 180, duration: 0.35, gain: 0.12, at: 0.02 },
    ],
  },
  rescued: {
    notes: [
      { wave: "triangle", freq: 392, duration: 0.09, gain: 0.15 },
      { wave: "triangle", freq: 523, duration: 0.14, gain: 0.15 },
    ],
  },
  beep: { notes: [{ wave: "triangle", freq: 660, duration: 0.12, gain: 0.15 }] },
  go: { notes: [{ wave: "sawtooth", freq: 330, toFreq: 350, duration: 0.5, gain: 0.08 }] },
};
