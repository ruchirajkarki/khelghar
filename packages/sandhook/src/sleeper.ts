/**
 * The last beast is the ground. Five irons as tall as towers stand in its back.
 * You hook each one, a friend takes the strain, and between you it comes out.
 * Then it wakes, and you ride the wave it makes.
 */
import { Beast } from "./beast";
import { BEASTS, ORDER } from "./beasts";
import { WORLD, wayAt } from "./land";
import { clamp, copy, ease, set, smooth, toward, type V3, v3, wrap, yawOf } from "./maths";
import type { Hands, Ride } from "./ride";

export const IRONS = [
  { x: 270, z: 26 },
  { x: 540, z: -30 },
  { x: 820, z: 22 },
  { x: 1100, z: -24 },
  { x: 1390, z: 0 },
];

export const TOW = {
  /** Metres of rope between friend and iron. */
  rope: 30,
  /** Seconds of good hauling for each iron. */
  stuck: 6.4,
  soft: 2.5,
  clench: 1.15,
  /** How far off the iron's lean you can be, radians. */
  give: 0.42,
  /** How far the last ride is. */
  ride: 1500,
};

export interface Great {
  /** Irons already out. */
  n: number;
  irons: {
    at: V3;
    out: boolean /** Radians it has been hauled over. */;
    tilt: number;
    yaw: number;
  }[];
  /** Hauling now. */
  towing: boolean;
  /** Where the friend stands round the iron, and where the iron wants to go. */
  round: number;
  want: number;
  soft: boolean;
  softFor: number;
  arms: number;
  stun: number;
  /** After the last: seconds of held breath, then the ride. */
  hush: number;
  waking: boolean;
  wakeX: number;
  /** The front of the wave behind you. */
  waveX: number;
  boltIn: number;
}

export function begin(r: Ride): Great {
  r.land.swell = { height: 3, nx: 6, nz: 1, period: 11 };
  return {
    n: 0,
    irons: IRONS.map((i) => {
      const z = WORLD / 2 + wayAt("open", i.x) + i.z;
      return { at: v3(i.x, r.land.height(i.x, z), z), out: false, tilt: 0.16, yaw: r.rng() * 6 };
    }),
    towing: false,
    round: 0,
    want: 0,
    soft: true,
    softFor: TOW.soft,
    arms: 1,
    stun: 0,
    hush: 0,
    waking: false,
    wakeX: 0,
    waveX: 0,
    boltIn: 5,
  };
}

/** The irons a hook would hold on now: only the next one gives. */
export function open(r: Ride): number[] {
  const g = r.great;
  return g && g.n < g.irons.length && !g.towing ? [g.n] : [];
}

export function ring(r: Ride, o: V3, i: number): V3 {
  const g = r.great;
  if (!g) return o;
  const iron = g.irons[i];
  const h = 9;
  return set(
    o,
    iron.at.x + Math.cos(iron.yaw) * Math.sin(iron.tilt) * h,
    r.land.height(iron.at.x, iron.at.z) + Math.cos(iron.tilt) * h,
    iron.at.z + Math.sin(iron.yaw) * Math.sin(iron.tilt) * h,
  );
}

function takeStrain(r: Ride, g: Great) {
  const iron = g.irons[g.n];
  const id = ORDER[g.n];
  const b = new Beast({ ...BEASTS[id], spikes: [] }, r.rng);
  b.mood = "tame";
  b.depth = 1;
  g.round = yawOf(r.board.pos.x - iron.at.x, r.board.pos.z - iron.at.z);
  g.want = wrap(g.round + (r.rng() < 0.5 ? -1 : 1) * 0.5);
  b.put(
    r.land,
    iron.at.x + Math.cos(g.round) * (TOW.rope - 6),
    iron.at.z + Math.sin(g.round) * (TOW.rope - 6),
    g.round,
    4,
  );
  r.beasts.length = 0;
  r.beasts.push(b);
  r.on = 0;
  r.friend = 0;
  g.towing = true;
  g.soft = true;
  g.softFor = TOW.soft * 1.3;
  g.arms = 1;
  g.stun = 0;
  copy(r.from, r.board.pos);
  r.out = 0;
  r.letGo(0);
  r.go("mount");
  r.say({ type: "call", beast: id });
}

