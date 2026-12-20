/**
 * Piece art, drawn in code from the theme's colors: a round token (carved,
 * flat or glowing) with a tiger or goat emblem on it. Emblems are designed
 * in a 100x100 box centred on 0,0 and scaled to the piece.
 */

import type { PieceStyle, PiecesStyle } from "@khelghar/themes";
import type { Graphics } from "pixi.js";

function mix(a: number, b: number, t: number) {
  const ch = (c: number, s: number) => (c >> s) & 0xff;
  const m = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}

export function drawToken(g: Graphics, r: number, s: PieceStyle, finish: PiecesStyle) {
  const [edge, middle, center] = s.token;

  if (finish.shadow.alpha > 0) {
    g.ellipse(0, r * 0.14, r * 1.02, r * 0.98).fill({
      color: finish.shadow.color,
      alpha: finish.shadow.alpha,
    });
  }

  if (finish.finish === "glow") {
    for (const [k, alpha] of [
      [1.55, 0.06],
      [1.35, 0.12],
      [1.18, 0.22],
    ] as const) {
      g.circle(0, 0, r * k).fill({ color: s.ring, alpha });
    }
    g.circle(0, 0, r).fill(middle);
    g.circle(0, 0, r).stroke({ width: r * 0.08, color: s.ring });
    g.circle(0, 0, r * 0.84).stroke({ width: r * 0.025, color: s.ring, alpha: 0.5 });
    return;
  }

  if (finish.finish === "flat") {
    g.circle(0, 0, r).fill(middle);
    g.circle(0, 0, r * 0.86).stroke({ width: r * 0.04, color: s.emblem, alpha: 0.35 });
    return;
  }

  // Carved: the side of the token, then a soft dome on top.
  g.circle(0, r * 0.06, r).fill(mix(edge, 0x000000, 0.35));
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const color = t < 0.5 ? mix(edge, middle, t * 2) : mix(middle, center, (t - 0.5) * 2);
    g.circle(-r * 0.08 * t, -r * 0.1 * t, r * (1 - 0.55 * t)).fill(color);
  }
  // Wood grain.
  if (s.grain !== undefined) {
    for (let i = -3; i <= 3; i++) {
      const y = i * r * 0.24;
      const half = Math.sqrt(Math.max(0, r * r * 0.8 - y * y));
      g.moveTo(-half, y).bezierCurveTo(-half / 3, y - r * 0.08, half / 3, y + r * 0.08, half, y);
    }
    g.stroke({ width: Math.max(1, r * 0.025), color: s.grain, alpha: 0.35 });
  }
  // Bevel: light top-left, dark bottom-right, and a fine ring.
  g.arc(0, 0, r * 0.94, Math.PI * 1.05, Math.PI * 1.65).stroke({
    width: r * 0.06,
    color: 0xffffff,
    alpha: 0.28,
    cap: "round",
  });
  g.arc(0, 0, r * 0.94, Math.PI * 0.05, Math.PI * 0.65).stroke({
    width: r * 0.06,
    color: 0x000000,
    alpha: 0.22,
    cap: "round",
  });
  g.circle(0, 0, r).stroke({ width: Math.max(1.2, r * 0.05), color: s.ring });
  g.circle(0, 0, r * 0.8).stroke({ width: Math.max(1, r * 0.025), color: s.ring, alpha: 0.45 });
}

