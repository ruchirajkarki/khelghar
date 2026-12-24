/** The clock room, near the top of the church tower: wheels, a pendulum, and a very long way up. */
import type { Builder } from "../build";
import { box, cyl, F } from "../world";

export const CLOCK = {
  floor: 20,
  ceiling: 24.2,
  door: { x: 0, z: -69.5 },
  lever: { x: 1.35, y: 23.02, z: -73.6 },
};

export function clockRoom(b: Builder) {
  b.at = "clock";
  const { floor, ceiling } = CLOCK;
  const W = F.CLIMB;
  const tag = "tower";
  b.box(-2.8, -2.2, floor, ceiling, -74.8, -69.2, W, tag);
  b.box(2.2, 2.8, floor, ceiling, -74.8, -69.2, W, tag);
  b.box(-2.2, 2.2, floor, ceiling, -74.8, -74.2, W, tag);
  // South wall, with a hatch 0.36 m square at the foot.
  b.box(-2.2, -0.18, floor, ceiling, -69.8, -69.2, W, tag);
  b.box(0.18, 2.2, floor, ceiling, -69.8, -69.2, W, tag);
  b.box(-0.18, 0.18, floor + 0.36, ceiling, -69.8, -69.2, W, tag);
  // The ledge under the clock face.
  b.box(-1.5, 1.5, floor - 0.25, floor, -69.2, -68.5, W, "ledge");
  b.prop("clockroom", 0, floor, -72);
  // Crates and a mallet: the first steps.
  b.block(-0.9, -70.6, 0.5, 0.4, floor, floor + 0.22, 0.2, W, "toolbox");
  b.prop("toolbox", -0.9, floor, -70.6, 0.2);
  // A flat wheel, turning.
  const flat = cyl(0, 0, 0.62, floor + 0.3, floor + 0.36, W, "crownwheel");
  b.move(flat, "crownwheel", (t, o) => {
    o.x = -1.1;
    o.y = floor + 0.3;
    o.z = -71.7;
    o.turn = t * 0.5;
    o.roll = 0;
  });
  b.cyl(-1.1, -71.7, 0.06, floor, floor + 0.3, W, "axle");
  // The great wheel: eight pegs going round like a fairground ride.
  const cx = -0.55;
  const cy = floor + 1.25;
  const R = 0.92;
  for (let i = 0; i < 8; i++) {
    const peg = box(-0.15, 0.15, 0, 0.035, -0.13, 0.13, W | F.CLEAR, "peg");
    b.move(peg, "peg", (t, o) => {
      const a = (i * Math.PI) / 4 - t * 0.36;
      o.x = cx + Math.sin(a) * R;
      o.y = cy - Math.cos(a) * R;
      o.z = -72.75;
      o.turn = 0;
      o.roll = a;
    });
  }
  // A beam to step off onto, and the pendulum that sweeps past its end.
  b.box(-0.2, 0.55, floor + 2.1, floor + 2.2, -72.95, -72.55, W, "beam");
  const bob = cyl(0, 0, 0.2, floor + 1.9, floor + 2.02, W, "bob");
  b.move(bob, "bob", (t, o) => {
    const a = Math.sin(t * 1.35) * 0.42;
    o.x = 1.2 - Math.sin(a) * 0.88;
    o.y = floor + 1.98 + (1 - Math.cos(a)) * 1.9;
    o.z = -72.83 + Math.sin(a) * 0.3;
    o.turn = 0;
    o.roll = a;
  });
  // Shelf beyond, a weight's rope to climb, and the lever that strikes the hour.
  b.box(0.95, 2.2, floor + 2.1, floor + 2.2, -74.2, -73.2, W, "beam");
  b.cyl(1.95, -73.45, 0.035, floor + 2.2, floor + 3.4, W, "rope");
  b.prop("rope", 1.95, floor + 2.2, -73.45);
  b.box(0.9, 1.9, floor + 2.94, floor + 3.02, -74.2, -73.35, W, "beam");
  b.button(-1.9, floor + 0.05, -73.9, 0);
  b.button(2.0, floor + 2.25, -74.0, 0);
}
