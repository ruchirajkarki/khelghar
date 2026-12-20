/**
 * The Khukuri Kingdoms simulation. Everything advances in fixed 100 ms steps
 * (`step()`), and players change things only through `command()`, so the
 * same game can later run on a server for online play. No randomness after
 * the map is made, so a seed plus the list of commands replays a game.
 */
import {
  BUILDINGS,
  type BuildingKind,
  CARRY,
  type Cost,
  type Difficulty,
  DT,
  ERAS,
  type Era,
  type Faction,
  GATHER,
  HIGH,
  KINGDOM_HP,
  MISSION_WAVES,
  POP_MAX,
  QUEUE_MAX,
  RESOURCES,
  type Res,
  START_STOCK,
  type Stock,
  UNIT_NAMES,
  UNITS,
  type UnitKind,
  WAVE_SCALE,
} from "./data";
import { type GameMap, makeMap, type Pt, tileAt } from "./map";
import { findPath, free, type Grid, makeGrid, nearestFree, ringAround } from "./path";

export type Mode = "mission" | "skirmish";
export type PlayerId = 0 | 1;

export type Order =
  | { kind: "idle" }
  | { kind: "move"; x: number; y: number; attackMove: boolean }
  | { kind: "attack"; target: number; auto: boolean; home: Pt; resume: Order | null }
  | { kind: "gather"; res: "timber" | "stone"; tx: number; ty: number; phase: Phase }
  | { kind: "farm"; field: number; phase: Phase }
  | { kind: "build"; target: number };

type Phase = "go" | "work" | "drop";

export interface Unit {
  id: number;
  owner: PlayerId;
  kind: UnitKind;
  x: number;
  y: number;
  /** Position before the last step, for smooth drawing. */
  px: number;
  py: number;
  hp: number;
  maxHp: number;
  order: Order;
  path: Pt[] | null;
  pathKey: string;
  repathT: number;
  cooldown: number;
  carry: { res: Res; amount: number } | null;
  /** Facing, radians. */
  dir: number;
  /** Seconds since it last attacked (for drawing a swing). */
  swingT: number;
}

export type QueueItem = UnitKind | "era";

export interface Building {
  id: number;
  owner: PlayerId;
  kind: BuildingKind;
  tx: number;
  ty: number;
  size: number;
  hp: number;
  maxHp: number;
  done: boolean;
  progress: number;
  queue: QueueItem[];
  /** Seconds spent on the first queue item. */
  qTime: number;
  cooldown: number;
  rally: Pt | null;
}

export interface Player {
  faction: Faction;
  stock: Stock;
  era: Era;
  /** Totals for the end screen. */
  gathered: number;
  trained: number;
  lost: number;
  killed: number;
}

export type GameEvent =
  | {
      type: "shot";
      fx: number;
      fy: number;
      tx: number;
      ty: number;
      ranged: boolean;
      owner: PlayerId;
    }
  | { type: "die"; x: number; y: number; owner: PlayerId; unit: boolean }
  | { type: "built"; id: number; owner: PlayerId; kind: BuildingKind }
  | { type: "trained"; id: number; owner: PlayerId; kind: UnitKind }
  | { type: "era"; owner: PlayerId; era: Era }
  | { type: "deposit"; owner: PlayerId; res: Res; amount: number }
  | { type: "tile"; x: number; y: number }
  | { type: "wave"; index: number; count: number }
  | { type: "attacked"; owner: PlayerId; x: number; y: number }
  | { type: "end"; winner: PlayerId };

export type Command =
  /** Move; with attackMove the units fight whatever they meet on the way. */
  | { type: "move"; units: number[]; x: number; y: number; attackMove?: boolean }
  /** The one-tap command: attack an enemy, gather, farm, help build, or move. */
  | { type: "target"; units: number[]; x: number; y: number }
  | { type: "attack"; units: number[]; target: number }
  | { type: "build"; units: number[]; kind: BuildingKind; tx: number; ty: number }
  | { type: "train"; building: number; kind: UnitKind }
  | { type: "advance"; building: number }
  | { type: "cancel"; building: number }
  | { type: "rally"; building: number; x: number; y: number }
  | { type: "stop"; units: number[] };

export interface GameOptions {
  seed: number;
  mode: Mode;
  difficulty: Difficulty;
}

export interface Outcome {
  winner: PlayerId;
  reason: string;
}

const isBuilding = (e: Unit | Building): e is Building => "size" in e;

export function costText(c: Cost) {
  return RESOURCES.filter((r) => c[r])
    .map((r) => `${c[r]} ${r}`)
    .join(", ");
}

export class Game {
  readonly map: GameMap;
  readonly grid: Grid;
  readonly mode: Mode;
  readonly difficulty: Difficulty;
  readonly seed: number;
  time = 0;
  tick = 0;
  players: [Player, Player];
  units = new Map<number, Unit>();
  buildings = new Map<number, Building>();
  /** Events from the last step only. */
  events: GameEvent[] = [];
  outcome: Outcome | null = null;
  waveIndex = 0;
  private nextId = 1;
  /** Resource tiles nobody could walk to lately (cleared every minute). */
  private unreachable = new Set<number>();

  constructor(opts: GameOptions) {
    this.seed = opts.seed;
    this.mode = opts.mode;
    this.difficulty = opts.difficulty;
    this.map = makeMap(opts.seed);
    this.grid = makeGrid(this.map);
    const player = (faction: Faction): Player => ({
      faction,
      stock: { ...START_STOCK },
      era: 1,
      gathered: 0,
      trained: 0,
      lost: 0,
      killed: 0,
    });
    this.players = [player("hill"), player("company")];
    this.setup();
  }

