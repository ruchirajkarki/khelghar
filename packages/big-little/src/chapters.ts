/** The six chapters. Every beat carries the way through it, which the tests walk. */
import { Cat, Duel, Ride, Runner } from "./actors";
import type { Beat, Chapter, Game, Way } from "./game";
import type { P3 } from "./path";
import { ATTIC } from "./places/attic";
import { BAKERY } from "./places/bakery";
import { CLOCK } from "./places/clock";
import { DUCK } from "./places/duck";
import { GUTTER, LEAF_ROCKS } from "./places/gutter";
import { CAROUSEL, COVE, LIGHT, PIER } from "./places/shore";
import { GREEN, PAVE, ROAD, streetY } from "./town";
import { BODY, HUGE, NORMAL, TINY } from "./tuning";
import { block, box, F, type Shape, slope } from "./world";

const w = (x: number, z: number, more: Partial<Way> = {}): Way => ({ x, z, ...more });

/** The same way, but small all along. */
const small = (list: Way[]): Way[] => list.map((q) => ({ size: TINY, ...q }));

/** Run something down: the simulated players simply go for it. */
const after = (g: Game): Way[] => {
  const r = g.runner;
  if (!r) return [];
  // Something tiny a long way off is quicker reached on longer legs.
  const far = Math.hypot(r.x - g.hero.x, r.z - g.hero.z) > 1.7;
  return [w(r.x, r.z, { size: r.leg.size === TINY && far && r.y > 1.3 ? NORMAL : r.leg.size })];
};

const caught = (g: Game) => {
  if (!g.runner?.caught) return false;
  g.runner = null;
  return true;
};

const duelOver = (g: Game) => {
  if (!g.duel?.beaten || g.duel.t < 1.6) return false;
  return true;
};

const say = (at: P3, from: P3, time: number, who: string, text: string) => ({
  at,
  from,
  time,
  who,
  text,
});

// --- 1. The borrowed whistle ---------------------------------------------------

/** A toy brick, blown up to block the street: solid, but for a slot at the foot. */
function brick(z: number, tall: number, slot: boolean): Shape[] {
  const y = streetY(z) - 0.6;
  const top = streetY(z) + tall;
  if (!slot) return [box(-4.5, 4.5, y, top, z - 0.7, z + 0.7, F.SHEER, "brick")];
  return [
    box(-4.5, -0.2, y, top, z - 0.7, z + 0.7, F.SHEER, "brick"),
    box(0.2, 4.5, y, top, z - 0.7, z + 0.7, F.SHEER, "brick"),
    box(-0.2, 0.2, streetY(z) + 0.5, top, z - 0.7, z + 0.7, F.SHEER, "brick"),
  ];
}

const leaf = () =>
  new Ride({
    id: "leaf",
    m: "leaf",
    path: [
      [-24.15, GUTTER.water, GUTTER.mid],
      [-27, GUTTER.water, GUTTER.mid],
      [-31, GUTTER.water, GUTTER.mid + 0.02],
      [-35, GUTTER.water, GUTTER.mid - 0.02],
      [-39.5, GUTTER.water + 0.02, GUTTER.mid],
    ],
    speed: 1.05,
    wide: 0.12,
    tall: 0,
    rocks: LEAF_ROCKS.map(
      ([x, z, r]) => [-24.15 - x, GUTTER.mid - z, 0, r] as [number, number, number, number],
    ),
    puffs: 4,
    seat: 0.012,
    radius: 0.045,
  });

const ring = (cx: number, cz: number, rx: number, rz: number, y: number, n = 12, from = 0): P3[] =>
  Array.from({ length: n }, (_, i) => {
    const a = from + (i / n) * Math.PI * 2;
    return [cx + Math.sin(a) * rx, y, cz + Math.cos(a) * rz] as P3;
  });

const one: Chapter = {
  id: "whistle",
  number: 1,
  title: "The borrowed whistle",
  about: "Something shiny on the kerb of Fish Street, after the rain.",
  light: "morning",
  start: { x: -9.5, y: ROAD, z: 17, size: NORMAL, face: -Math.PI / 2 },
  allowed: [false, true, false],
  gold: 150,
  silver: 230,
  areas: ["gutter"],
  setup(g) {
    g.add("bell", "bell", 0, 3.72, 27.5);
    g.add("whistle", "whistle", -15.2, PAVE, 9.8);
  },
  beats: [
    {
      id: "whistle",
      say: "Something shines by the gutter",
      goal: { x: -15.2, y: PAVE, z: 9.9, r: 0.7 },
      route: [w(-14.6, 12.5), w(-15.2, 10)],
      end(g) {
        g.drop("whistle");
        g.hero.allowed = [true, false, false];
        g.hero.place(-15.3, GUTTER.bed + 0.25, GUTTER.mid, TINY);
        g.hero.shown = BODY[NORMAL].h;
        g.hero.vx = -0.5;
        g.hero.face = -Math.PI / 2;
        g.say("size", {
          from: NORMAL,
          to: TINY,
          dart: false,
          air: true,
          x: -15.3,
          y: 1.2,
          z: GUTTER.mid,
          first: true,
        });
      },
    },
    {
      id: "canyon",
      say: "Follow the water",
      save: { x: -15.5, y: GUTTER.bed + 0.1, z: GUTTER.mid, size: TINY, face: -Math.PI / 2 },
      goal: { x: -19.3, y: GUTTER.bed + 0.14, z: GUTTER.mid, r: 0.12, tall: 0.08 },
      route: [
        w(-16.3, 10.2),
        w(-17.35, 10.24),
        w(-17.62, 10.2, { jump: true }),
        w(-18.6, 10.24),
        w(-19.1, 10.2),
        w(-19.3, 10.18, { y: 1.14 }),
      ],
    },
    {
      id: "stones",
      say: "Cross the wash-out",
      save: { x: -19.3, y: GUTTER.bed + 0.15, z: GUTTER.mid, size: TINY, face: -Math.PI / 2 },
      goal: { x: -23.75, y: GUTTER.bed + 0.06, z: 10.08, r: 0.1, tall: 0.09 },
      route: [
        w(-19.34, 10.14, { near: 0.04, y: 1.14 }),
        w(-19.75, 10.12, { jump: true, y: 1.09 }),
        w(-20.1, 10.26, { jump: true, y: 1.1 }),
        w(-20.45, 10.12, { jump: true, y: 1.115 }),
        w(-20.8, 10.17, { jump: true, y: 1.145, near: 0.07 }),
        w(-21.25, 10.24, { y: 1.145, near: 0.04 }),
        w(-21.45, 10.24, { y: 1.14 }),
        w(-22.0, 10.14, { jump: true, y: 1.1, touch: true, near: 0.09 }),
        w(-22.5, 10.18, { y: 1.24, near: 0.06 }),
        w(-23.0, 10.2),
        w(-23.4, 10.12),
        w(-23.72, 10.08, { y: 1.06, jump: true }),
      ],
    },
    {
      id: "leaf",
      say: "Ride the leaf. Mind the stones",
      save: { x: -23.75, y: GUTTER.bed + 0.08, z: 10.08, size: TINY, face: -Math.PI / 2 },
      begin(g) {
        g.add("leaf", "leaf", -24.15, GUTTER.water, GUTTER.mid);
      },
      again(g) {
        g.add("leaf", "leaf", -24.15, GUTTER.water, GUTTER.mid);
      },
      tick(g) {
        const h = g.hero;
        const at = g.things.get("leaf");
        if (!g.ride && at && Math.hypot(h.x - at.x, h.z - at.z) < 0.13 && h.mode !== "held") {
          g.drop("leaf");
          g.mount(leaf());
          g.n.leaf = 1;
        }
        return g.n.leaf === 1 && !g.ride && g.out <= 0 && h.x < -39;
      },
      route: [w(-24.15, 10.18)],
    },
    {
      id: "grow",
      say: "Blow again, the other way: grow",
      save: { x: -40.3, y: GUTTER.bed + 0.1, z: GUTTER.mid, size: TINY, face: -Math.PI / 2 },
      begin(g) {
        g.hero.allowed = [true, true, false];
      },
      tick: (g) => g.hero.size === NORMAL && g.hero.mode === "ground",
      route: [w(-40.4, GUTTER.mid), w(-40.9, GUTTER.mid, { size: NORMAL })],
    },
    {
      id: "thief",
      say: "Somebody else has a whistle. After him!",
      save: { x: -40.5, y: PAVE, z: 11.5, size: NORMAL, face: Math.PI / 2 },
      cut: say(
        [0, 3, 27.5],
        [-6, 3.4, 20],
        4,
        "The man in the straw hat",
        "One harbour bell. It will look splendid on the shelf.",
      ),
      begin(g) {
        const b = g.things.get("bell");
        if (b) {
          b.from = 1;
          b.s = 0.05;
          b.y = 1.9;
        }
        g.say("shrinkthing", { x: 0, y: 3.4, z: 27.5 });
        g.n.leg = 0;
        g.runner = new Runner({
          path: [
            [1, ROAD, 26],
            [2, ROAD, 18],
            [1, ROAD, 8],
            [0, ROAD, 0],
            [0, streetY(-14), -14],
            [0, streetY(-30), -30],
            [0, GREEN, -51],
          ],
          closed: false,
          size: NORMAL,
          m: "trike",
          tall: 1.7,
          near: 1.02,
          far: 0.5,
          grab: -1,
          drop: 2.4,
        });
      },
      tick(g) {
        // As he passes, a toy brick from his pocket fills the street.
        if (g.runner && g.runner.s > 42 && !g.things.has("brick1")) {
          g.add("brick1", "toyarch", 0, streetY(-9.5), -9.5, {
            shape: brick(-9.5, 7, true),
            from: 0.05,
          });
          g.say("growthing", { x: 0, y: streetY(-9.5), z: -9.5 });
        }
        return g.hero.z < 0.5 && Math.abs(g.hero.x) < 5 && g.things.has("brick1");
      },
      goal: { x: 0, y: ROAD, z: 0, r: 0.1 },
      route: [w(-30, 13.5), w(-14, 13.5), w(-3, 9), w(0, 1), w(0, -1, { near: 0.6 })],
    },
    {
      id: "slot",
      say: "Run at the gap and shrink. You keep your speed",
      save: { x: 0, y: ROAD, z: 4, size: NORMAL, face: Math.PI },
      goal: { x: 0, y: streetY(-12.5), z: -12.6, r: 1.6 },
      route: [
        w(0, 1),
        w(0, -11, { size: TINY, at: 0.62, near: 0.3 }),
        w(0, -12.5, { size: NORMAL, near: 0.8 }),
      ],
      end(g) {
        g.add("brick2", "toywall", 0, streetY(-27.5), -27.5, {
          shape: brick(-27.5, 5.2, false),
          from: 0.05,
        });
        g.say("growthing", { x: 0, y: streetY(-27.5), z: -27.5 });
      },
    },
    {
      id: "over",
      say: "No gap in this one. Go big",
      save: { x: 0, y: streetY(-13), z: -13, size: NORMAL, face: Math.PI },
      begin(g) {
        g.hero.allowed = [true, true, true];
      },
      goal: { x: 0, y: streetY(-34), z: -35, r: 4 },
      route: [
        w(0, -17, { size: HUGE }),
        w(0, -23.5, { near: 1 }),
        w(0, -34, { jump: true, near: 3 }),
      ],
    },
    {
      id: "green1",
      say: "Tip him off his tricycle: run him down, big",
      save: { x: 0, y: GREEN, z: -46, size: HUGE, face: Math.PI },
      begin: (g) => trike(g, HUGE),
      again: (g) => trike(g, HUGE),
      tick: caught,
      route: after,
    },
    {
      id: "green2",
      say: "He's gone small. So can you",
      save: { x: 0, y: GREEN, z: -52, size: NORMAL, face: Math.PI },
      begin: (g) => trike(g, TINY),
      again: (g) => trike(g, TINY),
      tick: caught,
      route: after,
    },
    {
      id: "green3",
      say: "Now hand it over",
      begin: (g) => trike(g, NORMAL),
      again: (g) => trike(g, NORMAL),
      tick: caught,
      route: after,
    },
    {
      id: "bell",
      say: "Hang the bell back on the quay",
      save: { x: 0, y: GREEN, z: -52, size: NORMAL, face: 0 },
      cut: say(
        [0, GREEN + 1, -56],
        [5, GREEN + 2, -50],
        3.4,
        "The man in the straw hat",
        "Mimms. Osbert Mimms. You'll hear the name again, and it will be louder.",
      ),
      begin(g) {
        g.drop("brick1");
        g.drop("brick2");
      },
      goal: { x: 0, y: ROAD, z: 25, r: 2.6 },
      route: [w(0, -45, { size: HUGE }), w(0, -10), w(0, 8), w(0, 23.5, { near: 1.5 })],
      end(g) {
        g.add("bell", "bell", 0, 3.72, 27.5, { from: 0.05 });
        g.say("bellring", { x: 0, y: 3.4, z: 27.5 });
      },
    },
  ],
};

