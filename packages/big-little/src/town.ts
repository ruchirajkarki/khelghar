/**
 * Tidewick: a made-up fishing town. x runs east, z south to the sea, y up from
 * the water. The square and quay sit at 1.2 m, High Street climbs north to the
 * church green at 6.2 m, the beach is west, the pier east.
 */
import { Builder } from "./build";
import { attic } from "./places/attic";
import { bakery } from "./places/bakery";
import { clockRoom } from "./places/clock";
import { duckInside } from "./places/duck";
import { gutter } from "./places/gutter";
import { cove, fair, harbour } from "./places/shore";
import { F, Grid, type World } from "./world";

export const ROAD = 1.2;
export const PAVE = 1.32;
export const GREEN = 6.2;
export const STREET_END = -50;

/** Height of High Street at z. */
export const streetY = (z: number) =>
  ROAD + (GREEN - ROAD) * Math.min(1, Math.max(0, (z + 2) / (STREET_END + 2)));

const ease = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Rooms and pools cut flat into the hill: x0, x1, z0, z1, height. */
const PADS: [number, number, number, number, number][] = [[-14.2, -4.4, -9.6, 0, 1]];

/** The lie of the land, without anything standing on it. */
export function ground(x: number, z: number): number {
  for (const [x0, x1, z0, z1, y] of PADS) if (x > x0 && x < x1 && z > z0 && z < z1) return y;
  // The paved lower town: slabs lie on this, and the gutter runs between them.
  if (z > -2 && z <= 30 && x >= -46 && x <= 50) return 1;
  const bed = -3.2;
  if (z > 30 && x > -46) return bed + ease(-30, -46, x) * 1.2;
  if (x < -46) {
    // The beach, shelving into the bay, with dunes behind.
    const shore = 1.15 - Math.max(0, -48 - x) * 0.055 - Math.max(0, z - 18) * 0.085;
    const dune = ease(2, -14, z) * 3.6 + Math.sin(x * 0.41 + z * 0.23) * 0.16 * ease(4, -4, z);
    return Math.max(bed, shore) + dune;
  }
  if (x > 50) {
    // Under the pier, and the rocky head north of it.
    return bed + ease(9, 1, z) * 5 + ease(2, -30, z) * 5.4;
  }
  let y = streetY(z);
  if (z < -92) y += (-92 - z) * 0.35;
  y += Math.max(0, Math.abs(x) - 46) * 0.3 * ease(-10, -40, z);
  return y;
}

function streets(b: Builder) {
  b.at = "town";
  const P = F.CLIMB;
  // Fish Street's gutter runs along z 10.00 to 10.36; the slabs stop either side of it.
  // Square and quay.
  b.box(-14, 14, 0.4, ROAD, -2, 30, P, "setts");
  // Fish Street: pavement, gutter, road, pavement.
  b.box(-46, -14, 0.4, PAVE, 9, 10, P, "pavement");
  b.box(-46, -14, 0.4, ROAD, 10.36, 17, P, "setts");
  b.box(-46, -14, 0.4, PAVE, 17, 18.4, P, "pavement");
  b.box(-46, -14, 0.4, ROAD, 18.4, 30, P, "setts");
  b.box(-46, -14, 0.4, ROAD, -2, 9, P, "yard");
  // Rope Walk.
  b.box(14, 50, 0.4, PAVE, 9, 10.36, P, "pavement");
  b.box(14, 50, 0.4, ROAD, 10.36, 17, P, "setts");
  b.box(14, 50, 0.4, PAVE, 17, 18.4, P, "pavement");
  b.box(14, 50, 0.4, ROAD, 18.4, 30, P, "setts");
  b.box(14, 50, 0.4, ROAD, -2, 9, P, "yard");
  // High Street's pavements.
  for (const s of [-1, 1])
    b.slope(s * 3.85, -26, 1.3, 48, -1, GREEN + 0.12, ROAD + 0.12, 0, P, "pavement");

  // Harbour wall.
  b.box(-46, 50, -4, 0.9, 29.6, 30, P, "quay");
  // Steps down to the water.
  for (let i = 0; i < 5; i++)
    b.box(-6 - i * 0.02, -3, -3.4, 0.9 - i * 0.42, 30, 30.5 + i * 0.45, P, "steps");
}

const face = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 };