  // ---------------------------------------------------------------- setup

  private setup() {
    const villages: PlayerId[] = this.mode === "skirmish" ? [0, 1] : [0];
    for (const p of villages) {
      const s = this.map.starts[p];
      const hall = this.place(p, "hall", s.x, s.y, true);
      const side = p === 0 ? 1 : -1;
      const f1 = this.place(p, "field", s.x + (side > 0 ? 4 : -3), s.y, true);
      const f2 = this.place(p, "field", s.x + (side > 0 ? 4 : -3), s.y + 2, true);
      const spots = ringAround(this.grid, hall.tx, hall.ty, 3, 3);
      const kinds: UnitKind[] = ["villager", "villager", "villager", "villager", "khukuri"];
      kinds.forEach((k, i) => {
        const t = spots[(i * 3) % spots.length];
        this.spawn(p, k, t.x + 0.5, t.y + 0.5);
      });
      const vill = [...this.units.values()].filter((u) => u.owner === p && u.kind === "villager");
      this.command(p, { type: "target", units: [vill[0].id], x: f1.tx + 1, y: f1.ty + 1 });
      this.command(p, { type: "target", units: [vill[1].id], x: f2.tx + 1, y: f2.ty + 1 });
      const wood = this.nearestTile(s.x + 1.5, s.y + 1.5, "forest", 14);
      if (wood)
        this.command(p, {
          type: "target",
          units: [vill[2].id, vill[3].id],
          x: wood.x + 0.5,
          y: wood.y + 0.5,
        });
    }
    if (this.mode === "mission") {
      // A watchtower already stands at the ridge pass.
      const pass = this.map.pass;
      for (const [dx, dy] of [
        [0, -2],
        [0, 2],
        [-1, -2],
        [-1, 2],
        [1, -3],
      ]) {
        if (this.canPlace("tower", pass.x + dx, pass.y + dy)) {
          this.place(0, "tower", pass.x + dx, pass.y + dy, true);
          break;
        }
      }
    }
  }

  // ---------------------------------------------------------------- queries

  stats(u: Unit) {
    return UNITS[u.kind];
  }

  unitName(owner: PlayerId, kind: UnitKind) {
    return UNIT_NAMES[this.players[owner].faction][kind];
  }

  get(id: number): Unit | Building | undefined {
    return this.units.get(id) ?? this.buildings.get(id);
  }

  elevAt(x: number, y: number) {
    return tileAt(this.map, Math.floor(x), Math.floor(y))?.elev ?? 0;
  }

  buildingElev(b: Building) {
    let e = 0;
    for (let y = b.ty; y < b.ty + b.size; y++)
      for (let x = b.tx; x < b.tx + b.size; x++) e = Math.max(e, this.elevAt(x, y));
    return e;
  }

  popUsed(p: PlayerId) {
    let n = 0;
    for (const u of this.units.values()) if (u.owner === p) n++;
    return n;
  }

  popCap(p: PlayerId) {
    let n = 0;
    for (const b of this.buildings.values())
      if (b.owner === p && b.done) n += BUILDINGS[b.kind].pop ?? 0;
    return Math.min(POP_MAX, n);
  }

  hall(p: PlayerId): Building | undefined {
    for (const b of this.buildings.values()) if (b.owner === p && b.kind === "hall") return b;
    return undefined;
  }

  canAfford(p: PlayerId, c: Cost) {
    return RESOURCES.every((r) => this.players[p].stock[r] >= (c[r] ?? 0));
  }

  missing(p: PlayerId, c: Cost): string | null {
    const r = RESOURCES.find((k) => this.players[p].stock[k] < (c[k] ?? 0));
    return r ? `Not enough ${r}` : null;
  }

  private pay(p: PlayerId, c: Cost) {
    for (const r of RESOURCES) this.players[p].stock[r] -= c[r] ?? 0;
  }

  private refund(p: PlayerId, c: Cost) {
    for (const r of RESOURCES) this.players[p].stock[r] += c[r] ?? 0;
  }

  /** Can a building of this kind go with its top-left at (tx, ty)? */
  canPlace(kind: BuildingKind, tx: number, ty: number) {
    const size = BUILDINGS[kind].size;
    for (let y = ty; y < ty + size; y++)
      for (let x = tx; x < tx + size; x++) {
        const t = tileAt(this.map, x, y);
        if (!t || t.terrain !== "grass") return false;
        if (this.buildingAtTile(x, y)) return false;
      }
    return true;
  }

  buildingAtTile(x: number, y: number): Building | undefined {
    for (const b of this.buildings.values())
      if (x >= b.tx && x < b.tx + b.size && y >= b.ty && y < b.ty + b.size) return b;
    return undefined;
  }

  /** The unit or building under a point (units first). */
  entityAt(x: number, y: number, radius = 0.5): Unit | Building | undefined {
    let best: Unit | undefined;
    let bd = radius;
    for (const u of this.units.values()) {
      const d = Math.hypot(u.x - x, u.y - y);
      if (d < bd) {
        bd = d;
        best = u;
      }
    }
    return best ?? this.buildingAtTile(Math.floor(x), Math.floor(y));
  }

  nearestTile(x: number, y: number, terrain: "forest" | "rock", maxR: number): Pt | null {
    let best: Pt | null = null;
    let bd = Infinity;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    for (let ty = y0 - maxR; ty <= y0 + maxR; ty++)
      for (let tx = x0 - maxR; tx <= x0 + maxR; tx++) {
        const t = tileAt(this.map, tx, ty);
        if (
          !t ||
          t.terrain !== terrain ||
          t.amount <= 0 ||
          this.unreachable.has(ty * this.map.w + tx)
        )
          continue;
        if (!ringAround(this.grid, tx, ty, 1, 1).length) continue;
        const d = Math.hypot(tx + 0.5 - x, ty + 0.5 - y);
        if (d < bd) {
          bd = d;
          best = { x: tx, y: ty };
        }
      }
    return best;
  }

