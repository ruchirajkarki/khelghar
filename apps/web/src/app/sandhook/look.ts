/**
 * Light and colour for each time of day. Sandhook keeps its own look in every
 * site theme: a desert is lit by its sun, not by a palette.
 */
import type { Light, Style } from "@khelghar/sandhook";
import { Color, Vector3 } from "three";

export interface Look {
  /** Where the light comes from: height and compass angle in degrees. */
  height: number;
  round: number;
  sun: Color;
  sunPower: number;
  /** Sky overhead, half way down, and at the horizon. */
  top: Color;
  mid: Color;
  low: Color;
  /** The glow round the sun. */
  glow: Color;
  /** Light from the whole sky. */
  sky: number;
  /** Far away things fade to this; and how fast, per metre. */
  haze: Color;
  thick: number;
  clouds: number;
  stars: number;
  moon: boolean;
  /** Night sand lights up where it's stirred. */
  shine: number;
  exposure: number;
}

const c = (hex: string) => new Color(hex);

export const LOOKS: Record<Light | "camp", Look> = {
  morning: {
    height: 24,
    round: 52,
    sun: c("#ffd9a8"),
    sunPower: 4.4,
    top: c("#2f6da8"),
    mid: c("#8dbbd6"),
    low: c("#f3dcb8"),
    glow: c("#ffcf8e"),
    sky: 0.95,
    haze: c("#e9d1ac"),
    thick: 0.0011,
    clouds: 0.35,
    stars: 0,
    moon: false,
    shine: 0,
    exposure: 0.92,
  },
  noon: {
    height: 47,
    round: 35,
    sun: c("#fff0d6"),
    sunPower: 4.8,
    top: c("#1f62a6"),
    mid: c("#76add0"),
    low: c("#e3dcc4"),
    glow: c("#fff0cf"),
    sky: 1.05,
    haze: c("#dccfb0"),
    thick: 0.001,
    clouds: 0.18,
    stars: 0,
    moon: false,
    shine: 0,
    exposure: 0.7,
  },
  gold: {
    height: 14,
    round: 60,
    sun: c("#ffb86b"),
    sunPower: 4.6,
    top: c("#3a6796"),
    mid: c("#a9b9b4"),
    low: c("#fbcf8c"),
    glow: c("#ffb052"),
    sky: 0.85,
    haze: c("#eebd80"),
    thick: 0.0014,
    clouds: 0.45,
    stars: 0,
    moon: false,
    shine: 0,
    exposure: 0.95,
  },
  dusk: {
    height: 8,
    round: 66,
    sun: c("#ff9a5c"),
    sunPower: 4.2,
    top: c("#2d3f73"),
    mid: c("#9a7f9d"),
    low: c("#ffa968"),
    glow: c("#ff7d3b"),
    sky: 0.85,
    haze: c("#d9917a"),
    thick: 0.0014,
    clouds: 0.6,
    stars: 0.15,
    moon: false,
    shine: 0.1,
    exposure: 1.05,
  },
  dawn: {
    height: 10,
    round: -48,
    sun: c("#ffc6a0"),
    sunPower: 4,
    top: c("#3c5f98"),
    mid: c("#a9a7bf"),
    low: c("#ffd3b0"),
    glow: c("#ffb28a"),
    sky: 0.95,
    haze: c("#e3bda9"),
    thick: 0.0014,
    clouds: 0.5,
    stars: 0.1,
    moon: false,
    shine: 0.05,
    exposure: 1,
  },
  night: {
    height: 34,
    round: 42,
    sun: c("#a9c6f2"),
    sunPower: 1.5,
    top: c("#060d20"),
    mid: c("#12244a"),
    low: c("#2c4668"),
    glow: c("#8fb0e0"),
    sky: 0.5,
    haze: c("#22395a"),
    thick: 0.0013,
    clouds: 0.25,
    stars: 1,
    moon: true,
    shine: 1,
    exposure: 1.35,
  },
  storm: {
    height: 28,
    round: 50,
    sun: c("#e6bd83"),
    sunPower: 1.9,
    top: c("#3a3330"),
    mid: c("#6d5a48"),
    low: c("#a68660"),
    glow: c("#c49a62"),
    sky: 0.95,
    haze: c("#8f7355"),
    thick: 0.0034,
    clouds: 1,
    stars: 0,
    moon: false,
    shine: 0,
    exposure: 1.05,
  },
  camp: {
    height: 12,
    round: 58,
    sun: c("#ffb673"),
    sunPower: 4.3,
    top: c("#33588c"),
    mid: c("#a7a9ae"),
    low: c("#ffc88f"),
    glow: c("#ffa75a"),
    sky: 0.9,
    haze: c("#e8b487"),
    thick: 0.0012,
    clouds: 0.5,
    stars: 0.08,
    moon: false,
    shine: 0,
    exposure: 1,
  },
};

/** The sand itself: lit colour, and what its shaded slip faces lean towards. */
export const SANDS: Record<Style, { sand: Color; deep: Color }> = {
  open: { sand: c("#d9a86c"), deep: c("#a8683a") },
  glass: { sand: c("#d8b27e"), deep: c("#a27746") },
  night: { sand: c("#bfae98"), deep: c("#7c6f6c") },
  canyon: { sand: c("#cc7f4c"), deep: c("#8f4627") },
  storm: { sand: c("#a88a69"), deep: c("#6f5642") },
  sleeper: { sand: c("#dba377"), deep: c("#a2603f") },
  sinks: { sand: c("#dcbd88"), deep: c("#ae8450") },
  chasms: { sand: c("#d5945c"), deep: c("#96532f") },
  blockade: { sand: c("#d8ac78"), deep: c("#a06d45") },
  city: { sand: c("#d8a566"), deep: c("#a3683b") },
  camp: { sand: c("#dba970"), deep: c("#a96b3e") },
};

export function sunWay(look: Look, o = new Vector3()): Vector3 {
  const h = (look.height * Math.PI) / 180;
  const a = (look.round * Math.PI) / 180;
  return o.set(Math.cos(h) * Math.cos(a), Math.sin(h), Math.cos(h) * Math.sin(a));
}
