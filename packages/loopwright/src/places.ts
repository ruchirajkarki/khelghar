import { Course, type Place, type PlaceId, type Prop } from "./course";
import { CLERK, KID, NAN, SAILOR, SINGER, TEEN } from "./people";
import { between, makeRng } from "./random";

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const wave = (s: number, l: number) =>
  Math.sin(s * 0.021 + 1.3) * Math.cos(l * 0.033) + 0.5 * Math.sin(s * 0.053 + l * 0.047);

type Row = [kind: string, s: number, l: number, extra?: Partial<Prop>];
const lay = (rows: Row[]): Prop[] => rows.map(([kind, s, l, e]) => ({ kind, s, l, ...e }));

/** A row of buildings along one side of a street. */
function row(
  kinds: string[],
  s0: number,
  s1: number,
  l: number,
  gap: number,
  seed: number,
): Prop[] {
  const r = makeRng(seed);
  const out: Prop[] = [];
  let k = 0;
  for (let s = s0; s < s1; s += gap) {
    out.push({
      kind: kinds[k++ % kinds.length],
      s,
      l: l + between(r, -0.6, 0.6),
      yaw: l < 0 ? Math.PI / 2 : -Math.PI / 2,
    });
  }
  return out;
}

/** The same thing again and again along the way. */
const every = (
  kind: string,
  s0: number,
  s1: number,
  gap: number,
  l: number,
  e?: Partial<Prop>,
): Prop[] => {
  const out: Prop[] = [];
  for (let s = s0; s <= s1; s += gap) out.push({ kind, s, l, ...e });
  return out;
};

const TURN = Math.PI / 2;

// --- 1. The seaside town ----------------------------------------------------------

const seasideGround = (s: number, l: number) => {
  // Beach on the right, falling into the sea; the town is a little higher.
  const inland = smooth(430, 520, s) * (1 - smooth(1290, 1360, s));
  const beach = 2.6 - 6 * smooth(6, 62, l) + 1.2 * smooth(-20, -45, l);
  return beach * (1 - inland) + (3.4 + 0.3 * wave(s, l)) * inland;
};

const seaside: Place = {
  id: "seaside",
  name: "Saltmouth",
  legs: [
    { len: 220, turn: 0 },
    { len: 240, turn: 24 },
    { len: 200, turn: -38 },
    { len: 220, turn: 6 },
    { len: 260, turn: 46 },
    { len: 200, turn: -30 },
    { len: 260, turn: 12 },
  ],
  half: 34,
  roof: 66,
  ground: seasideGround,
  water: 0,
  props: [
    ...lay([
      ["oldtrack", 0, 0],
      ["parasol", 90, 6],
      ["parasol", 101, 11],
      ["parasol", 118, 5],
      ["hut", 82, -27, { yaw: TURN }],
      ["rowboat", 150, 14, { yaw: 0.7 }],
      ["trawler", 330, 30, { y: 2, abs: true, yaw: 0.6 }],
      // The pier runs across the beach and out to sea.
      ...[-14, -4, 6, 16, 26, 36, 46].map(
        (l): Row => ["pier", 262, l, { yaw: TURN, y: 0, abs: true }],
      ),
      ["pavilion", 262, 31, { abs: true }],
      ["rocks", 385, 26],
      ["rocks", 402, 34],
      ["trawler", 212, 40, { y: 2, abs: true, yaw: -0.4 }],
      ["towngate", 520, 0],
      ["clocktower", 636, 0],
      ["bunting", 580, 0, { y: 11 }],
      ["bunting", 700, 0, { y: 11 }],
      ["bunting", 740, 0, { y: 11 }],
      ["ferris", 984, 13, { yaw: TURN }],
      ["helter", 940, -9],
      ["carousel", 1010, -15],
      ["bigtop", 1078, 15],
      ["helter", 1120, -12],
      ["crowd", 962, -14],
      ["crowd", 1040, -6],
      ["lighthouse", 1352, 2],
      ["trawler", 1300, 26, { y: 2, abs: true, yaw: 0.2 }],
      ["trawler", 1402, -28, { y: 2, abs: true, yaw: 2.6 }],
      ["rocks", 1352, 10],
      ["rocks", 1345, -8],
      ["crowd", 1545, -7],
    ]),
    ...row(["terrace", "terrace", "villa", "hotel", "terrace", "villa"], 100, 420, -45, 17, 3),
    ...every("lamp", 96, 420, 27, -30),
    ...row(["hut", "hut"], 130, 240, -24, 5, 5),
    ...row(
      ["villa", "terrace", "shop", "terrace", "hotel", "terrace", "shop"],
      548,
      860,
      -20,
      16,
      11,
    ),
    ...row(
      ["terrace", "shop", "villa", "terrace", "terrace", "hotel", "villa"],
      548,
      860,
      20,
      16,
      12,
    ),
    ...row(["villa", "hotel", "terrace"], 560, 860, -44, 21, 13),
    ...row(["villa", "terrace", "villa"], 560, 860, 44, 21, 14),
    ...every("lamp", 560, 850, 36, -11),
    ...every("lamp", 578, 850, 36, 11),
    ...row(["terrace", "villa"], 930, 1260, 46, 22, 15),
    ...row(["terrace", "hotel", "villa"], 930, 1260, -46, 22, 16),
  ],
  holes: [{ s: 520, l: 0, y: 11 }],
  gates: [
    { s: 420, l: -4, y: 13, speed: 27 },
    { s: 880, l: 0, y: 15, speed: 28 },
    { s: 1215, l: 0, y: 14, speed: 27 },
  ],
  hoops: [
    { s: 180, l: 4, y: 11, r: 5 },
    { s: 262, l: -30, y: 13, r: 5 },
    { s: 790, l: 0, y: 24, r: 5 },
    { s: 1040, l: 2, y: 26, r: 5 },
    { s: 1352, l: -16, y: 18, r: 5 },
  ],
  gaps: [],
  stops: [{ s: 760, l: 6, y: 9, who: KID }],
  station: { s: 1540, l: 0, y: 7 },
  aboard: [NAN, SAILOR],
  start: { y: 19, l: 0, speed: 19 },
};

