/** Painted bands on the fired pot: up to three, at the rim, shoulder and belly. */

export type Zone = "rim" | "shoulder" | "belly";
export type Pattern = "line" | "dots" | "wave" | "zigzag";
export type PaintColor = "white" | "black" | "red";

export interface Band {
  pattern: Pattern;
  color: PaintColor;
}

/** Which band is painted where. A missing zone is plain clay. */
export type Painting = Partial<Record<Zone, Band>>;

/** Where each band sits, as fractions of the pot's height. */
export const ZONES: { id: Zone; label: string; from: number; to: number }[] = [
  { id: "rim", label: "Rim", from: 0.84, to: 0.95 },
  { id: "shoulder", label: "Shoulder", from: 0.6, to: 0.72 },
  { id: "belly", label: "Belly", from: 0.34, to: 0.46 },
];

export const PATTERNS: { id: Pattern; label: string }[] = [
  { id: "line", label: "Line" },
  { id: "dots", label: "Dots" },
  { id: "wave", label: "Wave" },
  { id: "zigzag", label: "Zigzag" },
];

export const PAINT_COLORS: { id: PaintColor; label: string }[] = [
  { id: "white", label: "White" },
  { id: "black", label: "Black" },
  { id: "red", label: "Red" },
];

/** 0..100: how closely the painting follows what the customer asked for. */
export function paintScore(painting: Painting, request: Painting): number {
  let sum = 0;
  for (const z of ZONES) {
    const want = request[z.id];
    const got = painting[z.id];
    if (!want) sum += got ? 0.5 : 1;
    else if (!got) sum += 0;
    else if (got.pattern === want.pattern && got.color === want.color) sum += 1;
    else if (got.pattern === want.pattern) sum += 0.6;
    else if (got.color === want.color) sum += 0.4;
  }
  return Math.round((100 * sum) / ZONES.length);
}

/** "a white wave on the rim and a red line on the belly", or "plain". */
export function describePainting(p: Painting): string {
  const parts = ZONES.filter((z) => p[z.id]).map((z) => {
    const b = p[z.id]!;
    const name = b.pattern === "dots" ? "dots" : `a ${b.pattern}`;
    return `${b.color} ${name} on the ${z.label.toLowerCase()}`.replace(/^(\w+) a /, "a $1 ");
  });
  if (!parts.length) return "plain, no paint";
  if (parts.length === 1) return parts[0]!;
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}
