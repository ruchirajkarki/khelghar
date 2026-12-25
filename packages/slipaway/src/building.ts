/**
 * The aquarium, drawn up once. x runs east, z south, y up, in metres.
 *
 *   hall ----- kitchen --hatch-- penguins
 *    |  \        |hood              |drain
 *    |   shop    |                  |
 *    |    \ \--- vents (over all) --/
 *  (window) \------ plant room -----/
 *    |                 |sluice
 *  great tank ---------/   --skylight-- roof -- quay -- sea
 */
import { MAT } from "./materials";
import { type Building, Plan } from "./plan";

type P3 = [number, number, number];

function hall(p: Plan) {
  p.in("hall").shell(
    [0, 0, 0],
    [16, 5, 12],
    {
      floor: MAT.darkTile,
      ceil: MAT.plaster,
      wall: MAT.plaster,
      tint: 0x6f8f9c,
      floorTint: 0x8fa0a8,
      ceilTint: 0x3c4a55,
    },
    {
      east: [
        { u: [2, 3.2], v: [0, 2.1] },
        { u: [9, 10.4], v: [0, 2.2] },
      ],
      south: [{ u: [2.5, 9.5], v: [0.7, 4.3] }],
      ceil: [{ u: [13.65, 14.35], v: [3.65, 4.35] }],
    },
  );
  // Your tank.
  p.box(MAT.paint, [0.5, 0, 3.2], [4.5, 0.8, 7.2], { tint: 0x23404c });
  const glass = { clear: true, round: 0.01, tint: 0xbfe8ee };
  p.box(MAT.plastic, [0.5, 0.8, 3.2], [0.56, 3.2, 7.2], glass);
  p.box(MAT.plastic, [4.44, 0.8, 3.2], [4.5, 3.2, 7.2], glass);
  p.box(MAT.plastic, [0.56, 0.8, 3.2], [4.44, 3.2, 3.26], glass);
  p.box(MAT.plastic, [0.56, 0.8, 7.14], [4.44, 3.2, 7.2], glass);
  p.box(MAT.sand, [0.56, 0.8, 3.26], [4.44, 0.92, 7.14]);
  // The lid doesn't quite reach the front: a slot as wide as a hand.
  p.wall(
    MAT.paint,
    "y",
    [3.2, 3.27],
    [0.45, 4.55],
    [3.15, 7.25],
    [{ u: [4.22, 4.56], v: [4.2, 6.2] }],
    { tint: 0x2b4b58 },
  );
  p.ball(MAT.rock, [1.5, 1.1, 6.1], [0.75, 0.62, 0.7]);
  p.ball(MAT.rock, [1.2, 0.95, 4], [0.5, 0.8, 0.45]);
  p.ball(MAT.rock, [3.6, 0.95, 6.6], [0.45, 0.35, 0.35]);
  p.water("home", [0.56, 0.9, 3.26], [4.44, 3.05, 7.14], true);
  p.double("coral-home", "coral", [2.6, 1.05, 6.4]);
  // The round tank in the middle.
  p.post(MAT.paint, [8.5, 0, 5.5], 1.55, 0.7, { tint: 0x23404c });
  p.post(MAT.plastic, [8.5, 0.7, 5.5], 1.4, 3.5, glass);
  p.post(MAT.paint, [8.5, 4.2, 5.5], 1.55, 0.8, { tint: 0x23404c });
  // Tanks along the north wall.
  for (const x of [2, 6, 10]) {
    p.box(MAT.paint, [x, 0, 0], [x + 2, 1, 0.9], { tint: 0x23404c });
    p.box(MAT.plastic, [x + 0.05, 1, 0], [x + 1.95, 2.35, 0.85], glass);
    p.box(MAT.paint, [x, 2.35, 0], [x + 2, 2.7, 0.9], { tint: 0x23404c });
  }
  p.fix("seahorses", "twist", "hatch", [7, 2.72, 0.5], [0, 1, 0], 2.6, "Unscrew the lid");
  // The pool children put their hands in.
  p.tub(MAT.rock, [11, 0, 8.2], [14.6, 0.72, 11], 0.28, 0.12, { round: 0.012, tint: 0xb8b0a4 });
  p.ball(MAT.rock, [12.6, 0.2, 9.5], [0.55, 0.42, 0.45]);
  p.water("touch-pool", [11.28, 0.1, 8.48], [14.32, 0.62, 10.72], true);
  // Things to hide beside, sit on and swing from.
  bench(p, 6.6, 9.9, 0);
  bench(p, 11.4, 2.6, 0);
  p.post(MAT.concrete, [5.7, 0, 8.6], 0.62, 0.42, { round: 0.06 });
  p.ball(MAT.rock, [5.7, 0.5, 8.6], [0.42, 0.3, 0.4]);
  p.double("coral-hall", "coral", [5.7, 0.95, 8.6]);
  p.double("sign-hall", "sign", [12.7, 0, 6]);
  p.prop("sign", [12.35, 0, 5.7], [0.3, 0.62, 0.3], 0.5);
  p.box(MAT.plastic, [12.2, 0, 5.58], [12.5, 0.6, 5.82], { tint: 0xf2c21c, round: 0.05 });
  p.prop("coral-stand", [5.7, 0, 8.6], [1.25, 1.2, 1.25]);
  // A whale's bones hang from the ceiling.
  p.pipe(MAT.plaster, [7.2, 3.75, 9.4], [13.2, 3.75, 9.4], 0.11, { tint: 0xe8dfc8, round: 0.05 });
  p.ball(MAT.plaster, [6.4, 3.6, 9.4], [0.95, 0.4, 0.55], { tint: 0xe8dfc8 });
  for (const x of [7.4, 12.6]) p.pipe(MAT.steel, [x, 3.8, 9.4], [x, 5, 9.4], 0.025);
  p.prop("bones", [9.4, 3.75, 9.4], [8, 1.4, 1.8]);
  p.hook([7.6, 3.62, 9.4], [9, 3.62, 9.4], [10.4, 3.62, 9.4], [11.8, 3.62, 9.4], [13, 3.62, 9.4]);
  p.box(MAT.wood, [16, 0.13, 2], [16.3, 2.1, 3.2], {
    tag: "door-kitchen",
    live: true,
    tint: 0x5d7f8c,
  });
  p.box(MAT.paint, [16.02, 0, 9], [16.28, 2.2, 10.4], {
    tag: "door-shop",
    live: true,
    tint: 0x8c9aa0,
  });
  p.box(MAT.duct, [13.6, 5.02, 3.6], [14.4, 5.06, 4.4], { tag: "grille-hall", live: true });
  p.fix("grille-hall", "twist", "none", [13.98, 4.97, 3.72], [0, -1, 0], 2.4, "Unscrew the grille");
  p.walk("hall", [
    [14.6, 1.6, 1.4],
    [10, 1.75, 2.2, 0],
    [5.6, 2.1, 0.6],
    [5.5, 6.6, 2.2, 1.57],
    [3, 9.2, 0.6],
    [4.4, 11, 1.8, Math.PI],
    [9.4, 11, 1.2, Math.PI],
    [10.3, 7.7, 1],
    [14.8, 7, 1.6, 2.4],
  ]);
  p.lamp([6, 2.5, 11.95], 0x2f93cf, 190, [6.8, 3.4], [0, 0, -1]);
  p.lamp([2.5, 3.15, 5.2], 0x7fe3ff, 70, [3, 3], [0, -1, 0]);
  p.lamp([8.5, 4.15, 5.5], 0x58c8ff, 60, [2, 2], [0, -1, 0]);
  p.lamp([3, 2.3, 0.5], 0xffd9a0, 14, [1.6, 0.5], [0, -0.6, 1]);
  p.lamp([7, 2.3, 0.5], 0x9ff0d8, 14, [1.6, 0.5], [0, -0.6, 1]);
  p.lamp([11, 2.3, 0.5], 0xc8a8ff, 12, [1.6, 0.5], [0, -0.6, 1]);
  p.lamp([15.9, 2.45, 2.6], 0x48ff9a, 5, [0.5, 0.2], [-1, -0.4, 0]);
  p.lamp([12.8, 4.9, 9.6], 0xffcf94, 26, [0.5, 0.5], [0, -1, 0]);
  p.coin([1.2, 1.82, 4], [8.5, 5.2 - 0.4, 3.85], [6.1, 4.05, 9.4]);
  p.spot(
    [15.4, 0.05, 11.4],
    [0.3, 0.05, 1],
    [8.5, 0.75, 7.0],
    [12.6, 0.7, 9.5],
    [3, 2.75, 0.45],
    [2.5, 3.32, 4],
    [10.5, 3.9, 9.4],
    [15.5, 0.05, 6.5],
  );
}