// --- 2. The factory ----------------------------------------------------------------

const factory: Place = {
  id: "factory",
  name: "Hammerfall Works",
  legs: [
    { len: 160, turn: 0 },
    { len: 420, turn: 18 },
    { len: 420, turn: -46 },
    { len: 340, turn: 34 },
    { len: 260, turn: 0 },
  ],
  half: 27,
  roof: 34,
  ground: () => 0,
  water: null,
  props: [
    ...lay([
      ["chimney", 60, 34],
      ["chimney", 84, 42],
      ["chimney", 40, -40],
      ["tank", 96, -24],
      ["tank", 112, -24],
      ["crates", 70, -12, { yaw: 0.3 }],
      ["crates", 84, 15, { yaw: 1.2 }],
      ["endwall", 142, 0],
      ["boiler", 190, -20],
      ["boiler", 214, -20],
      ["boiler", 238, -20],
      ["tank", 200, 21],
      ["tank", 216, 21],
      ["pipes", 226, 0, { y: 18 }],
      ["pipes", 258, 0, { y: 5 }],
      ["press", 316, 7],
      ["press", 372, -9],
      ["conveyor", 416, 0, { y: 11, yaw: 0.22 }],
      ["gearstand", 560, -14],
      ["gear", 560, -14, { y: 14 }],
      ["gear", 560, 16, { y: 21, scale: 0.86 }],
      ["gearstand", 606, 14],
      ["gear", 606, 14, { y: 15 }],
      ["crane", 672, 0],
      ["ladle", 672, -12, { y: 9 }],
      ["furnace", 724, 0],
      ["ladle", 756, 14, { y: 4 }],
      ["piston", 878, -12],
      ["piston", 878, 12],
      ["piston", 912, 0, { y: 18 }],
      ["conveyor", 954, 0, { y: 18, yaw: -0.25 }],
      ["pipes", 980, 0, { y: 3 }],
      ["press", 1026, 0],
      ["gear", 1160, -13, { y: 12 }],
      ["gear", 1196, 14, { y: 20 }],
      ["furnace", 1250, -4],
      ["crane", 1288, 0],
      ["endwall", 1326, 0],
      ["crates", 1380, 16],
      ["tank", 1370, -24],
      ["chimney", 1390, 36],
      ["crowd", 1546, -7],
    ]),
    ...every("bay", 152, 1316, 20, 0),
  ],
  holes: [
    { s: 142, l: 0, y: 10 },
    { s: 316, l: 7, y: 7 },
    { s: 372, l: -9, y: 7 },
    { s: 724, l: 0, y: 7 },
    { s: 912, l: 0, y: 10 },
    { s: 1026, l: 0, y: 7 },
    { s: 1250, l: -4, y: 7 },
    { s: 1326, l: 0, y: 11 },
  ],
  gates: [
    { s: 462, l: 0, y: 14, speed: 25 },
    { s: 790, l: 0, y: 14, speed: 26 },
    { s: 1066, l: 0, y: 14, speed: 27 },
  ],
  hoops: [
    { s: 210, l: 4, y: 10, r: 4.6 },
    { s: 416, l: 6, y: 20, r: 4.6 },
    { s: 584, l: 0, y: 18, r: 4.6 },
    { s: 954, l: 0, y: 11, r: 4.6 },
    { s: 1178, l: 0, y: 16, r: 4.6 },
  ],
  gaps: [],
  stops: [{ s: 640, l: 0, y: 12, who: TEEN }],
  station: { s: 1545, l: 0, y: 6 },
  aboard: [NAN, KID],
  start: { y: 14, l: 0, speed: 22 },
};

