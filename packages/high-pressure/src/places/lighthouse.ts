import { Build } from "../build";

/** The last call: the one to save is the fire. */
export function lighthouse() {
  const b = new Build("lighthouse", "The Old Light", "The lighthouse, dark for thirty years", {
    sky: "storm",
    lo: [-26, 0, -26],
    hi: [22, 40, 20],
    start: [-15, 1.7, 14],
    yaw: -0.8,
    sea: -0.4,
    par: 130,
    keep: 0,
  });
  // Rocks out to the point.
  const rock = (x: number, z: number, r: number, top: number) =>
    b.cyl("stone", [x, -3, z], r, top + 3, { tint: "#77736c" });
  b.box("stone", [-22, -3, 11], [-10, 1.4, 18], { tint: "#8d877b" });
  rock(-7.6, 11.6, 1.7, 1.3);
  rock(-3.4, 9, 1.5, 2);
  rock(0.8, 10.4, 1.4, 1.5);
  rock(4.6, 7.4, 1.8, 2.4);
  b.cyl("stone", [0, -3, -4], 9.4, 6, { tint: "#8d877b" });
  // Keeper's cottage.
  b.box("plaster", [-6.8, 3, -9.6], [-2.6, 5.8, -5.6], { tint: "#e8e0cd" });
  b.gable("slate", [-6.8, -9.6], [-2.6, -5.6], 5.8, 1.5, "x", { tint: "#5c6470" });
  b.gableEnd("plaster", [-6.65, -9.6], [-6.65, -5.6], 5.8, 1.5, { tint: "#e8e0cd" }).gableEnd(
    "plaster",
    [-2.75, -9.6],
    [-2.75, -5.6],
    5.8,
    1.5,
    { tint: "#e8e0cd" },
  );
  b.place.props.push(
    { model: "front:door", at: { x: -4.7, y: 3, z: -5.6 }, yaw: 0, scale: 1 },
    { model: "front:window", at: { x: -2.6, y: 3.9, z: -7.6 }, yaw: Math.PI / 2, scale: 1 },
  );
  // The tower: stacked drums, each a little slimmer.
  const cx = 2;
  const cz = -5;
  for (let i = 0; i < 6; i++)
    b.cyl("painted", [cx, 3 + i * 4, cz], 3.1 - i * 0.16, 4, {
      tint: i % 2 ? "#b23a30" : "#ece6d8",
    });
  // Steps winding up outside: ledges, a hop apart.
  const ledge = (i: number) => {
    const a = i * 0.8 + 1.1;
    const y = 4.4 + i * 1.9;
    const r = 3.1 - Math.min(5, Math.floor((y - 3) / 4)) * 0.16;
    const x = cx + Math.cos(a) * (r + 0.85);
    const z = cz + Math.sin(a) * (r + 0.85);
    b.box("stone", [x - 0.95, y - 0.22, z - 0.95], [x + 0.95, y, z + 0.95], { tint: "#a8a196" });
    return { x, y, z };
  };
  const steps = Array.from({ length: 12 }, (_, i) => ledge(i));
  // Gallery and lamp room.
  b.cyl("stone", [cx, 27, cz], 4.3, 0.35, { tint: "#a8a196" });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.39;
    b.cyl("steel", [cx + Math.cos(a) * 1.9, 27.35, cz + Math.sin(a) * 1.9], 0.08, 3.1, {
      tint: "#33403c",
    });
  }
  b.cyl("steel", [cx, 27.35, cz], 0.8, 0.7, { tint: "#8a6b35" });
  b.cyl("steel", [cx, 30.45, cz], 2.5, 0.3, { tint: "#33403c" });
  b.place.props.push(
    { model: "lens", at: { x: cx, y: 28.05, z: cz }, yaw: 0, scale: 1 },
    { model: "cupola", at: { x: cx, y: 30.75, z: cz }, yaw: 0, scale: 1 },
  );

  // Braziers the keeper left: the only warm places tonight.
  const brazier = (x: number, y: number, z: number) => {
    b.place.props.push({ model: "brazier", at: { x, y, z }, yaw: 0, scale: 1 });
    b.cyl("steel", [x, y, z], 0.34, 0.85, { unseen: true, fuel: "wood", burns: "Y" });
    b.fire(x, y + 0.85, z, 0.5);
    b.lamp(x, y + 1.6, z, "#ff9a4d", 0.5);
    return { x, y: y + 0.85, z };
  };
  const warmth = [
    brazier(-12, 1.4, 12.4),
    brazier(-3.4, 2, 9),
    brazier(4.9, 2.4, 7),
    brazier(-2, 3, -0.4),
    brazier(steps[3].x, steps[3].y, steps[3].z),
    brazier(steps[7].x, steps[7].y, steps[7].z),
    brazier(steps[11].x, steps[11].y, steps[11].z),
  ];
  b.hydrant(-13.6, 1.4, 16, 60).hydrant(-4.4, 3, 1.4, 60);
  b.track([-20, 1.4, 15], [-12, 1.4, 15]);
  const p = b.place;
  p.finale = { lamp: { x: cx, y: 28.4, z: cz }, warmth };
  p.wind = { x: 2, y: 0, z: 0 };
  p.gusts.push({ v: { x: 6, y: 0, z: 0 }, every: 10, lasts: 2, above: 12 });
  p.folk.push(
    {
      kind: "spark",
      at: { x: -14.4, y: 1.4, z: 12.6 },
      name: "the salamander",
      calls: ["Prrt?", "Brrr."],
    },
    {
      kind: "tortoise",
      at: { x: -5.6, y: 3, z: -11.4 },
      name: "Mr Bunting",
      calls: ["..."],
      secret: true,
    },
  );
  p.lines.push(
    {
      on: "start",
      who: "Station",
      text: "It needs a fire that never goes out. There's one place in town. Pick it up, and for once, don't get it wet.",
    },
    {
      on: "near",
      at: warmth[1],
      r: 3,
      who: "Station",
      text: "Let it sit by the braziers. And mind where your jet points: those are the good kind of fire.",
    },
    {
      on: "near",
      at: warmth[5],
      r: 3,
      who: "Station",
      text: "Nearly there. It's looking up. It can smell the lamp oil.",
    },
  );
  return b.done();
}
