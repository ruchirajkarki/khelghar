/** Every toy on the water: how it floats, how it fights. */
import type { Hull } from "./body";

export type Side = "tin" | "pirate" | "none";

export type FriendKind = "tug" | "destroyer" | "popper" | "fireboat" | "sub";
export type FoeKind = "raft" | "galleon" | "paddler" | "plunger" | "layer";
export type ThingKind = "duck" | "duckling" | "bomb" | "ice" | "plug" | "bottle";
export type Kind = FriendKind | FoeKind | ThingKind | "whale";

export interface Gun {
  /** Where it sits, in the hull's axes (port, up from the waterline, bow). */
  at: [number, number, number];
  /** Which way it points: 0 the bow, half a turn the stern, quarter turns the sides. */
  aim: number;
  /** How far it turns to either side. */
  arc: number;
}

export interface Weapon {
  guns: Gun[];
  shot: "pea" | "cork" | "torpedo" | "jet";
  /** Speed of the shot, seconds between rounds, seconds from lighting the fuse to the bang. */
  fast: number;
  every: number;
  fuse: number;
  /** Water let in by one hit, 0 to 1. */
  harm: number;
  range: number;
  /** Shots one after another in a round. */
  burst?: number;
}

export interface Spec {
  name: string;
  hull: Hull;
  /** Engine: speeding up in still water, and how briskly it turns. */
  push: number;
  helm: number;
  /** Height above the waterline that a shot can hit. */
  top: number;
  weapon?: Weapon;
  /** How hard it rams. 0 never tries. */
  ram: number;
  /** The distance it likes to keep. */
  keep: number;
  /** Shows its side to whatever it fights. */
  broadside?: boolean;
  radius?: number;
}

const QUARTER = Math.PI / 2;
const side = (x: number, y: number, z: number, arc = 0.42): Gun[] => [
  { at: [x, y, z], aim: QUARTER, arc },
  { at: [-x, y, z], aim: -QUARTER, arc },
];

