/**
 * Art kit: small drawing helpers shared by the PixiJS games, so every game
 * gets the same finish (soft shadows, bevelled frames, carved bands, wood,
 * stone, brass) without image files. Everything is drawn in code from the
 * colours a game passes in, so it follows the current theme.
 *
 * Helpers only add shapes to a Graphics; they never clear it.
 */
import type { Graphics } from "pixi.js";

export type Rect = { x: number; y: number; w: number; h: number };

/** Small seeded random numbers, so textures look the same on every redraw. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Blend two 0xRRGGBB colours; t = 0 gives a, t = 1 gives b. */
export function mix(a: number, b: number, t: number) {
  const ch = (c: number, s: number) => (c >> s) & 0xff;
  const m = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}
export const lighten = (c: number, t: number) => mix(c, 0xffffff, t);
export const darken = (c: number, t: number) => mix(c, 0x000000, t);

/** Rough brightness 0..1, to pick light or dark details on a colour. */
export function luma(c: number) {
  return (0.299 * ((c >> 16) & 0xff) + 0.587 * ((c >> 8) & 0xff) + 0.114 * (c & 0xff)) / 255;
}

/**
 * A soft drop shadow under a rounded box: a few widening, faint layers.
 * Draw it before the box.
 */
export function softShadow(
  g: Graphics,
  r: Rect,
  radius: number,
  opts: { color?: number; alpha?: number; spread?: number; dy?: number; layers?: number } = {},
) {
  const { color = 0x000000, alpha = 0.35, spread = 12, dy = spread * 0.45, layers = 5 } = opts;
  for (let i = layers; i >= 1; i--) {
    const k = (i / layers) * spread;
    g.roundRect(r.x - k * 0.6, r.y + dy - k * 0.4, r.w + k * 1.2, r.h + k * 1.2, radius + k).fill({
      color,
      alpha: (alpha / layers) * 1.4,
    });
  }
}

/**
 * Light from the top left: a faint bright wash near the top and a darker
 * edge all round (vignette), drawn inside the box only.
 */
export function lightAndVignette(
  g: Graphics,
  r: Rect,
  radius: number,
  opts: { light?: number; shade?: number; lightColor?: number; shadeColor?: number } = {},
) {
  const { light = 0.12, shade = 0.28, lightColor = 0xffffff, shadeColor = 0x000000 } = opts;
  const steps = 14;
  // Top light: bands that fade downwards.
  for (let i = 0; i < steps; i++) {
    const h = (r.h * 0.45 * (steps - i)) / steps;
    g.roundRect(r.x, r.y, r.w, h, Math.min(radius, h / 2)).fill({
      color: lightColor,
      alpha: light / steps,
    });
  }
  // Vignette: rings that get darker towards the edge.
  const edge = Math.min(r.w, r.h) * 0.16;
  for (let i = 0; i < steps; i++) {
    const wdt = (edge * (i + 1)) / steps;
    g.roundRect(
      r.x + wdt / 2,
      r.y + wdt / 2,
      r.w - wdt,
      r.h - wdt,
      Math.max(0, radius - wdt / 2),
    ).stroke({
      width: wdt,
      color: shadeColor,
      alpha: shade / steps,
    });
  }
}

/**
 * A raised, bevelled frame (like a wooden or stone tray). The face is the
 * rim; `inner` is the opening, returned so the caller can paint inside.
 */
export function bevelFrame(
  g: Graphics,
  r: Rect,
  radius: number,
  rim: number,
  face: number,
  opts: { edge?: number; highlight?: number; depth?: number } = {},
): Rect & { r: number } {
  const { edge = darken(face, 0.45), highlight = 0.22, depth = Math.max(2, rim * 0.18) } = opts;
  // Side of the tray.
  g.roundRect(r.x, r.y + depth, r.w, r.h, radius).fill(edge);
  // Face.
  g.roundRect(r.x, r.y, r.w, r.h, radius).fill(face);
  // Top-left light and bottom-right dark on the face.
  g.roundRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2, radius).stroke({
    width: Math.max(1, rim * 0.12),
    color: 0xffffff,
    alpha: highlight,
  });
  const inner = {
    x: r.x + rim,
    y: r.y + rim,
    w: r.w - 2 * rim,
    h: r.h - 2 * rim,
    r: Math.max(0, radius - rim * 0.6),
  };
  // The opening is cut in: dark lip at the top, light lip at the bottom.
  g.roundRect(inner.x - 1, inner.y - 1, inner.w + 2, inner.h + 2, inner.r + 1).fill(
    darken(face, 0.35),
  );
  g.roundRect(inner.x, inner.y + Math.max(1, rim * 0.08), inner.w, inner.h, inner.r).fill({
    color: 0xffffff,
    alpha: highlight * 0.6,
  });
  return inner;
}

