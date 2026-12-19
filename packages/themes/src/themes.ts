import { SOUND_SETS } from "./sounds";
import { TIHAR_LIGHTS } from "./tihar-lights";
import { CHIYA } from "./chiya";
import type { Theme } from "./types";

const SERIF = 'Iowan Old Style, "Palatino Linotype", Palatino, Georgia, "Times New Roman", serif';
const SANS = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const ROUNDED = 'ui-rounded, "SF Pro Rounded", "Nunito", "Segoe UI", system-ui, sans-serif';
const MONO = 'ui-monospace, "SF Mono", "Cascadia Code", Menlo, Consolas, monospace';

/** 1. Carved stone board, wooden pieces, warm lamp light. The default. */
export const templeStone: Theme = {
  id: "temple-stone",
  name: "Temple Stone",
  description: "A carved stone board like the temple steps in Patan, with wooden pieces.",
  ui: {
    background: 0x17110c,
    surface: 0x241a12,
    surfaceRaised: 0x31241a,
    text: 0xf3e6d0,
    textMuted: 0xb8a38a,
    accent: 0xd9902f,
    accentText: 0x1d1208,
    border: 0x4a3828,
    danger: 0xe0644a,
  },
  fonts: { heading: SERIF, body: SANS },
  board: {
    surface: "stone",
    base: 0x9c9182,
    texture: [0x8a7f71, 0xada293, 0x7d7266, 0xb8ae9f],
    rim: 0x6e655a,
    rimShadow: 0x3f3830,
    lineStyle: "groove",
    line: 0x4a4239,
    lineAccent: 0xc4baab,
    lineWidth: 0.011,
    point: 0x3d362f,
    cornerRadius: 0.025,
  },
  pieces: { finish: "carved", shadow: { color: 0x000000, alpha: 0.45 }, size: 0.36 },
  highlights: {
    selectable: 0xf2c46b,
    selected: 0xffd27a,
    move: 0x9fd66b,
    capture: 0xe0644a,
    lastMove: 0xffe3a3,
    placeHint: 0xf6e7c8,
  },
  sounds: SOUND_SETS.wooden,
  games: {
    tiharLights: TIHAR_LIGHTS["temple-stone"],
    chiya: CHIYA["temple-stone"],
    akshar: { correct: 0x6f8f3a, present: 0xc8922e, base: 0xb5562e, absent: 0x3d3024, text: 0xfbf3e4 },
    baghchal: {
      tiger: {
        token: [0x5a2e12, 0x8a4a1d, 0xa25a24],
        ring: 0x2e170a,
        emblem: 0xe8a23c,
        emblemDetail: 0x3a1d0b,
        grain: 0x4a250e,
      },
      goat: {
        token: [0x8a6b45, 0xc9a77a, 0xddbf93],
        ring: 0x4e3a22,
        emblem: 0x4a3420,
        emblemDetail: 0xe8d3b2,
        grain: 0xa88a62,
      },
    },
  },
};

/** 2. Bright, clean and flat. */
export const modern: Theme = {
  id: "modern",
  name: "Modern",
  description: "Bright, clean and flat.",
  ui: {
    background: 0xf5f6fa,
    surface: 0xffffff,
    surfaceRaised: 0xeef0f6,
    text: 0x14161f,
    textMuted: 0x5f6475,
    accent: 0x4f46e5,
    accentText: 0xffffff,
    border: 0xdfe2ec,
    danger: 0xe11d48,
  },
  fonts: { heading: ROUNDED, body: SANS },
  board: {
    surface: "flat",
    base: 0xffffff,
    texture: [0xf1f3f9],
    rim: 0xe4e7f0,
    rimShadow: 0xc8cddc,
    lineStyle: "plain",
    line: 0xc3c8d8,
    lineAccent: 0xffffff,
    lineWidth: 0.008,
    point: 0x9aa1b6,
    cornerRadius: 0.06,
  },
  pieces: { finish: "flat", shadow: { color: 0x1e2340, alpha: 0.18 }, size: 0.34 },
  highlights: {
    selectable: 0x4f46e5,
    selected: 0x4f46e5,
    move: 0x10b981,
    capture: 0xf43f5e,
    lastMove: 0x6366f1,
    placeHint: 0x10b981,
  },
  sounds: SOUND_SETS.crisp,
  games: {
    tiharLights: TIHAR_LIGHTS["modern"],
    chiya: CHIYA["modern"],
    akshar: { correct: 0x16a34a, present: 0xd4a106, base: 0xea6a1f, absent: 0x8b90a3, text: 0xffffff },
    baghchal: {
      tiger: {
        token: [0xff7a1a, 0xff8a33, 0xff8a33],
        ring: 0xff7a1a,
        emblem: 0xffffff,
        emblemDetail: 0xff8a33,
      },
      goat: {
        token: [0x2b2f45, 0x343a56, 0x343a56],
        ring: 0x2b2f45,
        emblem: 0xffffff,
        emblemDetail: 0x343a56,
      },
    },
  },
};