// --- 3. The canyon -------------------------------------------------------------------

const canyonGround = (s: number, l: number) => {
  const a = Math.abs(l + 4 * Math.sin(s * 0.013));
  const wall = 62 * smooth(33, 52, a + 3 * wave(s * 2.2, l)) + 14 * smooth(56, 90, a);
  // The river has cut a chasm right across.
  const chasm = 34 * smooth(1002, 1010, s) * (1 - smooth(1052, 1060, s)) * (1 - smooth(36, 46, a));
  const river = 2.4 * (1 - smooth(5, 12, Math.abs(l - 10 - 6 * Math.sin(s * 0.017))));
  return 4 + 1.6 * wave(s, l) + wall - chasm - river;
};

const canyon: Place = {
  id: "canyon",
  name: "Coffin Creek",
  legs: [
    { len: 160, turn: 0 },
    { len: 260, turn: -50 },
    { len: 260, turn: 62 },
    { len: 260, turn: -34 },
    { len: 200, turn: 0 },
    { len: 300, turn: 56 },
    { len: 260, turn: -20 },
  ],
  half: 28,
  roof: 70,
  ground: canyonGround,
  water: null,
  props: [
    ...lay([
      ["watertower", 70, 18],
      ["headframe", 96, -20],
      ["cactus", 62, -10],
      ["cactus", 88, 12],
      ["cactus", 120, -14],
      ["spire", 168, 6],
      ["spire", 196, -14],
      ["stub", 224, 16],
      ["arch", 268, 0],
      ["spire", 304, 12],
      ["stub", 330, -12],
      ["rockgate", 474, 2],
      ["trestle", 560, 0],
      ["boulder", 540, 8],
      ["boulder", 584, -14],
      ["spire", 612, 14],
      ["arch", 668, 5],
      ["spire", 700, -8],
      ["spire", 724, 10],
      ["stub", 744, -16],
      ["arch", 800, -4],
      ["trestle", 846, 0],
      ["watertower", 878, 20],
      ["stub", 940, -18],
      ["arch", 1120, 3],
      ["spire", 1158, -10],
      ["spire", 1186, 8],
      ["spire", 1214, -6],
      ["stub", 1240, 14],
      ["rockgate", 1390, 0],
      ["trestle", 1450, 0],
      ["spire", 1488, 18],
      ["headframe", 1560, 22],
      ["watertower", 1600, -20],
      ["cactus", 1590, 12],
      ["cactus", 1620, 15],
      ["crowd", 1664, -7],
      ["buzzards", 420, 6, { y: 44 }],
      ["buzzards", 980, -4, { y: 48 }],
    ]),
    ...every("railway", 640, 960, 40, -22),
    { kind: "locomotive", s: 640, l: -22 },
    ...every("cactus", 380, 460, 26, -18),
    ...every("scrub", 60, 1640, 34, 20),
    ...every("scrub", 77, 1640, 41, -19),
    ...every("boulder", 140, 1600, 90, -24),
    ...every("boulder", 190, 1600, 110, 25),
  ],
  holes: [
    { s: 268, l: 0, y: 14 },
    { s: 474, l: 2, y: 16 },
    { s: 560, l: 0, y: 15 },
    { s: 668, l: 5, y: 14 },
    { s: 800, l: -4, y: 15 },
    { s: 1120, l: 3, y: 15 },
    { s: 1390, l: 0, y: 16 },
  ],
  gates: [
    { s: 396, l: 0, y: 18, speed: 28 },
    { s: 900, l: 0, y: 17, speed: 29 },
    { s: 1300, l: 0, y: 18, speed: 28 },
  ],
  hoops: [
    { s: 182, l: -4, y: 20, r: 5 },
    { s: 560, l: 0, y: 36, r: 5 },
    { s: 712, l: 0, y: 22, r: 5 },
    { s: 846, l: -4, y: 15, r: 5 },
    { s: 1200, l: 0, y: 24, r: 5 },
    { s: 1450, l: 0, y: 15, r: 5 },
  ],
  gaps: [{ s0: 1008, s1: 1052, y: 17, l: 0, half: 15, lo: 9, hi: 36 }],
  stops: [{ s: 360, l: -4, y: 14, who: CLERK }],
  station: { s: 1660, l: 0, y: 11 },
  aboard: [NAN, KID, TEEN],
  start: { y: 18, l: 0, speed: 23 },
};

