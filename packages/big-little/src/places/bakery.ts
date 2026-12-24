/** The bakery on the corner of the square. For someone tiny the table is a plateau in flour. */
import type { Builder } from "../build";
import { box, F, type Shape } from "../world";

export const BAKERY = {
  x0: -13.65,
  x1: -4.85,
  z0: -9.15,
  z1: -0.85,
  floor: 1.2,
  table: { x0: -11.4, x1: -7.6, z0: -6.4, z1: -4.7, y: 2 },
  flap: { x: -6.5, z: -0.68 },
  /** Where the door key hangs out of reach. */
  key: [-5.0, 2.64, -5.6] as [number, number, number],
  cake: { x: -10.9, z: -5.6, y: 2.03 },
};

export function bakery(b: Builder) {
  b.at = "bakery";
  const { floor, table: t } = BAKERY;
  const W = F.CLIMB;
  const tag = "house:bakery";
  b.houses.push({
    id: "bakery",
    x: -9.25,
    z: -5,
    w: 9.5,
    d: 9,
    y: floor,
    eaves: 6.4,
    ridge: 2.5,
    t: 0,
    floors: 2,
    style: "plaster",
    tint: 6,
    shop: "Bakery",
    chimneys: [-0.8],
  });
  b.box(-14, -4.5, 0.4, floor, -9.5, 0, W, "tiles");
  // Walls, with a door that has a cat flap, and the shop window.
  b.box(-14, -13.65, floor, 4.4, -9.5, -0.5, W, tag);
  b.box(-4.85, -4.5, floor, 4.4, -9.5, -0.5, W, tag);
  b.box(-13.65, -4.85, floor, 4.4, -9.5, -9.15, W, tag);
  const f0 = -0.85;
  const f1 = -0.5;
  b.box(-13.65, -12.6, floor, 4.4, f0, f1, W, tag);
  b.box(-12.6, -8.4, floor, 2.0, f0, f1, W, tag);
  b.box(-12.6, -8.4, 2.0, 3.6, -0.7, -0.64, F.SHEER | F.CLEAR, "glass");
  b.box(-12.6, -8.4, 3.6, 4.4, f0, f1, W, tag);
  b.box(-8.4, -7.1, floor, 4.4, f0, f1, W, tag);
  b.box(-5.9, -4.85, floor, 4.4, f0, f1, W, tag);
  b.box(-7.1, -5.9, 3.35, 4.4, f0, f1, W, tag);
  // The door itself: a hole 0.3 m wide and 0.28 m high at the foot.
  b.box(-7.1, -6.65, floor, 3.35, -0.72, -0.64, W, "bakerydoor");
  b.box(-6.35, -5.9, floor, 3.35, -0.72, -0.64, W, "bakerydoor");
  b.box(-6.65, -6.35, floor + 0.28, 3.35, -0.72, -0.64, W, "bakerydoor");
  // Above.
  b.box(-14, -4.5, 4.4, 7.6, -9.5, -0.5, W, tag);
  b.slope(-9.25, -2.64, 9.5, 4.72, 7.48, 10.1, 7.6, 0, W, tag);
  b.slope(-9.25, -7.36, 9.5, 4.72, 7.48, 7.6, 10.1, 0, W, tag);
  b.block(-12.6, -5, 0.8, 0.62, 7.6, 11.05, 0, W, tag);

  // The big table.
  b.box(t.x0, t.x1, t.y - 0.06, t.y, t.z0, t.z1, W, "table");
  for (const x of [t.x0 + 0.16, t.x1 - 0.16])
    for (const z of [t.z0 + 0.16, t.z1 - 0.16])
      b.block(x, z, 0.1, 0.1, floor, t.y - 0.06, 0, W, "table");
  b.prop("bakerytable", (t.x0 + t.x1) / 2, floor, (t.z0 + t.z1) / 2);
  // A cloth hanging down at the near corner: the way up.
  b.box(-8.45, -7.75, 1.23, t.y + 0.004, t.z1, t.z1 + 0.035, W, "cloth");
  b.prop("cloth", -8.1, t.y, t.z1 + 0.018);
  const chair = (x: number, z: number, turn: number) => {
    b.block(x, z, 0.42, 0.42, floor + 0.44, floor + 0.48, turn, W | F.CLEAR, "chair");
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    for (const [u, v] of [
      [-0.18, -0.18],
      [0.18, -0.18],
      [-0.18, 0.18],
      [0.18, 0.18],
    ])
      b.block(
        x + u * c + v * s,
        z - u * s + v * c,
        0.04,
        0.04,
        floor,
        floor + 0.44,
        turn,
        W | F.CLEAR,
      );
    b.block(x + 0.19 * s, z + 0.19 * c, 0.42, 0.04, floor + 0.48, floor + 0.98, turn, W | F.CLEAR);
    b.prop("chair", x, floor, z, turn);
  };
  chair(-9.6, -4.0, 0.15);
  chair(-10.6, -7.2, Math.PI);
  // Counter, oven, sacks, shelves.
  b.box(-13.65, -12.95, floor, 2.1, -7.9, -2.4, W, "counter");
  b.prop("counter", -13.3, floor, -5.15);
  b.box(-13.65, -12.3, floor, 2.9, -9.15, -8, W, "oven");
  b.prop("oven", -12.98, floor, -8.57);
  for (const [x, z, h] of [
    [-5.35, -8.5, 0.72],
    [-5.95, -8.7, 0.66],
    [-5.3, -7.8, 0.5],
  ]) {
    b.cyl(x, z, 0.27, floor, floor + h, W, "sack");
    b.prop("sack", x, floor, z, x * 5, h / 0.7);
  }
  b.box(-11.8, -6.6, 3.0, 3.04, -9.15, -8.85, W, "shelf");
  b.prop("shelf", -9.2, 3.04, -9.0);
  b.box(-5.13, -4.85, 2.6, 2.64, -6.8, -3, W, "shelf");
  b.prop("shelfside", -4.99, 2.64, -4.9, Math.PI / 2);
  b.box(-6.9, -6.2, floor, floor + 0.012, -1.6, -1.05, W, "mat");
  b.prop("mat", -6.55, floor, -1.32);
  // The cat's basket.
  b.cyl(-5.4, -1.6, 0.28, floor, floor + 0.1, W, "basket");
  b.prop("basket", -5.4, floor, -1.6);

  // On the table, from the cloth westwards.
  const y = t.y;
  // Flour dunes to wade and climb.
  const dune = (x: number, z: number, r: number, h: number) => {
    b.cyl(x, z, r, y, y + h * 0.45, W | F.STICKY, "flour");
    b.cyl(x, z, r * 0.62, y, y + h * 0.8, W | F.STICKY, "flour");
    b.cyl(x, z, r * 0.3, y, y + h, W | F.STICKY, "flour");
  };
  dune(-8.35, -5.15, 0.17, 0.035);
  dune(-8.45, -5.75, 0.24, 0.045);
  dune(-8.8, -5.3, 0.14, 0.03);
  b.prop("flour", -8.5, y, -5.5);
  // A wall of loaves with one way over: up the crust, along the baguette.
  const loaf = (x: number, z: number, turn: number, h = 0.13) => {
    b.block(x, z, 0.3, 0.13, y, y + h, turn, W, "loaf");
    b.prop("loaf", x, y, z, turn, h / 0.13);
  };
  loaf(-9.1, -4.95, Math.PI / 2);
  loaf(-9.1, -5.3, Math.PI / 2 + 0.06);
  loaf(-9.12, -5.66, Math.PI / 2 - 0.05);
  loaf(-9.1, -6.02, Math.PI / 2);
  b.cyl(-9.1, -6.28, 0.06, y, y + 0.07, W, "bun");
  b.prop("bun", -9.1, y, -6.28);
  b.block(-9.12, -5.35, 0.07, 0.62, y + 0.13, y + 0.19, 0.12, W, "baguette");
  b.prop("baguette", -9.12, y + 0.13, -5.35, 0.12);
  // Butter: a slide down the far side.
  b.block(-9.32, -5.5, 0.12, 0.2, y, y + 0.1, 0, W | F.SLICK, "butter");
  b.slope(-9.47, -5.5, 0.2, 0.18, y, y + 0.1, y + 0.005, -Math.PI / 2, W | F.SLICK, "butter");
  b.prop("butter", -9.4, y, -5.5);
  // Rolling pins, forever rolling from side to side.
  for (const [x, phase, k] of [
    [-9.85, 0, 1.5],
    [-10.12, 1.7, 1.9],
  ]) {
    const s = box(x - 0.115, x + 0.115, y, y + 0.055, -0.028, 0.028, W, "pin");
    b.move(
      s,
      "rollingpin",
      (time, o) => {
        o.x = x;
        o.y = y;
        o.z = -5.55 + Math.sin(time * k + phase) * 0.68;
        o.turn = 0;
        o.roll = (Math.sin(time * k + phase) * 0.68) / 0.028;
      },
      { knocks: true },
    );
  }
  // A lake of jam, with biscuits to cross on.
  b.box(-10.62, -10.3, y, y + 0.003, -6.3, -4.8, W | F.STICKY, "jam");
  b.prop("jam", -10.46, y, -5.55);
  for (const [x, z] of [
    [-10.37, -5.3],
    [-10.47, -5.45],
    [-10.57, -5.6],
  ]) {
    b.cyl(x, z, 0.035, y, y + 0.016, W, "biscuit");
    b.prop("biscuit", x, y, z);
  }
  // Dough, proving: a trampoline beside the cake.
  b.cyl(-10.82, -5.18, 0.11, y, y + 0.1, W | F.BOUNCE, "dough");
  b.prop("dough", -10.82, y, -5.18);
  // The wedding cake, shrunk to fit a pocket: three tiers and a sugar pillar.
  const c = BAKERY.cake;
  b.cyl(c.x, c.z, 0.22, y, c.y, W, "cakestand");
  b.cyl(c.x, c.z, 0.18, c.y, c.y + 0.13, W, "cake");
  b.cyl(c.x, c.z, 0.125, c.y + 0.13, c.y + 0.25, W, "cake");
  b.cyl(c.x, c.z, 0.07, c.y + 0.25, c.y + 0.35, W, "cake");
  for (const [m, x, z, r, h] of [
    ["jamjar", -11.2, -4.92, 0.045, 0.12],
    ["eggs", -7.85, -6.15, 0.1, 0.06],
    ["bowl", -8.05, -5.9, 0.13, 0.12],
    ["milkjug", -10.75, -6.22, 0.055, 0.16],
  ] as [string, number, number, number, number][]) {
    b.cyl(x, z, r, y, y + h, W, m);
    b.prop(m, x, y, z, x);
  }
  // A pie by the back edge breathes steam up to the rail where the pans hang.
  b.cyl(-11.1, -5.95, 0.1, y, y + 0.05, W, "pie");
  b.prop("pie", -11.1, y, -5.95);
  b.winds.push({
    x: -11.1,
    z: -5.95,
    r: 0.24,
    y0: y,
    y1: y + 1.55,
    ux: 0,
    uy: 1.15,
    uz: 0,
    tag: "steam",
  });
  b.box(-11.45, -7.6, 3.2, 3.225, -6.02, -5.93, W | F.CLEAR, "rail");
  b.prop("panrail", -9.52, 3.2, -5.975);
  // Pans hang from it, handles up: hop over them.
  for (const [i, x] of [-10.55, -9.75, -9.0, -8.3].entries()) {
    b.block(x, -5.975, 0.05, 0.05, 3.2, 3.29 + (i % 2) * 0.03, 0, W | F.CLEAR, "hook");
  }
  // The stove by the east wall, a kettle on the boil, and the shelf with the key.
  b.box(-6.7, -5.9, floor, 2.1, -6.4, -5.6, W, "stove");
  b.prop("stove", -6.3, floor, -6);
  b.cyl(-6.4, -6, 0.13, 2.1, 2.34, W, "kettle");
  b.prop("kettle", -6.4, 2.1, -6);
  b.winds.push({ x: -6.4, z: -6, r: 0.5, y0: 2.3, y1: 3.5, ux: 0, uy: 1.1, uz: 0, tag: "steam" });
  b.button(-9.2, 3.1, -9, 1);
  b.button(-13.1, 2.15, -2.7, 1);
  b.button(-7.9, 2.08, -5.9, 0);
}

export const flapClear = (s: Shape) => s.tag !== "bakerydoor";