/** 3. Red and black Dhaka cloth patterns. */
export const dhaka: Theme = {
  id: "dhaka",
  name: "Dhaka",
  description: "Woven red, black and cream patterns like Dhaka cloth.",
  ui: {
    background: 0x1a0a0c,
    surface: 0x2a1013,
    surfaceRaised: 0x3a161a,
    text: 0xfaeee0,
    textMuted: 0xc9a9a0,
    accent: 0xe8b04a,
    accentText: 0x240a0c,
    border: 0x5a2228,
    danger: 0xff6b5b,
  },
  fonts: { heading: '"Trebuchet MS", "Gill Sans", "Segoe UI", sans-serif', body: SANS },
  board: {
    surface: "fabric",
    base: 0xa3202a,
    texture: [0x1d0d0f, 0xf3e3c8, 0xd9a23a, 0x7a141c],
    rim: 0x1d0d0f,
    rimShadow: 0x000000,
    lineStyle: "double",
    line: 0xf6ead2,
    lineAccent: 0x1d0d0f,
    lineWidth: 0.012,
    point: 0xf6ead2,
    cornerRadius: 0.015,
  },
  pieces: { finish: "carved", shadow: { color: 0x000000, alpha: 0.5 }, size: 0.36 },
  highlights: {
    selectable: 0xf3c24f,
    selected: 0xffd866,
    move: 0x8fe08a,
    capture: 0xffffff,
    lastMove: 0xffe08a,
    placeHint: 0xf6ead2,
  },
  sounds: SOUND_SETS.drum,
  games: {
    tiharLights: TIHAR_LIGHTS["dhaka"],
    chiya: CHIYA["dhaka"],
    akshar: { correct: 0x4f8a4a, present: 0xd9a13a, base: 0xc2512f, absent: 0x4a1c20, text: 0xfff5e8 },
    baghchal: {
      tiger: {
        token: [0x8a5a0e, 0xd9a23a, 0xeab955],
        ring: 0x1d0d0f,
        emblem: 0x1d0d0f,
        emblemDetail: 0xeab955,
      },
      goat: {
        token: [0xb8a888, 0xf3e3c8, 0xfbf1df],
        ring: 0x1d0d0f,
        emblem: 0x7a141c,
        emblemDetail: 0xfbf1df,
      },
    },
  },
};

