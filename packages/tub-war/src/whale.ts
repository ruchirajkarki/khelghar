/**
 * The Leviathan: a clockwork whale the size of the bay. It circles under the
 * water with only its key showing, comes up to slap its tail, and opens its
 * mouth to swallow the sea. Guns only tickle it. A bath bomb washed down its
 * throat stops the clockwork, and then everything counts.
 */
import type { Battle, Ship } from "./battle";
import { clamp, smooth } from "./random";

export type Mood = "circle" | "rise" | "slam" | "gape" | "gulp" | "stun" | "dive" | "dead";

export interface Whale {
  ship: Ship;
  mood: Mood;
  t: number;
  /** Can be shot at. */
  open: boolean;
  /** How far the mouth is open and the tail is up, 0 to 1. */
  jaw: number;
  tail: number;
  /** Where it circles, and which way it turns. */
  round: number;
  depth: number;
  heading: number;
  bombs: number;
  next: "slam" | "gape";
  /** Bombs swallowed at the last look, for the picture. */
  slams: number;
}

export function newWhale(ship: Ship): Whale {
  return {
    ship,
    mood: "circle",
    t: 0,
    open: false,
    jaw: 0,
    tail: 0,
    round: -Math.PI / 2,
    depth: -2.4,
    heading: ship.body.heading,
    bombs: 0,
    next: "slam",
    slams: 0,
  };
}

export const WHALE = {
  /** Where the mouth and the tail are, from the middle, along the body. */
  mouth: 4.4,
  tail: -5.6,
  swallow: 1.75,
  bomb: 0.37,
  stun: 7,
};

function fleet(b: Battle): { x: number; z: number } {
  let x = 0;
  let z = 0;
  let n = 0;
  for (const s of b.ships)
    if (s.side === "tin" && !s.body.sunk && !s.gone) {
      x += s.body.x;
      z += s.body.z;
      n++;
    }
  return n ? { x: x / n, z: z / n } : { x: 0, z: 8 };
}

