/**
 * The computer opponent. It plays by the same rules as a person: it only
 * sees the Game's public state and acts through `command()`. Once a second
 * it trains villagers, puts idle ones to work, builds houses, fields, a
 * storehouse and a barracks, moves up the eras, trains an army and attacks
 * when the army is big enough. Difficulty changes how big its village gets
 * and how soon and how hard it attacks; it never gets free resources.
 */
import { BUILDINGS, type BuildingKind, type Difficulty, ERAS, type Era } from "./data";
import type { Building, Game, PlayerId, Unit } from "./game";
import type { Pt } from "./map";

interface Plan {
  villagers: number;
  firstAttack: number;
  wave: number;
  waveGrow: number;
  /** Most soldiers it keeps at once. */
  maxArmy: number;
}

export const AI_PLANS: Record<Difficulty, Plan> = {
  easy: { villagers: 11, firstAttack: 720, wave: 5, waveGrow: 1, maxArmy: 9 },
  normal: { villagers: 17, firstAttack: 480, wave: 7, waveGrow: 2, maxArmy: 22 },
  hard: { villagers: 23, firstAttack: 330, wave: 9, waveGrow: 3, maxArmy: 32 },
};

export class Ai {
  private plan: Plan;
  private waveSize: number;
  private attacking = false;
  private lastAttack = -999;

  constructor(
    private game: Game,
    readonly me: PlayerId,
    difficulty: Difficulty,
    /** Hold this spot (the ridge pass) instead of attacking: forts and towers go here. */
    private holdAt: Pt | null = null,
  ) {
    this.plan = AI_PLANS[difficulty];
    this.waveSize = this.plan.wave;
  }

  /** Call after every game step; it acts once a second. */
  think() {
    const g = this.game;
    if (g.outcome || (g.tick + this.me * 5) % 10 !== 0) return;
    const hall = g.hall(this.me);
    if (!hall) return;
    const pl = g.players[this.me];
    const mine = [...g.units.values()].filter((u) => u.owner === this.me);
    const villagers = mine.filter((u) => u.kind === "villager");
    const army = mine.filter((u) => u.kind !== "villager");
    const myB = [...g.buildings.values()].filter((b) => b.owner === this.me);
    const count = (k: BuildingKind) => myB.filter((b) => b.kind === k).length;
    const unfinished = (k: BuildingKind) => myB.some((b) => b.kind === k && !b.done);
    const center: Pt = { x: hall.tx + 1.5, y: hall.ty + 1.5 };

    // Era first once the village is big enough, then villagers.
    const nextEra = (pl.era + 1) as Era;
    const eraReady =
      pl.era < 3 && villagers.length >= Math.min(this.plan.villagers, pl.era === 1 ? 12 : 16);
    const eraNow = eraReady && !hall.queue.length;
    if (eraNow && !hall.queue.length && g.canAfford(this.me, ERAS[nextEra].cost))
      g.command(this.me, { type: "advance", building: hall.id });
    else if (
      villagers.length < this.plan.villagers &&
      hall.queue.length < 2 &&
      !hall.queue.includes("era")
    ) {
      const saving = eraReady && pl.stock.rice < ERAS[nextEra].cost.rice! + 50;
      if (!saving || villagers.length < 8)
        g.command(this.me, { type: "train", building: hall.id, kind: "villager" });
    }

    // Buildings.
    const builder = () => this.pickBuilder(villagers);
    const room = g.popCap(this.me) - g.popUsed(this.me);
    if (room <= 3 && g.popCap(this.me) < 60 && !unfinished("house"))
      this.build("house", builder(), center, 3, 9);
    const wantFields = Math.max(2, Math.ceil(villagers.length * 0.5));
    if (count("field") < wantFields && !unfinished("field") && pl.stock.timber >= 60)
      this.build("field", builder(), center, 3, 8);
    if (villagers.length >= 7 && !count("store")) {
      const wood = g.nearestTile(center.x, center.y, "forest", 16);
      if (wood) this.build("store", builder(), { x: wood.x + 0.5, y: wood.y + 0.5 }, 2, 6);
    }
    if (villagers.length >= 8 && !count("barracks"))
      this.build("barracks", builder(), center, 4, 10);
    if (pl.era >= 2 && count("barracks") < 2 && pl.stock.rice > 500)
      this.build("barracks", builder(), center, 4, 11);
    if (pl.era >= 2 && !count("market") && villagers.length >= 12)
      this.build("market", builder(), center, 4, 11);
    if (pl.era >= 2 && count("tower") < 2 && pl.stock.stone >= 120 && villagers.length >= 14)
      this.build("tower", builder(), center, 3, 6);
    if (this.holdAt) {
      if (pl.era >= 2 && !count("fort")) this.build("fort", builder(), this.holdAt, 1, 5);
      else if (count("tower") < 3 && villagers.length >= 9)
        this.build("tower", builder(), this.holdAt, 1, 5);
    }
    if (pl.era >= 3 && !count("temple")) this.build("temple", builder(), center, 3, 9);

    // Army.
    for (const b of myB) {
      if (
        b.kind !== "barracks" ||
        !b.done ||
        b.queue.length >= 2 ||
        army.length >= this.plan.maxArmy
      )
        continue;
      const kind = pl.era >= 2 && (army.length + b.queue.length) % 2 === 1 ? "archer" : "khukuri";
      const savingForEra =
        eraReady &&
        army.length >= Math.min(this.waveSize, 8) &&
        !g.canAfford(this.me, ERAS[nextEra].cost);
      if (!savingForEra && (villagers.length >= 8 || pl.stock.rice > 300))
        g.command(this.me, { type: "train", building: b.id, kind });
    }

    this.assignWorkers(villagers, center);
    this.useArmy(army, center);
  }