function trike(g: Game, size: 0 | 1 | 2) {
  const y = GREEN;
  if (size === HUGE)
    g.runner = new Runner({
      path: [
        [0, y, -53.5],
        [10, y, -53],
        [19, y, -55],
        [21, y, -70],
        [20, y, -86],
        [21, y, -70],
        [18, y, -54],
        [6, y, -53],
        [-8, y, -53.5],
        [-19, y, -56],
        [-20.5, y, -72],
        [-20, y, -86],
        [-21, y, -72],
        [-18, y, -54],
      ],
      closed: true,
      size: HUGE,
      m: "trike",
      tall: 1.7,
      near: 0.62,
      far: 0.4,
      grab: 0.36,
      drop: 0,
    });
  else if (size === TINY)
    g.runner = new Runner({
      path: ring(1.5, -54.4, 1.6, 0.9, y, 12),
      closed: true,
      size: TINY,
      m: "trike",
      tall: 0.085,
      near: 0.84,
      far: 0.45,
      grab: 1.4,
      drop: 2.1,
    });
  else
    g.runner = new Runner({
      path: ring(0, -53.6, 8, 2, y, 14, 2),
      closed: true,
      size: NORMAL,
      m: "mimmsrun",
      tall: 1.8,
      near: 0.9,
      far: 0.5,
      grab: 0.85,
      drop: 2.1,
    });
}

// --- 2. The cake thief -----------------------------------------------------------

const onRail = (g: Game) => g.hero.y > 3.2 && g.hero.mode === "ground";

