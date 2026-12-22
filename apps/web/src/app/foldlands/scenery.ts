/** What stands and is printed where: decided from the map itself, so a map always looks the same. */

import {
  E,
  type FoldMap,
  hashSeed,
  houses,
  N,
  printMap,
  S,
  type Side,
  seededRandom,
  W,
} from "@khelghar/foldlands";
import type { ModelName } from "./models";

export interface Prop {
  model: ModelName;
  cell: number;
  side: Side;
  /** From the cell's middle, in cells: on the sheet, or on the table for `upright` things. */
  u: number;
  v: number;
  /** Placed as you see it, however the paper is turned (houses always have their road in front). */
  upright?: boolean;
  scale: number;
  spin: number;
  tint: number;
  /** Which house or rock this is, by its order on the map. */
  house?: number;
  rock?: number;
  /** Always lit: lanterns, and the home the letter came from. */
  lit?: boolean;
}

export type Ground = "meadow" | "field" | "wood" | "height" | "bare" | "dark";
export interface Scenery {
  props: Prop[];
  ground: [Ground[], Ground[]];
  seed: number;
}

const NIGHT_TINT = 0xb7c0f4;

export function sceneryOf(map: FoldMap): Scenery {
  const text = printMap(map);
  const seed = hashSeed(JSON.stringify([text.day, text.night]));
  const rand = seededRandom(seed);
  const pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)];
  const props: Prop[] = [];
  const ground: [Ground[], Ground[]] = [[], []];
  const homes = houses(map);
  const count = map.w * map.h;
  // Each land has a mix of its own, so maps don't all look alike.
  const wild = [rand(), rand()];
  let landmarks = 0;

  for (const side of [0, 1] as const) {
    let rocks = side ? map.faces[0].filter((f) => f.thing === "rock").length : 0;
    // The story's two homes; any other door on the way is a cabin.
    let home = map.meet ? -1 : homes.findIndex((h) => h.side === side && side !== map.start.side);
    if (map.meet) home = homes.findIndex((h) => h.side === side);
    for (let cell = 0; cell < count; cell++) {
      const face = map.faces[side][cell];
      const used = face.road | face.river;
      const tint = side ? NIGHT_TINT : 0xffffff;
      const put = (
        model: ModelName,
        u: number,
        v: number,
        scale: number,
        more: Partial<Prop> = {},
      ) =>
        props.push({
          model,
          cell,
          side,
          u,
          v,
          scale: scale * (0.9 + rand() * 0.2),
          spin: rand() * Math.PI * 2,
          tint,
          ...more,
        });

      if (face.thing === "house") {
        const house = homes.findIndex((h) => h.cell === cell && h.side === side);
        const model = house !== home ? "cabin" : side ? "lighthouse" : "cottage";
        put(model, 0, -0.2, model === "lighthouse" ? 1.25 : 1.12, {
          upright: true,
          spin: 0,
          house,
          tint: side ? 0xd4d8f4 : 0xffffff,
        });
        if (map.meet)
          put(side ? "keeper" : "gardener", 0.27, 0.02, 1.1, {
            upright: true,
            spin: 0,
            tint: 0xffffff,
          });
        ground[side][cell] = side ? "bare" : "field";
        continue;
      }
      if (face.thing === "rock") {
        put("rock", 0, 0, 1.15, { rock: rocks++, spin: rand() * 0.6 });
        ground[side][cell] = "bare";
        continue;
      }
      if (face.thing === "dark") {
        put("thicket", 0, 0, 1.12, { spin: 0, tint: 0xffffff });
        ground[side][cell] = "dark";
        continue;
      }
      if (face.thing === "lamp") {
        put("lantern", 0, 0, 1.25, { upright: true, spin: 0, lit: true, tint: 0xffffff });
        ground[side][cell] = side ? "bare" : "meadow";
        continue;
      }
      if (cell === map.start.cell && side === map.start.side && !map.meet) {
        // Where the letter came from, off to the corner the road doesn't use.
        const [u, v] = freeCorner(used, rand);
        put(side ? "lighthouse" : "cottage", u * 1.05, v * 1.05, 0.66, {
          spin: 0,
          lit: true,
          tint: side ? 0xd4d8f4 : 0xffffff,
        });
        ground[side][cell] = side ? "bare" : "field";
        continue;
      }
      if (used) {
        const harbour = face.road && face.river;
        if (harbour) {
          const d = [N, E, S, W].find((x) => face.road & x) ?? N;
          const along = d === E || d === W;
          put(
            "jetty",
            d === E ? 0.14 : d === W ? -0.14 : 0,
            d === S ? 0.14 : d === N ? -0.14 : 0,
            1.1,
            {
              spin: along ? 0 : Math.PI / 2,
            },
          );
        } else if (rand() < 0.62) {
          const [u, v] = freeCorner(used, rand);
          put(
            pick(
              side
                ? (["bare", "pine", "bush"] as const)
                : (["tree", "bush", "flowers", "pine"] as const),
            ),
            u,
            v,
            0.8,
          );
        }
        ground[side][cell] = side ? "bare" : rand() < 0.5 ? "meadow" : "field";
        continue;
      }
      const r = rand();
      if (r < 0.34) {
        const model = rand() < 0.5 || side ? "peak" : "mountain";
        put(model, 0, 0, 1);
        if (rand() < 0.5) put(side ? "bare" : "pine", 0.34, 0.33, 0.62);
        ground[side][cell] = "height";
      } else if (r < 0.34 + 0.22 * wild[side] + 0.14) {
        const kind = side ? "pine" : pick(["tree", "pine", "blossom"] as const);
        for (const [u, v] of [
          [-0.24, -0.2],
          [0.2, -0.26],
          [0.02, 0.06],
          [-0.27, 0.24],
          [0.27, 0.2],
        ] as const)
          if (rand() < 0.85) put(kind, u + rand() * 0.08, v + rand() * 0.08, 0.95);
        ground[side][cell] = "wood";
      } else if (side) {
        if (r < 0.75) put("stones", 0, 0, 1);
        else {
          put("bare", -0.15, -0.1, 1);
          put("bush", 0.2, 0.15, 1);
        }
        ground[side][cell] = "bare";
      } else if (r < 0.72) {
        put("hill", 0, -0.05, 1);
        if (rand() < 0.6) put("sheep", 0.26, 0.32, 1, { spin: rand() * 0.8 - 0.4 });
        ground[side][cell] = "meadow";
      } else if (r < 0.84 && landmarks++ < 1) {
        put("windmill", 0, 0, 1.25, { upright: true, spin: 0 });
        put("flowers", 0.3, 0.3, 1);
        ground[side][cell] = "field";
      } else {
        put("sheep", -0.18, -0.08, 1.1, { spin: 0.4 });
        put("sheep", 0.18, 0.14, 1, { spin: 2.7 });
        put("flowers", 0.24, -0.24, 1);
        put("bush", -0.28, 0.27, 0.9);
        ground[side][cell] = "meadow";
      }
    }
  }
  return { props, ground, seed };
}

/** A corner between two edges the road doesn't leave by, if there is one. */
function freeCorner(used: number, rand: () => number): [number, number] {
  const corners = [
    { u: -0.31, v: -0.31, edges: N | W },
    { u: 0.31, v: -0.31, edges: N | E },
    { u: 0.31, v: 0.31, edges: S | E },
    { u: -0.31, v: 0.31, edges: S | W },
  ];
  const count = (m: number) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1);
  const best = Math.min(...corners.map((c) => count(c.edges & used)));
  const good = corners.filter((c) => count(c.edges & used) === best);
  const c = good[Math.floor(rand() * good.length)];
  return [c.u, c.v];
}