// --- 4. The storm at sea ---------------------------------------------------------------

const storm: Place = {
  id: "storm",
  name: "The Drowning Mile",
  legs: [
    { len: 160, turn: 0 },
    { len: 260, turn: 40 },
    { len: 300, turn: -70 },
    { len: 280, turn: 44 },
    { len: 280, turn: -30 },
    { len: 420, turn: 24 },
  ],
  half: 36,
  roof: 66,
  ground: (s, l) =>
    -30 +
    31 * (1 - smooth(40, 90, s)) * (1 - smooth(20, 40, Math.abs(l))) +
    34 * smooth(1610, 1650, s) * (1 - smooth(16, 40, Math.abs(l))),
  water: 1.6,
  props: [
    ...lay([
      ["buoy", 120, 14, { abs: true, y: 1 }],
      ["stack", 176, -8, { y: -3, abs: true }],
      ["stack", 214, 13, { y: -6, abs: true }],
      ["freighter", 288, -4, { abs: true, y: 0, yaw: 1.25 }],
      ["lifeboat", 330, 16, { abs: true, y: 1 }],
      ["rig", 470, 0, { abs: true, y: 0 }],
      ["buoy", 520, -12, { abs: true, y: 1 }],
      ["spout", 566, 14, { abs: true, y: 0 }],
      ["spout", 600, -13, { abs: true, y: 0 }],
      ["stack", 640, 6, { abs: true, y: -4 }],
      ["wreck", 802, 0, { abs: true, y: 0 }],
      ["spout", 856, -8, { abs: true, y: 0 }],
      ["spout", 890, 12, { abs: true, y: 0 }],
      ["spout", 922, -14, { abs: true, y: 0 }],
      ["freighter", 996, 10, { abs: true, y: 0, yaw: -1.2 }],
      ["wreck", 1182, 4, { abs: true, y: 0 }],
      ["rig", 1256, -4, { abs: true, y: 0 }],
      ["stack", 1320, 14, { abs: true, y: -3 }],
      ["stack", 1348, -14, { abs: true, y: -6 }],
      ["rocklight", 1500, -10, { abs: true, y: -1 }],
      ["buoy", 1420, 10, { abs: true, y: 1 }],
      ["crowd", 1666, -7],
    ]),
  ],
  holes: [
    { s: 470, l: 0, y: 11 },
    { s: 802, l: 0, y: 8 },
    { s: 1182, l: 4, y: 8 },
    { s: 1256, l: -4, y: 11 },
  ],
  gates: [
    { s: 388, l: 0, y: 15, speed: 28 },
    { s: 716, l: 0, y: 14, speed: 29 },
    { s: 1086, l: 0, y: 14, speed: 29 },
    { s: 1396, l: 0, y: 16, speed: 28 },
  ],
  hoops: [
    { s: 200, l: 2, y: 8, r: 5 },
    { s: 288, l: 0, y: 24, r: 5 },
    { s: 584, l: 0, y: 16, r: 5 },
    { s: 874, l: 2, y: 7, r: 5 },
    { s: 996, l: 0, y: 26, r: 5 },
    { s: 1334, l: 0, y: 20, r: 5 },
    { s: 1500, l: 8, y: 20, r: 5 },
  ],
  gaps: [],
  stops: [{ s: 680, l: 0, y: 11, who: SAILOR }],
  station: { s: 1666, l: 0, y: 11 },
  aboard: [NAN, KID, TEEN, CLERK],
  start: { y: 17, l: 0, speed: 24 },
};

