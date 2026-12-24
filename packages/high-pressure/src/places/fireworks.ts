import { Build } from "../build";
import { house, street, windows } from "./town";

/** Bang & Sons: everything in the place is on a fuse. */
export function fireworks() {
  const b = new Build("fireworks", "Bang & Sons", "The fireworks shop, the night before the fair", {
    sky: "night",
    lo: [-16, 0, -28],
    hi: [44, 26, 16],
    wind: [0.8, 0],
    start: [-7, 0.3, 6.5],
    yaw: -Math.PI / 2,
    par: 175,
    keep: 0.55,
    pace: 1.05,
  });
  street(b, -20, 48, 0, 12);
  b.box("cobble", [-20, -0.6, -32], [48, 0, -1], { tint: "#8d877c" });
  house(b, -20, 13, -6, 20, 2, { tint: "#a99c88", roof: "x" });
  house(b, -5.4, 13, 9, 20, 3, { mat: "brick", roof: "x", roofTint: "#5c6470" });
  house(b, 9.6, 13, 22, 20, 2, { tint: "#b9b19a", roof: "z" });
  house(b, 22.6, 13, 48, 20, 3, { tint: "#a2aeb4", roof: "x" });
  house(b, -20, -14, -1.6, -0.4, 2, { mat: "brick", roof: "flat" });
  b.wall("brick", [-20, -27], [48, -27], 0, 5);
  b.wall("brick", [41, -26.6], [41, -0.4], 0, 5);

  // --- Shop: x 0 to 14, z -13 to 0, a flat roof hung with lanterns
  const wall = "#c8553d";
  b.floor("checker", [0, -13], [14, -0.2], 0.12, undefined, { thick: 0.5 });
  b.shell(
    "plaster",
    [0, -13],
    [14, 0],
    0.12,
    4.1,
    {
      s: [
        { at: 3.4, wide: 3.4, low: 0.7, tall: 2.4 },
        { at: 7.4, wide: 1.6, low: 0, tall: 2.8, fill: "door", door: { open: true } },
        { at: 11.2, wide: 3.2, low: 0.7, tall: 2.4 },
      ],
      e: [{ at: 7, wide: 2.2, low: 0, tall: 2.9, fill: "door" }],
      n: windows(1, 13, 3),
    },
    { tint: wall },
  );
  b.floor(
    "planks",
    [0.3, -12.7],
    [13.7, -0.3],
    4.35,
    [
      [9.6, -11.8],
      [13.2, -9.8],
    ],
    { fuel: "wood", burns: "Y" },
  );
  b.stairs("planks", [4.6, 0.12, -10.8], [9.7, 4.35, -10.8], 1.5, {
    fuel: "wood",
    tint: "#a7825b",
  });
  b.shell(
    "plaster",
    [0, -13],
    [14, 0],
    4.22,
    3.8,
    {
      s: windows(0, 14, 4),
      e: [{ at: 7, wide: 1.8, low: 0.1, tall: 2.6, fill: "door", door: { open: true } }],
      n: windows(1, 13, 3),
      w: [{ at: 6, wide: 1.5, low: 0.8, tall: 2 }],
    },
    { tint: wall },
  );
  b.room("shop", [0.2, 0, -12.8], [13.8, 4.2, -0.2], 0.3).room(
    "workroom",
    [0.2, 4.35, -12.8],
    [13.8, 8, -0.2],
    0.3,
  );
  b.put("counter", 5, 0.12, -3.4, 0)
    .put("rockets", 1.2, 0.12, -6, 1)
    .put("rockets", 12.8, 0.12, -4, 3)
    .put("shelf", 3.4, 0.12, -12.4, 0)
    .put("rockets", 1.2, 0.12, -9, 1);
  b.put("table", 4, 4.35, -6, 0)
    .put("table", 8, 4.35, -4, 0)
    .put("rockets", 1.1, 4.35, -9, 1)
    .put("rockets", 6.4, 4.35, -12.3, 0)
    .put("shelf", 0.8, 4.35, -3, 1)
    .put("toybox", 11, 4.35, -2, 0)
    .put("crate", 12.8, 4.35, -6.8);
  b.box("tin", [-0.3, 8, -13.3], [14.3, 8.25, 0.3], { tint: "#59655f" });
  b.box("plaster", [-0.3, 8.25, -0.02], [14.3, 8.8, 0.3], { tint: wall });
  b.put("skylight", 4, 8.25, -8).put("chimney", 12.6, 8.25, -11);
  for (const x of [1.5, 5.2, 8.9, 12.6]) b.put("lantern", x, 7.2, 0.7, 0, { tint: "#e2573b" });
  b.put("bunting", 3.6, 3.5, 0.3)
    .put("bunting", 10.6, 3.5, 0.3)
    .put("sign", 7.4, 3.9, 0.12, 0, { tint: "bang", scale: 1.3 });
  // Balcony over the yard.
  b.floor("planks", [14, -9], [16.6, -3], 4.35, undefined, {
    fuel: "wood",
    burns: "Y",
    thick: 0.2,
  });

  // --- Yard: x 14 to 41, with the big shells laid out for tomorrow
  const shed = (x: number, z: number) => {
    b.put("stall", x, 0.05, z, 0, { tint: "#c4433c" });
  };
  shed(22, -4);
  shed(28, -4);
  shed(34, -4);
  b.box("planks", [18, 0.05, -20], [38, 0.35, -11], { fuel: "wood", burns: "Y", tint: "#8a6a4c" });
  const colours = ["#ff5a3c", "#ffd23c", "#5ad1ff", "#7dff6a", "#ff7ad9", "#ffffff"];
  let i = 0;
  for (const z of [-13, -18])
    for (const x of [20, 24, 28, 32, 36]) {
      b.put("mortar", x, 0.35, z);
      b.place.shells.push({
        at: { x, y: 1.6, z },
        fuse: 7 + (i % 3) * 2,
        power: 1.6,
        colour: colours[i++ % 6],
      });
    }
  for (const [x, z] of [
    [16.6, -22],
    [39, -8],
    [18, -7.6],
  ] as const)
    b.put("rockets", x, 0.05, z, 0);
  b.put("barrel", 16.4, 0.05, -14)
    .put("crate", 39.4, 0.05, -14)
    .put("crate", 39.2, 0.05, -15.4, 0, { turn: 0.3 })
    .put("cart", 30, 0.05, -8, 1);
  // Water tower in the yard: knock the plug out.
  for (const [x, z] of [
    [27, -23],
    [30, -23],
    [27, -25.6],
    [30, -25.6],
  ] as const)
    b.box("steel", [x - 0.12, 0, z - 0.12], [x + 0.12, 7, z + 0.12], { tint: "#59635f" });
  b.box("planks", [26.4, 7, -26.2], [30.6, 7.2, -22.4]);
  b.put("watertank", 28.5, 7.2, -24.3);
  b.place.tanks.push({
    at: { x: 28.5, y: 8.8, z: -24.3 },
    lo: { x: 17, y: -1, z: -26 },
    hi: { x: 40, y: 3, z: -10 },
    hint: "Water tower",
  });
  // Storehouse with a roof to run along.
  b.shell("brick", [31.5, -10], [40.6, -5.6], 0.05, 3.6, {
    n: [{ at: 4.5, wide: 2.2, low: 0, tall: 2.8, fill: "door" }],
    s: [{ at: 4.5, wide: 2.4, low: 0.8, tall: 1.8 }],
  });
  b.box("tin", [31.2, 3.65, -10.3], [40.9, 3.85, -5.3], { tint: "#7d8a86" });
  b.room("store", [31.6, 0, -9.9], [40.4, 3.6, -5.7], 0.2);
  b.put("rockets", 39.6, 0.05, -8, 3)
    .put("toybox", 33, 0.05, -8.8, 1)
    .put("trunk", 38, 0.05, -6.3, 2);

  b.put("engine", -15.6, 0, 9.4, 1)
    .put("lamp", -2.6, 0.12, 1.2)
    .put("lamp", 17, 0.12, 1.2)
    .put("lamp", 30, 0.12, 1.2);
  b.lamp(-2.6, 4.3, 1.2)
    .lamp(17, 4.3, 1.2)
    .lamp(30, 4.3, 1.2)
    .lamp(7, 3.6, -6, "#ffd58e", 1)
    .lamp(7, 7.4, -6, "#ffd58e", 0.8)
    .lamp(7, 7, 1, "#ff8a5c", 0.8)
    .lamp(26, 4, -15, "#ffc987", 0.8);
  b.hydrant(-3.6, 0.12, 2.4, 48).hydrant(15.4, 0.05, -1.8, 42).hydrant(17, 0.05, -24.4, 44);
  b.track([-10, 0, 5.2], [38, 0, 5.2]);
  b.fire(1.4, 1, -6, 1.5).fire(8, 5, -4, 1.5).fire(22, 1.2, -4, 1.6).fire(18.4, 0.5, -11.5, 1.2);

  const p = b.place;
  p.folk.push(
    {
      kind: "builder",
      at: { x: 11.6, y: 4.35, z: -5 },
      name: "Mr Bang",
      calls: ["Don't let it reach the yard!", "Forty years, and never one early."],
    },
    {
      kind: "twin",
      at: { x: 12.8, y: 8.25, z: -2 },
      name: "Young Bang",
      calls: ["Ooh.", "Can we keep one?"],
    },
    {
      kind: "actor",
      at: { x: 36, y: 0.05, z: -7.6 },
      name: "Mrs Bang",
      calls: ["The door's stuck!", "Quick, the big ones are right outside."],
    },
    {
      kind: "granny",
      at: { x: 37.6, y: 0.35, z: -12.4 },
      name: "Nana Bang",
      calls: ["Shh. I'm waiting for the green one."],
    },
    {
      kind: "cat",
      at: { x: 38, y: 3.85, z: -8 },
      name: "Squib",
      calls: ["Mrrp?"],
      perches: [
        { x: 38, y: 3.85, z: -8 },
        { x: 33, y: 3.85, z: -8 },
      ],
    },
    {
      kind: "tortoise",
      at: { x: 28.4, y: 7.2, z: -22.7 },
      name: "Mr Bunting",
      calls: ["..."],
      secret: true,
    },
  );
  p.loose.push(
    ...[20, 26, 33].map((x) => ({ model: "cone", at: { x, y: 0.4, z: -8 }, r: 0.22, heavy: 0.5 })),
    { model: "bucket", at: { x: 9, y: 0.4, z: -2 }, r: 0.22, heavy: 0.8 },
    { model: "hat", at: { x: 5, y: 1.4, z: -3.4 }, r: 0.2, heavy: 0.4 },
  );
  p.glimpses.push({
    path: [
      { x: 28, y: 0.4, z: -15.5 },
      { x: 22, y: 0.4, z: -15.5 },
      { x: 18.6, y: 0.4, z: -21 },
      { x: 17, y: 0.1, z: -26 },
    ],
    near: 11,
    line: "It's eating a rocket. It's... bigger than it was.",
  });
  p.lines.push(
    {
      on: "start",
      who: "Station",
      text: "Fireworks shop. Keep it out of the yard, or the whole town gets the show tonight.",
    },
    {
      on: "near",
      at: { x: 28, y: 1, z: -15 },
      r: 12,
      who: "Station",
      text: "Those are the big shells. When one hisses you've got a few seconds. Wet it or fly.",
    },
    {
      on: "end",
      who: "Mr Bang",
      text: "Best display we've ever done. We'll be bankrupt by Friday.",
    },
  );
  b.wave(2, 60, "It's on the drying boards! Get between it and the shells!", [
    [19, 0.6, -12, 1.5],
    [30, 0.6, -12, 1.5],
    [34, 1.2, -4, 1.5],
  ]);
  b.wave(
    4,
    120,
    "The storehouse, and the balcony. It's coming from both ends.",
    [
      [39.4, 1, -8, 1.5],
      [15.4, 4.5, -6, 1.6],
      [28, 0.6, -19.4, 1.4],
    ],
    [39, 1.4, -8],
  );
  return b.done();
}
