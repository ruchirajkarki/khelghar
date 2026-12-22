/**
 * Proves how many of you a room needs. Used by the tests, not by the game.
 *
 * It plans for `k` caretakers acting together on a simplified room that is
 * always kinder than the real one: walking takes no time (except away from a
 * plate or a lever you were holding open yourself), nobody gets in the way,
 * jumps and throws reach at least as far as the real ones, and lifts wait
 * wherever you like. So if even this room can't be finished by `k`, the real
 * one can't. The tests also run random play through the real rules and check
 * that every place reached is one this model allows.
 */
import {
  BODY_H,
  BODY_W,
  COYOTE,
  FULL_CHARGE,
  GATE_DOWN,
  GRAVITY,
  ITEM,
  JUMP,
  JUMP_CARRYING,
  SET_DOWN,
  TILE,
  WALK,
} from "./constants";
import { type Def, isOn, ofKind, type Placed, parseRoom, type RoomDef } from "./room";
import { throwSpeed } from "./world";

/** The least time it takes to walk one tile. */
const STEP = Math.floor(TILE / WALK);

/** Steps from take-off until the feet drop below `rise` for good, or -1 if they never get there. */
function airtime(vy: number, rise: number): number {
  let y = 0;
  let last = rise <= 0 ? 0 : -1;
  let v = vy;
  for (let t = 1; t < 400; t++) {
    v -= GRAVITY;
    y += Math.max(v, -190);
    if (y >= rise) last = t;
    else if (v < 0) break;
  }
  return last;
}

/** Sideways reach (units) of a jump that ends `rows` higher, from `n` shoulders up. */
function jumpReach(rows: number, n: number, carrying: boolean): number {
  const vy = carrying ? JUMP_CARRYING : JUMP;
  const rise = rows * TILE - n * BODY_H;
  // Either off the very edge, or a few steps past it and a little lower.
  const edge = airtime(vy, rise);
  const late = airtime(vy, rise + (GRAVITY * COYOTE * (COYOTE - 1)) / 2);
  const steps = Math.max(edge < 0 ? -1 : edge + 2, late < 0 ? -1 : late + COYOTE + 1);
  return steps < 0 ? -1 : steps * WALK + BODY_W * (n + 1);
}

/** How far up a hop with a cog takes you. */
const HOP = (JUMP_CARRYING * JUMP_CARRYING) / (2 * GRAVITY);

interface Agent {
  /** The patch of floor it is on. */
  zone: number;
  /** Which plate it stands on, or -1. */
  plate: number;
  /** Levers it pulled last (bits): they don't stay open for it once it is too far away. */
  pulled: number;
  /** Cracked slabs it has crossed (bits). They have fallen, so it can't use them again. */
  crossed: number;
}
/** Where a cog is: held by an agent, on a plate, loose in a zone, seated or lost. */
type CogAt = { held: number } | { plate: number } | { zone: number } | "seated" | "lost";

interface State {
  agents: Agent[];
  cogs: CogAt[];
  sockets: number;
  flips: number;
  levers: number;
  /** For each pair of pans: where the first one is now, and the span it last moved through. */
  pans: { at: number; lo: number; hi: number }[];
}

export interface Verdict {
  solved: boolean;
  states: number;
  /** A sketch of the plan, for whoever designs the room. */
  plan: string[];
}

export class Planner {
  readonly room;
  private w: number;
  private h: number;
  private gates: Placed<Def<"gate">>[];
  /** gateAt[cell] = index of the gate there, or -1. */
  private gateAt: Int16Array;
  private decks: { part: Placed; cells: Set<number>; home: Set<number> }[] = [];
  /** deckAt[cell] = decks whose top can be level with the floor of this cell. */
  private deckAt = new Map<number, number[]>();
  private pairs: string[] = [];
  private plates: Placed<Def<"plate" | "flip">>[];
  private levers: Placed<Def<"lever">>[];
  private sockets: Placed<Def<"socket">>[];
  private exits: Placed<Def<"exit">>[];
  readonly zoneOf = new Map<number, number>();
  private zoneCells: number[][] = [];
  /** slabAt[cell] = the slab underfoot there, or nothing. */
  private slabAt = new Map<number, number>();
  private slabCount = 0;
  private towers: Set<number>;
  private farFromLever: Map<number, number>[] = [];

