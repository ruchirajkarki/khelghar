/** On a beast's back: the jump across, the run, holding on, hauling the iron out, and getting off well. */
import { along } from "./beasts";
import { clamp, copy, ease, lerp, set, toward, wrap, yawOf } from "./maths";
import type { Hands, Ride } from "./ride";

export const BACK = {
  run: 3,
  shuffle: 1.15,
  cling: 0.7,
  /** Seconds to get a proper hold. */
  grab: 0.13,
  /** Arms: spent holding, spent while it fights, got back running. */
  tire: 0.085,
  strain: 0.2,
  rest: 0.32,
  /** Seconds of grace when it begins to fight. */
  grace: 0.16,
};

const LASTS = { buck: 0.75, wash: 1.35, roll: 1.7, duck: 0.6, arc: 4 } as const;

/** Let go of the rope and jump for it. */
export function start(r: Ride, i: number) {
  const b = r.beasts[i];
  const L = b.shape.length;
  let best = 1e9;
  let s = L * 0.76;
  // The haunch is the only place it can't reach round to.
  for (let k = 0; k <= 4; k++) {
    const at = L * (b.place ? 0.44 + k * 0.03 : 0.7 + k * 0.03);
    b.spine(r.from, at);
    const d = Math.hypot(r.from.x - r.board.pos.x, r.from.z - r.board.pos.z);
    if (d < best) {
      best = d;
      s = at;
    }
  }
  land(r, i, s, r.board.pos.x, r.board.pos.y, r.board.pos.z);
  r.letGo(0.3);
}

function land(r: Ride, i: number, s: number, x: number, y: number, z: number) {
  const b = r.beasts[i];
  set(r.from, x, y, z);
  r.on = i;
  r.s = s;
  b.frame(r.f, s);
  const side = (x - r.f.at.x) * r.f.right.x + (z - r.f.at.z) * r.f.right.z;
  r.a = clamp(side / 8, -0.6, 0.6);
  r.vaultFor = 0.62;
  r.go("vault");
  r.say({ type: "vault" });
}

export function vault(r: Ride, dt: number) {
  const b = r.beasts[r.on];
  const t = Math.min(1, r.clock / r.vaultFor);
  // The take-off point moves with the beast, or it would swim out from under you.
  r.from.x += b.vel.x * dt;
  r.from.z += b.vel.z * dt;
  b.skin(r.fall, r.f, r.s, r.a);
  set(
    r.me,
    lerp(r.from.x, r.fall.x, t),
    lerp(r.from.y, r.fall.y, t) + Math.sin(t * Math.PI) * 2.6,
    lerp(r.from.z, r.fall.z, t),
  );
  r.facing = b.yaw;
  if (t < 1) return;
  r.grip = 0;
  r.arms = Math.max(r.arms, 0.75);
  r.running = 0;
  r.blocked = 0;
  r.tricks = 0;
  r.trick.phase = "rest";
  r.trick.t = b.shape.beat * 0.45;
  if (b.mood !== "aboard") {
    b.go("aboard", 1e9);
    b.depth = 0;
  }
  r.go("back");
  r.say({ type: "aboard" });
}

function next(r: Ride) {
  const b = r.beasts[r.on];
  const list = b.place ? (["buck"] as const) : b.shape.tricks;
  r.trick.kind = list[r.tricks % list.length];
  r.trick.side = r.rng() < 0.5 ? -1 : 1;
  r.trick.phase = "tell";
  r.trick.t = b.shape.tell * (r.gentle ? 1.5 : 1) * (r.tricks === 0 ? 1.2 : 1);
  r.tricks += 1;
  r.say({ type: "tell", trick: r.trick.kind, side: r.trick.side });
}

