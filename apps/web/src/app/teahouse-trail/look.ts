/**
 * How Teahouse Trail looks, worked out from the current site theme, so every
 * theme gets a matching mountainside with no colours of the game's own.
 * If the theme system later gets a `games.teahouseTrail` block, read it here.
 */

import type { Season, Weather } from "@khelghar/teahouse-trail";
import { type Theme, toHex } from "@khelghar/themes";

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

export interface TrailLook {
  dark: boolean;
  skyTop: number;
  skyLow: number;
  /** Laid over the scene at dusk. */
  dusk: number;
  sun: number;
  stars: boolean;
  peaks: number;
  peakShade: number;
  snow: number;
  ridgeFar: number;
  ridgeNear: number;
  ground: number;
  terrace: number;
  trail: number;
  trailEdge: number;
  pine: number;
  rhodo: number;
  stone: number;
  stoneShade: number;
  /** Tin roofs, one per lodge (the trail's blue and green roofs). */
  roofs: number[];
  wood: number;
  window: number;
  windowLit: number;
  smoke: number;
  flags: number[];
  jackets: number[];
  skin: number;
  porterCloth: number;
  basket: number;
  rain: number;
  cloud: number;
  text: number;
  muted: number;
  select: number;
  good: number;
  bad: number;
  plot: number;
}

export function trailLook(theme: Theme): TrailLook {
  const { ui, board, highlights } = theme;
  // Only the Night theme gets a night-time mountain; every other theme is
  // daylight, tinted towards the theme's own colours.
  const dark = board.surface === "night";
  const uiDark = luminance(ui.background) < 110;
  const ink = uiDark ? ui.background : ui.text;
  const paper = uiDark ? ui.text : ui.background;
  const snowTheme = board.surface === "snow";
  const blue = mix(highlights.move, 0x3a6ea5, 0.5);
  const green = mix(highlights.placeHint, 0x4f7a3a, 0.5);
  return {
    dark,
    skyTop: dark ? mix(ui.background, 0x0b1630, 0.5) : mix(0x6f9fcc, ui.accent, 0.1),
    skyLow: dark
      ? mix(ui.surfaceRaised, 0x25345a, 0.5)
      : mix(0xe9dcc0, uiDark ? ui.accent : ui.background, snowTheme ? 0.6 : 0.15),
    dusk: dark ? 0x05070f : mix(0x2a1a3a, ui.accent, 0.15),
    sun: dark ? 0xf3ecd2 : mix(0xfff2c8, highlights.selected, 0.25),
    stars: dark,
    peaks: dark ? mix(ui.surfaceRaised, 0x4a5878, 0.5) : mix(0x8b98ad, ui.border, 0.25),
    peakShade: dark ? mix(ui.background, 0x2a3450, 0.5) : mix(0x6b7891, ink, 0.12),
    snow: dark ? mix(0xdfe6f2, ui.text, 0.3) : 0xf7f8fb,
    ridgeFar: dark ? mix(ui.surface, 0x2d3b34, 0.6) : mix(0x7f9670, board.base, 0.12),
    ridgeNear: dark ? mix(ui.surfaceRaised, 0x34452f, 0.6) : mix(0x5f7d45, board.base, 0.1),
    ground: dark ? mix(ui.surface, 0x3c3a2a, 0.5) : mix(0x7d8a4c, board.base, 0.15),
    terrace: dark ? mix(ui.surfaceRaised, 0x4a4a30, 0.5) : mix(0x9fae5a, board.base, 0.12),
    trail: dark ? mix(board.base, 0x8a7a5a, 0.4) : mix(0xc9ad7c, board.base, 0.2),
    trailEdge: dark ? mix(board.rimShadow, 0x000000, 0.2) : mix(0x8f7449, board.rim, 0.25),
    pine: dark ? mix(ui.background, 0x1e3a2a, 0.6) : mix(0x2f5a34, 0x1c2a1c, 0.15),
    rhodo: mix(ui.danger, 0xd2343a, 0.4),
    stone: dark ? mix(ui.border, 0x8d8a82, 0.5) : mix(0xb3a58f, board.base, 0.15),
    stoneShade: dark ? mix(ui.background, 0x55524c, 0.5) : mix(0x7f725e, board.rim, 0.2),
    roofs: [
      blue,
      green,
      mix(ui.danger, 0x9c3a2b, 0.5),
      mix(blue, paper, 0.25),
      mix(green, ink, 0.2),
    ],
    wood: dark ? mix(board.rim, 0x5a3e26, 0.5) : mix(0x6e4a2a, board.rim, 0.3),
    window: dark ? mix(ui.background, 0x1a1a22, 0.5) : 0x3a3328,
    windowLit: mix(0xffd27a, highlights.selected, 0.3),
    smoke: dark ? 0x8a8f9a : 0xe9e6df,
    flags: [0x3a6ea5, 0xf2f2ee, 0xc8372d, 0x3f8f4a, 0xe8b830],
    jackets: [
      mix(ui.danger, 0xd8332a, 0.5),
      mix(highlights.selected, 0xf2b705, 0.4),
      blue,
      mix(green, 0x2f9e5a, 0.4),
      mix(ui.accent, 0xe86f3a, 0.4),
    ],
    skin: 0xb98559,
    porterCloth: dark ? 0x5b5a6e : 0x4f463e,
    basket: mix(0xa77a3e, board.rim, 0.25),
    rain: dark ? 0x9fb0cf : 0x8aa2c2,
    cloud: dark ? 0x4c566e : 0xf0f2f5,
    text: ui.text,
    muted: ui.textMuted,
    select: highlights.selected,
    good: highlights.move,
    bad: ui.danger,
    plot: dark ? mix(ui.border, ui.background, 0.3) : mix(0xa08a66, board.rim, 0.25),
  };
}

/** Season and weather shifts on top of the base look. */
export function seasonal(look: TrailLook, season: Season, weather: Weather) {
  const grey = mix(look.skyLow, 0x8a8f98, 0.55);
  const wet = weather === "rain" || weather === "storm";
  const sky = (c: number) =>
    wet || weather === "snow" ? mix(c, grey, 0.55) : weather === "cloudy" ? mix(c, grey, 0.25) : c;
  const ground =
    season === "winter"
      ? mix(look.ground, look.snow, 0.45)
      : season === "monsoon"
        ? mix(look.ground, 0x3f7a2e, 0.35)
        : season === "autumn"
          ? mix(look.ground, 0xc2a24a, 0.3)
          : look.ground;
  const terrace =
    season === "winter"
      ? mix(look.terrace, look.snow, 0.5)
      : season === "monsoon"
        ? mix(look.terrace, 0x5aa03a, 0.45)
        : season === "autumn"
          ? mix(look.terrace, 0xd9b44a, 0.55)
          : mix(look.terrace, 0x8fbf5a, 0.2);
  return {
    skyTop: sky(look.skyTop),
    skyLow: sky(look.skyLow),
    ground,
    terrace,
    ridgeFar:
      season === "winter"
        ? mix(look.ridgeFar, look.snow, 0.3)
        : season === "monsoon"
          ? mix(look.ridgeFar, 0x3f6a3a, 0.25)
          : look.ridgeFar,
    ridgeNear:
      season === "winter"
        ? mix(look.ridgeNear, look.snow, 0.25)
        : season === "monsoon"
          ? mix(look.ridgeNear, 0x2f6a2a, 0.3)
          : look.ridgeNear,
    snowLine: season === "winter" ? 0.55 : season === "monsoon" ? 0.25 : 0.35,
  };
}

export const css = (c: number) => toHex(c);