function bench(p: Plan, x: number, z: number, yaw: number) {
  const w = yaw ? 0.45 : 1.9;
  const d = yaw ? 1.9 : 0.45;
  p.box(MAT.wood, [x - w / 2, 0.38, z - d / 2], [x + w / 2, 0.45, z + d / 2]);
  for (const s of [-1, 1]) {
    const [a, b] = yaw ? [x, z + s * 0.7] : [x + s * 0.7, z];
    p.box(
      MAT.paint,
      [a - (yaw ? 0.18 : 0.03), 0, b - (yaw ? 0.03 : 0.18)],
      [a + (yaw ? 0.18 : 0.03), 0.38, b + (yaw ? 0.03 : 0.18)],
      { tint: 0x30383c },
    );
  }
}

function table(p: Plan, x: [number, number], z: [number, number], top: number, shelf: number) {
  p.box(MAT.steel, [x[0], top - 0.05, z[0]], [x[1], top, z[1]]);
  if (shelf)
    p.box(MAT.steel, [x[0] + 0.05, shelf - 0.03, z[0] + 0.05], [x[1] - 0.05, shelf, z[1] - 0.05]);
  for (const a of [x[0] + 0.06, x[1] - 0.06])
    for (const b of [z[0] + 0.06, z[1] - 0.06]) p.post(MAT.steel, [a, 0, b], 0.028, top - 0.05);
}

function bucket(p: Plan, id: string, at: P3, tint: number) {
  p.post(MAT.plastic, at, 0.2, 0.2, { tint, round: 0.03 });
  p.prop("bucket", at, [0.46, 0.42, 0.46], 0.4, { tint });
  p.water(
    id,
    [at[0] - 0.24, at[1] + 0.12, at[2] - 0.24],
    [at[0] + 0.24, at[1] + 0.42, at[2] + 0.24],
  );
}

function kitchen(p: Plan) {
  p.in("kitchen").shell(
    [16.3, 0, 0],
    [26, 3.4, 8],
    {
      floor: MAT.darkTile,
      ceil: MAT.plaster,
      wall: MAT.whiteTile,
      tint: 0xe4e8dc,
      floorTint: 0xa88f80,
      ceilTint: 0x8c9290,
    },
    {
      west: [{ u: [2, 3.2], v: [0, 2.1] }],
      east: [{ u: [5, 6], v: [1, 1.55] }],
      ceil: [{ u: [21.65, 22.35], v: [0.65, 1.35] }],
    },
  );
  // Counter with a sink.
  p.box(MAT.steel, [17, 0, 0], [20.6, 0.62, 0.8]);
  p.box(MAT.steel, [17, 0.62, 0], [18.3, 0.9, 0.8]);
  p.box(MAT.steel, [19.7, 0.62, 0], [20.6, 0.9, 0.8]);
  p.box(MAT.steel, [18.3, 0.62, 0], [19.7, 0.9, 0.12]);
  p.box(MAT.steel, [18.3, 0.62, 0.7], [19.7, 0.9, 0.8]);
  p.prop("tap", [19, 0.9, 0.08], [0.2, 0.42, 0.34]);
  p.water("sink", [18.3, 0.6, 0.12], [19.7, 0.86, 0.7], true);
  // Stove, hood and the way up.
  p.box(MAT.steel, [21.2, 0, 0], [22.8, 0.9, 0.85], { tint: 0x50565a });
  p.prop("stove", [22, 0, 0.42], [1.6, 0.96, 0.86]);
  p.box(MAT.steel, [21.2, 2, 0], [21.26, 2.45, 1.7]);
  p.box(MAT.steel, [22.74, 2, 0], [22.8, 2.45, 1.7]);
  p.box(MAT.steel, [21.26, 2, 1.64], [22.74, 2.45, 1.7]);
  p.wall(
    MAT.steel,
    "y",
    [2.45, 2.51],
    [21.2, 22.8],
    [0, 1.7],
    [{ u: [21.65, 22.35], v: [0.65, 1.35] }],
  );
  p.shaft(MAT.duct, [21.65, 22.35], [0.65, 1.35], [2.51, 5.3]);
  p.fix("hood-switch", "hold", "lever", [20.7, 1.75, 0.05], [0, 0, 1], 0, "Hold the switch down");
  // The table in the middle.
  table(p, [19, 23.4], [3.4, 4.6], 0.92, 0.3);
  for (const [x, z, r, h] of [
    [19.6, 4, 0.2, 0.26],
    [20.2, 3.8, 0.15, 0.2],
  ] as const) {
    p.post(MAT.steel, [x, 0.92, z], r, h, { round: 0.03 });
    p.prop("pan", [x, 0.92, z], [r * 2, h, r * 2], x);
  }
  p.double("pot-kitchen", "pot", [20.8, 0.92, 4.1]);
  p.double("pot-shelf", "pot", [25.2, 1.24, 7]);
  p.box(MAT.plastic, [22.3, 0.92, 3.75], [23.1, 1.26, 4.25], { tint: 0xe9efe8, round: 0.03 });
  p.fix("strap-a", "twist", "strap", [22.42, 1.28, 4], [0, 1, 0], 2, "Undo the strap");
  p.fix("strap-b", "twist", "strap", [22.98, 1.28, 4], [0, 1, 0], 2, "Undo the strap", {
    with: ["strap-a"],
  });
  // Fridge and rack.
  p.box(MAT.steel, [24.9, 0, 0.05], [25.95, 2.05, 0.95], { round: 0.03 });
  p.prop("fridge", [25.42, 0, 0.5], [1.05, 2.05, 0.9]);
  rack(p, [24.7, 25.95], [6.5, 7.9], [0.18, 0.7, 1.24, 1.78]);
  p.item("bowl", "bowl", [25.3, 0.8, 7.5]);
  p.item("spoon", "spoon", [20.9, 0.96, 3.6]);
  p.item("jar", "jar", [25.4, 1.35, 6.8]);
  bucket(p, "mop-bucket", [18, 0, 6.9], 0xd8a02c);
  p.prop("mop", [18.3, 0, 7.2], [0.3, 1.5, 0.3], 0.3);
  p.double("sign-kitchen", "sign", [17.2, 0, 4.4]);
  p.prop("sign", [17.05, 0, 4.9], [0.3, 0.62, 0.3], 1.2);
  p.box(MAT.plastic, [16.9, 0, 4.78], [17.2, 0.6, 5.02], { tint: 0xf2c21c, round: 0.05 });
  p.box(MAT.steel, [26, 1, 5], [26.3, 1.55, 6], { tag: "hatch", live: true });
  p.fix("hatch-chain", "pull", "chain", [25.94, 2.1, 4.75], [-1, 0, 0], 0.7, "Pull the chain");
  p.walk("kitchen", [
    [17.8, 2.1, 2.5, 0],
    [21.5, 2.3, 3, 0],
    [24.2, 2.3, 1.5, 1.57],
    [24.1, 5.6, 2.5, Math.PI],
    [20.8, 6.1, 3, Math.PI],
    [17.9, 5.7, 1.5, 1.57],
  ]);
  p.hook([20, 3.2, 5.8], [23, 3.2, 5.8]);
  p.pipe(MAT.steel, [18, 3.25, 5.8], [25, 3.25, 5.8], 0.05);
  p.lamp([19.2, 3.36, 2.2], 0xfff0d2, 70, [1.4, 0.25]);
  p.lamp([23, 3.36, 6.2], 0xfff0d2, 34, [1.4, 0.25]);
  p.lamp([22, 1.98, 0.9], 0xffb867, 14, [0.8, 0.3]);
  p.coin([25.5, 2.12, 0.3], [21, 0.36, 4], [16.9, 0.95, 0.3]);
  p.spot(
    [16.6, 0.05, 7.7],
    [25.4, 0.76, 7.1],
    [24.6, 0.05, 0.3],
    [22, 0.36, 4],
    [20.2, 0.95, 0.3],
    [23.9, 0.05, 7.6],
  );
}

