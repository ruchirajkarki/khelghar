/**
 * The eight hearts between you and morning. Each has its own body and its own
 * way of fighting, told by how it moves before it strikes: nothing here hits
 * without winding up first.
 */

import type { Plan, SlotId } from "./body";
import type { Act, Fight, Fighter } from "./fight";
import { clamp, copy, ease, euler, flat, set, turnTo, type V3, v3, wrap } from "./math";
import { PIECES, type PieceId } from "./pieces";
import { Pilot, SKILLS } from "./pilot";

export type FoeId =
  "rattle" | "clatter" | "bullbar" | "pop" | "maestro" | "magpie" | "cinder" | "king";

export interface Brain {
  /** Seconds until it may attack again. */
  wait: number;
  mode: string;
  t: number;
  n: number;
  side: number;
  /** Uid of the toaster with the heart in it. */
  lit?: number;
  units?: Unit[];
  pilot?: Pilot;
  /** Times it has pulled itself back together. */
  mended: number;
  /** Called when its heart gives out: it may have one more thing to say. */
  end?: (f: Fighter, g: Fight) => void;
  finale?: number;
}

export interface Unit {
  uid: number;
  p: V3;
  v: V3;
  yaw: number;
  /** Where it's trying to be. */
  to: V3;
  hop: number;
  bite: number;
  tumble: number;
}

export interface Foe {
  name: string;
  /** What it is, in a few words, for the yard map. */
  what: string;
  plan: Plan;
  heart: number;
  poise: number;
  /** How much more its own parts stand than the same junk on you. */
  tough: number;
  /** How hard it hits, against the numbers in its moves. */
  might: number;
  body: [SlotId, PieceId][];
  brain: () => Brain;
  think: (f: Fighter, g: Fight, b: Brain, dt: number) => void;
}

const brain =
  (more: Partial<Brain> = {}) =>
  (): Brain => ({ wait: 1.6, mode: "", t: 0, n: 0, side: 1, mended: 0, ...more });

// ---- Getting about ---------------------------------------------------------

function steer(f: Fighter, x: number, z: number, speed: number, dt: number) {
  const l = Math.hypot(x, z);
  const e = ease(9 / (1 + f.d.mass / 130), dt);
  f.v.x += ((l > 0.01 ? (x / l) * speed : 0) - f.v.x) * e;
  f.v.z += ((l > 0.01 ? (z / l) * speed : 0) - f.v.z) * e;
}
function face(f: Fighter, x: number, z: number, rate: number, dt: number) {
  f.yaw = turnTo(f.yaw, Math.atan2(x, z), rate * dt);
}
/** Close in to a distance, then circle. */
function stalk(f: Fighter, g: Fight, b: Brain, want: number, speed: number, dt: number) {
  const o = g.other(f);
  const dx = o.p.x - f.p.x;
  const dz = o.p.z - f.p.z;
  const d = Math.hypot(dx, dz) || 1;
  const gap = d - f.d.radius - o.d.radius;
  const k = clamp((gap - want) * 0.8, -0.6, 1);
  const s = b.side * (Math.abs(k) < 0.6 ? 0.55 : 0.15);
  steer(
    f,
    (dx / d) * k - (dz / d) * s,
    (dz / d) * k + (dx / d) * s,
    speed * Math.min(1, Math.abs(k) + 0.45),
    dt,
  );
  face(f, dx, dz, 5 / (1 + f.d.mass / 200), dt);
  return gap;
}

/** With hardly anything left on, it runs, and pulls itself together again. */
function desperate(f: Fighter, g: Fight, b: Brain, dt: number, most: number, few = 1): boolean {
  if (f.parts.length > few && b.mode !== "mend") return false;
  const o = g.other(f);
  const dx = f.p.x - o.p.x;
  const dz = f.p.z - o.p.z;
  const d = Math.hypot(dx, dz) || 1;
  if (b.mode !== "mend") {
    b.mode = "mend";
    b.t = 0;
    b.mended++;
  }
  b.t += dt;
  f.pulling = false;
  // Away from you, round the edge, not into a corner.
  const edge = Math.hypot(f.p.x / g.place.hx, f.p.z / g.place.hz);
  const inX = -f.p.x * Math.max(0, edge - 0.6) * 0.5;
  const inZ = -f.p.z * Math.max(0, edge - 0.6) * 0.5;
  const speed = f.parts.length === 0 ? 5.6 : 3.6;
  const canMend = b.mended <= most;
  if (canMend && b.t > 1.7 && d > 2.2) {
    f.pulling = true;
    steer(f, dx / d, dz / d, 1.6, dt);
  } else if (f.parts.length === 0 && (b.t % 2.6 > 1.7 || b.t > 12)) {
    // Out of breath.
    steer(f, 0, 0, 0, dt);
  } else
    steer(
      f,
      dx / d + (dz / d) * b.side * 0.7 + inX,
      dz / d - (dx / d) * b.side * 0.7 + inZ,
      speed,
      dt,
    );
  face(f, f.v.x, f.v.z, 8, dt);
  const enough = f.parts.length >= few + 4 || (b.t > 6 && f.parts.length > few);
  if (enough) {
    b.mode = "";
    b.wait = 0.8;
    f.pulling = false;
    return false;
  }
  if (!canMend && f.parts.length > 0) {
    b.mode = "";
    return false;
  }
  return true;
}

