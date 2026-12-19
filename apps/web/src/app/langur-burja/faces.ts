/**
 * The six die faces as simple shapes on a 100x100 grid. The same shapes
 * draw the betting mat (as SVG in React) and the dice (in PixiJS), so they
 * always match. Colors come from look.ts, which reads the theme.
 */
import type { Face } from "@khelghar/langur-burja";

export type Shape =
  | { kind: "path"; d: string }
  | { kind: "circle"; cx: number; cy: number; r: number };

export const FACE_SHAPES: Record<Face, Shape[]> = {
  crown: [
    { kind: "path", d: "M12 74 L16 30 L34 50 L50 20 L66 50 L84 30 L88 74 Z" },
    { kind: "path", d: "M12 80 H88 V90 H12 Z" },
    { kind: "circle", cx: 16, cy: 27, r: 6 },
    { kind: "circle", cx: 50, cy: 16, r: 6 },
    { kind: "circle", cx: 84, cy: 27, r: 6 },
  ],
  flag: [
    { kind: "path", d: "M18 8 H26 V94 H18 Z" },
    { kind: "path", d: "M26 12 C44 4 58 24 86 14 L86 56 C58 66 44 46 26 54 Z" },
  ],
  heart: [
    {
      kind: "path",
      d: "M50 90 C22 68 6 52 6 33 C6 18 17 8 30 8 C40 8 47 14 50 23 C53 14 60 8 70 8 C83 8 94 18 94 33 C94 52 78 68 50 90 Z",
    },
  ],
  spade: [
    {
      kind: "path",
      d: "M50 6 C40 26 8 40 8 62 C8 76 20 84 32 84 C40 84 46 80 48 76 C46 86 42 91 32 95 L68 95 C58 91 54 86 52 76 C54 80 60 84 68 84 C80 84 92 76 92 62 C92 40 60 26 50 6 Z",
    },
  ],
  diamond: [{ kind: "path", d: "M50 4 L88 50 L50 96 L12 50 Z" }],
  club: [
    { kind: "circle", cx: 50, cy: 28, r: 19 },
    { kind: "circle", cx: 27, cy: 59, r: 19 },
    { kind: "circle", cx: 73, cy: 59, r: 19 },
    { kind: "path", d: "M50 36 L34 60 L66 60 Z" },
    { kind: "path", d: "M45 58 L55 58 L62 95 L38 95 Z" },
  ],
};

export const FACE_NAMES: Record<Face, string> = {
  crown: "Crown",
  flag: "Flag",
  heart: "Heart",
  spade: "Spade",
  diamond: "Diamond",
  club: "Club",
};

/** One face as an SVG string (for PixiJS's Graphics.svg). */
export function faceSvg(face: Face, color: string): string {
  const parts = FACE_SHAPES[face].map((s) =>
    s.kind === "path"
      ? `<path d="${s.d}" fill="${color}"/>`
      : `<circle cx="${s.cx}" cy="${s.cy}" r="${s.r}" fill="${color}"/>`,
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${parts.join("")}</svg>`;
}
