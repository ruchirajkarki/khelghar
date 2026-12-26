/** Bits of street that several places share. */
import type { Build, Hole } from "../build";
import type { Mat } from "../place";

/** Windows spaced evenly along a wall. */
export const windows = (
  from: number,
  to: number,
  n: number,
  low = 0.8,
  tall = 2,
  wide = 1.5,
): Hole[] =>
  Array.from({ length: n }, (_, i) => ({
    at: from + ((i + 0.5) / n) * (to - from),
    wide,
    low,
    tall,
  }));

/** A house you can't go into: solid, with windows drawn on, and a roof to land on. */
export function house(
  b: Build,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  floors: number,
  o: {
    mat?: Mat;
    tint?: string;
    roof?: "x" | "z" | "flat";
    roofTint?: string;
    fuel?: boolean;
    y?: number;
    /** Which sides have windows: s, n, e, w. Leave out what nobody sees. */
    sides?: string;
  } = {},
): number {
  const y0 = o.y ?? 0;
  const top = y0 + floors * 3.6 + 0.4;
  const mat = o.mat ?? "plaster";
  b.box(mat, [x0, y0, z0], [x1, top, z1], { tint: o.tint });
  b.box("stone", [x0 - 0.06, y0, z0 - 0.06], [x1 + 0.06, y0 + 0.5, z1 + 0.06], { tint: "#9b9488" });
  // Windows are models set into the wall.
  const side = (f: number, x: number, z: number, yaw: number) =>
    b.place.props.push({
      model: f === 0 && Math.abs(x * 7 + z * 3) % 5 < 1.6 ? "front:door" : "front:window",
      at: { x, y: y0 + f * 3.6 + (f === 0 && Math.abs(x * 7 + z * 3) % 5 < 1.6 ? 0 : 1.2), z },
      yaw,
      scale: 1,
      tint: o.tint,
    });
  // Across the road only the front shows; elsewhere all but the back.
  const sides = o.sides ?? (z0 >= 10 ? "n" : "sew");
  for (let f = 0; f < floors; f++) {
    const nx = Math.max(1, Math.floor((x1 - x0) / 2.6));
    for (let i = 0; i < nx; i++) {
      const x = x0 + ((i + 0.5) / nx) * (x1 - x0);
      if (sides.includes("s")) side(f, x, z1, 0);
      if (sides.includes("n")) side(f, x, z0, Math.PI);
    }
    const nz = Math.max(1, Math.floor((z1 - z0) / 3));
    for (let i = 0; i < nz; i++) {
      const z = z0 + ((i + 0.5) / nz) * (z1 - z0);
      if (sides.includes("e")) side(f, x1, z, Math.PI / 2);
      if (sides.includes("w")) side(f, x0, z, -Math.PI / 2);
    }
  }
  const roof = o.roof ?? "x";
  if (roof === "flat") {
    b.box("stone", [x0 - 0.2, top, z0 - 0.2], [x1 + 0.2, top + 0.22, z1 + 0.2], {
      tint: "#a39c90",
    });
    const p = top + 0.22;
    for (const [a, c, d, e] of [
      [x0 - 0.2, z0 - 0.2, x1 + 0.2, z0 + 0.1],
      [x0 - 0.2, z1 - 0.1, x1 + 0.2, z1 + 0.2],
      [x0 - 0.2, z0 + 0.1, x0 + 0.1, z1 - 0.1],
      [x1 - 0.1, z0 + 0.1, x1 + 0.2, z1 - 0.1],
    ])
      b.box(mat, [a, p, c], [d, p + 0.45, e], { tint: o.tint });
    return p;
  }
  const rise = (roof === "x" ? z1 - z0 : x1 - x0) * 0.32;
  b.gable("slate", [x0, z0], [x1, z1], top, rise, roof, {
    tint: o.roofTint ?? "#8d5a44",
    fuel: o.fuel ? "wood" : undefined,
  });
  if (roof === "x") {
    b.gableEnd(mat, [x0 + 0.15, z0], [x0 + 0.15, z1], top, rise, { tint: o.tint });
    b.gableEnd(mat, [x1 - 0.15, z0], [x1 - 0.15, z1], top, rise, { tint: o.tint });
  } else {
    b.gableEnd(mat, [x0, z0 + 0.15], [x1, z0 + 0.15], top, rise, { tint: o.tint });
    b.gableEnd(mat, [x0, z1 - 0.15], [x1, z1 - 0.15], top, rise, { tint: o.tint });
  }
  return top;
}

/** Road with a pavement each side, along x. */
export function street(b: Build, x0: number, x1: number, z0: number, z1: number) {
  b.box("cobble", [x0, -0.6, z0 - 1], [x1, 0, z1 + 1]);
  b.box("paving", [x0, -0.3, z0 - 0.2], [x1, 0.12, z0 + 1.8]);
  b.box("paving", [x0, -0.3, z1 - 1.8], [x1, 0.12, z1 + 0.2]);
}
