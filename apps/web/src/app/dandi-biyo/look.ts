/**
 * How the dandi biyo field looks, worked out from the current site theme so
 * every theme gets a matching village field. The theme's colours are blended
 * with a few earth tones (grass, dry mud) so it always reads as a field.
 * If the theme system later gets a `games.dandiBiyo` block, read it here.
 */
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

/** Natural tones the theme colours are blended with. */
const GRASS = 0x6f8a3a;
const MUD = 0x8a6a42;
const WOOD = 0xb88a4e;

export interface FieldLook {
  skyTop: number;
  skyBottom: number;
  hillFar: number;
  hillNear: number;
  grass: number;
  grassDark: number;
  mud: number;
  hole: number;
  line: number;
  text: number;
  textMuted: number;
  house: number;
  roof: number;
  hay: number;
  tree: number;
  dandi: number;
  biyo: number;
  shadow: number;
  pick: number;
  mine: number;
  /** One colour per seat. */
  seats: [number, number, number, number];
}

export function fieldLook(theme: Theme): FieldLook {
  const { ui, board, highlights } = theme;
  const dark = luminance(ui.background) < 90;
  const light = luminance(ui.text) > luminance(ui.surface) ? ui.text : ui.surface;
  const darkest = luminance(ui.text) > luminance(ui.surface) ? ui.background : ui.text;
  const grass = mix(GRASS, board.base, dark ? 0.45 : 0.3);
  return {
    skyTop: mix(ui.background, ui.accent, 0.12),
    skyBottom: mix(ui.surfaceRaised, light, 0.25),
    hillFar: mix(board.rimShadow, ui.background, 0.35),
    hillNear: mix(grass, darkest, 0.35),
    grass,
    grassDark: mix(grass, darkest, 0.18),
    mud: mix(MUD, board.base, 0.3),
    hole: mix(darkest, MUD, 0.2),
    line: mix(light, grass, 0.45),
    text: ui.text,
    textMuted: ui.textMuted,
    house: mix(MUD, light, 0.45),
    roof: mix(board.rim, darkest, 0.2),
    hay: mix(0xd8b25a, board.base, 0.25),
    tree: mix(GRASS, darkest, 0.45),
    dandi: mix(WOOD, board.rim, 0.35),
    biyo: mix(WOOD, light, 0.2),
    shadow: darkest,
    pick: highlights.selectable,
    mine: ui.accent,
    seats: [ui.accent, highlights.move, highlights.selected, ui.danger],
  };
}

export const css = (c: number) => toHex(c);