function rack(p: Plan, x: [number, number], z: [number, number], shelves: number[]) {
  for (const y of shelves) p.box(MAT.steel, [x[0], y - 0.03, z[0]], [x[1], y, z[1]]);
  const top = shelves[shelves.length - 1] + 0.1;
  for (const a of [x[0] + 0.02, x[1] - 0.02])
    for (const b of [z[0] + 0.02, z[1] - 0.02]) p.post(MAT.steel, [a, 0, b], 0.02, top);
}

const DUCT: [number, number] = [5.35, 6.15];

function vents(p: Plan) {
  p.in("vents");
  // Room by room, not one big box: what lies between the ducts isn't inside them.
  for (const [x0, x1, z0, z1, y1] of [
    [21.6, 22.4, 0.6, 11.4, 6.15],
    [13.6, 34, 3.6, 4.4, 6.15],
    [22.4, 25, 8.6, 9.4, 6.15],
    [27.6, 28.4, 4.4, 7.6, 6.15],
    [25, 28.4, 7.6, 10.6, 6.95],
    [13.65, 14.35, 3.65, 4.35, 5.4],
    [33.25, 33.95, 3.65, 4.35, 5.4],
  ])
    p.rooms.push({ area: "vents", lo: { x: x0, y: 5.28, z: z0 }, hi: { x: x1, y: y1, z: z1 } });
  p.rooms.push({
    area: "vents",
    lo: { x: 21.65, y: 3.45, z: 0.65 },
    hi: { x: 22.35, y: 5.4, z: 1.35 },
  });
  p.rooms.push({
    area: "vents",
    lo: { x: 21.65, y: 3.65, z: 10.65 },
    hi: { x: 22.35, y: 5.4, z: 11.35 },
  });
  p.ducts(
    MAT.duct,
    [
      [21.6, 22.4, 0.6, 11.4],
      [13.6, 34, 3.6, 4.4],
      [22.4, 25, 8.6, 9.4],
      [27.6, 28.4, 4.4, 7.6],
    ],
    DUCT,
    [
      [21.65, 22.35, 0.65, 1.35],
      [13.65, 14.35, 3.65, 4.35],
      [21.65, 22.35, 10.65, 11.35],
      [33.25, 33.95, 3.65, 4.35],
    ],
    [
      [24.9, 25.1, 8.6, 9.4],
      [27.6, 28.4, 7.5, 7.7],
    ],
  );
  p.shaft(MAT.duct, [13.65, 14.35], [3.65, 4.35], [5, 5.3]);
  p.shaft(MAT.duct, [21.65, 22.35], [10.65, 11.35], [3.6, 5.3]);
  p.shaft(MAT.duct, [33.25, 33.95], [3.65, 4.35], [5, 5.3]);
  // The crab's den, taller than the ducts: room to go over him.
  const t = 0.05;
  p.box(MAT.duct, [25, 5.35 - t, 7.6], [28.4, 5.35, 10.6], { round: 0.004 });
  p.box(MAT.duct, [25, 6.95, 7.6], [28.4, 7, 10.6], { round: 0.004 });
  p.wall(MAT.duct, "x", [25 - t, 25], [7.6, 10.6], [5.35, 6.95], [{ u: [8.6, 9.4], v: DUCT }]);
  p.wall(MAT.duct, "x", [28.4, 28.4 + t], [7.6, 10.6], [5.35, 6.95]);
  p.wall(MAT.duct, "z", [7.6 - t, 7.6], [25, 28.4], [5.35, 6.95], [{ u: [27.6, 28.4], v: DUCT }]);
  p.wall(MAT.duct, "z", [10.6, 10.6 + t], [25, 28.4], [5.35, 6.95]);
  p.box(MAT.steel, [25.05, 5.35, 9.62], [26.5, 5.6, 9.68]);
  p.box(MAT.steel, [26.44, 5.35, 9.68], [26.5, 5.6, 10.6]);
  p.water("drip-tray", [25, 5.35, 9.68], [26.44, 5.58, 10.6], true);
  p.pipe(MAT.steel, [25, 6.75, 10.2], [28.4, 6.75, 10.2], 0.06);
  p.prop("hoard", [27.7, 5.35, 10], [0.9, 0.35, 0.8]);
  p.box(MAT.duct, [21.6, 5.28, 10.6], [22.4, 5.32, 11.4], { tag: "grille-shop", live: true });
  p.fix("grille-shop", "twist", "none", [22, 5.36, 10.72], [0, 1, 0], 2, "Unscrew the grille");
  p.fix("fan-lever", "hold", "lever", [24.7, 5.72, 4.37], [0, 0, -1], 0, "Hold the lever over");
  p.lamp([33.6, 5.2, 4], 0x9fd8ff, 5, [0.6, 0.6], [0, 1, 0]);
  p.lamp([14, 5.2, 4], 0x4fb0e0, 5, [0.6, 0.6], [0, 1, 0]);
  p.lamp([22, 4.4, 11], 0xffc27a, 4, [0.5, 0.5], [0, 1, 0]);
  p.lamp([22, 4.6, 1], 0xffc27a, 5, [0.5, 0.5], [0, 1, 0]);
  p.lamp([26.7, 6.9, 7.7], 0xff9a4a, 9, [0.3, 0.15], [0, -1, 0.4]);
  p.lamp([25.4, 6.1, 4], 0xff5a3a, 2.5, [0.1, 0.1], [0, -1, 0]);
  p.coin([13.9, 5.4, 4.32], [27.9, 5.4, 10.2], [30.5, 6.1, 4]);
  p.spot([13.8, 5.4, 3.8], [22.1, 5.4, 9.9], [30, 5.4, 4], [26, 5.4, 8], [28, 5.4, 6]);
}

