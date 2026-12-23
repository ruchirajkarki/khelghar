/**
 * The board. It slides freely along its length and hardly at all across it,
 * like a ski, and that one fact makes everything else: carving, spray, and
 * swinging out wide on a rope to pass whatever is towing you.
 */
import { GLASS, type Land, SINK } from "./land";
import { clamp, copy, dot, ease, lerp, toward, type V3, v3, wrap, yawOf } from "./maths";

export interface BoardSpec {
  id: string;
  name: string;
  /** How hard the edge holds, how freely it slides, how high it pops, how quickly it turns. */
  grip: number;
  glide: number;
  pop: number;
  turn: number;
  /** How well it holds on glass. */
  glass: number;
}

export const BOARDS: readonly BoardSpec[] = [
  { id: "plank", name: "Old plank", grip: 1, glide: 1, pop: 1, turn: 1, glass: 0.32 },
  { id: "keel", name: "Keel", grip: 1.3, glide: 1.02, pop: 0.9, turn: 0.95, glass: 0.45 },
  { id: "feather", name: "Feather", grip: 0.95, glide: 1.03, pop: 1.35, turn: 1.12, glass: 0.32 },
  { id: "runner", name: "Ironback", grip: 1.12, glide: 1.12, pop: 1.05, turn: 1.04, glass: 0.8 },
];

export const RIDE = {
  gravity: 17,
  /** The scarf-sail's steady push, and the speed it stops pushing at. */
  push: 5.2,
  cruise: 12.5,
  drag: 0.0042,
  rub: 0.028,
  /** Sideways hold: the most the edge can turn you, in m/s². */
  edge: 27,
  /** How fast sideways slide dies. */
  bite: 9,
  turn: 2.05,
  lean: 7.5,
  pop: 5.4,
  /** Extra pull downhill in a crouch, and less uphill drag. */
  crouch: 1.32,
  /** The hardest sideways landing that can be saved, as a sine. */
  save: 0.82,
  top: 62,
};

export interface Landing {
  /** Seconds in the air. */
  air: number;
  /** Turns made in the air. */
  spin: number;
  /** 0 a slap, 1 met the slope exactly. */
  clean: number;
  /** How hard it came down. */
  hard: number;
}

export class Board {
  spec: BoardSpec = BOARDS[0];
  pos = v3();
  vel = v3();
  yaw = 0;
  /** -1 left to 1 right: how far over the board is. */
  lean = 0;
  /** 0 standing, 1 fully down. */
  crouch = 0;
  grounded = true;
  air = 0;
  spin = 0;
  /** How hard the edge is throwing sand, 0..1 and beyond. */
  spray = 0;
  /** Sideways slide, m/s. */
  skid = 0;
  /** Extra shove from a good trick, dying away. */
  boost = 0;
  under = 0;
  readonly up = v3(0, 1, 0);
  private n = v3(0, 1, 0);
  private pull = v3();

  place(land: Land, x: number, z: number, yaw: number, speed: number) {
    this.pos.x = x;
    this.pos.z = z;
    this.pos.y = land.height(x, z);
    this.yaw = yaw;
    this.vel.x = Math.cos(yaw) * speed;
    this.vel.y = 0;
    this.vel.z = Math.sin(yaw) * speed;
    this.grounded = true;
    this.air = this.spin = this.lean = this.crouch = 0;
    land.normal(this.up, x, z);
  }

  /** An outside push (the rope, the wind), in m/s². Counts for the next step only. */
  tug(x: number, y: number, z: number) {
    this.pull.x += x;
    this.pull.y += y;
    this.pull.z += z;
  }

  get speed() {
    return Math.sqrt(this.vel.x ** 2 + this.vel.y ** 2 + this.vel.z ** 2);
  }

  /** Leave the ground upwards. */
  hop(power: number) {
    if (!this.grounded) return;
    this.vel.y += RIDE.pop * this.spec.pop * power;
    this.grounded = false;
    this.air = 0;
    this.spin = 0;
  }

