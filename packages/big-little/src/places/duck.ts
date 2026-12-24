/**
 * Inside the bath duck, once it has been blown up to the size of a ship: a
 * yellow cathedral. It hangs high above the sea in the data; you only ever get
 * there through the valve.
 */
import type { Builder } from "../build";
import { box, cyl, F } from "../world";

export const DUCK = { x: 0, z: 60, y: 120, r: 2.2, squeaker: 122.6 };

export function duckInside(b: Builder) {
  b.at = "duck";
  const W = F.CLIMB;
  const { x, z, y, r } = DUCK;
  b.cyl(x, z, r + 0.6, y - 0.4, y, W | F.BOUNCE, "rubber");
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    b.block(
      x + Math.sin(a) * (r + 0.25),
      z + Math.cos(a) * (r + 0.25),
      1.1,
      0.4,
      y - 0.4,
      y + 4,
      a,
      F.SHEER,
      "rubber",
    );
  }
  b.cyl(x, z, r + 0.6, y + 4, y + 4.3, F.SHEER, "rubber");
  // Shelves of moulded rubber round the wall.
  for (let i = 0; i < 5; i++) {
    const a = i * 0.95 + 0.4;
    const s = box(-0.28, 0.28, 0, 0.05, -0.2, 0.2, W, "rib");
    b.move(s, "rib", (t, o) => {
      // The duck breathes: its ribs rise and sink.
      o.x = x + Math.sin(a) * (r - 0.35);
      o.y = y + 0.5 + i * 0.42 + Math.sin(t * 1.3 + i) * 0.07;
      o.z = z + Math.cos(a) * (r - 0.35);
      o.turn = a;
      o.roll = 0;
    });
  }
  // The squeaker hangs in the middle, over a draught from the valve.
  const sq = cyl(0, 0, 0.3, y + 2.5, y + 2.6, W, "squeaker");
  b.move(sq, "squeaker", (t, o) => {
    o.x = x + Math.sin(t * 0.8) * 0.15;
    o.y = y + 2.5;
    o.z = z;
    o.turn = t * 0.2;
    o.roll = 0;
  });
  b.winds.push({ x, z, r: 0.9, y0: y - 0.2, y1: y + 3.2, ux: 0, uy: 0.95, uz: 0, tag: "valve" });
  b.button(x + 1.2, y + 0.05, z - 1.2, 0);
}