function penguins(p: Plan) {
  p.in("penguins").shell(
    [26.3, -1.6, 0],
    [38, 5, 8],
    {
      floor: MAT.rock,
      ceil: MAT.plaster,
      wall: MAT.plaster,
      tint: 0xa9c8d8,
      floorTint: 0x7f98a0,
      ceilTint: 0x5a7486,
    },
    {
      west: [{ u: [5, 6], v: [1, 1.55] }],
      south: [{ u: [34.6, 35.4], v: [-1.5, -0.7] }],
      ceil: [{ u: [33.25, 33.95], v: [3.65, 4.35] }],
    },
  );
  p.box(MAT.ice, [26.3, -1.6, 0], [32.2, 0, 8], { round: 0.12 });
  p.box(MAT.ice, [26.3, 0, 0], [29.2, 0.55, 2.4], { round: 0.16 });
  p.box(MAT.ice, [26.3, 0.4, 0], [27.8, 1.15, 1.7], { round: 0.2 });
  p.ball(MAT.ice, [30.6, 0, 0.5], [1.2, 0.8, 0.9]);
  p.ball(MAT.ice, [32.1, -0.2, 7.3], [0.8, 0.7, 0.7]);
  p.ball(MAT.ice, [26.6, 0, 3.3], [0.7, 0.7, 0.6]);
  p.ball(MAT.ice, [36.4, -1.5, 1.2], [1.2, 1.9, 1]);
  p.ball(MAT.rock, [37.2, -1.4, 5.4], [0.9, 0.9, 0.8]);
  p.water("penguin-pool", [32.2, -1.6, 0], [38, -0.12, 8], true);
  p.box(MAT.steel, [34.55, -1.55, 8.02], [35.45, -0.65, 8.07], { tag: "drain", live: true });
  p.fix("drain-l", "twist", "wheel", [34.35, -1.1, 7.95], [0, 0, -1], 2.4, "Turn the clamp");
  p.fix("drain-r", "twist", "wheel", [35.65, -1.1, 7.95], [0, 0, -1], 2.4, "Turn the clamp", {
    with: ["drain-l"],
  });
  bucket(p, "fish-bucket", [27.1, 0, 7.4], 0x4c88a8);
  for (let i = 0; i < 4; i++)
    p.item(`penguin-fish-${i}`, "fish", [
      27.1 + 0.36 * Math.cos(i * 1.6 - 0.9),
      0.05,
      7.4 - 0.3 - 0.12 * i,
    ]);
  p.double("snow-a", "snow", [29.9, 0, 1.9]);
  p.double("snow-b", "snow", [31.4, 0, 6.6]);
  p.prop("igloo", [28.9, 0, 6.9], [1, 0.8, 1]);
  p.walk("penguins", [
    [27.6, 7, 1],
    [29.2, 4.6, 2.4],
    [31.4, 4, 2.5, -1.57],
    [30.2, 5.9, 1],
  ]);
  p.lamp([30, 4.95, 3], 0xbfe2ff, 90, [4, 0.6]);
  p.lamp([35, -1.5, 1.2], 0x3fd8e8, 40, [3, 0.4], [0, 0.3, 1]);
  p.lamp([35, 4.95, 5.5], 0x8fc4ff, 40, [3, 0.5]);
  p.hook([30, 4.8, 5], [33, 4.8, 5]);
  p.pipe(MAT.paint, [27, 4.85, 5], [37, 4.85, 5], 0.06, { tint: 0xc4d4dc });
  p.coin([26.9, 1.2, 0.6], [36.4, 0.44, 1.2], [37.6, -1.5, 7.6]);
  p.spot(
    [31.7, 0.05, 0.4],
    [26.6, 0.05, 6.4],
    [28.4, 0.6, 1.4],
    [33, -1.5, 7.4],
    [37.5, -1.5, 3],
    [29, 0.05, 7.7],
  );
}