const armOf = (f: Fighter, a: 0 | 1) => f.parts.find((p) => p.slot === (a ? "armL" : "armR"));
/** An arm that has something on the end, if there is one. */
const swinger = (f: Fighter, prefer: 0 | 1): 0 | 1 =>
  armOf(f, prefer) ? prefer : armOf(f, prefer ? 0 : 1) ? (prefer ? 0 : 1) : prefer;
const reachOf = (f: Fighter, a: 0 | 1) => f.d.upper[a] + f.d.fore[a] + f.d.radius * 0.4;
const force = (f: Fighter, a: 0 | 1) => (armOf(f, a) ? 1 : 0.45);

// ---- Rattle: a stray that barely holds together ------------------------------

const rattle: Foe = {
  name: "Rattle",
  what: "A stray, held together with hope",
  plan: "biped",
  heart: 90,
  poise: 34,
  tough: 4,
  might: 1.7,
  body: [
    ["chest", "drum"],
    ["legR", "stool"],
    ["legL", "plank"],
    ["armR", "pan"],
    ["armL", "binlid"],
    ["head", "bucket"],
  ],
  brain: brain({ wait: 2.2 }),
  think(f, g, b, dt) {
    if (desperate(f, g, b, dt, 1)) return;
    const gap = stalk(f, g, b, 1.1, f.d.speed * 0.55, dt);
    b.wait -= dt;
    if (b.wait > 0 || gap > 1.9) return;
    b.n++;
    b.side *= -1;
    const arm = swinger(f, 0);
    if (b.n % 3 === 0) {
      // A big one that nearly topples it.
      g.start(
        f,
        {
          id: "flop",
          pose: "slam",
          wind: 0.75,
          hit: 0.13,
          rest: 1.05,
          range: reachOf(f, arm),
          arc: 0.75,
          dmg: 15,
          knock: 1.3,
          lunge: 4,
          track: 2,
        },
        2,
      );
      b.wait = 2.3 * g.mods.pause;
    } else {
      g.start(
        f,
        {
          id: "swat",
          pose: "hook",
          wind: 0.5,
          hit: 0.14,
          rest: 0.5,
          range: reachOf(f, arm),
          arc: 0.95,
          dmg: 9 * force(f, arm),
          knock: 0.7,
          lunge: 3,
          track: 3,
        },
        arm,
      );
      b.wait = 1.7 * g.mods.pause;
    }
  },
};

// ---- Clatter: a nest of trolleys that moves like a snake ----------------------

const clatter: Foe = {
  name: "Clatter",
  what: "A nest of shopping trolleys",
  plan: "chain",
  heart: 260,
  poise: 75,
  tough: 3.2,
  might: 3.0,
  body: [
    ["chest", "trolley"],
    ["seg1", "trolley"],
    ["seg2", "trolley"],
    ["seg3", "trolley"],
    ["seg4", "trolley"],
    ["seg5", "trolley"],
    ["head", "headlamp"],
  ],
  brain: brain(),
  think(f, g, b, dt) {
    if (desperate(f, g, b, dt, 1)) return;
    const o = g.other(f);
    const dx = o.p.x - f.p.x;
    const dz = o.p.z - f.p.z;
    const d = Math.hypot(dx, dz) || 1;
    b.t += dt;
    b.wait -= dt;
    // It never stops: round and round, drawing the ring in.
    const want = b.mode === "coil" ? Math.max(2.1, 5 - b.t * 1.1) : 5;
    const k = clamp((d - want) * 0.5, -1, 1);
    const speed = b.mode === "coil" ? 7.2 : 5.2;
    const wave = Math.sin(g.time * 3.2) * 0.35;
    steer(
      f,
      (dx / d) * k - (dz / d) * (b.side + wave),
      (dz / d) * k + (dx / d) * (b.side + wave),
      speed,
      dt,
    );
    face(f, f.v.x, f.v.z, 5, dt);
    if (b.mode === "coil" && b.t < 3.2) return;
    if (b.wait > 0) return;
    b.n++;
    if (b.mode === "coil" || (d < 4.6 && b.n % 3 !== 0)) {
      b.mode = "";
      // Rears right up, then the whole front comes down.
      g.start(
        f,
        {
          id: "strike",
          pose: "raise",
          wind: 0.72,
          hit: 0.2,
          rest: 0.75,
          range: 3.3,
          arc: 0.6,
          dmg: 15,
          knock: 1.2,
          lunge: 13,
          track: 5,
        },
        2,
      );
      b.wait = 2 * g.mods.pause;
    } else if (b.n % 3 === 0) {
      b.mode = "coil";
      b.t = 0;
      b.side *= -1;
      b.wait = 3.2;
      g.say("roar", f.p, 0.7, f.idx);
    } else {
      g.start(
        f,
        {
          id: "rush",
          pose: "charge",
          wind: 0.7,
          hit: 0.85,
          rest: 0.6,
          range: 1.2,
          arc: 0,
          dmg: 17,
          knock: 1.7,
          lunge: 14,
          track: 5,
          armour: true,
        },
        2,
      );
      b.wait = 2.3 * g.mods.pause;
    }
  },
};