const two: Chapter = {
  id: "bakery",
  number: 2,
  title: "A slice of the wedding",
  about: "The baker's door is locked, and the wedding cake has gone very quiet.",
  light: "noon",
  start: { x: -2, y: ROAD, z: 7, size: NORMAL, face: -Math.PI / 2 },
  allowed: [true, true, true],
  gold: 170,
  silver: 260,
  areas: ["bakery"],
  setup(g) {
    g.add("cake", "cake", BAKERY.cake.x, BAKERY.cake.y, BAKERY.cake.z);
    g.cat = new Cat(
      [
        [-5.6, BAKERY.floor, -2.4],
        [-6.2, BAKERY.floor, -5.4],
        [-6.6, BAKERY.floor, -7.8],
        [-8.6, BAKERY.floor, -7.7],
        [-9.6, BAKERY.floor, -7.0],
        [-7.1, BAKERY.floor, -5.2],
        [-7.0, BAKERY.floor, -3.4],
        [-9.0, BAKERY.floor, -2.4],
        [-7.4, BAKERY.floor, -1.9],
      ],
      {
        x0: BAKERY.x0,
        x1: BAKERY.x1,
        z0: BAKERY.z0,
        z1: BAKERY.z1,
        y0: BAKERY.floor - 0.1,
        y1: 1.6,
      },
      [
        [-9.6, -4.0, 0.2],
        [-6.55, -1.35, 0.32],
        [-13.2, -5, 0.4],
        [-8.1, -4.62, 0.12],
      ],
    );
  },
  beats: [
    {
      id: "flap",
      say: "Locked. But the cat has a door of its own",
      goal: { x: -6.5, y: BAKERY.floor, z: -1.3, r: 0.35 },
      need: TINY,
      route: [w(-6.5, 4.5, { near: 0.12 }), w(-6.5, -1.2, { size: TINY, at: 0.6, near: 0.2 })],
    },
    {
      id: "floor",
      say: "Cross the floor and climb the cloth. Quietly",
      save: { x: -6.5, y: BAKERY.floor + 0.02, z: -1.3, size: TINY, face: Math.PI },
      cut: say([-6.2, 1.4, -5], [-6.6, 1.36, -1.1], 2.6, "", "Admiral, the bakery cat."),
      goal: { x: -8.1, y: 2, z: -4.9, r: 0.35, tall: 0.12 },
      need: TINY,
      tick: hush,
      route: small([
        w(-7.2, -2.8),
        w(-7.9, -4.2),
        w(-8.1, -4.6, { near: 0.06 }),
        w(-8.1, -4.95, { y: 2 }),
      ]),
    },
    {
      id: "table",
      say: "Something is moving by the cake",
      save: { x: -8.05, y: 2.02, z: -4.95, size: TINY, face: -Math.PI / 2 },
      goal: { x: BAKERY.cake.x + 0.24, y: 2, z: BAKERY.cake.z + 0.1, r: 0.12, tall: 0.12 },
      need: TINY,
      tick: hush,
      route: small([
        w(-8.62, -4.95),
        w(-8.98, -5.12, { near: 0.05 }),
        w(-9.12, -5.32, { y: 2.19 }),
        w(-9.33, -5.5, { y: 2.1 }),
        w(-9.62, -5.5),
        w(-9.72, -5.52, { near: 0.05 }),
        w(-9.99, -5.5, { when: (g) => pinClear(g, 0), near: 0.05 }),
        w(-10.26, -5.36, { when: (g) => pinClear(g, 1), near: 0.05 }),
        w(-10.37, -5.3, { jump: true, y: 2.016 }),
        w(-10.47, -5.45, { jump: true, y: 2.016 }),
        w(-10.57, -5.6, { jump: true, y: 2.016 }),
        w(-10.68, -5.55),
      ]),
    },
    {
      id: "top",
      say: "Climb the cake",
      save: { x: -10.66, y: 2.02, z: -5.5, size: TINY, face: -Math.PI / 2 },
      goal: { x: BAKERY.cake.x, y: BAKERY.cake.y + 0.35, z: BAKERY.cake.z, r: 0.06, tall: 0.05 },
      need: TINY,
      tick: hush,
      route: small([w(-10.78, -5.55), w(-10.9, -5.6, { y: 2.38 })]),
    },
    {
      id: "steam",
      say: "The door key is on the high shelf. Hold jump in the steam",
      save: { x: -10.66, y: 2.02, z: -5.5, size: TINY, face: -Math.PI / 2 },
      cut: say(
        [BAKERY.key[0], 2.75, BAKERY.key[2]],
        [-6.6, 3.1, -4.4],
        2.6,
        "",
        "The key. Somebody put it where nobody could reach.",
      ),
      begin(g) {
        g.add("key", "key", ...BAKERY.key);
      },
      goal: { x: -10.9, y: 3.225, z: -5.975, r: 0.2, tall: 0.1 },
      need: TINY,
      tick: hush,
      route: small([
        w(-10.95, -5.86, { near: 0.08 }),
        w(-11.1, -5.95, { jump: "far", y: 3.42, near: 0.15, touch: true }),
        w(-10.95, -5.975, { y: 3.225, near: 0.1 }),
      ]),
    },
    {
      id: "rail",
      say: "Along the pans, and off the end. The kettle's boiling",
      save: { x: -11.0, y: 3.24, z: -5.975, size: TINY, face: Math.PI / 2 },
      goal: { x: BAKERY.key[0], y: BAKERY.key[1], z: BAKERY.key[2], r: 0.16, tall: 0.14 },
      need: TINY,
      tick: hush,
      route: small([
        w(-10.95, -5.86, { near: 0.08, skip: onRail }),
        w(-11.1, -5.95, { jump: "far", y: 3.42, near: 0.15, touch: true, skip: onRail }),
        w(-10.95, -5.975, { y: 3.225, near: 0.1, skip: onRail }),
        w(-10.68, -5.975, { near: 0.04, y: 3.225 }),
        w(-10.35, -5.975, { jump: true, y: 3.225, near: 0.08 }),
        w(-9.88, -5.975, { near: 0.04, y: 3.225 }),
        w(-9.55, -5.975, { jump: true, y: 3.225, near: 0.08 }),
        w(-9.13, -5.975, { near: 0.04, y: 3.225 }),
        w(-8.8, -5.975, { jump: true, y: 3.225, near: 0.08 }),
        w(-8.43, -5.975, { near: 0.04, y: 3.225 }),
        w(-8.1, -5.975, { jump: true, y: 3.225, near: 0.08 }),
        w(-7.68, -5.975, { near: 0.05, y: 3.225 }),
        w(-6.5, -5.98, { jump: "far", y: 3.3, near: 0.25, touch: true }),
        w(BAKERY.key[0], BAKERY.key[2] - 0.12, { jump: "far", y: BAKERY.key[1], near: 0.12 }),
        w(BAKERY.key[0], BAKERY.key[2]),
      ]),
      end(g) {
        g.drop("key");
        g.say("key", { x: BAKERY.key[0], y: BAKERY.key[1], z: BAKERY.key[2] });
      },
    },
    {
      id: "chase",
      say: "A tin soldier has the cake. Out to the square!",
      save: { x: -8.6, y: BAKERY.floor + 0.02, z: -3.2, size: NORMAL, face: 0 },
      cut: say(
        [-6.5, 2.2, 1],
        [-7.2, 2.4, -4.2],
        3,
        "Osbert Mimms",
        "Major! Forward march, and mind the icing.",
      ),
      begin(g) {
        g.drop("cake");
        g.open("bakerydoor");
        g.say("door", { x: -6.5, y: 2, z: -0.7 });
        for (const s of g.town.build.shapes)
          if (s.tag === "cake" || s.tag === "cakestand") s.off = true;
        g.add("cakepocket", "cake", -1.5, ROAD, 13, { s: 0.6 });
      },
      goal: { x: -6.2, y: ROAD, z: 4.5, r: 2.2 },
      route: [
        w(-5.6, -4.6, { near: 0.3 }),
        w(-6.2, -3.4, { size: NORMAL }),
        w(-6.5, -2.2, { near: 0.25 }),
        w(-6.5, 0.6),
        w(-6.2, 4),
      ],
    },
    {
      id: "duel",
      say: "He copies your size, but he's slow about it",
      save: { x: -5, y: ROAD, z: 8, size: NORMAL, face: Math.PI / 2 },
      begin: (g) => major(g),
      again: (g) => major(g),
      tick: duelOver,
      route: [],
    },
    {
      id: "cake",
      say: "Set the cake down, and give it back its size",
      begin(g) {
        g.duel = null;
        g.add("cakepocket", "cake", 0, ROAD, 12, { s: 0.6 });
      },
      goal: { x: 0, y: ROAD, z: 12, r: 1 },
      route: [w(0, 12, { size: NORMAL })],
      end(g) {
        g.add("cakepocket", "cake", 0, ROAD, 13.5, { s: 6, from: 0.6 });
        g.say("growthing", { x: 0, y: ROAD, z: 13.5 });
      },
    },
  ],
};

/** The baker is asleep in the back. Tiny feet are fine; big ones wake her. */
export const WAKES = 3.2;
function hush(g: Game): boolean {
  const h = g.hero;
  const inside = h.z < -0.9 && h.x < -4.5;
  const was = g.n.noise ?? 0;
  g.n.noise = inside && h.size !== TINY ? was + 1 / 60 : Math.max(0, was - 1 / 90);
  if (was < 1 && g.n.noise >= 1) g.say("stir", { x: -12.9, y: 2, z: -7 });
  if (g.n.noise > WAKES) {
    g.n.noise = 0;
    g.fail("baker");
  }
  return false;
}

function major(g: Game) {
  g.duel = new Duel({
    m: "major",
    x: 0,
    y: ROAD,
    z: 13,
    r: 11,
    need: [1, 2, 1],
    reply: 1,
    pace: 0.9,
    stamps: true,
  });
}

/** A pin is safely past, or safely before, the way across. */
function pinClear(g: Game, i: number) {
  const pins = g.motions.filter((m) => m.m === "rollingpin");
  const s = pins[i].shape;
  const away = s.z - g.hero.z;
  return Math.abs(away) > 0.28 && (Math.sign(away) === Math.sign(s.vz) || Math.abs(away) > 0.5);
}

// --- 3. The hands of the clock ------------------------------------------------------

const ROOF = { x: 8.5, y: 9.8 };

const gull = () =>
  new Ride({
    id: "gull",
    m: "gull",
    path: [
      [-8.5, 15.2, -48.2],
      [-10, 17, -42],
      [-14, 19, -26],
      [-20, 16, -4],
      [-24, 13, 16],
      [-10, 11, 34],
      [10, 10, 44],
      [30, 12, 38],
      [36, 15, 14],
      [30, 18, -14],
      [18, 21, -40],
      [8, 23, -56],
      [2, 22.4, -64],
      [0, 20.8, -67.6],
    ],
    speed: 8.5,
    wide: 3.2,
    tall: 2.4,
    rocks: [
      [26, -1, 0.4, 1],
      [44, 1.4, -0.6, 1.1],
      [60, -1.2, 0.6, 1.1],
      [80, 0.4, -0.8, 1.1],
      [98, -1.6, 0.2, 1.1],
      [116, 1.2, 0.8, 1.1],
      [134, -0.6, -0.6, 1.1],
    ],
    hoops: [
      [18, 1, 0.6, 1.2],
      [36, -1.2, 0.8, 1.2],
      [52, 0.6, 1, 1.2],
      [70, 1.2, -0.4, 1.2],
      [90, 0.8, 1, 1.2],
      [108, -1, -0.8, 1.2],
      [125, 0.8, 0.6, 1.2],
    ],
    puffs: 5,
    seat: 0.26,
    radius: 0.55,
  });

const peg = (g: Game, test: (x: number, y: number, vx: number) => boolean) =>
  g.motions.some((m) => m.m === "peg" && test(m.shape.x, m.shape.y1, m.shape.vx));