  private pickBuilder(villagers: Unit[]): Unit | undefined {
    return (
      villagers.find((u) => u.order.kind === "idle") ??
      villagers.find((u) => u.order.kind === "gather" && u.order.res === "timber") ??
      villagers.find((u) => u.order.kind !== "build")
    );
  }

  private build(kind: BuildingKind, who: Unit | undefined, near: Pt, minD: number, maxD: number) {
    const g = this.game;
    if (
      !who ||
      BUILDINGS[kind].era > g.players[this.me].era ||
      !g.canAfford(this.me, BUILDINGS[kind].cost)
    )
      return;
    const spot = findSpot(g, kind, near, minD, maxD);
    if (spot) g.command(this.me, { type: "build", units: [who.id], kind, tx: spot.x, ty: spot.y });
  }

  private assignWorkers(villagers: Unit[], center: Pt) {
    const g = this.game;
    const idle = villagers.filter((u) => u.order.kind === "idle");
    if (!idle.length) return;
    const stoneWant = villagers.length < 10 ? 0 : g.players[this.me].era >= 2 ? 4 : 1;
    let stone = villagers.filter(
      (u) => u.order.kind === "gather" && u.order.res === "stone",
    ).length;
    for (const u of idle) {
      const field = [...g.buildings.values()].find(
        (b) => b.owner === this.me && b.kind === "field" && b.done && !g.farmerOf(b),
      );
      if (field) {
        g.command(this.me, { type: "target", units: [u.id], x: field.tx + 1, y: field.ty + 1 });
        continue;
      }
      const res = stone < stoneWant ? "rock" : "forest";
      const t =
        g.nearestTile(center.x, center.y, res, 18) ??
        g.nearestTile(center.x, center.y, res === "rock" ? "forest" : "rock", 24);
      if (!t) continue;
      if (res === "rock") stone++;
      g.command(this.me, { type: "target", units: [u.id], x: t.x + 0.5, y: t.y + 0.5 });
    }
  }

