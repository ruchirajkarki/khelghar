/**
 * The eye behind her. It thinks in her own heights, on a log scale, so going
 * from beetle to house is one smooth pull back and never a lurch.
 */
import { F, type Game, reach } from "@khelghar/big-little";
import * as THREE from "three";

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Eye {
  readonly camera = new THREE.PerspectiveCamera(52, 1, 0.01, 900);
  /** Which way it faces, turned about the upright: 0 looks to -z. */
  yaw = 0;
  pitch = 0.3;
  /** Her height as the eye believes it. */
  tall = 1.4;
  private far = 1;
  private at = new THREE.Vector3();
  private look = new THREE.Vector3();
  private idle = 9;
  private shake = 0;
  private first = true;
  private wide = 52;
  calm = false;
  portrait = false;

  turn(dx: number, dy: number) {
    this.yaw = wrap(this.yaw - dx);
    this.pitch = Math.min(1.25, Math.max(-0.35, this.pitch + dy));
    this.idle = 0;
  }
  jolt(k: number) {
    if (!this.calm) this.shake = Math.min(1, this.shake + k);
  }
  /** Start again behind her, without a sweep across town. */
  snap(g: Game) {
    this.first = true;
    this.yaw = g.hero.face + Math.PI;
    this.pitch = 0.3;
    this.tall = g.hero.shown;
    this.far = 1;
    this.idle = 9;
  }

  update(g: Game, x: number, y: number, z: number, dt: number, t: number) {
    const h = g.hero;
    const cam = this.camera;
    if (g.cut) {
      const [ax, ay, az] = g.cut.at;
      const [fx, fy, fz] = g.cut.from;
      const k = 1 - g.cutLeft / g.cut.time;
      const drift = this.calm ? 0 : (k - 0.5) * 0.12;
      const dx = fx - ax;
      const dz = fz - az;
      cam.position.set(
        ax + dx * Math.cos(drift) - dz * Math.sin(drift),
        fy,
        az + dx * Math.sin(drift) + dz * Math.cos(drift),
      );
      const scale = Math.hypot(dx, fy - ay, dz);
      this.near(Math.min(scale * 0.05, 0.3));
      this.lens(this.portrait ? 60 : 44);
      cam.lookAt(ax, ay, az);
      this.first = true;
      return;
    }
    // Follow her size on a log scale, a little behind what the body does.
    const want = Math.log(h.shown);
    const now = Math.log(this.tall);
    this.tall = Math.exp(
      now + (want - now) * (this.first ? 1 : 1 - Math.exp(-dt * (this.calm ? 3.4 : 5.2))),
    );
    const s = this.tall;
    this.idle += dt;
    // Swing round behind her when she's heading somewhere and nobody is steering the eye.
    const pace = h.speed / Math.max(0.2, h.shown);
    let aim: number | null = null;
    let quick = 1.5;
    if (g.ride) {
      aim = Math.atan2(-g.ride.dx, -g.ride.dz);
      quick = 3.2;
    } else if (g.duel && !g.duel.beaten) {
      aim = Math.atan2(x - g.duel.x, z - g.duel.z);
      quick = 2.4;
    } else if (g.runner && this.idle > 0.7) {
      const d = Math.hypot(g.runner.x - x, g.runner.z - z);
      if (d > h.shown * 1.2) aim = Math.atan2(x - g.runner.x, z - g.runner.z);
      quick = 1.5;
    } else if (h.mode === "climb") {
      aim = Math.atan2(h.nx, h.nz);
      quick = 1.2;
    } else if (pace > 0.8 && this.idle > 0.9) {
      aim = Math.atan2(-h.vx, -h.vz);
      quick = 1.25 * Math.min(1, pace / 4);
    }
    if (aim !== null && this.idle > 0.35) {
      const da = wrap(aim - this.yaw);
      // Running at the eye doesn't spin it.
      const give = g.ride || g.duel ? 1 : Math.max(0, Math.cos(da * 0.5)) ** 1.5;
      this.yaw = wrap(this.yaw + da * (1 - Math.exp(-dt * quick * give)));
    }
    if (this.idle > 2.2) {
      const rest = g.ride ? 0.26 : h.size === 2 ? 0.2 : h.size === 0 ? 0.33 : 0.3;
      this.pitch += (rest - this.pitch) * (1 - Math.exp(-dt * 0.7));
    }
    // Tiny stands a little further off in her own heights: there's more to see.
    const lg = Math.log(s);
    const heads =
      lg < Math.log(1.4)
        ? THREE.MathUtils.mapLinear(lg, Math.log(0.07), Math.log(1.4), 7.4, 4.5)
        : THREE.MathUtils.mapLinear(lg, Math.log(1.4), Math.log(11.2), 4.5, 3.0);
    const rush = this.calm
      ? 0
      : Math.min(1, Math.max(0, h.speed / (h.size === 0 ? 5 : h.size === 1 ? 14 : 22) - 0.35));
    let back =
      heads *
      s *
      (this.portrait ? 1.22 : 1) *
      (g.duel ? 1.35 : 1) *
      (g.ride ? 1.25 : 1) *
      (1 + rush * 0.35);
    if (g.ride && h.size === 0) back = Math.max(back, 0.55 * (g.ride.spec.speed > 3 ? 5.2 : 1));
    const up = s * (h.size === 2 ? 0.72 : 0.86);
    const tx = x;
    const ty = y + up;
    const tz = z;
    // Ease height so hops don't bounce the view.
    if (this.first) this.look.set(tx, ty, tz);
    else {
      const kxz = 1 - Math.exp(-dt * 16);
      const ky = 1 - Math.exp(-dt * (h.mode === "ground" ? 9 : 6));
      this.look.x += (tx - this.look.x) * kxz;
      this.look.z += (tz - this.look.z) * kxz;
      this.look.y += (ty - this.look.y) * ky;
      // Never let a long fall leave her behind.
      const lag = ty - this.look.y;
      if (Math.abs(lag) > s * 1.3) this.look.y = ty - Math.sign(lag) * s * 1.3;
    }
    const cp = Math.cos(this.pitch);
    const dx = Math.sin(this.yaw) * cp;
    const dy = Math.sin(this.pitch);
    const dz = Math.cos(this.yaw) * cp;
    const r = Math.max(0.006, s * 0.09);
    const free = reach(
      g.world,
      this.look.x,
      this.look.y,
      this.look.z,
      dx,
      dy,
      dz,
      back,
      r,
      F.CLEAR | (h.size === 2 ? F.MINOR : 0),
    );
    const share = Math.max(0.22, free / back);
    this.far =
      this.first || share < this.far
        ? share
        : this.far + (share - this.far) * (1 - Math.exp(-dt * 2.4));
    back *= this.far;
    this.at.set(this.look.x + dx * back, this.look.y + dy * back, this.look.z + dz * back);
    if (this.shake > 0.001) {
      this.shake *= Math.exp(-dt * 6.5);
      const k = this.shake * s * 0.11;
      this.at.x += Math.sin(t * 71) * k;
      this.at.y += Math.sin(t * 83) * k;
    }
    cam.position.copy(this.at);
    this.near(Math.min(0.4, Math.max(0.0035, s * 0.05)));
    this.lens((this.portrait ? 62 : 50) + rush * 9);
    cam.lookAt(this.look.x, this.look.y + s * 0.05, this.look.z);
    this.first = false;
  }

  private near(n: number) {
    const far = this.camera.position.y > 90 && this.camera.position.y < 130 ? 40 : 900;
    if (Math.abs(this.camera.near - n) > n * 0.05 || this.camera.far !== far) {
      this.camera.near = n;
      this.camera.far = far;
      this.camera.updateProjectionMatrix();
    }
  }
  private lens(fov: number) {
    this.wide += (fov - this.wide) * (this.first ? 1 : 0.12);
    if (Math.abs(this.camera.fov - this.wide) > 0.05) {
      this.camera.fov = this.wide;
      this.camera.updateProjectionMatrix();
    }
  }
}
