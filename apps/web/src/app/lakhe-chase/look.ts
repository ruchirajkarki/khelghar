/**
 * How the Lakhe chase streets look, worked out from the current site theme
 * so every theme gets matching streets with no colours of the game's own.
 * If the theme system later gets a `games.lakheChase` block, read it here.
 *
 * Exception: each seat's clothes. Everyone must see the same colour for the
 * same player, so these are fixed fabric colours, blended a little towards
 * the theme so they sit in every look.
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

/** Traditional fabric colours, one per seat: Dhaka red, marigold, indigo, leaf, saffron, plum, teal, earth. */
const SEAT_CLOTH = [0xb8322a, 0xe0a020, 0x2f4f9a, 0x3f8a3a, 0xe06a1c, 0x7a2f6e, 0x1f8a86, 0x8a5a2b];

export interface LcLook {
  brick: number;
  brickJoint: number;
  stone: number;
  stoneJoint: number;
  stoneSpeckles: number[];
  roof: number;
  roofShade: number;
  roofLight: number;
  wall: number;
  wood: number;
  woodLight: number;
  gold: number;
  whitewash: number;
  water: number;
  waterLight: number;
  shadow: { color: number; alpha: number };
  ink: number;
  light: number;
  /** The Lakhe's mask and mane. */
  mask: number;
  maskShade: number;
  mane: number;
  maneLight: number;
  fang: number;
  /** Seat clothes. */
  cloth: number[];
  skin: number;
  hair: number;
  /** Flags strung over the streets. */
  flags: number[];
  sweet: Record<"laddu" | "jeri" | "yomari" | "peda", number>;
  me: number;
  danger: number;
  text: number;
  textBg: number;
}

export function lcLook(theme: Theme): LcLook {
  const { ui, board, highlights, pieces } = theme;
  const ink = luminance(ui.text) < luminance(ui.background) ? ui.text : ui.background;
  const light = luminance(ui.text) > luminance(ui.background) ? ui.text : ui.background;
  // Dark themes (Night): the board texture is a starry speckle, which made the
  // streets read as sky. There the streets get lighter, calmer stone and the
  // roofs go darker, so the paths you can run on stand out.
  const dark = luminance(board.base) < 64;
  const roof = dark
    ? mix(mix(ui.danger, board.rimShadow, 0.42), ink, 0.45)
    : mix(ui.danger, board.rimShadow, 0.42);
  const brick = dark
    ? mix(mix(ui.danger, board.rim, 0.55), light, 0.12)
    : mix(ui.danger, board.rim, 0.55);
  const mask = mix(ui.danger, 0xc0302a, 0.5);
  const stone = dark
    ? mix(mix(board.base, board.rim, 0.35), light, 0.2)
    : mix(board.base, board.rim, 0.25);
  return {
    brick,
    brickJoint: mix(brick, ink, 0.35),
    stone,
    stoneJoint: dark ? mix(stone, ink, 0.3) : mix(board.base, board.rimShadow, 0.45),
    stoneSpeckles: dark ? board.texture.map((c) => mix(c, stone, 0.8)) : board.texture,
    roof,
    roofShade: mix(roof, ink, 0.3),
    roofLight: mix(roof, light, 0.18),
    wall: mix(brick, ink, 0.2),
    wood: mix(board.rimShadow, ink, 0.15),
    woodLight: mix(board.rimShadow, ui.accent, 0.3),
    gold: highlights.selected,
    whitewash: mix(light, board.base, 0.15),
    water: mix(highlights.move, board.rimShadow, 0.6),
    waterLight: mix(highlights.move, light, 0.25),
    shadow: pieces.shadow,
    ink,
    light,
    mask,
    maskShade: mix(mask, ink, 0.35),
    mane: mix(0x1a1410, board.rimShadow, 0.25),
    maneLight: mix(0x1a1410, ui.danger, 0.35),
    fang: mix(light, 0xfff8e8, 0.5),
    cloth: SEAT_CLOTH.map((c) => mix(c, board.base, 0.15)),
    skin: mix(0xb07850, board.base, 0.1),
    hair: mix(0x1c1612, ink, 0.3),
    flags: [0x2f5fb0, 0xf2f0e6, 0xc8342c, 0x3f8f45, 0xe8b820].map((c) => mix(c, board.base, 0.2)),
    sweet: {
      laddu: mix(0xf0a020, board.base, 0.1),
      jeri: mix(0xf07818, board.base, 0.1),
      yomari: mix(0xf4ece0, board.base, 0.15),
      peda: mix(0xd8b890, board.base, 0.1),
    },
    me: highlights.selectable,
    danger: ui.danger,
    text: ui.text,
    textBg: ui.surface,
  };
}

export const css = (c: number) => toHex(c);
