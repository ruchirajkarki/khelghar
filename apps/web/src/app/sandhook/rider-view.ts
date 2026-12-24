/** Acts the rider from what the rules say: carving, holding the rope, running a back, hauling iron, falling off. */
import { BACK, type Ride } from "@khelghar/sandhook";
import { Matrix4, type Mesh, Quaternion, Vector3 } from "three";
import { blend, type Person, type Pose, pose } from "./person";

const fwd = new Vector3();
const up = new Vector3();
const right = new Vector3();
const at = new Vector3();
const v = new Vector3();
const w = new Vector3();
const inv = new Matrix4();
const m = new Matrix4();
const q = new Quaternion();

/** Riding sideways-on, left foot leading. */
const STANCE = 1.05;

export class RiderView {
  readonly person: Person;
  readonly board: Mesh;
  private want: Pose = pose();
  private tilt = 0;
  private pitch = 0;
  private yaw = 0;
  private spin = 0;
  private stride = 0;
  private last: Ride["mode"] | "" = "";
  /** Where the rope leaves the hand. */
  readonly hand = new Vector3();
  /** The board flies by itself when nobody is on it. */
  private stray = new Vector3();

  constructor(person: Person, board: Mesh) {
    this.person = person;
    this.board = board;
    board.matrixAutoUpdate = false;
  }