function shop(p: Plan) {
  p.in("shop").shell(
    [16.3, 0, 8.3],
    [29.7, 3.6, 20],
    {
      floor: MAT.wood,
      ceil: MAT.plaster,
      wall: MAT.plaster,
      tint: 0xd8b98c,
      floorTint: 0xb08a68,
      ceilTint: 0x857060,
    },
    {
      west: [{ u: [9, 10.4], v: [0, 2.2] }],
      east: [{ u: [16, 17.2], v: [0, 2.1] }],
      ceil: [{ u: [21.65, 22.35], v: [10.65, 11.35] }],
      south: [{ u: [19, 27], v: [0.9, 2.9] }],
    },
  );
  p.box(MAT.plastic, [19, 0.9, 20.05], [27, 2.9, 20.1], { clear: true, round: 0.01 });
  // The till, and the guard's chair behind it.
  p.box(MAT.wood, [24.8, 0, 10.6], [27.8, 0.98, 11.3], { tint: 0x7a4a30 });
  p.box(MAT.wood, [24.7, 0.98, 10.5], [27.9, 1.03, 11.4], { tint: 0xa0704a });
  p.prop("till", [25.9, 1.03, 11], [0.45, 0.4, 0.42], Math.PI);
  p.box(MAT.plastic, [25.68, 1.03, 10.8], [26.12, 1.4, 11.2], { tint: 0x3a3f45, round: 0.04 });
  p.item("keys", "keys", [27.4, 1.07, 10.85]);
  p.post(MAT.plastic, [25, 1.03, 10.95], 0.17, 0.3, { clear: true, round: 0.1 });
  p.prop("fishbowl", [25, 1.03, 10.95], [0.36, 0.34, 0.36]);
  p.fix("puffer", "twist", "none", [25, 1.37, 10.95], [0, 1, 0], 2.2, "Take off the lid");
  p.prop("lamp", [27.65, 1.03, 11.15], [0.3, 0.5, 0.3]);
  // Shelves.
  for (const [x0, x1, z] of [
    [18, 22.4, 13.6],
    [18, 22.4, 16],
    [24, 28, 14.6],
  ]) {
    p.box(MAT.wood, [x0, 0, z - 0.36], [x1, 0.12, z + 0.36], { tint: 0x8a5a3c });
    p.box(MAT.wood, [x0, 0.12, z - 0.03], [x1, 1.62, z + 0.03], { tint: 0xc49a6c });
    for (const y of [0.6, 1.08])
      p.box(MAT.wood, [x0, y, z - 0.33], [x1, y + 0.03, z + 0.33], { tint: 0xc49a6c });
    p.box(MAT.wood, [x0, 1.62, z - 0.18], [x1, 1.66, z + 0.18], { tint: 0x8a5a3c });
    p.prop("stock", [(x0 + x1) / 2, 0, z], [x1 - x0, 1.7, 0.7], 0, { tint: Math.round(z * 10) });
  }
  p.box(MAT.wood, [23.9, 0, 17.6], [25.3, 0.5, 18.8], { round: 0.04, tint: 0x9a6a48 });
  p.ball(MAT.fabric, [24.6, 0.5, 18.2], [0.62, 0.34, 0.52], { tint: 0xe08a70 });
  p.prop("plush-bin", [24.6, 0, 18.2], [1.4, 0.9, 1.2]);
  p.double("plush-bin", "plush", [25, 0.75, 17.75]);
  p.double("plush-shelf", "plush", [20.6, 1.66, 13.6]);
  p.post(MAT.steel, [23.4, 0, 12.6], 0.06, 1.5);
  p.prop("postcards", [23.4, 0, 12.6], [0.5, 1.6, 0.5]);
  // The wishing fountain.
  p.tub(MAT.concrete, [17.1, 0, 17.2], [19.5, 0.46, 19.4], 0.2, 0.08, {
    round: 0.012,
    tint: 0xd8d0c4,
  });
  p.post(MAT.concrete, [18.3, 0, 18.3], 0.16, 0.95, { tint: 0xd8d0c4 });
  p.prop("fountain", [18.3, 0, 18.3], [0.8, 1.3, 0.8]);
  p.water("fountain", [17.3, 0.06, 17.4], [19.3, 0.4, 19.2], true);
  p.fix("sprinklers", "pull", "alarm", [16.35, 1.65, 12.3], [1, 0, 0], 0.6, "Break the glass");
  p.fix("shutter", "pull", "lever", [16.35, 1.3, 8.7], [1, 0, 0], 0.7, "Open the shutter");
  p.item("shoe", "shoe", [28.3, 0.06, 9.4]);
  p.item("duck", "duck", [26.4, 1.18, 14.4]);
  p.double("sign-shop", "sign", [22.9, 0, 9.3]);
  p.prop("sign", [22.6, 0, 9], [0.3, 0.62, 0.3], 0.2);
  p.box(MAT.plastic, [22.45, 0, 8.88], [22.75, 0.6, 9.12], { tint: 0xf2c21c, round: 0.05 });
  p.box(MAT.wood, [29.75, 0, 16], [29.95, 2.1, 17.2], {
    tag: "door-plant",
    live: true,
    tint: 0x6a7a58,
  });
  p.fix("lock", "twist", "lock", [29.68, 1, 16.2], [-1, 0, 0], 1.6, "Try the keys", {
    needs: "keys",
  });
  p.walk("desk", [[26.4, 9.6, 999, Math.PI]]);
  p.walk("shop", [
    [27.4, 9.7, 1],
    [28.7, 12.4, 1.5],
    [23.2, 12, 1.5, 1.6],
    [17.4, 11.6, 2, Math.PI],
    [17.4, 14.8, 1],
    [23.1, 14.8, 1.5],
    [23.1, 17, 2, Math.PI],
    [28.6, 17.8, 2],
  ]);
  p.pipe(MAT.paint, [17, 3.45, 15], [29, 3.45, 15], 0.05, { tint: 0xb04030 });
  p.hook([19, 3.38, 15], [21, 3.38, 15], [23, 3.38, 15], [25, 3.38, 15], [27, 3.38, 15]);
  p.lamp([23, 2, 20], 0x86aef0, 46, [7.8, 1.9], [0, -0.35, -1]);
  p.lamp([27.5, 1.46, 11.05], 0xffc27a, 20, [0.18, 0.18], [0, -1, 0]);
  p.lamp([18.3, 0.12, 18.3], 0x6fe0e8, 12, [1.4, 1.4], [0, 1, 0]);
  p.lamp([20.2, 3.5, 12.2], 0xffcf9a, 26, [0.6, 0.2]);
  p.coin([28.7, 3.55, 8.8], [19, 0.64, 16.2], [18.3, 1.36, 18.3]);
  p.spot(
    [29.2, 0.05, 19.5],
    [16.7, 0.05, 15.6],
    [20, 0.64, 13.4],
    [26, 1.12, 14.8],
    [21, 1.7, 16],
    [28.9, 0.05, 8.8],
    [23.6, 0.05, 19.6],
  );
}

