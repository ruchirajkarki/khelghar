/** Where everything stands in each place, what the light is like, and what's underfoot. */
import { PLACES, type PlaceId, rng } from "@khelghar/scrapheart";

export type Batch = "scenery" | "junk" | "special" | "heaps";

export interface Item {
  batch: Batch;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch?: number;
  s: [number, number, number];
  tint: number;
  /** Lamps lit. */
  lit?: boolean;
  /** Moves past the train. */
  passing?: boolean;
}

export interface Mood {
  sky: string;
  /** Turns the sky so its light matches the sun. */
  turn: number;
  skyLevel: number;
  env: number;
  sun: [number, number, number];
  sunColour: number;
  sunLevel: number;
  fog: number;
  fogNear: number;
  fogFar: number;
  ground: string;
  /** Metres one tile of ground covers. */
  tile: number;
  groundTint: number;
  /** 0 dry to 1 standing water. */
  wet: number;
  exposure: number;
}

export const MOODS: Record<PlaceId, Mood> = {
  heap: {
    sky: "dawn",
    turn: 0.4,
    skyLevel: 0.9,
    env: 0.75,
    sun: [-0.75, 0.42, -0.5],
    sunColour: 0xffc08a,
    sunLevel: 3.4,
    fog: 0xb9a9a0,
    fogNear: 22,
    fogFar: 85,
    ground: "mud",
    tile: 2.6,
    groundTint: 0xd8c8b8,
    wet: 0.35,
    exposure: 1.05,
  },
  crusher: {
    sky: "noon",
    turn: 0,
    skyLevel: 0.95,
    env: 0.8,
    sun: [0.55, 0.8, -0.35],
    sunColour: 0xfff1da,
    sunLevel: 3.6,
    fog: 0xb8c4cf,
    fogNear: 30,
    fogFar: 110,
    ground: "concrete",
    tile: 5,
    groundTint: 0xe6ded2,
    wet: 0.25,
    exposure: 0.95,
  },
  belts: {
    sky: "dusk",
    turn: 1.2,
    skyLevel: 0.8,
    env: 0.7,
    sun: [-0.7, 0.5, 0.45],
    sunColour: 0xffb27a,
    sunLevel: 3.2,
    fog: 0x9c8a92,
    fogNear: 24,
    fogFar: 80,
    ground: "hangar",
    tile: 4,
    groundTint: 0xffffff,
    wet: 0.2,
    exposure: 1.1,
  },
  train: {
    sky: "night",
    turn: 0.6,
    skyLevel: 0.5,
    env: 0.55,
    sun: [0.45, 0.75, -0.55],
    sunColour: 0xb8cdf5,
    sunLevel: 2.3,
    fog: 0x1f2d49,
    fogNear: 22,
    fogFar: 90,
    ground: "planks",
    tile: 3,
    groundTint: 0xb0a498,
    wet: 0.1,
    exposure: 1.35,
  },
  beach: {
    sky: "grey",
    turn: 0,
    skyLevel: 0.85,
    env: 0.95,
    sun: [0.3, 0.85, 0.5],
    sunColour: 0xe6eef7,
    sunLevel: 2.2,
    fog: 0xa9b4bd,
    fogNear: 22,
    fogFar: 85,
    ground: "sand",
    tile: 3.4,
    groundTint: 0xf0e4d0,
    wet: 0.45,
    exposure: 1.05,
  },
  foundry: {
    sky: "foundry",
    turn: 0,
    skyLevel: 0.25,
    env: 0.45,
    sun: [0.35, 0.9, 0.3],
    sunColour: 0xffa060,
    sunLevel: 2.4,
    fog: 0x2a1610,
    fogNear: 14,
    fogFar: 58,
    ground: "plate",
    tile: 3,
    groundTint: 0xc8b8ac,
    wet: 0.15,
    exposure: 1.3,
  },
  court: {
    sky: "storm",
    turn: 2.4,
    skyLevel: 0.75,
    env: 0.75,
    sun: [-0.5, 0.55, 0.55],
    sunColour: 0xffd9a0,
    sunLevel: 3.3,
    fog: 0x7f858c,
    fogNear: 34,
    fogFar: 125,
    ground: "cobbles",
    tile: 3,
    groundTint: 0xd8d2c8,
    wet: 0.4,
    exposure: 1.05,
  },
};

const at = (
  batch: Batch,
  name: string,
  x: number,
  y: number,
  z: number,
  yaw = 0,
  s: number | [number, number, number] = 1,
  more: Partial<Item> = {},
): Item => ({
  batch,
  name,
  x,
  y,
  z,
  yaw,
  s: typeof s === "number" ? [s, s, s] : s,
  tint: 0,
  ...more,
});

