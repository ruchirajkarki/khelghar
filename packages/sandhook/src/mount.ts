/** Riding a friend: you call, it comes up under you, and it goes where no board can. */
import { Beast } from "./beast";
import { BEASTS } from "./beasts";
import { WORLD, wayAt } from "./land";
import { clamp, copy, ease, lerp, set, toward, v3, wrap } from "./maths";
import type { Hazard } from "./quests";
import type { Hands, Ride } from "./ride";

export interface Mount {
  /** Hazards dealt with so far. */
  at: number;
  /** Where along x each one is, worked out once. */
  charge: number;
  /** Breath or wind left, 0..1. */
  air: number;
  /** Seconds left of being knocked back. */
  hurt: number;
  lane: number;
  /** 0..1 through a hop between animals. */
  hop: number;
  hopTo: number;
  hits: number;
  /** The way you were leaning, so a new push counts once. */
  pushed: number;
  rise: number;
}

export const start = (): Mount => ({
  at: 0,
  charge: 0,
  air: 1,
  hurt: 0,
  lane: 0,
  hop: 0,
  hopTo: 0,
  hits: 0,
  pushed: 0,
  rise: 0,
});

const from = v3();
const LANE = 8.5;

export function call(r: Ride) {
  const id = r.quest.friend;
  if (!id || r.friend >= 0) return;
  const shape = BEASTS[id];
  const b = new Beast({ ...shape, spikes: [] }, r.rng);
  b.mood = "tame";
  b.depth = 1;
  b.put(r.land, r.me.x + shape.length * 0.3 - 4, r.me.z, r.board.yaw, Math.max(14, r.board.speed));
  r.beasts.push(b);
  r.friend = r.beasts.length - 1;
  r.on = r.friend;
  if (id === "tarrow") {
    for (const z of [-LANE, LANE]) {
      const o = new Beast({ ...shape, spikes: [], length: 17 }, r.rng);
      o.mood = "tame";
      o.place = { x: -1.5, z };
      o.depth = 1;
      o.put(r.land, b.pos.x - 1.5, b.pos.z + z, r.board.yaw, b.speed);
      r.beasts.push(o);
    }
  }
  r.letGo();
  copy(r.from, r.board.pos);
  r.canCall = false;
  r.mount.rise = 0;
  r.go("mount");
  r.say({ type: "call", beast: id });
}

const seat = (r: Ride) => r.beasts[r.on].shape.length * (r.quest.friend === "tarrow" ? 0.46 : 0.27);

/** What is coming, or null when it's clear. */
export const ahead = (r: Ride): Hazard | null => r.quest.hazards?.[r.mount.at] ?? null;

function knocked(r: Ride, h: Hazard) {
  const m = r.mount;
  m.hits += 1;
  m.hurt = 1.5;
  m.charge = 0;
  r.tally.falls += 1;
  r.say({ type: "hit", kind: h.kind });
}

function past(r: Ride, h: Hazard) {
  r.mount.at += 1;
  r.tally.style += 60;
  r.say({ type: "past", kind: h.kind });
}

export function step(r: Ride, hands: Hands, letGo: boolean, dt: number) {
  const m = r.mount;
  const b = r.beasts[r.friend];
  const id = r.quest.friend;
  const way = WORLD / 2 + wayAt("open", b.pos.x);
  m.rise = Math.min(1, m.rise + dt / 1.1);
  m.hurt = Math.max(0, m.hurt - dt);

  // It goes where you lean, and keeps to the way when you don't.
  const home = Math.atan2(WORLD / 2 + wayAt("open", b.pos.x + 60) - b.pos.z, 60);
  const lean = clamp(hands.steer, -1, 1);
  const free = id === "tarrow" ? 0 : lean;
  const charging = id === "grindle" ? 1 - m.charge * 0.45 : 1;
  b.aim = wrap(
    lerp(
      home,
      clamp(b.yaw + free * 0.9 * charging, -0.75, 0.75),
      Math.min(1, Math.abs(free) * 1.6),
    ),
  );
  if (Math.abs(b.pos.z - way) > 70) b.aim = home;
  let fast = id === "kesh" ? 25 : id === "tarrow" ? 23 : 21;
  if (m.hurt > 0) fast *= 0.3;

  if (m.rise >= 1) {
    if (id === "moller") {
      const down = hands.hold && m.air > 0;
      b.depth = toward(b.depth, down ? 0.85 : 0, dt / 0.75);
      m.air = clamp(m.air + (b.depth > 0.4 ? -0.27 : 0.42) * dt, 0, 1);
    } else if (id === "kesh") {
      if (!b.flying) {
        if (letGo && m.charge > 0.15 && m.hurt <= 0) {
          b.leap(8.5 + m.charge * 7.5);
          r.say({ type: "leap", beast: r.friend });
        }
        m.charge = hands.hold ? Math.min(1, m.charge + dt / 0.7) : 0;
      }
      b.depth = toward(b.depth, 0, dt);
    } else if (id === "tarrow") {
      lanes(r, lean, dt);
      b.depth = toward(b.depth, 0, dt);
    } else if (id === "grindle") {
      const push = hands.hold && m.air > 0 && m.hurt <= 0;
      m.charge = toward(m.charge, push ? 1 : 0, dt / (push ? 0.9 : 0.5));
      m.air = clamp(m.air + (push ? -0.24 : 0.4) * dt, 0, 1);
      fast += m.charge * 10;
      b.depth = toward(b.depth, 0, dt);
    }
  } else b.depth = toward(b.depth, 0, dt / 0.9);
  b.speed += (fast - b.speed) * ease(m.hurt > 0 ? 5 : 1.5, dt);
  herd(r, dt);

  // The seat.
  const seatS = seat(r);
  const on = r.beasts[r.on];
  on.skin(r.me, r.f, seatS, 0);
  if (m.rise < 1) {
    const t = m.rise * m.rise * (3 - 2 * m.rise);
    r.from.x += b.vel.x * dt;
    r.from.z += b.vel.z * dt;
    set(
      r.me,
      lerp(r.from.x, r.me.x, t),
      Math.max(lerp(r.from.y, r.me.y, t), r.land.height(r.me.x, r.me.z)),
      lerp(r.from.z, r.me.z, t),
    );
    if (m.rise + dt / 1.1 >= 1) r.say({ type: "mount" });
  }
  if (m.hop > 0) {
    copy(from, r.me);
    r.beasts[m.hopTo].skin(r.me, r.f, r.beasts[m.hopTo].shape.length * 0.46, 0);
    const t = 1 - m.hop;
    set(
      r.me,
      lerp(from.x, r.me.x, t),
      lerp(from.y, r.me.y, t) + Math.sin(t * Math.PI) * 2.2,
      lerp(from.z, r.me.z, t),
    );
    m.hop -= dt / 0.42;
    if (m.hop <= 0) {
      m.hop = 0;
      r.on = m.hopTo;
    }
  }
  r.facing = b.yaw;

  const h = ahead(r);
  if (h) meet(r, h, b, hands);
  const band = r.quest.bands?.[0];
  if (band && b.pos.x - seatS > band.to + 30 && !b.flying) dismount(r);
}