  constructor(def: RoomDef) {
    const room = parseRoom(def);
    this.room = room;
    this.w = room.w;
    this.h = room.h;
    this.gates = ofKind(room, "gate");
    this.gateAt = new Int16Array(this.w * this.h).fill(-1);
    this.gates.forEach((g, i) => {
      for (let y = g.y; y < g.y + g.h; y++)
        for (let x = g.x; x < g.x + g.w; x++) this.gateAt[y * this.w + x] = i;
    });
    this.plates = room.parts.filter(
      (p) => p.def.kind === "plate" || p.def.kind === "flip",
    ) as Placed<Def<"plate" | "flip">>[];
    this.levers = ofKind(room, "lever");
    this.sockets = ofKind(room, "socket");
    this.exits = ofKind(room, "exit");
    for (const p of room.parts) {
      const d = p.def;
      const path: [number, number][] = [];
      if (d.kind === "lift") {
        const n = Math.max(Math.abs(d.to[0]), Math.abs(d.to[1]));
        for (let k = 0; k <= n; k++) {
          const f = [Math.floor, Math.ceil];
          for (const r of f) path.push([r((d.to[0] * k) / n), r((d.to[1] * k) / n)]);
        }
      } else if (d.kind === "pan") {
        if (!this.pairs.includes(d.pair)) this.pairs.push(d.pair);
        for (let k = -d.drop; k <= d.drop; k++) path.push([0, k]);
      } else continue;
      const cells = new Set<number>();
      const home = new Set<number>();
      for (const [dx, dy] of path)
        for (let x = p.x; x < p.x + p.w; x++) {
          const y = p.y + 1 + dy;
          if (y < 0 || y >= this.h || x + dx < 0 || x + dx >= this.w) continue;
          const c = y * this.w + x + dx;
          cells.add(c);
          if (!dx && !dy) home.add(c);
        }
      this.decks.push({ part: p, cells, home });
      for (const c of cells) {
        const list = this.deckAt.get(c) ?? [];
        list.push(this.decks.length - 1);
        this.deckAt.set(c, list);
      }
    }
    for (const p of ofKind(room, "slab")) {
      for (let x = p.x; x < p.x + p.w; x++)
        this.slabAt.set(this.cell(x, p.y + p.h), this.slabCount);
      this.slabCount++;
    }
    this.findZones();
    this.towers = this.findTowers();
    for (const l of this.levers) this.farFromLever.push(this.distances(l));
  }

  private cell = (x: number, y: number) => y * this.w + x;
  private open(x: number, y: number) {
    return x >= 0 && x < this.w && y >= 0 && y < this.h && !this.room.solid[y][x];
  }
  private free(x: number, y: number) {
    return this.open(x, y) && !this.room.bars[y][x];
  }
  /** Stone underfoot. */
  private floor(x: number, y: number) {
    return this.free(x, y) && y > 0 && (this.room.solid[y - 1][x] || this.room.bars[y - 1][x]);
  }