  /** Seconds until the next mission wave, or null. */
  nextWaveIn(): number | null {
    if (this.mode !== "mission" || this.waveIndex >= MISSION_WAVES.length) return null;
    return Math.max(0, MISSION_WAVES[this.waveIndex].at - this.time);
  }

  // ---------------------------------------------------------------- making things

  private place(
    owner: PlayerId,
    kind: BuildingKind,
    tx: number,
    ty: number,
    done: boolean,
  ): Building {
    const s = BUILDINGS[kind];
    const b: Building = {
      id: this.nextId++,
      owner,
      kind,
      tx,
      ty,
      size: s.size,
      hp: done ? s.hp : 1,
      maxHp: s.hp,
      done,
      progress: done ? 1 : 0,
      queue: [],
      qTime: 0,
      cooldown: 0,
      rally: null,
    };
    this.buildings.set(b.id, b);
    if (!s.walkable)
      for (let y = ty; y < ty + s.size; y++)
        for (let x = tx; x < tx + s.size; x++) this.grid.blocked[y * this.grid.w + x] = 1;
    return b;
  }

  private spawn(owner: PlayerId, kind: UnitKind, x: number, y: number): Unit {
    const s = UNITS[kind];
    const hpMul = kind !== "villager" && this.players[owner].era >= 3 ? KINGDOM_HP : 1;
    const u: Unit = {
      id: this.nextId++,
      owner,
      kind,
      x,
      y,
      px: x,
      py: y,
      hp: s.hp * hpMul,
      maxHp: s.hp * hpMul,
      order: { kind: "idle" },
      path: null,
      pathKey: "",
      repathT: 0,
      cooldown: 0,
      carry: null,
      dir: owner === 0 ? 0 : Math.PI,
      swingT: 9,
    };
    this.units.set(u.id, u);
    return u;
  }

  // ---------------------------------------------------------------- commands

  /** Apply a player's command. Returns a short reason when it can't be done. */
  command(p: PlayerId, c: Command): string | null {
    if (this.outcome) return "The game is over";
    const mine = (ids: number[]) =>
      ids.map((id) => this.units.get(id)).filter((u): u is Unit => !!u && u.owner === p);
    switch (c.type) {
      case "move": {
        for (const [i, u] of mine(c.units).entries()) {
          const off = formationOffset(i);
          this.setOrder(u, {
            kind: "move",
            x: c.x + off.x,
            y: c.y + off.y,
            attackMove: !!c.attackMove,
          });
        }
        return null;
      }
      case "stop":
        for (const u of mine(c.units)) this.setOrder(u, { kind: "idle" });
        return null;
      case "attack": {
        const t = this.get(c.target);
        if (!t || t.owner === p) return "Pick an enemy";
        for (const u of mine(c.units))
          this.setOrder(u, {
            kind: "attack",
            target: t.id,
            auto: false,
            home: { x: u.x, y: u.y },
            resume: null,
          });
        return null;
      }
      case "target":
        return this.smartTarget(p, mine(c.units), c.x, c.y);
      case "build": {
        const s = BUILDINGS[c.kind];
        if (c.kind === "hall") return "You already have a village hall";
        if (s.era > this.players[p].era) return `Needs the ${ERAS[s.era].name.toLowerCase()} era`;
        const builders = mine(c.units).filter((u) => u.kind === "villager");
        if (!builders.length) return "Pick a villager to build";
        if (!this.canPlace(c.kind, c.tx, c.ty)) return "Can't build there";
        const miss = this.missing(p, s.cost);
        if (miss) return miss;
        this.pay(p, s.cost);
        const b = this.place(p, c.kind, c.tx, c.ty, false);
        this.pushOut(b);
        for (const u of builders) this.setOrder(u, { kind: "build", target: b.id });
        return null;
      }
      case "train": {
        const b = this.buildings.get(c.building);
        if (!b || b.owner !== p || !b.done) return "Not ready";
        const s = BUILDINGS[b.kind];
        if (!s.trains?.includes(c.kind)) return "Can't train that here";
        const us = UNITS[c.kind];
        if (us.era > this.players[p].era) return `Needs the ${ERAS[us.era].name.toLowerCase()} era`;
        if (b.queue.length >= QUEUE_MAX) return "The queue is full";
        if (b.queue.includes("era")) return "Busy moving to the next era";
        const miss = this.missing(p, us.cost);
        if (miss) return miss;
        this.pay(p, us.cost);
        b.queue.push(c.kind);
        return null;
      }
      case "advance": {
        const b = this.buildings.get(c.building);
        const pl = this.players[p];
        if (!b || b.owner !== p || b.kind !== "hall" || !b.done) return "Use the village hall";
        if (pl.era >= 3) return "Already a kingdom";
        if (b.queue.length) return "Finish training first";
        const next = (pl.era + 1) as Era;
        const miss = this.missing(p, ERAS[next].cost);
        if (miss) return miss;
        this.pay(p, ERAS[next].cost);
        b.queue.push("era");
        return null;
      }
      case "cancel": {
        const b = this.buildings.get(c.building);
        if (!b || b.owner !== p || !b.queue.length) return null;
        const item = b.queue.pop()!;
        if (!b.queue.length) b.qTime = 0;
        this.refund(
          p,
          item === "era" ? ERAS[(this.players[p].era + 1) as Era].cost : UNITS[item].cost,
        );
        return null;
      }
      case "rally": {
        const b = this.buildings.get(c.building);
        if (!b || b.owner !== p) return null;
        b.rally = { x: c.x, y: c.y };
        return null;
      }
    }
  }

