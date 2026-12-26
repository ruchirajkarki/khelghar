/**
 * The camera behind the machine. In a tunnel it follows the very path the
 * machine cut, which is always open; in a cave it stands off and above, and
 * comes closer when a wall is in the way.
 */
import type { Game } from "./game";
import { add, clamp, dist, dot, len, lerp3, mad, mul, norm, smooth, sub, type V3 } from "./math";
import { above, ahead } from "./rig";

export interface Chase {
  eye: V3;
  look: V3;
  up: V3;
  /** 0 out in the open, 1 in a tight tunnel. */
  tight: number;
  /** 0 stands off behind, 1 follows the tunnel. */
  pick: number;
  near: number;
}
export const newChase = (g: Game): Chase => {
  const f = ahead(g.rig);
  const u = above(g.rig);
  return {
    eye: add(mad(g.rig.p, f, -9), mul(u, 3.5)),
    look: mad(g.rig.p, f, 4),
    up: u,
    tight: 0,
    pick: 0,
    near: 9,
  };
};

function along(trail: V3[], p: V3, back: number): V3 {
  let left = back;
  let a = p;
  for (let i = trail.length - 1; i >= 0; i--) {
    const b = trail[i];
    const l = dist(a, b);
    if (l >= left) return lerp3(a, b, left / (l || 1));
    left -= l;
    a = b;
  }
  return a;
}

export interface View {
  /** Metres behind. */
  back: number;
  /** Follows gently: less swing, for people who feel ill. */
  calm: boolean;
}

/** How far one can see from the machine towards a place before ground gets in the way. */
function room(g: Game, from: V3, to: V3): number {
  const d = sub(to, from);
  const l = len(d);
  const dir = mul(d, 1 / (l || 1));
  for (let t = 1.2; t < l; t += 0.45) {
    if (g.ground.solid(mad(from, dir, t)) > -0.62) return Math.max(1.2, t - 0.35);
  }
  return l;
}

export function stepChase(c: Chase, g: Game, dt: number, view: View) {
  const { rig } = g;
  const f = ahead(rig);
  const u = above(rig);
  const from = mad(rig.p, u, 0.9);
  c.tight += (smooth(0.35, 0.8, rig.held) - c.tight) * Math.min(1, dt * 4);

  // In the tunnel: back along the way it came, a little above the middle, as
  // far as can be seen round the bend.
  let path = from;
  let pathRoom = 0;
  for (let back = view.back * 0.9; back > 2.5; back -= 1.4) {
    let p = along(g.trail, rig.p, back);
    // Backing out, or just arrived: straight behind is as good.
    if (dot(sub(p, rig.p), f) > -1.5) p = mad(rig.p, f, -back * 0.8);
    p = mad(p, u, 1.3);
    const r = room(g, from, p);
    if (r > pathRoom + 0.4) {
      pathRoom = r;
      path = p;
    }
    if (r >= dist(from, p) - 0.01) break;
  }
  // In the open: behind and above, or higher still where the back is to a wall.
  const sky = norm(add(mul(u, 0.6), mul(norm(rig.p), len(rig.p) < 40 ? 0 : 0.5)));
  let free = mad(mad(rig.p, f, -view.back), sky, view.back * 0.42);
  let freeRoom = room(g, from, free);
  if (freeRoom < view.back * 0.7) {
    const over = mad(mad(rig.p, f, -view.back * 0.42), sky, view.back * 0.8);
    const r = room(g, from, over);
    if (r > freeRoom + 1) {
      free = over;
      freeRoom = r;
    }
  }
  // Whichever sees more, leaning towards what suits the place.
  const lean = clamp(c.tight + (pathRoom - freeRoom) * 0.16, 0, 1);
  c.pick += (lean - c.pick) * Math.min(1, dt * 5);
  const want = lerp3(free, path, c.pick);
  const k = 1 - Math.exp(-dt * (view.calm ? 4.5 : 7.5));
  c.eye = lerp3(c.eye, want, k);
  if (dist(c.eye, rig.p) > 40) c.eye = want;

  // Never let ground come between.
  const l = dist(c.eye, from);
  const clear = room(g, from, c.eye);
  // In at once, out again slowly.
  c.near = clear < c.near ? clear : Math.min(clear, c.near + dt * 9);
  if (l > c.near) c.eye = mad(from, mul(sub(c.eye, from), 1 / l), c.near);

  const ahead6 = add(mad(rig.p, f, 5 - 1.5 * c.tight), mul(u, 1.5));
  c.look = lerp3(c.look, ahead6, 1 - Math.exp(-dt * (view.calm ? 6 : 11)));
  c.up = norm(lerp3(c.up, u, 1 - Math.exp(-dt * (view.calm ? 2.2 : 4))));
  c.up = len(c.up) < 0.01 ? u : c.up;
  c.near = clamp(c.near, 1.2, 40);
}
