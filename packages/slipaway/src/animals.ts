/** Penguins, the crab, the sea lion, the whale shark and the gulls. */
import type { FloorMap } from "./floor";
import type { Octo } from "./octo";
import { matrix, type Solid, type World } from "./solids";
import { clamp, dist, flat, set, smooth, turn, type V3, v3 } from "./vec";

export interface Penguin {
  pos: V3;
  yaw: number;
  speed: number;
  /** The one who has his eye on you. */
  wary: boolean;
  goal: V3;
  wait: number;
  /** 0 calm, 1 about to honk. */
  huff: number;
  eating: number;
  fed: number;
  honk: number;
  path: [number, number][];
  /** Seconds before looking for a way round again. */
  look: number;
  phase: number;
}

const WADDLE = 0.75;

export class Penguins {
  readonly list: Penguin[];
  /** Fish on the floor that they know about. */
  constructor(
    private map: FloorMap,
    spots: [number, number][],
    private random: () => number,
  ) {
    this.list = spots.map(([x, z], i) => ({
      pos: v3(x, 0, z),
      yaw: random() * 6,
      speed: 0,
      wary: i === 0,
      goal: v3(x, 0, z),
      wait: random() * 3,
      huff: 0,
      eating: 0,
      fed: 0,
      honk: 0,
      path: [],
      look: 0,
      phase: random() * 6,
    }));
  }

  /** Returns the penguin that honked, if one did. */
  step(
    o: Octo,
    here: boolean,
    fish: { pos: V3; id: string }[],
    eat: (id: string, p: Penguin) => void,
    dt: number,
  ): Penguin | null {
    let honker: Penguin | null = null;
    for (const p of this.list) {
      p.honk = Math.max(0, p.honk - dt);
      p.eating = Math.max(0, p.eating - dt);
      p.wait -= dt;
      const d = dist(p.pos, o.pos);
      const showing = here && o.match < 0.9 && o.pos.y > -0.3;
      const friend = p.fed >= 2;
      let best: { pos: V3; id: string } | null = null;
      if (p.eating <= 0)
        for (const f of fish)
          if (
            f.pos.y < 1.3 &&
            f.pos.y > -0.3 &&
            dist(f.pos, p.pos) < 7 &&
            (!best || dist(f.pos, p.pos) < dist(best.pos, p.pos))
          )
            best = f;
      if (best) {
        set(p.goal, best.pos.x, 0, best.pos.z);
        p.huff = Math.max(0, p.huff - dt);
        if (flat(p.pos, best.pos) < 0.5) {
          eat(best.id, p);
          p.fed++;
          p.eating = 5;
          p.huff = 0;
        }
      } else if (p.eating > 0) {
        set(p.goal, p.pos.x, 0, p.pos.z);
      } else if (p.wary && showing && d < 7) {
        // Follows, at what he thinks is a clever distance.
        const l = Math.max(0.01, flat(p.pos, o.pos));
        const keep = friend ? 0.8 : 1.7;
        set(
          p.goal,
          o.pos.x + ((p.pos.x - o.pos.x) / l) * keep,
          0,
          o.pos.z + ((p.pos.z - o.pos.z) / l) * keep,
        );
      } else if (p.wait <= 0) {
        p.wait = 2.5 + this.random() * 5;
        set(p.goal, 27.6 + this.random() * 4, 0, 1.6 + this.random() * 5.6);
      }
      if (!friend && p.eating <= 0 && showing && d < 2.6 && o.pace > 0.5)
        p.huff += dt * (p.wary ? 0.34 : 0.17) * smooth(2.6, 1.2, d);
      else p.huff = Math.max(0, p.huff - dt * 0.16);
      if (p.huff >= 1) {
        p.huff = 0.2;
        p.honk = 1.4;
        honker = p;
      }
      this.walk(p, best ? 1.5 : p.wary ? 1.05 : WADDLE, dt);
      if (showing && d < 3 && p.speed < 0.1)
        p.yaw +=
          turn(p.yaw, Math.atan2(-(o.pos.x - p.pos.x), -(o.pos.z - p.pos.z))) * Math.min(1, dt * 4);
    }
    return honker;
  }