function plant(p: Plan) {
  p.in("plant").shell(
    [30, -4, 8.3],
    [42, 2.8, 20],
    {
      floor: MAT.concrete,
      ceil: MAT.concrete,
      wall: MAT.concrete,
      tint: 0x9aa39a,
      floorTint: 0x8a8c84,
      ceilTint: 0x6a6e6a,
    },
    {
      north: [{ u: [34.6, 35.4], v: [-1.5, -0.7] }],
      west: [
        { u: [16, 17.2], v: [0, 2.1] },
        { u: [13, 13.9], v: [-3.3, -2.4] },
      ],
    },
  );
  p.rooms.push({
    area: "plant",
    lo: { x: 34.4, y: -1.7, z: 7.9 },
    hi: { x: 35.6, y: -0.5, z: 8.6 },
  });
  // Walkways of steel grating.
  p.box(MAT.steel, [30, -0.08, 15.8], [40.4, 0, 17.4], { round: 0.01 });
  p.box(MAT.steel, [39.2, -0.08, 9.6], [40.4, 0, 15.8], { round: 0.01 });
  for (const [x, z] of [
    [33, 15.9],
    [36.5, 15.9],
    [39.3, 15.9],
    [33, 17.3],
    [36.5, 17.3],
    [40.3, 17.3],
    [39.3, 11],
    [40.3, 11],
    [40.3, 14],
  ])
    p.post(MAT.paint, [x, -4, z], 0.05, 4.95, { tint: 0xd8a02c });
  for (const z of [15.84, 17.36]) {
    const [a, b] = z < 16 ? [31.2, 39.2] : [30, 40.4];
    p.pipe(MAT.paint, [a, 0.92, z], [b, 0.92, z], 0.03, { tint: 0xd8a02c });
  }
  p.pipe(MAT.paint, [40.36, 0.92, 9.6], [40.36, 0.92, 17.4], 0.03, { tint: 0xd8a02c });
  // Boiler, pumps and pipes.
  p.pipe(MAT.paint, [31.6, -2.5, 10.4], [36.4, -2.5, 10.4], 1.05, { tint: 0x5f8f86, round: 0.2 });
  p.box(MAT.concrete, [32, -4, 9.6], [32.5, -3.2, 11.2]);
  p.box(MAT.concrete, [35.5, -4, 9.6], [36, -3.2, 11.2]);
  p.prop("boiler", [34, -2.5, 10.4], [4.8, 2.1, 2.1]);
  for (const x of [35.2, 37.2]) {
    p.box(MAT.concrete, [x - 0.6, -4, 12.9], [x + 0.6, -3.75, 14.3]);
    p.pipe(MAT.paint, [x, -3.25, 13], [x, -3.25, 14.2], 0.42, { tint: 0x3f6f98, round: 0.08 });
    p.pipe(MAT.paint, [x, -2.9, 13.6], [x, 2.8, 13.6], 0.14, { tint: 0x3f6f98 });
    p.prop("pump", [x, -3.75, 13.6], [1.1, 1, 1.4], 0, { tint: 0x3f6f98 });
  }
  p.pipe(MAT.paint, [30, 1.9, 14.6], [42, 1.9, 14.6], 0.2, { tint: 0x8f3f34 });
  p.pipe(MAT.paint, [30, 2.35, 15.2], [42, 2.35, 15.2], 0.12, { tint: 0xc8b068 });
  p.pipe(MAT.paint, [41.5, -4, 18.6], [41.5, 2.8, 18.6], 0.24, { tint: 0x3f7f5a });
  p.pipe(MAT.paint, [30.4, -0.9, 19.6], [41.4, -0.9, 19.6], 0.16, { tint: 0x3f7f5a });
  p.fix("valve-a", "twist", "wheel", [36.2, -2.3, 13.76], [0, 0, 1], 2.4, "Turn the valve");
  p.box(MAT.paint, [35.34, -2.42, 13.48], [37.06, -2.18, 13.72], { tint: 0x3f6f98 });
  p.fix("valve-b", "twist", "wheel", [41.2, 1.5, 18.6], [-1, 0, 0], 2.4, "Turn the valve");
  p.fix("valve-c", "twist", "wheel", [33.4, -0.9, 19.4], [0, 0, -1], 2.4, "Turn the valve");
  p.double("valve-double", "valve", [35.8, -4, 18.6]);
  p.prop("standpipe", [35.2, -4, 18.8], [0.5, 1, 0.5]);
  p.post(MAT.paint, [35.2, -4, 18.8], 0.16, 0.95, { tint: 0xb04030 });
  // The turtle's sick bay.
  p.tub(MAT.plastic, [40, -4, 9], [41.8, -3.25, 11.4], 0.08, 0.08, { tint: 0x5a88a8 });
  p.water("sickbay", [40.08, -3.95, 9.08], [41.72, -3.36, 11.32], true);
  p.fix("latch-a", "twist", "strap", [40.4, -3.22, 11.36], [0, 0, 1], 1.8, "Undo the net");
  p.fix("latch-b", "twist", "strap", [41.4, -3.22, 11.36], [0, 0, 1], 1.8, "Undo the net", {
    with: ["latch-a"],
  });
  // Sump by the stairs.
  p.tub(MAT.concrete, [30.1, -4, 17.7], [32.2, -3.55, 19.9], 0.12, 0.05, {});
  p.water("sump", [30.22, -3.95, 17.82], [32.08, -3.62, 19.78], true);
  p.water("flood", [30, -4.1, 8.3], [42, -4.05, 20]);
  for (let i = 0; i < 8; i++)
    p.box(
      MAT.steel,
      [30.05, -0.5 * i - 0.56, 15.2 - i * 0.38],
      [31.1, -0.5 * i - 0.5, 15.55 - i * 0.38],
      { round: 0.01 },
    );
  p.box(MAT.steel, [29.86, -3.35, 12.95], [29.92, -2.35, 13.95], { tag: "sluice", live: true });
  p.walk("plant", [
    [30.8, 16.6, 1.5, -1.57],
    [35, 16.6, 2.5, 0],
    [39.8, 16.6, 1.5, 3.1],
    [39.8, 10.4, 3, 0],
    [39.8, 13.4, 1, -1.57],
  ]);
  p.lamp([33, 2.74, 12], 0xffd8a0, 30, [1.2, 0.2]);
  p.lamp([39.8, 2.74, 18], 0xffd8a0, 26, [1.2, 0.2]);
  p.lamp([41.9, -1.2, 10.2], 0x7fd0ff, 14, [0.8, 0.3], [-1, -0.8, 0]);
  p.lamp([30.1, -1.8, 13.4], 0xff5038, 7, [0.25, 0.25], [1, -0.2, 0]);
  p.hook([33, 1.68, 14.6], [35.8, 1.68, 14.6], [38.4, 1.68, 14.6]);
  p.coin([34, -1.38, 10.4], [41.5, -3.95, 19.6], [36.2, 2.14, 14.6]);
  p.spot(
    [30.4, -3.95, 10],
    [41.4, -3.95, 14],
    [38.5, -3.95, 8.7],
    [34, -3.95, 16.6],
    [39.8, 0.05, 9.9],
    [38.5, -3.95, 19.6],
    [36.2, -3.95, 12.2],
  );
}

