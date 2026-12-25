import { Build } from "../build";
import { house, street, windows } from "./town";

/** The theatre, mid-show: curtains, a chandelier and a man who won't leave his piano. */
export function theatre() {
  const b = new Build("theatre", "The Old Gaiety", "The theatre, in the second act", {
    sky: "night",
    lo: [-16, 0, -36],
    hi: [36, 24, 16],
    start: [3, 0.3, 6],
    yaw: -0.5,
    par: 210,
    keep: 0.6,
    pace: 0.95,
  });
  street(b, -20, 40, 0, 12);
  b.box("cobble", [-20, -0.6, -40], [40, 0, -1], { tint: "#8f8a80" });
  house(b, -20, 13, -7, 20, 3, { tint: "#a99c88", roof: "x" });
  house(b, -6.4, 13, 7, 20, 2, { mat: "brick", roof: "z" });
  house(b, 7.6, 13, 22, 20, 3, { tint: "#bfb299", roof: "x", roofTint: "#5c6470" });
  house(b, 22.6, 13, 40, 20, 2, { tint: "#a9b4b8", roof: "x" });
  house(b, -20, -30, -1.6, -0.4, 3, { mat: "brick", roof: "flat", tint: "#cdb9ab" });
  b.wall("brick", [-20, -34], [40, -34], 0, 5);

  // --- Foyer: x 0 to 20, z -6 to 0
  const cream = "#efe2c4";
  const red = "#a8323e";
  b.floor("marble", [0, -6], [20, -0.2], 0.12, undefined, { thick: 0.5 });
  b.shell(
    "stone",
    [0, -30],
    [20, 0],
    0.12,
    12,
    {
      s: [
        { at: 5, wide: 1.9, low: 0, tall: 3, fill: "door" },
        { at: 10, wide: 2.4, low: 0, tall: 3, fill: "door", door: { open: true } },
        { at: 15, wide: 1.9, low: 0, tall: 3, fill: "door" },
        ...windows(1.5, 18.5, 5, 6, 3, 1.6),
      ],
      e: [
        { at: 7.4, wide: 3.4, low: 1.2, tall: 3.6, fill: "open" },
        { at: 17.5, wide: 1.8, low: 5.4, tall: 2.4 },
        { at: 21.5, wide: 1.8, low: 5.4, tall: 2.4 },
      ],
    },
    { tint: cream, thick: 0.4 },
  );
  b.wall(
    "plaster",
    [0.4, -6],
    [19.6, -6],
    0.12,
    11.8,
    [
      { at: 4.6, wide: 2, low: 0, tall: 3, fill: "door", door: { open: true } },
      { at: 14.6, wide: 2, low: 0, tall: 3, fill: "door", door: { open: true } },
      { at: 9.6, wide: 3, low: 5.2, tall: 2.6, fill: "open" },
    ],
    { tint: red },
  );
  b.floor(
    "parquet",
    [0.4, -5.8],
    [19.6, -0.4],
    5.2,
    [
      [1, -5],
      [5, -1],
    ],
    { thick: 0.25, fuel: "wood", burns: "Y" },
  );
  b.put("counter", 10, 0.12, -4.6, 0)
    .put("armchair", 17.6, 0.12, -1.6, 2)
    .put("armchair", 18.6, 0.12, -4.2, 3);
  b.put("poster", 1.5, 1.6, 0.05, 0)
    .put("poster", 18.5, 1.6, 0.05, 0)
    .put("sign", 10, 4.2, 0.2, 0, { tint: "gaiety", scale: 1.8 });
  b.room("foyer", [0.4, 0, -5.9], [19.6, 12, -0.4], 0.4);

  // --- House: z -20 to -6
  b.floor("velvet", [0.4, -20], [19.6, -6], 0.12, undefined, { thick: 0.5, tint: "#6e1f2b" });
  for (let r = 0; r < 4; r++)
    for (const x of [4.6, 8.2, 11.8, 15.4]) b.put("seats", x, 0.12, -9 - r * 2.1, 2, { tint: red });
  // Balcony round three sides.
  b.floor("planks", [0.4, -9.2], [19.6, -6.1], 5.2, undefined, {
    fuel: "wood",
    burns: "Y",
    tint: "#7e5a41",
  });
  b.floor("planks", [0.4, -17], [3, -9.2], 5.2, undefined, {
    fuel: "wood",
    burns: "Y",
    tint: "#7e5a41",
  });
  b.floor("planks", [17, -17], [19.6, -9.2], 5.2, undefined, {
    fuel: "wood",
    burns: "Y",
    tint: "#7e5a41",
  });
  b.box("plaster", [3, 5.2, -9.4], [17, 6, -9.2], { tint: cream });
  b.box("plaster", [2.8, 5.2, -17], [3, 6, -9.2], { tint: cream });
  b.box("plaster", [17, 5.2, -17], [17.2, 6, -9.2], { tint: cream });
  for (const x of [3, 17])
    for (const z of [-9.4, -13, -16.8]) b.cyl("marble", [x, 0.12, z], 0.2, 4.9);
  for (const x of [6, 10, 14]) b.put("seats", x, 5.2, -7.4, 2, { tint: red });
  b.put("chandelier", 10, 8.2, -13);
  b.room("house", [0.4, 0, -20], [19.6, 12, -6], 0.35);

  // --- Stage: 1.2 m up, z -30 to -20
  b.box("planks", [0.4, 0, -29.8], [19.6, 1.2, -20], { fuel: "wood", burns: "Y", tint: "#8a6a4c" });
  // Proscenium arch.
  b.box("plaster", [0.4, 0.1, -20.4], [3.4, 11.8, -19.9], { tint: cream });
  b.box("plaster", [16.6, 0.1, -20.4], [19.6, 11.8, -19.9], { tint: cream });
  b.box("plaster", [3.4, 7.6, -20.4], [16.6, 11.8, -19.9], { tint: cream });
  b.put("curtain", 5, 1.2, -20.9, 0, { tint: red }).put("curtain", 15, 1.2, -20.9, 0, {
    tint: red,
  });
  for (const x of [4.6, 9.8, 15.2]) b.put("curtain", x, 1.2, -29.3, 0, { tint: "#2d3550" });
  b.put("flat", 6.4, 1.2, -26.4, 0, { turn: 0.3, tint: "castle" }).put("flat", 13.4, 1.2, -27, 0, {
    turn: -0.25,
    tint: "wood",
  });
  b.put("trunk", 2, 1.2, -27.6, 1).put("crate", 2, 1.2, -29);
  // Walk over the stage, with ropes and lamps.
  b.box("planks", [0.4, 7.2, -26], [19.6, 7.35, -24.6], {
    fuel: "wood",
    burns: "Y",
    tint: "#7a6148",
  });
  b.put("spotlight", 6, 6.7, -24.4)
    .put("spotlight", 10, 6.7, -24.4)
    .put("spotlight", 14, 6.7, -24.4);
  b.stairs("planks", [1.3, 1.2, -21.6], [1.3, 7.35, -25], 1.2, { fuel: "wood", tint: "#7a6148" });
  b.room("stage", [0.4, 1, -29.8], [19.6, 12, -20.4], 0.3);
  // The iron curtain, up in its slot, and the wheel that lets it down.
  ironCurtain(b);
  b.box("tin", [-0.2, 12, -30.2], [20.2, 12.25, 0.2], { tint: "#6d7678" });
  b.put("skylight", 10, 12.25, -14).put("chimney", 17, 12.25, -4).put("watertank", 5, 12.25, -25);
  // Dock: where the piano has to go.
  b.box("concrete", [20.2, 0, -25.6], [27, 1.2, -19.4], { tint: "#a8a297" });
  b.ramp("planks", [27, 1.2, -22.6], [31.4, 0.05, -22.6], 3.2);
  b.put("crate", 26, 1.2, -25).put("barrel", 25.2, 1.2, -20).put("lamp", 28, 0, -18);
  b.put("engine", -10, 0, 9.4, 1)
    .put("lamp", -1, 0.12, 1.2)
    .put("lamp", 21, 0.12, 1.2)
    .put("tree", 30, 0.1, -8);
  b.lamp(-1, 4.3, 1.2)
    .lamp(21, 4.3, 1.2)
    .lamp(28, 4.2, -18)
    .lamp(10, 8, -13, "#ffd58e", 3)
    .lamp(4, 6.6, -8, "#ffcf90", 1)
    .lamp(16, 6.6, -8, "#ffcf90", 1)
    .lamp(10, 4.3, -3, "#ffd58e", 1)
    .lamp(6, 6, -24, "#cfe0ff", 0.9)
    .lamp(14, 6, -24, "#ffd2b0", 0.9);
  b.hydrant(-1.6, 0.12, 2.4, 56).hydrant(18.8, 1.2, -28.8, 44).hydrant(29.4, 0.1, -15.6, 46);
  b.track([-6, 0, 5.2], [31.5, 0, 5.2], [31.5, 0, -24]);

  b.fire(15, 3, -20.8, 2)
    .fire(13.4, 2.4, -26.9, 1.6)
    .fire(11.8, 0.8, -15.2, 1.6)
    .fire(14, 5.6, -7.4, 1.6);

  const p = b.place;
  p.push.push({
    name: "piano",
    model: "piano",
    at: { x: 8.2, y: 2.0, z: -22.6 },
    h: { x: 0.95, y: 0.72, z: 0.7 },
    yaw: 0,
    heavy: 1.2,
    goal: { at: { x: 23.4, y: 1.2, z: -22.6 }, r: 1.6 },
  });
  p.folk.push(
    {
      kind: "pianist",
      at: { x: 8.2, y: 1.2, z: -21.4 },
      name: "Maestro Volta",
      calls: ["One does not stop in the middle of a waltz!", "If I go, the piano goes."],
      wants: "piano",
    },
    {
      kind: "actor",
      at: { x: 18.4, y: 5.2, z: -15.6 },
      name: "Miss Delacourt",
      calls: ["Is this part of the show?", "Up here, darling!"],
    },
    {
      kind: "granny",
      at: { x: 1.6, y: 5.2, z: -13 },
      name: "Lady Threlfall",
      calls: ["I paid for the whole performance.", "Young man, sit down, I can't see."],
    },
    {
      kind: "twin",
      at: { x: 4.4, y: 7.35, z: -25.3 },
      name: "Pip, the prompter",
      calls: ["Line! What's my line?"],
    },
    {
      kind: "cat",
      at: { x: 16, y: 7.35, z: -25.3 },
      name: "Greasepaint",
      calls: ["Mrow."],
      perches: [
        { x: 16, y: 7.35, z: -25.3 },
        { x: 9, y: 7.35, z: -25.3 },
      ],
    },
    {
      kind: "tortoise",
      at: { x: 18.4, y: 0.12, z: -7 },
      name: "Mr Bunting",
      calls: ["..."],
      secret: true,
    },
  );
  p.loose.push(
    { model: "hat", at: { x: 12, y: 1.5, z: -23 }, r: 0.2, heavy: 0.4 },
    { model: "ball", at: { x: 5, y: 1.6, z: -24 }, r: 0.35, heavy: 0.6, tint: "#d9a52c" },
    ...[5, 9, 13].map((x, i) => ({
      model: "bottle",
      at: { x, y: 0.5, z: -8 - i },
      r: 0.14,
      heavy: 0.5,
    })),
  );
  p.glimpses.push({
    path: [
      { x: 13, y: 1.3, z: -24 },
      { x: 9, y: 1.3, z: -28 },
      { x: 1.4, y: 1.3, z: -24 },
      { x: 1.4, y: 7.4, z: -25 },
      { x: 18, y: 7.4, z: -25.2 },
    ],
    near: 9,
    line: "It took a bow. I swear it took a bow.",
  });
  p.lines.push(
    {
      on: "start",
      who: "Station",
      text: "The Gaiety, in the middle of the second act. The audience is out. The cast isn't.",
    },
    {
      on: "near",
      at: { x: 8.2, y: 1.2, z: -21.4 },
      r: 7,
      who: "Maestro Volta",
      text: "It is on wheels, little one. The dock is stage left.",
    },
    {
      on: "wheel",
      who: "Station",
      text: "Iron curtain's coming down. That'll hold the fire on its own side.",
    },
    {
      on: "end",
      who: "Lady Threlfall",
      text: "The most realistic fire I have ever seen on a stage.",
    },
  );
  b.wave(
    2,
    80,
    "The chandelier's down, and it's landed in the stalls.",
    [
      [8.2, 0.8, -11.2, 1.8],
      [11.8, 0.8, -13.2, 1.8],
    ],
    [10, 1.4, -12.6],
  );
  b.wave(4, 140, "It's in the walkway over the stage. Somebody's still up there.", [
    [6, 7.4, -25.3, 1.7],
    [13.4, 7.4, -25.3, 1.7],
    [4.6, 4, -29, 1.8],
  ]);
  return b.done();
}

function ironCurtain(b: Build) {
  b.place.movers.push({
    name: "iron",
    solids: [
      {
        c: { x: 10, y: 9.8, z: -20.15 },
        h: { x: 6.7, y: 3.2, z: 0.06 },
        look: { mat: "steel", tint: "#7c8486" },
      },
    ],
    path: [
      { x: 0, y: 0, z: 0 },
      { x: 0, y: -5.4, z: 0 },
    ],
    speed: 1.5,
    rest: 0,
    waits: true,
  });
  b.place.wheels.push({
    at: { x: 17.9, y: 6.6, z: -19.6 },
    yaw: 0,
    job: { do: "curtain", mover: "iron" },
    hint: "Iron curtain",
  });
}
