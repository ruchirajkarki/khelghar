/**
 * The rooms, in the order Nova meets them. `par` is the best there is, and the tests make
 * the solver prove it: change a room, run `pnpm par`, and copy what it says.
 *
 * `needs` lists what the room is about. The tests take each one away and check that the
 * room can no longer be done.
 */

import type { Dim, PowerName, RoomText } from "./room";

export type World = 1 | 2 | 3 | 4;

export interface LevelText extends RoomText {
  /** Never changes, so saves keep working when rooms are added. */
  id: string;
  world: World;
  name: string;
  /** Said before the room starts: what he saw, or who is in the way. */
  story: string;
  /** The first hint: the idea, never the answer. */
  nudge: string;
  /** A guardian: `small` ends a chapter, `big` ends a world. */
  boss?: "small" | "big";
  needs: readonly (Dim | PowerName)[];
  par: { moves: number; shifts: number; powers: number };
}

/** Same floor for every flat and deep room, unless it says otherwise. */
const floor = { from: [0, 0], to: [99, 0] };

export const LEVELS: readonly LevelText[] = [
  // The Line: there is only ahead.
  {
    id: "ahead",
    world: 1,
    name: "Ahead",
    story: "There was a line, and on the line there was a light. The light was called Nova.",
    nudge: "A door ahead, and something small behind you. On a line, behind is a place too.",
    size: [19],
    dims: [1],
    stages: [
      {
        start: { at: [7], dim: 1 },
        goal: [17],
        shifts: 0,
        keys: [{ path: [[2]] }],
        doors: [{ from: [12], to: [12], key: 0 }],
      },
    ],
    needs: [],
    par: { moves: 17, shifts: 0, powers: 0 },
  },
  {
    id: "count",
    world: 1,
    name: "Count with it",
    story: "Something up ahead was opening and closing, like breathing.",
    nudge: "The gates only move when you do. Waiting is a move as well.",
    size: [21],
    dims: [1],
    stages: [
      {
        start: { at: [1], dim: 1 },
        goal: [19],
        shifts: 0,
        gates: [
          { from: [6], to: [6], beat: "###.." },
          { from: [14], to: [14], beat: "..###" },
        ],
      },
    ],
    needs: [],
    par: { moves: 17, shifts: 0, powers: 0 },
  },
  {
    id: "hold-still",
    world: 1,
    name: "Hold still",
    story:
      "A light that wasn't his burned on the line. When it blinked, he held his breath, and so did everything else.",
    nudge: "It is never dark for long enough. Unless you hold the moment.",
    size: [19],
    dims: [1],
    stages: [
      {
        start: { at: [2], dim: 1 },
        goal: [16],
        shifts: 0,
        powers: { pause: 3 },
        lights: [{ at: 9, length: 1, speed: 0, every: 5, glow: "###.." }],
      },
    ],
    needs: ["pause"],
    par: { moves: 13, shifts: 0, powers: 1 },
  },
  {
    id: "blinker",
    world: 1,
    name: "The Blinker",
    boss: "small",
    story:
      "At the end of the line sat something that had never let anyone by. It blinked at him, slowly.",
    nudge: "Its light goes dark for a moment as it flies. Hold it there, and walk through.",
    size: [24],
    dims: [1],
    stages: [
      {
        start: { at: [1], dim: 1 },
        goal: [21],
        shifts: 0,
        powers: { pause: 3 },
        walls: [{ from: [23], to: [23], look: "guardian" }],
        lights: [{ at: 21, length: 2, speed: -1, every: 14, glow: "##.", reach: 21 }],
      },
    ],
    needs: ["pause"],
    par: { moves: 19, shifts: 0, powers: 2 },
  },
  {
    id: "keeper",
    world: 1,
    name: "The Keeper of the Line",
    boss: "big",
    story:
      "“There is no more line,” said the Keeper, and filled all of it. “There is only here. Stay.”",
    nudge: "Hold a pulse while it is dark, walk through it, and touch the crack. Three times.",
    size: [26],
    dims: [1],
    stages: [
      {
        start: { at: [1], dim: 1 },
        goal: [20],
        shifts: 0,
        powers: { pause: 3 },
        walls: [{ from: [21], to: [25], look: "guardian" }],
        lights: [{ at: 20, length: 2, speed: -1, every: 14, glow: "##.", reach: 20 }],
      },
      {
        start: { at: [1], dim: 1 },
        goal: [18],
        shifts: 0,
        powers: { pause: 3 },
        walls: [{ from: [19], to: [25], look: "guardian" }],
        lights: [{ at: 18, length: 2, speed: -1, every: 11, glow: "##.", reach: 18 }],
      },
      {
        start: { at: [1], dim: 1 },
        goal: [16],
        shifts: 0,
        powers: { pause: 3 },
        walls: [{ from: [17], to: [25], look: "guardian" }],
        lights: [{ at: 16, length: 3, speed: -2, every: 6, glow: "##..", reach: 18 }],
      },
    ],
    needs: ["pause"],
    par: { moves: 52, shifts: 0, powers: 6 },
  },

  // The Flat: there is an up.
  {
    id: "up",
    world: 2,
    name: "There is an up",
    story: "The line had split, and through the split came a direction he had no word for.",
    nudge: "On the line this wall goes on for ever. It only has to end in one direction.",
    size: [19, 9],
    dims: [1, 2],
    walls: [
      floor,
      { from: [5, 1], to: [12, 1] },
      { from: [7, 1], to: [11, 2] },
      { from: [8, 1], to: [9, 3] },
    ],
    stages: [{ start: { at: [1, 2], dim: 1 }, goal: [17, 2], shifts: 3 }],
    needs: [2],
    par: { moves: 15, shifts: 1, powers: 0 },
  },
  {
    id: "thin",
    world: 2,
    name: "Thinner than a door",
    story: "Someone had left a hole in the wall, far too small for anyone with an up.",
    nudge:
      "You are three cells tall here. On a line you are only one. Stand level with the hole first.",
    size: [21, 9],
    dims: [1, 2],
    walls: [
      floor,
      { from: [4, 1], to: [9, 1] },
      { from: [5, 1], to: [9, 2] },
      { from: [10, 1], to: [10, 3], look: "glass" },
      { from: [10, 5], to: [10, 8], look: "glass" },
      { from: [17, 1], to: [20, 1] },
    ],
    stages: [{ start: { at: [1, 2], dim: 2 }, goal: [19, 4], shifts: 4 }],
    needs: [1],
    par: { moves: 17, shifts: 1, powers: 0 },
  },
  {
    id: "no-down",
    world: 2,
    name: "A line has no down",
    story: "The flat ones never went near the edge. “It is down there,” they whispered. “Down.”",
    nudge: "Falling needs an up and a down. You know a place that has neither.",
    size: [23, 9],
    dims: [1, 2],
    walls: [
      { from: [0, 0], to: [6, 1] },
      { from: [15, 0], to: [22, 1] },
      { from: [18, 2], to: [22, 2] },
      { from: [19, 3], to: [22, 3] },
    ],
    stages: [{ start: { at: [1, 3], dim: 2 }, goal: [21, 6], shifts: 4 }],
    needs: [1, 2],
    par: { moves: 19, shifts: 2, powers: 0 },
  },
  {
    id: "ceiling",
    world: 2,
    name: "The other floor",
    story: "He looked up for so long that up began to look like down.",
    nudge: "The way is blocked along the floor. This room has another one.",
    size: [21, 12],
    dims: [2],
    walls: [
      floor,
      { from: [0, 11], to: [20, 11] },
      { from: [7, 1], to: [8, 6] },
      { from: [13, 5], to: [14, 10] },
    ],
    stages: [{ start: { at: [1, 2], dim: 2 }, goal: [19, 9], shifts: 0, powers: { flip: 5 } }],
    needs: ["flip"],
    par: { moves: 17, shifts: 0, powers: 3 },
  },
  {
    id: "hedge",
    world: 2,
    name: "The Hedge",
    boss: "small",
    story:
      "The Hedge had grown across the whole world, and it was proud that nothing had ever got through. It had one hole, and kept moving it.",
    nudge: "The hole comes back to the same places. Be a line, be level with it, and wait.",
    size: [23, 12],
    dims: [1, 2],
    walls: [
      floor,
      { from: [4, 1], to: [11, 1] },
      { from: [5, 1], to: [11, 2] },
      { from: [8, 3], to: [11, 3] },
      { from: [9, 4], to: [11, 4] },
      { from: [12, 1], to: [12, 3], look: "guardian" },
      { from: [12, 5], to: [12, 5], look: "guardian" },
      { from: [12, 7], to: [12, 11], look: "guardian" },
      { from: [19, 1], to: [22, 1] },
      { from: [20, 1], to: [22, 2] },
    ],
    stages: [
      {
        start: { at: [1, 2], dim: 2 },
        goal: [21, 5],
        shifts: 4,
        gates: [
          { from: [12, 4], to: [12, 4], beat: "..######" },
          { from: [12, 6], to: [12, 6], beat: "####..##" },
        ],
      },
    ],
    needs: [1],
    par: { moves: 22, shifts: 2, powers: 0 },
  },

  // The Deep: step off the page.
  {
    id: "off-the-page",
    world: 3,
    name: "Off the page",
    story:
      "“That wall has no way round,” said the flat ones, and they were right. Then Nova leaned out of the page.",
    nudge: "The wall is as tall as the world. Nobody said how deep it is.",
    size: [17, 6, 11],
    dims: [2, 3],
    walls: [floor, { from: [8, 1, 0], to: [8, 5, 6] }],
    stages: [{ start: { at: [2, 2, 3], dim: 2 }, goal: [14, 2, 3], shifts: 3 }],
    needs: [3],
    par: { moves: 20, shifts: 1, powers: 0 },
  },
  {
    id: "slit",
    world: 3,
    name: "The slit",
    story: "Light came through the wall in one thin blade. He had been that thin once.",
    nudge: "A flat thing has no thickness at all. Line up with the slit before you fold.",
    size: [17, 6, 11],
    dims: [2, 3],
    walls: [
      floor,
      { from: [8, 1, 0], to: [8, 5, 6], look: "glass" },
      { from: [8, 1, 8], to: [8, 5, 10], look: "glass" },
    ],
    stages: [{ start: { at: [2, 2, 3], dim: 3 }, goal: [14, 2, 2], shifts: 4 }],
    needs: [2, 3],
    par: { moves: 19, shifts: 2, powers: 0 },
  },
  {
    id: "turn",
    world: 3,
    name: "The room turns",
    story: "The slit was there, but it faced the wrong way. So he took hold of the room.",
    nudge:
      "Going flat keeps your left and right. Turn the room, and left and right are somewhere else.",
    size: [13, 6, 15],
    dims: [2, 3],
    walls: [
      floor,
      { from: [0, 1, 7], to: [7, 5, 7], look: "glass" },
      { from: [9, 1, 7], to: [12, 5, 7], look: "glass" },
    ],
    stages: [
      { start: { at: [3, 2, 12], dim: 3 }, goal: [3, 2, 2], shifts: 4, powers: { turn: 6 } },
    ],
    needs: [2, "turn"],
    par: { moves: 18, shifts: 2, powers: 1 },
  },
  {
    id: "locksmith",
    world: 3,
    name: "The Locksmith",
    boss: "small",
    story:
      "The Locksmith had one key, and carried it from slit to slit so that nobody would find it in the same place twice.",
    nudge: "It always goes the same way round. Pick a slit, go flat, and be there when it comes.",
    size: [19, 6, 13],
    dims: [2, 3],
    walls: [
      floor,
      { from: [6, 1, 0], to: [9, 5, 2], look: "glass" },
      { from: [6, 1, 4], to: [9, 5, 5], look: "glass" },
      { from: [6, 1, 7], to: [9, 5, 8], look: "glass" },
      { from: [10, 1, 0], to: [10, 5, 8], look: "guardian" },
      { from: [10, 1, 12], to: [10, 5, 12] },
    ],
    stages: [
      {
        start: { at: [2, 2, 10], dim: 3 },
        goal: [16, 2, 3],
        shifts: 4,
        keys: [
          {
            path: [
              [8, 2, 3],
              [8, 2, 6],
            ],
            stay: 9,
          },
        ],
        doors: [{ from: [10, 1, 9], to: [10, 5, 11], key: 0 }],
      },
    ],
    needs: [2, 3],
    par: { moves: 33, shifts: 2, powers: 0 },
  },

  // The Open: the walls were never closed.
  {
    id: "passing",
    world: 4,
    name: "Something passing through",
    story: "It hung there, round and perfect. He pushed, not left or right or up, and it shrank.",
    nudge: "You see one layer of it. Move along the hidden way until this layer misses it.",
    size: [19, 9, 7, 9],
    dims: [3, 4],
    walls: [{ from: [0, 0], to: [18, 0] }],
    stages: [
      {
        start: { at: [2, 2, 3, 1], dim: 3 },
        goal: [16, 2, 3, 7],
        shifts: 3,
        balls: [{ at: [9, 4, 3], r: 3.4, drift: [1] }],
      },
    ],
    needs: [4],
    par: { moves: 18, shifts: 1, powers: 0 },
  },
  {
    id: "box",
    world: 4,
    name: "The closed box",
    story:
      "Four walls, a floor and a lid, and Nova inside. “Now stay,” said a voice. It sounded almost kind.",
    nudge: "It is shut on every side you can see. Walk the way you can't, and look again.",
    size: [19, 9, 9, 7],
    dims: [3, 4],
    walls: [
      { from: [0, 0], to: [18, 0] },
      { from: [1, 1, 1, 0], to: [1, 5, 7, 2], look: "glass" },
      { from: [7, 1, 1, 0], to: [7, 5, 7, 2], look: "glass" },
      { from: [2, 1, 1, 0], to: [6, 5, 1, 2], look: "glass" },
      { from: [2, 1, 7, 0], to: [6, 5, 7, 2], look: "glass" },
      { from: [2, 5, 2, 0], to: [6, 5, 6, 2], look: "glass" },
      { from: [11, 1, 0, 3], to: [11, 8, 8, 6] },
    ],
    stages: [{ start: { at: [4, 2, 4, 1], dim: 3 }, goal: [15, 2, 4, 1], shifts: 3 }],
    needs: [4],
    par: { moves: 16, shifts: 1, powers: 0 },
  },
  {
    id: "between",
    world: 4,
    name: "Between",
    story:
      "Between one layer and the next there was a gap as wide as nothing. That was nearly wide enough.",
    nudge: "In 4D you fill three layers at once. Phase, and you fill only one.",
    size: [19, 7, 7, 9],
    dims: [4],
    walls: [
      { from: [0, 0], to: [18, 0] },
      { from: [6, 1, 0, 0], to: [6, 6, 6, 3], look: "glass" },
      { from: [6, 1, 0, 5], to: [6, 6, 6, 8], look: "glass" },
      { from: [12, 1, 0, 0], to: [12, 6, 6, 5], look: "glass" },
      { from: [12, 1, 0, 7], to: [12, 6, 6, 8], look: "glass" },
    ],
    stages: [
      { start: { at: [2, 2, 3, 2], dim: 4 }, goal: [16, 2, 3, 6], shifts: 0, powers: { phase: 2 } },
    ],
    needs: ["phase"],
    par: { moves: 17, shifts: 0, powers: 1 },
  },
  {
    id: "drifter",
    world: 4,
    name: "The Drifter",
    boss: "small",
    story:
      "The Drifter had never held still long enough to be asked its name. It swelled, and shrank, and swelled.",
    nudge: "It swings from one end of the hidden way to the other. Be at the end it has just left.",
    size: [21, 9, 7, 9],
    dims: [3, 4],
    walls: [{ from: [0, 0], to: [20, 0] }],
    stages: [
      {
        start: { at: [2, 2, 3, 4], dim: 3 },
        goal: [18, 2, 3, 4],
        shifts: 4,
        balls: [
          {
            at: [10, 4, 3],
            r: 3.4,
            drift: [4, 3, 2, 1, 1, 1, 1, 2, 3, 4, 5, 6, 7, 7, 7, 7, 6, 5],
          },
        ],
      },
    ],
    needs: [4],
    par: { moves: 22, shifts: 1, powers: 0 },
  },
];