/** A ring of heaps round the edge, and higher ones behind, with a gap where the gate is. */
function ring(R: number, r: () => number, gap: (a: number) => boolean, scale = 1): Item[] {
  const out: Item[] = [];
  const n = Math.round((2 * Math.PI * (R + 2.7 * scale)) / (9.4 * scale));
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    if (gap(a)) continue;
    const d = R + 2.7 * scale + r() * 0.5;
    out.push(
      at("heaps", "ridge", Math.sin(a) * d, -0.1, Math.cos(a) * d, a, [
        scale,
        scale * (0.75 + r() * 0.5),
        scale,
      ]),
    );
  }
  const m = Math.round(n * 0.7);
  for (let i = 0; i < m; i++) {
    const a = ((i + 0.2) / m) * Math.PI * 2;
    if (gap(a)) continue;
    const d = R + 11 * scale + r() * 4;
    const k = 1.5 + r() * 0.8;
    out.push(
      at("heaps", "ridge", Math.sin(a) * d, -0.4, Math.cos(a) * d, a + (r() - 0.5) * 0.6, [
        k,
        k * (0.9 + r() * 0.7),
        k,
      ]),
    );
  }
  return out;
}

/** Things standing on the heaps, so the skyline has shapes you know. */
function skyline(
  R: number,
  r: () => number,
  names: string[],
  n: number,
  gap: (a: number) => boolean,
): Item[] {
  const out: Item[] = [];
  for (let i = 0; i < n; i++) {
    const a = ((i + r() * 0.7) / n) * Math.PI * 2;
    if (gap(a)) continue;
    const d = R + 1.6 + r() * 2.2;
    const name = names[Math.floor(r() * names.length)];
    out.push(
      at("junk", name, Math.sin(a) * d, 1.1 + r() * 1.7, Math.cos(a) * d, r() * 6.3, 1, {
        pitch: (r() - 0.5) * 1.6,
        tint: Math.floor(r() * 8),
      }),
    );
  }
  return out;
}

const gate = (z: number, k = 1): Item[] => [
  at("scenery", "arch", 0, 3 * k, z, 0, k, { lit: true }),
];
const back = (a: number) => Math.abs(Math.abs(a) - Math.PI) < 0.34;