  private walk(p: Penguin, speed: number, dt: number) {
    let dx = p.goal.x - p.pos.x;
    let dz = p.goal.z - p.pos.z;
    let l = Math.hypot(dx, dz);
    if (l < 0.15) {
      p.speed = 0;
      return;
    }
    if (!this.map.clear(p.pos.x, p.pos.z, p.goal.x, p.goal.z)) {
      p.look -= dt;
      if (!p.path.length && p.look <= 0) {
        p.look = 0.8;
        p.path = this.map.path(p.pos.x, p.pos.z, p.goal.x, p.goal.z);
      }
      const to = p.path[0];
      if (!to) {
        p.speed = 0;
        return;
      }
      dx = to[0] - p.pos.x;
      dz = to[1] - p.pos.z;
      l = Math.hypot(dx, dz);
      if (l < 0.12) {
        p.path.shift();
        return;
      }
    } else p.path = [];
    p.yaw += turn(p.yaw, Math.atan2(-dx, -dz)) * Math.min(1, dt * 5);
    p.speed += (speed - p.speed) * Math.min(1, dt * 4);
    const go = Math.min(l, p.speed * dt);
    // Don't stand on each other.
    let ox = 0;
    let oz = 0;
    for (const q of this.list) {
      if (q === p) continue;
      const d = Math.hypot(p.pos.x - q.pos.x, p.pos.z - q.pos.z);
      if (d < 0.5 && d > 0.01) {
        ox += ((p.pos.x - q.pos.x) / d) * (0.5 - d) * 0.2;
        oz += ((p.pos.z - q.pos.z) / d) * (0.5 - d) * 0.2;
      }
    }
    const nx = p.pos.x + (dx / l) * go + ox;
    const nz = p.pos.z + (dz / l) * go + oz;
    if (this.map.clear(p.pos.x, p.pos.z, nx, nz)) {
      p.pos.x = nx;
      p.pos.z = nz;
    }
  }
}

/** Bosun: he found the vents first. Sideways, on the floor, all claws. */
export class Crab {
  pos = v3(26.6, 5.35, 8.7);
  yaw = 0;
  speed = 0;
  snap = 0;
  friend = false;
  /** Holding something shiny. */
  prize = false;
  private rest = 0;
  readonly lo = v3(25.4, 5.35, 8);
  readonly hi = v3(28, 5.35, 9.4);

  /** Returns true when he pinches. */
  step(o: Octo, dt: number): boolean {
    this.snap = Math.max(0, this.snap - dt);
    this.rest = Math.max(0, this.rest - dt);
    const inDen = o.pos.x > 24 && o.pos.x < 28.6 && o.pos.z > 7 && o.pos.z < 10.7 && o.pos.y > 5.2;
    const goalX = this.friend ? 27.9 : inDen ? clamp(o.pos.x, this.lo.x, this.hi.x) : 26.6;
    const goalZ = this.friend ? 9.3 : inDen ? clamp(o.pos.z, this.lo.z, this.hi.z) : 8.7;
    const dx = goalX - this.pos.x;
    const dz = goalZ - this.pos.z;
    const l = Math.hypot(dx, dz);
    const want = l > 0.25 && this.rest <= 0 ? (this.friend ? 0.8 : 1.15) : 0;
    this.speed += (want - this.speed) * Math.min(1, dt * 6);
    if (l > 0.02) {
      const go = Math.min(l, this.speed * dt);
      this.pos.x += (dx / l) * go;
      this.pos.z += (dz / l) * go;
    }
    if (inDen)
      this.yaw +=
        turn(this.yaw, Math.atan2(-(o.pos.x - this.pos.x), -(o.pos.z - this.pos.z))) *
        Math.min(1, dt * 7);
    if (this.friend || !inDen || this.rest > 0) return false;
    if (flat(o.pos, this.pos) < 0.62 && o.pos.y - this.pos.y < 0.75 && o.match < 0.9) {
      this.snap = 0.5;
      this.rest = 1.3;
      return true;
    }
    return false;
  }
}

/** She wants fish. She'll do anything for a second one. */
export class SeaLion {
  pos = v3(1.35, 4.5, 23.2);
  yaw = -Math.PI / 2;
  pitch = 0;
  fed = 0;
  mood: "doze" | "beg" | "eat" | "dive" | "heave" | "climb" | "proud" = "doze";
  t = 0;
  private k = 0;
  private static route: [number, number, number][] = [
    [1.35, 4.5, 23.2],
    [3.4, 4.6, 22.8],
    [4.4, 2, 22],
    [2.8, -1.6, 22.4],
    [1.25, -3.1, 23],
  ];

  /** Returns true on the step the pin comes out. */
  step(o: Octo, fish: { pos: V3; id: string }[], eat: (id: string) => void, dt: number): boolean {
    this.t += dt;
    if (this.mood === "doze" || this.mood === "beg" || this.mood === "proud") {
      if (this.mood === "doze" && dist(o.pos, this.pos) < 4.5) this.mood = "beg";
      const f = fish.find((q) => dist(q.pos, this.pos) < 2.6);
      if (dist(o.pos, this.pos) < 9)
        this.yaw +=
          turn(this.yaw, Math.atan2(-(o.pos.x - this.pos.x), -(o.pos.z - this.pos.z))) *
          Math.min(1, dt * 3);
      if (f) {
        eat(f.id);
        this.fed++;
        this.t = 0;
        if (this.mood !== "proud") this.mood = "eat";
      }
    } else if (this.mood === "eat") {
      if (this.t > 1.3) {
        this.t = 0;
        this.k = 0;
        this.mood = this.fed >= 2 ? "dive" : "beg";
      }
    } else if (this.mood === "dive" || this.mood === "climb") {
      const route = SeaLion.route;
      const down = this.mood === "dive";
      this.k = Math.min(1, this.k + dt / 3.4);
      const u = (down ? this.k : 1 - this.k) * (route.length - 1);
      const i = Math.min(route.length - 2, Math.floor(u));
      const f = u - i;
      const p = [0, 1, 2].map((c) => {
        const a = route[Math.max(0, i - 1)][c];
        const b = route[i][c];
        const d = route[i + 1][c];
        const e = route[Math.min(route.length - 1, i + 2)][c];
        return b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a)));
      });
      const dx = p[0] - this.pos.x;
      const dy = p[1] - this.pos.y;
      const dz = p[2] - this.pos.z;
      const h = Math.hypot(dx, dz);
      if (h + Math.abs(dy) > 1e-4) {
        this.yaw += turn(this.yaw, Math.atan2(-dx, -dz)) * Math.min(1, dt * 8);
        this.pitch += (Math.atan2(dy, h) - this.pitch) * Math.min(1, dt * 7);
      }
      set(this.pos, p[0], p[1], p[2]);
      if (this.k >= 1) {
        this.t = 0;
        this.k = 0;
        this.mood = down ? "heave" : "proud";
        this.pitch = 0;
      }
    } else if (this.mood === "heave") {
      this.yaw += turn(this.yaw, Math.PI / 2) * Math.min(1, dt * 6);
      this.pitch += (0 - this.pitch) * Math.min(1, dt * 6);
      if (this.t > 2.2) {
        this.t = 0;
        this.k = 0;
        this.mood = "climb";
        return true;
      }
    }
    return false;
  }
}

