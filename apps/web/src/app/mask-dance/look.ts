/**
 * How the mask dance looks, worked out from the current site theme, so
 * every theme gets a matching stage, dancer and note track with no colors
 * of the game's own. If the theme system later gets a `games.maskDance`
 * block, read it here.
 */
import { toHex, type Theme } from "@khelghar/themes";

export function luminance(c: number) {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

export function mix(a: number, b: number, t: number) {
  const ch = (c: number, s: number) => (c >> s) & 255;
  const m = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}

export interface DanceLook {
  /** Sky from top to horizon. */
  skyTop: number;
  skyLow: number;
  /** Temple silhouette and its lit edges. */
  temple: number;
  templeEdge: number;
  /** Paving of the square. */
  ground: number;
  groundLine: number;
  /** What hangs over the square. */
  decor: "flags" | "stars" | "mountains";
  decorColors: number[];
  /** The crowd, back row to front. */
  crowd: number[];
  crowdSkin: number[];
  /** Marigold petals thrown when the crowd goes wild. */
  petals: number[];
  /** The masked dancer. */
  mask: number;
  maskShade: number;
  maskEyes: number;
  pupil: number;
  crown: number;
  hair: number;
  jacket: number;
  skirt: number;
  skirtBand: number;
  skin: number;
  /** Second dancer in a dance-off wears different colors. */
  rival: { mask: number; maskShade: number; jacket: number; skirt: number; skirtBand: number };
  /** Note track. */
  track: number;
  trackLine: number;
  drumNote: number;
  drumNoteRim: number;
  cymbalNote: number;
  cymbalNoteRim: number;
  hitRing: number;
  text: number;
  muted: number;
  judgment: { perfect: number; good: number; ok: number; miss: number };
}

export function danceLook(theme: Theme): DanceLook {
  const { ui, board, highlights } = theme;
  const dark = luminance(ui.background) < 128;
  const ink = dark ? ui.background : ui.text;
  const paper = dark ? ui.text : ui.background;
  const red = ui.danger;
  const gold = highlights.selected;
  const decor: DanceLook["decor"] =
    board.surface === "night" ? "stars" : board.surface === "snow" ? "mountains" : "flags";
  const skin = mix(0xc99566, board.base, 0.15);
  return {
    skyTop: dark ? mix(ui.background, 0x000000, 0.2) : mix(ui.surface, ui.accent, 0.08),
    skyLow: dark ? mix(ui.surfaceRaised, ui.accent, 0.22) : mix(ui.background, highlights.placeHint, 0.5),
    temple: dark ? mix(ui.background, board.rimShadow, 0.5) : mix(board.rim, ui.text, 0.25),
    templeEdge: dark ? mix(ui.accent, ui.background, 0.35) : mix(board.rim, paper, 0.35),
    ground: mix(board.base, ink, dark ? 0.45 : 0.1),
    groundLine: mix(board.base, ink, dark ? 0.62 : 0.25),
    decor,
    decorColors: [red, gold, ui.accent, mix(ui.accent, paper, 0.5), highlights.move],
    crowd: [
      mix(ui.surfaceRaised, ink, 0.35),
      mix(ui.border, ink, 0.2),
      mix(ui.surface, ink, 0.5),
    ],
    crowdSkin: [mix(skin, ink, 0.45), mix(skin, ink, 0.3), mix(skin, ink, 0.55)],
    petals: [gold, mix(gold, red, 0.35), mix(red, gold, 0.3)],
    mask: mix(red, 0x9c1b12, 0.35),
    maskShade: mix(red, 0x000000, 0.45),
    maskEyes: 0xfff4dc,
    pupil: 0x1a0c06,
    crown: gold,
    hair: dark ? mix(ui.background, 0x000000, 0.4) : mix(ui.text, 0x000000, 0.3),
    jacket: mix(ui.accent, ink, 0.2),
    skirt: mix(gold, red, 0.15),
    skirtBand: mix(red, ink, 0.25),
    skin,
    rival: {
      mask: mix(highlights.move, 0x1f4a7a, 0.55),
      maskShade: mix(highlights.move, 0x000000, 0.55),
      jacket: mix(highlights.move, ink, 0.35),
      skirt: mix(paper, highlights.move, 0.25),
      skirtBand: mix(highlights.move, ink, 0.4),
    },
    track: mix(ui.surface, ink, 0.25),
    trackLine: ui.border,
    drumNote: mix(red, ink, 0.1),
    drumNoteRim: mix(red, paper, 0.55),
    cymbalNote: gold,
    cymbalNoteRim: mix(gold, ink, 0.45),
    hitRing: ui.text,
    text: ui.text,
    muted: ui.textMuted,
    judgment: {
      perfect: gold,
      good: highlights.move,
      ok: ui.textMuted,
      miss: red,
    },
  };
}

export const css = (c: number) => toHex(c);