/** The next peg is just rising past the flat wheel. */
const pegLow = (g: Game) => peg(g, (x, y) => y > 20.34 && y < 20.48 && x > -0.8 && x < -0.58);
const pegHigh = (g: Game) => g.hero.y > 22 && g.hero.x > -0.74;
const bobNear = (g: Game) => {
  const m = g.motions.find((q) => q.m === "bob");
  return !!m && m.shape.x < 1;
};
const bobFar = (g: Game) => {
  const m = g.motions.find((q) => q.m === "bob");
  return !!m && m.shape.x > 1.35;
};

const three: Chapter = {
  id: "clock",
  number: 3,
  title: "Quarter past nothing",
  about: "The church clock has lost its hands. The quick way up is over the roofs.",
  light: "windy",
  start: { x: 2, y: ROAD, z: 9, size: NORMAL, face: Math.PI },
  allowed: [true, true, true],
  gold: 190,
  silver: 290,
  areas: ["clock"],
  setup(g) {
    // A washing line across High Street, and the pegs along it.
    g.add("line", "washing", 0, 11.42, -36, {
      shape: [
        slope(
          0,
          -36,
          0.05,
          8.9,
          10.4,
          10.56,
          12.34,
          Math.PI / 2,
          F.CLIMB | F.CLEAR | F.MINOR,
          "line",
        ),
      ],
    });
    g.add("gull", "gullsit", -8.5, 14.9, -47.4);
    // Warm air off the chimneys.
    g.world.winds.push({
      x: -8.5,
      z: -41.8,
      r: 1.6,
      y0: 11,
      y1: 16.6,
      ux: 0,
      uy: 1.3,
      uz: -0.3,
      tag: "smoke",
    });
  },
  beats: [
    {
      id: "hop",
      say: "Jump big. At the top, go small",
      goal: { x: ROOF.x, y: ROOF.y, z: -4.5, r: 3.4, tall: 2.6 },
      need: NORMAL,
      route: [
        w(1.5, 4, { size: HUGE, near: 0.8 }),
        w(3.4, 1.8, { near: 0.8 }),
        w(8.5, -4.5, { jump: true, size: NORMAL, at: 0.45, near: 1.2, y: 9.6 }),
      ],
    },
    {
      id: "roofs",
      say: "Up the hill, over the tiles",
      save: { x: ROOF.x, y: ROOF.y + 0.1, z: -3.5, size: NORMAL, face: Math.PI },
      goal: { x: 5, y: 12.6, z: -36, r: 0.6, tall: 0.8 },
      route: [
        w(8.5, -7.2, { near: 0.35 }),
        w(8.5, -9.2, { jump: true, y: 11.5 }),
        w(8.5, -13.2),
        w(8.5, -16),
        w(8.5, -19.7, { near: 0.35 }),
        w(8.5, -21.6, { jump: true, y: 12.5 }),
        w(8.5, -25.9, { near: 0.35 }),
        w(8.5, -29.6, { jump: true, y: 12.5 }),
        w(8.5, -34.1, { near: 0.35 }),
        w(8.5, -36, { jump: true, y: 14.3 }),
        w(4.9, -36, { near: 0.5 }),
      ],
    },
    {
      id: "line",
      say: "The washing line will hold a beetle",
      save: { x: 5.4, y: 13, z: -36, size: NORMAL, face: -Math.PI / 2 },
      goal: { x: -5, y: 10.9, z: -36, r: 0.6, tall: 0.8 },
      route: [
        w(4.7, -36, { near: 0.3 }),
        w(4.6, -36, { size: TINY, near: 0.08 }),
        w(4.3, -36, { near: 0.05 }),
        w(-4.3, -36, { near: 0.1 }),
        w(-5.2, -36, { near: 0.3 }),
      ],
    },
    {
      id: "gull",
      say: "A gull, half asleep on the last chimney",
      save: { x: -5.9, y: 11.6, z: -36.2, size: NORMAL, face: -Math.PI / 2 },
      goal: { x: -8.5, y: 14.4, z: -47, r: 0.9, tall: 1.2 },
      need: TINY,
      route: [
        w(-8.4, -36.6, { size: NORMAL }),
        w(-8.5, -41, { jump: true }),
        w(-8.5, -42.9, { near: 0.35 }),
        w(-8.5, -44.5, { jump: true }),
        w(-8.5, -46.9, { near: 0.4 }),
        w(-8.5, -47.1, { size: TINY, near: 0.5 }),
      ],
    },
    {
      id: "fly",
      say: "Hold tight",
      save: { x: -8.5, y: 15, z: -46.8, size: TINY, face: Math.PI },
      begin(g) {
        g.drop("gull");
        g.n.gull = 1;
        g.hero.place(-8.5, 15, -47.6, TINY);
        g.mount(gull());
      },
      again(g) {
        g.mount(gull());
      },
      tick: (g) => !g.ride && g.out <= 0,
      end(g) {
        g.hero.place(0, 20.3, -68.8, TINY);
        g.hero.face = Math.PI;
      },
      route: [],
    },
    {
      id: "wheels",
      say: "Up through the works to the striking lever",
      save: { x: 0, y: 20.05, z: -68.8, size: TINY, face: Math.PI },
      goal: { x: CLOCK.lever.x, y: CLOCK.lever.y, z: CLOCK.lever.z, r: 0.22, tall: 0.16 },
      route: [
        w(0, -70.1),
        w(-0.75, -70.3, { near: 0.08 }),
        w(-0.9, -70.6, { y: 20.22, near: 0.1 }),
        w(-1.0, -70.76, { near: 0.04, y: 20.22, skip: (g) => g.hero.y > 20.3 }),
        w(-1.05, -71.3, { jump: true, y: 20.36, near: 0.14 }),
        w(-0.82, -72.18, { y: 20.36, near: 0.07 }),
        w(-0.86, -72.72, { jump: true, when: pegLow, y: 20.44, near: 0.2, touch: true }),
        w(-0.02, -72.75, { jump: true, when: pegHigh, y: 22.2, near: 0.13 }),
        w(0.5, -72.74, { near: 0.04, y: 22.2 }),
        w(0.88, -72.72, { jump: true, when: bobNear, y: 22.16, near: 0.3, tall: 0.13 }),
        w(1.4, -73.32, { jump: true, when: bobFar, y: 22.2, near: 0.12 }),
        w(1.93, -73.4, { near: 0.06 }),
        w(1.95, -73.45, { y: 23.2, near: 0.12 }),
        w(1.4, -73.7, { y: 23.02, near: 0.15, jump: true }),
      ],
    },
    {
      id: "strike",
      say: "Down again. The weathercock is loose, with a clock hand in its beak",
      save: { x: 0, y: GREEN, z: -64.5, size: NORMAL, face: 0 },
      cut: say([0, 27, -72], [9, 20, -56], 3.4, "Osbert Mimms", "Up, my beauty! Time flies!"),
      begin(g) {
        g.say("bellring", { x: 0, y: 23, z: -72 });
        g.hero.place(0, GREEN, -64.5, NORMAL);
        cock(g, NORMAL);
      },
      again: (g) => cock(g, NORMAL),
      tick: caught,
      route: after,
    },
    {
      id: "strike2",
      say: "Into the long grass. Follow it, small",
      begin: (g) => cock(g, TINY),
      again: (g) => cock(g, TINY),
      tick: caught,
      route: after,
    },
    {
      id: "strike3",
      say: "It's off round the tower. Reach up",
      save: { x: 9, y: GREEN, z: -64, size: HUGE, face: Math.PI },
      begin: (g) => cock(g, HUGE),
      again: (g) => cock(g, HUGE),
      tick: caught,
      route: after,
      end(g) {
        g.add("hands", "clockhands", 0, 22.2, -69.1, { from: 0.1 });
        g.say("bellring", { x: 0, y: 23, z: -72 });
      },
    },
  ],
};

function cock(g: Game, size: 0 | 1 | 2) {
  const y = GREEN;
  if (size === NORMAL)
    g.runner = new Runner({
      path: [
        [0, y, -61],
        [8, y, -62],
        [12, y, -70],
        [12, y, -82],
        [8, y, -70],
        [6.5, y, -64],
        [0, y, -60.5],
        [-7, y, -62],
        [-8, y, -76],
        [-13, y, -80],
        [-13.5, y, -64],
        [-6, y, -60],
      ],
      closed: true,
      size,
      m: "cockerel",
      tall: 1.5,
      near: 0.93,
      far: 0.5,
      grab: 0.85,
      drop: 2.3,
    });
  else if (size === TINY)
    g.runner = new Runner({
      path: [
        [-9.5, y, -61.2],
        [-8.2, y, -61.6],
        [-7.6, y, -60.7],
        [-8.4, y, -60],
        [-9.6, y, -60.2],
        [-10.4, y, -60.9],
      ],
      closed: true,
      size,
      m: "cockerel",
      tall: 0.08,
      near: 0.86,
      far: 0.45,
      grab: 1.4,
      drop: 2,
    });
  else
    g.runner = new Runner({
      path: ring(0, -73, 13, 16, y + 7, 14, 1),
      closed: true,
      size,
      m: "cockerel",
      tall: 4,
      near: 0.7,
      far: 0.45,
      grab: 0.42,
      drop: 0,
    });
}