export function back(r: Ride, hands: Hands, letGo: boolean, dt: number) {
  const b = r.beasts[r.on];
  const { shape } = b;
  const { trick } = r;
  const holding = hands.hold && r.arms > 0;
  r.grip = toward(r.grip, holding ? 1 : 0, dt / BACK.grab);
  const fighting = trick.phase === "act";
  r.arms = clamp(
    r.arms + (r.grip > 0.5 ? -(fighting ? BACK.strain : BACK.tire) : BACK.rest) * dt,
    0,
    1,
  );
  if (!b.place) b.speed += (shape.cruise * 0.95 - b.speed) * ease(1, dt);
  if (!b.place) b.aim = wrap(b.aim + Math.sin(r.time * 0.5) * 0.12 * dt);
  if (r.land.spec.style === "canyon" || r.land.spec.style === "storm") steerHome(r);

  // What it does about you.
  trick.t -= dt;
  if (trick.phase === "rest" && trick.t <= 0) next(r);
  else if (trick.phase === "tell") {
    b.shake(0.8, dt);
    if (trick.t <= 0) {
      trick.phase = "act";
      trick.t = LASTS[trick.kind];
      r.say({ type: "act", trick: trick.kind, side: trick.side });
      if (trick.kind === "arc") b.leap(11.5);
    }
  } else if (trick.phase === "act") {
    const spent = LASTS[trick.kind] - trick.t;
    b.shake(1.4, dt);
    if (trick.kind === "roll") {
      const lean = Math.sin(Math.min(1, spent / LASTS.roll) * Math.PI);
      b.roll += (trick.side * lean * 0.55 - b.roll) * ease(8, dt);
      r.a += trick.side * lean * 1.15 * (1 - r.grip * 0.72) * dt;
    } else if (trick.kind === "wash") {
      b.depth = toward(b.depth, 0.42, dt * 1.1);
    }
    if (trick.kind !== "roll" && trick.kind !== "arc" && spent > BACK.grace && r.grip < 0.5) {
      r.toss(trick.kind === "wash" ? 5 : 9.5);
      settle(r);
      return;
    }
    if (trick.t <= 0 && !(trick.kind === "arc" && b.flying)) {
      trick.phase = "rest";
      trick.t = shape.beat * (1 - 0.07 * b.iron.filter((x) => !x).length) * (0.85 + r.rng() * 0.35);
    }
  }
  if (!(trick.phase === "act" && trick.kind === "wash")) b.depth = toward(b.depth, 0, dt);
  if (!(trick.phase === "act" && trick.kind === "roll")) b.roll += -b.roll * ease(4, dt);

  // Your feet.
  const spike = b.next >= 0 ? shape.spikes[b.next] : null;
  const goal = spike ? spike.s : shape.length * 0.44;
  const rate = r.grip > 0.5 ? BACK.cling : BACK.shuffle;
  // You won't walk off the edge by yourself; it has to shake you off.
  const lean = clamp(hands.steer, -1, 1);
  if (Math.abs(r.a) < 0.86 || lean * r.a < 0) r.a += lean * rate * dt;
  let v = 0;
  if (r.grip < 0.5) {
    v = Math.sign(r.s - goal) * Math.min(BACK.run, Math.abs(r.s - goal) / dt);
    const to = r.s - v * dt;
    const wall = shape.ridges.find(
      (w) =>
        r.a > w.left - 0.06 &&
        r.a < w.right + 0.06 &&
        ((r.s >= w.to && to < w.to) || (r.s > w.from && r.s < w.to)),
    );
    if (wall) {
      v = 0;
      r.blocked += dt;
      // Feel your way round if you're stuck there.
      const left = wall.left > -0.95 ? Math.abs(r.a - wall.left) : 9;
      const right = wall.right < 0.95 ? Math.abs(r.a - wall.right) : 9;
      if (r.blocked > 0.35 && Math.abs(hands.steer) < 0.2)
        r.a += (left < right ? -1 : 1) * 0.5 * dt;
    } else {
      r.s = to;
      r.blocked = 0;
    }
  }
  r.running += (Math.abs(v) / BACK.run - r.running) * ease(10, dt);
  // Things on the back push you to their open side as you pass.
  const beside = shape.ridges.some((w) => r.s > w.from - 0.1 && r.s < w.to + 0.6);
  if (spike && !beside && Math.abs(r.s - goal) < 2.2)
    r.a += clamp(spike.a - r.a, -1, 1) * ease(3.5, dt);
  else if (!shape.ridges.length) r.a += -r.a * ease(0.35, dt);
  if (Math.abs(r.a) > 1.12) {
    r.toss(6);
    settle(r);
    return;
  }
  b.skin(r.me, r.f, r.s, r.a);
  r.facing = yawOf(r.f.fwd.x, r.f.fwd.z);

  if (b.place) {
    // On one of the herd: over to the next when it swings close.
    r.canVault = false;
    const to = hop(r);
    if (to >= 0) {
      r.canVault = true;
      if (letGo) {
        const n = r.beasts[to];
        b.go("swim", 4);
        r.canVault = false;
        land(r, to, n.shape.length * 0.46, r.me.x, r.me.y, r.me.z);
      }
    }
    return;
  }
  if (
    spike &&
    Math.abs(r.s - goal) < 0.12 &&
    Math.abs(r.a - spike.a) < 0.3 &&
    trick.phase !== "act"
  ) {
    r.out = 0;
    r.soft = true;
    r.softFor = 1.7;
    r.stun = 0;
    r.go("heave");
    r.say({ type: "grab", spike: b.next });
  }
}

