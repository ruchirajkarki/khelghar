/** Everything at the water's edge: harbour and lighthouse, the cove on the beach, the pier fair. */
import type { Builder } from "../build";
import { cyl, F } from "../world";

export const LIGHT = { x: 16, z: 65, top: 13.2 };
export const COVE = { x: -62.5, z: 5, mouth: 7.6 };
export const CAROUSEL = { x: 74, z: 24, y: 1.6 };
export const PIER = { x0: 50, x1: 87, z0: 13, z1: 35, y: 1.6 };

export function harbour(b: Builder) {
  b.at = "harbour";
  const W = F.CLIMB;
  // The wooden jetty.
  b.box(-29.6, -26.4, 0.75, 1, 30, 48, W, "jetty");
  for (let z = 32; z < 48; z += 5)
    for (const x of [-29.3, -26.7]) b.cyl(x, z, 0.14, -4, 1.45, W | F.MINOR, "post");
  b.slope(-28, 29.7, 3.2, 1.4, 0.5, 1.2, 1, 0, W, "jetty");
  b.prop("jetty", -28, 1, 39);
  // The breakwater: out from Rope Walk's end, then across the harbour mouth.
  b.box(44, 50, -4, 1.6, 30, 68, W, "breakwater");
  b.box(12, 44, -4, 1.6, 62, 68, W, "breakwater");
  b.slope(47, 29.4, 6, 1.8, 0.5, 1.2, 1.62, 0, W, "breakwater");
  b.prop("breakwater", 31, 1.6, 65);
  // The lighthouse: a tapering tower with a gallery and a ladder up the side.
  const { x, z, top } = LIGHT;
  b.cyl(x, z, 2.5, 1, 5, W, "lighthouse");
  b.cyl(x, z, 2.2, 5, 9, W, "lighthouse");
  b.cyl(x, z, 1.95, 9, top, W, "lighthouse");
  b.cyl(x, z, 2.7, top - 0.2, top, W, "gallery");
  b.cyl(x, z, 1.15, top, top + 2.4, W | F.CLEAR, "lantern");
  b.cyl(x, z, 1.4, top + 2.4, top + 3.2, W, "lantern");
  // The ladder stands just clear of the gallery's rim.
  b.block(x + 2.5, z, 0.8, 0.5, 1.4, top + 0.02, 0, F.CLIMB | F.LADDER | F.CLEAR, "ladder");
  b.prop("lighthouse", x, 1.6, z);
  // Buoys to skip between.
  for (const [i, bx, bz] of [
    [0, -14, 42],
    [1, -4, 50],
    [2, 6, 44],
    [3, 2, 60],
    [4, 26, 48],
  ]) {
    const s = cyl(0, 0, 0.45, 0, 0.5, W | F.MINOR, "buoy");
    b.move(s, "buoy", (t, o) => {
      o.x = bx + Math.sin(t * 0.5 + i) * 0.12;
      o.y = -0.14 + Math.sin(t * 1.1 + i * 2) * 0.09;
      o.z = bz;
      o.turn = i;
      o.roll = Math.sin(t * 0.9 + i) * 0.12;
    });
  }
  // The old hulk on the harbour bed, awash at low tide.
  b.block(33, 50, 8.5, 3, -3.6, -0.5, 0.5, W | F.LOOSE | F.MINOR, "hulk");
  b.button(16, 13.3, 63, 1);
  b.button(-28, 1.1, 47.5, 1);
  b.button(12.6, 1.7, 67.4, 1);
}

export function cove(b: Builder) {
  b.at = "cove";
  const W = F.CLIMB;
  const { x, z } = COVE;
  // A slab of rock with a low cave under it, open to the south.
  b.box(x - 2.6, x + 2.6, 0.84, 2.5, z - 2.8, z + 2.6, W, "rock");
  b.box(x - 2.6, x - 1.9, -0.5, 0.9, z - 2.8, z + 2.6, W, "rock");
  b.box(x + 1.9, x + 2.6, -0.5, 0.9, z - 2.8, z + 2.6, W, "rock");
  b.box(x - 1.9, x + 1.9, -0.5, 0.9, z - 2.8, z - 2.1, W, "rock");
  b.box(x - 1.9, x - 0.25, -0.5, 0.9, z + 2.2, z + 2.6, W, "rock");
  b.box(x + 0.25, x + 1.9, -0.5, 0.9, z + 2.2, z + 2.6, W, "rock");
  b.cyl(x - 0.7, z + 1.1, 0.28, -0.5, 0.9, W, "rock");
  b.cyl(x + 0.8, z + 0.4, 0.32, -0.5, 0.9, W, "rock");
  b.cyl(x - 0.3, z - 0.6, 0.25, -0.5, 0.9, W, "rock");
  b.prop("cove", x, 0, z);
  for (const [i, rx, rz, r] of [
    [0, -56, 1, 1.1],
    [1, -70, 9, 1.4],
    [2, -67, -1, 1.7],
    [3, -52, 24, 0.8],
  ]) {
    b.cyl(rx, rz, r, -1.5, 1.2 + r * 0.5, W, "rock");
    b.prop("rock", rx, 1.2 - 0.4, rz, i * 2, r);
  }
  // A beached rowing boat, turned over.
  b.block(-54, 12, 3.4, 1.3, 0.3, 1.45, 0.5, W | F.LOOSE | F.MINOR, "rowboat");
  b.prop("rowboat", -54, 0.85, 12, 0.5);
  b.button(x + 1.4, 0.75, z - 1.6, 0);
  b.button(-70, 2.05, 9, 1);
}

