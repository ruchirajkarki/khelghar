/** The campaign: six waters, fifteen battles, and what you win on the way. */
import type { BattleDef } from "./battle";
import type { FriendKind } from "./kinds";

export interface Chapter {
  def: BattleDef;
  /** A toy won by winning this one. */
  wins?: FriendKind;
  /** How many ships of your own go to sea. */
  slots: number;
  /** Said once it's won. */
  after?: string;
}

const N = 0;
const S = 0.5;

export const CAMPAIGN: Chapter[] = [
  {
    slots: 1,
    after: "They have more. They always have more.",
    def: {
      id: "splash",
      place: "bath",
      name: "First splash",
      brief: "Pirates have the soap dish. Push the water at them.",
      goal: { type: "sink" },
      berths: [{ x: 0, z: 9.5 }],
      waves: [
        { at: 0, ships: [{ kind: "raft", x: 0, z: 1.5, face: 0.25 }] },
        {
          at: "clear",
          ships: [
            { kind: "raft", x: -3, z: -2, face: S },
            { kind: "raft", x: 3.2, z: -4, face: S },
          ],
        },
      ],
      par: 40,
      trick: "wave-sink",
      seed: 11,
      luck: 2.2,
    },
  },
  {
    slots: 1,
    wins: "destroyer",
    after: "The tin destroyer Thimble is yours.",
    def: {
      id: "sponges",
      place: "bath",
      name: "The sponge reef",
      brief: "Thimble is stuck behind the sponges. Lift her over on a wave.",
      goal: { type: "sink" },
      berths: [{ x: -3.6, z: 10 }],
      lent: [{ kind: "destroyer", x: 2.4, z: 9.6, face: N }],
      mounds: [
        { kind: "sponge", x: -3.9, z: 3.6, rx: 3.3, rz: 1.3, top: -0.22, turn: 0.01 },
        { kind: "sponge", x: 3.2, z: 3.2, rx: 3.6, rz: 1.35, top: -0.18, turn: -0.015 },
      ],
      waves: [
        {
          at: 0,
          ships: [
            { kind: "raft", x: -2.6, z: -5, face: S },
            { kind: "raft", x: 3, z: -7, face: S },
          ],
        },
        { at: "clear", ships: [{ kind: "galleon", x: 0, z: -11, face: 0.25 }] },
        {
          at: "clear",
          ships: [
            { kind: "raft", x: -4, z: -8, face: S },
            { kind: "raft", x: 0, z: -10, face: S },
            { kind: "raft", x: 4, z: -8, face: S },
          ],
        },
      ],
      par: 75,
      trick: "double",
      seed: 12,
      luck: 1.8,
    },
  },
  {
    slots: 2,
    after: "The Duck has seen everything. The Duck takes no side.",
    def: {
      id: "broadside",
      place: "bath",
      name: "Broadside",
      brief: "Galleons fire from their sides. When the fuse is lit, tip them.",
      goal: { type: "sink" },
      berths: [
        { x: -2.6, z: 11 },
        { x: 2.6, z: 10 },
      ],
      things: [{ kind: "duck", x: 3.6, z: -1.5, face: 0.3, side: "none" }],
      waves: [
        { at: 0, ships: [{ kind: "galleon", x: -3.4, z: -4, face: 0.25 }] },
        {
          at: 24,
          ships: [
            { kind: "raft", x: 4, z: -6, face: S },
            { kind: "raft", x: -4.5, z: -9, face: S },
          ],
        },
        { at: "clear", ships: [{ kind: "galleon", x: 3, z: -9, face: 0.75 }] },
        {
          at: "clear",
          ships: [
            { kind: "raft", x: -4, z: -8, face: S },
            { kind: "galleon", x: 0, z: -11, face: 0.25 },
          ],
        },
      ],
      par: 90,
      trick: "sky-shot",
      seed: 13,
      luck: 1.5,
      foes: 1.25,
    },
  },
  {
    slots: 2,
    after: "The plug is on board. The water has noticed.",
    def: {
      id: "plug",
      place: "bath",
      name: "Steal the plug",
      brief: "Send Button to the chain at the far end, then bring the plug home.",
      goal: { type: "plug", x: 0, z: -12.6, homeZ: 9 },
      berths: [{ x: 2.8, z: 11 }],
      lent: [{ kind: "tug", x: -1.6, z: 11.5, face: N }],
      waves: [
        {
          at: 0,
          ships: [
            { kind: "raft", x: 3.6, z: -2, face: S },
            { kind: "raft", x: -3.6, z: -5, face: S },
          ],
        },
        { at: 26, ships: [{ kind: "paddler", x: 3.5, z: -9, face: S }] },
        { at: 60, ships: [{ kind: "raft", x: -4, z: 0, face: S }] },
      ],
      forces: { drain: { x: 0, z: -12.6, from: -1, rate: 5 } },
      par: 60,
      trick: "surf-ram",
      seed: 14,
      luck: 2.6,
    },
  },
  {
    slots: 2,
    wins: "popper",
    after: "In the last of the water, a steam boat called Kettle. She runs on a candle.",
    def: {
      id: "drain",
      place: "bath",
      name: "Down the drain",
      brief: "The bath is emptying. Keep one ship out of the hole for a minute and a quarter.",
      goal: { type: "last", seconds: 75 },
      berths: [
        { x: -2.8, z: 11.5 },
        { x: 2.8, z: 11 },
      ],
      things: [{ kind: "bottle", x: 3.5, z: 2, face: 0.2, side: "none" }],
      waves: [
        { at: 0, ships: [{ kind: "galleon", x: -3, z: -2, face: 0.25 }] },
        { at: 22, ships: [{ kind: "raft", x: 3.6, z: 0, face: S }] },
        {
          at: 46,
          ships: [
            { kind: "raft", x: -3.4, z: 2, face: S },
            { kind: "raft", x: 3.4, z: 1, face: S },
          ],
        },
      ],
      forces: { drain: { x: 0, z: -9, from: 5, rate: 10.5 } },
      par: 75,
      trick: "drain-sink",
      seed: 15,
      luck: 3,
      foes: 1.2,
    },
  },
  {
    slots: 2,
    after: "Every plate in the house, and not one of them washed.",
    def: {
      id: "dishes",
      place: "sink",
      name: "Washing up",
      brief: "A convoy is running for the overflow. Let two past at most.",
      goal: { type: "stop", let: 2, z: -11 },
      berths: [
        { x: -4.6, z: -1.5, face: 0.25 },
        { x: 4.6, z: 0.5, face: 0.75 },
      ],
      mounds: [
        { kind: "plate", x: -5.2, z: 4.6, rx: 2.6, rz: 2.6, top: -0.12 },
        { kind: "bowl", x: 5.6, z: -5.6, rx: 2.3, rz: 2.3, top: 0.5 },
        { kind: "cup", x: -5.8, z: -7.2, rx: 1.25, rz: 1.25, top: 1.1 },
      ],
      waves: [
        { at: 0, ships: [{ kind: "raft", x: 0.5, z: 11, face: N }] },
        {
          at: 13,
          ships: [
            { kind: "raft", x: -1.6, z: 11, face: N },
            { kind: "raft", x: 2.4, z: 11.4, face: N },
          ],
        },
        { at: 32, ships: [{ kind: "layer", x: 0, z: 11, face: N }] },
        {
          at: 46,
          ships: [
            { kind: "galleon", x: 1, z: 11, face: N },
            { kind: "raft", x: -3, z: 11, face: N },
          ],
        },
      ],
      forces: {
        tap: { x: 0, z: -8.2, on: 6, off: 10, from: 8 },
        fog: [{ x: 1.6, z: 4.5, r: 2.7 }],
      },
      par: 65,
      trick: "double",
      seed: 21,
      luck: 1.9,
    },
  },
  {
    slots: 2,
    wins: "fireboat",
    after: "Dribble joins the fleet: a fireboat, never yet to a fire.",
    def: {
      id: "ice",
      place: "sink",
      name: "Ice and hot water",
      brief: "Paddlers throw waves back at you. Ice is harder than tin.",
      goal: { type: "sink" },
      berths: [
        { x: -3.4, z: 9 },
        { x: 3.4, z: 8.6 },
      ],
      things: [
        { kind: "ice", x: -2.4, z: 3.4, side: "none" },
        { kind: "ice", x: 1.4, z: 2, side: "none" },
        { kind: "ice", x: 4.4, z: 3.8, side: "none" },
        { kind: "ice", x: -5, z: 0.6, side: "none" },
      ],
      mounds: [{ kind: "plate", x: 0, z: -3.6, rx: 2.4, rz: 2.4, top: -0.16 }],
      waves: [
        { at: 0, ships: [{ kind: "paddler", x: -3.2, z: -6, face: S }] },
        {
          at: 22,
          ships: [
            { kind: "raft", x: 4.6, z: -3, face: S },
            { kind: "paddler", x: 3, z: -9, face: S },
          ],
        },
        {
          at: "clear",
          ships: [
            { kind: "raft", x: -5, z: -6, face: S },
            { kind: "galleon", x: 0, z: -8, face: 0.25 },
          ],
        },
      ],
      forces: { tap: { x: 5.2, z: -9, on: 7, off: 12, from: 14, hot: true } },
      par: 75,
      trick: "ice-hit",
      seed: 22,
      luck: 2,
      foes: 1.1,
    },
  },
  {
    slots: 2,
    after: "All that quacking, and nobody said thank you.",
    def: {
      id: "ducklings",
      place: "pool",
      name: "Five ducklings",
      brief: "See the ducklings across the paddling pool. Three must make it.",
      goal: { type: "escort", need: 3, x: 0, z: -9, r: 3 },
      berths: [
        { x: -4.2, z: 5 },
        { x: 4.2, z: 5 },
      ],
      lent: [
        { kind: "duckling", x: 0, z: 10.4, face: N },
        { kind: "duckling", x: -1.9, z: 9.6, face: N },
        { kind: "duckling", x: 1.9, z: 9.6, face: N },
        { kind: "duckling", x: -1, z: 7.6, face: N },
        { kind: "duckling", x: 1, z: 7.6, face: N },
      ],
      waves: [
        { at: 0, ships: [{ kind: "raft", x: -5.6, z: -2, face: 0.25 }] },
        { at: 12, ships: [{ kind: "raft", x: 5.8, z: -3.4, face: 0.75 }] },
        { at: 26, ships: [{ kind: "galleon", x: -4, z: -7, face: 0.25 }] },
        { at: 40, ships: [{ kind: "raft", x: 5, z: -5, face: S }] },
      ],
      forces: { gale: { x: 8, z: 0, dx: -1, dz: 0.1, on: 5, off: 9, from: 10 } },
      par: 55,
      trick: "wave-sink",
      seed: 31,
      luck: 1.4,
      foes: 1.3,
    },
  },
  {
    slots: 3,
    wins: "sub",
    after: "The dog has brought you something: a submarine, slightly chewed.",
    def: {
      id: "dog",
      place: "pool",
      name: "The dog",
      brief: "He only wants a drink. Stay clear of the paw.",
      goal: { type: "sink" },
      berths: [
        { x: -4, z: 8 },
        { x: 0, z: 9.6 },
        { x: 4, z: 8 },
      ],
      waves: [
        {
          at: 0,
          ships: [
            { kind: "galleon", x: -4.6, z: -3.5, face: 0.25 },
            { kind: "raft", x: 2.5, z: -5, face: S },
          ],
        },
        { at: 26, ships: [{ kind: "plunger", x: 0, z: -8.6, face: S }] },
        {
          at: 52,
          ships: [
            { kind: "raft", x: -4, z: -7, face: S },
            { kind: "raft", x: 4, z: -7, face: S },
          ],
        },
        {
          at: "clear",
          ships: [
            { kind: "galleon", x: 3, z: -7.5, face: 0.75 },
            { kind: "raft", x: -4, z: -7, face: S },
          ],
        },
      ],
      forces: { dog: { x: 9.6, z: -1.5, every: 5.5, from: 7 } },
      par: 100,
      trick: "double",
      seed: 32,
      luck: 1.3,
      foes: 1.45,
    },
  },
  {
    slots: 3,
    after: "Everything you push comes back to the middle. Good to know.",
    def: {
      id: "barrel",
      place: "barrel",
      name: "Rain barrel",
      brief: "Round water. A wave from the edge meets itself in the middle.",
      goal: { type: "sink" },
      berths: [
        { x: -3.2, z: 5.8 },
        { x: 0.3, z: 7 },
        { x: 3.6, z: 5.6 },
      ],
      things: [{ kind: "bottle", x: -5.6, z: -0.5, face: 0.1, side: "none" }],
      waves: [
        { at: 0, ships: [{ kind: "plunger", x: 0, z: -4.5, face: S }] },
        {
          at: 22,
          ships: [
            { kind: "raft", x: -4.4, z: -4, face: S },
            { kind: "raft", x: 4.4, z: -4, face: S },
          ],
        },
        {
          at: 46,
          ships: [
            { kind: "plunger", x: 3, z: -5, face: S },
            { kind: "galleon", x: -3.6, z: -4.6, face: 0.25 },
          ],
        },
        {
          at: "clear",
          ships: [
            { kind: "raft", x: -4.4, z: -3.6, face: S },
            { kind: "raft", x: 0, z: -5.6, face: S },
            { kind: "raft", x: 4.4, z: -3.6, face: S },
          ],
        },
      ],
      forces: { rain: 26 },
      par: 90,
      trick: "wave-sink",
      seed: 41,
      luck: 2.3,
      foes: 1.4,
    },
  },
  {
    slots: 3,
    after: "The barrel is quiet again, apart from the rain.",
    def: {
      id: "fizz",
      place: "barrel",
      name: "Fizz",
      brief: "Bath bombs go off when a ship touches one. Wash them back.",
      goal: { type: "sink" },
      berths: [
        { x: -3, z: 6.2 },
        { x: 0.3, z: 7.2 },
        { x: 3.4, z: 6 },
      ],
      things: [
        { kind: "bomb", x: -2.4, z: -0.6, side: "none" },
        { kind: "bomb", x: 2.2, z: -0.4, side: "none" },
      ],
      waves: [
        {
          at: 0,
          ships: [
            { kind: "layer", x: 0, z: -5, face: S },
            { kind: "raft", x: 4, z: -4.4, face: S },
          ],
        },
        {
          at: 28,
          ships: [
            { kind: "layer", x: 3.6, z: -5, face: S },
            { kind: "galleon", x: -3.4, z: -4.6, face: 0.25 },
          ],
        },
        {
          at: "clear",
          ships: [
            { kind: "plunger", x: 0, z: -5, face: S },
            { kind: "raft", x: 4.4, z: -3.6, face: S },
          ],
        },
      ],
      forces: { rain: 14 },
      par: 75,
      trick: "bomb-sink",
      seed: 42,
      luck: 3.2,
      foes: 1.2,
    },
  },
  {
    slots: 3,
    after: "Someone wished for a quiet evening. They'll want their coin back.",
    def: {
      id: "fountain",
      place: "fountain",
      name: "Fountain at night",
      brief: "The water goes round, and so does everyone in it.",
      goal: { type: "sink" },
      berths: [
        { x: -4, z: 8 },
        { x: 0, z: 8.8 },
        { x: 4, z: 8 },
      ],
      waves: [
        {
          at: 0,
          ships: [
            { kind: "raft", x: -7, z: -2, face: 0.4 },
            { kind: "raft", x: 7, z: -3, face: 0.6 },
          ],
        },
        { at: 20, ships: [{ kind: "galleon", x: 0, z: -7.5, face: 0.25 }] },
        {
          at: 46,
          ships: [
            { kind: "paddler", x: -6, z: -4.6, face: S },
            { kind: "layer", x: 6, z: -4.6, face: S },
          ],
        },
      ],
      forces: {
        swirl: 1.5,
        jets: [
          { x: -5.6, z: 0, on: 3, off: 5 },
          { x: 5.6, z: 0, on: 4, off: 4 },
          { x: 0, z: -5.6, on: 3, off: 6 },
        ],
      },
      par: 95,
      trick: "double",
      seed: 51,
      luck: 1.4,
      foes: 1.4,
    },
  },
  {
    slots: 3,
    after: "Down the gutter, past the gate, and the air tastes of salt.",
    def: {
      id: "admiral",
      place: "fountain",
      name: "The soap admiral",
      brief: "Two galleons, one behind the statue. Mind the jets.",
      goal: { type: "sink" },
      berths: [
        { x: -4, z: 8 },
        { x: 0, z: 8.8 },
        { x: 4, z: 8 },
      ],
      things: [{ kind: "duck", x: -6.6, z: 0.6, face: 0.1, side: "none" }],
      waves: [
        {
          at: 0,
          ships: [
            { kind: "galleon", x: 5.4, z: -5.6, face: 0.6 },
            { kind: "raft", x: -5, z: -6, face: S },
          ],
        },
        { at: 30, ships: [{ kind: "plunger", x: 0, z: -7.6, face: S }] },
        {
          at: 55,
          ships: [
            { kind: "galleon", x: -5, z: -6, face: 0.4 },
            { kind: "paddler", x: 5.6, z: -5.6, face: S },
          ],
        },
      ],
      forces: {
        swirl: -1.4,
        jets: [
          { x: -5.6, z: -2.6, on: 4, off: 6 },
          { x: 5.6, z: 2, on: 4, off: 5 },
        ],
        fog: [{ x: 6.4, z: -3.8, r: 2.8 }],
      },
      par: 105,
      trick: "duck-hit",
      seed: 52,
      luck: 1.5,
      foes: 1.5,
    },
  },
  {
    slots: 3,
    after: "Behind the last wave, something with a key in its back.",
    def: {
      id: "breakers",
      place: "sea",
      name: "Breakers",
      brief: "Real waves now. Work with them.",
      goal: { type: "sink" },
      berths: [
        { x: -4, z: 4 },
        { x: 0, z: 5 },
        { x: 4, z: 4 },
      ],
      mounds: [
        { kind: "rock", x: -8.2, z: 0.6, rx: 2.4, rz: 3, top: 1.3 },
        { kind: "rock", x: 8.6, z: -3.4, rx: 2.2, rz: 2.4, top: 0.9 },
      ],
      waves: [
        {
          at: 0,
          ships: [
            { kind: "raft", x: -3, z: -6, face: S },
            { kind: "raft", x: 3.4, z: -7, face: S },
          ],
        },
        {
          at: 22,
          ships: [
            { kind: "galleon", x: -4, z: -10, face: 0.25 },
            { kind: "paddler", x: 4.4, z: -9, face: S },
          ],
        },
        {
          at: 56,
          ships: [
            { kind: "galleon", x: 0, z: -11, face: 0.25 },
            { kind: "raft", x: 6, z: -8, face: S },
          ],
        },
        {
          at: "clear",
          ships: [
            { kind: "plunger", x: -3.6, z: -9, face: S },
            { kind: "galleon", x: 3.4, z: -10, face: 0.75 },
          ],
        },
      ],
      forces: { sea: { high: 0.95, every: 6, set: 3 } },
      par: 100,
      trick: "surf-ram",
      seed: 61,
      luck: 1.3,
      foes: 1.6,
    },
  },
  {
    slots: 3,
    after: "",
    def: {
      id: "leviathan",
      place: "sea",
      name: "The Leviathan",
      brief: "It coughs up bath bombs. When its mouth opens, wash them back in.",
      goal: { type: "whale" },
      berths: [
        { x: -4, z: 5 },
        { x: 0, z: 6.4 },
        { x: 4, z: 5 },
      ],
      waves: [
        { at: 0, ships: [{ kind: "whale", x: 0, z: -9, face: S }] },
        { at: 50, ships: [{ kind: "raft", x: 6, z: -6, face: S }] },
        { at: 95, ships: [{ kind: "raft", x: -6, z: -6, face: S }] },
      ],
      forces: { sea: { high: 0.45, every: 9, set: 2 } },
      par: 160,
      trick: "bomb-sink",
      seed: 62,
      luck: 2.8,
      foes: 1,
    },
  },
];

export const chapter = (id: string) => CAMPAIGN.find((c) => c.def.id === id);
