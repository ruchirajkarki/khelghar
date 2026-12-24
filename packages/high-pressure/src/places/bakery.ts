import { Build } from "../build";
import { house, street, windows } from "./town";

/** The first call: a bakery on Crumb Street. Teaches by the order things are in. */
export function bakery() {
  const b = new Build("bakery", "Crumb & Daughter", "The bakery on Crumb Street", {
    sky: "dusk",
    lo: [-22, 0, -20],
    hi: [27, 22, 17],
    wind: [1.2, 0],
    start: [-9, 0.3, 6.5],
    yaw: -Math.PI / 2,
    par: 130,
    keep: 0.6,
    pace: 0.75,
  });
  street(b, -24, 30, 0, 12);
  b.box("cobble", [-24, -0.6, -22], [30, 0, -1], { tint: "#8f8a80" });
  // Across the road, behind you.
  house(b, -24, 13, -13, 20, 2, { tint: "#c9b28b", roof: "x" });
  house(b, -12.6, 13, -3, 20, 3, { mat: "brick", roof: "z", roofTint: "#5c6470" });
  house(b, -2.6, 13, 8, 20, 2, { tint: "#b7c0b0", roof: "x", roofTint: "#5c6470" });
  house(b, 8.4, 13, 18, 20, 3, { tint: "#d8c6a4", roof: "z" });
  house(b, 18.4, 13, 30, 20, 2, { mat: "brick", tint: "#d8c0b0", roof: "x" });
  // Next door on both sides.
  house(b, -12, -11, -1.6, -0.4, 2, { mat: "brick", roof: "flat", tint: "#e0cdbd" });
  house(b, -24, -11, -12.6, -0.4, 3, { tint: "#c8a98c", roof: "x" });
  house(b, 15.8, -11, 27, -0.4, 2, { tint: "#aebcc4", roof: "x", roofTint: "#5c6470" });
  // The yard at the back is shut in.
  b.wall("brick", [-24, -19], [30, -19], 0, 4.5);

  // --- The bakery: x 0 to 14, z -12 to 0.4
  const wall = "#e7d3a8";
  b.floor("tiles", [0, -12], [14, -0.2], 0.12, undefined, { thick: 0.5, tint: "#cfc6b4" });
  b.shell(
    "plaster",
    [0, -12],
    [14, 0],
    0.12,
    4.1,
    {
      s: [
        { at: 3.2, wide: 3.4, low: 0.7, tall: 2.3 },
        { at: 7, wide: 1.5, low: 0, tall: 2.7, fill: "door" },
        { at: 10.8, wide: 3.4, low: 0.7, tall: 2.3 },
      ],
      n: [
        { at: 4, wide: 1.5, low: 0, tall: 2.7, fill: "door" },
        { at: 10, wide: 1.6, low: 0.9, tall: 1.9 },
      ],
      e: [{ at: 8, wide: 1.6, low: 0.9, tall: 1.9 }],
    },
    { tint: wall },
  );
  // Shop in front, bakehouse behind.
  b.wall(
    "plaster",
    [0.3, -5.6],
    [13.7, -5.6],
    0.12,
    4.1,
    [{ at: 8.6, wide: 1.7, low: 0, tall: 2.7, fill: "door", door: { open: true } }],
    { tint: "#d9cfb8", thick: 0.24 },
  );
  b.room("shop", [0.2, 0, -5.6], [13.8, 4.2, -0.2], 0.2);
  b.room("bakehouse", [0.2, 0, -11.9], [13.8, 4.2, -5.6], 0.12);
  b.put("counter", 4.6, 0.12, -2.8, 0).put("counter", 10.6, 0.12, -2.8, 0);
  b.put("rack", 3.3, 0.12, -5.1, 0)
    .put("rack", 5.4, 0.12, -5.1, 0)
    .put("rack", 12.4, 0.12, -5.1, 0);
  b.put("oven", 11.6, 0.12, -10.5, 0);
  b.put("table", 6.4, 0.12, -9, 1)
    .put("sacks", 2.6, 0.12, -10.9, 0)
    .put("sacks", 1.2, 0.12, -9.4, 1);
  b.put("crate", 8.6, 0.12, -11.1).put("barrel", 13.1, 0.12, -7.2);
  // Stairs along the west wall, from the shop up.
  b.stairs("planks", [1.2, 0.12, -1.2], [1.2, 4.35, -8.2], 1.5, { fuel: "wood", tint: "#a7825b" });

  // --- Upstairs
  b.floor(
    "planks",
    [0.3, -11.7],
    [13.7, -0.3],
    4.35,
    [
      [0.35, -8.4],
      [2.1, -2.6],
    ],
    { fuel: "wood", burns: "Y" },
  );
  b.shell(
    "plaster",
    [0, -12],
    [14, 0],
    4.22,
    3.6,
    {
      s: windows(0, 14, 4),
      n: windows(0, 14, 3),
      w: [{ at: 8.5, wide: 1.5, low: 0.8, tall: 2 }],
      e: windows(1, 11, 2),
    },
    { tint: wall },
  );
  b.wall(
    "plaster",
    [7.4, -11.7],
    [7.4, -0.3],
    4.35,
    3.4,
    [{ at: 5, wide: 1.6, low: 0, tall: 2.6, fill: "door", door: { open: true } }],
    { tint: "#cfd6cf", thick: 0.2 },
  );
  b.room("bedroom", [0.2, 4.35, -11.9], [7.4, 8, -0.1], 0.2);
  b.room("loft", [7.4, 4.35, -11.9], [13.8, 8, -0.1], 0.12);
  b.put("bed", 5.2, 4.35, -10.2, 0)
    .put("wardrobe", 3.4, 4.35, -11.2, 0)
    .put("armchair", 5.8, 4.35, -2.2, 2);
  b.put("sacks", 12.4, 4.35, -10.6, 0)
    .put("sacks", 10.6, 4.35, -10.8, 0)
    .put("sacks", 12.7, 4.35, -8.8, 1);
  b.put("crate", 9, 4.35, -11).put("shelf", 13.2, 4.35, -4, 3);
  b.put("drape", 5.25, 4.9, -0.42, 2).put("drape", 8.75, 4.9, -0.42, 2);

  // --- Roof
  b.gable("slate", [0, -12], [14, 0], 7.82, 3.4, "x", { fuel: "wood", tint: "#8d5a44" });
  b.gableEnd("plaster", [0.15, -12], [0.15, 0], 7.82, 3.4, { tint: wall });
  b.gableEnd("plaster", [13.85, -12], [13.85, 0], 7.82, 3.4, { tint: wall });
  b.put("chimney", 11.6, 9.6, -8.4, 0);
  b.box("planks", [0.3, 7.75, -11.7], [13.7, 7.82, -0.3], { tint: "#b89a72" });

  // --- Outside
  b.put("cart", 0.6, 0.12, 2.6, 1)
    .put("crate", 2.3, 0.12, 1)
    .put("crate", 2.1, 1.22, 1.05, 0, { turn: 0.4, scale: 0.8 });
  b.put("barrel", -3.4, 0.12, 0.9).put("tub", 5.2, 0.12, 0.8).put("tub", 8.8, 0.12, 0.8);
  b.put("awning", 3.2, 3.15, 0.55, 0, { tint: "#b4443a" }).put("awning", 10.8, 3.15, 0.55, 0, {
    tint: "#b4443a",
  });
  b.box("canvas", [1.4, 3.02, 0.02], [5, 3.12, 1.3], { unseen: true, fuel: "cloth", burns: "Y" });
  b.box("canvas", [9, 3.02, 0.02], [12.6, 3.12, 1.3], { unseen: true, fuel: "cloth", burns: "Y" });
  b.put("sign", 7, 3.6, 0.1, 0, { tint: "bakery" });
  b.put("bench", 13, 0.12, 11.1, 2)
    .put("lamp", -5, 0.12, 1.2)
    .put("lamp", 14.9, 0.12, 1.2)
    .put("lamp", 4, 0.12, 11.2);
  b.lamp(-5, 4.3, 1.2).lamp(14.9, 4.3, 1.2).lamp(4, 4.3, 11.2);
  b.put("engine", -18.6, 0, 9.4, 1);
  b.put("tree", 22, 0.1, 11).put("tree", -19, 0.1, 11);
  b.put("barrel", 6.8, 0.1, -14).put("crate", 8, 0.1, -14.4).put("cart", 12, 0.1, -15, 1);
  b.hydrant(-6.5, 0.12, 1.1, 46).hydrant(15, 0.12, 2, 46);
  b.track([-10, 0, 5.2], [20, 0, 5.2]);

  b.fire(0.6, 1.4, 2.6, 1.5).fire(2.2, 1.2, 1, 1.1);
  b.fire(11.6, 1.2, -8.8, 1.8).fire(12.6, 1, -5, 1.4).fire(9, 5, -11, 1.6);

  const p = b.place;
  p.folk.push(
    {
      kind: "cat",
      at: { x: 10.8, y: 3.15, z: 0.6 },
      name: "Biscuit",
      calls: ["Mrrow."],
      perches: [
        { x: 10.8, y: 3.15, z: 0.6 },
        { x: 3.2, y: 3.15, z: 0.6 },
      ],
    },
    {
      kind: "granny",
      at: { x: 4.6, y: 4.35, z: -4 },
      name: "Old Mrs Crumb",
      calls: ["Is that the fire brigade? You're very small.", "I have my slippers on, dear."],
    },
    {
      kind: "baker",
      at: { x: 4.4, y: 0.12, z: -8.2 },
      name: "Mr Crumb",
      calls: ["Not without my loaves!", "The sourdough is forty years old!"],
      wants: "bread",
    },
    {
      kind: "tortoise",
      at: { x: 13, y: 0.1, z: -16.8 },
      name: "Mr Bunting",
      calls: ["..."],
      secret: true,
    },
  );
  p.loose.push(
    { model: "basket", name: "bread", at: { x: 12.4, y: 5, z: -2 }, r: 0.35, heavy: 1.6 },
    ...[4, 4.7, 5.3, 10, 10.6, 11.3].map((x, i) => ({
      model: "loaf",
      at: { x, y: 1.4, z: -2.8 },
      r: 0.17,
      heavy: 0.5,
      yaw: i,
    })),
    { model: "bucket", at: { x: -2, y: 0.4, z: 2.4 }, r: 0.22, heavy: 0.8 },
  );
  p.glimpses.push({
    path: [
      { x: 11.6, y: 0.9, z: -9.2 },
      { x: 9.4, y: 0.3, z: -11.2 },
      { x: 4, y: 0.3, z: -11.6 },
      { x: 4, y: 0.3, z: -16 },
    ],
    near: 5.5,
    line: "Something small just ran out of the oven. Did you see that?",
  });
  p.lines.push(
    { on: "start", who: "Station", text: "Bakery on Crumb Street. That cart first!" },
    {
      on: "saved",
      n: 1,
      who: "Station",
      text: "One out. Bring them to the blanket, or throw them. It holds.",
    },
    { on: "fires", who: "Station", text: "No flames left. Check for embers and stragglers." },
    {
      on: "end",
      who: "Mr Crumb",
      text: "Forty years old, that sourdough. It's never risen this fast.",
    },
  );
  b.wave(2, 75, "It's got into the roof! Up you go.", [
    [4, 9.4, -4, 1.7],
    [9.6, 10, -5, 1.6],
  ]);
  return b.done();
}