/** The neighbour nearer the mother, if it's close enough to jump to. */
function hop(r: Ride): number {
  const me = r.beasts[r.on];
  const mine = Math.abs(me.place?.z ?? 0);
  let best = -1;
  let near = 12.6;
  for (let i = 0; i < r.beasts.length; i++) {
    const b = r.beasts[i];
    if (i === r.on) continue;
    const theirs = Math.abs(b.place?.z ?? 0);
    if (theirs >= mine - 2 || (b.place && Math.sign(b.place.z) !== Math.sign(me.place?.z ?? 0)))
      continue;
    b.spine(r.from, b.shape.length * 0.46);
    const d = Math.hypot(r.from.x - r.me.x, r.from.z - r.me.z);
    if (d < near) {
      near = d;
      best = i;
    }
  }
  return best;
}

/** It came down from a leap with you on it. */
export function jolt(r: Ride) {
  if (r.trick.kind !== "arc" || r.trick.phase !== "act") return;
  r.trick.t = 0;
  if (r.grip >= 0.5) return;
  r.toss(7);
  settle(r);
}

/** What a beast does once you're off: carry on with its life. */
function settle(r: Ride) {
  const b = r.beasts[r.on];
  b.go("swim", 3.5);
  if (r.trick.phase !== "rest") r.trick.phase = "rest";
}

function steerHome(r: Ride) {
  const b = r.beasts[r.on];
  // The canyon and the storm choose the way for it.
  b.guide(r.land, 0);
}

export const HAUL = { clench: 0.95, warn: 0.32, soft: 1.75, drain: 0.95, slip: 0.2 };