  pose(ride: Ride, dt: number) {
    const { mode, board } = ride;
    const p = this.want;
    const quick = mode !== this.last ? 0.35 : 1 - Math.exp(-dt * 13);
    this.last = mode;
    p.toe = 0;
    p.head.set(0, 0, 0);
    p.turn.set(0, 0, 0);
    at.set(ride.me.x, ride.me.y, ride.me.z);
    up.set(0, 1, 0);
    let yaw = ride.facing;
    this.board.visible = true;

    if (mode === "board") {
      const tight = ride.hooked && ride.rope.held ? Math.min(1, ride.rope.tension / 26) : 0;
      // Lean into the turn, and out against the rope.
      let lean = board.grounded
        ? board.lean * 0.55 * Math.min(1, board.speed / 14)
        : board.lean * 0.3;
      if (tight) {
        const off = Math.atan2(ride.ring.z - board.pos.z, ride.ring.x - board.pos.x) - board.yaw;
        lean -= Math.sin(off) * tight * 0.72;
      }
      this.tilt += (lean - this.tilt) * (1 - Math.exp(-dt * 9));
      up.set(board.up.x, board.up.y, board.up.z);
      fwd.set(Math.cos(board.yaw), 0, Math.sin(board.yaw));
      fwd.addScaledVector(up, -fwd.dot(up)).normalize();
      const nose = board.grounded ? 0 : Math.max(-0.5, Math.min(0.35, board.vel.y * 0.022));
      this.pitch += (nose - this.pitch) * (1 - Math.exp(-dt * 6));
      right.crossVectors(fwd, up);
      m.makeBasis(fwd, up, right);
      m.setPosition(at);
      inv.makeRotationX(this.tilt);
      m.multiply(inv);
      inv.makeRotationZ(this.pitch);
      m.multiply(inv);
      this.board.matrix.copy(m);
      this.stray.set(ride.me.x, ride.me.y, ride.me.z);
      // The person stands across it.
      inv.makeRotationY(-STANCE);
      this.person.root.copy(m).multiply(inv);
      const low =
        board.crouch * 0.2 +
        tight * 0.12 +
        (board.grounded ? 0 : 0.1) +
        Math.min(0.12, board.spray * 0.06);
      const buzz = board.grounded
        ? Math.sin(ride.time * 31) * 0.006 * Math.min(1.5, board.speed / 18)
        : 0;
      p.hips.set(-0.05 - low * 0.3, 0.9 - low + buzz, 0);
      // Feet along the board, in the person's turned space.
      const c = Math.cos(STANCE);
      const s = Math.sin(STANCE);
      const foot = (o: Vector3, x: number) => o.set(x * c, 0.045, -x * s);
      foot(p.footL, 0.3);
      foot(p.footR, -0.32);
      p.toe = 0.12;
      if (!board.grounded && ride.held && !ride.hooked) {
        // A grab: knees up, a hand on the edge.
        p.hips.y -= 0.16;
        p.handR.set(0.2, 0.12, 0.1);
        p.handL.set(-0.1, 1.55, -0.62);
        p.chest.set(0.2, 0.2, 0.5);
      } else {
        p.chest.set(-0.42, -this.tilt * 0.45, 0.24 + low * 0.9);
        const sway = Math.sin(ride.time * 2.6) * 0.04;
        p.handR.set(0.2, 1.12 - low * 0.5 + this.tilt * 0.4 + sway, 0.62);
        p.handL.set(0.32, 1.16 - low * 0.5 - this.tilt * 0.4 - sway, -0.58);
      }
      p.head.set(-0.55, this.tilt * -0.5, -0.12 - low * 0.5);
      if (ride.hooked) {
        // Both hands to the line, arms long when it's tight.
        inv.copy(this.person.root).invert();
        w.set(
          ride.rope.held ? ride.ring.x : ride.hook.x,
          ride.rope.held ? ride.ring.y : ride.hook.y,
          ride.rope.held ? ride.ring.z : ride.hook.z,
        ).applyMatrix4(inv);
        v.copy(p.hips).setY(p.hips.y + 0.38);
        w.sub(v).normalize();
        const reach = 0.36 + tight * 0.2;
        if (ride.rope.flying > 0) p.handR.copy(v).addScaledVector(w, 0.62);
        else p.handR.copy(v).addScaledVector(w, reach);
        p.handL.copy(v).addScaledVector(w, reach + 0.17);
        p.handL.y -= 0.03;
        const face = Math.atan2(w.z, w.x);
        p.chest.x = Math.max(-0.95, Math.min(0.75, face * 0.6));
        p.chest.z = 0.12 - tight * 0.42;
        p.hips.addScaledVector(w, -tight * 0.13);
        p.head.x = Math.max(-0.9, Math.min(0.9, face - p.chest.x));
        p.head.z = tight * 0.2;
      }
    } else {
      this.tilt *= Math.exp(-dt * 8);
      this.pitch *= Math.exp(-dt * 8);
      const on = ride.beasts[ride.on];
      if (
        on &&
        (mode === "back" || mode === "heave" || mode === "glory" || mode === "mount") &&
        !(mode === "mount" && ride.clock < 0.9)
      )
        up.set(ride.f.up.x, Math.max(0.3, ride.f.up.y), ride.f.up.z).normalize();
      if (mode === "back" || mode === "mount") {
        // Run along the back; crouch and cling when holding on.
        const hold = mode === "mount" ? (ride.held ? 0.85 : 0.35) : ride.grip;
        const run = mode === "back" ? ride.running * (1 - hold) : 0;
        this.stride += dt * (6 + run * 7) * (run > 0.05 ? 1 : 0);
        const k = this.stride;
        const bob = Math.abs(Math.sin(k)) * 0.07 * run;
        const still = 1 - run;
        p.hips.set(0.02, 0.88 - hold * 0.42 + bob - still * 0.05, 0);
        p.footR.set(
          Math.sin(k) * 0.42 * run + still * (0.12 + hold * 0.12),
          Math.max(0, Math.cos(k)) * 0.24 * run,
          0.12 + hold * 0.13,
        );
        p.footL.set(
          -Math.sin(k) * 0.42 * run - still * (0.16 + hold * 0.14),
          Math.max(0, -Math.cos(k)) * 0.24 * run,
          -0.12 - hold * 0.13,
        );
        p.handR.set(
          0.14 - Math.sin(k) * 0.34 * run + hold * 0.38,
          1.05 - hold * 0.98 + run * 0.1,
          0.42 - hold * 0.2,
        );
        p.handL.set(
          0.14 + Math.sin(k) * 0.34 * run + hold * 0.38,
          1.05 - hold * 0.98 + run * 0.1,
          -0.42 + hold * 0.2,
        );
        p.chest.set(Math.sin(k) * 0.16 * run, 0, 0.26 * run + hold * 0.95);
        p.head.set(0, 0, -0.1 * run - hold * 0.75);
        if (mode === "back" && hold < 0.5) {
          p.handR.y += (ride.a * 0.3 + 0.1) * still;
          p.handL.y -= (ride.a * 0.3 - 0.1) * still;
        }
      } else if (mode === "heave") {
        // Feet braced, all your weight on the ring.
        const pull = ride.held && ride.stun <= 0 ? 1 : 0.15;
        const jerk = ride.soft ? 0 : Math.sin(ride.time * 38) * 0.03;
        p.hips.set(-0.3 * pull + jerk, 0.8 - 0.16 * pull, 0);
        p.footR.set(0.28, 0, 0.2);
        p.footL.set(0.12, 0, -0.22);
        const h = 1.12 + ride.out * 0.5;
        p.handR.set(0.42, h, 0.09);
        p.handL.set(0.42, h, -0.09);
        p.chest.set(0, 0, -0.12 - 0.34 * pull);
        p.head.set(0, 0, 0.16 * pull);
        if (ride.stun > 0) {
          p.handR.set(0.1, 1.3, 0.5);
          p.handL.set(0.05, 1.2, -0.5);
          p.hips.x = -0.35;
        }
      } else if (mode === "glory") {
        const lift = Math.min(1, Math.max(0, ride.clock - 1.4));
        p.hips.set(0, 0.88 - (1 - lift) * 0.2, 0);
        p.footR.set(0.14, 0, 0.18);
        p.footL.set(-0.2, 0, -0.18);
        p.handR.set(0.15, 1.1 + lift * 0.95, 0.45);
        p.handL.set(0.1, 1.05 + lift * 0.95, -0.45);
        p.chest.set(0, 0, 0.15 - lift * 0.35);
        p.head.set(0, 0, -lift * 0.2);
      } else if (mode === "vault") {
        const t = Math.min(1, ride.clock / ride.vaultFor);
        p.hips.set(0, 0.85 - Math.sin(t * Math.PI) * 0.12, 0);
        p.footR.set(0.35, 0.2 * Math.sin(t * Math.PI), 0.14);
        p.footL.set(-0.35, 0.28 * Math.sin(t * Math.PI), -0.14);
        p.handR.set(0.5, 1.5 - t * 0.5, 0.25);
        p.handL.set(0.5, 1.45 - t * 0.5, -0.25);
        p.chest.set(0, 0, 0.35);
        p.head.set(0, 0, -0.2);
      } else if (mode === "thrown" || mode === "done") {
        // Loose as a rag, until you find your feet.
        const t = Math.min(1, ride.clock / Math.max(0.1, ride.crash));
        this.spin += dt * 8.5 * (1 - t * 0.85);
        const s = this.spin;
        p.hips.set(0, 0.5, 0);
        p.handR.set(0.3 * Math.sin(s * 1.3), 0.95 + 0.3 * Math.cos(s), 0.55);
        p.handL.set(0.3 * Math.cos(s * 1.1), 0.85 - 0.3 * Math.sin(s), -0.55);
        p.footR.set(0.4 * Math.sin(s), 0.05, 0.25);
        p.footL.set(-0.35, 0.1 + 0.2 * Math.cos(s), -0.2);
        p.chest.set(0.3 * Math.sin(s), 0, 0.5);
      }
      if (mode !== "thrown") this.spin = 0;
      this.yaw = yaw;
      if (mode === "thrown") yaw = this.yaw;
      fwd.set(Math.cos(yaw), 0, Math.sin(yaw));
      fwd.addScaledVector(up, -fwd.dot(up)).normalize();
      right.crossVectors(fwd, up);
      m.makeBasis(fwd, up, right).setPosition(at);
      if (mode === "thrown" && ride.clock < ride.crash) {
        inv.makeTranslation(0, 0.5, 0);
        m.multiply(inv);
        inv.makeRotationZ(-this.spin);
        m.multiply(inv);
        inv.makeTranslation(0, -0.5, 0);
        m.multiply(inv);
      }
      this.person.root.copy(m);
      this.carry(ride, dt);
    }
    blend(this.person.now, p, quick);
    this.person.apply();
    this.person.spot(this.hand, "handr", 0, -0.06, 0.05);
  }

  /** With nobody standing on it the board is on your back, or tumbling along behind. */
  private carry(ride: Ride, dt: number) {
    if (ride.mode === "thrown") {
      this.stray.x += ride.fall.x * dt * 0.8;
      this.stray.z += ride.fall.z * dt * 0.8;
      const floor = ride.land.height(this.stray.x, this.stray.z);
      this.stray.y = floor + Math.abs(Math.sin(ride.clock * 5)) * 0.8 * Math.max(0, 1 - ride.clock);
      q.setFromAxisAngle(v.set(0.4, 1, 0.2).normalize(), ride.clock * 7);
      this.board.matrix.compose(this.stray, q, v.set(1, 1, 1));
      return;
    }
    inv.makeTranslation(-0.23, 1.1, 0);
    m.copy(this.person.root).multiply(inv);
    // Slung across the back at a slant.
    inv.makeRotationX(0.75);
    m.multiply(inv);
    inv.makeRotationZ(Math.PI / 2 + 0.08);
    m.multiply(inv);
    this.board.matrix.copy(m);
  }
}

void BACK;
