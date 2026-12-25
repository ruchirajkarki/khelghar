/** The rope: slack, tight, singing, gone. */
import type { Board } from "./board";
import { clamp, type V3, v3 } from "./maths";

export const ROPE = {
  /** How far a hook can be thrown, and how long it flies for each metre. */
  reach: 30,
  flight: 0.011,
  /** Stretchiness and damping, in m/s² a metre and per m/s. */
  spring: 11,
  damp: 1.5,
  /** Pull at which it starts to sing, and how fast singing wears it out. */
  sings: 23,
  wear: 0.85,
  heal: 0.55,
  /** Metres a second wound in: always, and as soon as it goes slack. */
  wind: 0.75,
  takeUp: 15,
  shortest: 4.2,
  most: 62,
  respool: 0.75,
};

export class Rope {
  /** Thrown and flying, 0..1. */
  flying = 0;
  held = false;
  length = 0;
  /** Pull on the rider in m/s². */
  tension = 0;
  /** 0 fine, 1 snaps. */
  strain = 0;
  /** Seconds before it can be thrown again. */
  wait = 0;
  slack = 0;
  /** Better rope from the camp. */
  strong = 1;
  reach = ROPE.reach;
  private d = v3();

  hold(length: number) {
    this.held = true;
    this.length = Math.max(length, ROPE.shortest);
    this.tension = 0;
  }

  drop(wait = 0.12) {
    this.held = false;
    this.flying = 0;
    this.tension = 0;
    this.wait = wait;
  }

  /** Pulls the board towards `to`, which moves at `vel`. Returns true when it snaps. */
  step(board: Board, to: V3, vel: V3, dt: number): boolean {
    const { d } = this;
    d.x = to.x - board.pos.x;
    d.y = to.y - board.pos.y - 1.1;
    d.z = to.z - board.pos.z;
    const far = Math.sqrt(d.x * d.x + d.y * d.y + d.z * d.z) + 1e-6;
    const k = 1 / far;
    const apart =
      ((vel.x - board.vel.x) * d.x + (vel.y - board.vel.y) * d.y + (vel.z - board.vel.z) * d.z) * k;
    const over = far - this.length;
    this.slack = Math.max(0, -over);
    if (over > 0) {
      this.tension = clamp(over * ROPE.spring + apart * ROPE.damp, 0, ROPE.most);
      const t = this.tension * k;
      // Mostly along the ground, or every tug would lift you off your edge.
      board.tug(d.x * t, d.y * t * 0.55, d.z * t);
      if (this.tension < 9) this.length = Math.max(ROPE.shortest, this.length - ROPE.wind * dt);
    } else {
      this.tension = 0;
      this.length = Math.max(ROPE.shortest, far, this.length - ROPE.takeUp * dt);
    }
    const sings = ROPE.sings * this.strong;
    if (this.tension > sings) this.strain += ((this.tension - sings) / sings) * ROPE.wear * dt;
    else this.strain = Math.max(0, this.strain - ROPE.heal * dt);
    return this.strain >= 1;
  }
}