function houses(b: Builder) {
  b.at = "town";
  const row = (
    ids: string,
    x: number,
    t: number,
    from: number,
    list: [number, number, number, "plaster" | "brick" | "stone" | "board", number, string?][],
  ) => {
    let z = from;
    list.forEach(([w, eaves, ridge, style, tint, shop], i) => {
      const mid = z - w / 2;
      b.house({
        id: `${ids}${i + 1}`,
        x,
        z: mid,
        w,
        d: 8,
        y: streetY(z),
        eaves,
        ridge,
        t,
        floors: eaves > 7 ? 3 : 2,
        style,
        tint,
        shop,
        chimneys: i % 2 ? [-1] : [1, -1].slice(0, 1 + (i % 3 === 0 ? 1 : 0)),
      });
      z -= w;
    });
  };
  // High Street, west side (fronts to the east), then east side.
  row("w", -8.5, face.east, -10, [
    [6.5, 6.2, 2.2, "plaster", 0, "Chandler"],
    [6, 7.6, 2.4, "brick", 1],
    [7, 6.0, 2.2, "plaster", 2, "Teas"],
  ]);
  row("wa", -8.5, face.east, -31.5, [
    [6, 6.2, 2.3, "stone", 3],
    [6, 7.4, 2.2, "plaster", 4, "Books"],
    [6, 6.4, 2.6, "brick", 5],
  ]);
  row("e", 8.5, face.west, -1, [
    [7, 6.4, 2.2, "brick", 1, "Fishmonger"],
    [6, 7.4, 2.3, "plaster", 5],
    [6.5, 6.2, 2.2, "plaster", 3, "Post Office"],
    [6, 7.2, 2.2, "stone", 0],
  ]);
  row("ea", 8.5, face.west, -28.5, [
    [6.5, 6.2, 2.4, "plaster", 2, "Clocks"],
    [6, 7.6, 2.2, "brick", 4],
    [7, 6.4, 2.4, "plaster", 1],
  ]);
  const one = (
    id: string,
    x: number,
    z: number,
    w: number,
    d: number,
    t: number,
    eaves: number,
    ridge: number,
    style: "plaster" | "brick" | "stone" | "board",
    tint: number,
    shop?: string,
  ) =>
    b.house({
      id,
      x,
      z,
      w,
      d,
      y: ROAD,
      eaves,
      ridge,
      t,
      floors: eaves > 7 ? 3 : 2,
      style,
      tint,
      shop,
      chimneys: [0.6],
    });
  // Fish Street, north side then south side.
  one("f1", -18, 4.4, 8, 8.8, face.south, 6.4, 2.4, "plaster", 4, "Nets");
  one("f2", -25.5, 4.4, 7, 8.8, face.south, 7.4, 2.3, "brick", 2);
  one("f3", -32.5, 4.4, 7, 8.8, face.south, 6.2, 2.2, "plaster", 0);
  one("f4", -39.5, 4.4, 7, 8.8, face.south, 7.2, 2.4, "stone", 3);
  one("g1", -20, 23, 7, 8, face.north, 6.2, 2.2, "board", 5, "Smokehouse");
  one("g2", -36, 23, 8, 8, face.north, 6.4, 2.4, "board", 1, "Boat shed");
  // Rope Walk.
  one("r1", 18, 4.4, 8, 8.8, face.south, 7.4, 2.4, "plaster", 1, "The Beetle & Bell");
  one("r2", 25.5, 4.4, 7, 8.8, face.south, 6.2, 2.2, "stone", 0);
  one("r3", 32.5, 4.4, 7, 8.8, face.south, 7.2, 2.2, "plaster", 5);
  one("r4", 40, 4.4, 8, 8.8, face.south, 6.4, 2.4, "brick", 3, "Rope works");
  one("s1", 21, 23, 8, 8, face.north, 6.4, 2.2, "board", 2, "Sail loft");
  one("s2", 38, 23, 8, 8, face.north, 6.2, 2.4, "board", 0, "Ice house");
}

function church(b: Builder) {
  b.at = "town";
  const y = GREEN;
  // The tower: solid below, the clock room hollow (see places/clock.ts), solid cap above.
  b.box(-2.8, 2.8, y - 2, 20, -74.8, -69.2, F.CLIMB, "tower");
  b.box(-3, 3, 24.2, 25, -75, -69, F.CLIMB, "tower");
  for (const [x, z] of [
    [-2.7, -74.7],
    [2.7, -74.7],
    [-2.7, -69.3],
    [2.7, -69.3],
  ])
    b.block(x, z, 0.6, 0.6, 25, 26.6, 0, F.CLIMB, "tower");
  b.cyl(0, -72, 0.12, 25, 29.5, F.CLIMB | F.CLEAR, "vane");
  // The nave behind.
  b.box(-4.6, 4.6, y - 2, y + 6, -90, -74.8, F.CLIMB, "nave");
  b.slope(-2.4, -82.4, 15.2, 4.8, y + 5.9, y + 10.4, y + 6, -Math.PI / 2, F.CLIMB, "nave");
  b.slope(2.4, -82.4, 15.2, 4.8, y + 5.9, y + 10.4, y + 6, Math.PI / 2, F.CLIMB, "nave");
  b.prop("church", 0, y, -72);
  // Churchyard wall, with a gap at the lychgate, and yews.
  const wall = (x0: number, x1: number, z0: number, z1: number) =>
    b.box(x0, x1, y - 1, y + 1, z0, z1, F.CLIMB, "drystone");
  wall(-16, -2, -57.4, -57);
  wall(2, 16, -57.4, -57);
  wall(-16.4, -16, -92, -57);
  wall(16, 16.4, -92, -57);
  for (const [x, z] of [
    [-10, -64],
    [10.5, -78],
    [-10.5, -84],
  ]) {
    b.cyl(x, z, 0.4, y, y + 1.6, F.CLIMB, "yew");
    b.cyl(x, z, 1.7, y + 1.5, y + 5.4, F.CLIMB | F.CLEAR, "yew");
    b.prop("yew", x, y, z, x);
  }
  for (let i = 0; i < 9; i++) {
    const x = -13 + (i % 3) * 2.1 + (i > 5 ? 18 : 0);
    const z = -68 - Math.floor(i / 3) * 3.1;
    b.block(x, z, 0.6, 0.14, y - 0.2, y + 0.85, 0.1 * ((i % 3) - 1), F.CLIMB | F.MINOR, "stone");
    b.prop("headstone", x, y, z, 0.1 * ((i % 3) - 1), 1, i % 3);
  }
}

