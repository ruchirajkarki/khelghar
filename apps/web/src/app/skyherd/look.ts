/** The light at each hour. Skyherd keeps its own look in every site theme. */

import type { Hour } from "@khelghar/skyherd";
import * as THREE from "three";

export interface Light {
  /** Where the sun (or moon) stands: degrees round from north, and up. */
  round: number;
  up: number;
  sun: string;
  /** How strong the sun and the sky are. */
  power: number;
  sky: number;
  zenith: string;
  horizon: string;
  /** The glow round the sun, and what far things fade to. */
  glow: string;
  haze: string;
  /** Metres until half of a far thing is lost in the air. */
  clear: number;
  /** The tops of the sea of clouds. */
  sea: string;
  stars: number;
  exposure: number;
  /** High thin cloud, 0 to 1. */
  cirrus: number;
}

export const HOURS: Record<Hour, Light> = {
  dawn: {
    round: 118,
    up: 15,
    sun: "#ffc890",
    power: 4.6,
    sky: 1.0,
    zenith: "#3f6ea8",
    horizon: "#f3c9a0",
    glow: "#ffb070",
    haze: "#d9c3b8",
    clear: 2600,
    sea: "#f2d8c6",
    stars: 0.12,
    exposure: 0.92,
    cirrus: 0.7,
  },
  morning: {
    round: 105,
    up: 34,
    sun: "#fff0d6",
    power: 5.0,
    sky: 1.1,
    zenith: "#2f6cb8",
    horizon: "#bcd8ea",
    glow: "#fff0d0",
    haze: "#b4cbdc",
    clear: 3600,
    sea: "#eef3f8",
    stars: 0,
    exposure: 0.84,
    cirrus: 0.45,
  },
  noon: {
    round: 200,
    up: 62,
    sun: "#fff6e6",
    power: 5.2,
    sky: 1.15,
    zenith: "#2a66b4",
    horizon: "#b8d6e8",
    glow: "#ffffff",
    haze: "#b9cfdd",
    clear: 3800,
    sea: "#f4f7fa",
    stars: 0,
    exposure: 0.8,
    cirrus: 0.35,
  },
  smoke: {
    round: 250,
    up: 24,
    sun: "#ff9f5c",
    power: 4.0,
    sky: 0.85,
    zenith: "#5d7288",
    horizon: "#d9a87c",
    glow: "#ff8a48",
    haze: "#c09a80",
    clear: 1500,
    sea: "#e2c4ac",
    stars: 0,
    exposure: 0.95,
    cirrus: 0.2,
  },
  dust: {
    round: 155,
    up: 40,
    sun: "#ffdca4",
    power: 4.4,
    sky: 0.95,
    zenith: "#6c8fae",
    horizon: "#e2c896",
    glow: "#ffe0a8",
    haze: "#d2b88e",
    clear: 1700,
    sea: "#eadcc4",
    stars: 0,
    exposure: 0.88,
    cirrus: 0.25,
  },
  gold: {
    round: 262,
    up: 17,
    sun: "#ffb56a",
    power: 4.9,
    sky: 1.0,
    zenith: "#41689c",
    horizon: "#f0c08c",
    glow: "#ff9c50",
    haze: "#d8b498",
    clear: 2900,
    sea: "#f4d2b0",
    stars: 0,
    exposure: 0.92,
    cirrus: 0.75,
  },
  night: {
    round: 60,
    up: 38,
    sun: "#aec6ee",
    power: 1.15,
    sky: 0.3,
    zenith: "#0c1730",
    horizon: "#2b3f5e",
    glow: "#8fa9d6",
    haze: "#26364f",
    clear: 2300,
    sea: "#6b7f9e",
    stars: 1,
    exposure: 1.5,
    cirrus: 0.25,
  },
  snow: {
    round: 140,
    up: 28,
    sun: "#fff1de",
    power: 4.7,
    sky: 1.2,
    zenith: "#4a7fb8",
    horizon: "#d5e3ec",
    glow: "#fff4e0",
    haze: "#cfdbe4",
    clear: 2100,
    sea: "#f3f6fa",
    stars: 0,
    exposure: 0.78,
    cirrus: 0.5,
  },
  storm: {
    round: 285,
    up: 22,
    sun: "#ffd9a4",
    power: 3.4,
    sky: 0.8,
    zenith: "#4b5968",
    horizon: "#b4a88f",
    glow: "#ffcf90",
    haze: "#94907f",
    clear: 1700,
    sea: "#c9c2b4",
    stars: 0,
    exposure: 1.0,
    cirrus: 0.1,
  },
};

const colour = (hex: string) => new THREE.Color(hex);

/** One set of light uniforms shared by every material in the scene. */
export class Daylight {
  readonly uniforms = {
    uSun: { value: new THREE.Vector3(0, 1, 0) },
    uSunColour: { value: colour("#fff") },
    uZenith: { value: colour("#fff") },
    uHorizon: { value: colour("#fff") },
    uGlow: { value: colour("#fff") },
    uHaze: { value: colour("#fff") },
    uSea: { value: colour("#fff") },
    /** clear distance, stars, cirrus, sky strength */
    uAir: { value: new THREE.Vector4() },
    uTime: { value: 0 },
    /** Lightning: where, and how bright. */
    uFlash: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
  hour: Hour = "morning";
  exposure = 1;

  set(hour: Hour) {
    this.hour = hour;
    const l = HOURS[hour];
    const u = this.uniforms;
    const a = (l.round * Math.PI) / 180;
    const e = (l.up * Math.PI) / 180;
    u.uSun.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
    u.uSunColour.value.set(l.sun).multiplyScalar(l.power);
    u.uZenith.value.set(l.zenith).multiplyScalar(l.sky);
    u.uHorizon.value.set(l.horizon).multiplyScalar(l.sky);
    u.uGlow.value.set(l.glow).multiplyScalar(l.sky);
    u.uHaze.value.set(l.haze).multiplyScalar(l.sky);
    u.uSea.value.set(l.sea).multiplyScalar(l.sky);
    u.uAir.value.set(l.clear, l.stars, l.cirrus, l.sky);
    this.exposure = l.exposure;
  }
}