export function fair(b: Builder) {
  b.at = "fair";
  const W = F.CLIMB;
  const { x0, x1, z0, z1, y } = PIER;
  // The deck, with two knot-holes a beetle could use.
  b.holed(
    x0,
    x1,
    y - 0.25,
    y,
    z0,
    z1,
    [
      [56, 24, 0.16],
      [66, 30, 0.16],
    ],
    W,
    "deck",
  );
  b.slope(48.6, 14.5, 7, 2.9, 0.6, 1.2, y, Math.PI / 2, W, "deck");
  // A stone landing beside it, for anyone who falls in.
  b.box(50, 52.6, -4, 0.25, 10.9, 12.9, W, "landing");
  b.prop("pier", (x0 + x1) / 2, y, (z0 + z1) / 2);
  for (let x = 52; x <= 86; x += 5.6)
    for (const z of [15, 24, 33]) b.cyl(x, z, 0.2, -4, y - 0.25, W | F.MINOR, "pile");
  // Beams under the deck: the smugglers' road.
  b.box(55, 67, y - 0.72, y - 0.5, 23.8, 24.2, W, "beam");
  b.box(65.8, 66.2, y - 0.72, y - 0.5, 24.2, 30.6, W, "beam");
  b.box(58, 58.4, y - 0.72, y - 0.5, 18, 23.8, W, "beam");
  b.block(66, 30.35, 0.12, 0.3, y - 0.5, y - 0.02, 0, W | F.LADDER, "net");
  b.prop("net", 66, y - 0.5, 30.35);
  // The carousel: a turning floor, a drum in the middle, a roof.
  const c = CAROUSEL;
  const floor = cyl(0, 0, 4.4, y, y + 0.3, W, "carousel");
  b.move(floor, "carousel", (t, o) => {
    o.x = c.x;
    o.y = y;
    o.z = c.z;
    o.turn = t * 0.35;
    o.roll = 0;
  });
  b.cyl(c.x, c.z, 0.9, y, y + 4, W | F.CLEAR, "drum");
  b.cyl(c.x, c.z, 4.8, y + 4, y + 4.6, W | F.CLEAR, "carouselroof");
  b.cyl(c.x, c.z, 2.4, y + 4.6, y + 6, W | F.CLEAR, "carouselroof");
  // A helter-skelter, and stalls.
  b.cyl(83, 18, 1.5, y, y + 7.5, W, "helter");
  b.block(81.4, 18, 0.12, 0.6, y, y + 7.6, 0, W | F.LADDER, "ladder");
  b.prop("helter", 83, y, 18);
  b.stall(58, y, 16, 0, 1);
  b.stall(64, y, 16, 0, 2);
  b.stall(62, y, 32.8, Math.PI, 0);
  b.stall(83, y, 31, -Math.PI / 2, 1);
  for (const [x, z] of [
    [52, 14],
    [52, 34],
    [68, 14],
    [68, 34],
    [86, 24],
  ])
    b.lamp(x, y, z);
  for (const [bx0, bx1, bz] of [
    [x0, x1, z0 + 0.1],
    [x0, x1, z1 - 0.1],
  ])
    b.box(bx0, bx1, y, y + 0.95, bz - 0.05, bz + 0.05, W | F.MINOR | F.CLEAR, "rail");
  b.box(x1 - 0.15, x1 - 0.05, y, y + 0.95, z0, z1, W | F.MINOR | F.CLEAR, "rail");
  b.button(83, y + 7.6, 18, 1);
  b.button(58.2, y - 0.45, 18.3, 0);
  b.button(86.4, y + 0.1, 33.8, 1);
}