// --- 4. Ships in bottles ----------------------------------------------------------------

const four: Chapter = {
  id: "harbour",
  number: 4,
  title: "Ships in bottles",
  about: "Fog, an empty harbour, and three bottles with something bobbing in them.",
  light: "dusk",
  start: { x: -10, y: ROAD, z: 25, size: NORMAL, face: 0 },
  allowed: [true, true, true],
  gold: 210,
  silver: 330,
  areas: ["harbour", "cove"],
  setup(g) {
    g.add("bottle0", "bottle", COVE.x + 0.4, 0.42, COVE.z - 1.6, { c: 0 });
    g.add("bottle1", "bottle", 33, -0.7, 50, { c: 1, s: 6 });
    g.add("bottle2", "bottle", LIGHT.x - 1.9, LIGHT.top, LIGHT.z - 1.2, { c: 2 });
    g.n.bottles = 0;
  },
  beats: [
    {
      id: "cove",
      say: "The first is in the cove, where only a crab could go",
      cut: say(
        [10, 0, 48],
        [-12, 7, 24],
        3.4,
        "Old Nan, mending nets",
        "Went to bed with a fleet. Woke up with a view.",
      ),
      goal: { x: COVE.x + 0.4, y: 0.42, z: COVE.z - 1.6, r: 0.25 },
      need: TINY,
      route: [
        w(-12, 14),
        w(-46, 13.6),
        w(-58, 12.6),
        w(-62.5, 9.4, { near: 0.12 }),
        w(-62.5, 5.8, { size: TINY, at: 0.3, near: 0.15 }),
        w(-62.4, 4.9),
        w(-62.1, 3.6),
      ],
      end: (g) => bottle(g, 0, -36, 40),
    },
    {
      id: "hulk",
      say: "One is pinned under the old hulk. Wade out, and stamp",
      save: { x: -62.5, y: 0.5, z: 9.2, size: NORMAL, face: Math.PI / 2 },
      tick(g) {
        const hit = g.hero.events.some((e) => e.type === "land" && (e.heavy || e.power > 0.8));
        if (g.hero.size !== HUGE || !hit || Math.hypot(g.hero.x - 33, g.hero.z - 50) > 9)
          return false;
        g.say("flip", { x: 33, y: 0, z: 50 });
        return true;
      },
      goal: { x: 33, y: -3, z: 50, r: 0 },
      route: [
        w(-62.4, 9.6, { size: NORMAL }),
        w(-58, 14, { size: HUGE }),
        w(-48, 36),
        w(-34, 52),
        w(-10, 56),
        w(24, 54, { near: 2 }),
        w(31, 53, { jump: true, near: 3 }),
      ],
      end: (g) => bottle(g, 1, 20, 44),
    },
    {
      id: "light",
      say: "The last is up on the lighthouse",
      save: { x: 28, y: -3, z: 54, size: HUGE, face: Math.PI },
      goal: { x: LIGHT.x - 1.9, y: LIGHT.top, z: LIGHT.z - 1.2, r: 0.7, tall: 0.7 },
      need: NORMAL,
      route: [
        w(26, 57, { near: 2 }),
        w(22.5, 57.5, { near: 1.2 }),
        w(20, 63.4, { jump: true, near: 1.6, skip: (g) => g.hero.y > 1 }),
        w(21.4, 65, { size: NORMAL, near: 0.6 }),
        w(19.3, 65, { near: 0.2 }),
        w(18.4, 65, { y: LIGHT.top }),
        w(16.6, 62.8, { near: 0.4 }),
        w(14.2, 63.7, { near: 0.4 }),
      ],
      end: (g) => bottle(g, 2, -8, 52),
    },
    {
      id: "paper",
      say: "Mimms, in a paper boat! Wade in big, then shrink at a run and skip",
      save: { x: 10, y: -3, z: 54, size: HUGE, face: -Math.PI / 2 },
      begin: (g) => paper(g),
      again: (g) => paper(g),
      tick: caught,
      route: (g) => {
        const r = g.runner;
        if (!r) return [];
        const d = Math.hypot(r.x - g.hero.x, r.z - g.hero.z);
        const size = d > 7 ? HUGE : d > 1.1 ? NORMAL : TINY;
        return [w(r.x, r.z, { size: g.hero.size === TINY && d < 3 ? TINY : size })];
      },
    },
    {
      id: "duck",
      say: "That is a very large duck",
      save: { x: -50, y: 0.6, z: 20, size: HUGE, face: -Math.PI / 2 },
      cut: say(
        [-56, 5, 25],
        [-40, 9, 16],
        3.8,
        "Osbert Mimms",
        "Behold! From the bath of my childhood. She was always the best of us.",
      ),
      begin(g) {
        g.hero.place(-50, 1.2, 20, HUGE);
        duck(g);
      },
      again: (g) => duck(g),
      tick: duelOver,
      route: [],
    },
    {
      id: "valve",
      say: "Stuck in the sand. In through the valve, small",
      save: { x: -52, y: 0.9, z: 17, size: NORMAL, face: Math.PI },
      begin(g) {
        const d = g.duel;
        g.duel = null;
        g.add("duckdown", "duck", -57, 0.1, 23, { s: 1, t: -Math.PI / 2 });
        g.n.dx = d?.x ?? 0;
      },
      goal: { x: -53.4, y: 0.55, z: 22.6, r: 0.4, tall: 1 },
      need: TINY,
      route: [w(-52, 21.5, { size: NORMAL }), w(-53.2, 22.5, { size: TINY, near: 0.3 })],
      end(g) {
        g.space = "duck";
        g.hero.place(DUCK.x + 1.3, DUCK.y + 0.3, DUCK.z + 0.6, TINY);
      },
    },
    {
      id: "squeak",
      space: "duck",
      say: "Ride the draught and jump on the squeaker",
      save: { x: DUCK.x + 1.3, y: DUCK.y + 0.1, z: DUCK.z + 0.6, size: TINY },
      goal: { x: DUCK.x, y: DUCK.squeaker, z: DUCK.z, r: 0.34, tall: 0.12 },
      route: [
        w(DUCK.x + 0.62, DUCK.z + 0.1, { near: 0.1 }),
        w(DUCK.x + 0.5, DUCK.z, { jump: "far", y: DUCK.y + 2.8, near: 0.35, touch: true }),
        w(DUCK.x, DUCK.z, { y: DUCK.squeaker, near: 0.2 }),
      ],
      end(g) {
        g.space = "town";
        g.say("squeak", { x: -57, y: 5, z: 23 });
        g.drop("duckdown");
      },
    },
    {
      id: "blown",
      say: "Whoops",
      begin(g) {
        g.hero.place(-57, 9, 23, TINY);
        g.mount(
          new Ride({
            id: "duckflight",
            m: "duckflat",
            path: [
              [-57, 6, 23],
              [-50, 13, 30],
              [-38, 17, 42],
              [-24, 12, 46],
              [-22, 9, 34],
              [-14, 12, 26],
              [-4, 9, 36],
              [-4, 5, 30],
              [-6, 1.8, 24],
            ],
            speed: 13,
            wide: 2.4,
            tall: 1.6,
            rocks: [],
            hoops: [
              [14, 1, 0.4, 1.3],
              [30, -1, -0.4, 1.3],
              [46, 0.8, 0.6, 1.3],
              [60, -0.6, 0, 1.3],
            ],
            puffs: 9,
            seat: 0.3,
            radius: 0.5,
          }),
        );
      },
      tick: (g) => !g.ride && g.out <= 0,
      route: [],
      end(g) {
        g.hero.place(-6, ROAD, 24, NORMAL);
      },
    },
  ],
};

function bottle(g: Game, i: number, x: number, z: number) {
  g.drop(`bottle${i}`);
  g.n.bottles = i + 1;
  g.add(`boat${i}`, "fishingboat", x, 0, z, { s: 1, from: 0.04, c: i, t: i * 0.7 });
  g.say("growthing", { x, y: 1, z, boat: true });
  g.show({ at: [x, 1.5, z], from: [x - 9, 6, z - 12], time: 2.2 });
}

function paper(g: Game) {
  g.runner = new Runner({
    path: ring(-12, 47, 13, 8, 0, 12, 1),
    closed: true,
    size: TINY,
    m: "paperboat",
    tall: 0.1,
    near: 0.75,
    far: 1.6,
    grab: 5,
    drop: 0,
  });
}

function duck(g: Game) {
  g.duel = new Duel({
    m: "duck",
    x: -56,
    y: 0,
    z: 20,
    r: 8,
    need: [1, 1, 2],
    reply: 0.95,
    pace: 1,
    stamps: true,
  });
}

// --- 5. The runaway fair -------------------------------------------------------------------

const TRAIN = {
  y: ROAD,
  roof: ROAD + 2.05,
  z: 13.7,
  from: 28,
  to: -44,
  v: 3,
  wagons: 4,
  long: 5.2,
  gap: 1.2,
};

