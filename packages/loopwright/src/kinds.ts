import type { Shape, V3 } from "./shape";

/**
 * Every kind of thing that can stand on a course, and the parts of it you can
 * hit. Made about its own foot, facing -z (the way the corridor runs), x to
 * the right. The art in the web app is modelled to these sizes. Moving parts
 * count as solid everywhere they reach. No solids: it is only there to look at.
 */
export interface Kind {
  solids: Shape[];
}

const box = (
  x: number,
  y: number,
  z: number,
  hx: number,
  hy: number,
  hz: number,
  yaw = 0,
): Shape => ({
  t: "box",
  c: [x, y, z],
  h: [hx, hy, hz],
  yaw,
});
/** A box standing on y0, given by full width, height and depth. */
const slab = (w: number, h: number, d: number, y0 = 0, x = 0, z = 0): Shape =>
  box(x, y0 + h / 2, z, w / 2, h / 2, d / 2);
const post = (r: number, h: number, x = 0, z = 0, y0 = 0): Shape => ({
  t: "post",
  c: [x, y0 + h / 2, z],
  r,
  h: h / 2,
});
const beam = (a: V3, b: V3, r: number): Shape => ({ t: "beam", a, b, r });
const ball = (x: number, y: number, z: number, r: number): Shape => ({
  t: "ball",
  c: [x, y, z],
  r,
});
const disc = (x: number, y: number, z: number, r: number, h: number): Shape => ({
  t: "disc",
  c: [x, y, z],
  r,
  h,
});
/** A wall with one hole: w and h of the wall, then the hole's width, foot and top. */
const wall = (w: number, h: number, d: number, hw: number, y0: number, y1: number): Shape[] => [
  slab((w - hw) / 2, h, d, 0, -(hw + w) / 4),
  slab((w - hw) / 2, h, d, 0, (hw + w) / 4),
  ...(y1 < h ? [slab(hw, h - y1, d, y1)] : []),
  ...(y0 > 0 ? [slab(hw, y0, d, 0)] : []),
];

const none: Kind = { solids: [] };

