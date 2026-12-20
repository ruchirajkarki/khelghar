/**
 * How the safari looks, worked out from the current site theme so every
 * theme gets a matching jungle. The animals keep their real colours (a
 * tiger is orange in every theme), softened toward the theme's light.
 * If the theme system later gets a `games.safari` block, read it here.
 */
import type { SpeciesId } from "@khelghar/safari";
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

/** Real animal colours: body, darker, lighter (belly, face), and a detail. */
const ANIMALS: Record<SpeciesId, [number, number, number, number]> = {
  chital: [0xb5763a, 0x7e4f24, 0xf1e3c8, 0xffffff],
  boar: [0x4a3b30, 0x2c221b, 0x6e5a4a, 0xd9d0c0],
  macaque: [0xa98a63, 0x7b6142, 0xd9b9a3, 0xc96f63],
  langur: [0xb9b4a8, 0x8a857a, 0xe2ddd2, 0x222222],
  peafowl: [0x1f5fa8, 0x123d6e, 0x2f9e5a, 0x7fd0c8],
  kingfisher: [0x1f8fc4, 0x125c80, 0xe38a3a, 0xd63a2a],
  mugger: [0x5d6a43, 0x3d4630, 0x8f9a6c, 0xe8e0c8],
  adjutant: [0x3a3d40, 0x1f2124, 0xe9e4da, 0xd8b38a],
  rhino: [0x8a8580, 0x5f5a56, 0xb1aca6, 0x4a4643],
  gaur: [0x3b2a22, 0x241812, 0x6b4d3c, 0xf2ead8],
  gharial: [0x6b7458, 0x474f3a, 0xa3ab8a, 0xc8c2a8],
  "sloth-bear": [0x1d1a18, 0x0f0d0c, 0x3a3532, 0xf0e6d2],
  florican: [0x2a2622, 0x16120f, 0xf2efe8, 0xb08a5a],
  leopard: [0xd8a24a, 0xa8742c, 0xf4e6c4, 0x2a2018],
  tiger: [0xe0782a, 0xb0551a, 0xf8eedc, 0x1c1410],
};

export interface SafariLook {
  skyTop: number;
  skyBottom: number;
  sun: number;
  night: boolean;
  hills: number;
  canopy: number;
  canopyDark: number;
  trunk: number;
  grassFar: number;
  grass: number;
  grassLight: number;
  bank: number;
  water: number;
  waterLight: number;
  jeep: number;
  jeepDark: number;
  frame: number;
  frameGood: number;
  flash: number;
  text: number;
  textMuted: number;
  accent: number;
  animal: (id: SpeciesId) => { body: number; dark: number; light: number; detail: number };
}

export function safariLook(theme: Theme): SafariLook {
  const { ui, board, highlights } = theme;
  const night = theme.id === "night";
  const snow = theme.id === "himalayan-snow";
  const lightIsText = luminance(ui.text) > luminance(ui.surface);
  const light = lightIsText ? ui.text : ui.surface;
  const green = 0x3f6b2a;
  const tint = night ? 0x1b2340 : mix(ui.accent, 0xf0c060, 0.5);
  const animalFade = night ? 0.12 : 0.06;
  return {
    night,
    skyTop: night ? 0x0f1630 : mix(snow ? 0x9cc3e6 : 0x8fb8d8, ui.background, 0.25),
    skyBottom: night ? mix(0x2a2a4a, ui.accent, 0.12) : mix(0xf3dcaa, ui.surface, 0.3),
    sun: night ? 0xe8e4d0 : 0xfff3c8,
    // Night has its own moonlit palette (deep greens and blues with a cool
    // highlight) instead of a grey wash over the day colours.
    hills: night ? 0x1f2b46 : mix(mix(0x6f8f8a, board.base, 0.25), tint, 0.1),
    canopy: night ? 0x1f3d30 : mix(green, tint, 0.08),
    canopyDark: night ? 0x10251c : mix(0x26451a, tint, 0.08),
    trunk: night ? 0x3b2f2a : mix(0x5a4128, tint, 0.05),
    grassFar: night ? 0x2f4430 : mix(0x9aa04a, tint, 0.1),
    grass: night ? 0x455a34 : mix(0xb5a64e, tint, 0.08),
    grassLight: night ? 0x84935a : mix(0xd8c878, tint, 0.08),
    bank: night ? 0x4b4038 : mix(0x9c8460, tint, 0.05),
    water: night ? 0x1d4060 : mix(0x4f7f88, tint, 0.1),
    waterLight: night ? 0x78a8cc : mix(0x9cc4c4, tint, 0.05),
    jeep: mix(0x4b5a3a, ui.surface, 0.15),
    jeepDark: mix(0x2c3523, ui.background, 0.2),
    frame: light,
    frameGood: highlights.move,
    flash: 0xffffff,
    text: ui.text,
    textMuted: ui.textMuted,
    accent: ui.accent,
    animal: (id) => {
      const [body, dark, lite, detail] = ANIMALS[id];
      const t = (c: number) => mix(c, night ? 0x1b2340 : light, animalFade);
      return { body: t(body), dark: t(dark), light: t(lite), detail: t(detail) };
    },
  };
}

/** A camera shutter, made with the synth (no audio files). */
export const SHUTTER: SoundRecipe = {
  notes: [
    { wave: "noise", freq: 0, duration: 0.03, gain: 0.35 },
    { wave: "square", freq: 1800, toFreq: 900, duration: 0.025, gain: 0.06, at: 0 },
    { wave: "noise", freq: 0, duration: 0.04, gain: 0.25, at: 0.07 },
  ],
};

/** A soft two-note chime for a great moment. */
export const GREAT: SoundRecipe = {
  notes: [
    { wave: "triangle", freq: 660, duration: 0.12, gain: 0.18, at: 0.1 },
    { wave: "triangle", freq: 990, duration: 0.22, gain: 0.16, at: 0.2 },
  ],
};

export const css = (c: number) => toHex(c);