// --- 5. Above the clouds ------------------------------------------------------------------

const clouds: Place = {
  id: "clouds",
  name: "The Ninth Cloud",
  legs: [
    { len: 160, turn: 0 },
    { len: 300, turn: -80 },
    { len: 300, turn: 90 },
    { len: 280, turn: -60 },
    { len: 260, turn: 50 },
    { len: 420, turn: -30 },
  ],
  half: 40,
  roof: 84,
  ground: (s, l) => {
    const land =
      Math.max(1 - smooth(40, 100, s), smooth(1590, 1650, s)) * (1 - smooth(18, 46, Math.abs(l)));
    return -40 + 46 * land;
  },
  water: 0,
  props: [
    ...lay([
      ["balloon", 170, 10, { abs: true, y: 14 }],
      ["balloon", 198, -12, { abs: true, y: 22 }],
      ["balloon", 226, 2, { abs: true, y: 4 }],
      ["balloon", 256, 18, { abs: true, y: 26 }],
      ["balloon", 286, -8, { abs: true, y: 12 }],
      ["airship", 460, 4, { abs: true, y: 14, yaw: 1.1 }],
      ["balloon", 500, -16, { abs: true, y: 26 }],
      ["peak", 556, 10, { abs: true, y: -6 }],
      ["peak", 596, -13, { abs: true, y: -10 }],
      ["pylon", 580, 26, { abs: true, y: -4 }],
      ["pylon", 640, 0, { abs: true, y: -8 }],
      ["observatory", 676, 16, { abs: true, y: 4 }],
      ["balloon", 700, -8, { abs: true, y: 16 }],
      ["airship", 972, -6, { abs: true, y: 10, yaw: -0.5 }],
      ["airship", 1034, 14, { abs: true, y: 26, yaw: 0.8 }],
      ["peak", 1078, -9, { abs: true, y: -4 }],
      ["peak", 1106, 14, { abs: true, y: -8 }],
      ["balloon", 1230, 0, { abs: true, y: 10 }],
      ["balloon", 1252, 14, { abs: true, y: 20 }],
      ["balloon", 1252, -14, { abs: true, y: 20 }],
      ["balloon", 1276, 0, { abs: true, y: 30 }],
      ["peak", 1330, 18, { abs: true, y: -6 }],
      ["pylon", 1366, -12, { abs: true, y: -6 }],
      ["observatory", 1470, -16, { abs: true, y: 6 }],
      ["crowd", 1646, -7],
      ["geese", 360, 6, { abs: true, y: 34 }],
      ["geese", 1130, -8, { abs: true, y: 40 }],
      ["kite", 90, 20, { y: 22 }],
    ]),
    ...every("cloudbank", 120, 1560, 60, 46, { abs: true, y: 2 }),
    ...every("cloudbank", 150, 1560, 60, -48, { abs: true, y: 4 }),
  ],
  holes: [],
  gates: [
    { s: 366, l: 0, y: 22, speed: 30 },
    { s: 770, l: 0, y: 24, speed: 31 },
    { s: 1156, l: 0, y: 22, speed: 30 },
    { s: 1420, l: 0, y: 24, speed: 28 },
  ],
  hoops: [
    { s: 212, l: -2, y: 34, r: 5.5 },
    { s: 460, l: 4, y: 38, r: 5.5 },
    { s: 576, l: -2, y: 18, r: 5.5 },
    { s: 972, l: -4, y: 34, r: 5.5 },
    { s: 1090, l: 2, y: 26, r: 5.5 },
    { s: 1252, l: 0, y: 30, r: 5.5 },
    { s: 1366, l: 4, y: 40, r: 5.5 },
  ],
  gaps: [{ s0: 846, s1: 894, y: 25, l: 0, half: 16, lo: 12, hi: 46 }],
  stops: [{ s: 322, l: 0, y: 16, who: SINGER }],
  station: { s: 1645, l: 0, y: 13 },
  aboard: [NAN, KID, TEEN, CLERK, SAILOR],
  start: { y: 20, l: 0, speed: 25 },
};

