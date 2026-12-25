import type { PlaceId } from "@khelghar/loopwright";

/** Light, air and ground of each place. The game keeps its own look in every site theme. */
export interface Look {
  sets: string[];
  /** Where the sun is in the sky picture (0..1 across), its height in degrees, and the heading it is turned to. */
  sunU: number;
  sunUp: number;
  sunAt: number;
  sun: string;
  sunPower: number;
  /** Brightness and tint of the sky picture, and how much light it gives. */
  sky: string;
  skyLight: number;
  haze: string;
  thick: number;
  /** Lamps and lit windows, 0 by day. */
  lamps: number;
  exposure: number;
  rails: string;
  posts: string;
}

export const LOOKS: Record<PlaceId, Look> = {
  seaside: {
    sets: ["town"],
    sunU: 0.595,
    sunUp: 44,
    sunAt: 128,
    sun: "#fff0d6",
    sunPower: 3.6,
    sky: "#ffffff",
    skyLight: 1.15,
    haze: "#c3d6e6",
    thick: 0.0017,
    lamps: 0.12,
    exposure: 0.95,
    rails: "#c8443a",
    posts: "#e9e2d2",
  },
  factory: {
    sets: ["factory"],
    sunU: 0.618,
    sunUp: 52,
    sunAt: 70,
    sun: "#ffe2b8",
    sunPower: 3.0,
    sky: "#cfd6dc",
    skyLight: 1.35,
    haze: "#8d8577",
    thick: 0.0052,
    lamps: 0.9,
    exposure: 1.0,
    rails: "#e0a21f",
    posts: "#4c5a55",
  },
  canyon: {
    sets: ["canyon"],
    sunU: 0.6,
    sunUp: 40,
    sunAt: -118,
    sun: "#ffdfb0",
    sunPower: 4.1,
    sky: "#ffffff",
    skyLight: 0.95,
    haze: "#e6c9a4",
    thick: 0.0019,
    lamps: 0.15,
    exposure: 0.92,
    rails: "#2f8f8a",
    posts: "#8a6a4a",
  },
  storm: {
    sets: ["storm"],
    sunU: 0.593,
    sunUp: 34,
    sunAt: 60,
    sun: "#b8c8d8",
    sunPower: 1.6,
    sky: "#76858f",
    skyLight: 1.5,
    haze: "#4c5a66",
    thick: 0.0046,
    lamps: 1.1,
    exposure: 1.25,
    rails: "#d9d2c0",
    posts: "#8f3a2f",
  },
  clouds: {
    sets: ["clouds"],
    sunU: 0.64,
    sunUp: 13,
    sunAt: 24,
    sun: "#ffc98f",
    sunPower: 3.8,
    sky: "#ffffff",
    skyLight: 1.15,
    haze: "#d8b8c4",
    thick: 0.0016,
    lamps: 0.35,
    exposure: 0.95,
    rails: "#e0b33c",
    posts: "#efe7d6",
  },
  launchpad: {
    sets: ["launchpad"],
    sunU: 0.604,
    sunUp: 16,
    sunAt: -50,
    sun: "#8fa8e0",
    sunPower: 1.7,
    sky: "#4a5080",
    skyLight: 2.2,
    haze: "#2a2c48",
    thick: 0.0021,
    lamps: 1.5,
    exposure: 1.35,
    rails: "#d9d9d4",
    posts: "#b5463c",
  },
  homecoming: {
    sets: ["town"],
    sunU: 0.623,
    sunUp: 32,
    sunAt: 150,
    sun: "#a9bce8",
    sunPower: 1.9,
    sky: "#33406b",
    skyLight: 2.0,
    haze: "#151d33",
    thick: 0.0024,
    lamps: 1.7,
    exposure: 1.35,
    rails: "#e9e2d2",
    posts: "#c8443a",
  },
};