  private smartTarget(p: PlayerId, units: Unit[], x: number, y: number): string | null {
    if (!units.length) return null;
    const hit = this.entityAt(x, y, 0.6);
    if (hit && hit.owner !== p) {
      for (const u of units)
        this.setOrder(u, {
          kind: "attack",
          target: hit.id,
          auto: false,
          home: { x: u.x, y: u.y },
          resume: null,
        });
      return null;
    }
    const tile = tileAt(this.map, Math.floor(x), Math.floor(y));
    const soldiers: Unit[] = [];
    let i = 0;
    for (const u of units) {
      if (u.kind !== "villager") {
        soldiers.push(u);
        continue;
      }
      if (hit && isBuilding(hit) && hit.owner === p) {
        if (!hit.done) this.setOrder(u, { kind: "build", target: hit.id });
        else if (hit.kind === "field") this.farm(u, hit);
        else if (u.carry && BUILDINGS[hit.kind].dropoff?.includes(u.carry.res))
          this.setOrder(u, { kind: "gather", res: "timber", tx: -1, ty: -1, phase: "drop" });
        else this.moveNear(u, x, y, i++);
      } else if (
        tile &&
        (tile.terrain === "forest" || tile.terrain === "rock") &&
        tile.amount > 0
      ) {
        this.setOrder(u, {
          kind: "gather",
          res: tile.terrain === "forest" ? "timber" : "stone",
          tx: Math.floor(x),
          ty: Math.floor(y),
          phase: "go",
        });
      } else this.moveNear(u, x, y, i++);
    }
    for (const u of soldiers) this.moveNear(u, x, y, i++);
    return null;
  }

  private moveNear(u: Unit, x: number, y: number, i: number) {
    const off = formationOffset(i);
    this.setOrder(u, { kind: "move", x: x + off.x, y: y + off.y, attackMove: false });
  }

  private farm(u: Unit, field: Building) {
    const taken = this.farmerOf(field);
    let target: Building | undefined = field;
    if (taken && taken.id !== u.id) {
      target = undefined;
      let bd = 12;
      for (const b of this.buildings.values()) {
        if (b.owner !== u.owner || b.kind !== "field" || !b.done || this.farmerOf(b)) continue;
        const d = Math.hypot(b.tx + 1 - u.x, b.ty + 1 - u.y);
        if (d < bd) {
          bd = d;
          target = b;
        }
      }
    }
    if (target)
      this.setOrder(u, {
        kind: "farm",
        field: target.id,
        phase: u.carry && u.carry.res !== "rice" ? "drop" : "go",
      });
    else this.moveNear(u, field.tx + 1, field.ty + 1, 0);
  }

  farmerOf(field: Building): Unit | undefined {
    for (const u of this.units.values())
      if (u.order.kind === "farm" && u.order.field === field.id) return u;
    return undefined;
  }

  private setOrder(u: Unit, o: Order) {
    u.order = o;
    u.path = null;
    u.pathKey = "";
  }

  // ---------------------------------------------------------------- the step

  step() {
    this.events = [];
    if (this.outcome) return;
    this.tick++;
    this.time = this.tick * DT;
    if (this.tick % 600 === 0) this.unreachable.clear();
    for (const u of this.units.values()) {
      u.px = u.x;
      u.py = u.y;
    }
    if (this.mode === "mission") this.runWaves();
    for (const b of [...this.buildings.values()]) this.updateBuilding(b);
    for (const u of [...this.units.values()]) if (this.units.has(u.id)) this.updateUnit(u);
    this.separate();
    this.checkEnd();
  }

  private runWaves() {
    const w = MISSION_WAVES[this.waveIndex];
    if (!w || this.time < w.at) return;
    const scale = WAVE_SCALE[this.difficulty];
    const k = Math.max(1, Math.round(w.khukuri * scale));
    const a = Math.round(w.archer * scale);
    const hall = this.hall(0);
    const goal = hall ? { x: hall.tx + 1.5, y: hall.ty + 1.5 } : { x: 8, y: 18 };
    const sp = this.map.spawn;
    const list: UnitKind[] = [...Array(k).fill("khukuri"), ...Array(a).fill("archer")];
    list.forEach((kind, i) => {
      const t = nearestFree(this.grid, sp.x - 1 - (i % 3), sp.y - 1 + (((i / 3) | 0) % 4), 6);
      if (!t) return;
      const u = this.spawn(1, kind, t.x + 0.5, t.y + 0.5);
      this.setOrder(u, { kind: "move", x: goal.x, y: goal.y, attackMove: true });
    });
    this.events.push({ type: "wave", index: this.waveIndex, count: list.length });
    this.waveIndex++;
  }

