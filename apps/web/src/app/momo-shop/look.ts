/**
 * How Momo Shop Rush looks and sounds. The kitchen's walls, floor and text
 * come from the current site theme; food, metal and wood keep their real
 * colours in every theme. Sounds are tiny synth recipes (no audio files).
 * If the theme system later gets a `games.momoShop` block, read it here.
 */
import type { EventKind, Filling } from "@khelghar/momo-shop";
import type { SoundRecipe, Theme } from "@khelghar/themes";

export function mix(a: number, b: number, t: number) {
  const ch = (c: number, s: number) => (c >> s) & 255;
  const m = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}

export function luminance(c: number) {
  return 0.299 * ((c >> 16) & 255) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255);
}

/** Each cook's colour: their apron trim and Dhaka topi. */
export const SEAT_COLORS = [0xd04a3c, 0x2f78c4, 0x3c9a58, 0xd99a22];
export const SEAT_CSS = ["#d04a3c", "#2f78c4", "#3c9a58", "#d99a22"];

export const FOOD = {
  dough: 0xf1e6d0,
  doughShade: 0xd9c8a8,
  steamed: 0xfbf6ec,
  steamedShade: 0xe2d5bd,
  fried: 0xcf8a35,
  friedShade: 0x9c5c1f,
  burnt: 0x4a3426,
  burntShade: 0x2c1f17,
  achar: 0xd4521f,
  acharDark: 0x9e3510,
  jhol: 0xe19a3a,
  jholDark: 0xb46a1e,
  sesame: 0xf3e3b5,
  filling: { buff: 0x8a3a2c, chicken: 0xe0a24c, veg: 0x5a9c45 } as Record<Filling, number>,
};

export const METAL = { light: 0xd5d8dc, mid: 0xa3a9b1, dark: 0x60666e, shine: 0xf3f5f7 };
export const WOOD = { light: 0xb98654, mid: 0x8d5d34, dark: 0x5e3b20, grain: 0x7a4e2b };
export const PAPER = { face: 0xf6efdc, ink: 0x3a2e24, line: 0xd8ccb0 };
export const SKIN = [0xe2b48c, 0xc98f62, 0xa86e45, 0x8b5a36, 0xd9a47a, 0xb97b52];

export interface KitchenLook {
  wall: number;
  wallTile: number;
  wallTrim: number;
  floor: number;
  floorLine: number;
  counterTop: number;
  counterFront: number;
  text: number;
  muted: number;
  accent: number;
  danger: number;
  good: number;
  font: string;
  headingFont: string;
}

export function kitchenLook(theme: Theme): KitchenLook {
  const { ui, board } = theme;
  const dark = luminance(ui.background) < 110;
  const wall = mix(ui.surface, ui.background, 0.35);
  return {
    wall,
    wallTile: mix(wall, ui.text, dark ? 0.08 : 0.06),
    wallTrim: mix(board.rim, wall, 0.2),
    floor: mix(board.base, ui.background, 0.35),
    floorLine: mix(board.rimShadow, board.base, 0.5),
    counterTop: mix(WOOD.light, board.rim, 0.25),
    counterFront: mix(WOOD.mid, board.rimShadow, 0.3),
    text: ui.text,
    muted: ui.textMuted,
    accent: ui.accent,
    danger: ui.danger,
    good: 0x3fa45b,
    font: theme.fonts.body,
    headingFont: theme.fonts.heading,
  };
}

const n = (
  wave: SoundRecipe["notes"][number]["wave"],
  freq: number,
  duration: number,
  gain: number,
  extra: { toFreq?: number; at?: number } = {},
) => ({ wave, freq, duration, gain, ...extra });

