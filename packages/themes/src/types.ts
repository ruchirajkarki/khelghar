import type { TiharLightsLook } from "./tihar-lights";
import type { ChiyaLook } from "./chiya";

/**
 * A theme is plain data. Games and the site read it; nothing visual is
 * hard-coded in a game. Colors are 0xRRGGBB numbers (PixiJS style); the
 * `ui` block also becomes CSS variables for the page around the game.
 */

export type Color = number;

/** Colors for the page around the game (turned into CSS variables). */
export interface UiColors {
  background: Color;
  surface: Color;
  surfaceRaised: Color;
  text: Color;
  textMuted: Color;
  accent: Color;
  /** Text on top of the accent color. */
  accentText: Color;
  border: Color;
  danger: Color;
}

export interface ThemeFonts {
  /** CSS font-family stacks. Bundled fonts (apps/web/src/app/fonts.css) first, system fallbacks after. */
  heading: string;
  body: string;
}

/** What the board itself looks like. */
export interface BoardStyle {
  /** Which painter draws the surface texture. */
  surface: "stone" | "flat" | "fabric" | "snow" | "night";
  base: Color;
  /** Extra colors the surface painter uses (speckles, pattern, stars...). */
  texture: Color[];
  rim: Color;
  rimShadow: Color;
  /** How the lines are drawn. */
  lineStyle: "groove" | "plain" | "double" | "glow";
  line: Color;
  /** Second line color: groove highlight, double-line edge, or glow halo. */
  lineAccent: Color;
  /** Line width as a fraction of the board size. */
  lineWidth: number;
  point: Color;
  /** Board corner radius as a fraction of the board size. */
  cornerRadius: number;
}

/** One kind of piece: a round token with an emblem on it. */
export interface PieceStyle {
  /** Token face, from the edge inwards (drawn as a soft gradient). */
  token: [edge: Color, middle: Color, center: Color];
  /** Thin ring around the token. */
  ring: Color;
  /** The animal emblem. */
  emblem: Color;
  /** Cut-out details inside the emblem (eyes, stripes...). */
  emblemDetail: Color;
  /** Optional faint grain lines on the token (wood). */
  grain?: Color;
}

export interface PiecesStyle {
  /** carved: bevelled token; flat: no bevel; glow: neon outline. */
  finish: "carved" | "flat" | "glow";
  shadow: { color: Color; alpha: number };
  /** Piece radius as a fraction of the distance between points. */
  size: number;
}

export interface HighlightColors {
  selectable: Color;
  selected: Color;
  move: Color;
  capture: Color;
  lastMove: Color;
  placeHint: Color;
}

/** A tiny synth recipe, played with the Web Audio API. No audio files. */
export interface SoundRecipe {
  /** Notes played one after another. */
  notes: {
    wave: "sine" | "triangle" | "square" | "sawtooth" | "noise";
    /** Start pitch in Hz (ignored for noise). */
    freq: number;
    /** End pitch in Hz, for a slide. Defaults to freq. */
    toFreq?: number;
    /** Length in seconds. */
    duration: number;
    /** Peak volume 0..1. */
    gain: number;
    /** Seconds after the sound starts. Defaults to right after the previous note. */
    at?: number;
  }[];
}

export interface ThemeSounds {
  place: SoundRecipe;
  move: SoundRecipe;
  capture: SoundRecipe;
  win: SoundRecipe;
}

/** Tile colours for Akshar, the daily word puzzle. */
export interface AksharTiles {
  /** Right akshara, right place. */
  correct: Color;
  /** Right akshara, another place. */
  present: Color;
  /** Right consonant here, different vowel sign. */
  base: Color;
  /** Not in the word. */
  absent: Color;
  /** Text on a coloured tile. */
  text: Color;
}

export interface Theme {
  id: string;
  name: string;
  description: string;
  ui: UiColors;
  fonts: ThemeFonts;
  board: BoardStyle;
  pieces: PiecesStyle;
  highlights: HighlightColors;
  sounds: ThemeSounds;
  /** Piece looks per game. Baghchal first; future games add their own keys. */
  games: {
    baghchal: { tiger: PieceStyle; goat: PieceStyle };
    akshar: AksharTiles;
    tiharLights: TiharLightsLook;
    chiya: ChiyaLook;
  };
}