  /**
   * Everything one leap (or a step) from cell c passes through, and where it
   * can end. `gate` says whether a gate can be passed.
   */
  private leap(
    c: number,
    n: number,
    carrying: boolean,
    gate: (g: number, dx: number) => boolean,
  ): number[] {
    const x0 = c % this.w;
    const y0 = (c - x0) / this.w;
    const seen = new Set([c]);
    const queue = [c];
    for (let q = 0; q < queue.length; q++) {
      const x = queue[q] % this.w;
      const y = (queue[q] - x) / this.w;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = x + dx;
        const ny = y + dy;
        const nc = this.cell(nx, ny);
        if (!this.free(nx, ny) || seen.has(nc)) continue;
        const g = this.gateAt[nc];
        if (g >= 0 && !gate(g, Math.abs(nx - x0))) continue;
        const reach = jumpReach(ny - y0, n, carrying);
        if (reach < 0 || (Math.abs(nx - x0) - 1) * TILE > reach) continue;
        seen.add(nc);
        queue.push(nc);
      }
    }
    return queue;
  }

  /** Patches of floor you can walk and jump around freely, both ways, with every gate shut. */
  private findZones() {
    const cells: number[] = [];
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) if (this.floor(x, y)) cells.push(this.cell(x, y));
    const next = new Map<number, Set<number>>();
    for (const c of cells)
      next.set(c, new Set(this.leap(c, 0, false, (g) => g === this.gateAt[c])));
    // Mutual reach through any number of steps.
    const reach = new Map<number, Set<number>>();
    for (const c of cells) {
      const seen = new Set([c]);
      const queue = [c];
      for (const at of queue)
        for (const to of next.get(at)!)
          if (!seen.has(to) && next.has(to)) {
            seen.add(to);
            queue.push(to);
          }
      reach.set(c, seen);
    }
    for (const c of cells) {
      if (this.zoneOf.has(c)) continue;
      const zone = this.zoneCells.length;
      const mine = cells.filter((o) => reach.get(c)!.has(o) && reach.get(o)!.has(c));
      for (const o of mine) this.zoneOf.set(o, zone);
      this.zoneCells.push(mine);
    }
    // Each deck is a patch of its own.
    for (const d of this.decks) this.zoneCells.push([...d.cells]);
  }
  private deckZone = (i: number) => this.zoneCells.length - this.decks.length + i;
  private isDeck = (zone: number) => zone >= this.zoneCells.length - this.decks.length;

  /** Steps from a lever to everywhere, with every door in the room open. */
  private distances(l: Placed): Map<number, number> {
    const best = new Map<number, number>();
    const queue: number[] = [];
    for (let y = l.y - 1; y <= l.y + 1; y++)
      for (let x = l.x - 1; x <= l.x + 1; x++)
        if (this.free(x, y)) {
          best.set(this.cell(x, y), 0);
          queue.push(this.cell(x, y));
        }
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q];
      const x = c % this.w;
      const y = (c - x) / this.w;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        if (!this.free(x + dx, y + dy)) continue;
        const nc = this.cell(x + dx, y + dy);
        const cost = best.get(c)! + (dx ? STEP : 0);
        if (cost >= (best.get(nc) ?? Number.POSITIVE_INFINITY)) continue;
        best.set(nc, cost);
        queue.push(nc);
      }
    }
    return best;
  }

  // ---------- signals ----------

  private weight(s: State, i: number) {
    return 1 + (s.cogs.some((c) => typeof c === "object" && "held" in c && c.held === i) ? 1 : 0);
  }

  private signals(s: State, without = -1): Set<string> {
    const on = new Set<string>();
    this.plates.forEach((p, k) => {
      if (p.def.kind === "flip") {
        if (s.flips & (1 << k)) on.add(p.def.signal);
        return;
      }
      let n = 0;
      s.agents.forEach((a, i) => {
        if (i !== without && a.plate === k) n += this.weight(s, i);
      });
      for (const c of s.cogs) if (typeof c === "object" && "plate" in c && c.plate === k) n++;
      if (n >= (p.def.need ?? 1)) on.add(p.def.signal);
    });
    this.sockets.forEach((p, k) => {
      if (s.sockets & (1 << k)) on.add(p.def.signal);
    });
    this.levers.forEach((p, k) => {
      if (s.levers & (1 << k)) on.add(p.def.signal);
    });
    return on;
  }

  /** Where the first pan of a pair ends up under this state's weights. */
  private panRest(s: State, k: number): number {
    const [a, b] = this.panDecks(k);
    const load = (deck: number) => {
      const zone = this.deckZone(deck);
      let n = 0;
      s.agents.forEach((g, i) => {
        if (g.zone === zone && g.plate < 0) n += this.weight(s, i);
      });
      for (const c of s.cogs) if (typeof c === "object" && "zone" in c && c.zone === zone) n++;
      return n;
    };
    const { drop } = this.decks[a].part.def as { drop: number };
    return Math.sign(load(b) - load(a)) * drop;
  }

  /** Let the pans swing to where the weights now put them. */
  private settle(s: State): State {
    s.pans = s.pans.map((pan, k) => {
      const at = this.panRest(s, k);
      if (at === pan.at) return pan;
      return { at, lo: Math.min(at, pan.lo), hi: Math.max(at, pan.hi) };
    });
    return s;
  }
  private panDecks(k: number): [number, number] {
    const both = this.decks
      .map((d, i) => ({ d, i }))
      .filter(({ d }) => d.part.def.kind === "pan" && d.part.def.pair === this.pairs[k]);
    return [both[0].i, both[1].i];
  }

  /** Cells a deck's top may be level with now. */
  private deckCells(s: State, i: number, on: Set<string>): Iterable<number> {
    const deck = this.decks[i];
    const d = deck.part.def;
    if (d.kind === "lift") return isOn(d.when, (x) => on.has(x)) ? deck.cells : deck.home;
    if (d.kind !== "pan") return [];
    const k = this.pairs.indexOf(d.pair);
    const first = this.panDecks(k)[0] === i;
    const { lo, hi } = s.pans[k];
    const cells: number[] = [];
    for (let off = lo; off <= hi; off++) {
      const y = deck.part.y + 1 + (first ? off : -off);
      for (let x = deck.part.x; x < deck.part.x + deck.part.w; x++)
        if (y >= 0 && y < this.h) cells.push(this.cell(x, y));
    }
    return cells;
  }

  // ---------- one caretaker's options ----------

  /** All cells agent i can stand on or pass through from where it is. */
  private roam(
    s: State,
    i: number,
    from: number[],
    before: Set<string>,
    after: Set<string>,
    /** A slab to do without. */
    missing = -1,
  ) {
    const me = s.agents[i];
    const slab = (c: number) => {
      const k = this.slabAt.get(c);
      return k !== undefined && k !== missing && !(me.crossed & (1 << k));
    };
    const carrying = this.weight(s, i) === 2;
    const touched = new Set<number>();
    const cost = new Map<number, number>();
    const standable = new Map<number, number[]>();
    const lingering = new Map<number, number[]>();
    this.decks.forEach((d, k) => {
      const now = new Set(this.deckCells(s, k, after));
      for (const c of now) standable.set(c, [...(standable.get(c) ?? []), k]);
      const def = d.part.def;
      if (def.kind === "lift")
        for (const c of this.deckCells(s, k, before))
          if (!now.has(c)) lingering.set(c, [...(lingering.get(c) ?? []), k]);
    });
    const mates = (c: number, decks: number[]) => {
      let n = 0;
      const x = c % this.w;
      s.agents.forEach((o, j) => {
        if (j === i) return;
        if (this.slabAt.has(c)) {
          // Two can cross together, one on the other's shoulders.
          if (o.zone === me.zone) n++;
        } else if (o.plate >= 0) {
          const p = this.plates[o.plate];
          if (o.zone === this.zoneOf.get(c) && x >= p.x - 1 && x <= p.x + p.w) n++;
        } else if (o.zone === this.zoneOf.get(c) || decks.some((k) => this.deckZone(k) === o.zone))
          n++;
      });
      // Nobody can jump as high as two heads: a stack like that takes a step up, or one more of you.
      return n >= 2 && !this.towers.has(c) ? n - 1 : n;
    };
    /** Can this agent get through gate g, `steps` after it let go of what it was holding? */
    const passes = (g: number, steps: number) => {
      const gate = this.gates[g];
      const open = (on: Set<string>) =>
        isOn(gate.def.when, (sig) => {
          if (!on.has(sig)) return false;
          const k = this.levers.findIndex((l) => l.def.signal === sig);
          if (k < 0 || !(me.pulled & (1 << k))) return true;
          const far = Math.min(
            ...[-1, 0, 1].map(
              (dx) => this.farFromLever[k].get(this.cell(gate.x + dx, gate.y)) ?? 1e9,
            ),
          );
          return far <= this.levers[k].def.ticks + 24;
        });
      if (open(after)) return true;
      // A trailing foot still holds the plate, and a leading one reaches the gate early.
      return open(before) && steps - 22 <= (gate.h * TILE) / GATE_DOWN;
    };
    const queue: number[] = [];
    const visit = (c: number, d: number) => {
      if (d >= (cost.get(c) ?? Number.POSITIVE_INFINITY)) return;
      cost.set(c, d);
      queue.push(c);
    };
    for (const c of from) visit(c, 0);
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q];
      const d = cost.get(c)!;
      const decks = standable.get(c) ?? [];
      const inside = this.gateAt[c];
      for (const to of this.leap(
        c,
        mates(c, decks),
        carrying,
        (g, dx) => g === inside || passes(g, d + STEP * dx),
      )) {
        touched.add(to);
        // A deck is only in one place at a time: riding it is dealt with below.
        if (
          !this.zoneOf.has(to) &&
          !this.zoneOf.has(c) &&
          c !== to &&
          this.deckAt.get(to)?.some((k) => this.deckAt.get(c)?.includes(k))
        )
          continue;
        // Two pans on one chain: in the time of a jump they can't have moved more than two tiles.
        if (decks.length && !this.zoneOf.has(c) && !this.zoneOf.has(to) && !this.inStep(c, to))
          continue;
        const cx = Math.abs((to % this.w) - (c % this.w)) * STEP;
        if (this.zoneOf.has(to) || standable.has(to) || slab(to)) visit(to, d + cx);
        else if (
          lingering
            .get(to)
            ?.some(
              (k) =>
                d + cx <=
                24 +
                  (Math.max(...(this.decks[k].part.def as { to: number[] }).to.map(Math.abs)) *
                    TILE) /
                    (this.decks[k].part.def as { speed: number }).speed,
            )
        )
          visit(to, d + cx);
      }
      // Riding: from one place on a lift to anywhere else it goes. (Riding a pan takes a move of its own.)
      for (const k of decks) {
        if (this.decks[k].part.def.kind === "pan") continue;
        for (const to of this.deckCells(s, k, after)) {
          touched.add(to);
          visit(to, d);
        }
      }
    }
    return { touched, stood: cost, standable };
  }

  /**
   * Where a stack of two can be with a third of you to climb it. It takes a
   * step up to climb onto two heads (or the spot where you all start, inside
   * each other). From there the stack can walk, if there is headroom.
   */
  private findTowers(): Set<number> {
    const { start } = this.room;
    const high = [...this.zoneOf.keys(), ...this.deckAt.keys()];
    const towers = new Set<number>(this.deckAt.keys());
    for (const c of this.zoneOf.keys()) {
      const x = c % this.w;
      const y = (c - x) / this.w;
      if (y === start.y && Math.abs(x - start.x) <= 1) towers.add(c);
      if (high.some((o) => Math.floor(o / this.w) > y && Math.abs((o % this.w) - x) <= 6))
        towers.add(c);
    }
    for (const c of towers) {
      const x = c % this.w;
      const y = (c - x) / this.w;
      // Walking, or carried across a gap on something.
      for (const dir of [1, -1])
        for (let k = 1; k <= 4; k++) {
          const nx = x + dir * k;
          if (![0, 1, 2].every((up) => this.free(nx, y + up))) break;
          let ny = y;
          while (ny > 0 && !this.floor(nx, ny)) ny--;
          if (this.floor(nx, ny)) towers.add(this.cell(nx, ny));
        }
    }
    return towers;
  }

  /** Could the pans be where c and to need them, one jump apart? */
  private inStep(c: number, to: number): boolean {
    const offs = (cell: number) =>
      (this.deckAt.get(cell) ?? []).flatMap((k) => {
        const { part } = this.decks[k];
        if (part.def.kind !== "pan") return [];
        const pair = this.pairs.indexOf(part.def.pair);
        const flip = this.panDecks(pair)[0] === k ? 1 : -1;
        return [{ pair, off: flip * (Math.floor(cell / this.w) - part.y - 1) }];
      });
    return offs(c).every((p) =>
      offs(to).every((q) => p.pair !== q.pair || Math.abs(p.off - q.off) <= 2),
    );
  }

  private cellsOf(s: State, a: Agent, on: Set<string>): number[] {
    if (a.plate >= 0) {
      const p = this.plates[a.plate];
      return Array.from({ length: p.w }, (_, k) => this.cell(p.x + k, p.y));
    }
    if (this.isDeck(a.zone))
      return [...this.deckCells(s, a.zone - (this.zoneCells.length - this.decks.length), on)];
    return this.zoneCells[a.zone];
  }

  private near(cells: Iterable<number>, p: Placed, up = 1) {
    for (const c of cells) {
      const x = c % this.w;
      const y = (c - x) / this.w;
      if (x >= p.x - 1 && x <= p.x + p.w && y >= p.y - up && y <= p.y + p.h - 1 + 1) return true;
    }
    return false;
  }

  /**
   * Every cell a cog let go at cell c can pass through. Each strength of throw
   * is followed step by step as a box big enough for every place in the cell
   * (and every height of a hop) it could have been thrown from.
   */
  private flight(c: number, mates: number, open: (g: number) => boolean): Set<number> {
    const x0 = c % this.w;
    const y0 = (c - x0) / this.w;
    const mask = this.gates.map((_, g) => (open(g) || g === this.gateAt[c] ? 1 : 0)).join("");
    const key = `${c}/${mates}/${mask}`;
    const known = this.flights.get(key);
    if (known) return known;
    const passable = (cell: number) => this.gateAt[cell] < 0 || mask[this.gateAt[cell]] === "1";
    const air = new Set([c]);
    for (const dir of [1, -1])
      for (let charge = SET_DOWN; charge <= FULL_CHARGE; charge++) {
        const { vx, vy } = throwSpeed(charge);
        let at = new Set([c]);
        let x = 0;
        let y = 0;
        for (let t = 1, v = vy; at.size && y > -this.h * TILE; t++) {
          v = Math.max(-190, v - GRAVITY);
          x += vx * dir;
          y += v;
          const xa = Math.floor((x0 * TILE - (BODY_W + ITEM) / 2 + x) / TILE);
          const xb = Math.floor(((x0 + 1) * TILE + (BODY_W + ITEM) / 2 + x) / TILE);
          const ya = Math.floor((y0 * TILE + 330 + y) / TILE);
          const yb = Math.floor((y0 * TILE + 330 + y + HOP + mates * BODY_H + ITEM) / TILE);
          const next = new Set<number>();
          const grow = [...at];
          for (const from of grow) {
            const fx = from % this.w;
            const fy = (from - fx) / this.w;
            for (let ny = fy - 1; ny <= fy + 1; ny++)
              for (let nx = fx - 1; nx <= fx + 1; nx++) {
                const n = this.cell(nx, ny);
                if (nx < xa || nx > xb || ny < ya || ny > yb || next.has(n)) continue;
                if (!this.open(nx, ny) || !passable(n)) continue;
                next.add(n);
                air.add(n);
                grow.push(n);
              }
          }
          at = next;
        }
      }
    // Then it drops; off a floor it bounces and rolls up to two tiles, off a wall it falls back as far.
    const best = new Map<number, number>();
    const shut = (x: number, y: number) => !this.open(x, y) || !passable(this.cell(x, y));
    const queue: [number, number][] = [...air].map((f) => [f, 2]);
    for (const [f, roll] of queue) {
      if ((best.get(f) ?? -1) >= roll) continue;
      best.set(f, roll);
      const x = f % this.w;
      const y = (f - x) / this.w;
      if (!shut(x, y - 1)) queue.push([this.cell(x, y - 1), roll]);
      if (roll < 2) continue;
      const stopped = shut(x, y - 1) || this.deckAt.has(f) || shut(x - 1, y) || shut(x + 1, y);
      for (const dx of stopped ? [1, -1] : [])
        for (let k = 1; k <= 2 && !shut(x + dx * k, y); k++)
          queue.push([this.cell(x + dx * k, y), 2 - k]);
    }
    const all = new Set(best.keys());
    this.flights.set(key, all);
    return all;
  }
  private flights = new Map<string, Set<number>>();

  /** Where a cog thrown (or dropped) by agent i can come to rest. */
  private *throws(s: State, i: number): Generator<{ at: CogAt; socket: number }> {
    const on = this.signals(s);
    const a = s.agents[i];
    const mates = s.agents.filter((o, j) => j !== i && o.zone === a.zone).length;
    const seen = new Set<string>();
    const reached = new Set<number>();
    const open = (g: number) => isOn(this.gates[g].def.when, (k) => on.has(k));
    for (const c of this.cellsOf(s, a, on)) {
      for (const f of this.flight(c, mates, open)) reached.add(f);
    }
    for (let k = 0; k < this.sockets.length; k++)
      if (!(s.sockets & (1 << k)) && reached.has(this.cell(this.sockets[k].x, this.sockets[k].y)))
        yield { at: "seated", socket: k };
    const land = function* (at: CogAt) {
      const key = JSON.stringify(at);
      if (!seen.has(key)) {
        seen.add(key);
        yield { at, socket: -1 };
      }
    };
    for (const f of reached) {
      const zone = this.zoneOf.get(f);
      if (zone !== undefined) yield* land({ zone });
      for (const k of this.deckAt.get(f) ?? []) yield* land({ zone: this.deckZone(k) });
      for (let k = 0; k < this.plates.length; k++) {
        const p = this.plates[k];
        if (f >= this.cell(p.x, p.y) && f < this.cell(p.x + p.w, p.y)) yield* land({ plate: k });
      }
    }
    // Someone standing by the flight path can catch it.
    s.agents.forEach((o, j) => {
      void j;
      for (const c of this.cellsOf(s, o, on)) {
        const x = c % this.w;
        const y = (c - x) / this.w;
        for (let dy = 0; dy <= 2; dy++)
          for (let dx = -1; dx <= 1; dx++)
            if (this.free(x + dx, y + dy) && reached.has(this.cell(x + dx, y + dy)))
              seen.add(`catch${o.zone}`);
      }
    });
    for (const o of s.agents) if (seen.has(`catch${o.zone}`)) yield* land({ zone: o.zone });
  }

  private *moves(s: State): Generator<{ next: State; say: string; win?: boolean }> {
    for (let i = 0; i < s.agents.length; i++) {
      const deck = s.agents[i].zone - (this.zoneCells.length - this.decks.length);
      const part = this.decks[deck]?.part;
      if (part?.def.kind !== "pan") {
        yield* this.movesOf(s, i, this.cellsOf(s, s.agents[i], this.signals(s)));
        continue;
      }
      // Getting off a pan: it can be done at any height the pan has been at, and from
      // that moment both pans swing towards where they rest without you.
      const pair = this.pairs.indexOf(part.def.pair);
      const flip = this.panDecks(pair)[0] === deck ? 1 : -1;
      const gone = s.agents.map((a, j) => (j === i ? { ...a, zone: -1 } : a));
      const rest = this.panRest({ ...s, agents: gone }, pair);
      for (let off = s.pans[pair].lo; off <= s.pans[pair].hi; off++) {
        const y = part.y + 1 + flip * off;
        const from: number[] = [];
        for (let x = part.x; x < part.x + part.w; x++)
          if (y >= 0 && y < this.h) from.push(this.cell(x, y));
        const pans = s.pans.slice();
        // A hop off it still weighs on it until you land: up to a tile further the old way.
        const { at } = s.pans[pair];
        const late = off + Math.sign(at - off) * Math.min(1, Math.abs(at - off));
        pans[pair] = { at, lo: Math.min(off, late, rest), hi: Math.max(off, late, rest) };
        yield* this.movesOf({ ...s, pans }, i, from);
      }
    }
  }

  private *movesOf(
    s: State,
    i: number,
    from: number[],
  ): Generator<{ next: State; say: string; win?: boolean }> {
    const copy = (): State => ({
      ...s,
      agents: s.agents.map((a) => ({ ...a })),
      cogs: s.cogs.map((c) => (typeof c === "object" ? { ...c } : c)),
    });
    const before = this.signals(s);
    {
      const a = s.agents[i];
      const held = s.cogs.findIndex((c) => typeof c === "object" && "held" in c && c.held === i);
      const after = a.plate >= 0 ? this.signals(s, i) : before;
      const { touched, stood, standable } = this.roam(s, i, from, before, after);
      for (const e of this.exits) {
        const open = isOn(e.def.when, (k) => after.has(k));
        for (let x = e.x; x < e.x + e.w && open; x++)
          for (let y = e.y; y < e.y + e.h; y++)
            if (touched.has(this.cell(x, y))) {
              yield { next: s, say: `${i} leaves`, win: true };
              return;
            }
      }
      // Slabs there was no way around have been stepped on, and are gone for this one.
      const without = Array.from({ length: this.slabCount }, (_, k) =>
        a.crossed & (1 << k) ? null : this.roam(s, i, from, before, after, k).stood,
      );
      const crossed = (cells: number[]) =>
        without.reduce(
          (bits, w, k) => (w && !cells.some((c) => w.has(c)) ? bits | (1 << k) : bits),
          a.crossed,
        );
      const inZone = (z: number) =>
        [...stood.keys()].filter(
          (c) => this.zoneOf.get(c) === z || standable.get(c)?.some((k) => this.deckZone(k) === z),
        );
      const zones = new Set<number>();
      for (const c of stood.keys()) {
        const z = this.zoneOf.get(c);
        if (z !== undefined) zones.add(z);
        for (const k of standable.get(c) ?? []) zones.add(this.deckZone(k));
      }
      for (const z of zones) {
        if (z === a.zone && a.plate < 0) continue;
        const next = copy();
        next.agents[i].zone = z;
        next.agents[i].plate = -1;
        next.agents[i].crossed = crossed(inZone(z));
        const deck = z - (this.zoneCells.length - this.decks.length);
        if (this.isDeck(z) && this.decks[deck].part.def.kind === "pan") {
          // It got on where the pan was then, and the pan moves on from there.
          const { part } = this.decks[deck];
          const pair = this.pairs.indexOf((part.def as { pair: string }).pair);
          const flip = this.panDecks(pair)[0] === deck ? 1 : -1;
          const rows = [...stood.keys()]
            .filter((c) => standable.get(c)?.includes(deck))
            .map((c) => flip * (Math.floor(c / this.w) - part.y - 1));
          next.pans = s.pans.slice();
          next.pans[pair] = { at: Number.NaN, lo: Math.min(...rows), hi: Math.max(...rows) };
        }
        yield { next, say: `${i} to ${this.where(z)}` };
      }
      for (let k = 0; k < this.plates.length; k++) {
        const p = this.plates[k];
        if (a.plate === k && p.def.kind === "plate") continue;
        const c = Array.from({ length: p.w }, (_, d) => this.cell(p.x + d, p.y)).find((q) =>
          stood.has(q),
        );
        if (c === undefined) continue;
        const next = copy();
        next.agents[i].zone = this.zoneOf.get(c) ?? a.zone;
        next.agents[i].plate = k;
        next.agents[i].crossed = crossed([c]);
        if (p.def.kind === "flip") next.flips ^= 1 << k;
        yield { next, say: `${i} onto plate ${p.letter}` };
      }
      for (let k = 0; k < this.levers.length; k++) {
        if (held >= 0 || !this.near(stood.keys(), this.levers[k])) continue;
        const next = copy();
        for (const o of next.agents) o.pulled &= ~(1 << k);
        next.agents[i].pulled |= 1 << k;
        next.levers |= 1 << k;
        // It has to be there to pull it.
        for (const c of stood.keys())
          if (this.near([c], this.levers[k])) {
            const zone = this.zoneOf.get(c) ?? standable.get(c)?.map(this.deckZone)[0];
            if (zone === undefined) continue;
            next.agents[i].zone = zone;
            next.agents[i].crossed = crossed([c]);
            break;
          }
        yield { next, say: `${i} pulls ${this.levers[k].letter}` };
      }
      if (held >= 0) {
        for (let k = 0; k < this.sockets.length; k++) {
          if (s.sockets & (1 << k) || !this.near(touched, this.sockets[k])) continue;
          const next = copy();
          next.cogs[held] = "seated";
          next.sockets |= 1 << k;
          yield { next, say: `${i} fills ${this.sockets[k].letter}` };
        }
        for (const { at, socket } of this.throws(s, i)) {
          const next = copy();
          next.cogs[held] = at;
          if (socket >= 0) next.sockets |= 1 << socket;
          yield { next, say: `${i} throws a cog: ${JSON.stringify(at)}` };
        }
      } else {
        for (let k = 0; k < s.cogs.length; k++) {
          const c = s.cogs[k];
          if (typeof c !== "object" || "held" in c) continue;
          const here =
            "zone" in c
              ? c.zone === a.zone
              : this.zoneOf.get(this.cell(this.plates[c.plate].x, this.plates[c.plate].y)) ===
                a.zone;
          if (!here) continue;
          const next = copy();
          next.cogs[k] = { held: i };
          yield { next, say: `${i} picks up a cog` };
        }
      }
    }
  }

  private where(zone: number) {
    if (this.isDeck(zone))
      return `deck ${this.decks[zone - this.zoneCells.length + this.decks.length].part.letter}`;
    const c = this.zoneCells[zone][0];
    return `(${c % this.w},${Math.floor(c / this.w)})`;
  }

  private key(s: State): string {
    // Which of you is which doesn't matter.
    const order = s.agents
      .map((a, i) => ({
        i,
        k: `${a.zone},${a.plate},${a.pulled},${a.crossed},${this.weight(s, i)}`,
      }))
      .sort((p, q) => (p.k < q.k ? -1 : p.k > q.k ? 1 : 0));
    const rank = new Map(order.map((o, r) => [o.i, r]));
    return JSON.stringify([
      order.map((o) => o.k),
      s.cogs.map((c) => (typeof c === "object" && "held" in c ? `h${rank.get(c.held)}` : c)),
      s.sockets,
      s.flips,
      s.levers,
      s.pans,
    ]);
  }

  /** Can `k` of you finish this room, on the kindest possible reading of the rules? */
  solve(k: number, limit = 400_000): Verdict {
    const { start } = this.room;
    const zone = this.zoneOf.get(this.cell(start.x, start.y));
    if (zone === undefined) throw new Error(`${this.room.def.id}: the start is in mid-air`);
    const first: State = {
      agents: Array.from({ length: k }, () => ({ zone, plate: -1, pulled: 0, crossed: 0 })),
      cogs: ofKind(this.room, "cog").map((c) => {
        const at = this.cell(c.x, c.y);
        const z = this.zoneOf.get(at) ?? this.deckAt.get(at)?.map(this.deckZone)[0];
        if (z === undefined) throw new Error(`${this.room.def.id}: a cog in mid-air`);
        return { zone: z };
      }),
      sockets: 0,
      flips: 0,
      levers: 0,
      pans: this.pairs.map(() => ({ at: 0, lo: 0, hi: 0 })),
    };
    const seen = new Set([this.key(first)]);
    const queue: { s: State; from: number; say: string }[] = [{ s: first, from: -1, say: "" }];
    for (let q = 0; q < queue.length; q++) {
      for (const { next, say, win } of this.moves(queue[q].s)) {
        if (win) {
          const plan = [say];
          for (let b = q; b > 0; b = queue[b].from) plan.unshift(queue[b].say);
          return { solved: true, states: seen.size, plan };
        }
        this.settle(next);
        const key = this.key(next);
        if (seen.has(key)) continue;
        seen.add(key);
        if (seen.size > limit) throw new Error(`${this.room.def.id}: too many states for ${k}`);
        queue.push({ s: next, from: q, say });
      }
    }
    return { solved: false, states: seen.size, plan: [] };
  }

  /** For the check against real play: may a caretaker who stood in one of `from` next stand at `to`? */
  allows(from: readonly number[], to: number, mates: number, carrying: boolean): boolean {
    return from.some((c) => {
      const n = mates >= 2 && !this.towers.has(c) ? mates - 1 : mates;
      return c === to || this.leap(c, n, carrying, () => true).includes(to);
    });
  }

  /** The same for a cog let go in one of `from`. */
  allowsCog(from: readonly number[], to: readonly number[], mates: number): boolean {
    return from.some((c) => {
      const flight = this.flight(c, mates, () => true);
      return to.some((t) => flight.has(t));
    });
  }
}
