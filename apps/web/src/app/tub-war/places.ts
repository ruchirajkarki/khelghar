/** How each water looks: its light, its colour, and what the camera does there. */
import type { PlaceId } from "@khelghar/tub-war";
import type { Tint } from "./sea";

export interface Look {
  /** Towards the main light, its colour and strength. */
  sun: [number, number, number];
  sunColor: number;
  sunPower: number;
  /** Strength of the light from all round, and what foam and spray take from it. */
  round: number;
  ambient: [number, number, number];
  room: number;
  tint: Tint;
  /** How strongly light plays on the bottom. */
  shine: number;
  exposure: number;
  fog?: [number, number, number];
  steam?: boolean;
}

export const LOOKS: Record<PlaceId, Look> = {
  bath: {
    sun: [-0.55, 0.95, -0.35],
    sunColor: 0xfff1dc,
    sunPower: 2.6,
    round: 0.85,
    ambient: [0.62, 0.66, 0.68],
    room: 0.95,
    tint: { absorb: [0.2, 0.052, 0.045], glow: 0x5fb4b4, murk: 0.85 },
    shine: 1,
    exposure: 1,
    steam: true,
  },
  sink: {
    sun: [0.5, 0.9, -0.5],
    sunColor: 0xfff4e2,
    sunPower: 2.7,
    round: 0.32,
    ambient: [0.66, 0.66, 0.64],
    room: 0.85,
    tint: { absorb: [0.16, 0.07, 0.085], glow: 0x9fc0a6, murk: 0.95 },
    shine: 0.95,
    exposure: 1,
  },
  pool: {
    sun: [0.35, 1, -0.45],
    sunColor: 0xfff3d6,
    sunPower: 3.6,
    round: 0.42,
    ambient: [0.62, 0.72, 0.8],
    room: 0.95,
    tint: { absorb: [0.2, 0.05, 0.028], glow: 0x3fb2d8, murk: 0.8 },
    shine: 1.25,
    exposure: 1,
  },
  barrel: {
    sun: [-0.3, 1, 0.25],
    sunColor: 0xdfeaf2,
    sunPower: 1.7,
    round: 0.5,
    ambient: [0.5, 0.55, 0.58],
    room: 0.8,
    tint: { absorb: [0.26, 0.2, 0.34], glow: 0x4f6a42, murk: 0.75 },
    shine: 0.55,
    exposure: 1.05,
  },
  fountain: {
    sun: [-0.45, 0.8, -0.55],
    sunColor: 0xffcf8e,
    sunPower: 2.1,
    round: 0.42,
    ambient: [0.24, 0.27, 0.36],
    room: 1.1,
    tint: { absorb: [0.24, 0.1, 0.085], glow: 0x2c6f7c, murk: 0.7 },
    shine: 0.9,
    exposure: 1.15,
  },
  sea: {
    sun: [0.02, 0.34, -0.94],
    sunColor: 0xffc48a,
    sunPower: 3,
    round: 1.5,
    ambient: [0.5, 0.52, 0.62],
    room: 1,
    tint: { absorb: [0.24, 0.085, 0.07], glow: 0x2f8f94, murk: 0.85 },
    shine: 0.7,
    exposure: 1.05,
  },
};