  private useArmy(army: Unit[], center: Pt) {
    const g = this.game;
    const foe: PlayerId = this.me === 0 ? 1 : 0;
    // Defend: enemies near the hall pull the whole army home.
    const near = (u: Unit, p: Pt, r: number) => Math.hypot(u.x - p.x, u.y - p.y) < r;
    const threat = [...g.units.values()].find(
      (u) =>
        u.owner === foe &&
        (near(u, center, 12) || (this.holdAt !== null && near(u, this.holdAt, 9))),
    );
    if (threat) {
      const home = army.filter((u) => u.order.kind !== "attack");
      if (home.length)
        g.command(this.me, {
          type: "move",
          units: home.map((u) => u.id),
          x: threat.x,
          y: threat.y,
          attackMove: true,
        });
      // Few soldiers at home: villagers close to the hall take up khukuris too.
      const foes = [...g.units.values()].filter(
        (u) => u.owner === foe && near(u, center, 10),
      ).length;
      const defenders = army.filter((u) => near(u, center, 12)).length;
      if (foes > defenders) {
        const helpers = [...g.units.values()].filter(
          (u) =>
            u.owner === this.me &&
            u.kind === "villager" &&
            u.order.kind !== "attack" &&
            near(u, center, 10),
        );
        if (helpers.length)
          g.command(this.me, {
            type: "attack",
            units: helpers.map((u) => u.id),
            target: threat.id,
          });
      }
      return;
    }
    const idleArmy = army.filter((u) => u.order.kind === "idle");
    if (this.holdAt) {
      const spot = { x: this.holdAt.x - 2, y: this.holdAt.y + 0.5 };
      const away = idleArmy.filter((u) => !near(u, spot, 3));
      if (away.length)
        g.command(this.me, { type: "move", units: away.map((u) => u.id), x: spot.x, y: spot.y });
      return;
    }
    const target = g.hall(foe) ?? [...g.buildings.values()].find((b) => b.owner === foe);
    if (!target) return;
    if (this.attacking) {
      // Stragglers and new recruits join the attack.
      if (idleArmy.length) this.sendTo(idleArmy, target);
      if (army.length <= 2) this.attacking = false;
      return;
    }
    if (
      g.time >= this.plan.firstAttack &&
      army.length >= this.waveSize &&
      g.time - this.lastAttack > 60
    ) {
      this.attacking = true;
      this.lastAttack = g.time;
      this.waveSize = Math.min(this.plan.maxArmy - 2, this.waveSize + this.plan.waveGrow);
      this.sendTo(army, target);
    } else if (idleArmy.length) {
      // Wait near the hall, on the side facing the enemy.
      const fx = target.tx - center.x;
      const fy = target.ty - center.y;
      const d = Math.hypot(fx, fy) || 1;
      const rally = { x: center.x + (fx / d) * 5, y: center.y + (fy / d) * 5 };
      const away = idleArmy.filter((u) => Math.hypot(u.x - rally.x, u.y - rally.y) > 3);
      if (away.length)
        g.command(this.me, { type: "move", units: away.map((u) => u.id), x: rally.x, y: rally.y });
    }
  }

  private sendTo(units: Unit[], target: Building) {
    this.game.command(this.me, {
      type: "move",
      units: units.map((u) => u.id),
      x: target.tx + target.size / 2,
      y: target.ty + target.size / 2,
      attackMove: true,
    });
  }
}

/**
 * A free spot for a building between minD and maxD tiles from `near`, with a
 * tile of space around it so paths stay open.
 */
export function findSpot(
  g: Game,
  kind: BuildingKind,
  near: Pt,
  minD: number,
  maxD: number,
): Pt | null {
  const size = BUILDINGS[kind].size;
  let best: Pt | null = null;
  let bd = Infinity;
  for (let ty = Math.floor(near.y - maxD); ty <= near.y + maxD; ty++)
    for (let tx = Math.floor(near.x - maxD); tx <= near.x + maxD; tx++) {
      const d = Math.hypot(tx + size / 2 - near.x, ty + size / 2 - near.y);
      if (d < minD || d > maxD || d >= bd) continue;
      if (!g.canPlace(kind, tx, ty)) continue;
      let clear = true;
      for (let y = ty - 1; y <= ty + size && clear; y++)
        for (let x = tx - 1; x <= tx + size; x++) {
          if (x < 0 || y < 0 || x >= g.map.w || y >= g.map.h || g.buildingAtTile(x, y)) {
            clear = false;
            break;
          }
        }
      if (!clear) continue;
      bd = d;
      best = { x: tx, y: ty };
    }
  return best;
}