export function stepWhale(b: Battle, w: Whale, dt: number) {
  const { ship } = w;
  const body = ship.body;
  w.t += dt;
  if (body.sunk) {
    if (w.mood !== "dead") {
      w.mood = "dead";
      w.t = 0;
      w.open = false;
      b.tell("whale", body.x, 0, body.z, 1, "dead");
    }
    w.jaw += (0.7 - w.jaw) * dt;
    w.tail *= 1 - dt;
    return;
  }
  const angry = clamp(body.flood * 1.2, 0, 1);
  const to = fleet(b);
  const go = (mood: Mood) => {
    w.mood = mood;
    w.t = 0;
    b.tell("whale", body.x, 0, body.z, 1, mood);
  };
  let depth = -2.5;
  let wantJaw = 0;
  let wantTail = 0;
  let speed = 0;
  let face = w.heading;
  const cx = 0;
  const cz = -7;
  if (w.mood === "circle") {
    w.round += dt * (0.34 + angry * 0.12);
    const x = cx + Math.cos(w.round) * 5.2;
    const z = cz + Math.sin(w.round) * 5;
    face = Math.atan2(x - body.x, z - body.z);
    speed = Math.min(4, Math.hypot(x - body.x, z - body.z) * 1.2);
    depth = -1.75;
    if (w.t > 4.6 - angry) go("rise");
  } else if (w.mood === "rise") {
    // Turns to face you (or away, to use its tail) while bubbles come up.
    face = Math.atan2(to.x - body.x, to.z - body.z) + (w.next === "slam" ? Math.PI * 0.72 : 0);
    depth = -2 + smooth(0.8, 2.4, w.t) * 2;
    if (w.next === "gape" && Math.hypot(to.x - body.x, to.z - body.z) > 9.5) speed = 2.6;
    if (w.next === "gape" && w.t > 1.9 && w.t - dt <= 1.9) spout(b, w);
    if (w.t > 2.6) {
      w.next === "slam" ? go("slam") : go("gape");
      w.next = w.next === "slam" ? "gape" : "slam";
    }
  } else if (w.mood === "slam") {
    depth = 0;
    wantTail = w.t < 1.7 ? 1 : 0;
    if (w.t > 1.7 && w.t - dt <= 1.7) {
      const x = body.x + Math.sin(w.heading) * WHALE.tail;
      const z = body.z + Math.cos(w.heading) * WHALE.tail;
      b.tell("slam", x, 0, z, 1.6, "whale");
      w.slams++;
    }
    if (w.t > 1.7 && w.t < 2.15) {
      const x = body.x + Math.sin(w.heading) * WHALE.tail;
      const z = body.z + Math.cos(w.heading) * WHALE.tail;
      b.water.press(x, z, 3.2, 2.9);
      const l = Math.hypot(to.x - x, to.z - z) + 0.01;
      b.water.push(x, z, ((to.x - x) / l) * 9, ((to.z - z) / l) * 9, 3, 0.05);
    }
    if (w.t > 3.4) go("dive");
  } else if (w.mood === "gape") {
    depth = -0.15;
    face = Math.atan2(to.x - body.x, to.z - body.z);
    wantJaw = smooth(0.3, 1.2, w.t);
    if (w.t > 1) {
      const fx = Math.sin(w.heading);
      const fz = Math.cos(w.heading);
      const mx = body.x + fx * WHALE.mouth;
      const mz = body.z + fz * WHALE.mouth;
      // Everything in front is drawn in.
      for (let d = 1.4; d < 9; d += 2.4)
        b.water.push(
          mx + fx * d,
          mz + fz * d,
          -fx * (4.4 - d * 0.32),
          -fz * (4.4 - d * 0.32),
          2.4,
          0.05,
        );
      b.water.pour(mx, mz, 1.4, -1.9 * dt);
      b.water.pour(body.x - fx * 4, body.z - fz * 4, 1.8, 1.9 * dt);
      for (const s of b.ships) {
        if (s === ship || s.gone || s.body.sunk || s.home) continue;
        const dx = s.body.x - mx;
        const dz = s.body.z - mz;
        const ahead = dx * fx + dz * fz;
        const off = Math.abs(dx * fz - dz * fx);
        if (s.kind === "bomb" && ahead > -1 && ahead < 9 && off < 1.2 + ahead * 0.55) {
          // Bombs are light: the current has them.
          const l = Math.hypot(dx, dz) + 0.01;
          const k = dt * 3.2 * (1 - ahead / 12);
          s.body.vx -= (dx / l) * k;
          s.body.vz -= (dz / l) * k;
        }
        if (ahead < -1.2 || ahead > WHALE.swallow || off > 1.6) continue;
        if (s.kind === "bomb") {
          s.gone = true;
          w.bombs++;
          b.did("bomb-sink");
          b.tell("boom", mx, 0.4, mz, 1, "whale");
          b.hurt(ship, WHALE.bomb, "bomb");
          go("stun");
          return;
        }
        if (s.side === "tin") {
          // Chewed, then spat out.
          b.hurt(s, 0.3, "whale");
          s.body.kick(fx * 5.5, 2.5, fz * 5.5, 0, 0.3, 0);
          b.tell("whale", mx, 0.3, mz, 1, "spit");
          go("gulp");
          return;
        }
      }
    }
    if (w.t > 7.5) go("dive");
  } else if (w.mood === "gulp") {
    depth = -0.2;
    wantJaw = w.t < 0.3 ? 1 : 0;
    if (w.t > 1.6) go("dive");
  } else if (w.mood === "stun") {
    depth = 0.25;
    wantJaw = 0.35 + 0.25 * Math.sin(w.t * 9) * Math.exp(-w.t * 0.6);
    if (w.t > WHALE.stun) go("dive");
  } else if (w.mood === "dive") {
    face = w.heading + 0.5;
    speed = 1.6;
    if (w.t > 2) {
      w.round = Math.atan2(body.z - cz, body.x - cx);
      go("circle");
    }
  }
  w.open = w.mood === "slam" || w.mood === "gape" || w.mood === "stun" || w.mood === "gulp";
  w.jaw += clamp(wantJaw - w.jaw, -dt * 5, dt * 1.6);
  w.tail += clamp(wantTail - w.tail, -dt * 7, dt * 0.9);
  let turn = face - w.heading;
  turn -= Math.PI * 2 * Math.round(turn / (Math.PI * 2));
  w.heading += clamp(turn, -dt * 0.95, dt * 0.95);
  const s = { eta: 0, rise: 0, sx: 0, sz: 0, u: 0, w: 0, depth: 0 };
  b.water.sample(body.x, body.z, s);
  w.depth += (depth - w.depth) * Math.min(1, dt * 2.4);
  const ox = body.x;
  const oz = body.z;
  body.x = clamp(body.x + Math.sin(w.heading) * speed * dt, -6, 6);
  body.z = clamp(body.z + Math.cos(w.heading) * speed * dt, -13, 3);
  const y = w.depth + s.eta * 0.6 * smooth(-2, 0, w.depth) - 0.3;
  const vy = (y - body.y) / dt;
  body.vx = (body.x - ox) / dt;
  body.vz = (body.z - oz) / dt;
  body.vy = clamp(vy, -4, 4);
  body.y += body.vy * dt;
  // Shoulder the water up as it breaks the surface.
  if (Math.abs(body.vy) > 0.3) {
    const k = clamp(body.vy, -2, 2) * dt * 5 * smooth(-3, -0.4, w.depth);
    b.water.pour(body.x + Math.sin(w.heading) * 2, body.z + Math.cos(w.heading) * 2, 2, k);
    b.water.pour(body.x - Math.sin(w.heading) * 2, body.z - Math.cos(w.heading) * 2, 2, k);
  }
  const roll = w.mood === "stun" ? 0.24 * Math.sin(w.t * 1.7) : -turn * 0.12;
  const pitch =
    w.mood === "rise" ? -0.12 * Math.sin(w.t * 1.2) : w.mood === "slam" ? -0.1 * w.tail : 0;
  pose(ship, w.heading, pitch, roll);
}