function tank(p: Plan) {
  p.in("tank").shell(
    [0, -4, 12.3],
    [16, 8.4, 32],
    {
      floor: MAT.sand,
      ceil: MAT.concrete,
      wall: MAT.concrete,
      tint: 0x6f98a8,
      floorTint: 0xd8ccb0,
      ceilTint: 0x4a5a64,
    },
    {
      north: [{ u: [2.5, 9.5], v: [0.7, 4.3] }],
      east: [{ u: [13, 13.9], v: [-3.3, -2.4] }],
      west: [{ u: [23.5, 29.5], v: [-4, -0.2] }],
      ceil: [{ u: [7.4, 8.6], v: [21.4, 22.6] }],
    },
  );
  p.box(MAT.plastic, [2.5, 0.7, 12], [9.5, 4.3, 12.3], {
    clear: true,
    round: 0.01,
    tint: 0xbfe8ee,
  });
  // The pipe from the plant room.
  p.rooms.push({ area: "tank", lo: { x: 16, y: -3.4, z: 12.9 }, hi: { x: 29.9, y: -2.3, z: 14 } });
  p.box(MAT.concrete, [16, -3.4, 12.9], [30, -3.3, 14], { round: 0.004 });
  p.box(MAT.concrete, [16, -2.4, 12.9], [30, -2.3, 14], { round: 0.004 });
  p.box(MAT.concrete, [16, -3.3, 12.9], [30, -2.4, 13], { round: 0.004 });
  p.box(MAT.concrete, [16, -3.3, 13.9], [30, -2.4, 14], { round: 0.004 });
  p.water("intake", [15.9, -3.3, 13], [30, -2.4, 13.9]);
  p.water("great", [0, -4, 12.3], [16, 4.15, 32], true);
  // Decks round the top.
  p.box(MAT.concrete, [0, 4.25, 12.3], [2.6, 4.5, 32], { tint: 0xa8b0b0, round: 0.03 });
  p.box(MAT.concrete, [2.6, 4.25, 29.6], [16, 4.5, 32], { tint: 0xa8b0b0, round: 0.03 });
  // Reef, arch, pillars.
  p.ball(MAT.rock, [8.4, -3.8, 20.4], [2.6, 1.9, 2]);
  p.ball(MAT.rock, [6.4, -3.9, 22.2], [1.7, 1.2, 1.5]);
  p.ball(MAT.rock, [10.4, -3.9, 18.8], [1.3, 1.4, 1.2]);
  p.ball(MAT.rock, [3, -4, 15.4], [1.6, 2.4, 1.3]);
  p.ball(MAT.rock, [5.2, -4, 14.6], [1, 1.4, 0.9]);
  p.ball(MAT.rock, [13.8, -4, 22.6], [1.4, 3, 1.3]);
  p.ball(MAT.rock, [14.6, -4, 17], [1.1, 1, 1]);
  p.ball(MAT.rock, [2, -4, 21], [1.2, 1, 1]);
  p.double("coral-reef", "coral", [8.2, -1.8, 20.4]);
  p.double("coral-wall", "coral", [3.2, -1.6, 15.4]);
  p.prop("reef", [8, -3.9, 20.5], [6, 3, 5]);
  // A fishing boat, sunk for show.
  p.box(MAT.wood, [9.3, -4, 25.4], [14.3, -3.6, 27.8], { tint: 0x7a6450, round: 0.15 });
  p.box(MAT.wood, [9.3, -4, 25.3], [14.5, -2.5, 25.5], { tint: 0x7a6450, round: 0.06 });
  p.box(MAT.wood, [9.3, -4, 27.7], [14.5, -2.5, 27.9], { tint: 0x7a6450, round: 0.06 });
  p.box(MAT.wood, [12.4, -3.6, 25.6], [13.9, -1.6, 27.6], { tint: 0x8c9a94, round: 0.05 });
  p.post(MAT.wood, [10.9, -3.6, 26.6], 0.09, 4.2, { tint: 0x7a6450 });
  p.prop("wreck", [11.9, -4, 26.6], [5.4, 4.6, 2.8]);
  // Overhead beams.
  for (const z of [16, 21, 27]) {
    p.box(MAT.paint, [0, 7.6, z - 0.12], [16, 7.95, z + 0.12], { tint: 0x5a7a88, round: 0.03 });
    p.hook([4, 7.55, z], [8, 7.55, z], [12, 7.55, z]);
  }
  p.box(MAT.wood, [0.5, 4.5, 13.2], [1.7, 5.05, 14], { tint: 0x5f8098, round: 0.03 });
  p.prop("fish-crate", [1.1, 4.5, 13.6], [1.2, 0.55, 0.8]);
  for (let i = 0; i < 3; i++) p.item(`tank-fish-${i}`, "fish", [0.85 + i * 0.28, 5.1, 13.6]);
  p.box(MAT.paint, [-0.12, -4, 23.4], [-0.02, -0.1, 29.6], {
    tag: "sea-gate",
    live: true,
    tint: 0x8f5a3c,
  });
  p.fix("pin", "twist", "ring", [0.12, -3.2, 23], [1, 0, 0], 11, "Heave at the pin");
  p.box(MAT.paint, [7.35, 8.44, 21.35], [8.65, 8.5, 22.65], {
    tag: "skylight",
    live: true,
    clear: true,
    tint: 0x9fb8c0,
  });
  p.fix("skylight", "twist", "wheel", [8, 8.36, 21.15], [0, -1, 0], 2.8, "Turn the wheel");
  p.walk(
    "tank",
    [
      [1.3, 15, 2, -1.57],
      [1.3, 19, 1],
      [1.5, 27, 1.5, -1.57],
      [1.6, 30.8, 1],
      [8, 30.8, 2.5, 0],
      [14.4, 30.8, 2, 0],
      [8, 30.8, 1],
    ],
    4.5,
  );
  p.lamp([8, 8.2, 18.5], 0x4aa8e8, 260, [9, 5]);
  p.lamp([8, 8.2, 26], 0x3a90d8, 200, [9, 4]);
  p.lamp([1, 6.4, 31.8], 0xffd8a0, 16, [0.6, 0.3], [0.6, -0.5, -1]);
  p.coin([11.4, -3.55, 26.9], [13.8, -0.95, 22.6], [15.6, 7.98, 27]);
  p.spot(
    [15.4, -3.95, 31.3],
    [0.6, -3.95, 31.2],
    [11, -3.55, 26.2],
    [5, -3.95, 17],
    [15, 4.55, 31.4],
    [0.5, 4.55, 20.5],
    [15.5, -3.95, 20],
  );
}