export function layout(place: PlaceId): Item[] {
  const r = rng(77 + place.length * 13);
  const p = PLACES[place];
  switch (place) {
    case "heap":
      return [
        ...ring(p.hx, r, back),
        ...skyline(
          p.hx,
          r,
          ["tyre", "washer", "drum", "door", "fridge", "lamp", "stopsign", "bath", "car"],
          20,
          back,
        ),
        ...gate(-12.6),
        at("heaps", "mound", -7.6, -0.1, -5.2, 0.4, [0.5, 0.75, 0.5]),
        at("heaps", "mound", 7.4, -0.1, 5.6, 2.1, [0.55, 0.8, 0.55]),
        at("junk", "horse", 7.3, 2.3, 5.5, -2.4, 1, { pitch: -0.2 }),
        at("scenery", "yardcrane", -30, 5, -34, 0.6, 1.4),
        at("scenery", "yardcrane", 34, 4, -26, 2.4, 1.2),
        at("scenery", "mast", 13.5, 3.8, -12, -0.8, 1, { lit: true }),
        at("scenery", "bale", -12.2, 0.4, 3.4, 1.2, 1, { tint: 1 }),
        at("scenery", "bale", -12.6, 1.6, 3.2, 1.5, 0.95, { tint: 4 }),
      ];
    case "crusher":
      return [
        ...ring(p.hx, r, (a) => back(a) || Math.abs(Math.abs(a) - Math.PI) < 0.5),
        ...skyline(p.hx, r, ["car", "tyre", "door", "bonnet", "engine", "drum", "car"], 18, back),
        ...gate(-17),
        at("scenery", "press_base", 0, 2.4, -7.4),
        ...[0, 1, 2, 3].flatMap((i) => [
          at(
            "scenery",
            "bale",
            -9.2 + (i % 2) * 0.4 - 0.3,
            0.4 + i * 1.12,
            5.5,
            0.5 + i * 1.7,
            1.45,
            { tint: i * 3 + 1 },
          ),
          at("scenery", "bale", 9.4 + (i % 2) * 0.4 - 0.2, 0.4 + i * 1.12, 5, 2 + i * 1.2, 1.4, {
            tint: i * 5 + 2,
          }),
        ]),
        at("scenery", "tyres", 8.4, 0.75, -7, 0, 1),
        at("scenery", "tyres", 8.9, 0.75, -6.2, 1, 1),
        at("scenery", "tyres", 7.7, 0.75, -7.6, 2, 0.9),
        at("scenery", "container", -13.6, 1.25, -8, 1.05, 1, { tint: 1 }),
        at("scenery", "container", -13.4, 3.75, -8.4, 1.15, 1, { tint: 4 }),
        at("scenery", "container", 14.2, 1.25, -5.6, -1.2, 1, { tint: 2 }),
        at("scenery", "yardcrane", 25, 5, -33, 2.6, 1.3),
        at("scenery", "mast", -7, 3.8, -15.5, 0.4, 1, { lit: true }),
      ];
    case "belts": {
      const out: Item[] = [...gate(-17.5)];
      for (let i = 0; i < 7; i++) {
        out.push(at("scenery", "beltside", -12 + i * 4, 0.02, -5.4, 0, 1));
        out.push(at("scenery", "beltside", -12 + i * 4, 0.02, 5.4, 0, 1));
      }
      for (const z of [-11.6, 11.6]) {
        for (let i = 0; i < 6; i++) {
          if (z < 0 && (i === 2 || i === 3)) continue;
          out.push(
            at("scenery", "fence", -15 + i * 6, 1.3, z * 1.06, z < 0 ? 0 : Math.PI, [2, 1.6, 1]),
          );
        }
        for (let i = 0; i < 4; i++)
          out.push(at("scenery", "column", -13.5 + i * 9, 3, z * 0.99, 0, 1));
      }
      for (let i = 0; i < 4; i++)
        for (const s of [-6, 6]) out.push(at("scenery", "truss", s, 6.4, -11.5 + i * 7.6, 0, 1));
      for (const x of [-6.4, 6.4]) out.push(at("scenery", "column", x, 3, 0, 0, [1.6, 1, 1.6]));
      out.push(at("scenery", "hopper", -15.6, 3.4, -5.4), at("scenery", "hopper", 15.6, 3.4, 5.4));
      out.push(
        at("scenery", "furnace", 18, 3, -5.4, -Math.PI / 2, 1.1, { lit: true }),
        at("scenery", "furnace", -18, 3, 5.4, Math.PI / 2, 1.1, { lit: true }),
      );
      out.push(...ring(19, r, (a) => back(a), 1.2));
      return out;
    }
    case "train": {
      const out: Item[] = [];
      for (let i = 0; i < 9; i++) {
        for (const s of [-1, 1])
          out.push(at("scenery", "wagonside", s * 6.02, -0.02, -12 + i * 3, (s * Math.PI) / 2, 1));
      }
      for (let i = 0; i < 4; i++) {
        out.push(
          at("scenery", "wagonside", -4.5 + i * 3, -0.02, -13.55, Math.PI, 1),
          at("scenery", "wagonside", -4.5 + i * 3, -0.02, 13.55, 0, 1),
        );
      }
      // The engine's tender ahead, and the next wagon behind, both loaded.
      out.push(
        at("scenery", "container", -2.2, 1.35, -18.2, Math.PI / 2, 1.05, { tint: 4 }),
        at("scenery", "container", 2.2, 1.35, -18.4, Math.PI / 2, 1.05, { tint: 1 }),
      );
      out.push(at("scenery", "container", 0, 3.95, -18.6, Math.PI / 2, 1.05, { tint: 6 }));
      out.push(at("heaps", "ridge", 0, -0.2, 18.4, Math.PI / 2, [0.7, 1, 1.5]));
      out.push(
        at("junk", "drum", 0, 0.46, 11.6),
        at("junk", "drum", 0.55, 0.46, 11.9, 1, 1, { tint: 3 }),
        at("junk", "drum", -0.3, 1.36, 11.7, 2, 1, { tint: 1 }),
      );
      for (let i = 0; i < 8; i++) {
        out.push(
          at(
            "heaps",
            "ridge",
            (i % 2 ? 1 : -1) * (17 + r() * 10),
            -2,
            i * 15,
            Math.PI / 2,
            [1.6, 1 + r(), 1.4],
            { passing: true },
          ),
        );
        out.push(at("scenery", "pole", 9.6, 1.4, i * 15 + 4, 0, 1, { passing: true }));
      }
      for (let i = 0; i < 3; i++)
        out.push(at("scenery", "mast", -11.5, 1.4, i * 40, 0.9, 1, { passing: true, lit: true }));
      out.push(
        at("scenery", "ruin", -21, 1, 20, 1.3, 1.6, { passing: true }),
        at("scenery", "yardcrane", 34, 4, 70, 0.2, 1.4, { passing: true }),
      );
      return out;
    }
    case "beach":
      return [
        ...ring(p.hx, r, (a) => back(a) || Math.abs(a) < 1.35),
        ...skyline(
          p.hx,
          r,
          ["anchor", "boiler", "tyre", "drum", "ladder"],
          12,
          (a) => back(a) || Math.abs(a) < 1.4,
        ),
        ...gate(-16),
        at("scenery", "hull", -15, 1.6, -5.4, 0.9, 1.25),
        at("scenery", "ribs", 18, 0.4, 6, 0.35, 1.2),
        at("scenery", "ribs", -19, 0.2, 9, -0.5, 1),
        at("scenery", "buoy", 8.8, 0.6, -7.6, 0.5, 1.35, { pitch: 0.2, lit: true }),
        at("scenery", "buoy", -13, 0.2, 17, 0, 1, { pitch: -0.3, lit: true }),
        at("scenery", "buoy", 12, 0.1, 24, 0, 1, { pitch: 0.2, lit: true }),
        at("scenery", "pad", 7.4, 0.02, 2.6),
        at("scenery", "yardcrane", 21, 8, -13, -2.6, 1.5),
        at("scenery", "hull", 34, 1, 40, -0.6, 2.6),
      ];
    case "foundry": {
      const out: Item[] = [...gate(-15.4)];
      const n = 14;
      for (let i = 0; i < n; i++) {
        const a = ((i + 0.5) / n) * Math.PI * 2;
        out.push(at("scenery", "column", Math.sin(a) * 14.4, 3, Math.cos(a) * 14.4, a, 1));
        if (!back(a))
          out.push(
            at(
              "scenery",
              "fence",
              Math.sin(a + 0.22) * 15.2,
              1.6,
              Math.cos(a + 0.22) * 15.2,
              a + 0.22 + Math.PI,
              [2, 1.9, 1],
            ),
          );
      }
      for (let i = 0; i < 4; i++)
        out.push(at("scenery", "truss", 0, 7, -10 + i * 7, 0, [2.2, 1.2, 1]));
      out.push(
        at("scenery", "furnace", -11.2, 3, -9.4, 0.8, 1, { lit: true }),
        at("scenery", "furnace", 11.2, 3, -9.4, -0.8, 1, { lit: true }),
      );
      out.push(at("scenery", "ladle", 0, 5.4, -11, 0, 1, { lit: true, pitch: 0.12 }));
      for (const s of [-1, 1]) out.push(at("scenery", "column", s * 8.6, 3, -6, 0, [2, 1.1, 2]));
      out.push(
        at("heaps", "mound", -13, 0, 6, 0, [0.9, 1.1, 0.9]),
        at("heaps", "mound", 13.4, 0, 6.5, 2, [0.9, 1.2, 0.9]),
      );
      return out;
    }
    case "court": {
      const out: Item[] = [...gate(23.4, 1.25)];
      const n = 11;
      for (let i = 0; i < n; i++) {
        const a = ((i + 0.5) / n) * Math.PI * 2;
        if (Math.abs(a) < 0.3 || Math.abs(a - Math.PI * 2) < 0.3) continue;
        const d = 21.5;
        out.push(
          at("scenery", "ruin", Math.sin(a) * d, 3.6, Math.cos(a) * d, a + Math.PI, [
            1.55,
            1.2 + r() * 0.5,
            1.4,
          ]),
        );
        if (i % 2)
          out.push(
            at(
              "special",
              "chimney",
              Math.sin(a + 0.25) * 26,
              3,
              Math.cos(a + 0.25) * 26,
              r() * 6,
              1.8,
            ),
          );
      }
      out.push(...ring(24, r, (a) => Math.abs(a) < 0.25, 1.5));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.5;
        out.push(
          at("junk", "lamp", Math.sin(a) * 18.6, 1.9, Math.cos(a) * 18.6, a + Math.PI, 1.8, {
            lit: true,
          }),
        );
      }
      out.push(
        at("special", "watertower", -29, 6, -20, 0, 3),
        at("special", "spire", 31, 6, -16, 0.4, 2.4),
        at("scenery", "yardcrane", 12, 8, -40, 1, 1.8),
      );
      return out;
    }
  }
}