/** Six metres of whale shark, and three places to hold on. */
export class WhaleShark {
  pos = v3();
  yaw = 0;
  /** How far round. */
  a = 0;
  speed = 1.15;
  /** On her way out through the gate. */
  leaving = 0;
  bank = 0;
  private parts: { s: Solid; off: number }[] = [];

  constructor(world: World) {
    for (const [tag, off] of [
      ["shark-head", -1.9],
      ["shark-mid", 0],
      ["shark-tail", 2],
    ] as const)
      this.parts.push({ s: world.tag(tag), off });
    this.a = 2.4;
    this.place(0);
  }

  private static at(a: number, out: V3) {
    return set(out, 8 + 5.3 * Math.cos(a), 1.85 + 0.45 * Math.sin(a * 2), 22 + 6.3 * Math.sin(a));
  }

  step(dt: number) {
    if (this.leaving > 0) {
      this.leaving += dt;
      const q = v3();
      const u = this.leaving;
      // Down, through the gate, under the quay and up in the harbour.
      const pts: [number, number, number][] = [
        [this.pos.x, this.pos.y, this.pos.z],
        [3, -2.1, 26.5],
        [-13, -2.2, 26.5],
        [-20, -1.6, 24],
        [-22, -1.1, 21.6],
      ];
      const goal = u < 5 ? pts[1] : u < 14 ? pts[2] : u < 17 ? pts[3] : pts[4];
      set(q, goal[0] - this.pos.x, goal[1] - this.pos.y, goal[2] - this.pos.z);
      const l = Math.hypot(q.x, q.y, q.z);
      const v = Math.min(l * 0.8, 2.6);
      if (l > 0.05)
        this.shift(
          (q.x / l) * v * dt,
          (q.y / l) * v * dt,
          (q.z / l) * v * dt,
          Math.atan2(-q.x, -q.z),
          dt,
        );
      else this.shift(0, 0, 0, this.yaw, dt);
      return;
    }
    const was = v3();
    WhaleShark.at(this.a, was);
    this.a += (this.speed * dt) / 5.8;
    const now = WhaleShark.at(this.a, v3());
    this.shift(
      now.x - this.pos.x,
      now.y - this.pos.y,
      now.z - this.pos.z,
      Math.atan2(-(now.x - was.x), -(now.z - was.z)),
      dt,
    );
  }

  private shift(x: number, y: number, z: number, yaw: number, dt: number) {
    const d = clamp(turn(this.yaw, yaw), -0.6 * dt, 0.6 * dt);
    this.yaw += d;
    set(this.pos, this.pos.x + x, this.pos.y + y, this.pos.z + z);
    this.bank += (d / Math.max(dt, 1e-3) - this.bank) * Math.min(1, dt * 2);
    this.place(dt, x, y, z, d);
  }

  private place(dt: number, x = 0, y = 0, z = 0, d = 0) {
    if (!dt) {
      WhaleShark.at(this.a, this.pos);
      const q = WhaleShark.at(this.a + 0.01, v3());
      this.yaw = Math.atan2(-(q.x - this.pos.x), -(q.z - this.pos.z));
    }
    for (const { s, off } of this.parts) {
      const px = s.pos.x;
      const py = s.pos.y;
      const pz = s.pos.z;
      set(
        s.pos,
        this.pos.x + Math.sin(this.yaw) * off,
        this.pos.y,
        this.pos.z + Math.cos(this.yaw) * off,
      );
      s.m = matrix([0, this.yaw, 0]);
      if (dt) set(s.vel, (s.pos.x - px) / dt, (s.pos.y - py) / dt, (s.pos.z - pz) / dt);
      s.spin = dt ? d / dt : 0;
      void x;
      void y;
      void z;
    }
  }
}

export interface Gull {
  pos: V3;
  yaw: number;
  awake: number;
}