/** Hauling with a friend. */
export function tow(r: Ride, hands: Hands, dt: number) {
  const g = r.great;
  if (!g) return;
  const iron = g.irons[g.n];
  const b = r.beasts[0];
  const up = Math.min(1, r.clock / 1.1);
  b.depth = toward(b.depth, 0, dt / 0.9);
  // The iron leans one way and then another as it loosens.
  g.want = wrap(g.want + Math.sin(r.time * 0.45 + g.n * 1.7) * (0.16 + g.n * 0.035) * dt);
  g.round = wrap(g.round + clamp(hands.steer, -1, 1) * 0.62 * dt);
  const off = wrap(g.want - g.round);
  const good = 1 - smooth(TOW.give, TOW.give * 2.2, Math.abs(off));
  const power = hands.hold && up >= 1 ? Math.max(0.62, clamp(hands.pull, 0, 1)) : 0;
  g.stun = Math.max(0, g.stun - dt);
  g.softFor -= dt;
  if (g.softFor <= 0) {
    g.soft = !g.soft;
    g.softFor = g.soft ? TOW.soft * (0.85 + r.rng() * 0.4) : TOW.clench;
    if (!g.soft) r.say({ type: "clench" });
  }
  r.soft = g.soft;
  r.softFor = g.softFor;
  if (g.stun > 0) g.arms = Math.min(1, g.arms + 0.5 * dt);
  else if (g.soft) {
    r.out += ((power * good) / (TOW.stuck * (r.gentle ? 0.75 : 1))) * dt;
    g.arms = clamp(g.arms + (power ? 0.05 : 0.6) * dt, 0, 1);
  } else {
    g.arms = clamp(g.arms - power * 0.8 * dt + (power ? 0 : 0.35 * dt), 0, 1);
    if (g.arms <= 0) {
      g.stun = 0.9;
      g.arms = 0.45;
      r.out = Math.max(0, r.out - 0.16);
      r.say({ type: "slip" });
    }
  }
  r.arms = g.arms;
  iron.yaw = g.round;
  iron.tilt = 0.16 + r.out * 0.75;
  // The friend leans into the rope, gaining and losing ground.
  const reach = TOW.rope - 5 + r.out * 9 + (power * good ? 1.4 : 0) - (g.soft ? 0 : 2.2 * power);
  const tx = iron.at.x + Math.cos(g.round) * (reach + b.shape.length * 0.42);
  const tz = iron.at.z + Math.sin(g.round) * (reach + b.shape.length * 0.42);
  b.yaw = b.aim = g.round;
  const k = ease(5, dt);
  b.pos.x += (tx - b.pos.x) * k;
  b.pos.z += (tz - b.pos.z) * k;
  b.speed = 0;
  // Anchored: lay the body straight back towards the iron.
  b.settle(r.land, g.round);
  b.shake(power * (g.soft ? 0.5 : 1.3), dt);
  b.skin(r.me, r.f, b.shape.length * 0.27, 0);
  if (up < 1) {
    const t = up * up * (3 - 2 * up);
    set(
      r.me,
      r.from.x + (r.me.x - r.from.x) * t,
      Math.max(r.from.y + (r.me.y - r.from.y) * t, r.land.height(r.me.x, r.me.z)),
      r.from.z + (r.me.z - r.from.z) * t,
    );
  }
  r.facing = g.round;
  if (r.out < 1) return;

  iron.out = true;
  iron.tilt = 1.45;
  g.n += 1;
  g.towing = false;
  r.tally.iron += 1;
  r.say({ type: "great", n: g.n });
  r.say({ type: "quake" });
  const { board } = r;
  copy(board.pos, r.me);
  const next = g.irons[g.n];
  const yaw = next ? yawOf(next.at.x - board.pos.x, next.at.z - board.pos.z) : 0;
  board.yaw = yaw;
  board.grounded = false;
  board.air = board.spin = board.lean = board.crouch = 0;
  set(board.vel, Math.cos(yaw) * 19, 10, Math.sin(yaw) * 19);
  board.boost = 1;
  r.rope.wait = 0.5;
  b.mood = "free";
  r.friend = -1;
  if (r.land.swell) r.land.swell.height = 3 + g.n * 0.55;
  if (!next) g.hush = 1e-3;
  r.go("board");
}

export function step(r: Ride, dt: number) {
  const g = r.great;
  const swell = r.land.swell;
  if (!g || !swell) return;
  if (r.mode === "board" && r.hooked?.kind === "iron" && r.rope.held) takeStrain(r, g);
  if (g.hush > 0 && !g.waking) {
    // It holds its breath.
    g.hush += dt;
    swell.height = toward(swell.height, 0.4, dt * 1.4);
    if (g.hush > 4.2 && r.mode === "board") {
      g.waking = true;
      g.wakeX = r.me.x;
      g.waveX = r.me.x - 75;
      r.board.yaw = 0;
      r.board.boost = 1;
      r.beasts.length = 0;
      r.say({ type: "wake" });
    }
    return;
  }
  if (g.waking) {
    swell.height = toward(swell.height, 8.5, dt * 1.5);
    const gone = r.me.x - g.wakeX;
    // The whole back tips, and the sand goes with you.
    if (r.mode === "board" && r.after < 0) r.board.tug(6.2, 0, -(r.me.z - WORLD / 2) * 0.012);
    const fast = 19 + Math.min(9, gone / 130);
    g.waveX = Math.max(g.waveX + fast * dt, r.me.x - 120);
    if (r.after < 0 && r.mode === "board" && r.me.x < g.waveX) {
      r.fallOff("wave");
      g.waveX -= 60;
    }
    if (gone > TOW.ride && r.after < 0) {
      r.board.hop(2.6);
      r.finish();
    }
  }
  // Sand blown out of its skin.
  if (g.hush > 0 && !g.waking) return;
  g.boltIn -= dt;
  if (g.boltIn <= 0 && r.mode === "board" && r.after < 0) {
    g.boltIn = (g.waking ? 1.7 : 3.6 - g.n * 0.3) + r.rng() * 1.6;
    const lead = 1.35;
    const at = v3(
      r.me.x + r.board.vel.x * lead + (r.rng() - 0.5) * 18,
      0,
      r.me.z + r.board.vel.z * lead + (r.rng() - 0.5) * 18,
    );
    at.y = r.land.height(at.x, at.z);
    r.bolts.push({ at, wait: lead });
    r.say({ type: "mark", at });
  }
}
