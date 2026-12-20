/**
 * How Mokshapat looks, worked out from the current site theme so every theme
 * gets a matching board with no colours of the game's own. The one exception
 * is the four token colours: players must tell them apart in every theme, so
 * they start from fixed earthy pigments (sindoor, indigo, turmeric, leaf)
 * nudged toward the theme. If the Theme type later gets `games.mokshapat`,
 * read it here.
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

const PIGMENTS = [0xc8342b, 0x2f4f9a, 0xe0a72a, 0x3d8a4a];
export const TOKEN_NAMES = ["Sindoor red", "Indigo", "Turmeric", "Leaf green"];

export interface MpLook {
  frame: number;
  frameShadow: number;
  /** Two cell colours that alternate, like an old painted cloth. */
  cellA: number;
  cellB: number;
  cellLine: number;
  number: number;
  /** Tints for virtue and vice squares. */
  virtueCell: number;
  viceCell: number;
  goalCell: number;
  text: number;
  textMuted: number;
  ladderWood: number;
  ladderDark: number;
  snakeBody: number;
  snakeBand: number;
  snakeBelly: number;
  lotus: number;
  lotusCenter: number;
  turnRing: number;
  tokens: number[];
  tokenRim: number;
  shadow: number;
}

export function mpLook(theme: Theme): MpLook {
  const { ui, board, highlights } = theme;
  const dark = luminance(ui.background) < 110;
  const ink = dark ? 0x101010 : 0x1d140c;
  const cellA = board.base;
  const cellB = mix(board.base, board.texture[0] ?? board.rim, 0.35);
  const goodGreen = mix(0x4f8f45, highlights.move, 0.35);
  const badRed = mix(0xb2452d, ui.danger, 0.4);
  return {
    frame: board.rim,
    frameShadow: board.rimShadow,
    cellA,
    cellB,
    cellLine: mix(board.base, ink, 0.35),
    number: mix(board.base, luminance(board.base) > 128 ? ink : 0xffffff, 0.6),
    virtueCell: mix(cellA, goodGreen, 0.38),
    viceCell: mix(cellA, badRed, 0.32),
    goalCell: mix(cellA, highlights.selected, 0.45),
    text: luminance(board.base) > 128 ? mix(ink, board.base, 0.1) : 0xf6efe2,
    textMuted: mix(board.base, luminance(board.base) > 128 ? ink : 0xffffff, 0.55),
    ladderWood: mix(0xb98a4e, board.rim, 0.3),
    ladderDark: mix(0x6b4a26, ink, 0.3),
    snakeBody: mix(0x3f6b3a, ui.accent, 0.15),
    snakeBand: mix(0xd9a441, highlights.selected, 0.3),
    snakeBelly: mix(0xe8d7a8, board.base, 0.3),
    lotus: mix(0xe48aa0, ui.accent, 0.2),
    lotusCenter: mix(0xf2c94c, highlights.selected, 0.3),
    turnRing: highlights.selected,
    tokens: PIGMENTS.map((p) => mix(p, ui.accent, 0.12)),
    tokenRim: dark ? 0xf4ead8 : 0x2a1a0e,
    shadow: board.rimShadow,
  };
}

export const css = (c: number) => toHex(c);