function furniture(b: Builder) {
  b.at = "town";
  const R = ROAD;
  // The harbour bell's frame, on the quay.
  for (const s of [-1, 1]) b.block(s * 0.9, 27.5, 0.22, 0.22, R, 3.7, 0, F.CLIMB, "bellframe");
  b.block(0, 27.5, 2.4, 0.26, 3.7, 3.95, 0, F.CLIMB, "bellframe");
  b.prop("bellframe", 0, R, 27.5);
  // A well-head pump to one side of the square.
  b.cyl(-9, 21, 1.5, R, R + 0.22, F.CLIMB | F.MINOR, "pump");
  b.cyl(-9, 21, 0.26, R, R + 1.7, F.CLIMB | F.MINOR, "pump");
  b.prop("pump", -9, R, 21);
  b.stall(-9, R, 4.5, 0, 0);
  b.stall(9, R, 5.5, 0.1, 1);
  b.stall(10, R, 21, Math.PI + 0.1, 2);
  b.bench(-13, R, 19, Math.PI / 2);
  b.bench(13, R, 22, -Math.PI / 2);
  for (const [x, z] of [
    [-12.8, 1.2],
    [12.8, 1.2],
    [-13, 21.5],
    [13, 25.5],
    [-5, 28.6],
    [6, 28.6],
  ])
    b.lamp(x, R, z);
  for (const x of [-40, -30, -21, -11, 11, 20, 30, 42]) b.bollard(x, R, 29.2);
  for (const [x, z, c] of [
    [-3.95, -11.5, 0],
    [-3.95, -24.5, 1],
    [3.95, -13, 2],
    [3.95, -31, 0],
    [-3.95, -40, 2],
    [3.95, -45, 1],
  ])
    b.tub(x, streetY(z) + 0.1, z, c);
  b.lamp(-3.5, streetY(-20) + 0.1, -20);
  b.lamp(3.5, streetY(-34) + 0.1, -34);
  b.lamp(-3.5, streetY(-47) + 0.1, -47);
  b.barrel(-15.5, R, 27.6);
  b.barrel(-16.2, R, 27.1, 1);
  b.barrel(12.4, R, 18.2);
  b.crate(-12.6, R, 26.4, 0.3);
  b.crate(-12.4, R + 0.66, 26.5, 0.7, 0.8);
  b.crate(-11.7, R, 26.9, -0.2);
  b.crate(27, R, 27.6, 0.2);
  b.crate(28, R, 27.3, 0.5);
  b.lamp(-28, PAVE, 17.6);
  b.lamp(-44, PAVE, 17.6);
  b.lamp(28, PAVE, 17.6);
  b.lamp(46, PAVE, 17.6);
  b.barrel(-30.6, PAVE, 9.4);
  b.tub(-22, PAVE, 9.35, 1);
  b.tub(22, PAVE, 9.35, 2);
  b.tub(36.5, PAVE, 9.35, 0);
  b.prop("postbox", 4.05, streetY(-17.4) + 0.12, -17.4, -Math.PI / 2);
  b.cyl(4.05, -17.4, 0.24, streetY(-17.4), streetY(-17.4) + 1.6, F.CLIMB | F.MINOR, "postbox");
}

/** Parts of the world that are drawn, and loaded, separately. */
export const TOWN_AREAS = [
  "town",
  "gutter",
  "bakery",
  "clock",
  "harbour",
  "cove",
  "fair",
  "attic",
  "duck",
];

export interface Town {
  world: World;
  build: Builder;
}

export function makeTown(): Town {
  const b = new Builder();
  streets(b);
  houses(b);
  church(b);
  furniture(b);
  gutter(b);
  bakery(b);
  clockRoom(b);
  harbour(b);
  cove(b);
  fair(b);
  attic(b);
  duckInside(b);
  return {
    build: b,
    world: {
      ground,
      grids: [new Grid(b.shapes)],
      movers: [],
      waters: [...b.waters, { x0: -95, x1: 95, z0: -30, z1: 110, y: 0, fx: 0, fz: 0, tag: "sea" }],
      winds: [...b.winds],
      bounds: { x0: -84, x1: 92, z0: -96, z1: 92 },
    },
  };
}