// --- 6. The launch site ---------------------------------------------------------------------

const launchpad: Place = {
  id: "launchpad",
  name: "Pad Thirteen",
  legs: [
    { len: 200, turn: 0 },
    { len: 260, turn: -30 },
    { len: 220, turn: 40 },
    { len: 120, turn: 0 },
    { len: 420, turn: 250 },
    { len: 320, turn: -40 },
    { len: 260, turn: 0 },
  ],
  half: 26,
  roof: 70,
  ground: () => 0,
  water: null,
  props: [
    ...lay([
      ["bunker", 80, -18],
      ["truck", 100, 10, { yaw: 0.4 }],
      ["mast", 130, 16],
      ["mast", 130, -16],
      ["rack", 172, 0],
      ["sphere", 212, 14],
      ["sphere", 236, -13],
      ["rack", 262, -4],
      ["hangar", 400, 0],
      ["dish", 484, 15],
      ["dish", 508, -14],
      ["mast", 534, 0],
      ["rack", 566, 6],
      ["sphere", 600, -12],
      ["sphere", 622, 12],
      ["rack", 660, 0],
      // The corridor winds round the rocket.
      ["mast", 850, -14],
      ["mast", 930, -14],
      ["mast", 1010, -14],
      ["mast", 1090, -14],
      ["gantry", 912, 12],
      ["dish", 1064, 14],
      ["rack", 1300, 0],
      ["sphere", 1330, -13],
      ["sphere", 1354, 13],
      ["mast", 1384, 0],
      ["rack", 1412, 5],
      ["bunker", 1500, 20],
      ["truck", 1540, -14],
      ["crowd", 1746, -7],
    ]),
    ...every("cones", 60, 1700, 60, 9),
    ...every("cones", 90, 1700, 60, -9),
  ],
  holes: [
    { s: 172, l: 0, y: 7.5 },
    { s: 262, l: -4, y: 7.5 },
    { s: 400, l: 0, y: 13 },
    { s: 566, l: 6, y: 7.5 },
    { s: 660, l: 0, y: 7.5 },
    { s: 1300, l: 0, y: 7.5 },
    { s: 1412, l: 5, y: 7.5 },
  ],
  gates: [
    { s: 304, l: 0, y: 13, speed: 29 },
    { s: 740, l: 0, y: 12, speed: 34 },
    { s: 980, l: 0, y: 34, speed: 30 },
    { s: 1240, l: 0, y: 24, speed: 30 },
    { s: 1560, l: 0, y: 14, speed: 27 },
  ],
  hoops: [
    { s: 224, l: 0, y: 16, r: 5 },
    { s: 400, l: -6, y: 20, r: 5 },
    { s: 496, l: 0, y: 14, r: 5 },
    { s: 850, l: 4, y: 24, r: 5 },
    { s: 930, l: 0, y: 34, r: 5 },
    { s: 1064, l: -4, y: 42, r: 5 },
    { s: 1342, l: 0, y: 14, r: 5 },
  ],
  gaps: [],
  stops: [{ s: 700, l: 0, y: 10, who: SAILOR }],
  station: { s: 1745, l: 0, y: 7 },
  aboard: [NAN, KID, TEEN, CLERK, SINGER],
  start: { y: 18, l: 0, speed: 24 },
};

// --- 7. Home, to the other end of the old track -----------------------------------------------

