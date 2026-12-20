/**
 * How the lukamari courtyard looks, worked out from the current site theme
 * so every theme gets a matching courtyard with no colours of the game's own.
 * If the theme system later gets a `games.lukamari` block, read it here.
 */
import type { Kind } from "@khelghar/lukamari";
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

export interface PropColours {
  main: number;
  shade: number;
  light: number;
  detail: number;
}

export interface LkLook {
  paving: number;
  pavingSpeckles: number[];
  pavingJoint: number;
  roof: number;
  roofShade: number;
  roofLight: number;
  brick: number;
  brickJoint: number;
  wood: number;
  woodLight: number;
  water: number;
  waterLight: number;
  stone: number;
  stoneShade: number;
  gold: number;
  whitewash: number;
  shadow: { color: number; alpha: number };
  ink: number;
  props: Record<Kind, PropColours>;
  flame: number;
  /** Rings and marks. */
  mine: number;
  ally: number;
  found: number;
  miss: number;
  free: number;
  text: number;
  textBg: number;
}

export function lkLook(theme: Theme): LkLook {
  const { ui, board, highlights, pieces } = theme;
  const ink = luminance(ui.text) < luminance(ui.background) ? ui.text : ui.background;
  const light = luminance(ui.text) > luminance(ui.background) ? ui.text : ui.background;
  const roof = mix(ui.danger, board.rimShadow, 0.42);
  const brick = mix(ui.danger, board.rim, 0.5);
  const clay = mix(ui.danger, board.rim, 0.3);
  const fur = mix(ui.accent, board.rimShadow, 0.35);
  const bamboo = mix(ui.accent, board.base, 0.45);
  const feather = mix(board.lineAccent, board.rim, 0.45);
  const cat = mix(board.rim, ink, 0.35);
  const brass = highlights.selected;
  const shade = (c: number) => mix(c, ink, 0.35);
  const lit = (c: number) => mix(c, light, 0.35);
  const p = (main: number, detail: number): PropColours => ({
    main,
    shade: shade(main),
    light: lit(main),
    detail,
  });
  return {
    paving: board.base,
    pavingSpeckles: board.texture,
    pavingJoint: mix(board.base, board.rimShadow, 0.45),
    roof,
    roofShade: mix(roof, ink, 0.3),
    roofLight: mix(roof, light, 0.18),
    brick,
    brickJoint: mix(brick, light, 0.35),
    wood: mix(board.rimShadow, ink, 0.15),
    woodLight: mix(board.rimShadow, ui.accent, 0.3),
    water: mix(highlights.move, board.rimShadow, 0.6),
    waterLight: mix(highlights.move, light, 0.25),
    stone: mix(board.base, board.rim, 0.35),
    stoneShade: mix(board.rim, board.rimShadow, 0.5),
    gold: brass,
    whitewash: mix(light, board.base, 0.2),
    shadow: pieces.shadow,
    ink,
    props: {
      pot: p(clay, mix(clay, ink, 0.6)),
      pigeon: p(feather, mix(highlights.move, feather, 0.45)),
      dog: p(fur, mix(fur, ink, 0.6)),
      basket: p(bamboo, mix(bamboo, ink, 0.45)),
      cat: p(cat, mix(cat, ink, 0.55)),
      lamp: p(brass, mix(brass, ink, 0.5)),
    },
    flame: ui.accent,
    mine: highlights.selectable,
    ally: highlights.move,
    found: highlights.selected,
    miss: ui.danger,
    free: light,
    text: ui.text,
    textBg: ui.surface,
  };
}

export const css = (c: number) => toHex(c);