// ---- Bullbar: half a car on four legs ----------------------------------------

const bullbar: Foe = {
  name: "Bullbar",
  what: "Half a car, all temper",
  plan: "quad",
  heart: 270,
  poise: 125,
  tough: 3,
  might: 1.9,
  body: [
    ["chest", "carfront"],
    ["legR", "girder"],
    ["legL", "girder"],
    ["hindR", "shock"],
    ["hindL", "shock"],
    ["shR", "horn"],
    ["shL", "horn"],
  ],
  brain: brain({ wait: 1.4 }),
  think(f, g, b, dt) {
    if (desperate(f, g, b, dt, 1)) return;
    const o = g.other(f);
    const dx = o.p.x - f.p.x;
    const dz = o.p.z - f.p.z;
    const d = Math.hypot(dx, dz) || 1;
    const off = Math.abs(wrap(Math.atan2(dx, dz) - f.yaw));
    const gap = d - f.d.radius - o.d.radius;
    b.wait -= dt;
    // Too heavy to turn quickly: get round the back.
    face(f, dx, dz, 1.75, dt);
    if (off < 1) steer(f, dx, dz, gap > 5 ? 3 : gap < 2 ? -1.4 : 1, dt);
    else steer(f, Math.sin(f.yaw), Math.cos(f.yaw), 1.6, dt);
    if (b.wait > 0) return;
    if (off > 2 && gap < 1.8) {
      g.start(
        f,
        {
          id: "buck",
          pose: "stomp",
          wind: 0.55,
          hit: 0.12,
          rest: 0.6,
          range: 0,
          arc: 0,
          dmg: 0,
          knock: 0,
          ring: { max: 4.2, v: 11, dmg: 13 },
          armour: true,
        },
        2,
      );
      b.wait = 1.7 * g.mods.pause;
    } else if (gap < 1.6 && off < 0.7) {
      g.start(
        f,
        {
          id: "toss",
          pose: "poke",
          wind: 0.5,
          hit: 0.14,
          rest: 0.6,
          range: 2.6,
          arc: 0.7,
          dmg: 16,
          knock: 1.9,
          lunge: 4,
          track: 1.5,
          sharp: true,
        },
        0,
      );
      b.wait = 1.5 * g.mods.pause;
    } else if (off < 0.5 && gap > 1.6) {
      g.say("roar", f.p, 1, f.idx);
      g.start(
        f,
        {
          id: "charge",
          pose: "charge",
          wind: 0.95,
          hit: 1.5,
          rest: 0.8,
          range: 1.5,
          arc: 0,
          dmg: 24,
          knock: 2.4,
          lunge: 14.5,
          track: 2.3,
          armour: true,
        },
        2,
      );
      b.wait = 1.5 * g.mods.pause;
    }
  },
};

// ---- Pop: a swarm of toasters ------------------------------------------------

const POPS = 11;
const pop: Foe = {
  name: "Pop",
  what: "Eleven toasters with one idea",
  plan: "swarm",
  heart: 560,
  poise: 999,
  tough: 3.8,
  might: 3.8,
  body: Array.from({ length: POPS }, (_, i): [SlotId, PieceId] => [`unit${i}`, "toaster"]),
  brain: brain({ mode: "ring" }),
  think(f, g, b, dt) {
    swarm(f, g, b, dt);
  },
};