  private updateBuilding(b: Building) {
    if (!this.buildings.has(b.id) || !b.done) return;
    const s = BUILDINGS[b.kind];
    const pl = this.players[b.owner];
    if (s.salt) pl.stock.salt += s.salt * DT;
    if (s.heal) {
      for (const u of this.units.values())
        if (
          u.owner === b.owner &&
          u.hp < u.maxHp &&
          Math.hypot(u.x - (b.tx + b.size / 2), u.y - (b.ty + b.size / 2)) <= s.heal.radius
        )
          u.hp = Math.min(u.maxHp, u.hp + s.heal.rate * DT);
    }
    if (s.shoots) {
      b.cooldown -= DT;
      if (b.cooldown <= 0) {
        const be = this.buildingElev(b);
        let best: Unit | undefined;
        let bd = Infinity;
        for (const u of this.units.values()) {
          if (u.owner === b.owner) continue;
          const d = distToRect(u.x, u.y, b);
          const reach =
            s.shoots.range +
            Math.min(2, Math.max(0, be - this.elevAt(u.x, u.y))) * HIGH.rangePerLevel;
          if (d <= reach && d < bd) {
            bd = d;
            best = u;
          }
        }
        if (best) {
          b.cooldown = s.shoots.cooldown;
          const dmg = s.shoots.attack * rangedMul(be - this.elevAt(best.x, best.y));
          this.events.push({
            type: "shot",
            fx: b.tx + b.size / 2,
            fy: b.ty + b.size / 2 - 0.6,
            tx: best.x,
            ty: best.y,
            ranged: true,
            owner: b.owner,
          });
          this.damage(best, dmg, b.owner);
        }
      }
    }
    if (b.queue.length) {
      const item = b.queue[0];
      const need = item === "era" ? ERAS[(pl.era + 1) as Era].researchS : UNITS[item].trainS;
      if (b.qTime < need) b.qTime += DT;
      if (b.qTime >= need) {
        if (item === "era") {
          b.queue.shift();
          b.qTime = 0;
          pl.era = Math.min(3, pl.era + 1) as Era;
          if (pl.era === 3)
            for (const u of this.units.values())
              if (u.owner === b.owner && u.kind !== "villager") {
                u.maxHp = UNITS[u.kind].hp * KINGDOM_HP;
                u.hp *= KINGDOM_HP;
              }
          this.events.push({ type: "era", owner: b.owner, era: pl.era });
        } else if (this.popUsed(b.owner) < this.popCap(b.owner)) {
          b.queue.shift();
          b.qTime = 0;
          const near = b.rally ?? { x: b.tx + b.size + 1, y: b.ty + b.size + 1 };
          const ring = ringAround(this.grid, b.tx, b.ty, b.size, b.size);
          ring.sort(
            (p1, p2) =>
              Math.hypot(p1.x - near.x, p1.y - near.y) - Math.hypot(p2.x - near.x, p2.y - near.y),
          );
          const t = ring[0] ?? { x: b.tx + b.size, y: b.ty + b.size };
          const u = this.spawn(b.owner, item, t.x + 0.5, t.y + 0.5);
          pl.trained++;
          this.events.push({ type: "trained", id: u.id, owner: b.owner, kind: item });
          if (b.rally) this.smartTarget(b.owner, [u], b.rally.x, b.rally.y);
        }
      }
    }
  }

  private updateUnit(u: Unit) {
    const s = UNITS[u.kind];
    u.cooldown -= DT;
    u.swingT += DT;
    const o = u.order;
    switch (o.kind) {
      case "idle": {
        if (u.kind !== "villager" && (this.tick + u.id) % 5 === 0) {
          const e = this.findEnemy(u, s.sight);
          if (e)
            this.setOrder(u, {
              kind: "attack",
              target: e.id,
              auto: true,
              home: { x: u.x, y: u.y },
              resume: null,
            });
        }
        return;
      }
      case "move": {
        if (o.attackMove && (this.tick + u.id) % 5 === 0) {
          const e = this.findEnemy(u, s.sight);
          if (e) {
            this.setOrder(u, {
              kind: "attack",
              target: e.id,
              auto: true,
              home: { x: u.x, y: u.y },
              resume: o,
            });
            return;
          }
        }
        const gx = Math.floor(o.x);
        const gy = Math.floor(o.y);
        const goal = free(this.grid, gx, gy)
          ? { x: gx, y: gy }
          : nearestFree(this.grid, o.x, o.y, 4);
        if (!goal) return this.setOrder(u, { kind: "idle" });
        const exact =
          goal.x === gx && goal.y === gy
            ? { x: o.x, y: o.y }
            : { x: goal.x + 0.5, y: goal.y + 0.5 };
        const done = this.walk(u, [goal], `m${goal.x},${goal.y}`, exact);
        if (done === "arrived" || done === "stuck") this.setOrder(u, { kind: "idle" });
        return;
      }
      case "attack":
        return this.updateAttack(u, o);
      case "gather":
      case "farm":
        return this.updateGather(u, o);
      case "build": {
        const b = this.buildings.get(o.target);
        if (!b || b.done) {
          if (b && b.kind === "field" && !this.farmerOf(b)) return this.farm(u, b);
          return this.afterBuild(u);
        }
        if (distToRect(u.x, u.y, b) > 0.95) {
          const r = this.walk(u, ringAround(this.grid, b.tx, b.ty, b.size, b.size), `b${b.id}`);
          if (r === "stuck") this.setOrder(u, { kind: "idle" });
          return;
        }
        u.dir = Math.atan2(b.ty + b.size / 2 - u.y, b.tx + b.size / 2 - u.x);
        u.swingT = (this.tick % 8) * DT;
        const s2 = BUILDINGS[b.kind];
        b.progress = Math.min(1, b.progress + DT / s2.buildS);
        b.hp = Math.min(b.maxHp, b.hp + (b.maxHp * DT) / s2.buildS);
        if (b.progress >= 1) {
          b.done = true;
          this.events.push({ type: "built", id: b.id, owner: b.owner, kind: b.kind });
        }
        return;
      }
    }
  }

  /** After building: villagers go back to work if something is near. */
  private afterBuild(u: Unit) {
    this.setOrder(u, { kind: "idle" });
  }