/** Motif repeated around a rectangular band (a carved border). */
export type BandMotif = "dots" | "diamonds" | "petals" | "triangles" | "studs";

/**
 * Repeats a small motif around the band between an outer box and an inner
 * box `t` smaller on each side. Good for carved rims and cloth borders.
 */
export function carvedBand(
  g: Graphics,
  outer: Rect,
  t: number,
  color: number,
  motif: BandMotif,
  opts: { alpha?: number; accent?: number; spacing?: number } = {},
) {
  const { alpha = 0.85, accent = darken(color, 0.4), spacing = t * 1.15 } = opts;
  const cx0 = outer.x + t / 2;
  const cy0 = outer.y + t / 2;
  const cx1 = outer.x + outer.w - t / 2;
  const cy1 = outer.y + outer.h - t / 2;
  const sides: [number, number, number, number, number][] = [
    [cx0, cy0, cx1, cy0, 0],
    [cx1, cy0, cx1, cy1, Math.PI / 2],
    [cx1, cy1, cx0, cy1, Math.PI],
    [cx0, cy1, cx0, cy0, -Math.PI / 2],
  ];
  const s = t * 0.32;
  for (const [ax, ay, bx, by, ang] of sides) {
    const len = Math.hypot(bx - ax, by - ay);
    const n = Math.max(1, Math.floor(len / spacing));
    for (let i = 1; i < n; i++) {
      const x = ax + ((bx - ax) * i) / n;
      const y = ay + ((by - ay) * i) / n;
      const ux = Math.cos(ang),
        uy = Math.sin(ang);
      const nx = -uy,
        ny = ux;
      switch (motif) {
        case "dots":
          g.circle(x, y, s * 0.55).fill({ color, alpha });
          break;
        case "studs":
          g.circle(x + s * 0.12, y + s * 0.15, s * 0.7).fill({ color: accent, alpha: alpha * 0.8 });
          g.circle(x, y, s * 0.7).fill({ color, alpha });
          g.circle(x - s * 0.22, y - s * 0.25, s * 0.25).fill({
            color: 0xffffff,
            alpha: alpha * 0.45,
          });
          break;
        case "diamonds":
          g.poly([
            x - ux * s,
            y - uy * s,
            x + nx * s * 0.9,
            y + ny * s * 0.9,
            x + ux * s,
            y + uy * s,
            x - nx * s * 0.9,
            y - ny * s * 0.9,
          ]).fill({ color, alpha });
          g.circle(x, y, s * 0.28).fill({ color: accent, alpha });
          break;
        case "triangles":
          g.poly([
            x - ux * s,
            y - uy * s + 0,
            x + ux * s,
            y + uy * s,
            x - nx * s * 1.1,
            y - ny * s * 1.1,
          ]).fill({ color, alpha });
          break;
        case "petals": {
          // Lotus petal pointing outwards (away from the board).
          const px = x - nx * s * 1.1,
            py = y - ny * s * 1.1;
          g.moveTo(x - ux * s * 0.8 + nx * s * 0.5, y - uy * s * 0.8 + ny * s * 0.5)
            .quadraticCurveTo(
              x - ux * s * 0.9 - nx * s * 0.6,
              y - uy * s * 0.9 - ny * s * 0.6,
              px,
              py,
            )
            .quadraticCurveTo(
              x + ux * s * 0.9 - nx * s * 0.6,
              y + uy * s * 0.9 - ny * s * 0.6,
              x + ux * s * 0.8 + nx * s * 0.5,
              y + uy * s * 0.8 + ny * s * 0.5,
            )
            .closePath()
            .fill({ color, alpha });
          g.moveTo(x + nx * s * 0.3, y + ny * s * 0.3)
            .lineTo(px + nx * s * 0.25, py + ny * s * 0.25)
            .stroke({ width: Math.max(1, s * 0.14), color: accent, alpha: alpha * 0.7 });
          break;
        }
      }
    }
  }
  // Corner rosettes.
  for (const [x, y] of [
    [cx0, cy0],
    [cx1, cy0],
    [cx1, cy1],
    [cx0, cy1],
  ]) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      g.ellipse(x + Math.cos(a) * s * 0.75, y + Math.sin(a) * s * 0.75, s * 0.42, s * 0.42).fill({
        color,
        alpha: alpha * 0.9,
      });
    }
    g.circle(x, y, s * 0.55).fill({ color: accent, alpha });
    g.circle(x, y, s * 0.28).fill({ color, alpha });
  }
}