function swarm(f: Fighter, g: Fight, b: Brain, dt: number) {
  const o = g.other(f);
  if (!b.units) {
    b.units = f.parts.map((part, i) => {
      const a = (i / f.parts.length) * Math.PI * 2;
      return unit(part.uid, f.p.x + Math.cos(a) * 1.4, f.p.z + Math.sin(a) * 1.4);
    });
  }
  b.units = b.units.filter((u) => f.parts.some((p) => p.uid === u.uid));
  if (f.parts.length === 0) {
    f.plan = "biped";
    if (desperate(f, g, b, dt, 0, 0)) return;
    return;
  }
  // The heart hides in one of them, and hops when that one is hit.
  if (!f.parts.some((p) => p.uid === b.lit)) {
    let far = b.units[0];
    for (const u of b.units) if (flat(u.p, o.p) > flat(far.p, o.p)) far = u;
    b.lit = far.uid;
    g.say("phase", far.p, 0.6, f.idx);
  }
  b.t += dt;
  b.wait -= dt;
  const n = b.units.length;
  const lit = b.units.find((u) => u.uid === b.lit)!;
  copy(f.p, lit.p);
  f.p.y = 0;

  // Now and then one of the loose ones wakes up and joins in.
  if (n < 8 && b.t > 1) {
    const l = g.loose.find(
      (q) => q.id === "toaster" && q.pulled < 0 && !q.thrown && q.still > 0.4 && flat(q.p, o.p) > 3,
    );
    if (l && b.mended < 6) {
      b.mended++;
      b.t = 0;
      const at = Array.from({ length: 24 }, (_, i) => `unit${i}` as SlotId).find(
        (s) => !f.parts.some((p) => p.slot === s),
      )!;
      g.loose.splice(g.loose.indexOf(l), 1);
      f.parts.push({
        uid: l.uid,
        id: "toaster",
        slot: at,
        hp: l.hp,
        max: PIECES.toaster.hp,
        wear: l.wear,
        heat: 0,
        p: { ...l.p },
        q: { ...l.q },
        in: 1,
        from: v3(),
        fromQ: { x: 0, y: 0, z: 0, w: 1 },
        wob: [0, 0, 0, 0],
      });
      b.units.push(unit(l.uid, l.p.x, l.p.z));
      g.say("clamp", l.p, 0.5, f.idx, { piece: "toaster" });
    }
  }

  if (b.wait <= 0) {
    b.n++;
    const next = ["wave", "volley", "ring", "tower"][b.n % 4];
    b.mode = next === "tower" && n < 5 ? "volley" : next;
    b.wait = { wave: 3, volley: 2.7, ring: 2.6, tower: 3.4 }[b.mode as "wave"] * g.mods.pause;
    b.side = Math.atan2(o.p.x - f.p.x, o.p.z - f.p.z);
    b.finale = 0;
    if (b.mode !== "ring") g.say("roar", f.p, 0.5, f.idx);
  }
  const age =
    { wave: 3, volley: 2.7, ring: 2.6, tower: 3.4 }[b.mode as "wave"] * g.mods.pause - b.wait;
  const s = Math.sin(b.side);
  const c = Math.cos(b.side);
  b.units.forEach((u, i) => {
    const spread = i - (n - 1) / 2;
    if (b.mode === "wave") {
      // Line up shoulder to shoulder, crouch, and come hopping.
      if (age < 1)
        set(u.to, o.p.x - s * 5.5 + c * spread * 0.62, 0, o.p.z - c * 5.5 - s * spread * 0.62);
      else set(u.to, u.p.x + s * 3, 0, u.p.z + c * 3);
    } else if (b.mode === "tower" && age < 2.5) {
      const base = lit;
      if (u !== base) set(u.to, base.p.x, i * 0.3, base.p.z);
      else set(u.to, o.p.x - s * 2.6, 0, o.p.z - c * 2.6);
    } else {
      const a = (i / n) * Math.PI * 2 + g.time * 0.7;
      const r = b.mode === "volley" ? 5 : 3.4 + Math.sin(g.time * 2 + i) * 0.5;
      set(u.to, o.p.x + Math.cos(a) * r, 0, o.p.z + Math.sin(a) * r);
    }
  });
  // Toast, one after another round the ring.
  if (b.mode === "volley" && age > 0.8) {
    const due = Math.floor((age - 0.8) / 0.17);
    if (due > (b.finale ?? 0) && due <= n) {
      b.finale = due;
      const u = b.units[due - 1];
      g.shots.push({
        id: -g.shots.length - Math.floor(g.time * 1000),
        kind: "toast",
        p: v3(u.p.x, u.p.y + 0.5, u.p.z),
        v: v3(),
        dmg: 6,
        team: f.team,
        life: 3,
        lob: true,
      });
      const lead = 0.35;
      g.lob(g.shots[g.shots.length - 1], o.p.x + o.v.x * lead, o.p.z + o.v.z * lead, 0.8);
      g.say("shot", u.p, 0.5, f.idx);
      u.hop = 0;
    }
  }
  const tower = b.mode === "tower" && age > 0.9 && age < 2.05;
  if (b.mode === "tower" && age >= 2.05 && (b.finale ?? 0) === 0) {
    // The stack comes down on you, all at once.
    b.finale = 1;
    const to = Math.atan2(o.p.x - lit.p.x, o.p.z - lit.p.z);
    b.units.forEach((u, i) => {
      const r = 0.6 + (i / n) * 3;
      set(u.v, Math.sin(to) * r * 2.4, 3, Math.cos(to) * r * 2.4);
      u.tumble = 0.8;
      u.bite = 0;
    });
    g.rings.push({
      x: lit.p.x + Math.sin(to) * 1.8,
      z: lit.p.z + Math.cos(to) * 1.8,
      r: 0.4,
      max: 3.2,
      v: 9,
      dmg: 13,
      team: f.team,
      hit: [],
    });
    g.say(
      "ring",
      { x: lit.p.x + Math.sin(to) * 1.8, y: 0, z: lit.p.z + Math.cos(to) * 1.8 },
      1,
      f.idx,
    );
  }
  const rush = b.mode === "wave" && age > 1.25;
  b.units.forEach((u, i) => {
    const part = f.parts.find((p) => p.uid === u.uid)!;
    if (u.bite > 0) u.bite -= dt;
    if (u.tumble > 0) u.tumble -= dt;
    u.p.x += u.v.x * dt;
    u.p.y += u.v.y * dt;
    u.p.z += u.v.z * dt;
    const up = tower && u !== lit;
    if (up) {
      const k = ease(9, dt);
      const h = 0.34 * (i + 1);
      const lean = Math.sin(g.time * 3) * 0.05 * i;
      set(
        u.p,
        u.p.x + (lit.p.x + lean - u.p.x) * k,
        u.p.y + (h - u.p.y) * k,
        u.p.z + (lit.p.z - u.p.z) * k,
      );
      set(u.v, 0, 0, 0);
    } else u.v.y -= 22 * dt;
    if (u.p.y <= 0 && !up) {
      u.p.y = 0;
      u.v.y = 0;
      u.v.x *= 0.7;
      u.v.z *= 0.7;
      u.hop -= dt;
      if (u.hop <= 0 && u.tumble <= 0) {
        // Everything is a hop.
        const dx = u.to.x - u.p.x;
        const dz = u.to.z - u.p.z;
        const d = Math.hypot(dx, dz) || 1;
        const v = Math.min(rush ? 8.2 : 5.5, d * 2.4);
        set(u.v, (dx / d) * v, rush ? 3.2 : 2.6 + g.r() * 1.4, (dz / d) * v);
        u.hop = rush ? 0.02 : 0.08 + g.r() * 0.2;
      }
    }
    const max = g.place.hx - 0.4;
    u.p.x = clamp(u.p.x, -max, max);
    u.p.z = clamp(u.p.z, -g.place.hz + 0.4, g.place.hz - 0.4);
    // Don't stand in each other, or in the player.
    for (const w of b.units!) {
      if (w === u || up) continue;
      const dx = u.p.x - w.p.x;
      const dz = u.p.z - w.p.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.5 && d > 0.001) {
        u.p.x += (dx / d) * (0.5 - d) * 0.3;
        u.p.z += (dz / d) * (0.5 - d) * 0.3;
      }
    }
    const near = flat(u.p, o.p) - o.d.radius;
    if (rush && near < 0.45 && u.bite <= 0 && o.heart > 0) {
      u.bite = 1.6;
      if (g.strike(o, 7, u.p, f, { knock: 0.6, low: true, hot: true, piece: "toaster" }))
        set(u.v, -u.v.x * 0.5, 4, -u.v.z * 0.5);
    }
    const face =
      rush || b.mode === "tower"
        ? Math.atan2(u.v.x, u.v.z)
        : Math.atan2(o.p.x - u.p.x, o.p.z - u.p.z);
    u.yaw = turnTo(u.yaw, face, 9 * dt);
    const squash = u.p.y <= 0 ? 0.14 : 0;
    set(part.p, u.p.x, u.p.y + 0.16 - squash * 0.2, u.p.z);
    const w = part.wob;
    w[2] += (-w[0] * 300 - w[2] * 12) * dt;
    w[3] += (-w[1] * 300 - w[3] * 12) * dt;
    w[0] = clamp(w[0] + w[2] * dt, -0.5, 0.5);
    w[1] = clamp(w[1] + w[3] * dt, -0.5, 0.5);
    const roll = u.tumble > 0 ? u.tumble * 7 : 0;
    euler(part.q, u.yaw, clamp(-u.v.y * 0.07, -0.4, 0.4) + w[0] + roll, w[1]);
  });
  const p = f.parts.find((q) => q.uid === b.lit)!;
  copy(f.pose.heart, p.p);
  f.pose.heart.y += 0.06;
  copy(f.pose.tips[0], p.p);
}
const unit = (uid: number, x: number, z: number): Unit => ({
  uid,
  p: v3(x, 0, z),
  v: v3(),
  yaw: 0,
  to: v3(x, 0, z),
  hop: 0,
  bite: 0,
  tumble: 0,
});

