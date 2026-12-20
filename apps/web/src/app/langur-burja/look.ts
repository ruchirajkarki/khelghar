/**
 * How Langur Burja looks, worked out from the current site theme, so every
 * theme gets matching dice and mat with no colors of the game's own.
 * If the theme system later gets a `games.langurBurja` block, read it here.
 */
import type { Face } from "@khelghar/langur-burja";
import { type Theme, toHex } from "@khelghar/themes";

function luminance(c: number) {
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
function readable(c: number, bg: number, ink: number) {
  let out = c;
  for (let t = 0.15; Math.abs(luminance(out) - luminance(bg)) < 70 && t <= 1; t += 0.15)
    out = mix(c, ink, t);
  return out;
}

export interface LbLook {
  mat: number;
  matTexture: number[];
  rim: number;
  rimShadow: number;
  /** Die body and its shaded edge. */
  die: number;
  dieEdge: number;
  /** Highlight around dice that paid out for you. */
  hit: number;
  faceColor: Record<Face, number>;
}

export function lbLook(theme: Theme): LbLook {
  const { ui, board, highlights } = theme;
  // Dice are the lightest color the theme has, ink the darkest.
  const die = luminance(ui.text) > luminance(ui.surface) ? ui.text : ui.surface;
  const ink = luminance(ui.text) > luminance(ui.background) ? ui.background : ui.text;
  const red = ui.danger;
  return {
    mat: board.base,
    matTexture: board.texture,
    rim: board.rim,
    rimShadow: board.rimShadow,
    die,
    dieEdge: mix(die, ink, 0.25),
    hit: highlights.selected,
    faceColor: {
      crown: readable(highlights.selected, die, ink),
      flag: readable(ui.accent, die, ink),
      heart: readable(red, die, ink),
      diamond: readable(red, die, ink),
      spade: ink,
      club: ink,
    },
  };
}

export const css = (c: number) => toHex(c);