  /** One step. Returns how it landed, if it did. */
  step(land: Land, steer: number, hold: boolean, dt: number): Landing | null {
    const { pos, vel, n, pull } = this;
    this.lean += (steer - this.lean) * ease(RIDE.lean, dt);
    this.crouch = toward(this.crouch, hold ? 1 : 0, dt * (hold ? 4 : 9));
    this.boost = Math.max(0, this.boost - dt * 0.55);
    land.normal(n, pos.x, pos.z);
    this.under = land.under(pos.x, pos.z);
    const ax = pull.x;
    const ay = pull.y - RIDE.gravity;
    const az = pull.z;
    pull.x = pull.y = pull.z = 0;

    if (!this.grounded) {
      this.air += dt;
      const rate = this.lean * 4.4 * this.spec.turn;
      this.yaw += rate * dt;
      this.spin += rate * dt;
      vel.x += ax * dt;
      vel.y += ay * dt;
      vel.z += az * dt;
      pos.x += vel.x * dt;
      pos.y += vel.y * dt;
      pos.z += vel.z * dt;
      const floor = land.height(pos.x, pos.z);
      if (pos.y > floor) {
        // Stand up straight in the air, ready for the slope below.
        const t = ease(3, dt);
        this.up.x = lerp(this.up.x, n.x * 0.5, t);
        this.up.z = lerp(this.up.z, n.z * 0.5, t);
        this.up.y = Math.sqrt(Math.max(0.1, 1 - this.up.x ** 2 - this.up.z ** 2));
        return null;
      }
      return this.land(land, floor);
    }

    // On the sand: along the board and across it, both in the plane of the slope.
    const cx = Math.cos(this.yaw);
    const cz = Math.sin(this.yaw);
    let fy = -(cx * n.x + cz * n.z) / n.y;
    const fl = 1 / Math.sqrt(1 + fy * fy);
    const fx = cx * fl;
    const fz = cz * fl;
    fy *= fl;
    // side = forward x up
    const sx = fy * n.z - fz * n.y;
    const sy = fz * n.x - fx * n.z;
    const sz = fx * n.y - fy * n.x;
    let along = vel.x * fx + vel.y * fy + vel.z * fz;
    let across = vel.x * sx + vel.y * sy + vel.z * sz;
    const glass = this.under === GLASS;
    const sink = this.under === SINK;

    const slope = ax * fx + ay * fy + az * fz;
    const downhill = -RIDE.gravity * fy;
    const tuck = this.crouch * (downhill > 0 ? downhill * (RIDE.crouch - 1) : -downhill * 0.12);
    along += (slope + tuck) * dt;
    if (along < RIDE.cruise + this.boost * 14) along += (RIDE.push + this.boost * 11) * dt;
    const rub = sink ? 2.6 : glass ? 0.004 : RIDE.rub / this.spec.glide;
    const drag = (RIDE.drag / this.spec.glide) * (1 - this.crouch * 0.3);
    along -= along * (rub + drag * Math.abs(along)) * dt;

    // The edge turns sideways slide into spray, up to what it can hold.
    const side = ax * sx + ay * sy + az * sz;
    across += side * dt;
    const holdOn = (glass ? this.spec.glass : 1) * this.spec.grip;
    const most = RIDE.edge * holdOn * (1 + this.crouch * 0.25) * dt;
    const want =
      across *
      Math.min(
        1,
        RIDE.bite * holdOn * dt * (1 + this.crouch * 0.4) +
          Math.min(1, most / (Math.abs(across) + 1e-6)) * 0.3,
      );
    const taken = clamp(want, -most, most);
    // Carving keeps most of the speed: what the edge takes sideways it gives back along.
    const before = Math.sqrt(along * along + across * across);
    across -= taken;
    const kept = Math.sqrt(Math.max(0, before * before - across * across));
    along = along >= 0 ? lerp(along, kept, 0.86) : along;
    this.skid = across;

    const quick = clamp(along / 9, 0.25, 1) * lerp(1, 0.62, clamp((along - 18) / 34, 0, 1));
    this.yaw = wrap(
      this.yaw + this.lean * RIDE.turn * this.spec.turn * quick * (1 + this.crouch * 0.12) * dt,
    );
    this.spray = clamp(
      (Math.abs(taken) / dt / 24 + Math.abs(across) / 9) * clamp(along / 14, 0, 1.6),
      0,
      2,
    );

    if (along > RIDE.top) along = RIDE.top;
    vel.x = fx * along + sx * across;
    vel.y = fy * along + sy * across;
    vel.z = fz * along + sz * across;
    const wasY = vel.y;
    pos.x += vel.x * dt;
    pos.y += vel.y * dt;
    pos.z += vel.z * dt;
    const floor = land.height(pos.x, pos.z);
    // Off a crest: the ground falls away faster than the board does.
    if (pos.y - floor > 0.05 + 0.5 * RIDE.gravity * dt * dt * 6 || ay + RIDE.gravity > 24) {
      this.grounded = false;
      this.air = 0;
      this.spin = 0;
      vel.y = wasY;
      if (pos.y < floor) pos.y = floor + 0.01;
    } else {
      pos.y = floor;
    }
    copy(this.up, n);
    return null;
  }

  private land(land: Land, floor: number): Landing {
    const { vel, pos, n } = this;
    pos.y = floor;
    land.normal(n, pos.x, pos.z);
    const into = -dot(vel, n);
    const speed = this.speed;
    vel.x += n.x * into;
    vel.y += n.y * into;
    vel.z += n.z * into;
    // Meeting the slope keeps the speed you fell with; a flat landing throws it away.
    const kept = Math.sqrt(vel.x ** 2 + vel.y ** 2 + vel.z ** 2);
    const off = Math.abs(Math.sin(wrap(yawOf(vel.x, vel.z) - this.yaw)));
    const backwards = Math.cos(wrap(yawOf(vel.x, vel.z) - this.yaw)) < 0;
    // Riding switch is as good as riding straight: turn the board round.
    if (backwards) this.yaw = wrap(this.yaw + Math.PI);
    const clean = clamp(1 - into / 22, 0, 1) * clamp(1.15 - off, 0, 1);
    const loss = clamp((into - 9) / 34, 0, 0.45);
    const k = kept > 0.1 ? (Math.min(speed, kept) * (1 - loss)) / kept : 1;
    vel.x *= k;
    vel.y *= k;
    vel.z *= k;
    // Straighten up a little by itself.
    this.yaw = wrap(this.yaw + wrap(yawOf(vel.x, vel.z) - this.yaw) * 0.45);
    this.grounded = true;
    copy(this.up, n);
    const out = { air: this.air, spin: this.spin, clean: off > RIDE.save ? -1 : clean, hard: into };
    this.air = 0;
    this.spin = 0;
    return out;
  }
}