export function heave(r: Ride, hands: Hands, dt: number) {
  const b = r.beasts[r.on];
  const spike = b.shape.spikes[b.next];
  const stuck = spike.stuck * (r.gentle ? 0.75 : 1);
  if (r.land.spec.style === "canyon" || r.land.spec.style === "storm") steerHome(r);
  b.speed += (b.shape.cruise * 0.85 - b.speed) * ease(1, dt);
  b.roll += -b.roll * ease(4, dt);
  b.depth = toward(b.depth, 0, dt);
  const power = hands.hold ? Math.max(0.62, clamp(hands.pull, 0, 1)) : 0;
  r.stun = Math.max(0, r.stun - dt);
  r.softFor -= dt;
  if (r.softFor <= 0) {
    r.soft = !r.soft;
    r.softFor = r.soft ? HAUL.soft * (0.85 + r.rng() * 0.45) : HAUL.clench;
    if (!r.soft) r.say({ type: "clench" });
  }
  // It tenses a moment before it clenches; you can feel it coming.
  b.shake(r.soft ? (r.softFor < HAUL.warn ? 0.9 : 0.15) : 1.1, dt);
  if (r.stun > 0) {
    r.arms = Math.min(1, r.arms + 0.6 * dt);
  } else if (r.soft) {
    r.out += (power / stuck) * dt;
    r.arms = clamp(r.arms + (power ? 0.05 : 0.6) * dt, 0, 1);
  } else {
    r.out += (power / stuck) * 0.12 * dt;
    r.arms = clamp(r.arms - power * HAUL.drain * dt + (power ? 0 : 0.35 * dt), 0, 1);
    if (r.arms <= 0) {
      r.out = Math.max(0, r.out - HAUL.slip);
      r.stun = 0.75;
      r.arms = 0.45;
      r.say({ type: "slip" });
    }
  }
  r.s = spike.s + 0.55;
  r.a += (spike.a - r.a) * ease(6, dt);
  b.skin(r.me, r.f, r.s, r.a);
  r.facing = yawOf(r.f.fwd.x, r.f.fwd.z);
  if (r.out < 1) return;

  b.iron[b.next] = false;
  b.hurt = 1;
  r.tally.iron += 1;
  const left = b.iron.filter(Boolean).length;
  r.say({ type: "spike", spike: b.shape.spikes.indexOf(spike), left });
  if (left === 0) {
    b.go("free", 1e9);
    for (const o of r.beasts) if (o.place) o.go("free", 1e9);
    r.say({ type: "freed" });
    r.go("glory");
    return;
  }
  // Off you come with the iron in your hands and the board under you.
  const side = r.a >= 0 ? 1 : -1;
  leaveWith(r, side, 9.5, b.shape.id === "tarrow" ? 13 : 6);
  b.puff = 0.92;
  b.go("tell", 0.5);
}

function leaveWith(r: Ride, side: number, up: number, out = 6) {
  const b = r.beasts[r.on];
  const { board } = r;
  b.frame(r.f, r.s);
  copy(board.pos, r.me);
  board.pos.y += 0.6;
  board.yaw = b.yaw;
  board.grounded = false;
  board.air = board.spin = board.lean = board.crouch = 0;
  set(
    board.vel,
    b.vel.x + r.f.right.x * side * out,
    Math.max(0, b.vel.y) + up,
    b.vel.z + r.f.right.z * side * out,
  );
  r.rope.wait = 0.9;
  r.rope.strain = 0;
  r.go("board");
}

/** It's free. It runs, and throws itself at the sky, and you choose when to let go. */
export function glory(r: Ride, letGo: boolean, dt: number) {
  const b = r.beasts[r.on];
  b.aim = b.yaw;
  if (r.land.spec.style === "canyon" || r.land.spec.style === "storm") steerHome(r);
  b.speed += (25 - b.speed) * ease(1.1, dt);
  b.depth = toward(b.depth, 0, dt);
  r.a += -r.a * ease(2, dt);
  r.s = toward(r.s, b.shape.length * 0.3, 2.4 * dt);
  if (r.clock > 2.4 && r.clock - dt <= 2.4) {
    b.leap(15.5);
    r.say({ type: "leap", beast: r.on });
  }
  b.skin(r.me, r.f, r.s, r.a);
  r.facing = b.yaw;
  const up = b.flying && r.clock > 2.45;
  if ((up && letGo) || (r.clock > 3 && !b.flying) || r.clock > 6.5) {
    const quality = up && letGo ? clamp(1 - Math.abs(b.vel.y - 1) / 12, 0, 1) : 0;
    r.tally.style += Math.round(quality * 300);
    r.say({ type: "glory", quality });
    leaveWith(r, 1, 6 + quality * 6);
    r.finish();
  }
}

/** The height of the back under your feet, for the picture. */
export const riseAt = (r: Ride) =>
  along(r.beasts[r.on].shape.rise, r.beasts[r.on].shape.length, r.s);
