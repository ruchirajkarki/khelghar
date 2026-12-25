import { Build } from "../build";

/** The night mail through a burning forest. The train stands still; the forest doesn't. */
export function railway() {
  const b = new Build("railway", "The Night Mail", "The forest railway, at forty miles an hour", {
    sky: "night",
    lo: [-34, 0, -12],
    hi: [34, 16, 14],
    wind: [-3, 0],
    start: [-24, 1.6, 6],
    yaw: -Math.PI / 2,
    par: 230,
    keep: 0.35,
    pace: 0.9,
    sea: 0.35,
  });
  // Nothing to stand on down there: the ground is going by.
  const wagon = (x0: number, x1: number) => {
    b.box("planks", [x0, 1.1, -1.7], [x1, 1.4, 1.7], { fuel: "wood", burns: "Y", tint: "#8a6a4c" });
    b.box("steel", [x0 + 0.4, 0.7, -1.2], [x1 - 0.4, 1.1, 1.2], { tint: "#2f3438" });
    b.place.props.push(
      { model: "bogie", at: { x: x0 + 2, y: 0, z: 0 }, yaw: Math.PI / 2, scale: 1 },
      { model: "bogie", at: { x: x1 - 2, y: 0, z: 0 }, yaw: Math.PI / 2, scale: 1 },
    );
  };
  // Mail van, x -30 to -20: a covered van with a roof to run on.
  const van = (x0: number, x1: number, tint: string, name: string) => {
    wagon(x0, x1);
    const L = x1 - x0;
    b.shell(
      "painted",
      [x0 + 0.2, -1.7],
      [x1 - 0.2, 1.7],
      1.4,
      2.9,
      {
        s: [
          { at: L * 0.22, wide: 1.3, low: 0.9, tall: 1.3 },
          { at: L * 0.5, wide: 1.8, low: 0, tall: 2.4, fill: "open" },
          { at: L * 0.76, wide: 1.3, low: 0.9, tall: 1.3 },
        ],
        n: [
          { at: L * 0.25, wide: 1.3, low: 0.9, tall: 1.3 },
          { at: L * 0.7, wide: 1.3, low: 0.9, tall: 1.3 },
        ],
        w: [{ at: 1.5, wide: 1.3, low: 0, tall: 2.3, fill: "open" }],
        e: [{ at: 1.5, wide: 1.3, low: 0, tall: 2.3, fill: "open" }],
      },
      { tint, thick: 0.14, fuel: "wood", burns: "zZ" },
    );
    b.box("canvas", [x0, 4.3, -1.95], [x1, 4.5, 1.95], {
      tint: "#59564f",
      fuel: "wood",
      burns: "Y",
    });
    b.room(name, [x0 + 0.2, 1.4, -1.6], [x1 - 0.2, 4.3, 1.6], 0.5);
    b.lamp((x0 + x1) / 2, 3.9, 0, "#ffcf90", 0.8);
  };
  van(-29, -18.4, "#7c2f2c", "mail");
  van(-17.4, -6.8, "#2f5a52", "saloon");
  // Open wagon of logs.
  wagon(-5.8, 4.4);
  b.put("logs", -3.4, 1.4, 0, 1)
    .put("logs", 2, 1.4, 0, 1)
    .put("crate", -0.8, 1.4, -0.8)
    .put("crate", -0.6, 1.4, 0.7, 0, { turn: 0.3 });
  // Tender and engine, x 5.4 to 24.
  wagon(5.4, 11);
  b.box("steel", [5.5, 1.4, -1.6], [11, 2.7, -1.45], { tint: "#23413a" }).box(
    "steel",
    [5.5, 1.4, 1.45],
    [11, 2.7, 1.6],
    { tint: "#23413a" },
  );
  b.put("coal", 7.4, 1.4, 0, 0).put("coal", 9.2, 1.4, 0, 0, { scale: 0.85 });
  b.place.props.push({ model: "loco", at: { x: 17.6, y: 0, z: 0 }, yaw: Math.PI / 2, scale: 1 });
  // Engine, in solids: cab floor, cab sides, roof, boiler, running boards.
  b.box("steel", [11.2, 1.1, -1.6], [24.2, 1.4, 1.6], { unseen: true });
  b.box("steel", [11.4, 1.4, -1.6], [13.8, 2.6, -1.45], { unseen: true }).box(
    "steel",
    [11.4, 1.4, 1.45],
    [13.8, 2.6, 1.6],
    { unseen: true },
  );
  b.box("steel", [11.2, 4.2, -1.8], [14.4, 4.35, 1.8], { unseen: true });
  b.box("steel", [14, 1.4, -1.1], [23.6, 3.6, 1.1], { unseen: true });
  b.cyl("steel", [22.2, 3.6, 0], 0.36, 1.3, { unseen: true });
  b.box("steel", [13.9, 1.4, -0.3], [14, 2, 0.3], { unseen: true });
  b.lamp(12.6, 3.6, 0, "#ff9a4d", 1.2);
  // The rescue flat runs beside, on the other line.
  b.box("planks", [-30, 0.95, 4.6], [28, 1.2, 8.4], { tint: "#9c8462" });
  b.box("steel", [-29.6, 0.6, 5], [27.6, 0.95, 8], { tint: "#2f3438" });
  for (let x = -26; x < 27; x += 8.6)
    b.place.props.push({ model: "bogie", at: { x, y: 0, z: 6.5 }, yaw: Math.PI / 2, scale: 1 });
  b.box("steel", [-30, 1.2, 8.25], [28, 1.9, 8.4], { tint: "#8f2f28", thin: true });
  b.put("crate", -27.6, 1.2, 7.6).put("barrel", 26.6, 1.2, 7.7);
  b.put("luggage", -27, 1.4, -1, 0)
    .put("luggage", -24.6, 1.4, -1, 0)
    .put("shelf", -21.2, 1.4, -1.3, 0)
    .put("luggage", -20, 1.4, 1, 2);
  b.put("armchair", -15.8, 1.4, -1, 0)
    .put("armchair", -13.6, 1.4, -1, 0)
    .put("table", -10, 1.4, -0.9, 0)
    .put("drape", -14.8, 1.95, -1.5, 0)
    .put("drape", -9.8, 1.95, -1.5, 0);

  b.hydrant(-21.6, 1.2, 7.6, 40).hydrant(0, 1.2, 7.6, 40).hydrant(18, 1.2, 7.6, 40);
  b.track([-28, 1.2, 6.4], [26, 1.2, 6.4]);
  b.fire(-24.6, 2.4, -1, 1.3).fire(-10, 2.4, -0.9, 1.3).fire(2, 2.4, 0, 1.4).fire(-13, 4.6, 0, 1.4);

  const p = b.place;
  p.gusts.push({ v: { x: -8, y: 0, z: 0 }, every: 9, lasts: 2.4, above: 4.2 });
  p.folk.push(
    {
      kind: "granny",
      at: { x: -22.4, y: 1.4, z: 0.4 },
      name: "The Postmistress",
      calls: ["Not one letter gets left behind.", "I've been singed before."],
    },
    {
      kind: "sailor",
      at: { x: -12, y: 1.4, z: 0.6 },
      name: "Captain Marrow",
      calls: ["Oh, it's you again.", "The cats are in the next one."],
    },
    { kind: "cat", at: { x: -8.6, y: 1.4, z: 0.8 }, name: "Barnacle", calls: ["Miaow."] },
    { kind: "cat", at: { x: -4.6, y: 4.5, z: 0.2 }, name: "Jib", calls: ["Miaow."] },
    {
      kind: "twin",
      at: { x: 0.6, y: 1.4, z: -1.2 },
      name: "Dash",
      calls: ["I was hiding. I fell asleep. Where are we?"],
    },
    {
      kind: "driver",
      at: { x: 12, y: 1.4, z: 0.7 },
      name: "Driver Quill",
      calls: ["There's something in my firebox!", "It's asleep in there. In the fire."],
    },
    {
      kind: "tortoise",
      at: { x: 21, y: 3.6, z: 0 },
      name: "Mr Bunting",
      calls: ["..."],
      secret: true,
    },
  );
  p.folk[3].at = { x: 2.1, y: 2.82, z: 0 };
  p.loose.push(
    { model: "case", at: { x: -25.4, y: 1.8, z: 0.6 }, r: 0.26, heavy: 0.7 },
    { model: "case", at: { x: -14, y: 1.8, z: 0.4 }, r: 0.26, heavy: 0.7 },
    { model: "hat", at: { x: -10, y: 2.6, z: -0.8 }, r: 0.2, heavy: 0.4 },
  );
  p.glimpses.push({
    path: [
      { x: 14.2, y: 1.9, z: 0 },
      { x: 13.4, y: 1.5, z: 0 },
      { x: 14.2, y: 1.9, z: 0 },
    ],
    near: 5,
    line: "It's in the firebox. Curled up. It isn't wicked, it's a fire salamander, and it's lost.",
  });
  p.lines.push(
    {
      on: "start",
      who: "Station",
      text: "Night mail, on fire, and the brakes have gone. We're alongside. Fall off and we'll fish you out.",
    },
    {
      on: "near",
      at: { x: 10, y: 2, z: 0 },
      r: 5,
      who: "Driver Quill",
      text: "Mind the firebox door. There's a creature in there, happy as you like.",
    },
    {
      on: "end",
      who: "Station",
      text: "It's a long way from home. And there's a storm coming. It won't last the night out in the rain.",
    },
  );
  b.wave(
    2,
    60,
    "Branch down on the saloon roof. And it was alight.",
    [
      [-15, 4.6, 0, 1.8],
      [-9, 4.6, 0, 1.6],
    ],
    [-12, 5, 0],
  );
  b.wave(4, 110, "Sparks in the mail van and on the logs. Forest's on both sides now.", [
    [-26, 4.6, 0, 1.8],
    [-3.4, 2.4, 0, 1.6],
    [-20, 2, 1, 1.4],
  ]);
  return b.done();
}