// ---- Maestro: a piano that plays as it punches -------------------------------

const PHRASES = [
  [60, 64, 67],
  [62, 65, 69],
  [57, 60, 64],
  [59, 62, 67],
];
const maestro: Foe = {
  name: "Maestro",
  what: "An upright piano, slightly out of tune",
  plan: "biped",
  heart: 420,
  poise: 100,
  tough: 3.8,
  might: 2.6,
  body: [
    ["chest", "pianocase"],
    ["legR", "pianoleg"],
    ["legL", "pianoleg"],
    ["armR", "pianoleg"],
    ["armL", "pianoleg"],
    ["back", "pianolid"],
    ["hip", "keyboard"],
    ["head", "metronome"],
  ],
  brain: brain(),
  think(f, g, b, dt) {
    if (desperate(f, g, b, dt, 1, 2)) return;
    const gap = stalk(f, g, b, b.mode === "far" ? 5 : 1.5, 3.3, dt);
    b.wait -= dt;
    if (b.wait > 0) return;
    const phrase = PHRASES[b.side > 0 ? b.n % 4 : (b.n + 2) % 4];
    if (b.mode === "three") {
      // One, two, three: always three, always in time.
      const arm = swinger(f, (b.t % 2) as 0 | 1);
      const last = b.t >= 2;
      g.start(
        f,
        {
          id: "key",
          pose: last ? "hook" : "poke",
          wind: last ? 0.5 : b.t === 0 ? 0.55 : 0.3,
          hit: 0.12,
          rest: last ? 0.7 : 0.12,
          range: reachOf(f, arm) + 0.3,
          arc: 0.75,
          dmg: (last ? 15 : 10) * force(f, arm),
          knock: last ? 1.5 : 0.6,
          lunge: 6,
          track: 4,
          notes: [phrase[b.t] - 12, phrase[b.t]],
        },
        arm,
      );
      b.t++;
      if (last) {
        b.mode = "";
        b.wait = 1.5 * g.mods.pause;
      } else b.wait = 0;
      return;
    }
    if (gap > 4 || b.mode === "far") {
      b.mode = "";
      // A run up the keys, and the keys come with it.
      g.start(
        f,
        {
          id: "run",
          pose: "sweep",
          wind: 0.8,
          hit: 0.2,
          rest: 0.6,
          range: 0,
          arc: 0,
          dmg: 0,
          knock: 0,
          track: 3,
          shots: { kind: "key", n: 7, spread: 1, v: 11, dmg: 8 },
          notes: [60, 62, 64, 65, 67, 69, 71, 72],
        },
        0,
      );
      b.wait = 1.7 * g.mods.pause;
      return;
    }
    if (gap > 2.6) return;
    b.n++;
    if (b.n % 3 === 1) {
      b.mode = "three";
      b.t = 0;
      b.wait = 0;
    } else if (b.n % 3 === 2) {
      g.start(
        f,
        {
          id: "chord",
          pose: "slam",
          wind: 0.85,
          hit: 0.13,
          rest: 0.95,
          range: reachOf(f, 0),
          arc: 0.7,
          dmg: 18,
          knock: 1.6,
          lunge: 3,
          track: 2,
          ring: { max: 6, v: 9, dmg: 12, from: 1.2 },
          notes: [48, 55, 60, 64, 67],
          armour: true,
        },
        2,
      );
      b.wait = 2 * g.mods.pause;
      b.side *= -1;
    } else {
      // Steps back to play from further off.
      b.mode = "far";
      b.wait = 1.3;
    }
  },
};

