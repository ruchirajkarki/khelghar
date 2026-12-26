import { Build } from "../build";
import { house, windows } from "./town";

/** The steamer Marigold at the quay: oil, a hold, one captain, one cook, eleven cats. */
export function ship() {
  const b = new Build("ship", "The Marigold", "A steamer at the quay, with cats", {
    sky: "dawn",
    lo: [-28, -1, -20],
    hi: [30, 20, 20],
    wind: [1.5, 0],
    start: [-14, 0.3, 10],
    yaw: -0.6,
    sea: -1.5,
    par: 200,
    keep: 0.55,
    pace: 0.85,
  });
  // The quay.
  b.box("stone", [-34, -3, 5], [36, 0, 24], { tint: "#a8a196" });
  b.box("paving", [-34, -0.4, 5], [36, 0.05, 6.2], { tint: "#8f897d" });
  house(b, -30, 17, -12, 24, 2, { mat: "brick", roof: "x" });
  house(b, -11, 17, 6, 24, 2, { tint: "#b9a98e", roof: "z" });
  house(b, 7, 17, 32, 24, 2, { mat: "brick", roof: "x", roofTint: "#5c6470", tint: "#d8c0b0" });
  for (const x of [-24, -8, 8, 24]) b.put("bollard", x, 0, 5.7);
  for (const x of [-18, 2, 22]) {
    b.put("lamp", x, 0, 13.6);
    b.lamp(x, 4.2, 13.6);
  }
  b.put("engine", -21, 0, 11, 1)
    .put("crate", 6, 0, 8)
    .put("crate", 7.2, 0, 8.3, 0, { turn: 0.2 })
    .put("crate", 6.5, 1.1, 8.1, 0, { turn: -0.2 });
  b.put("barrel", 12, 0, 7.6).put("coil", 14, 0, 7.4).put("cart", 18, 0, 9, 1);

  // --- Hull: x -20 to 18, z -8 to 3.6, deck at 2.2
  const black = "#2b2f33";
  const deck = { fuel: "wood", burns: "Y", tint: "#a98a62" } as const;
  b.box("steel", [-20, -2.4, 3.3], [18, 3, 3.6], { tint: black });
  b.box("steel", [-20, -2.4, -8], [18, 3, -7.7], { tint: black });
  b.box("steel", [-20.3, -2.4, -8], [-20, 3, 3.6], { tint: black });
  b.box("steel", [18, -2.4, -8], [18.3, 2.2, 3.6], { tint: black, unseen: true });
  b.box("steel", [-20, -2.4, -7.7], [18, -0.9, 3.3], { tint: "#5a4038" });
  // Deck round the hold (x 1 to 10, z -5.4 to 1).
  b.floor(
    "planks",
    [-20, -7.7],
    [18, 3.3],
    2.2,
    [
      [1, -5.4],
      [10, 1],
    ],
    { ...deck, thick: 0.2 },
  );
  b.place.props.push({ model: "bow", at: { x: 18, y: 0, z: -2.2 }, yaw: 0, scale: 1, tint: black });
  b.ramp("planks", [18, 2.2, -2.2], [24.4, 2.9, -2.2], 7.4, { fuel: "wood", tint: "#a98a62" });
  b.box("steel", [0.8, 2.2, -5.6], [10.2, 2.8, -5.4], { tint: "#7d2f28" }).box(
    "steel",
    [0.8, 2.2, 1],
    [10.2, 2.8, 1.2],
    { tint: "#7d2f28" },
  );
  b.box("steel", [0.8, 2.2, -5.4], [1, 2.8, 1], { tint: "#7d2f28" }).box(
    "steel",
    [10, 2.2, -5.4],
    [10.2, 2.8, 1],
    { tint: "#7d2f28" },
  );
  // Hatch boards over half of it.
  b.box("crate", [1, 2.62, -5.4], [4.4, 2.8, 1], { fuel: "wood", burns: "Y", name: "hatch" });
  b.stairs("steel", [9.2, -0.9, -6.6], [2.6, 2.2, -6.6], 1.1, { tint: "#59635f" });
  b.box("steel", [1, -0.9, -5.6], [10, 2, -5.4], { tint: "#6b4a40", thin: true });
  b.put("crate", 2.4, -0.9, -3.6)
    .put("crate", 3.7, -0.9, -3.8, 0, { turn: 0.2 })
    .put("crate", 3, 0.2, -3.7, 0, { turn: -0.2 })
    .put("sacks", 2.4, -0.9, 0, 0)
    .put("sacks", 7.4, -0.9, -4.6, 0)
    .put("crate", 8.8, -0.9, 0.2);
  b.room("hold", [-1, -1, -7.6], [18, 2, 3.2], 0.35);
  // Gangway.
  b.ramp("planks", [-2, 0.02, 7.6], [-2, 3, 3.5], 1.6, { tint: "#a98a62" });
  b.ramp("planks", [-2, 2.2, 1.9], [-2, 3, 3.3], 1.6, { tint: "#a98a62" });

  // --- Deck house aft, x -15 to -4
  const white = "#ece6d6";
  b.shell(
    "painted",
    [-15, -6],
    [-4, 1.6],
    2.2,
    3.5,
    {
      s: [
        { at: 2.4, wide: 1.4, low: 1.1, tall: 1.4 },
        { at: 5.6, wide: 1.5, low: 0, tall: 2.6, fill: "door" },
        { at: 8.8, wide: 1.4, low: 1.1, tall: 1.4 },
      ],
      e: [{ at: 3.6, wide: 1.6, low: 0, tall: 2.6, fill: "door" }],
      n: windows(1, 10, 3, 1.1, 1.4, 1.4),
    },
    { tint: white, thick: 0.2 },
  );
  b.wall(
    "painted",
    [-9.5, -5.8],
    [-9.5, 1.4],
    2.2,
    3.5,
    [{ at: 3.6, wide: 1.6, low: 0, tall: 2.6, fill: "open" }],
    { tint: white, thick: 0.16 },
  );
  b.room("cabins", [-14.8, 2.2, -5.8], [-9.5, 5.7, 1.4], 0.2).room(
    "galley",
    [-9.5, 2.2, -5.8],
    [-4.2, 5.7, 1.4],
    0.2,
  );
  b.put("bed", -13.8, 2.2, -4.4, 0)
    .put("bed", -11.4, 2.2, -4.4, 0)
    .put("trunk", -13.6, 2.2, 0.6, 2);
  b.put("counter", -7, 2.2, -5.2, 0)
    .put("table", -6.4, 2.2, -1, 0)
    .put("shelf", -9.1, 2.2, -4.4, 1);
  b.floor("planks", [-16, -7], [-3.4, 2.6], 5.85, undefined, { ...deck, thick: 0.18 });
  for (const [x, z] of [
    [-15.8, 2.4],
    [-3.6, 2.4],
    [-15.8, -6.8],
    [-3.6, -6.8],
  ] as const)
    b.box("steel", [x - 0.08, 2.2, z - 0.08], [x + 0.08, 5.7, z + 0.08], { tint: white });
  b.stairs("steel", [-16.6, 2.2, 2.9], [-16.6, 5.85, -2.4], 1.1, { tint: "#59635f" });
  // Bridge.
  b.shell(
    "painted",
    [-9, -5],
    [-4.6, 0.6],
    5.85,
    3,
    {
      e: [{ at: 2.6, wide: 3.6, low: 1, tall: 1.4 }],
      s: [{ at: 2.2, wide: 1.5, low: 0, tall: 2.4, fill: "door" }],
      n: [{ at: 2.2, wide: 2, low: 1, tall: 1.4 }],
    },
    { tint: white, thick: 0.18 },
  );
  b.box("painted", [-9.6, 8.85, -5.6], [-4, 9.05, 1.2], { tint: "#d9d2bf" });
  b.room("bridge", [-8.9, 5.85, -4.9], [-4.7, 8.85, 0.5], 0.35);
  b.put("funnel", -12.4, 5.85, -2.2, 0, { tint: "#d98a2b" })
    .put("vent", -14.6, 5.85, -5)
    .put("vent", -10.2, 5.85, 1.4);
  b.put("lifeboat", -13, 6.1, 1.5, 1).put("lifeboat", -13, 6.1, -5.9, 1);
  b.put("mast", 13, 2.2, -2.2, 0).put("winch", 15.4, 2.2, -2.2, 1);
  // Oil on the foredeck.
  for (const [x, z] of [
    [14.6, -6.2],
    [15.5, -6.4],
    [16.4, -6],
    [15, 1.4],
    [16, 1.8],
  ] as const)
    b.put("drum", x, 2.2, z);
  b.box("steel", [12, 2.2, -6.9], [17.6, 2.235, -4.6], {
    fuel: "oil",
    burns: "Y",
    tint: "#1c1a1a",
  });
  b.box("steel", [13.4, 2.2, 0.4], [17.6, 2.235, 2.8], {
    fuel: "oil",
    burns: "Y",
    tint: "#1c1a1a",
  });
  b.put("coil", 11.8, 2.2, 2.2).put("coil", -18.4, 2.2, -5.4).put("crate", -18.6, 2.2, 0.4);
  b.lamp(-7, 5, -2, "#ffd9a0", 0.8)
    .lamp(-12, 5, -2, "#ffd9a0", 0.8)
    .lamp(-6.6, 8.3, -2, "#ffd9a0", 0.6)
    .lamp(5, 1.6, -2, "#ffcf90", 0.7);

  b.hydrant(-10, 0.05, 6.9, 52).hydrant(12.6, 0.05, 6.7, 46).hydrant(-1.4, 2.2, -6.9, 40);
  b.place.foam.push(
    { x: 9.4, y: 0.1, z: 6.8 },
    { x: 11.4, y: 2.3, z: -0.4 },
    { x: -2.6, y: 2.3, z: -4 },
  );
  b.track([-22, 0, 9.4], [24, 0, 9.4]);
  b.fire(15.4, 2.6, -5.6, 2)
    .fire(-7.4, 3, -4.6, 1.5)
    .fire(2.8, 0.6, -3, 1.6)
    .fire(-12.4, 3, -3.6, 1.3)
    .fire(-13, 6.6, 1.5, 1.4);

  const p = b.place;
  const cat = (name: string, at: [number, number, number], to?: [number, number, number]) => {
    const a = { x: at[0], y: at[1], z: at[2] };
    p.folk.push({
      kind: "cat",
      at: a,
      name,
      calls: ["Miaow."],
      perches: to ? [a, { x: to[0], y: to[1], z: to[2] }] : undefined,
    });
  };
  p.folk.push(
    {
      kind: "sailor",
      at: { x: -6.4, y: 9.05, z: -2.2 },
      name: "Captain Marrow",
      calls: ["Cats first! That's the law of the sea.", "I count eight. There should be eleven."],
    },
    {
      kind: "baker",
      at: { x: -8.2, y: 2.2, z: 0.2 },
      name: "Cook",
      calls: ["I only left it for a minute!", "Has anyone seen the cats?"],
    },
  );
  cat("Anchor", [-1.6, 2.2, -1]);
  cat("Barnacle", [-0.4, 2.2, -2.4]);
  cat("Compass", [0.2, 2.2, 1.9]);
  cat("Dinghy", [-13, 7.2, 1.5], [-14.4, 5.85, -1]);
  cat("Ensign", [-14.4, 5.85, -3.6]);
  cat("Fathom", [6, -0.9, -2.4]);
  cat("Galley", [7.6, -0.9, -1.4]);
  cat("Halyard", [13.4, 2.2, -3.2], [11.6, 2.2, -1]);
  cat("Ibis", [12.6, 2.2, -0.6]);
  cat("Jib", [23.2, 2.8, -2.2]);
  cat("Kipper", [6.5, 2.2, 8.1]);
  p.folk.push({
    kind: "tortoise",
    at: { x: -18.6, y: 2.2, z: -2 },
    name: "Mr Bunting",
    calls: ["..."],
    secret: true,
  });
  p.loose.push(
    { model: "buoy", at: { x: -3, y: 6.2, z: 2 }, r: 0.34, heavy: 0.7 },
    { model: "bucket", at: { x: 11, y: 2.5, z: -3.6 }, r: 0.22, heavy: 0.8 },
    { model: "buoy", at: { x: 3, y: 0.4, z: 7 }, r: 0.34, heavy: 0.7 },
    { model: "bottle", at: { x: -6.4, y: 3.3, z: -1 }, r: 0.14, heavy: 0.4 },
  );
  p.glimpses.push({
    path: [
      { x: -12.4, y: 6, z: -0.8 },
      { x: -9.6, y: 6, z: 1.8 },
      { x: -3.8, y: 6, z: 1.8 },
      { x: -2, y: 2.3, z: 1 },
      { x: 0, y: 2.3, z: 2.6 },
      { x: 10, y: 2.3, z: 2.6 },
    ],
    near: 8,
    line: "It was asleep against the funnel. For the warm. Station, I think it's a baby.",
  });
  p.lines.push(
    {
      on: "start",
      who: "Station",
      text: "Steamer Marigold. A captain, a cook, and eleven cats. They ride four at a time.",
    },
    {
      on: "near",
      at: { x: 15, y: 2.2, z: -4 },
      r: 7,
      who: "Station",
      text: "That's oil. Water only spreads it. Get the foam, it's in the red canister.",
    },
    { on: "saved", n: 12, who: "Captain Marrow", text: "One more. There's always one more." },
    { on: "end", who: "Captain Marrow", text: "Eleven. The twelfth is a hat." },
  );
  b.wave(
    5,
    80,
    "The hold's gone up. How many cats is that?",
    [
      [3, 0.8, -3.6, 1.8],
      [7.4, 0, -4.4, 1.5],
      [2.4, 0, 0, 1.4],
    ],
    [4, 1.6, -3],
  );
  b.wave(
    9,
    150,
    "Second lot of oil, port side. Foam, remember.",
    [
      [15.6, 2.3, 1.6, 1.8],
      [-13, 6.6, -5.9, 1.5],
    ],
    [15.6, 3, 1.4],
  );
  return b.done();
}
