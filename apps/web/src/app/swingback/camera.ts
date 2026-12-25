/**
 * Half the game: it hangs back along the way the gibbon came, looks to where
 * it is going, and opens up with speed.
 */
import { type Game, lerp, vec } from "@khelghar/swingback";
import * as THREE from "three";

export class Eye {
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.3, 2400);
  private at = new THREE.Vector3();
  private look = new THREE.Vector3();
  private back = 11;
  private side = 0;
  private high = 0;
  private roll = 0;
  private jolt = 0;
  private fresh = true;
  /** Less swaying and shaking. */
  calm = false;

  /** Straight there, no gliding: at the start and after a change of scene. */
  cut() {
    this.fresh = true;
  }
  bump(k: number) {
    this.jolt = Math.min(1, this.jolt + k * (this.calm ? 0.25 : 1));
  }

  update(
    game: Game,
    dt: number,
    time: number,
    heave: number,
    ground: (s: number, u: number) => number,
  ) {
    const { path } = game.course;
    const { camera } = this;
    const tall = camera.aspect < 0.9;
    const speed = Math.hypot(game.v.x, game.v.y, game.v.z);
    const quick = Math.min(1, Math.max(0, (speed - 6) / 11));
    const ease = (k: number) => (this.fresh ? 1 : 1 - Math.exp(-dt * k));
    const sliding = game.mode === "slide" ? 1 : 0;
    this.back += ((tall ? 11.5 : 9) + quick * 3.2 - sliding * 1.5 - this.back) * ease(1.6);

    const u = path.across(game.p, game.s);
    // Toward the next holds, a little.
    let ahead = u;
    let up = 0;
    let n = 0;
    for (let i = game.near(game.s + 4); i < game.course.holds.length && n < 2; i++) {
      const h = game.course.holds[i];
      if (h.s > game.s + 30) break;
      if (h.way !== "main") continue;
      ahead += h.u;
      up += Math.max(-4, Math.min(6, (h.a.y + h.b.y) / 2 - 2.4 - game.p.y));
      n++;
    }
    ahead /= n + 1;
    if (n) up /= n;
    this.side += (lerp(u, ahead, 0.35) - this.side) * ease(3.2);
    this.high += (up * 0.35 - this.high) * ease(1.5);

    const s = game.s - this.back;
    path.place(a, s, this.side * 0.92, 0);
    // Height follows the gibbon loosely, so swings read as swings.
    const y =
      game.p.y +
      2.7 +
      (tall ? 1.1 : 0) -
      this.high * 0.4 +
      (game.course.path.slopeAt(game.s) < 0 ? 1 : 0);
    // Down a slide the way behind is higher up: stay over it, not under it.
    const over = sliding ? path.lineAt(Math.max(0, s)) + 2.2 : -1e9;
    // Never down in the moss, even after a fall.
    const back = Math.max(0, s);
    const floor = path.lineAt(back) + ground(back, this.side * 0.92) + 2.6;
    const roof = game.course.roof ? path.lineAt(back) + game.course.roof + 4 : 1e9;
    goal.set(a.x, Math.min(roof, Math.max(y, over, floor)), a.z);
    if (this.fresh) this.at.copy(goal);
    this.at.x += (goal.x - this.at.x) * ease(9);
    this.at.z += (goal.z - this.at.z) * ease(9);
    this.at.y += (goal.y - this.at.y) * ease(game.mode === "down" ? 1.5 : 4.2);

    path.place(a, game.s + 7 + quick * 5, lerp(u, ahead, 0.6), 0);
    aim.set(a.x, 0, a.z);
    aim.y = lerp(this.at.y - 2.2, game.p.y + 1.3, 0.72) + this.high * 0.8;
    if (tall) aim.y -= 1.7;
    this.look.lerp(aim, ease(7));
    if (this.fresh) this.look.copy(aim);

    camera.position.copy(this.at);
    const k = this.calm ? 0.2 : 1;
    this.jolt *= Math.exp(-dt * 6);
    camera.position.y += heave * 0.45 * k + Math.sin(time * 41) * this.jolt * 0.16;
    camera.position.x += Math.sin(time * 37 + 1) * this.jolt * 0.12;
    camera.lookAt(this.look);
    const lateral = game.v.x * game.right.x + game.v.z * game.right.z;
    this.roll += ((game.lean * 0.55 - lateral * 0.008) * k - this.roll) * ease(3);
    camera.rotateZ(this.roll);
    const fov = (tall ? 70 : 56) + quick * (this.calm ? 4 : 13);
    if (this.fresh || Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * ease(2.6);
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    this.fresh = false;
  }
}
const a = vec();
const goal = new THREE.Vector3();
const aim = new THREE.Vector3();