// ---- Magpie: a crane that takes your arms --------------------------------------

const magpie: Foe = {
  name: "Magpie",
  what: "A crane that wants what you have",
  plan: "crane",
  heart: 430,
  poise: 150,
  tough: 3.7,
  might: 3.1,
  body: [
    ["chest", "cranecab"],
    ["legR", "tracks"],
    ["legL", "tracks"],
    ["armR", "boom"],
    ["armL", "magnet"],
    ["back", "ballast"],
    ["head", "headlamp"],
  ],
  brain: brain(),
  think(f, g, b, dt) {
    const o = g.other(f);
    const held = f.held >= 0 ? g.loose.find((l) => l.uid === f.held) : undefined;
    if (held) {
      // It shows you what it has, then gives it back the hard way.
      const tip = f.pose.tips[1];
      const e = ease(14, dt);
      set(held.v, 0, 0, 0);
      held.p.x += (tip.x - held.p.x) * e;
      held.p.y += (Math.max(0.5, tip.y - 0.3) - held.p.y) * e;
      held.p.z += (tip.z - held.p.z) * e;
      b.t += dt;
      if (!f.act && b.t > 0.7 && b.t < 5) {
        b.t = 5;
        g.start(
          f,
          {
            id: "return",
            pose: "throw",
            wind: 0.65,
            hit: 0.1,
            rest: 0.6,
            range: 0,
            arc: 0,
            dmg: 0,
            knock: 0,
            track: 4,
          },
          1,
        );
      }
      if (f.act?.move.id === "return" && f.act.phase === "hit") {
        f.held = -1;
        f.yaw = Math.atan2(o.p.x - f.p.x, o.p.z - f.p.z);
        g.hurl(held, f, o, 11 + PIECES[held.id].mass ** 0.75 * 1.2);
      }
      if (b.t > 7) f.held = -1;
    } else f.held = -1;
    if (f.act) return;
    if (desperate(f, g, b, dt, 1, 2)) return;
    const pad = g.place.crane;
    b.wait -= dt;
    const dx = o.p.x - f.p.x;
    const dz = o.p.z - f.p.z;
    const gap = Math.hypot(dx, dz) - f.d.radius - o.d.radius;
    // It knows about the big magnet too.
    if (pad && g.devices.crane.wait <= 0 && g.devices.crane.t <= 0 && b.n % 3 === 2) {
      const px = pad.x - f.p.x;
      const pz = pad.z - f.p.z;
      if (Math.hypot(px, pz) > pad.r) steer(f, px, pz, 2.8, dt);
      else steer(f, 0, 0, 0, dt);
      face(f, px, pz, 2, dt);
    } else {
      const k = gap > 4.5 ? 1 : gap < 2 ? -0.7 : 0;
      steer(f, dx * k - dz * 0.05 * b.side, dz * k + dx * 0.05 * b.side, 2.8, dt);
      face(f, dx, dz, 1.6, dt);
    }
    if (b.wait > 0) return;
    b.n++;
    const magnet = !!armOf(f, 1);
    if (magnet && !held && o.parts.length > 1 && gap < 6 && b.n % 3 === 1) {
      b.t = 0;
      g.say("roar", f.p, 0.8, f.idx);
      g.start(
        f,
        {
          id: "steal",
          pose: "steal",
          wind: 1,
          hit: 0.3,
          rest: 0.6,
          range: 7.2,
          arc: 0.24,
          dmg: 0,
          knock: 0,
          track: 1.5,
          steal: true,
        },
        1,
      );
      b.wait = 2.6 * g.mods.pause;
    } else if (gap < 3.4) {
      const arm = swinger(f, 0);
      if (b.n % 2)
        g.start(
          f,
          {
            id: "sweep",
            pose: "sweep",
            wind: 0.8,
            hit: 0.24,
            rest: 0.75,
            range: reachOf(f, arm),
            arc: 1.7,
            dmg: 17 * force(f, arm),
            knock: 1.9,
            track: 1,
          },
          arm,
        );
      else
        g.start(
          f,
          {
            id: "drop",
            pose: "slam",
            wind: 0.85,
            hit: 0.12,
            rest: 0.95,
            range: reachOf(f, arm),
            arc: 0.4,
            dmg: 22 * force(f, arm),
            knock: 1.4,
            track: 1.6,
            ring: { max: 3.4, v: 9, dmg: 9, from: 3 },
          },
          magnet ? 1 : 0,
        );
      b.wait = 1.6 * g.mods.pause;
    } else b.wait = 0.25;
  },
};