const gallop = () =>
  new Ride({
    id: "horse",
    m: "horse",
    path: [
      [60, 1.6, 27],
      [54, 1.6, 22],
      [49, 1.45, 14.6],
      [40, ROAD, 13.7],
      [24, ROAD, 13.7],
      [8, ROAD, 13],
      [-6, ROAD, 15],
      [-5, ROAD, 24],
      [6, ROAD, 25],
      [12, ROAD, 15],
      [26, ROAD, 13.4],
      [40, ROAD, 13.7],
      [49, 1.45, 14.6],
      [56, 1.6, 20],
      [66, 1.6, 19],
      [70.6, 1.7, 20.6],
    ],
    speed: 10,
    wide: 2,
    tall: 0,
    rocks: [
      [20, 1, 0.2, 0.6],
      [28, -1, 0.2, 0.6],
      [37, 0.2, 0.2, 0.7],
      [47, 1.2, 0.2, 0.6],
      [56, -0.8, 0.2, 0.7],
      [66, 0.8, 0.2, 0.6],
      [84, -1, 0.2, 0.6],
      [95, 0.6, 0.2, 0.7],
      [106, -0.6, 0.2, 0.7],
      [117, 1, 0.2, 0.6],
      [128, -0.4, 0.2, 0.7],
      [138, 0.8, 0.2, 0.6],
    ],
    puffs: 5,
    hop: 1.5,
    seat: 1.02,
    radius: 0.55,
  });

const five: Chapter = {
  id: "fair",
  number: 5,
  title: "The runaway fair",
  about: "Lights on the pier, music in the dark, and nothing on the carousel.",
  light: "night",
  start: { x: 41, y: ROAD, z: 14, size: NORMAL, face: Math.PI / 2 },
  allowed: [true, true, true],
  gold: 200,
  silver: 310,
  areas: ["fair"],
  beats: [
    {
      id: "horse",
      say: "The carousel's horses have bolted. Catch the first",
      cut: say(
        [74, 4, 24],
        [54, 7, 17],
        3.4,
        "Constable Bray",
        "I see no horses. If I saw horses there'd be a form.",
      ),
      begin: (g) => horse(g, NORMAL),
      again: (g) => horse(g, NORMAL),
      tick: caught,
      route: after,
    },
    {
      id: "gallop",
      say: "Ride it home. Jump the barrels",
      save: { x: 59, y: 1.65, z: 27, size: NORMAL, face: -Math.PI / 2 },
      begin(g) {
        g.mount(gallop());
      },
      again(g) {
        g.mount(gallop());
      },
      tick: (g) => !g.ride && g.out <= 0,
      end: (g) => home(g, 0),
      route: [],
    },
    {
      id: "foal",
      say: "The smallest went down a knot-hole",
      save: { x: 60, y: 1.65, z: 24, size: NORMAL, face: -Math.PI / 2 },
      begin(g) {
        g.hero.place(60, 1.65, 24, NORMAL);
        horse(g, TINY);
      },
      again: (g) => horse(g, TINY),
      tick: caught,
      route: (g) =>
        g.hero.y > 1.4
          ? [
              w(57.2, 24, { size: TINY, near: 0.3 }),
              w(56, 24, { near: 0.05 }),
              w(55.96, 24, { y: 1.1, near: 0.2 }),
            ]
          : g.runner && g.runner.z > 24.3 && g.hero.z < 24.12 && g.hero.x < 65.92
            ? [w(66, 24)]
            : after(g),
      end: (g) => home(g, 1),
    },
    {
      id: "sea",
      say: "And the last one is out there. Paddling",
      save: { x: 66, y: 1.65, z: 31.8, size: NORMAL, face: 0 },
      begin(g) {
        g.hero.place(66, 1.7, 31.8, NORMAL);
        horse(g, HUGE);
      },
      again: (g) => horse(g, HUGE),
      tick: caught,
      route: (g) =>
        g.hero.y > 0.5
          ? [w(68, 33.8, { near: 0.5 }), w(69, 39, { jump: true, near: 1, size: HUGE, at: 0.6 })]
          : after(g),
      end: (g) => home(g, 2),
    },
    {
      id: "wind",
      say: "The carousel's handle is on the helter-skelter. Climb up and look",
      save: { x: 78, y: 1.65, z: 21, size: NORMAL, face: Math.PI / 2 },
      begin(g) {
        g.hero.place(78, 1.7, 21, NORMAL);
        g.hero.face = Math.PI / 2;
        g.add("handle", "handle", 83, PIER.y + 7.5, 18);
      },
      goal: { x: 83, y: PIER.y + 7.5, z: 18, r: 0.6, tall: 0.6 },
      route: [
        w(80.6, 18, { near: 0.25, skip: (g) => g.hero.y > 3 }),
        w(82.6, 18, { y: PIER.y + 7.5, near: 0.3 }),
      ],
      end: (g) => g.drop("handle"),
    },
    {
      id: "glide",
      say: "Now over to the carousel's roof. Go small, and float",
      save: { x: 82.6, y: PIER.y + 7.6, z: 18.2, size: NORMAL, face: -Math.PI / 2 },
      goal: { x: CAROUSEL.x, y: CAROUSEL.y + 6, z: CAROUSEL.z, r: 1.4, tall: 1 },
      route: [
        w(82, 18.7, { near: 0.3, skip: (g) => g.hero.y < PIER.y + 7 }),
        w(81.7, 18.9, { near: 0.1, size: TINY, skip: (g) => g.hero.y < PIER.y + 7 }),
        w(77, 22, { jump: "far", near: 0.8, y: CAROUSEL.y + 4.8, tall: 0.5 }),
        w(76.6, 22.3, { size: NORMAL, near: 0.8 }),
        w(74.6, 23.6, { jump: true, y: CAROUSEL.y + 6, near: 0.9 }),
      ],
      end(g) {
        g.say("music", { x: CAROUSEL.x, y: CAROUSEL.y + 2, z: CAROUSEL.z });
      },
    },
    {
      id: "train",
      say: "He has the organ, and a train. Run up the roof to the engine",
      save: { x: 51.5, y: 1.65, z: 14.2, size: NORMAL, face: -Math.PI / 2 },
      cut: say([46, 3, 13.7], [30, 6, 22], 3, "Osbert Mimms", "All aboard! Not you."),
      begin(g) {
        g.hero.place(51.5, 1.65, 14.2, NORMAL);
        train(g);
      },
      again: (g) => train(g),
      tick(g) {
        if (!runTrain(g)) return false;
        const e = engine(g);
        return (
          g.hero.x < e + 1.4 && g.hero.y > TRAIN.roof - 0.3 && Math.abs(g.hero.z - TRAIN.z) < 1.2
        );
      },
      goal: (g) => ({ x: engine(g), y: TRAIN.roof, z: TRAIN.z, r: 0 }),
      route: trainRoute,
    },
    {
      id: "stop",
      say: "Get in front of it, and get big",
      begin(g) {
        g.save = { x: -14, y: ROAD, z: 13.7, size: NORMAL, face: Math.PI / 2 };
      },
      again: (g) => train(g, 20),
      tick(g) {
        if (!runTrain(g)) return false;
        const e = engine(g);
        const h = g.hero;
        const ahead = e - 1.9 - h.x;
        const held =
          h.size === HUGE &&
          ahead > -2.5 &&
          ahead < 3.4 &&
          Math.abs(h.z - TRAIN.z) < 4 &&
          h.y < ROAD + 3;
        if (held) {
          g.n.v = Math.max(0, g.n.v - 0.05);
          h.x = Math.min(h.x, e - 2.2);
          if (g.n.v > 0) g.say("strain", { x: e - 1.9, y: ROAD + 1, z: TRAIN.z });
        }
        return g.n.v <= 0.01;
      },
      goal: (g) => ({ x: engine(g) - 4, y: ROAD, z: TRAIN.z, r: 0 }),
      route: (g) => {
        const e = engine(g);
        const h = g.hero;
        if (h.size === HUGE) return [w(e - 3.6, TRAIN.z, { near: 0.3 })];
        if (h.y > ROAD + 1) return [w(e - 4, TRAIN.z, { jump: true })];
        return [w(e - 9, TRAIN.z, { size: h.x < e - 3.4 ? HUGE : NORMAL })];
      },
      end(g) {
        g.say("trainstop", { x: engine(g), y: ROAD, z: TRAIN.z });
      },
    },
  ],
};

function home(g: Game, i: number) {
  g.n[`home${i}`] = 1;
  g.say("horsehome", { i, x: CAROUSEL.x, y: CAROUSEL.y + 1, z: CAROUSEL.z });
}

