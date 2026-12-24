import { Build } from "../build";
import { house, street, windows } from "./town";

/** The toy factory: belts, paint, a loft that can't hold much water, twins. */
export function toys() {
  const b = new Build("toys", "Puddingstone Toys", "The toy factory by the canal", {
    sky: "day",
    lo: [-20, 0, -26],
    hi: [40, 22, 16],
    wind: [0, 1],
    start: [-9, 0.3, 5],
    yaw: -Math.PI / 2,
    par: 170,
    keep: 0.5,
    pace: 0.7,
  });
  street(b, -24, 44, 0, 12);
  b.box("cobble", [-24, -0.6, -30], [44, 0, -1], { tint: "#a39a8c" });
  house(b, -24, 13, -11, 20, 3, { mat: "brick", roof: "flat" });
  house(b, -10.4, 13, 2, 20, 2, { tint: "#c9b28b", roof: "x" });
  house(b, 2.6, 13, 14, 20, 2, { mat: "brick", roof: "x", roofTint: "#5c6470" });
  house(b, 14.6, 13, 28, 20, 3, { tint: "#b9c4c4", roof: "z" });
  house(b, 28.6, 13, 44, 20, 2, { tint: "#d9c39d", roof: "x" });
  b.wall("brick", [-24, -25], [44, -25], 0, 5);
  house(b, -24, -24, -13.5, -4, 2, { mat: "brick", roof: "flat", tint: "#d8c0b0" });

  // --- The hall: x 0 to 30, z -20 to 0, 9 m high
  b.floor("concrete", [0, -20], [30, -0.2], 0.1, undefined, { thick: 0.5, tint: "#b9b4aa" });
  b.shell("brick", [0, -20], [30, 0], 0.1, 8.6, {
    s: [
      { at: 4, wide: 3.6, low: 0, tall: 3.6, fill: "open" },
      { at: 10.5, wide: 3, low: 1.4, tall: 5 },
      { at: 15.5, wide: 3, low: 1.4, tall: 5 },
      { at: 20.5, wide: 3, low: 1.4, tall: 5 },
      { at: 26, wide: 2.6, low: 0, tall: 3, fill: "door" },
    ],
    w: [
      { at: 5, wide: 2.6, low: 4.6, tall: 2.6 },
      { at: 13, wide: 2.6, low: 4.6, tall: 2.6 },
    ],
    e: [
      { at: 6, wide: 2.6, low: 1.4, tall: 3 },
      { at: 14, wide: 2.6, low: 4.8, tall: 2.4 },
    ],
    n: windows(3, 27, 4, 5, 2.4, 2.4),
  });
  b.room("hall", [0.3, 0, -19.8], [29.8, 9, -0.2], 0.55);
  // Belts: two long ones going opposite ways.
  const belt = (x0: number, x1: number, z: number, v: number, name: string) => {
    b.box("leather", [x0, 0.75, z - 0.6], [x1, 0.95, z + 0.6], {
      tint: "#3d3a38",
      belt: [v, 0, 0],
      name,
    });
    for (let x = x0 + 0.5; x < x1; x += 2.4)
      b.box("steel", [x - 0.1, 0.1, z - 0.5], [x + 0.1, 0.75, z + 0.5], { tint: "#5f6d68" });
  };
  belt(7, 21, -4.6, 2.2, "belt1");
  belt(7, 21, -8.4, -2.2, "belt2");
  b.put("press", 22.6, 0.1, -6.5, 3).put("press", 5.2, 0.1, -8.2, 1);
  for (const [x, z, i] of [
    [9, -4.6, 0],
    [13, -4.6, 1],
    [17, -4.6, 2],
    [11, -8.4, 3],
    [15.5, -8.4, 4],
  ] as const)
    b.put("toybox", x, 0.95, z, i % 2, { scale: 0.75 });
  // Giant bear, for the window.
  b.put("teddy", 25.6, 0.1, -11.5, 0)
    .put("block", 28, 0.1, -9, 0, { turn: 0.3 })
    .put("block", 27.6, 0.1, -13.6, 0, { turn: -0.2 });
  b.put("block", 27.9, 1.5, -9.1, 0, { turn: -0.4, scale: 0.8 });
  b.put("horse", 23.4, 0.1, -13.6, 1).put("horse", 23.2, 0.1, -15.8, 1);
  // Paint shop: a deck in the north west corner.
  b.floor("steel", [0.3, -19.7], [9, -13], 3.4, undefined, { thick: 0.2, tint: "#56635f" });
  for (const [x, z] of [
    [8.8, -13.2],
    [8.8, -19],
    [4.4, -13.2],
    [0.6, -13.2],
  ] as const)
    b.box("steel", [x - 0.12, 0.1, z - 0.12], [x + 0.12, 3.2, z + 0.12], { tint: "#56635f" });
  b.stairs("steel", [12.6, 0.1, -17.6], [9, 3.4, -17.6], 1.4, { tint: "#6b7672" });
  b.put("vat", 2, 3.4, -18.2, 0, { tint: "#c4433c" })
    .put("vat", 4.4, 3.4, -18.2, 0, { tint: "#d9a52c" })
    .put("vat", 6.8, 3.4, -18.2, 0, { tint: "#2f7f77" });
  b.box("paper", [1, 3.4, -16.9], [7.6, 3.44, -14.6], {
    fuel: "paint",
    burns: "Y",
    tint: "#8d4f7c",
  });
  b.put("shelf", 0.75, 3.4, -15, 1);
  // Under the deck: packing.
  b.put("toybox", 2, 0.1, -15, 0)
    .put("toybox", 3.6, 0.1, -15.6, 1)
    .put("toybox", 2.2, 1, -15.1, 1, { scale: 0.8 })
    .put("crate", 6, 0.1, -17)
    .put("crate", 6.2, 1.2, -17, 0, { turn: 0.3, scale: 0.8 });
  // Loft along the back: old stock, and not much of a floor.
  b.floor("planks", [13, -19.7], [21, -13.5], 4.6, undefined, {
    fuel: "wood",
    name: "loft",
    burns: "Y",
    thick: 0.2,
  });
  b.floor("planks", [21, -19.7], [29.7, -13.5], 4.6, undefined, {
    fuel: "wood",
    burns: "Y",
    thick: 0.2,
  });
  for (const x of [13.2, 17, 21, 25, 29.4])
    b.box("crate", [x - 0.13, 0.1, -13.8], [x + 0.13, 4.4, -13.54], { fuel: "wood" });
  b.stairs("planks", [12.4, 0.1, -12.6], [20, 4.6, -12.6], 1.4, { fuel: "wood", tint: "#9c7b55" });
  b.floor("planks", [20, -13.5], [22, -11.9], 4.6, undefined, {
    fuel: "wood",
    burns: "Y",
    thick: 0.2,
  });
  b.put("toybox", 14.4, 4.6, -18.6, 0)
    .put("toybox", 16.4, 4.6, -18.7, 1)
    .put("shelf", 18.6, 4.6, -19.3, 0);
  b.put("block", 22.6, 4.6, -18.6, 0, { turn: 0.2 })
    .put("block", 24.3, 4.6, -18.8, 0, { turn: -0.3 })
    .put("horse", 26.4, 4.6, -18, 3);
  b.put("trunk", 28.6, 4.6, -15, 3).put("toybox", 27, 4.6, -15.4, 1);

  // --- Roof: two slopes with a flat walk, skylights to fly through
  b.box("tin", [-0.4, 8.7, -20.4], [30.4, 8.95, -14.6], { tint: "#7d8a86" });
  b.box("tin", [-0.4, 8.7, -10.4], [30.4, 8.95, 0.4], { tint: "#7d8a86" });
  for (const [x0, x1] of [
    [-0.4, 4],
    [8, 12],
    [16, 20],
    [24, 30.4],
  ] as const)
    b.box("tin", [x0, 8.7, -14.6], [x1, 8.95, -10.4], { tint: "#7d8a86" });
  for (const x of [6, 14, 22])
    b.box("tiles", [x - 2, 8.75, -14.6], [x + 2, 8.82, -10.4], { glass: true, unseen: true });
  b.put("watertank", 27, 8.95, -17).put("chimney", 3, 8.95, -4);
  b.place.tanks.push({
    at: { x: 27, y: 10.6, z: -17 },
    lo: { x: 20, y: -1, z: -21 },
    hi: { x: 31, y: 9.5, z: -8 },
    hint: "Water tank",
  });
  // The big tap for the sprinklers, on a gantry over the belts.
  b.box("steel", [9, 5.6, -7.2], [22, 5.75, -5.8], { tint: "#56635f" });
  b.box("steel", [15.9, 5.75, -7.1], [16.1, 8.7, -6.9], { tint: "#56635f" });
  b.place.wheels.push({
    at: { x: 16, y: 6.8, z: -6.6 },
    yaw: 0,
    job: { do: "sprinkler", lo: { x: 6, y: 0, z: -11 }, hi: { x: 24, y: 2.6, z: -2 } },
    hint: "Sprinklers",
  });

  // --- Yard
  b.put("cart", -3.4, 0.1, -3, 0)
    .put("crate", -2, 0.1, -7)
    .put("crate", -3.3, 0.1, -7.2, 0, { turn: 0.2 })
    .put("crate", -2.6, 1.2, -7.1, 0, { turn: -0.3, scale: 0.85 });
  b.put("barrel", -5.4, 0.1, -10).put("barrel", -6.3, 0.1, -10.4).put("engine", -18, 0, 9.4, 1);
  b.put("lamp", -4, 0.12, 1.2)
    .put("lamp", 13, 0.12, 1.2)
    .put("lamp", 31.6, 0.12, 1.2)
    .put("tree", 36, 0.1, -6)
    .put("tree", 34.5, 0.1, -16);
  b.lamp(-4, 4.3, 1.2)
    .lamp(13, 4.3, 1.2)
    .lamp(31.6, 4.3, 1.2)
    .lamp(15, 7.6, -5, "#ffe0a8", 1.4)
    .lamp(20, 3.6, -17, "#ffd9a0", 0.7)
    .lamp(4, 6.4, -16, "#ffe0a8", 0.8);
  b.put("sign", 14, 7.4, 0.12, 0, { tint: "toys", scale: 1.6 });
  b.hydrant(-5.6, 0.12, 1.2, 50).hydrant(31.5, 0.12, 2.3, 48).hydrant(14.6, 0.1, -10.6, 34);
  b.track([-12, 0, 5.2], [36, 0, 5.2]);

  b.fire(9, 1.6, -4.6, 1.3)
    .fire(2.2, 3.6, -16, 2)
    .fire(25.6, 1.6, -10.4, 1.5)
    .fire(3, 0.7, -15.2, 1.4)
    .fire(-2.6, 1, -7, 1.3);

  const p = b.place;
  p.weak.push({ solid: "loft", holds: 210 });
  p.folk.push(
    {
      kind: "twin",
      at: { x: 15.4, y: 4.6, z: -17.4 },
      name: "Dot",
      calls: ["Hee hee.", "You'll never find me!"],
    },
    {
      kind: "twin",
      at: { x: 28.6, y: 4.6, z: -17.6 },
      name: "Dash",
      calls: ["Shh!", "Is Dot out? Then I win."],
    },
    {
      kind: "granny",
      at: { x: 20.4, y: 0.1, z: -2 },
      name: "Miss Puddingstone",
      calls: ["Mind the bear, he's an heirloom.", "Do hurry up. And wipe your boots."],
    },
    {
      kind: "cat",
      at: { x: 19, y: 5.75, z: -6.5 },
      name: "Bobbin",
      calls: ["Meow!"],
      perches: [
        { x: 19, y: 5.75, z: -6.5 },
        { x: 10, y: 5.75, z: -6.5 },
      ],
    },
    {
      kind: "tortoise",
      at: { x: 1.4, y: 8.95, z: -18.6 },
      name: "Mr Bunting",
      calls: ["..."],
      secret: true,
    },
  );
  p.loose.push(
    ...[8, 11.5, 14, 18.5, 20].map((x, i) => ({
      model: i % 2 ? "ball" : "blockling",
      at: { x, y: 1.4, z: i % 2 ? -4.6 : -8.4 },
      r: i % 2 ? 0.24 : 0.2,
      heavy: 0.5,
      yaw: i,
    })),
    ...[24, 25.4, 27].map((x, i) => ({
      model: "ball",
      at: { x, y: 0.5, z: -7 - i },
      r: 0.3 + i * 0.08,
      heavy: 0.6,
      tint: ["#c4433c", "#d9a52c", "#2f7f77"][i],
    })),
    { model: "bucket", at: { x: 8, y: 3.8, z: -16 }, r: 0.22, heavy: 0.8 },
  );
  p.glimpses.push({
    path: [
      { x: 4.4, y: 3.5, z: -16 },
      { x: 8.4, y: 3.5, z: -15.4 },
      { x: 8.8, y: 3.5, z: -13.4 },
      { x: 5, y: 0.2, z: -10 },
      { x: -2, y: 0.2, z: -12 },
    ],
    near: 7,
    line: "There it is again. Little feet. Red-hot little feet.",
  });
  p.lines.push(
    {
      on: "start",
      who: "Station",
      text: "Toy factory. Two children playing hide and seek, and they're good at it.",
    },
    {
      on: "near",
      at: { x: 16, y: 6.8, z: -6.6 },
      r: 9,
      who: "Station",
      text: "That red wheel is the sprinklers. Play your jet on it.",
    },
    {
      on: "saved",
      n: 2,
      who: "Station",
      text: "Easy on that loft. Water's heavy, and the boards are old.",
    },
    {
      on: "end",
      who: "Miss Puddingstone",
      text: "The bear is a little singed. It rather suits him.",
    },
  );
  b.wave(2, 80, "The packing room's caught. And the bear. Not the bear!", [
    [25.6, 1.4, -10.4, 1.7],
    [2, 1.2, -15, 1.5],
    [23, 5, -18.6, 1.5],
  ]);
  b.wave(
    3,
    135,
    "The old paint shop is going up. Mind the colours.",
    [[4.4, 4.4, -18, 3.2]],
    [4.4, 4.8, -17.6],
  );
  return b.done();
}