/** Clears its throat: the bath bombs it swallowed come out of the blowhole and land in front of it. */
function spout(b: Battle, w: Whale) {
  const { body } = w.ship;
  const fx = Math.sin(w.heading);
  const fz = Math.cos(w.heading);
  const old = b.ships.filter((s) => s.kind === "bomb" && !s.gone);
  for (const s of old.slice(0, Math.max(0, old.length - 2))) s.gone = true;
  for (let i = -1; i <= 1; i++) {
    const s = b.add(
      { kind: "bomb", x: body.x + fx * 2.4, z: body.z + fz * 2.4, side: "none" },
      2.6,
    );
    // Up in an arc, to come down a few lengths ahead of the mouth.
    const far = 6.6 + (i === 0 ? 1.4 : 0);
    s.body.vy = 7;
    s.body.vx = (fx * far + fz * i * 2.3) / 1.9;
    s.body.vz = (fz * far - fx * i * 2.3) / 1.9;
  }
  b.tell("whale", body.x + fx * 2.4, 1.4, body.z + fz * 2.4, 1, "spout");
}

function pose(ship: Ship, heading: number, pitch: number, roll: number) {
  const b = ship.body;
  const [cy, sy] = [Math.cos(heading / 2), Math.sin(heading / 2)];
  const [cx, sx] = [Math.cos(pitch / 2), Math.sin(pitch / 2)];
  const [cz, sz] = [Math.cos(roll / 2), Math.sin(roll / 2)];
  // yaw * pitch * roll
  const ax = cy * sx;
  const ay = sy * cx;
  const az = -sy * sx;
  const aw = cy * cx;
  b.qx = ax * cz + ay * sz;
  b.qy = ay * cz - ax * sz;
  b.qz = az * cz + aw * sz;
  b.qw = aw * cz - az * sz;
  b.wx = b.wy = b.wz = 0;
  b.turn();
}
