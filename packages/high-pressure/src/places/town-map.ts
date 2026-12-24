import { Build } from "../build";
import type { Place } from "../place";
import { house } from "./town";

/** Tinderwick from above: the map you choose from, and the picture behind the title. */
export const TOWN: Record<string, { x: number; y: number; z: number; near: number }> = {
  bakery: { x: -20, y: 5, z: 4, near: 15 },
  toys: { x: -35, y: 6, z: -9, near: 18 },
  theatre: { x: 1, y: 10, z: -10, near: 18 },
  ship: { x: 8, y: 4, z: 27, near: 20 },
  fireworks: { x: 21, y: 6, z: 1, near: 15 },
  tower: { x: 36, y: 26, z: -24, near: 26 },
  railway: { x: -12, y: 12, z: -34, near: 18 },
  lighthouse: { x: 52, y: 15, z: 22, near: 22 },
  daily: { x: -2, y: 5, z: 8, near: 14 },
};

/** `burning` places smoke; the saved ones have their lamps lit. */
export function townMap(
  burning: readonly string[],
  saved: readonly string[],
  sky: Place["sky"] = "dusk",
): Place {
  const b = new Build("town", "Tinderwick", "", {
    sky,
    lo: [-56, -1, -48],
    hi: [64, 40, 38],
    wind: [1.6, 0],
    start: [-2, 0.3, 12],
    sea: -1.5,
    par: 0,
    keep: 0,
  });
  b.place.scene = true;
  const lit = (id: string) => saved.includes(id);
  // Three steps of land down to the water.
  b.box("cobble", [-60, -4, -14], [44, 0, 18.4], { tint: "#a39a8c" });
  b.box("stone", [-60, -4, 17.6], [44, 0.35, 18.6], { tint: "#a8a196" });
  b.box("cobble", [-60, -4, -30], [48, 4, -14], { tint: "#968e80" });
  b.box("stone", [-60, 0, -14.3], [44, 4.3, -13.8], { tint: "#8d877b" });
  b.box("forest", [-60, -4, -60], [56, 8, -30], { tint: "#c8d8a8" });
  b.box("stone", [-60, 4, -30.3], [48, 8.2, -29.8], { tint: "#8d877b" });
  b.ramp("cobble", [-8, 0, -6], [-8, 4, -14], 4, { tint: "#968e80" });
  b.ramp("cobble", [16, 4, -22], [16, 8, -30], 4, { tint: "#968e80" });
  b.box("paving", [-60, -0.2, 6.6], [44, 0.08, 12.4], { tint: "#b0a898" });

  // The bakery.
  b.box("plaster", [-24, 0, -1], [-16, 6, 5], { tint: "#e7d3a8" });
  b.gable("slate", [-24, -1], [-16, 5], 6, 2.6, "x", { tint: "#8d5a44" });
  b.gableEnd("plaster", [-23.85, -1], [-23.85, 5], 6, 2.6, { tint: "#e7d3a8" }).gableEnd(
    "plaster",
    [-16.15, -1],
    [-16.15, 5],
    6,
    2.6,
    { tint: "#e7d3a8" },
  );
  b.put("awning", -20, 2.9, 5.6, 0, { tint: "#b4443a" })
    .put("sign", -20, 3.5, 5.06, 0, { tint: "bakery" })
    .put("chimney", -18, 7.4, 1);
  for (const x of [-22.4, -17.6])
    b.place.props.push({ model: "front:window", at: { x, y: 4.0, z: 5 }, yaw: 0, scale: 0.9 });
  b.place.props.push({ model: "front:door", at: { x: -20, y: 0, z: 5 }, yaw: 0, scale: 0.95 });
  // The toy factory: long, with a saw-tooth roof and a bear on it.
  b.box("brick", [-44, 0, -13], [-28, 6.4, -3]);
  for (const x of [-42, -37.4, -32.8])
    b.ramp("tin", [x - 2, 6.4, -8], [x + 2, 8.2, -8], 10, { tint: "#7d8a86" });
  for (const x of [-42, -38.6, -33.4, -30])
    b.place.props.push({ model: "front:window", at: { x, y: 2.2, z: -3 }, yaw: 0, scale: 1.5 });
  b.put("teddy", -36, 6.6, -4.2, 0, { scale: 0.95 })
    .put("sign", -36, 5.4, -2.92, 0, { tint: "toys", scale: 1.5 })
    .put("block", -31.2, 6.4, -4.2, 0, { turn: 0.4 });
  // The theatre: steps, columns, a dome of lights.
  b.box("stone", [-7, 4, -28], [9, 13, -17], { tint: "#efe2c4" });
  b.box("stone", [-5.6, 4, -17], [7.6, 4.6, -14.4], { tint: "#c9bda6" });
  for (const x of [-4.8, -1.6, 1.6, 3.6, 6.8]) b.cyl("marble", [x, 4.6, -15.2], 0.42, 5.2);
  b.box("stone", [-5.8, 9.8, -17], [7.8, 10.7, -14.3], { tint: "#dccfb4" });
  b.gable("slate", [-7, -28], [9, -17], 13, 2.6, "z", { tint: "#5c6470" });
  b.put("sign", 1, 10.0, -14.2, 0, { tint: "gaiety", scale: 1.6 });
  // The fireworks shop.
  b.box("plaster", [17, 0, -4], [25, 7, 4], { tint: "#c8553d" }).box(
    "tin",
    [16.7, 7, -4.3],
    [25.3, 7.25, 4.3],
    { tint: "#59655f" },
  );
  for (const x of [18.2, 20.2, 22, 23.8]) b.put("lantern", x, 5.6, 4.7, 0, { tint: "#e2573b" });
  b.put("bunting", 21, 4.2, 4.3)
    .put("sign", 21, 3.6, 4.06, 0, { tint: "bang", scale: 1.2 })
    .put("stall", 27.6, 0, 3, 0, { tint: "#c4433c" })
    .put("mortar", 27, 7.25, 0)
    .put("mortar", 19, 7.25, -1);
  b.place.props.push({ model: "front:door", at: { x: 21, y: 0, z: 4 }, yaw: 0, scale: 1 });
  // The tower going up, and its crane.
  for (const x of [31, 36, 41])
    for (const z of [-29, -24, -19])
      b.box("steel", [x - 0.16, 4, z - 0.16], [x + 0.16, 32, z + 0.16], { tint: "#a5482f" });
  for (let f = 1; f <= 7; f++) {
    const y = 4 + f * 4;
    b.box("concrete", [30.6, y - 0.2, -29.4], [41.4, y, f % 3 === 0 ? -24 : -18.6], {
      tint: "#b3aea3",
    });
  }
  for (const [x, z] of [
    [45, -26],
    [46.4, -26],
    [45, -27.4],
    [46.4, -27.4],
  ] as const)
    b.box("steel", [x - 0.09, 4, z - 0.09], [x + 0.09, 37, z + 0.09], { tint: "#d9a52c" });
  b.box("steel", [26, 37, -27.1], [51, 37.5, -26.3], { tint: "#d9a52c" }).put(
    "hook",
    30,
    33.4,
    -26.7,
  );
  // The railway along the top, with the mail waiting.
  b.box("gravel", [-60, 8, -40], [56, 8.2, -36.6]);
  for (const z of [-39, -37.5])
    b.box("steel", [-60, 8.2, z - 0.05], [56, 8.33, z + 0.05], { tint: "#8b9094" });
  b.place.props.push({
    model: "loco",
    at: { x: -10, y: 8.33, z: -38.25 },
    yaw: Math.PI / 2,
    scale: 1,
  });
  for (const x of [-20.4, -30]) {
    b.box("painted", [x - 4.4, 9.4, -39.9], [x + 4.4, 12.4, -36.6], {
      tint: x > -25 ? "#7c2f2c" : "#2f5a52",
    }).box("canvas", [x - 4.6, 12.4, -40.1], [x + 4.6, 12.6, -36.4], { tint: "#59564f" });
    b.place.props.push(
      { model: "bogie", at: { x: x - 2.8, y: 8.33, z: -38.25 }, yaw: Math.PI / 2, scale: 1 },
      { model: "bogie", at: { x: x + 2.8, y: 8.33, z: -38.25 }, yaw: Math.PI / 2, scale: 1 },
    );
  }
  let t = 0;
  for (let x = -56; x < 54; x += 4.4) {
    t++;
    b.put("pine", x + ((t * 7) % 5) * 0.5, 8, -44 - ((t * 5) % 4), 0, {
      turn: t,
      scale: 0.8 + ((t * 3) % 5) * 0.1,
      bare: true,
    });
    if (t % 3 === 0 && (x < -34 || x > 4) && x < 26)
      b.put("pine", x, 8, -33.4, 0, { turn: t * 2, scale: 0.7, bare: true });
  }
  // The Marigold at the quay.
  b.box("steel", [-6, -2.4, 23], [16, 1.6, 31], { tint: "#2b2f33" }).box(
    "planks",
    [-6, 1.6, 23.2],
    [16, 1.75, 30.8],
    { tint: "#a98a62" },
  );
  b.place.props.push({
    model: "bow",
    at: { x: 16, y: -0.75, z: 27 },
    yaw: 0,
    scale: 0.72,
    tint: "#2b2f33",
  });
  b.box("painted", [-4, 1.75, 24.4], [5, 4.8, 29.6], { tint: "#ece6d6" }).box(
    "painted",
    [-1, 4.8, 25.2],
    [4, 7.2, 28.8],
    { tint: "#ece6d6" },
  );
  b.put("funnel", -2.4, 4.8, 27, 0, { tint: "#d98a2b", scale: 0.9 })
    .put("mast", 12, 1.75, 27, 0, { scale: 0.9 })
    .put("lifeboat", 1, 4.9, 30, 1, { scale: 0.8 });
  for (const x of [-3, -0.8, 1.4, 3.6])
    b.place.props.push({ model: "front:window", at: { x, y: 2.5, z: 29.6 }, yaw: 0, scale: 0.62 });
  for (const x of [-0.2, 1.5, 3.2])
    b.place.props.push({ model: "front:window", at: { x, y: 5.3, z: 28.8 }, yaw: 0, scale: 0.6 });
  b.box("planks", [-4.4, 4.8, 24], [5.4, 4.95, 30], { tint: "#a98a62" }).box(
    "painted",
    [-1.3, 7.2, 24.9],
    [4.3, 7.35, 29.1],
    { tint: "#d9d2bf" },
  );
  b.put("vent", 7.4, 1.75, 25)
    .put("winch", 9.6, 1.75, 27, 1)
    .put("crate", 7.2, 1.75, 29)
    .put("crate", 8.5, 1.75, 29.2, 0, { turn: 0.3 });
  for (const x of [-8, 2, 12, 20]) b.put("bollard", x, 0.35, 18.1);
  // The old light, out on its rock.
  b.cyl("stone", [52, -4, 24], 7, 5.4, { tint: "#8d877b" });
  for (let i = 0; i < 5; i++)
    b.cyl("painted", [52, 1.4 + i * 3, 23], 2.3 - i * 0.14, 3, {
      tint: i % 2 ? "#b23a30" : "#ece6d8",
    });
  b.cyl("stone", [52, 16.4, 23], 2.6, 0.3, { tint: "#a8a196" }).cyl(
    "steel",
    [52, 16.7, 23],
    1.2,
    1.9,
    { tint: "#c9a45a" },
  );
  b.place.props.push({ model: "cupola", at: { x: 52, y: 18.6, z: 23 }, yaw: 0, scale: 0.6 });
  b.box("stone", [44, -4, 16.6], [48, 0.4, 22], { tint: "#8d877b" });
  // The fire station, home.
  b.box("brick", [-6, 0, -4], [2, 5.4, 4]).box("stone", [-6.3, 5.4, -4.3], [2.3, 5.8, 4.3], {
    tint: "#c4b8a4",
  });
  b.box("brick", [-1, 5.4, -3], [1.6, 10, -0.4])
    .put("clock", 0.3, 7.6, -0.36)
    .put("engine", -3.6, 0.08, 8.8, 1, { turn: 1.1 });
  b.box("painted", [-5, 0, 3.9], [-1.4, 3.6, 4.08], { tint: "#b01f1a" }).put(
    "hydrant" as never,
    3.2,
    0,
    5.6,
    0,
    { bare: true },
  );

  // Everyone else's houses.
  const plain = [
    [-54, -12, -46, -4, 2],
    [-55, 0, -46, 5, 2],
    [-45, 0, -38, 5, 3],
    [-36.6, 0, -27, 5, 2],
    [-13.6, -4, -7.4, 4, 3],
    [3.6, -5, 9, 4, 2],
    [10, -5, 15.6, 4, 3],
    [30, -4, 37, 4, 2],
    [37.6, -6, 43.6, 4, 3],
  ] as const;
  const tints = ["#c9b28b", "#b7c0b0", "#d8c6a4", "#c8a98c", "#aebcc4", "#e0cdbd"];
  plain.forEach(([x0, z0, x1, z1, f], i) => {
    house(b, x0, z0, x1, z1, f, {
      sides: "s",
      tint: tints[i % 6],
      mat: i % 3 === 1 ? "brick" : "plaster",
      roof: i % 2 ? "x" : "z",
      roofTint: i % 2 ? "#5c6470" : "#8d5a44",
    });
  });
  const upper = [
    [-56, -28, -47, -18, 2],
    [-46, -29, -38, -19, 3],
    [-37, -28, -29, -18, 2],
    [-28, -28.6, -20, -19, 3],
    [-19, -28, -11.6, -18, 2],
    [12, -20.4, 19, -15, 1],
    [20, -28, 28, -18, 2],
  ] as const;
  upper.forEach(([x0, z0, x1, z1, f], i) => {
    house(b, x0, z0, x1, z1, f, {
      sides: "s",
      y: 4,
      tint: tints[(i + 2) % 6],
      mat: i % 3 === 0 ? "brick" : "plaster",
      roof: i % 2 ? "z" : "x",
      roofTint: i % 2 ? "#8d5a44" : "#5c6470",
    });
  });
  for (const x of [-50, -30, -12, 6, 26, 40]) {
    b.put("lamp", x, 0.08, 12);
    b.lamp(x, 4.2, 12, "#ffb46b", 1.5);
  }
  for (const x of [-26.4, 13, 28.6]) b.put("tree", x, 0, 8 + (x % 3), 0, { bare: true });
  // Where you've been, the lights are on. Where you haven't, it burns.
  for (const [id, p] of Object.entries(TOWN)) {
    if (lit(id)) b.lamp(p.x, p.y + 1.2, p.z + 5, "#ffd08a", 3);
    if (!burning.includes(id)) continue;
    b.place.solids.push({
      shape: "box",
      c: { x: p.x, y: p.y - 0.4, z: p.z },
      h: { x: 1.9, y: 0.15, z: 1.4 },
      yaw: 0,
      tip: 0,
      look: { mat: "planks", unseen: true },
      fuel: "wood",
      burns: "Y",
    });
    b.fire(p.x, p.y - 0.2, p.z, 3);
  }
  b.hydrant(-2, 0.1, 10.6, 60);
  b.track([-6, 0, 10], [4, 0, 10]);
  return b.done();
}
