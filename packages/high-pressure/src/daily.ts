/**
 * Tonight's alarm: a row of houses nobody has drawn, made from the date. The
 * same for everyone. Every seed in `daily-seeds.ts` has been played to the end
 * by a pilot (scripts/check-nights.ts), and the tests play a sample again.
 */
import { Build, type Hole } from "./build";
import { NIGHTS } from "./daily-seeds";
import type { FolkKind } from "./folk";
import type { ModelName } from "./models";
import type { Place } from "./place";
import { house, street, windows } from "./places/town";
import { Rng } from "./vec";

/** Alarm number 1 was 24 December 2026 (Kathmandu date). */
const FIRST = Date.UTC(2026, 11, 24);
const KTM = (5 * 60 + 45) * 60_000;

/** The date in Kathmandu, "2026-12-24". */
export function nightKey(now: number): string {
  return new Date(now + KTM).toISOString().slice(0, 10);
}
export function nightNumber(key: string): number {
  return Math.round((Date.parse(`${key}T00:00:00Z`) - FIRST) / 86_400_000) + 1;
}
export function nightSeed(key: string): number {
  const n = nightNumber(key) - 1;
  return NIGHTS[((n % NIGHTS.length) + NIGHTS.length) % NIGHTS.length];
}
export const nightPlace = (key: string): Place => makeNight(nightSeed(key), nightNumber(key));

const TWISTS = ["windy", "tank", "shells", "loft", "bucket", "still"] as const;
type Twist = (typeof TWISTS)[number];
const SAID: Record<Twist, string> = {
  windy: "Wind's up tonight. It'll jump the gaps.",
  tank: "There's a full water tank on one of those roofs. Knock it over.",
  shells: "Somebody up there has been saving fireworks. Of course they have.",
  loft: "Top floor boards are rotten. Too much water and they'll go.",
  bucket: "Helicopter's out. Fly up and knock the bucket when it passes.",
  still: "Quiet night. Quiet nights are the worst.",
};

const PEOPLE: { kind: FolkKind; names: string[]; calls: string[] }[] = [
  {
    kind: "granny",
    names: ["Mrs Ember", "Miss Fennel", "Great Aunt Ida"],
    calls: ["Mind the carpet.", "I was asleep, thank you."],
  },
  {
    kind: "baker",
    names: ["Mr Rusk", "Big Alma"],
    calls: ["I smelled toast.", "It wasn't me this time!"],
  },
  {
    kind: "driver",
    names: ["Old Tam", "Mr Pinch"],
    calls: ["Two minutes, I'm putting my boots on.", "Up here!"],
  },
  {
    kind: "builder",
    names: ["Mrs Trowel", "Young Mason"],
    calls: ["That wall's fine. That one isn't.", "Over here!"],
  },
  {
    kind: "sailor",
    names: ["Bosun Hake", "Admiral Pym"],
    calls: ["Abandon ship!", "Ahoy, small person!"],
  },
  {
    kind: "actor",
    names: ["Madame Orla", "The Great Rosalind"],
    calls: ["Darling, at last.", "Not my best side!"],
  },
  {
    kind: "pianist",
    names: ["Mr Quaver", "Professor Lind"],
    calls: ["Rather warm in here.", "In here, if you'd be so kind."],
  },
  { kind: "twin", names: ["Wick", "Tallow", "Pip"], calls: ["Can't catch me!", "Hee hee."] },
];
const CATS = ["Smudge", "Cinders", "Toast", "Ash", "Marmalade", "Soot"];