export const KINDS: Record<string, Kind> = {
  // The seaside town
  terrace: { solids: [slab(7, 10, 9), slab(7, 3.5, 5, 10)] },
  villa: { solids: [slab(9, 8.5, 9), slab(8, 3.5, 5, 8.5)] },
  hotel: { solids: [slab(16, 17, 12), slab(13, 4, 9, 17)] },
  shop: { solids: [slab(8, 7, 8)] },
  clocktower: { solids: [slab(7, 30, 7), slab(4, 8, 4, 30)] },
  towngate: {
    solids: [...wall(30, 19, 6, 15, 0, 14), slab(5, 26, 7, 0, -11), slab(5, 26, 7, 0, 11)],
  },
  pier: { solids: [slab(12, 1.2, 10, 7), post(0.5, 7, -4.5), post(0.5, 7, 4.5)] },
  pavilion: { solids: [slab(15, 8, 15, 8), ball(0, 17, 0, 5)] },
  ferris: { solids: [disc(0, 21, 0, 18.5, 1.8), box(0, 10, 0, 1.5, 10, 4)] },
  helter: { solids: [post(4.6, 14), post(3.4, 9, 0, 0, 14), post(1.6, 4, 0, 0, 23)] },
  carousel: { solids: [post(8, 6.5), post(4, 3, 0, 0, 6.5)] },
  bigtop: { solids: [post(13, 7), post(8, 5, 0, 0, 7), post(2, 5, 0, 0, 12)] },
  lighthouse: { solids: [post(4.4, 16), post(3.5, 14, 0, 0, 16), post(2.4, 6, 0, 0, 30)] },
  trawler: {
    solids: [slab(4.6, 3.2, 14, -0.5), slab(3, 3.5, 4, 2.5, 0, 2), post(0.35, 9, 0, -2, 2)],
  },
  oldtrack: none,
  hut: none,
  lamp: none,
  bench: none,
  bunting: none,
  rocks: none,
  rowboat: none,
  parasol: none,
  crowd: none,
  gulls: none,
  palmette: none,

  // The factory
  bay: { solids: [slab(1.6, 40, 1.8, 0, -33), slab(1.6, 40, 1.8, 0, 33)] },
  endwall: { solids: wall(80, 52, 2, 18, 2, 19) },
  press: {
    solids: [
      slab(4, 24, 8, 0, -8.5),
      slab(4, 24, 8, 0, 8.5),
      slab(21, 12, 8, 14),
      slab(13, 1.5, 8),
    ],
  },
  gear: { solids: [disc(0, 0, 0, 9.6, 1.5)] },
  gearstand: { solids: [slab(3, 14, 4)] },
  conveyor: { solids: [slab(56, 2.4, 4, 0)] },
  furnace: { solids: [...wall(26, 24, 14, 13, 0, 14)] },
  crane: { solids: [slab(62, 3, 4, 31), box(0, 25, 0, 3, 6, 3)] },
  ladle: { solids: [post(3.4, 6.5), slab(8, 2, 2, 6.5)] },
  tank: { solids: [post(5, 14)] },
  pipes: { solids: [slab(60, 3, 2.4, 0)] },
  boiler: { solids: [slab(9, 9, 16)] },
  piston: { solids: [slab(6, 16, 6)] },
  crates: { solids: [slab(6, 4, 5)] },
  chimney: { solids: [post(3.6, 46)] },

  // The canyon
  spire: { solids: [post(5.4, 14), post(3.8, 16, 0.6, 0, 14), post(2.4, 10, 1, 0.6, 30)] },
  stub: { solids: [post(7.5, 9), post(5, 6, 0, 0, 9)] },
  arch: { solids: [post(5, 20, -14), post(5, 20, 14), beam([-13, 21, 0], [13, 21, 0], 4)] },
  rockgate: { solids: wall(110, 56, 14, 19, 3, 22) },
  trestle: {
    solids: [slab(120, 3, 5, 24), ...[-45, -27, -9, 9, 27, 45].map((x) => slab(1.6, 24, 6, 0, x))],
  },
  railway: { solids: [slab(5, 6.5, 40, 0)] },
  watertower: { solids: [post(3.6, 6, 0, 0, 8), slab(5, 8, 5)] },
  headframe: { solids: [slab(6, 18, 6)] },
  cactus: none,
  scrub: none,
  boulder: none,
  buzzards: none,
  locomotive: none,

  // The storm at sea
  freighter: {
    solids: [
      slab(12, 11, 62, -2),
      slab(11, 9, 10, 9, 0, 20),
      post(0.8, 14, 0, -10, 9),
      post(0.8, 14, 0, 6, 9),
    ],
  },
  rig: {
    solids: [
      slab(34, 9, 34, 22),
      post(2, 23, -14, -14),
      post(2, 23, 14, -14),
      post(2, 23, -14, 14),
      post(2, 23, 14, 14),
      slab(6, 22, 6, 31, 8, 6),
    ],
  },
  stack: { solids: [post(6.5, 16), post(4.6, 14, 0, 0, 16)] },
  wreck: { solids: [...wall(34, 20, 8, 17, 0, 15)] },
  spout: { solids: [post(4, 80)] },
  rocklight: { solids: [post(9, 6), post(3.6, 26, 0, 0, 6), post(2.6, 6, 0, 0, 32)] },
  buoy: none,
  lifeboat: none,

  // Above the clouds
  balloon: { solids: [ball(0, 13, 0, 7.4), slab(2.4, 2.4, 2.4, 0)] },
  airship: { solids: [beam([0, 10, -26], [0, 10, 26], 8), slab(4, 3, 12, 0)] },
  peak: { solids: [post(13, 10), post(8.5, 12, 0, 0, 10), post(4.2, 11, 0, 0, 22)] },
  observatory: { solids: [post(9, 9), ball(0, 9, 0, 9)] },
  pylon: { solids: [slab(3.4, 30, 3.4)] },
  cloudbank: none,
  geese: none,
  kite: none,

  // The launch site
  rocket: { solids: [post(4.6, 58), post(3, 10, 0, 0, 58)] },
  gantry: { solids: [slab(9, 66, 9)] },
  hangar: { solids: wall(64, 40, 60, 30, 0, 28) },
  mast: { solids: [slab(1.6, 34, 1.6)] },
  sphere: { solids: [ball(0, 11, 0, 7.5), post(4, 5)] },
  rack: { solids: wall(26, 17, 5, 15, 0, 13) },
  dish: { solids: [ball(0, 11, 0, 7), slab(4, 8, 4)] },
  bunker: { solids: [slab(14, 6, 10)] },
  truck: none,
  cones: none,
};
