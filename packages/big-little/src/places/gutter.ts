/** The gutter of Fish Street: after rain, a river canyon for someone 7 cm tall. */
import type { Builder } from "../build";
import { F } from "../world";

/** The channel: z from 10.00 to 10.36, bed at 1.0, running west. */
export const GUTTER = { z0: 10, z1: 10.36, mid: 10.18, bed: 1, water: 1.036, from: -14.3, to: -44 };

export function gutter(b: Builder) {
  b.at = "gutter";
  const { z0, z1, mid, bed } = GUTTER;
  b.box(-14.3, -14, 0.6, 1.2, z0, z1, F.CLIMB, "gutterend");
  b.waters.push({ x0: -39.6, x1: -14.3, z0, z1, y: GUTTER.water, fx: -0.3, fz: 0, tag: "gutter" });
  // Pebbles, caps and litter: first steps, then hops.
  const pebble = (x: number, z: number, r: number, h: number) => {
    b.cyl(x, z, r, bed - 0.05, bed + h, F.CLIMB, "pebble");
    b.prop("pebble", x, bed, z, x * 7, r / 0.05, Math.abs(Math.round(x * 13)) % 3);
  };
  pebble(-16.1, 10.07, 0.045, 0.05);
  pebble(-16.55, 10.28, 0.05, 0.06);
  pebble(-17.0, 10.13, 0.05, 0.075);
  b.block(-17.55, 10.2, 0.055, 0.36, bed, bed + 0.07, 0.12, F.CLIMB, "pencil");
  b.prop("pencil", -17.55, bed + 0.03, 10.2, 0.12);
  b.block(-18.15, 10.1, 0.12, 0.08, bed, bed + 0.045, 0.4, F.CLIMB, "matchbox");
  b.prop("matchbox", -18.15, bed, 10.1, 0.4);
  // A dam of leaves and twigs, holding back a pool.
  b.block(-19.3, mid, 0.16, 0.4, bed - 0.05, bed + 0.14, 0.05, F.CLIMB, "dam");
  b.prop("dam", -19.3, bed, mid, 0.05);
  b.slope(-19.05, mid, 0.36, 0.34, bed - 0.05, bed + 0.12, bed + 0.01, Math.PI / 2, F.CLIMB, "dam");
  // Beyond the dam the bed has washed out: cross on whatever is lodged there.
  b.waters.push({ x0: -23.6, x1: -19.4, z0, z1, y: bed + 0.045, fx: -0.42, fz: 0, tag: "gutter" });
  const stones: [number, number, number, number][] = [
    [-19.75, 10.12, 0.05, 0.09],
    [-20.1, 10.26, 0.045, 0.1],
    [-20.45, 10.12, 0.05, 0.115],
  ];
  for (const [x, z, r, h] of stones) pebble(x, z, r, h);
  b.block(-21.0, 10.2, 0.62, 0.07, bed + 0.12, bed + 0.145, 0.16, F.CLIMB, "lollystick");
  b.prop("lollystick", -21.0, bed + 0.12, 10.2, 0.16);
  pebble(-21.45, 10.24, 0.06, 0.14);
  b.block(-22.0, 10.14, 0.2, 0.13, bed, bed + 0.1, 0.5, F.CLIMB | F.BOUNCE, "sponge");
  b.prop("sponge", -22.0, bed, 10.14, 0.5);
  b.block(-22.5, 10.18, 0.05, 0.4, bed - 0.05, bed + 0.24, -0.04, F.CLIMB, "slate");
  b.prop("slate", -22.5, bed, 10.18, -0.04);
  pebble(-23.0, 10.25, 0.05, 0.05);
  // The landing where the leaf is caught, and the drain at the end.
  b.block(-23.75, 10.08, 0.26, 0.15, bed - 0.05, bed + 0.06, 0, F.CLIMB, "brickbit");
  b.prop("brickbit", -23.75, bed, 10.08);
  for (const [x, z, r] of LEAF_ROCKS) pebble(x, z, r, 0.1);
  b.box(-41, -39.6, bed - 0.05, bed + 0.05, z0, z1, F.CLIMB, "drainlip");
  for (let i = 0; i < 6; i++)
    b.box(-39.62 - i * 0.16, -39.56 - i * 0.16, bed + 0.04, bed + 0.06, z0, z1, F.CLIMB, "grate");
  b.prop("drain", -40.05, bed + 0.05, mid);
  b.button(-19.2, 1.35, 9.93, 1);
  b.button(-29.4, 1.36, 9.75, 1);
}

/** Rocks standing in the leaf's way: x, z, radius. */
export const LEAF_ROCKS: [number, number, number][] = [
  [-26.4, 10.08, 0.04],
  [-28.0, 10.3, 0.04],
  [-29.3, 10.18, 0.035],
  [-30.7, 10.07, 0.045],
  [-31.9, 10.29, 0.045],
  [-33.0, 10.12, 0.04],
  [-34.1, 10.26, 0.04],
  [-35.0, 10.08, 0.045],
  [-36.2, 10.2, 0.035],
  [-37.4, 10.3, 0.045],
];
export const GUTTER_WATER = GUTTER.water;