export function drawEmblem(
  g: Graphics,
  kind: "tiger" | "goat",
  r: number,
  s: PieceStyle,
  finish: PiecesStyle,
) {
  const k = (r * 0.74) / 45;
  const P = (pts: number[]) => pts.map((v) => v * k);
  const glow = finish.finish === "glow";

  if (kind === "tiger") {
    // Ears.
    for (const d of [-1, 1]) {
      g.poly(P([d * 16, -26, d * 34, -40, d * 36, -18])).fill(s.emblem);
      g.poly(P([d * 20, -27, d * 31, -35, d * 32, -22])).fill(s.emblemDetail);
    }
    // Head with cheek ruffs.
    g.poly(
      P([
        0, -34, 18, -31, 30, -20, 34, -6, 42, 2, 34, 6, 40, 14, 30, 16, 32, 24, 18, 30, 0, 36, -18,
        30, -32, 24, -30, 16, -40, 14, -34, 6, -42, 2, -34, -6, -30, -20, -18, -31,
      ]),
    ).fill(s.emblem);
    // Forehead marks.
    g.poly(P([0, -33, -5, -18, 0, -12, 5, -18])).fill(s.emblemDetail);
    for (const d of [-1, 1]) {
      g.poly(P([d * 10, -30, d * 13, -30, d * 12, -20, d * 9, -21])).fill(s.emblemDetail);
      g.poly(P([d * 18, -27, d * 21, -25, d * 17, -17, d * 15, -19])).fill(s.emblemDetail);
      // Eyes.
      g.poly(P([d * 6, -6, d * 19, -11, d * 22, -6, d * 9, -2])).fill(s.emblemDetail);
      // Cheek stripes.
      g.poly(P([d * 34, -4, d * 22, 1, d * 23, 4, d * 33, 1])).fill(s.emblemDetail);
      g.poly(P([d * 34, 9, d * 23, 9, d * 23, 12, d * 31, 13])).fill(s.emblemDetail);
    }
    // Muzzle, nose and mouth.
    g.poly(P([-5, 5, 5, 5, 0, 12])).fill(s.emblemDetail);
    g.moveTo(0, 12 * k).lineTo(0, 18 * k);
    g.moveTo(0, 18 * k).quadraticCurveTo(-6 * k, 24 * k, -12 * k, 19 * k);
    g.moveTo(0, 18 * k).quadraticCurveTo(6 * k, 24 * k, 12 * k, 19 * k);
    g.stroke({ width: Math.max(1, 2.6 * k), color: s.emblemDetail, cap: "round" });
  } else {
    // Curved horns.
    for (const d of [-1, 1]) {
      g.moveTo(d * 7 * k, -22 * k)
        .bezierCurveTo(d * 8 * k, -40 * k, d * 26 * k, -46 * k, d * 34 * k, -34 * k)
        .stroke({ width: 7 * k, color: s.emblem, cap: "round" });
      g.moveTo(d * 13 * k, -33 * k).lineTo(d * 16 * k, -30 * k);
      g.moveTo(d * 20 * k, -38 * k).lineTo(d * 22 * k, -34 * k);
      g.stroke({ width: Math.max(1, 1.8 * k), color: s.emblemDetail, alpha: 0.7, cap: "round" });
    }
    // Ears.
    for (const d of [-1, 1]) {
      g.poly(P([d * 13, -16, d * 38, -14, d * 42, -8, d * 16, -6])).fill(s.emblem);
      g.poly(P([d * 18, -13, d * 36, -12, d * 38, -9, d * 19, -9])).fill(s.emblemDetail);
    }
    // Long face.
    g.poly(
      P([0, -26, 14, -21, 16, -8, 12, 12, 8, 24, 0, 28, -8, 24, -12, 12, -16, -8, -14, -21]),
    ).fill(s.emblem);
    // Beard.
    g.poly(P([-6, 24, 6, 24, 2, 42, 0, 44, -2, 42])).fill(s.emblem);
    // Eyes and nostrils.
    for (const d of [-1, 1]) {
      g.poly(P([d * 4, -7, d * 13, -9, d * 12, -4])).fill(s.emblemDetail);
      g.circle(d * 4 * k, 18 * k, 1.8 * k).fill(s.emblemDetail);
    }
    g.moveTo(-5 * k, 24 * k)
      .quadraticCurveTo(0, 26 * k, 5 * k, 24 * k)
      .stroke({ width: Math.max(1, 1.6 * k), color: s.emblemDetail, cap: "round" });
  }

  if (glow) {
    g.circle(0, 0, r * 0.75).fill({ color: s.emblem, alpha: 0.06 });
  }
}