/** Wood grain inside a box: wavy lines plus a couple of knots. */
export function woodGrain(
  g: Graphics,
  r: Rect,
  base: number,
  opts: {
    seed?: number;
    lines?: number;
    vertical?: boolean;
    alpha?: number;
    dark?: number;
    light?: number;
  } = {},
) {
  const {
    seed = 5,
    lines = 18,
    vertical = false,
    alpha = 0.22,
    dark = darken(base, 0.35),
    light = lighten(base, 0.18),
  } = opts;
  const rand = rng(seed);
  const L = vertical ? r.h : r.w;
  const across = vertical ? r.w : r.h;
  // Broad planks of slightly different tone.
  const planks = Math.max(1, Math.round(across / Math.max(40, across / 5)));
  for (let p = 0; p < planks; p++) {
    const tone = rand() < 0.5 ? dark : light;
    const o = (across * p) / planks;
    const sz = across / planks;
    if (vertical) g.rect(r.x + o, r.y, sz, r.h).fill({ color: tone, alpha: 0.08 + rand() * 0.06 });
    else g.rect(r.x, r.y + o, r.w, sz).fill({ color: tone, alpha: 0.08 + rand() * 0.06 });
    if (p > 0) {
      if (vertical) g.moveTo(r.x + o, r.y).lineTo(r.x + o, r.y + r.h);
      else g.moveTo(r.x, r.y + o).lineTo(r.x + r.w, r.y + o);
      g.stroke({ width: 1, color: dark, alpha: alpha * 1.4 });
    }
  }
  for (let i = 0; i < lines; i++) {
    const off = rand() * across;
    const amp = across * (0.004 + rand() * 0.012);
    const waves = 2 + rand() * 3;
    const ph = rand() * 6.28;
    const steps = 24;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const along = t * L;
      const w = off + Math.sin(t * waves * Math.PI * 2 + ph) * amp;
      const x = vertical ? r.x + w : r.x + along;
      const y = vertical ? r.y + along : r.y + w;
      if (k === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke({ width: Math.max(0.8, across * 0.002), color: i % 3 === 0 ? light : dark, alpha });
  }
  for (let i = 0; i < 2; i++) {
    const kx = r.x + r.w * (0.15 + rand() * 0.7);
    const ky = r.y + r.h * (0.15 + rand() * 0.7);
    const kr = Math.min(r.w, r.h) * (0.012 + rand() * 0.012);
    for (let j = 3; j >= 1; j--) {
      g.ellipse(kx, ky, kr * j * (vertical ? 0.7 : 1.6), kr * j * (vertical ? 1.6 : 0.7)).stroke({
        width: 1,
        color: dark,
        alpha: alpha * 0.9,
      });
    }
    g.ellipse(kx, ky, kr * (vertical ? 0.6 : 1.1), kr * (vertical ? 1.1 : 0.6)).fill({
      color: dark,
      alpha: alpha * 1.6,
    });
  }
}

/** Stone: mottled patches, speckles and a few hairline cracks. */
export function stoneTexture(
  g: Graphics,
  r: Rect,
  colors: number[],
  opts: { seed?: number; speckles?: number; cracks?: number; crackColor?: number } = {},
) {
  const {
    seed = 7,
    speckles = 600,
    cracks = 4,
    crackColor = darken(colors[0] ?? 0x777777, 0.5),
  } = opts;
  const rand = rng(seed);
  const m = Math.min(r.w, r.h);
  for (let i = 0; i < 24; i++) {
    const c = colors[i % colors.length];
    const rad = m * (0.05 + rand() * 0.11);
    g.ellipse(
      r.x + rad + rand() * (r.w - 2 * rad),
      r.y + rad + rand() * (r.h - 2 * rad),
      rad * (0.8 + rand() * 0.6),
      rad,
    ).fill({ color: c, alpha: 0.13 });
  }
  for (let i = 0; i < speckles; i++) {
    const c = colors[i % colors.length];
    g.circle(r.x + rand() * r.w, r.y + rand() * r.h, m * (0.0012 + rand() * 0.0028)).fill({
      color: c,
      alpha: 0.55,
    });
  }
  for (let i = 0; i < cracks; i++) {
    let x = r.x + rand() * r.w;
    let y = r.y + rand() * r.h;
    g.moveTo(x, y);
    for (let k = 0; k < 6; k++) {
      x = Math.min(r.x + r.w, Math.max(r.x, x + (rand() - 0.5) * m * 0.08));
      y = Math.min(r.y + r.h, Math.max(r.y, y + (rand() - 0.3) * m * 0.06));
      g.lineTo(x, y);
    }
    g.stroke({ width: 1, color: crackColor, alpha: 0.28 });
  }
}

/** A round brass (or any metal) stud: rim, face and a bright glint. */
export function metalStud(g: Graphics, x: number, y: number, r: number, color: number) {
  g.circle(x + r * 0.15, y + r * 0.22, r * 1.05).fill({ color: 0x000000, alpha: 0.3 });
  g.circle(x, y, r).fill(darken(color, 0.3));
  g.circle(x - r * 0.06, y - r * 0.08, r * 0.82).fill(color);
  g.circle(x - r * 0.14, y - r * 0.18, r * 0.5).fill(lighten(color, 0.25));
  g.circle(x - r * 0.3, y - r * 0.32, r * 0.2).fill({ color: 0xffffff, alpha: 0.75 });
}

/**
 * Glossy highlight on a round piece: a curved light band at the top left.
 * Call after drawing the piece at 0,0 with radius r.
 */
export function gloss(g: Graphics, r: number, alpha = 0.3) {
  g.ellipse(-r * 0.22, -r * 0.42, r * 0.52, r * 0.26).fill({ color: 0xffffff, alpha: alpha * 0.5 });
  g.ellipse(-r * 0.28, -r * 0.48, r * 0.3, r * 0.13).fill({ color: 0xffffff, alpha });
}

/** A soft round glow (stacked faint circles). */
export function glow(
  g: Graphics,
  x: number,
  y: number,
  r: number,
  color: number,
  alpha = 0.35,
  layers = 5,
) {
  for (let i = layers; i >= 1; i--) {
    g.circle(x, y, (r * i) / layers).fill({ color, alpha: alpha / layers });
  }
}

/**
 * A dhaka-cloth strip: rows of small triangles and diamonds, the woven
 * pattern from Palpa. Colours: [ground, main, light, accent].
 */
export function dhakaStrip(
  g: Graphics,
  r: Rect,
  colors: [number, number, number, number],
  cells = 12,
) {
  const [ground, main, light, accent] = colors;
  g.rect(r.x, r.y, r.w, r.h).fill(ground);
  const cw = r.w / cells;
  const h = r.h;
  for (let i = 0; i < cells; i++) {
    const x = r.x + i * cw;
    g.poly([x, r.y + h, x + cw / 2, r.y + h * 0.1, x + cw, r.y + h]).fill({
      color: main,
      alpha: 0.9,
    });
    g.poly([
      x + cw / 2,
      r.y + h * 0.42,
      x + cw * 0.68,
      r.y + h * 0.68,
      x + cw / 2,
      r.y + h * 0.94,
      x + cw * 0.32,
      r.y + h * 0.68,
    ]).fill(light);
    g.circle(x + cw / 2, r.y + h * 0.68, Math.min(cw, h) * 0.07).fill(accent);
  }
}

/** Easing helpers for tweens. */
export const ease = {
  outCubic: (t: number) => 1 - (1 - t) ** 3,
  inOutQuad: (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  outBack: (t: number) => {
    const c1 = 1.70158,
      c3 = c1 + 1;
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
  },
};
