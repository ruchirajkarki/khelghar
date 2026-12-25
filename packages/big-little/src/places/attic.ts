/** Signal House, where Osbert Mimms lives, and the attic with his model of the town. */
import type { Builder } from "../build";
import { F } from "../world";

export const ATTIC = {
  x: 30,
  z: -62,
  floor: 12,
  table: 12.9,
  window: { x: 30, z: -55.75, y: 13.2 },
};
/** The model is the town at one twentieth. */
export const MODEL = { scale: 1 / 20, x: 29.3, y: 12.84, z: -61.45 };

export function attic(b: Builder) {
  b.at = "attic";
  const W = F.CLIMB;
  const tag = "house:signal";
  const { floor } = ATTIC;
  b.houses.push({
    id: "signal",
    x: 30,
    z: -62,
    w: 14,
    d: 13,
    y: 6.2,
    eaves: 9.4,
    ridge: 4,
    t: 0,
    floors: 3,
    style: "board",
    tint: 7,
    chimneys: [0.7],
  });
  b.box(23, 37, 4, floor, -68.5, -55.5, W, tag);
  // Attic walls: 0.5 thick, with a round window over the porch roof.
  b.box(23, 23.5, floor, 16.6, -68.5, -55.5, W, tag);
  b.box(36.5, 37, floor, 16.6, -68.5, -55.5, W, tag);
  b.box(23.5, 36.5, floor, 16.6, -68.5, -68, W, tag);
  b.box(23.5, 29.7, floor, 16.6, -56, -55.5, W, tag);
  b.box(30.3, 36.5, floor, 16.6, -56, -55.5, W, tag);
  b.box(29.7, 30.3, floor, 13.1, -56, -55.5, W, tag);
  b.box(29.7, 30.3, 13.7, 16.6, -56, -55.5, W, tag);
  b.box(23, 37, 16.6, 16.9, -68.5, -55.5, W, tag);
  b.slope(30, -58.7, 14, 6.6, 16.7, 19.6, 16.9, 0, W, tag);
  b.slope(30, -65.3, 14, 6.6, 16.7, 16.9, 19.6, 0, W, tag);
  b.block(34.6, -62, 0.8, 0.62, 16.9, 20.6, 0, W, tag);
  // Porch roof, and ivy up to it and beyond.
  b.box(28, 32, 9.4, 9.6, -55.5, -53.4, W, "porch");
  b.box(31.2, 32.4, 6, 9.7, -53.4, -53.2, W | F.LADDER, "ivy");
  b.box(31.1, 32.5, 9.5, 13.05, -55.5, -54.95, W | F.LADDER, "ivy");
  b.box(29.2, 31.1, 12.95, 13.08, -55.5, -54.9, W, "sill");
  b.prop("signalporch", 30, 6.2, -55.5);
  b.prop("atticroom", 30, floor, -62);
  // The model's table.
  b.box(26.3, 33.7, 12.75, 12.84, -66.1, -57.9, W, "modeltable");
  for (const x of [26.5, 33.5])
    for (const z of [-65.9, -58.1]) b.block(x, z, 0.14, 0.14, floor, 12.75, 0, W, "modeltable");
  b.prop("modeltable", 30, floor, -62);
  // A stair of books by the window for small visitors.
  for (const [i, w] of [0.5, 0.42, 0.34].entries())
    b.block(
      29.2,
      -57.2 - i * 0.02,
      w,
      0.36,
      floor + i * 0.26,
      floor + (i + 1) * 0.26,
      i * 0.15,
      W,
      "books",
    );
  b.prop("books", 29.2, floor, -57.2);
  b.box(23.5, 24.4, floor, floor + 0.85, -66, -60, W, "workbench");
  b.prop("workbench", 23.95, floor, -63);
  b.button(24, floor + 0.9, -65.6, 1);
  b.button(36, floor + 0.05, -67.5, 1);
}
