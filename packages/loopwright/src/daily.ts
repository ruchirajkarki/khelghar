import { Course, type Hoop, type Place, type PlaceId, type Prop } from "./course";
import { PLACES } from "./places";
import { between, makeRng, pick, type Rng } from "./random";

/** Day 1 of the daily ride, by the date in Nepal. */
export const DAILY_FROM = "2026-12-23";
const DAY = 86_400_000;

/** Today's number, from 1, by the clock in Kathmandu (UTC+5:45). */
export function dayNumber(now: number): number {
  const nepal = Math.floor((now + 5.75 * 3_600_000) / DAY);
  return Math.max(1, nepal - Math.floor(Date.parse(`${DAILY_FROM}T00:00:00Z`) / DAY) + 1);
}

type Where = Partial<Prop>;
/** Ways to fill a stretch, for each kind of place. */
interface Kit {
  /** Things with a way through: kind, height of the middle of the hole. */
  doors: [kind: string, y: number, e?: Where][];
  /** Tall things to go round. */
  posts: [kind: string, e?: Where][];
  /** Things right across, to go over or under: the height to aim for. */
  bars: [kind: string, y: number, e?: Where][];
  sides: [kind: string, l: number, gap: number, e?: Where][];
}

const TURN = Math.PI / 2;
const sea = (y: number): Where => ({ abs: true, y });
const KITS: Record<string, Kit> = {
  seaside: {
    doors: [["towngate", 8]],
    posts: [["helter"], ["clocktower"], ["lighthouse"], ["helter"]],
    bars: [
      ["ferris", 14, { yaw: TURN }],
      ["bigtop", 22],
    ],
    sides: [
      ["terrace", 46, 19],
      ["villa", -46, 23],
    ],
  },
  factory: {
    doors: [
      ["press", 7],
      ["furnace", 7],
      ["press", 7],
    ],
    posts: [["piston"], ["chimney"], ["piston"], ["tank"]],
    bars: [
      ["conveyor", 12, { y: 17 }],
      ["pipes", 16, { y: 6 }],
      ["crane", 12],
      ["conveyor", 19, { y: 8 }],
    ],
    sides: [["bay", 0, 20]],
  },
  canyon: {
    doors: [
      ["arch", 11],
      ["rockgate", 12],
      ["arch", 12],
    ],
    posts: [["spire"], ["stub"], ["spire"]],
    bars: [
      ["trestle", 12],
      ["trestle", 34],
    ],
    sides: [
      ["scrub", 20, 37],
      ["boulder", -25, 81],
    ],
  },
  storm: {
    doors: [
      ["wreck", 8, sea(0)],
      ["rig", 11, sea(0)],
    ],
    posts: [
      ["spout", sea(0)],
      ["stack", sea(-4)],
      ["spout", sea(0)],
    ],
    bars: [["freighter", 22, { abs: true, y: 0, yaw: 1.2 }]],
    sides: [],
  },
  clouds: {
    doors: [],
    posts: [
      ["balloon", sea(14)],
      ["peak", sea(-5)],
      ["balloon", sea(20)],
      ["pylon", sea(-5)],
    ],
    bars: [
      ["airship", 40, { abs: true, y: 16, yaw: 1.2 }],
      ["airship", 14, { abs: true, y: 22, yaw: -1 }],
    ],
    sides: [
      ["cloudbank", 46, 60, sea(3)],
      ["cloudbank", -48, 60, sea(4)],
    ],
  },
  launchpad: {
    doors: [
      ["rack", 7.5],
      ["hangar", 13],
      ["rack", 7.5],
    ],
    posts: [["mast"], ["sphere"], ["dish"], ["gantry"]],
    bars: [],
    sides: [
      ["cones", 9, 60],
      ["cones", -9, 60],
    ],
  },
};

const THEMES: PlaceId[] = ["seaside", "factory", "canyon", "storm", "clouds", "launchpad"];