export function makeNight(seed: number, number = 0): Place {
  const r = new Rng(seed);
  const twist = r.pick(TWISTS);
  const skies = ["dusk", "night", "night", "dawn"] as const;
  const wind = twist === "windy" ? r.range(3, 4.5) * (r.next() < 0.5 ? -1 : 1) : r.range(-1.2, 1.2);
  const plan = Array.from({ length: 3 }, () => ({
    wide: r.range(10, 12.5),
    deep: r.range(9.5, 11.5),
    floors: r.next() < 0.45 ? 3 : 2,
    gap: r.range(1.6, 3.6),
  }));
  const total = plan.reduce((s, p) => s + p.wide + p.gap, 0);
  const b = new Build(`night-${seed}`, `Alarm ${number}`, "Tonight's alarm", {
    sky: r.pick(skies),
    lo: [-15, 0, -18],
    hi: [total + 9, 26, 15],
    wind: [wind, 0],
    start: [-8, 0.3, 6],
    yaw: -Math.PI / 2,
    par: 170,
    keep: 0.5,
    pace: twist === "windy" ? 0.55 : 0.6,
  });
  const p = b.place;
  street(b, -20, total + 16, 0, 12);
  b.box("cobble", [-20, -0.6, -22], [total + 16, 0, -1], { tint: "#8f8a80" });
  for (let x = -18, i = 0; x < total + 12; i++) {
    const w = r.range(9, 13);
    house(b, x, 13, x + w, 20, 2 + r.int(2), {
      mat: r.next() < 0.4 ? "brick" : "plaster",
      tint: r.pick(["#c9b28b", "#b7c0b0", "#d8c6a4", "#aebcc4", "#e0cdbd"]),
      roof: i % 2 ? "x" : "z",
      roofTint: r.pick(["#8d5a44", "#5c6470"]),
    });
    x += w + 0.6;
  }
  b.wall("brick", [-20, -17], [total + 16, -17], 0, 4.5);

  const roofs: { x0: number; x1: number; z0: number; y: number; wide: number }[] = [];
  const spots: { x: number; y: number; z: number; f: number; i: number }[] = [];
  const burn: { x: number; y: number; z: number; i: number; f: number }[] = [];
  const walls = ["#e7d3a8", "#c8553d", "#aebcc4", "#cfd6cf", "#d8a98c", "#8fa38f"];
  const kits: [ModelName, number][][] = [
    [
      ["bed", 0],
      ["wardrobe", 0],
      ["armchair", 2],
      ["trunk", 1],
    ],
    [
      ["table", 0],
      ["shelf", 0],
      ["counter", 0],
      ["chair", 2],
    ],
    [
      ["armchair", 0],
      ["shelf", 0],
      ["table", 1],
      ["luggage", 1],
    ],
    [
      ["crate", 0],
      ["sacks", 0],
      ["rack", 0],
      ["barrel", 0],
    ],
  ];
  let x = 0;
  plan.forEach((q, i) => {
    const x0 = x;
    const x1 = x + q.wide;
    const z0 = -q.deep;
    const tint = r.pick(walls);
    const mat = r.next() < 0.35 ? "brick" : "plaster";
    b.floor(r.next() < 0.5 ? "checker" : "parquet", [x0, z0], [x1, -0.2], 0.12, undefined, {
      thick: 0.5,
    });
    const upWest = r.next() < 0.5;
    for (let f = 0; f < q.floors; f++) {
      const y = f === 0 ? 0.12 : 0.12 + f * 4.1;
      const door: Hole = {
        at: q.wide / 2,
        wide: 1.7,
        low: 0,
        tall: 2.7,
        fill: "door",
        door: { open: r.next() < 0.5 },
      };
      const side = q.wide / 2 - 1.2;
      const front: Hole[] =
        f === 0
          ? [
              { at: side / 2 + 0.2, wide: 2.2, low: 0.8, tall: 2.1 },
              door,
              { at: q.wide - side / 2 - 0.2, wide: 2.2, low: 0.8, tall: 2.1 },
            ]
          : windows(0, q.wide, 3);
      b.shell(
        mat,
        [x0, z0],
        [x1, 0],
        y,
        4.1,
        {
          s: front,
          n: windows(0.6, q.wide - 0.6, 2),
          w: i > 0 ? windows(1.5, q.deep - 1.5, 1) : [],
          e: windows(1.5, q.deep - 1.5, 1),
        },
        { tint },
      );
      if (f > 0) {
        const hx = upWest ? x0 + 0.35 : x1 - 2.1;
        const rot = twist === "loft" && f === q.floors - 1 && i === 1;
        b.floor(
          "planks",
          [x0 + 0.3, z0 + 0.3],
          [x1 - 0.3, -0.3],
          y,
          [
            [hx, -8.1],
            [hx + 1.75, -2.6],
          ],
          { fuel: "wood", burns: "Y" },
        );
        if (rot) {
          // Mark the biggest piece as the rotten one.
          const k = p.solids.length;
          let big = k - 1;
          for (let j = k - 4; j < k; j++)
            if (p.solids[j].h.x * p.solids[j].h.z > p.solids[big].h.x * p.solids[big].h.z) big = j;
          p.solids[big].name = `boards-${i}`;
          p.weak.push({ solid: `boards-${i}`, holds: 190 });
        }
        const sx = hx + 0.87;
        b.stairs("planks", [sx, y - 4.1, -1.2], [sx, y, -8], 1.45, {
          fuel: "wood",
          tint: "#a7825b",
        });
      }
      b.room(`h${i}f${f}`, [x0 + 0.2, y, z0 + 0.2], [x1 - 0.2, y + 3.9, -0.2], 0.25);
      b.lamp((x0 + x1) / 2, y + 3.4, z0 / 2, "#ffd09a", 0.8);
      // Furniture down the side away from the stairs, and along the back.
      const kit = r.pick(kits);
      const fx = upWest ? x1 - 1.2 : x0 + 1.2;
      const places: [number, number, number][] = [
        [(x0 + x1) / 2 + (upWest ? 0.6 : -0.6), z0 + 0.95, 0],
        [fx + (upWest ? -0.4 : 0.4), z0 + 1.6, 0],
        [fx, -4.4, upWest ? 3 : 1],
        [fx + (upWest ? -0.3 : 0.3), -1.9, 2],
      ];
      places.forEach(([px, pz, turn], k) => {
        if (r.next() < 0.12) return;
        const [m, t] = kit[k];
        const wideOne = m === "counter" || m === "rack" || m === "table" || m === "shelf";
        b.put(
          m,
          wideOne && k === 1 ? px - (upWest ? 0.4 : -0.4) : px,
          y,
          k === 1 ? pz + 1.4 : pz,
          (turn + t) % 4,
        );
        burn.push({ x: px, y: y + 0.8, z: k === 1 ? pz + 1.4 : pz, i, f });
      });
      if (r.next() < 0.7)
        b.put("drape", x0 + q.wide / 6, y + 0.75, -0.42, 2, {
          tint: r.pick(["#8f2430", "#7c8f5a", "#3d4f6b"]),
        });
      spots.push(
        { x: (x0 + x1) / 2 + (upWest ? 0.4 : -0.4), y, z: -3.4, f, i },
        { x: (x0 + x1) / 2 + (upWest ? 1.2 : -1.2), y, z: -6.4, f, i },
      );
    }
    // A flat roof with a kerb.
    const top = 0.12 + q.floors * 4.1;
    b.box("tin", [x0 - 0.2, top, z0 - 0.2], [x1 + 0.2, top + 0.22, 0.2], { tint: "#6d7a76" });
    for (const [a, c, d, e] of [
      [x0 - 0.2, z0 - 0.2, x1 + 0.2, z0 + 0.05],
      [x0 - 0.2, -0.05, x1 + 0.2, 0.2],
    ])
      b.box(mat, [a, top + 0.22, c], [d, top + 0.62, e], { tint });
    b.put("chimney", upWest ? x1 - 1.2 : x0 + 1.2, top + 0.22, z0 + 1.4);
    roofs.push({ x0, x1, z0, y: top + 0.22, wide: q.wide });
    if (r.next() < 0.6)
      b.put("awning", (x0 + x1) / 2, 3.2, 0.55, 0, {
        tint: r.pick(["#b4443a", "#2f7f77", "#d9a52c"]),
      });
    if (i < 2) {
      b.put("lamp", x1 + q.gap / 2, 0.12, 1.2);
      b.lamp(x1 + q.gap / 2, 4.3, 1.2);
    }
    x = x1 + q.gap;
  });

  // Twists on the roofs.
  const mid = roofs[1];
  if (twist === "tank") {
    b.put("watertank", (mid.x0 + mid.x1) / 2, mid.y, mid.z0 / 2);
    p.tanks.push({
      at: { x: (mid.x0 + mid.x1) / 2, y: mid.y + 1.7, z: mid.z0 / 2 },
      lo: { x: mid.x0 - 1, y: -1, z: mid.z0 - 1 },
      hi: { x: mid.x1 + 1, y: mid.y + 1, z: 1 },
      hint: "Water tank",
    });
  } else if (twist === "shells") {
    const at = roofs[r.int(3)];
    const cols = ["#ff5a3c", "#ffd23c", "#5ad1ff", "#7dff6a"];
    for (let k = 0; k < 4; k++) {
      const sx = at.x0 + 2.2 + (k / 3) * (at.wide - 4.4);
      b.put("mortar", sx, at.y, -3 - (k % 2) * 2);
      p.shells.push({
        at: { x: sx, y: at.y + 1.25, z: -3 - (k % 2) * 2 },
        fuse: 7 + k,
        power: 1.5,
        colour: cols[k],
      });
    }
    b.put("rockets", (at.x0 + at.x1) / 2, at.y, -7, 0);
  } else if (twist === "bucket") {
    const y = Math.max(...roofs.map((q) => q.y)) + 4.6;
    p.tanks.push({
      at: { x: -8, y, z: -5 },
      lo: { x: 0, y: 0, z: 0 },
      hi: { x: 0, y: 0, z: 0 },
      tour: roofs
        .map((q) => ({ x: (q.x0 + q.x1) / 2, y, z: -5 }))
        .concat([
          { x: total + 4, y, z: -9 },
          { x: total / 2, y: y + 0.5, z: -13 },
          { x: -6, y, z: -9 },
        ]),
      hint: "Bucket",
    });
  }
  if (twist === "windy")
    p.gusts.push({ v: { x: wind * 1.8, y: 0, z: 0 }, every: 12, lasts: 2.4, above: 7 });

  b.put("engine", -16.6, 0, 9.4, 1)
    .put("barrel", -3, 0.12, 1)
    .put("tree", total + 5, 0.1, 10)
    .put("cart", -2.4, 0.12, -4, 0)
    .put("bench", total / 2, 0.12, 11.2, 2);
  b.hydrant(-4.6, 0.12, 2.3, 50)
    .hydrant(plan[0].wide + plan[0].gap / 2, 0.12, 2.4, 46)
    .hydrant(total - 0.6, 0.12, 2.4, 50);
  b.track([-10, 0, 5.4], [total + 6, 0, 5.4]);

  // Who's in.
  const crowd = r.shuffle([...PEOPLE]);
  const homes = r.shuffle([...spots]);
  const n = 3 + r.int(2);
  const taken: typeof spots = [];
  for (let k = 0; k < n; k++) {
    const s = homes[k];
    const who = crowd[k];
    taken.push(s);
    p.folk.push({
      kind: who.kind,
      at: { x: s.x, y: s.y, z: s.z },
      name: r.pick(who.names),
      calls: who.calls,
    });
  }
  const names = r.shuffle([...CATS]);
  const cats = 1 + r.int(3);
  for (let k = 0; k < cats; k++) {
    const q = roofs[(k + r.int(3)) % 3];
    const cx = q.x0 + r.range(3, q.wide - 3);
    p.folk.push({
      kind: "cat",
      at: { x: cx, y: q.y, z: -r.range(2, 4) - k },
      name: names[k],
      calls: ["Miaow."],
      perches: [
        { x: cx, y: q.y, z: -3 - k },
        { x: cx + 1.4, y: q.y, z: -5.6 },
      ],
    });
  }
  const shy = roofs[r.int(3)];
  p.folk.push({
    kind: "tortoise",
    at: { x: shy.x1 - 1.4, y: 0.05, z: shy.z0 - 2.2 },
    name: "Mr Bunting",
    calls: ["..."],
    secret: true,
  });

  // Where it starts: not on top of anyone.
  const clear = burn.filter((q) =>
    taken.every((s) => Math.hypot(s.x - q.x, s.z - q.z) > 2.2 || Math.abs(s.y - q.y) > 2.5),
  );
  const pool = r.shuffle(clear.length >= 6 ? clear : [...burn]);
  const first = pool.splice(0, 3);
  for (const q of first) b.fire(q.x, q.y, q.z, 1.7);
  b.fire(-2.4, 1, -4, 1.5);
  const wave = (k: number, saved: number, time: number, text: string) => {
    const at = pool.splice(0, k);
    if (at.length > 0)
      b.wave(
        saved,
        time,
        text,
        at.map((q) => [q.x, q.y, q.z, 1.7]),
      );
  };
  wave(2, 2, 70, "Two more windows lit up, and not by lamps.");
  wave(2, 4, 125, "It's behind you as well now.");
  for (let k = 0; k < 4; k++) {
    const s = homes[(n + k) % homes.length];
    p.loose.push({
      model: r.pick(["ball", "bucket", "hat", "bottle", "case"]),
      at: { x: s.x + 1.6, y: s.y + 0.5, z: s.z + 0.8 },
      r: 0.22,
      heavy: 0.6,
    });
  }
  p.lines.push(
    { on: "start", who: "Station", text: SAID[twist] },
    { on: "end", who: "Station", text: "All out. Go to bed. Same time tomorrow." },
  );
  return b.done();
}
