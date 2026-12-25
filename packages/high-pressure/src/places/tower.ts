import { Build } from "../build";
import { house, street } from "./town";

/** A skyscraper with no walls yet, a helicopter with a bucket, and a lot of air. */
export function tower() {
  const b = new Build("tower", "Number One", "The tower going up on the hill", {
    sky: "dusk",
    lo: [-14, 0, -28],
    hi: [32, 46, 15],
    start: [-6, 0.3, 5],
    yaw: -0.9,
    par: 330,
    keep: 0.3,
    pace: 0.28,
  });
  street(b, -18, 38, 0, 12);
  b.box("gravel", [-18, -0.6, -32], [38, 0, -1]);
  house(b, -18, 13, -4, 20, 3, { tint: "#a99c88", roof: "flat" });
  house(b, -3.4, 13, 12, 20, 4, { mat: "brick", roof: "flat" });
  house(b, 12.6, 13, 24, 20, 3, { tint: "#b9b19a", roof: "x" });
  house(b, 24.6, 13, 38, 20, 4, { tint: "#a2aeb4", roof: "flat" });
  b.wall("tin", [-14, -27], [32, -27], 0, 3, [], { tint: "#c98f3a", thick: 0.1 });

  const X = [0, 8, 16];
  const Z = [-20, -12, -4];
  const steel = "#a5482f";
  const H = 4;
  const floors = 9;
  // Frame: columns and beams.
  for (const x of X)
    for (const z of Z)
      b.box("steel", [x - 0.2, 0, z - 0.2], [x + 0.2, floors * H, z + 0.2], { tint: steel });
  for (let f = 1; f <= floors; f++) {
    const y = f * H;
    for (const z of Z)
      b.box("steel", [0, y - 0.5, z - 0.14], [16, y - 0.12, z + 0.14], { tint: steel });
    for (const x of X)
      b.box("steel", [x - 0.14, y - 0.5, -20], [x + 0.14, y - 0.12, -4], { tint: steel });
  }
  // Which quarters have a floor, level by level: west-back, east-back, west-front, east-front.
  const slabs = ["1101", "1110", "1011", "0111", "1101", "1110", "1011", "0111", "1100"];
  slabs.forEach((s, i) => {
    const y = (i + 1) * H;
    const q = [
      [0, -20],
      [8, -20],
      [0, -12],
      [8, -12],
    ];
    s.split("").forEach((on, k) => {
      if (on === "1")
        b.box("concrete", [q[k][0], y - 0.12, q[k][1]], [q[k][0] + 8, y + 0.08, q[k][1] + 8], {
          tint: "#b3aea3",
        });
      else if (k % 2 === 0)
        b.box("planks", [q[k][0] + 2, y - 0.1, q[k][1]], [q[k][0] + 3.2, y + 0.04, q[k][1] + 8], {
          fuel: "wood",
          burns: "Y",
        });
    });
  });
  b.box("concrete", [0, -0.4, -20], [16, 0.08, -4], { tint: "#a7a297" });
  // Hoardings and sheets that climb like curtains.
  const sheet = (x0: number, x1: number, z: number, f: number) =>
    b.box("canvas", [x0, f * H + 0.1, z - 0.05], [x1, f * H + 3.5, z + 0.05], {
      fuel: "cloth",
      burns: "Zz",
      tint: "#4f7f74",
      thin: true,
    });
  sheet(1, 7, -20.2, 2);
  sheet(9, 15, -20.2, 4);
  sheet(1, 7, -3.8, 5);
  sheet(9, 15, -3.8, 1);
  sheet(9, 15, -3.8, 7);
  // Sheets slung out on poles, so a slip costs a few floors and not all of them.
  for (const y of [14, 26])
    for (const [x0, z0, x1, z1] of [
      [-3, -23, 16.4, -20.2],
      [-3, -20.2, -0.2, -1.6],
      [-0.2, -3.8, 16.4, -1.6],
    ]) {
      b.box("canvas", [x0, y - 0.06, z0], [x1, y + 0.06, z1], { tint: "#c7a15a", thin: true });
      for (const [x, z] of [
        [x0 + 0.1, z0 + 0.1],
        [x1 - 0.1, z1 - 0.1],
      ])
        b.box("steel", [x - 0.05, y - 0.4, z - 0.05], [x + 0.05, y + 0.5, z + 0.05], {
          tint: "#d9a52c",
        });
    }
  // Stores.
  b.put("timber", 4, 4.08, -16, 0)
    .put("timber", 4.3, 4.78, -16.1, 0, { turn: 0.1 })
    .put("reel", 12, 4.08, -8, 1)
    .put("bricks", 13, 4.08, -17);
  b.put("timber", 11, 8.08, -16, 1).put("mixer", 5, 8.08, -10).put("crate", 5.5, 8.08, -18.4);
  b.put("reel", 4, 12.08, -15.4, 0).put("timber", 4, 12.08, -7.4, 0).put("bricks", 13.6, 12.08, -7);
  b.put("timber", 12, 16.08, -8.4, 1)
    .put("crate", 3.2, 16.08, -8)
    .put("privy", 14, 16.08, -18.6, 0);
  b.put("timber", 4.6, 20.08, -16, 0)
    .put("reel", 12.6, 20.08, -17.4, 1)
    .put("crate", 5.6, 20.08, -19);
  b.put("bricks", 13, 24.08, -16.6).put("timber", 4, 24.08, -7, 0);
  b.put("timber", 3.6, 28.08, -16.4, 1)
    .put("crate", 12.4, 28.08, -8)
    .put("crate", 12.6, 29.18, -8.1, 0, { turn: 0.3 });
  b.put("reel", 11.4, 32.08, -16.4, 0).put("timber", 4.4, 32.08, -7.6, 0);
  b.put("timber", 4, 36.08, -15, 0).put("bricks", 12.6, 36.08, -16);
  // Stairs for boots, a different corner each floor, and a lift for luck.
  const steps = (from: [number, number, number], to: [number, number, number], wide = 1.3) =>
    b.stairs("steel", from, to, wide, { tint: "#59635f" });
  steps([6.6, 0.08, -11], [1.4, 4.08, -11], 1.2);
  steps([10, 4.08, -4.8], [10, 8.08, -12]);
  steps([14.8, 8.08, -19.2], [14.8, 12.08, -12]);
  steps([1.2, 12.08, -13.2], [8, 16.08, -13.2]);
  steps([6.4, 16.08, -4.8], [6.4, 20.08, -12]);
  steps([10, 20.08, -4.8], [10, 24.08, -12]);
  steps([9.4, 24.08, -19.2], [9.4, 28.08, -12]);
  steps([1.2, 28.08, -13.2], [8, 32.08, -13.2]);
  steps([6.4, 32.08, -4.8], [6.4, 36.08, -12]);
  b.place.movers.push({
    name: "lift",
    solids: [
      {
        c: { x: 18, y: 0.2, z: -12 },
        h: { x: 1.3, y: 0.12, z: 1.4 },
        look: { mat: "steel", tint: "#d9a52c" },
      },
    ],
    path: [
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 11.9, z: 0 },
      { x: 0, y: 23.9, z: 0 },
      { x: 0, y: 35.9, z: 0 },
    ],
    speed: 3.4,
    rest: 2.2,
    model: "lift",
  });
  // The crane.
  for (const [x, z] of [
    [24, -14],
    [25.6, -14],
    [24, -15.6],
    [25.6, -15.6],
  ] as const)
    b.box("steel", [x - 0.09, 0, z - 0.09], [x + 0.09, 40, z + 0.09], { tint: "#d9a52c" });
  for (let y = 2; y < 40; y += 4)
    b.box("steel", [23.9, y, -15.7], [25.7, y + 0.1, -13.9], { tint: "#d9a52c" });
  b.box("steel", [-2, 40, -15.4], [31, 40.5, -14.2], { tint: "#d9a52c" });
  b.box("concrete", [28.4, 38.6, -15.6], [30.8, 40, -14]);
  b.put("hook", 4, 36.4, -14.8);
  b.put("mixer", 21, 0, -6, 1)
    .put("bricks", 20, 0, -20)
    .put("bricks", 21.4, 0, -20.3)
    .put("timber", 24, 0, -4)
    .put("privy", 28, 0, -5, 0)
    .put("engine", -14, 0, 9.4, 1);
  b.put("lamp", -3, 0.12, 1.2).put("lamp", 14, 0.12, 1.2).put("lamp", 27, 0.12, 1.2);
  b.lamp(-3, 4.3, 1.2).lamp(14, 4.3, 1.2).lamp(27, 4.3, 1.2);
  for (const [x, y, z] of [
    [4, 3.3, -8],
    [12, 7.3, -16],
    [4, 15.3, -16],
    [12, 19.3, -8],
    [4, 27.3, -8],
    [12, 31.3, -8],
    [8, 39.4, -14.8],
  ] as const)
    b.lamp(x, y, z, "#ffe0a8", 0.9);

  b.hydrant(-2.4, 0.12, 2.2, 50)
    .hydrant(6.8, 8.08, -5.2, 56)
    .hydrant(14.6, 20.08, -5.4, 64)
    .hydrant(1.2, 32.08, -5.2, 72);
  b.track([-9, 0, 5.2], [28, 0, 5.2]);
  b.fire(4, 4.6, -16, 1.6)
    .fire(12, 16.6, -8.4, 1.6)
    .fire(12.6, 20.8, -17.4, 1.4)
    .fire(3.6, 28.6, -16.4, 1.6)
    .fire(11.4, 32.8, -16.4, 1.4);

  const p = b.place;
  p.gusts.push({ v: { x: 9, y: 0, z: 3 }, every: 11, lasts: 2.6, above: 14 });
  p.tanks.push({
    at: { x: -6, y: 41, z: -8 },
    lo: { x: 0, y: 0, z: 0 },
    hi: { x: 0, y: 0, z: 0 },
    tour: [
      { x: -4, y: 39.5, z: -8 },
      { x: 5, y: 39.5, z: -8 },
      { x: 13, y: 39, z: -9 },
      { x: 20, y: 40, z: -20 },
      { x: 4, y: 41.5, z: -23 },
      { x: -6, y: 40, z: -16 },
    ],
    hint: "Bucket",
  });
  p.folk.push(
    {
      kind: "builder",
      at: { x: 2.6, y: 8.08, z: -14 },
      name: "Big Oona",
      calls: ["I'm not scared. I'm resting.", "Don't look down. I looked down."],
    },
    {
      kind: "builder",
      at: { x: 13.6, y: 16.08, z: -13.6 },
      name: "Foreman Pike",
      calls: ["This is coming out of someone's wages.", "Hard hats on!"],
    },
    {
      kind: "driver",
      at: { x: 10.2, y: 28.08, z: -10.4 },
      name: "Slow Eddie",
      calls: ["Lift's broke. Lift's always broke.", "I'll just finish my tea."],
    },
    {
      kind: "builder",
      at: { x: 5.6, y: 36.08, z: -18.4 },
      name: "Margit",
      calls: ["Lovely view, mind.", "Up here! Further up!"],
    },
    { kind: "cat", at: { x: 5.4, y: 24.08, z: -14 }, name: "Girder", calls: ["Mew."] },
    {
      kind: "tortoise",
      at: { x: -1.2, y: 40.5, z: -14.8 },
      name: "Mr Bunting",
      calls: ["..."],
      secret: true,
    },
  );
  p.loose.push(
    ...[
      [3, 5, -9],
      [12, 9, -10],
      [10, 17, -15],
      [13, 29, -10],
      [5, 37, -13],
    ].map(([x, y, z], i) => ({
      model: i % 2 ? "cone" : "helmet",
      at: { x, y, z },
      r: 0.22,
      heavy: 0.5,
    })),
    { model: "bucket", at: { x: 13, y: 8.5, z: -9 }, r: 0.22, heavy: 0.8 },
  );
  p.glimpses.push({
    path: [
      { x: 10, y: 36.2, z: -17 },
      { x: 14.6, y: 36.2, z: -19 },
      { x: 18, y: 40.6, z: -14.8 },
      { x: 30.4, y: 40.6, z: -14.8 },
    ],
    near: 10,
    line: "There, on the crane. It's not setting fires. It's cold. It's looking for somewhere warm.",
  });
  p.lines.push(
    {
      on: "start",
      who: "Station",
      text: "Tower on the hill, nine floors, no walls. Next hydrant is on the second.",
    },
    {
      on: "near",
      at: { x: 8, y: 18, z: -10 },
      r: 6,
      who: "Station",
      text: "Wind's getting up. If it's a long way down, the blanket will be there. Aim for it.",
    },
    {
      on: "near",
      at: { x: 6, y: 35, z: -10 },
      r: 7,
      who: "Station",
      text: "Helicopter's overhead with a bucket. Fly up and give it a knock.",
    },
    { on: "end", who: "Foreman Pike", text: "Right. Who's going to tell the architect?" },
  );
  b.wave(2, 100, "Sheeting's caught. It'll run up that like a ladder.", [
    [4, 21.6, -3.8, 1.8],
    [12, 6, -3.8, 1.8],
    [4, 24.6, -7, 1.5],
  ]);
  b.wave(
    4,
    170,
    "Top floor. That's the whole timber store.",
    [
      [4, 36.4, -15, 1.8],
      [12, 30, -3.8, 1.8],
      [4.4, 32.6, -7.6, 1.6],
    ],
    [4, 37, -15],
  );
  return b.done();
}