  private updateAttack(u: Unit, o: Extract<Order, { kind: "attack" }>) {
    const s = UNITS[u.kind];
    const t = this.get(o.target);
    const back = () => this.setOrder(u, o.resume ?? { kind: "idle" });
    if (!t || t.hp <= 0) {
      // Look for the next enemy close by before giving up.
      const e = u.kind !== "villager" ? this.findEnemy(u, s.sight) : undefined;
      if (e) return this.setOrder(u, { ...o, target: e.id });
      return back();
    }
    const tb = isBuilding(t);
    const d = tb ? distToRect(u.x, u.y, t) : Math.hypot(t.x - u.x, t.y - u.y);
    const myE = this.elevAt(u.x, u.y);
    const tE = tb ? this.buildingElev(t) : this.elevAt(t.x, t.y);
    const reach =
      s.range + (s.ranged ? Math.min(2, Math.max(0, myE - tE)) * HIGH.rangePerLevel : 0);
    if (o.auto && Math.hypot(u.x - o.home.x, u.y - o.home.y) > s.sight + 5) return back();
    if (d <= reach + 0.05) {
      u.path = null;
      u.pathKey = "";
      const tx = tb ? t.tx + t.size / 2 : t.x;
      const ty = tb ? t.ty + t.size / 2 : t.y;
      u.dir = Math.atan2(ty - u.y, tx - u.x);
      if (u.cooldown <= 0) {
        u.cooldown = s.cooldown;
        u.swingT = 0;
        let dmg = s.attack * (tb ? 1 : (s.bonus?.[t.kind] ?? 1));
        dmg *= s.ranged ? rangedMul(myE - tE) : meleeMul(myE - tE);
        if (tb && s.ranged) dmg *= 0.35;
        this.events.push({
          type: "shot",
          fx: u.x,
          fy: u.y,
          tx,
          ty,
          ranged: s.ranged,
          owner: u.owner,
        });
        this.damage(t, dmg, u.owner);
      }
      return;
    }
    // Re-pick a closer target now and then when this one is far.
    if (o.auto && (this.tick + u.id) % 10 === 0) {
      const e = this.findEnemy(u, Math.min(d - 0.5, s.sight));
      if (e && e.id !== t.id) return this.setOrder(u, { ...o, target: e.id });
    }
    const goals = tb
      ? ringAround(this.grid, t.tx, t.ty, t.size, t.size)
      : s.ranged
        ? [{ x: Math.floor(t.x), y: Math.floor(t.y) }]
        : ringAround(this.grid, Math.floor(t.x), Math.floor(t.y), 1, 1).concat([
            { x: Math.floor(t.x), y: Math.floor(t.y) },
          ]);
    const key = tb ? `a${t.id}` : `a${t.id}:${Math.floor(t.x)},${Math.floor(t.y)}`;
    const r = this.walk(u, goals, key, tb ? undefined : { x: t.x, y: t.y });
    if (r === "stuck") back();
  }

  private updateGather(u: Unit, o: Extract<Order, { kind: "gather" | "farm" }>) {
    const res: Res = o.kind === "farm" ? "rice" : o.res;
    if (u.carry && u.carry.res !== res && o.phase !== "drop") o.phase = "drop";
    if (o.phase === "drop") {
      if (!u.carry || u.carry.amount <= 0) {
        u.carry = null;
        if (o.kind === "gather" && o.tx < 0) return this.setOrder(u, { kind: "idle" });
        o.phase = "go";
        return;
      }
      const drop = this.nearestDropoff(u, u.carry.res);
      if (!drop) return this.setOrder(u, { kind: "idle" });
      if (distToRect(u.x, u.y, drop) <= 0.95) {
        const pl = this.players[u.owner];
        pl.stock[u.carry.res] += u.carry.amount;
        pl.gathered += u.carry.amount;
        this.events.push({
          type: "deposit",
          owner: u.owner,
          res: u.carry.res,
          amount: u.carry.amount,
        });
        u.carry = null;
        if (o.kind === "gather" && o.tx < 0) return this.setOrder(u, { kind: "idle" });
        o.phase = "go";
        u.path = null;
        u.pathKey = "";
        return;
      }
      const r = this.walk(
        u,
        ringAround(this.grid, drop.tx, drop.ty, drop.size, drop.size),
        `d${drop.id}`,
      );
      if (r === "stuck") this.setOrder(u, { kind: "idle" });
      return;
    }
    if ((u.carry?.amount ?? 0) >= CARRY) {
      o.phase = "drop";
      u.path = null;
      return;
    }
    if (o.kind === "farm") {
      const f = this.buildings.get(o.field);
      if (!f || !f.done) {
        if (u.carry) o.phase = "drop";
        else this.setOrder(u, { kind: "idle" });
        return;
      }
      const cx = f.tx + 1;
      const cy = f.ty + 1;
      if (Math.hypot(u.x - cx, u.y - cy) > 0.8) {
        const r = this.walkStraightish(u, { x: cx, y: cy }, `f${f.id}`, [
          { x: f.tx, y: f.ty },
          { x: f.tx + 1, y: f.ty + 1 },
        ]);
        if (r === "stuck") this.setOrder(u, { kind: "idle" });
        return;
      }
      this.work(u, "rice", GATHER.rice);
      return;
    }
    const t = tileAt(this.map, o.tx, o.ty);
    if (!t || t.amount <= 0 || (t.terrain !== "forest" && t.terrain !== "rock")) {
      const next = this.nearestTile(
        o.tx + 0.5,
        o.ty + 0.5,
        o.res === "timber" ? "forest" : "rock",
        7,
      );
      if (next) {
        o.tx = next.x;
        o.ty = next.y;
        u.path = null;
        u.pathKey = "";
      } else if (u.carry) o.phase = "drop";
      else this.setOrder(u, { kind: "idle" });
      return;
    }
    const d = distToRect(u.x, u.y, { tx: o.tx, ty: o.ty, size: 1 });
    if (d > 0.95) {
      const r = this.walk(u, ringAround(this.grid, o.tx, o.ty, 1, 1), `g${o.tx},${o.ty}`);
      if (r === "stuck") {
        // Can't get there: try the nearest other tile once, else stop.
        this.unreachable.add(o.ty * this.map.w + o.tx);
        const next = this.nearestTile(u.x, u.y, o.res === "timber" ? "forest" : "rock", 6);
        if (next && !u.pathKey.startsWith("retry")) {
          o.tx = next.x;
          o.ty = next.y;
          u.path = null;
          u.pathKey = "retry";
        } else this.setOrder(u, { kind: "idle" });
      }
      return;
    }
    u.dir = Math.atan2(o.ty + 0.5 - u.y, o.tx + 0.5 - u.x);
    const took = this.work(u, o.res, GATHER[o.res]);
    t.amount -= took;
    if (t.amount <= 0) {
      t.amount = 0;
      t.terrain = "grass";
      this.grid.blocked[o.ty * this.grid.w + o.tx] = this.buildingAtTile(o.tx, o.ty) ? 1 : 0;
      this.events.push({ type: "tile", x: o.tx, y: o.ty });
    }
  }