// ---- Cinder: another heart, just like you ----------------------------------------

const cinder: Foe = {
  name: "Cinder",
  what: "Another heart. It learnt the same way you did",
  plan: "biped",
  heart: 380,
  poise: 60,
  tough: 3.5,
  might: 2.5,
  body: [
    ["chest", "boiler"],
    ["legR", "hydrant"],
    ["legL", "girder"],
    ["armR", "sledge"],
    ["armL", "manhole"],
    ["head", "trafficlight"],
    ["shR", "radiator"],
  ],
  brain: brain(),
  think(f, g, b, dt) {
    b.pilot ??= new Pilot(
      { ...SKILLS.average, react: 0.3, notice: 0.42, parry: 0.12, tap: 0.42, want: 8, tricks: 0.5 },
      g.spec.seed ^ 77,
    );
    const i = b.pilot.think(g, f, dt);
    // It gives you a breath between flurries.
    b.wait -= dt;
    if (b.wait > 0) i.swing = false;
    else if (b.wait < -1.5) b.wait = 1.25 * g.mods.pause;
    g.control(f, i, dt);
    if (f.act && f.act.phase === "wind" && f.act.t <= dt && f.act.move.id !== "throw") {
      // The same blows as yours, slowed enough to read.
      f.act.move = {
        ...f.act.move,
        wind: f.act.move.wind + 0.24,
        dmg: f.act.move.dmg * 0.62,
        track: 3,
      };
    }
  },
};

// ---- The King --------------------------------------------------------------------

const FRIENDS: [SlotId, PieceId][] = [
  ["legR", "chimney"],
  ["legL", "chimney"],
  ["chest", "bus"],
  ["armR", "cottage"],
  ["armL", "boom"],
  ["head", "trafficlight"],
  ["back", "pianolid"],
  ["shR", "trolley"],
  ["shL", "trolley"],
  ["hip", "keyboard"],
];

const king: Foe = {
  name: "The King",
  what: "Everything anyone ever threw away",
  plan: "biped",
  heart: 760,
  poise: 280,
  tough: 2.6,
  might: 2.1,
  body: [
    ["chest", "terrace"],
    ["legR", "chimney"],
    ["legL", "chimney"],
    ["armR", "cottage"],
    ["armL", "cottage"],
    ["head", "spire"],
    ["shR", "watertower"],
    ["shL", "watertower"],
    ["back", "shopfront"],
    ["hip", "shopfront"],
  ],
  brain: brain({
    wait: 2.4,
    end(f, g) {
      const b = f.brain!;
      if (b.finale) return;
      // Not yet. He takes everything you have.
      b.finale = 0.001;
      b.mode = "finale";
      f.heart = 1;
      f.act = null;
      f.stun = 0;
      f.floor = 0;
      g.rings.length = 0;
      g.shots.length = 0;
      g.say("phase", f.p, 2, f.idx);
    },
  }),
  think(f, g, b, dt) {
    const o = g.other(f);
    if (b.mode === "finale") {
      finale(f, g, b, dt);
      return;
    }
    const dx = o.p.x - f.p.x;
    const dz = o.p.z - f.p.z;
    const gap = Math.hypot(dx, dz) - f.d.radius - o.d.radius;
    b.wait -= dt;
    const legs = f.parts.filter((p) => p.slot.startsWith("leg")).length;
    face(f, dx, dz, 0.9, dt);
    steer(f, dx, dz, gap > 2.4 && legs > 0 ? 2.1 : 0, dt);
    if (b.wait > 0) return;
    b.n++;
    const arm = swinger(f, (b.n % 2) as 0 | 1);
    const hurt = f.heart < f.heartMax * 0.55;
    const giant = b.finale ? 1 : 0;
    if (gap > 5.5 || (hurt && b.n % 4 === 0)) {
      g.start(
        f,
        {
          id: "rain",
          pose: "raise",
          wind: 1,
          hit: 0.3,
          rest: 0.8,
          range: 0,
          arc: 0,
          dmg: 0,
          knock: 0,
          track: 1,
          shots: { kind: "brick", n: hurt ? 9 : 6, spread: 0.75, v: 0, dmg: 11, lob: true },
        },
        2,
      );
      g.say("roar", f.p, 1.5, f.idx);
      b.wait = 2.6 * g.mods.pause;
    } else if (b.n % 4 === 1 && gap < 3) {
      g.start(
        f,
        {
          id: "stomp",
          pose: "stomp",
          wind: 0.85,
          hit: 0.12,
          rest: 0.9,
          range: 0,
          arc: 0,
          dmg: 0,
          knock: 0,
          ring: { max: 8, v: 9.5, dmg: 14 },
        },
        2,
      );
      b.wait = 1.7 * g.mods.pause;
    } else if (b.n % 4 === 3) {
      g.start(
        f,
        {
          id: "swipe",
          pose: "sweep",
          wind: 0.95,
          hit: 0.26,
          rest: 1,
          range: reachOf(f, arm),
          arc: 1.25,
          dmg: 21 * force(f, arm),
          knock: 2.4,
          track: 0.8,
        },
        arm,
      );
      b.wait = 1.8 * g.mods.pause;
    } else {
      // The fist stays where it lands for a while. That's your chance.
      g.start(
        f,
        {
          id: "fist",
          pose: "slam",
          wind: 0.95,
          hit: 0.14,
          rest: 1.5 - giant * 0.4,
          range: reachOf(f, arm),
          arc: 0.5,
          dmg: 26 * force(f, arm),
          knock: 2,
          track: 1.2,
          ring: { max: 5.5, v: 9, dmg: 11, from: 3.4 },
        },
        arm,
      );
      b.wait = 1.7 * g.mods.pause;
    }
  },
};

