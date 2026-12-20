/**
 * How the Everest climb looks, worked out from the current site theme, so
 * every theme gets a matching mountain with no colours of the game's own.
 * If the theme system later gets a `games.everest` block, read it here.
 */
import type { Role, Weather } from "@khelghar/everest";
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

export interface EverestLook {
  skyTop: number;
  skyBottom: number;
  /** Rock of the mountain, lower and upper. */
  rock: number;
  rockDark: number;
  /** Snow and ice: the lightest colour the theme has. */
  snow: number;
  snowShade: number;
  ridge: number;
  route: number;
  /** Unfixed hard sections, and fixed ropes. */
  danger: number;
  rope: number;
  tent: number;
  text: number;
  textMuted: number;
  deathZone: number;
  roles: Record<Role, number>;
  weatherTint: Record<Weather, { color: number; alpha: number }>;
}

export function everestLook(theme: Theme): EverestLook {
  const { ui, board, highlights } = theme;
  const lightIsText = luminance(ui.text) > luminance(ui.surface);
  const light = lightIsText ? ui.text : ui.surface;
  const dark = lightIsText ? ui.background : ui.text;
  return {
    skyTop: mix(ui.background, ui.accent, 0.08),
    skyBottom: mix(ui.surfaceRaised, ui.background, 0.3),
    rock: mix(board.base, dark, 0.35),
    rockDark: mix(board.rimShadow, dark, 0.3),
    snow: mix(light, ui.surface, 0.06),
    snowShade: mix(light, board.base, 0.28),
    ridge: board.rim,
    route: mix(board.line, light, 0.2),
    danger: ui.danger,
    rope: ui.accent,
    tent: highlights.selected,
    text: ui.text,
    textMuted: ui.textMuted,
    deathZone: ui.danger,
    roles: {
      oxygen: highlights.move,
      rope: ui.accent,
      medic: ui.danger,
      guide: highlights.selectable,
    },
    weatherTint: {
      clear: { color: ui.accent, alpha: 0 },
      windy: { color: light, alpha: 0.06 },
      storm: { color: dark, alpha: 0.35 },
    },
  };
}

export const css = (c: number) => toHex(c);
