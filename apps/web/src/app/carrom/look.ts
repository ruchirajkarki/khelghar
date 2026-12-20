/**
 * How the carrom board looks, worked out from the current site theme, so
 * every theme gets a matching board with no colours of the game's own:
 * Temple Stone gives an old wooden board, Night a neon one, and so on.
 * If the theme system later gets a `games.carrom` block, read it here.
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

export interface CoinLook {
  face: number;
  rim: number;
  inner: number;
}

export interface CarromLook {
  frame: number;
  frameEdge: number;
  surface: number;
  surfaceGrain: number[];
  line: number;
  lineAccent: number;
  pocket: number;
  pocketRim: number;
  white: CoinLook;
  black: CoinLook;
  queen: CoinLook;
  striker: CoinLook;
  aim: number;
  aimBad: number;
  shadow: { color: number; alpha: number };
  /** Neon outlines instead of carved coins (Night). */
  glow: boolean;
  /** Corner radius of the frame, as a fraction of the board. */
  corner: number;
}

export function carromLook(theme: Theme): CarromLook {
  const { ui, board, pieces, highlights } = theme;
  const lightIsText = luminance(ui.text) > luminance(ui.surface);
  const light = lightIsText ? ui.text : ui.surface;
  const dark = lightIsText ? ui.background : ui.text;
  const glow = pieces.finish === "glow";
  const coin = (face: number, toward: number): CoinLook => ({
    face,
    rim: mix(face, toward, 0.35),
    inner: mix(face, toward, 0.12),
  });
  return {
    // Carved themes get a warm, wooden board; flat and neon ones keep their own surface.
    frame: glow
      ? board.rim
      : pieces.finish === "carved"
        ? mix(mix(ui.accent, 0x000000, 0.55), board.rim, 0.3)
        : board.rim,
    frameEdge: board.rimShadow,
    // Stone themes get a pale plywood surface, like a real board.
    surface:
      board.surface === "stone"
        ? mix(mix(ui.accent, 0xffffff, 0.5), board.base, 0.25)
        : pieces.finish === "carved"
          ? mix(board.base, ui.accent, 0.3)
          : board.base,
    surfaceGrain: board.texture.length ? board.texture : [mix(board.base, dark, 0.08)],
    line: board.line,
    lineAccent: board.lineAccent,
    pocket: mix(dark, 0x000000, 0.55),
    pocketRim: mix(board.rimShadow, dark, 0.4),
    white: coin(mix(light, board.base, 0.05), dark),
    black: coin(mix(dark, board.base, glow ? 0.25 : 0.08), light),
    queen: coin(ui.danger, dark),
    striker: coin(glow ? ui.accent : mix(ui.accent, light, 0.25), dark),
    aim: highlights.move,
    aimBad: ui.danger,
    shadow: pieces.shadow,
    glow,
    corner: Math.min(0.04, board.cornerRadius),
  };
}

export const css = (c: number) => toHex(c);
