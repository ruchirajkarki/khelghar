import { CHIYA } from "./chiya";
import { SOUND_SETS } from "./sounds";
import { TIHAR_LIGHTS } from "./tihar-lights";
import type { Theme } from "./types";

/*
 * Fonts are self-hosted from apps/web/public/fonts (SIL OFL, see /credits).
 * All three cover Devanagari as well as Latin, so Nepali text matches.
 *   Rozha One: high-contrast display face, like carved temple lettering.
 *   Martel: sturdy serif for headings.
 *   Mukta: the body face in every theme.
 * Keep the system fallbacks: canvases and slow connections use them first.
 */
const ROZHA = '"Rozha One", "Palatino Linotype", Palatino, Georgia, serif';
const MARTEL = 'Martel, Georgia, "Times New Roman", serif';
const MUKTA = 'Mukta, "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';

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
  fonts: { heading: ROZHA, body: MUKTA },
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
    akshar: {
      correct: 0x6f8f3a,
      present: 0xc8922e,
      base: 0xb5562e,
      absent: 0x3d3024,
      text: 0xfbf3e4,
    },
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

/** 2. Bright and flat: warm paper, ink and sindoor red. */
export const modern: Theme = {
  id: "modern",
  name: "Modern",
  description: "Bright and flat, on warm paper with a sindoor red.",
  ui: {
    background: 0xf6f2ec,
    surface: 0xfffcf7,
    surfaceRaised: 0xede6dc,
    text: 0x1f1b16,
    textMuted: 0x6b6258,
    accent: 0xc0392b,
    accentText: 0xfff8f1,
    border: 0xded5c8,
    danger: 0xa8231a,
  },
  fonts: { heading: MUKTA, body: MUKTA },
  board: {
    surface: "flat",
    base: 0xfffcf7,
    texture: [0xf3eee6],
    rim: 0xe6ddd0,
    rimShadow: 0xcbbfae,
    lineStyle: "plain",
    line: 0xc9bdac,
    lineAccent: 0xfffcf7,
    lineWidth: 0.008,
    point: 0x9a8d7c,
    cornerRadius: 0.06,
  },
  pieces: { finish: "flat", shadow: { color: 0x2a1f14, alpha: 0.18 }, size: 0.34 },
  highlights: {
    selectable: 0xc0392b,
    selected: 0xc0392b,
    move: 0x2f7d5b,
    capture: 0x1f1b16,
    lastMove: 0xd9895a,
    placeHint: 0x2f7d5b,
  },
  sounds: SOUND_SETS.crisp,
  games: {
    tiharLights: TIHAR_LIGHTS["modern"],
    chiya: CHIYA["modern"],
    akshar: {
      correct: 0x16a34a,
      present: 0xd4a106,
      base: 0xea6a1f,
      absent: 0x8b90a3,
      text: 0xffffff,
    },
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
  fonts: { heading: ROZHA, body: MUKTA },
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
    akshar: {
      correct: 0x4f8a4a,
      present: 0xd9a13a,
      base: 0xc2512f,
      absent: 0x4a1c20,
      text: 0xfff5e8,
    },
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
  fonts: { heading: MARTEL, body: MUKTA },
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
    akshar: {
      correct: 0x2f8a5f,
      present: 0xd39b1d,
      base: 0xd2662a,
      absent: 0x8796aa,
      text: 0xffffff,
    },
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

/** 5. Dark board under the stars, lit by diyo lamps. */
export const night: Theme = {
  id: "night",
  name: "Night",
  description: "A dark board under the stars, lit by warm diyo lamps.",
  ui: {
    background: 0x0e0f18,
    surface: 0x161824,
    surfaceRaised: 0x1f2230,
    text: 0xeee7d8,
    textMuted: 0x9c97a6,
    accent: 0xf0b13e,
    accentText: 0x1c1305,
    border: 0x2d3042,
    danger: 0xff7a6b,
  },
  fonts: { heading: MARTEL, body: MUKTA },
  board: {
    surface: "night",
    base: 0x0b1020,
    texture: [0x1d2033, 0xfff6e0, 0xf0b13e],
    rim: 0x141c33,
    rimShadow: 0x000000,
    lineStyle: "glow",
    line: 0xc99a4a,
    lineAccent: 0xf0b13e,
    lineWidth: 0.006,
    point: 0xe8c98a,
    cornerRadius: 0.035,
  },
  pieces: { finish: "glow", shadow: { color: 0x000000, alpha: 0 }, size: 0.34 },
  highlights: {
    selectable: 0xf0b13e,
    selected: 0xffd27a,
    move: 0x9ccf7e,
    capture: 0xff7a6b,
    lastMove: 0xe8c98a,
    placeHint: 0xc99a4a,
  },
  sounds: SOUND_SETS.synth,
  games: {
    tiharLights: TIHAR_LIGHTS["night"],
    chiya: CHIYA["night"],
    akshar: {
      correct: 0x1fa58f,
      present: 0xc9a227,
      base: 0xd4693a,
      absent: 0x2a3350,
      text: 0xf4f7ff,
    },
    baghchal: {
      tiger: {
        token: [0x1a0e06, 0x22140a, 0x22140a],
        ring: 0xffa23a,
        emblem: 0xffa23a,
        emblemDetail: 0x22140a,
      },
      goat: {
        token: [0x06141a, 0x0a1d24, 0x0a1d24],
        ring: 0xe9e2d0,
        emblem: 0xe9e2d0,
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