/** 4. Cool whites and blues of the high Himalaya. */
export const himalayanSnow: Theme = {
  id: "himalayan-snow",
  name: "Himalayan Snow",
  description: "Cool whites and icy blues, with mountains on the board.",
  ui: {
    background: 0xe8f0f8,
    surface: 0xf8fbff,
    surfaceRaised: 0xdce8f4,
    text: 0x10243a,
    textMuted: 0x52677e,
    accent: 0x1f6fb2,
    accentText: 0xffffff,
    border: 0xc3d5e8,
    danger: 0xc2410c,
  },
  fonts: { heading: '"Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif', body: SANS },
  board: {
    surface: "snow",
    base: 0xeef5fc,
    texture: [0xd5e4f3, 0xb7cde4, 0xffffff, 0x9ab6d4],
    rim: 0xa9c2dc,
    rimShadow: 0x6f8fb2,
    lineStyle: "plain",
    line: 0x5b7fa6,
    lineAccent: 0xffffff,
    lineWidth: 0.008,
    point: 0x3f6590,
    cornerRadius: 0.04,
  },
  pieces: { finish: "carved", shadow: { color: 0x1d3b5e, alpha: 0.3 }, size: 0.35 },
  highlights: {
    selectable: 0x1f6fb2,
    selected: 0x1f6fb2,
    move: 0x2f9e8f,
    capture: 0xd9480f,
    lastMove: 0x5aa0dc,
    placeHint: 0x2f9e8f,
  },
  sounds: SOUND_SETS.bells,
  games: {
    tiharLights: TIHAR_LIGHTS["himalayan-snow"],
    chiya: CHIYA["himalayan-snow"],
    akshar: { correct: 0x2f8a5f, present: 0xd39b1d, base: 0xd2662a, absent: 0x8796aa, text: 0xffffff },
    baghchal: {
      tiger: {
        token: [0x8a96a8, 0xdfe6ef, 0xf4f7fb],
        ring: 0x52627a,
        emblem: 0x2d3b52,
        emblemDetail: 0xf4f7fb,
      },
      goat: {
        token: [0x2c5a8a, 0x3f78b0, 0x4b87c0],
        ring: 0x1d3f66,
        emblem: 0xf4f9ff,
        emblemDetail: 0x3f78b0,
      },
    },
  },
};

/** 5. Dark board, glowing pieces. */
export const night: Theme = {
  id: "night",
  name: "Night",
  description: "A dark board under the stars, with glowing pieces.",
  ui: {
    background: 0x070a14,
    surface: 0x0e1424,
    surfaceRaised: 0x161e34,
    text: 0xe4ecff,
    textMuted: 0x8a97b8,
    accent: 0x38e0c8,
    accentText: 0x04110f,
    border: 0x222d4a,
    danger: 0xff5d8f,
  },
  fonts: { heading: MONO, body: SANS },
  board: {
    surface: "night",
    base: 0x0b1020,
    texture: [0x1a2440, 0xffffff, 0x38e0c8],
    rim: 0x141c33,
    rimShadow: 0x000000,
    lineStyle: "glow",
    line: 0x5d7cff,
    lineAccent: 0x5d7cff,
    lineWidth: 0.006,
    point: 0x9fb2ff,
    cornerRadius: 0.035,
  },
  pieces: { finish: "glow", shadow: { color: 0x000000, alpha: 0 }, size: 0.34 },
  highlights: {
    selectable: 0x38e0c8,
    selected: 0x38e0c8,
    move: 0x38e0c8,
    capture: 0xff5d8f,
    lastMove: 0x9fb2ff,
    placeHint: 0x5d7cff,
  },
  sounds: SOUND_SETS.synth,
  games: {
    tiharLights: TIHAR_LIGHTS["night"],
    chiya: CHIYA["night"],
    akshar: { correct: 0x1fa58f, present: 0xc9a227, base: 0xd4693a, absent: 0x2a3350, text: 0xf4f7ff },
    baghchal: {
      tiger: {
        token: [0x1a0e06, 0x22140a, 0x22140a],
        ring: 0xffa23a,
        emblem: 0xffa23a,
        emblemDetail: 0x22140a,
      },
      goat: {
        token: [0x06141a, 0x0a1d24, 0x0a1d24],
        ring: 0x38e0c8,
        emblem: 0x38e0c8,
        emblemDetail: 0x0a1d24,
      },
    },
  },
};

export const THEMES: readonly Theme[] = [templeStone, modern, dhaka, himalayanSnow, night];
export const DEFAULT_THEME_ID = templeStone.id;

export function getTheme(id: string | null | undefined): Theme {
  return THEMES.find((t) => t.id === id) ?? templeStone;
}