export const SPECS: Record<Kind, Spec> = {
  tug: {
    name: "Button",
    hull: {
      long: 2.9,
      wide: 1.5,
      draft: 0.5,
      deep: 1.05,
      heft: 0.38,
      right: 22,
      sharp: 0.4,
      slip: 0.32,
      grip: 1.7,
      sinks: true,
    },
    push: 0.85,
    helm: 2.6,
    top: 1.6,
    ram: 1,
    keep: 0,
  },
  destroyer: {
    name: "Thimble",
    hull: {
      long: 4.4,
      wide: 1.25,
      draft: 0.45,
      deep: 0.98,
      heft: 0.38,
      right: 13,
      sharp: 0.85,
      slip: 0.24,
      grip: 1.9,
      sinks: true,
    },
    push: 0.62,
    helm: 1.7,
    top: 1.7,
    weapon: {
      guns: [{ at: [0, 0.95, 1.05], aim: 0, arc: 2.3 }],
      shot: "pea",
      fast: 15,
      every: 2.7,
      fuse: 0.22,
      harm: 0.085,
      range: 13,
      burst: 2,
    },
    ram: 0,
    keep: 8,
  },
  popper: {
    name: "Kettle",
    hull: {
      long: 2.7,
      wide: 1.25,
      draft: 0.38,
      deep: 0.88,
      heft: 0.32,
      right: 18,
      sharp: 0.7,
      slip: 0.2,
      grip: 1.3,
      sinks: true,
    },
    push: 1.25,
    helm: 3.2,
    top: 1.1,
    weapon: {
      guns: [{ at: [0, 0.7, 0.7], aim: 0, arc: 0.6 }],
      shot: "pea",
      fast: 12,
      every: 1.5,
      fuse: 0.12,
      harm: 0.05,
      range: 7,
      burst: 1,
    },
    ram: 0,
    keep: 4.5,
  },
  fireboat: {
    name: "Dribble",
    hull: {
      long: 3.6,
      wide: 1.45,
      draft: 0.5,
      deep: 1.05,
      heft: 0.4,
      right: 18,
      sharp: 0.5,
      slip: 0.3,
      grip: 1.8,
      sinks: true,
    },
    push: 0.65,
    helm: 1.9,
    top: 1.6,
    weapon: {
      guns: [{ at: [0, 1.15, 0.9], aim: 0, arc: 2.6 }],
      shot: "jet",
      fast: 10.5,
      every: 0.11,
      fuse: 0,
      harm: 0.0055,
      range: 7.5,
    },
    ram: 0,
    keep: 5.5,
  },
  sub: {
    name: "Pickle",
    hull: {
      long: 3.4,
      wide: 1.1,
      draft: 0.92,
      deep: 1.12,
      heft: 0.4,
      right: 24,
      sharp: 0.7,
      slip: 0.3,
      grip: 1.2,
      sinks: true,
    },
    push: 0.55,
    helm: 1.8,
    top: 0.7,
    weapon: {
      guns: [{ at: [0, -0.45, 1.75], aim: 0, arc: 0.22 }],
      shot: "torpedo",
      fast: 4.6,
      every: 6.5,
      fuse: 0.5,
      harm: 0.42,
      range: 14,
    },
    ram: 0,
    keep: 8,
  },
  raft: {
    name: "Soap raft",
    hull: {
      long: 2.3,
      wide: 1.5,
      draft: 0.32,
      deep: 0.76,
      heft: 0.32,
      right: 9,
      sharp: 0.1,
      slip: 0.4,
      grip: 1.1,
      sinks: true,
    },
    push: 0.5,
    helm: 2.2,
    top: 1.2,
    weapon: {
      guns: [{ at: [0, 0.72, 0.45], aim: 0, arc: 0.35 }],
      shot: "cork",
      fast: 10.5,
      every: 4.4,
      fuse: 1,
      harm: 0.11,
      range: 9.5,
    },
    ram: 0,
    keep: 5.5,
  },
  galleon: {
    name: "Galleon",
    hull: {
      long: 4.7,
      wide: 1.75,
      draft: 0.62,
      deep: 1.42,
      heft: 0.66,
      right: 6,
      sharp: 0.45,
      slip: 0.3,
      grip: 1.7,
      sinks: true,
    },
    push: 0.42,
    helm: 1.1,
    top: 2.6,
    weapon: {
      guns: [...side(0.8, 0.62, 0.95), ...side(0.85, 0.62, 0.1), ...side(0.8, 0.62, -0.75)],
      shot: "cork",
      fast: 11.5,
      every: 6.4,
      fuse: 1.5,
      harm: 0.12,
      range: 11,
    },
    ram: 0,
    keep: 6.5,
    broadside: true,
  },
  paddler: {
    name: "Paddler",
    hull: {
      long: 4.2,
      wide: 1.9,
      draft: 0.5,
      deep: 1.12,
      heft: 0.42,
      right: 15,
      sharp: 0.3,
      slip: 0.34,
      grip: 1.8,
      sinks: true,
    },
    push: 0.6,
    helm: 1.5,
    top: 1.9,
    ram: 0,
    keep: 8.5,
  },
  plunger: {
    name: "Plunger barge",
    hull: {
      long: 3.6,
      wide: 2.3,
      draft: 0.45,
      deep: 1.0,
      heft: 0.4,
      right: 16,
      sharp: 0.05,
      slip: 0.4,
      grip: 1.6,
      sinks: true,
    },
    push: 0.55,
    helm: 1.3,
    top: 1.9,
    ram: 0,
    keep: 5,
  },
  layer: {
    name: "Fizz layer",
    hull: {
      long: 3.5,
      wide: 1.6,
      draft: 0.45,
      deep: 0.98,
      heft: 0.4,
      right: 14,
      sharp: 0.3,
      slip: 0.3,
      grip: 1.7,
      sinks: true,
    },
    push: 0.75,
    helm: 1.8,
    top: 1.5,
    ram: 0,
    keep: 7,
  },
  duck: {
    name: "The Duck",
    hull: {
      long: 6.2,
      wide: 5.2,
      draft: 0.95,
      deep: 3,
      heft: 0.9,
      right: 9,
      sharp: 0.2,
      slip: 0.55,
      grip: 0.7,
      sinks: false,
    },
    push: 0,
    helm: 0,
    top: 5.4,
    ram: 0,
    keep: 0,
  },
  duckling: {
    name: "Duckling",
    hull: {
      long: 1.7,
      wide: 1.3,
      draft: 0.32,
      deep: 0.95,
      heft: 0.3,
      right: 24,
      sharp: 0.3,
      slip: 0.45,
      grip: 1,
      sinks: true,
    },
    push: 0.62,
    helm: 2.6,
    top: 1.3,
    ram: 0,
    keep: 0,
  },
  bomb: {
    name: "Bath bomb",
    hull: {
      long: 1.2,
      wide: 1.15,
      draft: 0.55,
      deep: 1.15,
      heft: 0.5,
      right: 1,
      sharp: 0,
      slip: 0.7,
      grip: 0.7,
      sinks: false,
    },
    push: 0,
    helm: 0,
    top: 0.6,
    ram: 0,
    keep: 0,
  },
  ice: {
    name: "Ice cube",
    hull: {
      long: 1.9,
      wide: 1.9,
      draft: 1.45,
      deep: 1.7,
      heft: 0.8,
      right: 3,
      sharp: 0,
      slip: 0.5,
      grip: 0.5,
      sinks: false,
    },
    push: 0,
    helm: 0,
    top: 0.4,
    ram: 0,
    keep: 0,
  },
  plug: {
    name: "The plug",
    hull: {
      long: 1.7,
      wide: 1.7,
      draft: 0.3,
      deep: 0.7,
      heft: 0.3,
      right: 6,
      sharp: 0,
      slip: 0.4,
      grip: 0.4,
      sinks: false,
    },
    push: 0,
    helm: 0,
    top: 0.5,
    ram: 0,
    keep: 0,
  },
  bottle: {
    name: "Bottle",
    hull: {
      long: 3.2,
      wide: 1.1,
      draft: 0.45,
      deep: 1,
      heft: 0.4,
      right: 3,
      sharp: 0.2,
      slip: 0.4,
      grip: 0.9,
      sinks: false,
    },
    push: 0,
    helm: 0,
    top: 0.6,
    ram: 0,
    keep: 0,
  },
  whale: {
    name: "The Leviathan",
    hull: {
      long: 9.5,
      wide: 3.4,
      draft: 1.5,
      deep: 3.1,
      heft: 1.2,
      right: 5,
      sharp: 0.55,
      slip: 0.3,
      grip: 1.6,
      sinks: true,
    },
    push: 0,
    helm: 0,
    top: 1.8,
    ram: 0,
    keep: 0,
  },
};

export const FRIENDS: readonly FriendKind[] = ["tug", "destroyer", "popper", "fireboat", "sub"];
