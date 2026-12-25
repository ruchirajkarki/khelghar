/** The light of each chapter. The town keeps its own look whatever theme the site is in. */
import type { Light } from "@khelghar/big-little";

export interface Mood {
  sky: string;
  /** Turns the sky so its sun sits where ours does. */
  turn: number;
  sun: [number, number, number];
  colour: string;
  power: number;
  /** Light from the sky all round. */
  air: number;
  haze: string;
  /** How thick, per metre. */
  thick: number;
  exposure: number;
  glow: number;
  wet: number;
  sea: [string, string];
  /** Multiplies the sky picture. */
  dim: number;
}

export const MOODS: Record<Light, Mood> = {
  morning: {
    sky: "clear",
    turn: 0.4,
    sun: [0.55, 0.62, 0.56],
    colour: "#ffe2bd",
    power: 3.3,
    air: 0.75,
    haze: "#c9d8e2",
    thick: 0.0042,
    exposure: 0.92,
    glow: 0,
    wet: 1,
    sea: ["#1d4a57", "#5d98a0"],
    dim: 1,
  },
  noon: {
    sky: "clear",
    turn: 1.7,
    sun: [-0.32, 0.86, 0.42],
    colour: "#fff3dc",
    power: 3.6,
    air: 0.85,
    haze: "#bfd5e4",
    thick: 0.003,
    exposure: 0.88,
    glow: 0,
    wet: 0,
    sea: ["#17526a", "#57a0ab"],
    dim: 1,
  },
  windy: {
    sky: "cloud",
    turn: 0.2,
    sun: [0.62, 0.52, 0.3],
    colour: "#fff0d8",
    power: 2.9,
    air: 0.95,
    haze: "#c3ccd2",
    thick: 0.0036,
    exposure: 0.92,
    glow: 0,
    wet: 0.15,
    sea: ["#254852", "#6f9299"],
    dim: 1,
  },
  dusk: {
    sky: "sunset",
    turn: 0,
    sun: [-0.72, 0.3, 0.52],
    colour: "#ffb27a",
    power: 2.6,
    air: 0.8,
    haze: "#b9a3a0",
    thick: 0.0115,
    exposure: 1.02,
    glow: 0.9,
    wet: 0.3,
    sea: ["#28404f", "#9a8585"],
    dim: 0.95,
  },
  night: {
    sky: "night",
    turn: 0,
    sun: [0.35, 0.7, -0.35],
    colour: "#9fb8e8",
    power: 1.05,
    air: 1.5,
    haze: "#1c2740",
    thick: 0.006,
    exposure: 1.25,
    glow: 2.6,
    wet: 0.35,
    sea: ["#0c1a2c", "#2d4664"],
    dim: 1.1,
  },
  dawn: {
    sky: "sunset",
    turn: 2.4,
    sun: [0.78, 0.26, 0.4],
    colour: "#ffc79a",
    power: 2.8,
    air: 0.85,
    haze: "#d3b9ac",
    thick: 0.0055,
    exposure: 1,
    glow: 0.45,
    wet: 0.35,
    sea: ["#2c5060", "#b99c93"],
    dim: 1,
  },
};