  private work(u: Unit, res: Res, rate: number) {
    if (!u.carry || u.carry.res !== res) u.carry = { res, amount: 0 };
    const took = Math.min(rate * DT, CARRY - u.carry.amount);
    u.carry.amount += took;
    u.swingT = (this.tick % 10) * DT;
    return took;
  }

  private nearestDropoff(u: Unit, res: Res): Building | undefined {
    let best: Building | undefined;
    let bd = Infinity;
    for (const b of this.buildings.values()) {
      if (b.owner !== u.owner || !b.done || !BUILDINGS[b.kind].dropoff?.includes(res)) continue;
      const d = distToRect(u.x, u.y, b);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    return best;
  }

  private findEnemy(u: Unit, range: number): Unit | Building | undefined {
    let best: Unit | Building | undefined;
    let bd = Infinity;
    for (const e of this.units.values()) {
      if (e.owner === u.owner) continue;
      const d = Math.hypot(e.x - u.x, e.y - u.y) - (e.kind === "villager" ? 0 : 0.5);
      if (d <= range && d < bd) {
        bd = d;
        best = e;
      }
    }
    if (best) return best;
    for (const b of this.buildings.values()) {
      if (b.owner === u.owner) continue;
      const d = distToRect(u.x, u.y, b) + (BUILDINGS[b.kind].shoots ? 0 : 1);
      if (d <= range && d < bd) {
        bd = d;
        best = b;
      }
    }
    return best;
  }

  private damage(t: Unit | Building, dmg: number, by: PlayerId) {
    t.hp -= dmg;
    if (!isBuilding(t)) {
      // Idle soldiers that are hit fight back.
      if (t.kind !== "villager" && t.order.kind === "idle") {
        const a = this.findEnemy(t, UNITS[t.kind].sight + 3);
        if (a)
          this.setOrder(t, {
            kind: "attack",
            target: a.id,
            auto: true,
            home: { x: t.x, y: t.y },
            resume: null,
          });
      }
      if ((this.tick + t.id) % 30 === 0)
        this.events.push({ type: "attacked", owner: t.owner, x: t.x, y: t.y });
    } else if ((this.tick + t.id) % 30 === 0)
      this.events.push({ type: "attacked", owner: t.owner, x: t.tx + 1, y: t.ty + 1 });
    if (t.hp > 0) return;
    this.players[by].killed++;
    this.players[t.owner].lost++;
    if (isBuilding(t)) {
      this.buildings.delete(t.id);
      const s = BUILDINGS[t.kind];
      if (!s.walkable)
        for (let y = t.ty; y < t.ty + t.size; y++)
          for (let x = t.tx; x < t.tx + t.size; x++) {
            const tile = tileAt(this.map, x, y)!;
            this.grid.blocked[y * this.grid.w + x] = tile.terrain === "grass" ? 0 : 1;
          }
      this.events.push({
        type: "die",
        x: t.tx + t.size / 2,
        y: t.ty + t.size / 2,
        owner: t.owner,
        unit: false,
      });
    } else {
      this.units.delete(t.id);
      this.events.push({ type: "die", x: t.x, y: t.y, owner: t.owner, unit: true });
    }
  }

  /**
   * Walk toward any goal tile. `exact` is a point to finish on once on the
   * last tile. Returns "walking", "arrived" or "stuck".
   */
  private walk(u: Unit, goals: Pt[], key: string, exact?: Pt): "walking" | "arrived" | "stuck" {
    const next = u.path?.[0];
    const nextBlocked = !!next && !free(this.grid, Math.floor(next.x), Math.floor(next.y));
    if (u.pathKey !== key || !u.path || nextBlocked) {
      const from = nearestFree(this.grid, u.x, u.y, 3) ?? {
        x: Math.floor(u.x),
        y: Math.floor(u.y),
      };
      const p = findPath(this.grid, from, goals);
      u.pathKey = key;
      if (!p) {
        u.path = null;
        return "stuck";
      }
      u.path = p;
    }
    const path = u.path!;
    if (path.length) {
      if (this.stepToward(u, path[0].x, path[0].y)) path.shift();
      if (path.length) return "walking";
    }
    const fx = Math.floor(u.x);
    const fy = Math.floor(u.y);
    if (!goals.some((g) => g.x === fx && g.y === fy)) {
      // The path ended short of the goal (no way through). Try again later.
      u.repathT -= DT;
      if (u.repathT > 0) return "walking";
      u.repathT = 1.5;
      u.path = null;
      return goals.length &&
        Math.min(...goals.map((g) => Math.hypot(g.x + 0.5 - u.x, g.y + 0.5 - u.y))) < 1.2
        ? "arrived"
        : "stuck";
    }
    if (!exact) return "arrived";
    if (Math.hypot(exact.x - u.x, exact.y - u.y) < 0.1) return "arrived";
    this.stepToward(u, exact.x, exact.y);
    return "walking";
  }

  /** Walk to a point inside a walkable area (a field). */
  private walkStraightish(u: Unit, to: Pt, key: string, area: Pt[]) {
    const goals: Pt[] = [];
    for (let y = area[0].y; y <= area[1].y; y++)
      for (let x = area[0].x; x <= area[1].x; x++) goals.push({ x, y });
    return this.walk(u, goals, key, to);
  }

  /** Move one step toward (x, y). True when it gets there. */
  private stepToward(u: Unit, x: number, y: number) {
    const dx = x - u.x;
    const dy = y - u.y;
    const d = Math.hypot(dx, dy);
    const here = this.elevAt(u.x, u.y);
    const there = this.elevAt(x, y);
    const speed = UNITS[u.kind].speed * (there > here ? HIGH.climbSlow : 1) * DT;
    if (d > 0.001) u.dir = Math.atan2(dy, dx);
    if (d <= speed) {
      u.x = x;
      u.y = y;
      return true;
    }
    u.x += (dx / d) * speed;
    u.y += (dy / d) * speed;
    return false;
  }

  /** Units push each other apart a little, and out of buildings. */
  private separate() {
    const list = [...this.units.values()];
    const R = 0.55;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (Math.abs(dx) > R || Math.abs(dy) > R) continue;
        const d = Math.hypot(dx, dy);
        if (d >= R) continue;
        const push = ((R - d) / 2) * 0.5;
        const nx = d > 0.0001 ? dx / d : Math.cos(a.id + b.id);
        const ny = d > 0.0001 ? dy / d : Math.sin(a.id + b.id);
        const aStill = a.order.kind !== "move";
        const bStill = b.order.kind !== "move";
        const wa = aStill && !bStill ? 0.3 : 1;
        const wb = bStill && !aStill ? 0.3 : 1;
        a.x -= nx * push * wa;
        a.y -= ny * push * wa;
        b.x += nx * push * wb;
        b.y += ny * push * wb;
      }
    }
    for (const u of list) {
      u.x = Math.min(this.map.w - 0.05, Math.max(0.05, u.x));
      u.y = Math.min(this.map.h - 0.05, Math.max(0.05, u.y));
      if (!free(this.grid, Math.floor(u.x), Math.floor(u.y))) {
        // Fields are walkable; everything else pushes the unit back out.
        const t = nearestFree(this.grid, u.x, u.y, 4);
        if (t) {
          const cx = t.x + 0.5;
          const cy = t.y + 0.5;
          u.x += (cx - u.x) * 0.5;
          u.y += (cy - u.y) * 0.5;
        }
      }
    }
  }

  private pushOut(b: Building) {
    if (BUILDINGS[b.kind].walkable) return;
    for (const u of this.units.values()) {
      if (distToRect(u.x, u.y, b) > 0) continue;
      const t = nearestFree(this.grid, u.x, u.y, 4);
      if (t) {
        u.x = t.x + 0.5;
        u.y = t.y + 0.5;
        u.path = null;
        u.pathKey = "";
      }
    }
  }

  private checkEnd() {
    if (this.outcome) return;
    const end = (winner: PlayerId, reason: string) => {
      this.outcome = { winner, reason };
      this.events.push({ type: "end", winner });
    };
    if (!this.hall(0)) return end(1, "Your village hall has fallen.");
    if (this.mode === "skirmish") {
      if (!this.hall(1)) return end(0, "The Company camp's headquarters has fallen.");
    } else if (this.waveIndex >= MISSION_WAVES.length) {
      let left = 0;
      for (const u of this.units.values()) if (u.owner === 1) left++;
      if (!left) return end(0, "The last column has been turned back. The ridge holds.");
    }
  }
}