function horse(g: Game, size: 0 | 1 | 2) {
  const y = PIER.y;
  if (size === NORMAL)
    g.runner = new Runner({
      path: [
        [66, y, 24],
        [68, y, 17],
        [75, y, 15.8],
        [81, y, 20],
        [81.5, y, 27],
        [76, y, 32],
        [67, y, 31],
        [58, y, 29],
        [55, y, 22],
        [60, y, 19.5],
      ],
      closed: true,
      size,
      m: "horse",
      tall: 1.9,
      near: 0.94,
      far: 0.5,
      grab: 1,
      drop: 0,
    });
  else if (size === TINY)
    g.runner = new Runner(
      {
        path: [
          [57.5, y - 0.5, 24],
          [62, y - 0.5, 24],
          [65.5, y - 0.5, 24],
          [66, y - 0.5, 24.6],
          [66, y - 0.5, 27.4],
          [66, y - 0.5, 30.2],
        ],
        closed: false,
        size,
        m: "horse",
        tall: 0.09,
        near: 0.93,
        far: 0.55,
        grab: 1.4,
        drop: 2.2,
      },
      0,
    );
  else
    g.runner = new Runner({
      path: [
        [70, -2.4, 47],
        [60, -2.4, 42],
        [58, -2.4, 52],
        [68, -2.4, 58],
        [82, -2.4, 54],
        [84, -2.4, 43],
      ],
      closed: true,
      size,
      m: "horse",
      tall: 10,
      near: 0.6,
      far: 0.4,
      grab: 0.62,
      drop: 0,
    });
}

// The train is five movers in a line; g.n.train is how far it has come.
export const engine = (g: Game) => TRAIN.from - 6 - (g.n.train ?? 0);
const wagonX = (g: Game, i: number) =>
  engine(g) + 3.4 + TRAIN.long / 2 + i * (TRAIN.long + TRAIN.gap);
export const TRAIN_LAYOUT = TRAIN;

function train(g: Game, gone = 0) {
  g.n.train = gone;
  g.n.v = TRAIN.v;
  const y = TRAIN.y;
  const e = engine(g);
  const engineShape = [
    box(
      e - 1.8,
      e + 1.6,
      y,
      TRAIN.roof - 0.5,
      TRAIN.z - 0.85,
      TRAIN.z + 0.85,
      F.MINOR | F.CLIMB,
      "engine",
    ),
    box(e + 0.2, e + 2, y, TRAIN.roof, TRAIN.z - 0.9, TRAIN.z + 0.9, F.MINOR | F.CLIMB, "engine"),
  ];
  g.add("engine", "engine", e, y, TRAIN.z, { shape: engineShape, t: 0 });
  for (let i = 0; i < TRAIN.wagons; i++) {
    const x = wagonX(g, i);
    g.add(`wagon${i}`, "wagon", x, y, TRAIN.z, {
      c: i,
      shape: [
        box(
          x - TRAIN.long / 2,
          x + TRAIN.long / 2,
          y,
          TRAIN.roof,
          TRAIN.z - 1,
          TRAIN.z + 1,
          F.MINOR | F.CLIMB,
          "wagon",
        ),
      ],
    });
  }
  for (const [i, x] of BANNERS.entries())
    g.add(`banner${i}`, "banner", x, TRAIN.roof, TRAIN.z, {
      c: i,
      shape: [
        box(
          x - 0.08,
          x + 0.08,
          TRAIN.roof + 0.3,
          TRAIN.roof + 1.75,
          TRAIN.z - 3,
          TRAIN.z + 3,
          F.SHEER | F.MINOR | F.CLEAR,
          "banner",
        ),
      ],
    });
  // A stack of trunks at the platform end: the way up onto the last wagon.
  g.add("trunks", "trunks", 49, ROAD, 13.7, {
    shape: [
      block(49.2, 13.7, 1.2, 1.6, 0.8, ROAD + 1.1, 0, F.CLIMB | F.MINOR, "trunk"),
      block(50.4, 13.7, 1, 1.4, 0.8, ROAD + 0.6, 0, F.CLIMB | F.MINOR, "trunk"),
    ],
  });
}
const BANNERS = [30, 21, 12, 3.5, -5, -14, -23, -32];

/** Moves the train along. False while she is being put back. */
function runTrain(g: Game): boolean {
  if (g.out > 0) return false;
  const v = g.n.v;
  const by = v / 60;
  g.n.train += by;
  const roll = (id: string) => {
    const t = g.things.get(id);
    if (!t) return;
    t.x -= by;
    for (const s of t.shape ?? []) {
      s.x -= by;
      s.vx = -v;
    }
  };
  roll("engine");
  for (let i = 0; i < TRAIN.wagons; i++) roll(`wagon${i}`);
  const h = g.hero;
  // Banners sweep the roof.
  if (h.size === NORMAL && h.mode !== "tumble" && h.y > TRAIN.roof - 0.2)
    for (const x of BANNERS)
      if (Math.abs(h.x - x) < h.r + 0.25 && h.y < TRAIN.roof + 1.7 && Math.abs(h.z - TRAIN.z) < 3) {
        h.knock(4.5, 4, h.z > TRAIN.z ? 1.5 : -1.5);
        g.say("banner", { x, y: h.y, z: h.z });
      }
  if (engine(g) < TRAIN.to) {
    g.fail("train");
    return false;
  }
  return true;
}

function trainRoute(g: Game): Way[] {
  const h = g.hero;
  const last = wagonX(g, TRAIN.wagons - 1) + TRAIN.long / 2;
  if (h.y < TRAIN.roof - 0.4) {
    // Catch it up along the street, then up the back of the last wagon.
    if (h.x > last + 0.6)
      return [w(last + 0.3, TRAIN.z, { near: 0.1, size: NORMAL, jump: h.x < last + 2.2 })];
    if (Math.abs(h.z - TRAIN.z) < 1.3) return [w(h.x - 3, TRAIN.z, { jump: true })];
    return [
      w(h.x - 3, TRAIN.z + Math.sign(h.z - TRAIN.z || 1) * 1.2, { jump: true, size: NORMAL }),
    ];
  }
  const sign = BANNERS.find((x) => x < h.x + 0.5 && h.x - x < 5.5);
  if (sign !== undefined && h.x > sign - 0.4) {
    // Small, still, and it goes over.
    return [w(h.x - 0.02, TRAIN.z, { size: TINY, near: 0.5 })];
  }
  for (let i = TRAIN.wagons - 1; i >= 0; i--) {
    const front = wagonX(g, i) - TRAIN.long / 2;
    const d = h.x - front;
    if (d > -0.1 && d < 1.1) return [w(front - 2.4, TRAIN.z, { jump: d < 0.75, size: NORMAL })];
  }
  return [w(h.x - 3, TRAIN.z, { size: NORMAL })];
}

// --- 6. Little Tidewick ----------------------------------------------------------------------

