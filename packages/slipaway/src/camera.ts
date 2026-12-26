/**
 * The camera. It never rolls: the room stays the right way up however the
 * octopus hangs. It drifts round behind by itself, slowly, and gets out of
 * the way of walls. In ducts the near side is simply not drawn, so it can
 * stand outside and look in.
 */
import type { Octo } from "./octo";
import type { World } from "./solids";
import { add, clamp, copy, ease, len, set, smooth, turn, type V3, v3 } from "./vec";

export interface CameraWish {
  /** Turned by hand this step, in radians. */
  dx: number;
  dy: number;
  /** Outside the ducts, looking through their near wall. */
  cutaway: boolean;
  /** No turning by itself. */
  calm: boolean;
  /** Narrow screens stand a little further back. */
  back?: number;
}

/**
 * As near as it comes. In a corner it backs through the wall instead: walls are
 * only drawn on their inside, so the room shows through.
 */
export const CLOSE = 1.35;

export class Camera {
  yaw = 0;
  pitch = 0.3;
  far = 2.6;
  focus = v3();
  pos = v3();
  /** Nothing nearer than this is drawn: what stands between the camera and her. */
  cut = 0;
  /** Seconds since the player last turned it. */
  idle = 9;
  private lift = 0;
  private wait = 0;
  private a = v3();
  private b = v3();
  private started = false;

  constructor(private world: World) {}

  reset(yaw: number) {
    this.yaw = yaw;
    this.pitch = 0.3;
    this.started = false;
    this.idle = 9;
  }

  /** From the focus back to the camera. */
  private away(out: V3, yaw: number, pitch: number) {
    const c = Math.cos(pitch);
    return set(out, Math.sin(yaw) * c, Math.sin(pitch), Math.cos(yaw) * c);
  }

  update(o: Octo, w: CameraWish, dt: number) {
    const hand = Math.abs(w.dx) + Math.abs(w.dy) > 1e-5;
    this.idle = hand ? 0 : this.idle + dt;
    this.yaw -= w.dx;
    this.pitch = clamp(this.pitch + w.dy, -1.15, 1.25);

    // Drift behind: along the way it goes, or facing the wall it climbs.
    const speed = o.mode === "grip" ? o.pace : Math.hypot(o.vel.x, o.vel.z);
    if (!w.calm && this.idle > 1.1 && speed > 0.8) {
      const h = o.heading;
      const climb =
        o.mode === "grip"
          ? smooth(0.35, 0.8, Math.abs(h.y)) * smooth(0.75, 0.4, Math.abs(o.n.y))
          : 0;
      const x = h.x * (1 - climb) - o.n.x * climb;
      const z = h.z * (1 - climb) - o.n.z * climb;
      const l = Math.hypot(x, z);
      if (l > 0.35) {
        const off = turn(this.yaw, Math.atan2(-x, -z));
        const size = Math.abs(off);
        // Walking toward the camera is left alone, unless a corner sent it that way.
        const ok = size < 2.2 || o.adrift ? 1 : 0;
        const rate =
          clamp(Math.sin(Math.min(size, 1.57)) * 1.5, 0, 1.35) * ok * smooth(1.1, 2, this.idle);
        this.yaw += Math.sign(off) * Math.min(size, rate * dt * Math.min(1, speed / 2));
      }
    }
    const wet = o.mode === "swim";
    const rest = wet
      ? 0.24
      : o.mode === "grip"
        ? o.n.y > 0
          ? 0.12 + 0.26 * o.n.y
          : 0.12 + 0.5 * o.n.y
        : 0.24;
    if (!w.calm && this.idle > 2.2) this.pitch += (rest - this.pitch) * Math.min(1, dt * 0.9);

    copy(this.a, o.pos);
    add(this.a, o.n, 0.12);
    this.a.y += 0.12;
    // Tucked under a shelf there's no room above her to look at.
    const above = this.world.distance(this.a, false);
    if (above < 0.15) this.a.y -= 0.12 * (1 - Math.max(0, above) / 0.15);
    if (!this.started) copy(this.focus, this.a);
    const lag = len(
      set(this.b, this.a.x - this.focus.x, this.a.y - this.focus.y, this.a.z - this.focus.z),
    );
    if (lag > 4) copy(this.focus, this.a);
    ease(this.focus, this.a, Math.min(1, dt * (9 + lag * 12)));
    // Lagging behind her round a corner must not leave it inside the wall.
    const d = this.world.distance(this.focus, false);
    if (d < 0.15) ease(this.focus, this.a, clamp((0.15 - d) * 5, 0, 1));

    let want =
      (w.cutaway ? 2.35 : wet ? 3 : o.mode === "swing" ? 3.3 : o.mode === "air" ? 2.9 : 2.55) *
      (w.back ?? 1);
    if (o.squeeze > 0.5 && !w.cutaway) want *= 0.8;
    let clear = Infinity;
    if (w.cutaway) this.lift += (0 - this.lift) * Math.min(1, dt * 4);
    else {
      const free = this.world.ray(
        this.focus,
        this.away(this.b, this.yaw, this.pitch + this.lift),
        want,
        false,
        0.16,
      );
      clear = free;
      this.wait -= dt;
      if (this.wait <= 0) {
        // Boxed in? See if looking from a little higher or lower is clearer.
        this.wait = 0.15;
        let best = free + 0.35;
        let go = free > want * 0.85 ? 0 : this.lift;
        if (free < want * 0.6)
          for (const l of [0, 0.35, 0.7, 1, -0.35, -0.7]) {
            const p = clamp(this.pitch + l, -1.2, 1.35);
            const d =
              this.world.ray(this.focus, this.away(this.b, this.yaw, p), want, false, 0.16) -
              Math.abs(l) * 0.3;
            if (d > best) {
              best = d;
              go = l;
            }
          }
        this.goal = go;
      }
      this.lift += (this.goal - this.lift) * Math.min(1, dt * 2.5);
      want = Math.min(want, Math.max(CLOSE, free));
    }
    if (!this.started) this.far = want;
    this.far += (want - this.far) * Math.min(1, dt * (want < this.far ? 16 : 2.4));
    this.started = true;
    this.away(this.b, this.yaw, clamp(this.pitch + this.lift, -1.3, 1.4));
    // Only what really stands in the way is cut: a thinner look than the one above.
    this.cut = 0;
    if (clear < this.far) {
      const bare = this.world.ray(this.focus, this.b, this.far, false, 0.05);
      if (bare < this.far) this.cut = this.far - Math.max(0.3, bare);
    }
    copy(this.pos, this.focus);
    add(this.pos, this.b, this.far);
  }
  private goal = 0;
}
