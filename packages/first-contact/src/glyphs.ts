import { MEANINGS, shuffled } from "./language";
import { seededRandom } from "./random";

/** How a glyph is drawn: strokes and dots on a grid 2 wide and 3 tall. */
export interface GlyphShape {
  /** SVG path data in grid units. */
  path: string;
  dots: [x: number, y: number][];
}

/** Pieces a glyph is built from. Each is easy to tell apart at small sizes. */
const STEMS = ["M1 0V3", "M0 0V3", "M2 0V3", "M0 3L2 0", "M0 0L2 3", "M0 1.5H2"];
const MARKS = [
  "M0 0H2",
  "M0 3H2",
  "M0 1A1 1 0 0 1 2 1",
  "M0 2A1 1 0 0 0 2 2",
  "M0 1L1 0L2 1",
  "M0 2L1 3L2 2",
  "M0 1L2 2",
  "M2 1L0 2",
];
const DOTS: [number, number][] = [
  [0.45, 1.5],
  [1.55, 1.5],
];

/** One shape per word. No two words of a language share a stem and a mark. */
export function makeGlyphs(seed: string): GlyphShape[] {
  const rand = seededRandom(`${seed}:glyphs`);
  const marks = shuffled(MARKS, rand);
  const stems = shuffled([...STEMS, ...STEMS], rand);
  return MEANINGS.map((_, i) => {
    const stem = stems[i];
    const dotted = stem !== "M0 1.5H2" && rand() < 0.4;
    return {
      // Every glyph has its own mark, so all eight differ.
      path: `${stem}${marks[i]}`,
      dots: dotted ? [DOTS[stem === "M0 0V3" ? 1 : 0]] : [],
    };
  });
}