const six: Chapter = {
  id: "model",
  number: 6,
  title: "Little Tidewick",
  about: "Signal House, first light. Everything he took is somewhere upstairs.",
  light: "dawn",
  start: { x: 24, y: GREEN, z: -46, size: NORMAL, face: Math.PI },
  allowed: [true, true, true],
  gold: 240,
  silver: 360,
  areas: ["attic"],
  beats: [
    {
      id: "window",
      say: "Up the ivy, and in at the round window",
      cut: say(
        [30, 15, -56],
        [20, 9, -40],
        3.4,
        "",
        "Signal House. A lamp is still burning in the attic.",
      ),
      goal: { x: 29.9, y: ATTIC.floor, z: -57.4, r: 1.1, tall: 1.2 },
      need: TINY,
      route: [
        w(31.8, -51.4, { near: 0.3 }),
        w(31.8, -53.0, { near: 0.12, skip: (g) => g.hero.y > 6.6 }),
        w(31.6, -54.2, { y: 9.6, near: 0.4 }),
        w(31.5, -54.6, { near: 0.15, y: 9.6, skip: (g) => g.hero.y > 9.8 }),
        w(31.5, -55.2, { y: 13.05, near: 0.4 }),
        w(30, -55.25, { size: TINY, near: 0.12, y: 13.08 }),
        w(30, -56.3, { near: 0.12 }),
        w(29.9, -57.4, { near: 0.6 }),
      ],
    },
    {
      id: "table",
      say: "A town on a table. Every street of it",
      save: { x: 30.6, y: ATTIC.floor + 0.05, z: -56.8, size: NORMAL, face: Math.PI },
      begin(g) {
        g.add("mimmssit", "mimmsasleep", 35, ATTIC.floor, -59, { t: -1.2 });
      },
      cut: say(
        [30, 12.9, -62],
        [31.4, 15.4, -56.6],
        3.6,
        "",
        "Tidewick, to the last chimney. Thirty years of evenings.",
      ),
      goal: { x: 29.6, y: 12.84, z: -58.1, r: 0.35, tall: 0.25 },
      need: TINY,
      route: [
        w(29.7, -57.3, { size: NORMAL, near: 0.3 }),
        w(29.6, -58.15, { jump: true, y: 12.84, near: 0.4 }),
        w(29.6, -58.1, { size: TINY, near: 0.3 }),
      ],
      end(g) {
        g.space = "model";
        g.hero.allowed = [false, true, false];
        g.hero.place(0, ROAD, 25, NORMAL);
        g.hero.face = Math.PI;
      },
    },
    {
      id: "little",
      space: "model",
      say: "He's awake. Keep moving, and watch for the shadow",
      save: { x: 0, y: ROAD, z: 24, size: NORMAL, face: Math.PI },
      cut: say([0, 6, -6], [3, 2.4, 27], 3, "Osbert Mimms", "There's a mouse in my High Street."),
      begin: (g) => hand(g),
      again: (g) => hand(g),
      tick: (g) => handDown(g, 2.7),
      goal: { x: 0, y: streetY(-28), z: -28, r: 3 },
      route: [w(0, 10), w(0, -2), w(0, -14), w(0, -28)],
    },
    {
      id: "anchor",
      space: "model",
      say: "Take back what's ours. The harbour anchor, at the end of the jetty",
      save: { x: 0, y: streetY(-26), z: -26, size: NORMAL, face: 0 },
      begin(g) {
        hand(g);
        g.add("anchor", "anchor", -28, 1, 46);
      },
      again: (g) => hand(g),
      tick: (g) => handDown(g, 2.4),
      goal: { x: -28, y: 1, z: 46, r: 1 },
      route: [w(0, -10), w(-2, 8), w(-8, 28.7), w(-28, 28.9), w(-28, 45.6)],
      end: (g) => g.drop("anchor"),
    },
    {
      id: "sign",
      space: "model",
      say: "The inn's sign, up on a market awning. Bounce for it",
      save: { x: -28, y: 1.05, z: 44, size: NORMAL, face: Math.PI },
      begin(g) {
        hand(g);
        g.add("sign", "innsign", 9, ROAD + 3.6, 5.5);
      },
      again: (g) => hand(g),
      tick: (g) => handDown(g, 2.3),
      goal: { x: 9, y: ROAD + 3.3, z: 5.5, r: 1.1, tall: 0.9 },
      route: [
        w(-28, 28.9),
        w(-8, 28.7),
        w(4, 12),
        w(9, 7.5, { near: 0.35, skip: (g) => g.hero.y > ROAD + 1.5 }),
        w(9, 5.6, { jump: true, y: ROAD + 3.3, tall: 0.8, near: 0.9, touch: true }),
      ],
      end: (g) => g.drop("sign"),
    },
    {
      id: "steeple",
      space: "model",
      say: "The lighthouse! He's stood it by the church",
      save: { x: 0, y: streetY(-26), z: -26, size: NORMAL, face: Math.PI },
      begin: (g) => {
        hand(g);
        g.add("lightsmall", "lighthousetoy", 6, GREEN, -61, { s: 0.35 });
      },
      again: (g) => hand(g),
      tick: (g) => handDown(g, 2.1),
      goal: { x: 6, y: GREEN, z: -60.2, r: 1.7 },
      route: [w(0, -40), w(0, -54), w(0, -58.4, { near: 0.5 }), w(5.6, -59.5)],
      end(g) {
        g.drop("lightsmall");
        g.drop("hand");
        g.drop("shadow");
        g.space = "town";
        g.hero.allowed = [true, true, true];
        g.hero.place(35, ATTIC.floor, -57.5, NORMAL);
        g.drop("mimmssit");
      },
    },
    {
      id: "duel",
      say: "His whistle against yours",
      save: { x: 0, y: ROAD, z: 20, size: NORMAL, face: Math.PI },
      cut: say(
        [0, 7, 6],
        [4, 3, 24],
        4,
        "Osbert Mimms",
        "I only wanted it to stay the way it was!",
      ),
      begin(g) {
        g.hero.place(0, ROAD, 20, NORMAL);
        g.hero.face = Math.PI;
        mimms(g);
      },
      again: (g) => mimms(g),
      tick: duelOver,
      route: [],
    },
    {
      id: "lost",
      say: "He blew too hard. He's somewhere in Fish Street, and very small",
      save: { x: -6, y: ROAD, z: 13, size: NORMAL, face: -Math.PI / 2 },
      begin(g) {
        g.duel = null;
        g.add("mimmstiny", "mimmssit", -18.15, GUTTER.bed + 0.045, 10.12, { s: 0.05, t: 1.5 });
      },
      goal: { x: -18.0, y: GUTTER.bed + 0.02, z: 10.2, r: 0.17, tall: 0.14 },
      need: TINY,
      route: [
        w(-14, 12.6, { size: NORMAL }),
        w(-17.7, 11),
        w(-17.85, 10.42, { size: TINY, near: 0.1 }),
        w(-18, 10.24, { near: 0.12 }),
      ],
    },
    {
      id: "hand",
      say: "",
      cut: say(
        [-18.15, 1.08, 10.12],
        [-17.75, 1.13, 10.24],
        5,
        "Osbert Mimms",
        "It looks better from in here, you know. All that sky.",
      ),
      tick: () => true,
      route: [],
    },
  ],
};

function mimms(g: Game) {
  g.duel = new Duel({
    m: "mimms",
    x: 0,
    y: ROAD,
    z: 13,
    r: 11,
    need: [2, 2, 2],
    reply: 0.8,
    pace: 1.08,
    stamps: true,
  });
}

/** His hand: a shadow finds her, darkens, and down it comes. */
function hand(g: Game) {
  g.n.hand = -2.4;
  g.n.hx = g.hero.x;
  g.n.hz = g.hero.z;
}
export const HAND = { warn: 1.05, r: 1.9 };
function handDown(g: Game, every: number): boolean {
  const n = g.n;
  const h = g.hero;
  const was = n.hand;
  n.hand += 1 / 60;
  if (n.hand < 0) return false;
  if (n.hand < HAND.warn - 0.42) {
    // It follows where she's going, not quite as fast as she runs.
    n.hx += (h.x + h.vx * 0.25 - n.hx) * 0.07;
    n.hz += (h.z + h.vz * 0.25 - n.hz) * 0.07;
    if (was < 0) g.say("handover", { x: n.hx, y: h.y, z: n.hz });
  }
  if (was < HAND.warn && n.hand >= HAND.warn) {
    g.say("handdown", { x: n.hx, y: h.y, z: n.hz });
    if (Math.hypot(h.x - n.hx, h.z - n.hz) < HAND.r) g.fail("hand");
  }
  if (n.hand > every) n.hand = 0;
  return false;
}

export const CHAPTERS: Chapter[] = [one, two, three, four, five, six];
export type { Beat };

const look = (
  id: string,
  at: P3,
  from: P3,
  time: number,
  text: string,
  begin?: (g: Game) => void,
): Beat => ({ id, say: "", cut: { at, from, time, text }, begin, tick: () => true });

/** How it all turned out. Nothing to do but watch. */
export const ENDING: Chapter = {
  id: "ending",
  number: 0,
  title: "The regatta",
  about: "",
  light: "dusk",
  start: { x: -1.6, y: ROAD, z: 25.2, size: NORMAL, face: 0 },
  allowed: [false, true, false],
  gold: 0,
  silver: 0,
  areas: [],
  setup(g) {
    g.add("bell", "bell", 0, 3.72, 27.5);
    g.add("cakepocket", "cake", 0, ROAD, 13.5, { s: 6 });
    for (const [i, x, z] of [
      [0, -36, 40],
      [1, 20, 44],
      [2, -8, 40],
    ])
      g.add(`boat${i}`, "fishingboat", x, 0, z, { c: i, t: i * 0.7 });
    g.add("hands", "clockhands", 0, 22.2, -69.1);
    g.add("mimmsguide", "mimmsstand", 1.6, ROAD, 25.6, { t: 0.3 });
  },
  beats: [
    look(
      "e1",
      [0, 3.4, 27.5],
      [-5, 4.4, 21],
      5.5,
      "They held the regatta a week late, with all three boats, and rang the bell for it.",
      (g) => g.say("bellring", { x: 0, y: 3.4, z: 27.5 }),
    ),
    look("e2", [-6, 1.2, 40], [6, 4.5, 26], 5.5, "Old Nan won by a length. Nan says two."),
    look(
      "e3",
      [0, 22, -70],
      [11, 25, -52],
      5.5,
      "The clock runs four minutes fast now. Nobody has the heart to mention it.",
    ),
    look(
      "e4",
      [74, 4, 24],
      [58, 7, 18],
      5.5,
      "The horses are home. One of them still smells of the sea.",
      (g) => g.say("music", { x: 74, y: 3, z: 24 }),
    ),
    look(
      "e5",
      [1.4, 2.4, 25.6],
      [-1.2, 2.7, 29.4],
      6,
      "Osbert Mimms opened his attic to visitors. Little Tidewick, tuppence, and he'll show you your own front door.",
    ),
    look(
      "e6",
      [-1.6, 2.2, 25.2],
      [-3.9, 2.5, 28.2],
      6,
      "And the whistle went back where it was borrowed from. Most of the time.",
    ),
    look("e7", [0, 6, -4], [0, 9, 44], 7, "The end."),
  ],
};