/** One of the herd either side, keeping level. */
function herd(r: Ride, dt: number) {
  const b = r.beasts[r.friend];
  for (const o of r.beasts) {
    if (!o.place || o.mood !== "tame") continue;
    const dx = b.pos.x + o.place.x - o.pos.x;
    const dz = b.pos.z + o.place.z - o.pos.z;
    o.aim = wrap(b.yaw + clamp(dz * 0.1, -0.5, 0.5));
    o.speed += (b.speed + clamp(dx, -6, 6) - o.speed) * ease(4, dt);
    o.depth = toward(o.depth, 0, dt / 0.9);
  }
}

function lanes(r: Ride, lean: number, dt: number) {
  const m = r.mount;
  void dt;
  const way = lean > 0.4 ? 1 : lean < -0.4 ? -1 : 0;
  if (way && way !== m.pushed && m.hop <= 0 && Math.abs(m.lane + way) <= 1) {
    m.lane += way;
    m.hop = 1;
    m.hopTo = m.lane === 0 ? r.friend : r.friend + (m.lane < 0 ? 1 : 2);
    r.say({ type: "hop", power: 0.8 });
  }
  m.pushed = way;
}

function meet(r: Ride, h: Hazard, b: Beast, hands: Hands) {
  const m = r.mount;
  const x = r.me.x;
  switch (h.kind) {
    case "bar":
      if (x < h.x - 1.5) return;
      if (b.depth < 0.5 && m.hurt <= 0) knocked(r, h);
      past(r, h);
      return;
    case "gap": {
      const nose = b.pos.x - 3;
      if (nose < h.x) return;
      if (b.flying) {
        if (b.pos.x - 6 > h.x + h.w) past(r, h);
        return;
      }
      if (nose > h.x + h.w - 1) {
        past(r, h);
        return;
      }
      // It pulls up at the edge, or scrambles back, and you go again.
      knocked(r, h);
      b.put(r.land, h.x - 58, WORLD / 2 + wayAt("open", h.x - 58), 0, 12);
      return;
    }
    case "net":
    case "cable": {
      if (x < h.x) return;
      const lane = m.hop > 0.5 ? m.lane - m.pushed : m.lane;
      const safe = h.kind === "net" ? lane !== h.at : hands.hold || m.hop > 0;
      if (!safe && m.hurt <= 0) knocked(r, h);
      past(r, h);
      return;
    }
    case "gate": {
      if (b.pos.x < h.x - 2) return;
      const z = WORLD / 2 + wayAt("open", h.x) + h.at;
      const soft = Math.abs(b.pos.z - z) < h.w;
      if (!(soft && m.charge > 0.55) && m.hurt <= 0) knocked(r, h);
      for (const p of r.land.posts)
        if (p.kind === "wall" && Math.abs(p.x - h.x) < 4 && Math.abs(p.z - b.pos.z) < 9)
          p.gone = true;
      past(r, h);
      return;
    }
  }
}

function dismount(r: Ride) {
  const b = r.beasts[r.on];
  const { board } = r;
  copy(board.pos, r.me);
  board.yaw = b.yaw;
  board.grounded = false;
  board.air = board.spin = board.lean = board.crouch = 0;
  set(board.vel, b.vel.x + 3, 9, b.vel.z);
  for (const o of r.beasts) if (o.mood === "tame") o.go("free", 1e9);
  r.go("board");
  r.say({ type: "dismount" });
}
