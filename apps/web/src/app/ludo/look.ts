/**
 * How Ludo looks, worked out from the current site theme so every theme gets
 * a matching board with no colours of the game's own. The one exception is
 * the four side colours: players must tell them apart in every theme, so
 * they start from fixed earthy pigments (sindoor, leaf, turmeric, indigo),
 * one per corner of the board, nudged a little toward the theme. If the
 * Theme type later gets `games.ludo`, read it here.
 */
import type { Corner } from "@khelghar/ludo";
import { type Theme, toHex } from "@khelghar/themes";
import { luma, mix } from "@/lib/art";

/** By corner: top left, top right, bottom right, bottom left. */
const PIGMENTS = [0xc0392b, 0x3f8a46, 0xd99a1e, 0x2e4c96];
export const SIDE_NAMES = ["Sindoor", "Leaf", "Turmeric", "Indigo"];

export interface LudoLook {
  frame: number;
  frameShadow: number;
  cell: number;
  cellLine: number;
  /** Faint marks: star squares, arrows. */
  mark: number;
  ink: number;
  /** The centre stone. */
  stone: number;
  turnRing: number;
  hint: number;
  /** One per corner. */
  sides: number[];
  /** Side colour washed onto the board (yards, home columns). */
  sideWash: number[];
  /** The yard's inner courtyard. */
  court: number[];
  tokenRim: number;
  shadow: number;
  text: number;
}

export function ludoLook(theme: Theme): LudoLook {
  const { ui, board, highlights } = theme;
  const dark = luma(ui.background) < 0.43;
  const ink = dark ? 0x141210 : 0x23170d;
  const cell = board.base;
  const light = luma(cell) > 0.5;
  const sides = PIGMENTS.map((p) => mix(p, ui.accent, 0.1));
  return {
    frame: board.rim,
    frameShadow: board.rimShadow,
    cell,
    cellLine: mix(cell, ink, 0.4),
    mark: mix(cell, light ? ink : 0xffffff, 0.38),
    ink,
    stone: mix(board.rim, cell, 0.35),
    turnRing: highlights.selected,
    hint: highlights.move,
    sides,
    sideWash: sides.map((s) => mix(cell, s, light ? 0.62 : 0.55)),
    court: sides.map((s) => mix(cell, s, light ? 0.14 : 0.2)),
    tokenRim: dark ? 0xf1e6d2 : 0x24170c,
    shadow: board.rimShadow,
    text: light ? mix(ink, cell, 0.1) : 0xf3ece0,
  };
}

/** Side colour for a corner, for the page's HTML parts. */
export const sideCss = (look: LudoLook, corner: Corner) => toHex(look.sides[corner]);
export const css = (c: number) => toHex(c);
