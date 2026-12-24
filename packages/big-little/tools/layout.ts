/** The town as data, for the art scripts: layout.ts > layout.json */
import { ground, LEAF_ROCKS, makeTown, TOWN_AREAS } from "../src";

const { build } = makeTown();
const land: number[][] = [];
for (let z = -110; z <= 100; z += 2) {
  const row: number[] = [];
  for (let x = -100; x <= 110; x += 2) row.push(+ground(x, z).toFixed(3));
  land.push(row);
}
process.stdout.write(
  JSON.stringify({
    houses: build.houses,
    props: build.props,
    shapes: build.shapes.map((s) => ({
      k: s.kind,
      x: s.x,
      z: s.z,
      hx: s.hx,
      hz: s.hz,
      y0: s.y0,
      y1: s.y1,
      y2: s.y2,
      c: s.cos,
      s: s.sin,
      f: s.flags,
      g: s.tag,
      a: s.area,
    })),
    motions: build.motions.map((m) => m.m),
    leafRocks: LEAF_ROCKS,
    areas: TOWN_AREAS,
    land: { x0: -100, z0: -110, step: 2, y: land },
  }),
);