function fill(
  r: Rng,
  kit: Kit,
  s: number,
  out: { props: Prop[]; holes: Place["holes"]; hoops: Hoop[] },
  high: number,
) {
  const ways: (() => number)[] = [
    // A weave between tall things.
    () => {
      const side = r() < 0.5 ? 1 : -1;
      const n = 3;
      const gap = between(r, 40, 48);
      for (let i = 0; i < n; i++) {
        const [kind, e] = pick(r, kit.posts);
        out.props.push({
          kind,
          s: s + i * gap,
          l: side * (i % 2 ? -1 : 1) * between(r, 7, 11),
          ...e,
        });
      }
      if (r() < 0.7)
        out.hoops.push({ s: s + gap * 0.5, l: 0, y: between(r, high, high + 14), r: 5 });
      return (n - 1) * gap;
    },
    // One big thing in the middle, a ring beside it.
    () => {
      const [kind, e] = pick(r, kit.posts);
      const l = between(r, -5, 5);
      out.props.push({ kind, s: s + 20, l, ...e });
      out.hoops.push({
        s: s + 20,
        l: l > 0 ? l - 15 : l + 15,
        y: between(r, high, high + 16),
        r: 5,
      });
      return 40;
    },
  ];
  if (kit.doors.length)
    ways.push(() => {
      const [kind, y, e] = pick(r, kit.doors);
      const l = between(r, -7, 7);
      out.props.push({ kind, s: s + 30, l, ...e });
      out.holes.push({ s: s + 30, l, y });
      return 60;
    });
  if (kit.bars.length)
    ways.push(() => {
      const [kind, y, e] = pick(r, kit.bars);
      const l = kind === "ferris" ? 12 : 0;
      out.props.push({ kind, s: s + 30, l, ...e });
      out.hoops.push({ s: s + 30, l: 0, y, r: 5 });
      return 60;
    });
  return pick(r, ways)();
}

/** The course for a day. The same day gives the same course on every device. */
export function dailyPlace(day: number): Place {
  const r = makeRng(day * 7919 + 17);
  const id = THEMES[(day * 5 + Math.floor(r() * 2)) % THEMES.length];
  const base = PLACES.find((p) => p.id === id) as Place;
  const kit = KITS[id];
  const out = { props: [] as Prop[], holes: [] as Place["holes"], hoops: [] as Hoop[] };
  const gates: Place["gates"] = [];
  const inAir = id === "clouds";
  const high = inAir ? 22 : 13;
  let s = 150;
  for (let part = 0; part < 4; part++) {
    for (let k = 0; k < 2; k++) s += fill(r, kit, s, out, high) + between(r, 56, 70);
    if (part < 3) {
      gates.push({ s: s + 10, l: 0, y: inAir ? 24 : 14, speed: 27 + Math.round(between(r, 0, 4)) });
      s += 10 + 84;
    }
  }
  const end = s + 100;
  for (const [kind, l, gap, e] of kit.sides)
    for (let q = 90; q < end; q += gap)
      out.props.push({
        kind,
        s: q,
        l,
        ...e,
        yaw: kind === "terrace" || kind === "villa" ? -Math.sign(l) * TURN : 0,
      });
  out.props.push({ kind: "crowd", s: end, l: -7 });
  if (id === "factory") out.props.push({ kind: "chimney", s: 60, l: 36 });
  const legs = [{ len: 140, turn: 0 }];
  let left = end + 60 - 140;
  let bend = r() < 0.5 ? 1 : -1;
  while (left > 0) {
    const len = Math.min(left, between(r, 200, 300));
    legs.push({ len, turn: left > len ? bend * between(r, 14, 58) : 0 });
    bend = -bend;
    left -= len;
  }
  // The land the station stands on moves with it.
  const move = base.station.s - end;
  const near = (q: number) =>
    q < 260 ? q : q + move > base.station.s - 130 ? q + move : 260 + ((q - 260) % 90);
  const ground: Place["ground"] =
    id === "seaside"
      ? (q, l) => 3.4 + 0.3 * Math.sin(q * 0.02) * Math.cos(l * 0.03)
      : id === "canyon"
        ? (q, l) => base.ground(q < 940 ? q : 940 - (q - 940) * 0.6, l)
        : (q, l) => base.ground(near(q), l);
  return {
    ...base,
    name: base.name,
    legs,
    props: out.props,
    holes: out.holes,
    hoops: out.hoops,
    gates,
    gaps: [],
    stops: [],
    ground,
    station: { ...base.station, s: end },
    aboard: [0, 1, 2, 3, 4, 5]
      .sort((a, b) => ((a * 7 + day * 3) % 11) - ((b * 7 + day * 3) % 11))
      .slice(0, 4),
  };
}

export const dailyCourse = (day: number) => new Course(dailyPlace(day));