export function distToRect(x: number, y: number, b: { tx: number; ty: number; size: number }) {
  const dx = Math.max(b.tx - x, 0, x - (b.tx + b.size));
  const dy = Math.max(b.ty - y, 0, y - (b.ty + b.size));
  return Math.hypot(dx, dy);
}

const rangedMul = (diff: number) =>
  diff > 0 ? 1 + HIGH.rangedUp * diff : diff < 0 ? 1 - HIGH.rangedDown : 1;
const meleeMul = (diff: number) =>
  diff > 0 ? 1 + HIGH.meleeDown : diff < 0 ? 1 - HIGH.meleeUp : 1;

export { meleeMul, rangedMul };

/** Spread a group's move targets into a small block so they don't pile up. */
export function formationOffset(i: number): Pt {
  if (i === 0) return { x: 0, y: 0 };
  const ring = Math.ceil((Math.sqrt(i + 1) - 1) / 2);
  const side = ring * 2 + 1;
  const k = i - (side - 2) * (side - 2);
  const pos = [] as Pt[];
  for (let y = -ring; y <= ring; y++)
    for (let x = -ring; x <= ring; x++)
      if (Math.max(Math.abs(x), Math.abs(y)) === ring) pos.push({ x, y });
  const p = pos[Math.max(0, k) % pos.length] ?? { x: 0, y: 0 };
  return { x: p.x * 0.7, y: p.y * 0.7 };
}