/** He breathes in, and you're left with nothing. Then everyone you've met answers. */
function finale(f: Fighter, g: Fight, b: Brain, dt: number) {
  const o = g.other(f);
  const was = b.finale!;
  b.finale = was + dt;
  const t = b.finale;
  const at = (s: number) => was < s && t >= s;
  steer(f, 0, 0, 0, dt);
  face(f, o.p.x - f.p.x, o.p.z - f.p.z, 1.2, dt);
  o.safe = Math.max(o.safe, 0.3);
  if (at(0.4))
    g.start(
      f,
      {
        id: "breathe",
        pose: "pull",
        wind: 0.5,
        hit: 2.2,
        rest: 0.6,
        range: 0,
        arc: 0,
        dmg: 0,
        knock: 0,
        armour: true,
      },
      2,
    );
  if (at(0.6)) g.say("roar", f.p, 2, f.idx);
  if (t > 0.9 && t < 3 && o.parts.length && Math.floor(t * 9) !== Math.floor(was * 9)) {
    const p = o.parts[o.parts.length - 1];
    const dx = f.p.x - o.p.x;
    const dz = f.p.z - o.p.z;
    const d = Math.hypot(dx, dz) || 1;
    const l = g.tear(o, p, dx / d, dz / d, 1.6, false);
    if (l) l.shy = 9;
    o.pose.shove(o, dx / d, dz / d, 12);
  }
  if (at(3)) {
    while (o.parts.length) {
      const l = g.tear(o, o.parts[0], 0, -1, 1, false);
      if (l) l.shy = 9;
    }
    o.safe = 5;
  }
  if (at(3.6)) {
    // He raises both hands to finish it.
    g.start(
      f,
      {
        id: "end",
        pose: "slam",
        wind: 3.4,
        hit: 0.2,
        rest: 1.2,
        range: 0,
        arc: 0,
        dmg: 0,
        knock: 0,
        armour: true,
      },
      2,
    );
  }
  FRIENDS.forEach(([slot, id], i) => {
    if (!at(4.5 + i * 0.2)) return;
    if (o.parts.length === 0) {
      set(o.v, 0, 0, 0);
      g.slow = 0.5;
      g.say("surge", o.p, 2, o.idx);
    }
    g.friend(o, slot, id, i);
  });
  if (at(4.5 + FRIENDS.length * 0.2 + 0.4)) {
    b.mode = "";
    b.wait = 1.4;
    f.act = null;
    f.heart = f.heartMax * 0.5;
    o.heart = Math.max(o.heart, o.heartMax * 0.8);
    o.surge = 0;
    o.safe = 1.2;
    f.stun = 1.6;
    f.push.x += Math.sign(f.p.x - o.p.x || 1) * 3;
    g.pulse(o, 1.6, true);
    g.say("friend", o.p, 2, o.idx, { n: -1 });
  }
}

export const FOES: Record<FoeId, Foe> = {
  rattle,
  clatter,
  bullbar,
  pop,
  maestro,
  magpie,
  cinder,
  king,
};

/** One step of whatever the foe is thinking. */
export function think(f: Fighter, g: Fight, dt: number) {
  const b = f.brain!;
  const act: Act | null = f.act;
  const def = FOES[f.kind as FoeId];
  if (f.kind === "cinder" || f.kind === "pop" || (f.kind === "magpie" && f.held >= 0)) {
    if (f.stun > 0 || f.floor > 0) {
      if (f.kind === "pop") def.think(f, g, b, dt);
      else {
        steer(f, 0, 0, 0, dt);
        f.pulling = false;
      }
      return;
    }
    def.think(f, g, b, dt);
    return;
  }
  if (f.stun > 0 || f.floor > 0) {
    f.pulling = false;
    if (b.mode === "coil" || b.mode === "three") b.mode = "";
    b.wait = Math.max(b.wait, 0.45);
    steer(f, 0, 0, 0, dt);
    return;
  }
  if (act) {
    if (act.phase !== "hit") steer(f, 0, 0, 0, dt);
    return;
  }
  if (b.mode === "mend") f.pulling = false;
  def.think(f, g, b, dt);
}