const homecoming: Place = {
  id: "homecoming",
  name: "Saltmouth, that night",
  legs: [
    { len: 200, turn: 0 },
    { len: 240, turn: 40 },
    { len: 260, turn: -60 },
    { len: 280, turn: 30 },
    { len: 260, turn: -34 },
    { len: 240, turn: 20 },
    { len: 300, turn: 0 },
  ],
  half: 34,
  roof: 74,
  ground: (s, l) => {
    const town = smooth(330, 420, s);
    const beach = 2.6 - 6 * smooth(6, 62, l) + 1.2 * smooth(-20, -45, l);
    const late = smooth(1330, 1420, s);
    const sea = -6;
    return (
      (sea + 9.4 * (1 - smooth(30, 70, s)) * (1 - smooth(14, 40, Math.abs(l)))) * (1 - town) +
      (3.4 * (1 - late) + beach * late) * town
    );
  },
  water: 0,
  props: [
    ...lay([
      ["trawler", 130, 14, { abs: true, y: 2, yaw: 0.4 }],
      ["trawler", 176, -12, { abs: true, y: 2, yaw: 2.2 }],
      ["lighthouse", 236, 4, { abs: true, y: 1 }],
      ["rocks", 236, 12],
      ["trawler", 290, 18, { abs: true, y: 2 }],
      ["towngate", 470, 0],
      ["clocktower", 600, 4],
      ["bunting", 540, 0, { y: 11 }],
      ["bunting", 660, 0, { y: 11 }],
      ["ferris", 884, -13, { yaw: TURN }],
      ["carousel", 860, 14],
      ["helter", 926, 8],
      ["bigtop", 960, -14],
      ["helter", 1010, 14],
      ["crowd", 900, 6],
      ["crowd", 975, 7],
      ["towngate", 1072, 0],
      ["clocktower", 1130, -10],
      ...[-34, -24, -14, -4, 6, 16, 26, 36, 46].map(
        (l): Row => ["pier", 1470, l, { yaw: TURN, y: 0, abs: true }],
      ),
      ["pavilion", 1470, 31, { abs: true }],
      ["ferris", 1536, 26, { yaw: TURN }],
      ["parasol", 1560, 8],
      ["oldtrack", 1700, 0],
      ["crowd", 1690, -9],
      ["crowd", 1702, -9],
    ]),
    ...row(["villa", "terrace", "shop", "terrace", "hotel", "terrace"], 498, 770, -20, 16, 31),
    ...row(["terrace", "shop", "villa", "hotel", "terrace", "terrace"], 498, 770, 20, 16, 32),
    ...row(["villa", "hotel", "terrace"], 500, 780, -44, 21, 33),
    ...row(["terrace", "villa"], 500, 780, 44, 21, 34),
    ...row(["terrace", "hotel", "villa"], 1100, 1290, 21, 16, 35),
    ...row(["terrace", "shop", "villa"], 1160, 1290, -21, 16, 36),
    ...row(["terrace", "villa"], 830, 1040, 46, 22, 37),
    ...row(["villa", "terrace"], 830, 1040, -46, 22, 38),
    ...row(["terrace", "terrace", "villa", "hotel"], 1420, 1690, -45, 17, 39),
    ...every("lamp", 510, 770, 36, -11),
    ...every("lamp", 528, 770, 36, 11),
    ...every("lamp", 1420, 1690, 27, -30),
  ],
  holes: [
    { s: 470, l: 0, y: 11 },
    { s: 1072, l: 0, y: 11 },
  ],
  gates: [
    { s: 380, l: 0, y: 13, speed: 29 },
    { s: 800, l: 0, y: 15, speed: 30 },
    { s: 1350, l: 0, y: 15, speed: 30 },
  ],
  hoops: [
    { s: 160, l: 0, y: 7, r: 5 },
    { s: 236, l: -10, y: 18, r: 5 },
    { s: 600, l: -8, y: 22, r: 5 },
    { s: 700, l: 0, y: 24, r: 5 },
    { s: 884, l: 0, y: 22, r: 5 },
    { s: 1000, l: 0, y: 30, r: 5 },
    { s: 1200, l: 0, y: 22, r: 5 },
    { s: 1536, l: 6, y: 24, r: 5 },
  ],
  gaps: [{ s0: 1244, s1: 1284, y: 15, l: 0, half: 15, lo: 6, hi: 34 }],
  stops: [],
  station: { s: 1700, l: 0, y: 19 },
  aboard: [NAN, KID, TEEN, CLERK, SINGER, SAILOR],
  start: { y: 17, l: 0, speed: 24 },
};

export const PLACES: Place[] = [seaside, factory, canyon, storm, clouds, launchpad, homecoming];

const made = new Map<string, Course>();
export function courseOf(place: Place): Course {
  let c = made.get(place.id);
  if (!c || c.place !== place) {
    c = new Course(place);
    made.set(place.id, c);
  }
  return c;
}

export const placeById = (id: PlaceId) => PLACES.find((p) => p.id === id) as Place;