/** A sound for each kitchen event (some events stay quiet). */
export const SOUNDS: Partial<Record<EventKind, SoundRecipe>> = {
  fold: { notes: [n("triangle", 520, 0.05, 0.1, { toFreq: 620 })] },
  tray: { notes: [n("triangle", 660, 0.07, 0.12), n("triangle", 880, 0.1, 0.12)] },
  steamIn: { notes: [n("noise", 0, 0.35, 0.12), n("sine", 300, 0.15, 0.05, { at: 0 })] },
  fryIn: { notes: [n("noise", 0, 0.55, 0.16)] },
  ready: { notes: [n("sine", 1320, 0.12, 0.12), n("sine", 1760, 0.3, 0.1)] },
  burnt: { notes: [n("sawtooth", 180, 0.35, 0.08, { toFreq: 110 })] },
  achar: { notes: [n("triangle", 440, 0.05, 0.1), n("triangle", 330, 0.07, 0.1)] },
  jhol: { notes: [n("sine", 260, 0.22, 0.12, { toFreq: 520 })] },
  refill: { notes: [n("noise", 0, 0.3, 0.1), n("sine", 220, 0.3, 0.08, { toFreq: 330, at: 0 })] },
  serve: { notes: [n("square", 988, 0.08, 0.07), n("square", 1319, 0.3, 0.07)] },
  wrong: { notes: [n("square", 220, 0.14, 0.07), n("square", 196, 0.2, 0.07)] },
  nope: { notes: [n("square", 180, 0.1, 0.05)] },
  order: { notes: [n("sine", 880, 0.1, 0.08)] },
  vip: {
    notes: [n("sine", 880, 0.09, 0.1), n("sine", 1109, 0.09, 0.1), n("sine", 1319, 0.25, 0.1)],
  },
  walkout: { notes: [n("triangle", 420, 0.45, 0.12, { toFreq: 180 })] },
  power: { notes: [n("sawtooth", 320, 0.7, 0.08, { toFreq: 60 })] },
  powerBack: { notes: [n("sine", 200, 0.35, 0.1, { toFreq: 640 })] },
  dog: {
    notes: [
      n("square", 620, 0.08, 0.07, { toFreq: 420 }),
      n("square", 660, 0.1, 0.07, { toFreq: 430, at: 0.17 }),
    ],
  },
  dogStole: {
    notes: [
      n("square", 520, 0.09, 0.08, { toFreq: 360 }),
      n("triangle", 300, 0.4, 0.08, { toFreq: 150 }),
    ],
  },
  shooed: { notes: [n("noise", 0, 0.1, 0.08), n("triangle", 700, 0.18, 0.08, { toFreq: 1100 })] },
  bin: { notes: [n("noise", 0, 0.18, 0.1)] },
  pass: { notes: [n("triangle", 500, 0.05, 0.08)] },
  take: { notes: [n("triangle", 600, 0.05, 0.08)] },
  bus: { notes: [n("square", 392, 0.28, 0.07), n("square", 330, 0.4, 0.07, { at: 0.32 })] },
  start: { notes: [n("sine", 523, 0.1, 0.1), n("sine", 659, 0.1, 0.1), n("sine", 784, 0.25, 0.1)] },
  end: {
    notes: [
      n("sine", 784, 0.12, 0.1),
      n("sine", 659, 0.12, 0.1),
      n("sine", 523, 0.12, 0.1),
      n("sine", 1046, 0.4, 0.1),
    ],
  },
};

/** Page pieces, built from the site theme's tokens (see AGENTS.md). */
export const ui = {
  panel: "rounded-2xl bg-surface p-4 ring-1 ring-line",
  button:
    "rounded-full bg-accent px-5 py-2.5 font-semibold text-accent-fg transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40",
  quietButton:
    "rounded-full bg-surface-2 px-4 py-2 text-sm font-semibold text-fg transition hover:opacity-80 disabled:opacity-40",
  input:
    "w-full rounded-xl bg-bg px-3 py-2.5 text-fg ring-1 ring-line outline-none placeholder:text-muted/60 focus:ring-accent",
  chip: (on: boolean) =>
    `rounded-full px-4 py-1.5 text-sm font-semibold ring-1 transition ${
      on
        ? "bg-accent text-accent-fg ring-accent"
        : "bg-surface text-fg ring-line hover:ring-accent/60"
    }`,
  label: "text-xs font-semibold uppercase tracking-wider text-muted",
  error: "rounded-xl bg-danger/10 px-4 py-2 text-sm text-danger ring-1 ring-danger/40",
};
