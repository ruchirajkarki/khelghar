/** Colour helpers for matching theme colours to picture variants. */

/** Hue of a 0xRRGGBB colour, 0..360. */
export function hueOf(c: number) {
  const r = ((c >> 16) & 255) / 255,
    g = ((c >> 8) & 255) / 255,
    b = (c & 255) / 255;
  const mx = Math.max(r, g, b),
    mn = Math.min(r, g, b),
    d = mx - mn;
  if (d < 1e-6) return 0;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/** The name whose hue is nearest to `hue`, from [name, hue] pairs. */
export function nearestByHue<T extends string>(hue: number, options: [T, number][]): T | null {
  let best: T | null = null;
  let bestD = Infinity;
  for (const [n, h] of options) {
    const d = Math.min(Math.abs(hue - h), 360 - Math.abs(hue - h));
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}