function roof(p: Plan) {
  p.in("roof");
  p.wall(
    MAT.tar,
    "y",
    [8.55, 8.75],
    [-0.15, 16.15],
    [12.15, 32.15],
    [{ u: [7.4, 8.6], v: [21.4, 22.6] }],
  );
  for (const [a, b] of [
    [
      [-0.3, 8.75, 12.15],
      [0.1, 9.2, 32.15],
    ],
    [
      [15.9, 8.75, 12.15],
      [16.15, 9.2, 32.15],
    ],
    [
      [0.1, 8.75, 12.15],
      [15.9, 9.2, 12.4],
    ],
    [
      [0.1, 8.75, 31.9],
      [15.9, 9.2, 32.15],
    ],
  ] as [P3, P3][])
    p.box(MAT.concrete, a, b, { tint: 0x8c8880, round: 0.03 });
  // Round about: the front of the building, lower roofs, and the ground.
  p.wall(MAT.plaster, "x", [-0.3, -0.15], [-0.3, 32.3], [0.6, 8.75], [], { tint: 0xb8b4a4 });
  p.box(MAT.tar, [0, 7.2, -0.3], [42.3, 7.35, 12.1], {});
  p.box(MAT.tar, [16.4, 7.2, 12.1], [42.3, 7.35, 20.3], {});
  p.box(MAT.concrete, [-0.3, 0.6, 32.3], [60, 0.7, 52], { tint: 0x707068 });
  p.box(MAT.concrete, [16.4, 0.6, 20.4], [60, 0.7, 32.3], { tint: 0x707068 });
  // Water tower.
  for (const x of [11.6, 13.4])
    for (const z of [14.6, 16.4]) p.post(MAT.wood, [x, 8.75, z], 0.08, 1.7, { tint: 0x6a5038 });
  p.post(MAT.wood, [12.5, 10.45, 15.5], 1.35, 2.1, { tint: 0x8a6848, round: 0.05 });
  p.prop("tower", [12.5, 8.75, 15.5], [2.8, 5, 2.8]);
  for (const [x, z] of [
    [4.2, 16],
    [6.4, 16.2],
    [12, 27],
  ]) {
    p.box(MAT.paint, [x - 0.7, 8.75, z - 0.6], [x + 0.7, 9.75, z + 0.6], {
      tint: 0x9aa4a4,
      round: 0.04,
    });
    p.prop("cooler", [x, 8.75, z], [1.4, 1, 1.2]);
  }
  // The big fish on the roof edge.
  for (const z of [15.4, 18, 20.6])
    p.box(MAT.steel, [-0.06, 9.2, z - 0.05], [0.06, 12.4, z + 0.05], { tint: 0x707880 });
  p.box(MAT.paint, [-0.05, 10, 14.8], [0.09, 12.1, 21.2], { tint: 0x2f8fa8, round: 0.05 });
  p.prop("fish-sign", [0, 9.2, 18], [0.4, 3.3, 7]);
  // Two working lamps, so there's something to see by up here.
  for (const [x, z] of [
    [3.4, 30.2],
    [9.6, 19],
  ]) {
    p.post(MAT.paint, [x, 8.75, z], 0.05, 2.6, { tint: 0x2f3a3c });
    p.prop("roof-lamp", [x, 8.75, z], [0.7, 2.8, 0.4]);
    p.lamp([x - 0.42, 11.2, z], 0xffc88a, 70, [0.3, 0.3]);
  }
  // The winch over the sea gate.
  p.box(MAT.paint, [1, 8.75, 26.4], [2.2, 9.7, 28.4], { tint: 0xa8562c, round: 0.05 });
  p.prop("winch", [1.6, 8.75, 27.4], [1.2, 1, 2]);
  p.fix("winch-a", "hold", "crank", [1.6, 9.3, 26.32], [0, 0, -1], 4, "Hold the crank round");
  p.fix("winch-b", "hold", "crank", [1.6, 9.3, 28.48], [0, 0, 1], 4, "Hold the crank round", {
    with: ["winch-a"],
  });
  // The quay.
  p.box(MAT.concrete, [-12, -6, 6], [-0.3, 0.6, 23.4], { round: 0.05, tint: 0x9a968c });
  p.box(MAT.concrete, [-12, -6, 29.6], [-0.3, 0.6, 38], { round: 0.05, tint: 0x9a968c });
  p.box(MAT.concrete, [-12, 0.1, 23.4], [-0.15, 0.6, 29.6], { round: 0.03, tint: 0x9a968c });
  p.box(MAT.concrete, [-12, -4.4, 23.4], [-0.15, -4, 29.6], {});
  p.box(MAT.sand, [-46, -6.4, -8], [-11.9, -6, 52]);
  p.water("channel", [-12, -4, 23.4], [-0.02, -0.4, 29.6]);
  p.water("sea", [-46, -6.4, -8], [-12, -0.4, 52], true);
  // Lamp posts with long arms.
  for (const z of [12, 18.4, 25, 32]) {
    p.post(MAT.paint, [-3.2, 0.6, z], 0.07, 4.4, { tint: 0x2f3a3c });
    p.box(MAT.paint, [-4.7, 4.9, z - 0.05], [-3.13, 5, z + 0.05], { tint: 0x2f3a3c });
    p.prop("quay-lamp", [-3.2, 0.6, z], [1.7, 4.6, 0.3]);
    p.hook([-4.5, 4.84, z]);
    p.lamp([-4.5, 4.8, z], 0xffb765, 34, [0.3, 0.3]);
  }
  // Strings of bulbs from the roof to the crane.
  for (const [a, b, n] of [
    [[0, 9.3, 23.6], [-10.5, 7, 21.6], 6],
    [[-4.5, 5.2, 25], [-10.5, 7, 21.6], 4],
  ] as [P3, P3, number][])
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      p.hook([
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * 0.7,
        a[2] + (b[2] - a[2]) * t,
      ]);
    }
  // Crane, out over the water.
  p.box(MAT.paint, [-10.9, 0.6, 21.2], [-10.1, 7.2, 22], { tint: 0xd8a02c, round: 0.04 });
  p.box(MAT.paint, [-18.5, 7.2, 21.4], [-9, 7.6, 21.8], { tint: 0xd8a02c, round: 0.04 });
  p.prop("crane", [-10.5, 0.6, 21.6], [9.5, 7.6, 1]);
  p.hook([-13, 7.15, 21.6], [-15.5, 7.15, 21.6], [-18, 7.15, 21.6]);
  // Crates, barrels, a van, a boat.
  for (const [x, z, s] of [
    [-7, 30.8, 1],
    [-7.9, 31.4, 0.8],
    [-7.2, 30.9, 0.7],
    [-9.6, 15, 0.9],
    [-9.2, 16, 0.8],
  ]) {
    const y = x === -7.2 ? 1.6 : 0.6;
    p.box(MAT.wood, [x - s / 2, y, z - s / 2], [x + s / 2, y + s, z + s / 2], { round: 0.02 });
    p.prop("crate", [x, y, z], [s, s, s], x);
  }
  p.box(MAT.paint, [-6.2, 0.95, 8], [-4.2, 2.9, 12.4], { tint: 0xc8d0cc, round: 0.15 });
  p.prop("van", [-5.2, 0.6, 10.2], [2, 2.4, 4.6]);
  p.double("sign-quay", "sign", [-8.2, 0.6, 24.6]);
  p.prop("sign", [-7.9, 0.6, 24.2], [0.3, 0.62, 0.3], 0.8);
  p.box(MAT.plastic, [-8.05, 0.6, 24.08], [-7.75, 1.2, 24.32], { tint: 0xf2c21c, round: 0.05 });
  p.box(MAT.wood, [-15.4, -1, 11], [-13.2, 0.3, 17], { tint: 0x6a7f8a, round: 0.3 });
  p.prop("boat", [-14.3, -1, 14], [2.2, 1.6, 6]);
  p.double("pot-roof", "pot", [9.6, 8.75, 24.2]);
  p.walk(
    "quay",
    [
      [-1.8, 14, 1.5, -1.57],
      [-1.9, 28.6, 2, -1.57],
      [-6, 28.8, 1.5],
      [-10.6, 27.4, 3, -1.57],
      [-7.4, 18.4, 1.2],
      [-2, 18.8, 0.6],
    ],
    0.6,
  );
  p.walk("bus-stop", [[-2.2, 34.2, 999, -1.57]], 0.6);
  p.lamp([-10, 22, 14], 0x7f98c8, 700, [14, 14], [0.3, -1, 0.2]);
  p.lamp([0.6, 11, 18], 0x40d8e8, 26, [5, 1.6], [-1, -0.2, 0]);
  p.lamp([8, 8.6, 22], 0x4aa8e8, 16, [1, 1], [0, 1, 0]);
  p.coin([12.5, 12.65, 15.5], [-18.2, 7.65, 21.6], [-14.3, 0.35, 12]);
  p.spot(
    [15.4, 8.8, 31.4],
    [0.6, 8.8, 13],
    [12.5, 8.8, 15.5],
    [-11.4, 0.65, 7],
    [-11.4, 0.65, 36],
    [-7.5, 1.45, 31.9],
    [-5.2, 2.95, 9],
  );
}

let built: Building | null = null;
export function building(): Building {
  if (built) return built;
  const p = new Plan();
  hall(p);
  kitchen(p);
  vents(p);
  penguins(p);
  shop(p);
  plant(p);
  tank(p);
  roof(p);
  // Out of doors is everywhere else.
  p.rooms.push({ area: "roof", lo: { x: -60, y: -9, z: -20 }, hi: { x: 60, y: 60, z: 60 } });
  built = p;
  return p;
}
