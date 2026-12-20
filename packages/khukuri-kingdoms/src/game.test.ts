import { describe, expect, it } from "vitest";
import { Ai, findSpot } from "./ai";
import { BUILDINGS, ERAS, MISSION_WAVES, UNITS } from "./data";
import { Game, meleeMul, type PlayerId, rangedMul } from "./game";
import { makeMap, tileAt } from "./map";
import { findPath, makeGrid } from "./path";

const run = (g: Game, seconds: number, ais: Ai[] = []) => {
  const end = g.time + seconds;
  while (!g.outcome && g.time < end - 1e-9) {
    g.step();
    for (const a of ais) a.think();
  }
};

const unitsOf = (g: Game, p: PlayerId) => [...g.units.values()].filter((u) => u.owner === p);

describe("map", () => {
  it("is the same for the same seed and different for another", () => {
    const a = makeMap(7);
    const b = makeMap(7);
    const c = makeMap(8);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(c));
  });

  it("has a ridge, a pass and resources near each village, for many seeds", () => {
    for (let seed = 1; seed <= 25; seed++) {
      const m = makeMap(seed);
      expect(m.tiles.some((t) => t.elev === 2)).toBe(true);
      expect(tileAt(m, m.pass.x, m.pass.y)!.elev).toBe(1);
      const g = new Game({ seed, mode: "skirmish", difficulty: "normal" });
      for (const s of m.starts) {
        expect(g.nearestTile(s.x + 1.5, s.y + 1.5, "forest", 9)).not.toBeNull();
        expect(g.nearestTile(s.x + 1.5, s.y + 1.5, "rock", 10)).not.toBeNull();
      }
      // The two villages and the mission's entry point are connected.
      const grid = makeGrid(m);
      const path = findPath(grid, { x: m.starts[0].x + 4, y: m.starts[0].y + 4 }, [
        { x: m.starts[1].x - 1, y: m.starts[1].y - 1 },
      ]);
      expect(path).not.toBeNull();
      expect(path!.at(-1)).toEqual({ x: m.starts[1].x - 0.5, y: m.starts[1].y - 0.5 });
    }
  });
});

describe("high ground", () => {
  it("helps shooting down and hurts shooting up", () => {
    expect(rangedMul(2)).toBeCloseTo(1.5);
    expect(rangedMul(1)).toBeCloseTo(1.25);
    expect(rangedMul(0)).toBe(1);
    expect(rangedMul(-1)).toBeCloseTo(0.75);
    expect(meleeMul(-1)).toBeCloseTo(0.8);
    expect(meleeMul(1)).toBeCloseTo(1.15);
  });

  it("lets a tower on the ridge reach further than one in the valley", () => {
    const g = new Game({ seed: 3, mode: "skirmish", difficulty: "normal" });
    const m = g.map;
    // Find a ridge tile and a valley tile with grass, each with grass 6.5 tiles east.
    const find = (elev: number) => {
      for (let y = 2; y < m.h - 2; y++)
        for (let x = 2; x < m.w - 9; x++) {
          const t = tileAt(m, x, y)!;
          const e = tileAt(m, x + 6, y)!;
          if (
            t.elev === elev &&
            t.terrain === "grass" &&
            e.terrain === "grass" &&
            e.elev === 0 &&
            !g.buildingAtTile(x, y)
          )
            return { x, y };
        }
      throw new Error("no spot");
    };
    const shoot = (elev: number) => {
      const g2 = new Game({ seed: 3, mode: "skirmish", difficulty: "normal" });
      const p = find(elev);
      g2.players[0].stock.timber = 999;
      g2.players[0].stock.stone = 999;
      const v = unitsOf(g2, 0).find((u) => u.kind === "villager")!;
      v.x = p.x - 0.5;
      v.y = p.y + 0.5;
      expect(
        g2.command(0, { type: "build", units: [v.id], kind: "tower", tx: p.x, ty: p.y }),
      ).toBeNull();
      const tower = [...g2.buildings.values()].find((b) => b.kind === "tower")!;
      tower.done = true;
      tower.hp = tower.maxHp;
      // An enemy 6.5 tiles from the tower's edge: beyond 5.5 base reach.
      const foe = unitsOf(g2, 1).find((u) => u.kind === "khukuri")!;
      foe.x = p.x + 7.5;
      foe.y = p.y + 0.5;
      foe.order = { kind: "idle" };
      const before = foe.hp;
      // Keep the foe still for a moment.
      for (let i = 0; i < 10; i++) {
        foe.x = p.x + 7.5;
        foe.y = p.y + 0.5;
        g2.step();
      }
      return before - foe.hp;
    };
    expect(shoot(2)).toBeGreaterThan(0);
    expect(shoot(0)).toBe(0);
  });
});

describe("village", () => {
  it("gathers timber and drops it at the hall", () => {
    const g = new Game({ seed: 2, mode: "skirmish", difficulty: "normal" });
    const timber = g.players[0].stock.timber;
    run(g, 60);
    expect(g.players[0].stock.timber).toBeGreaterThan(timber + 20);
    expect(g.players[0].stock.rice).toBeGreaterThan(200);
  });

  it("builds a house that adds room for 5", () => {
    const g = new Game({ seed: 2, mode: "skirmish", difficulty: "normal" });
    const v = unitsOf(g, 0).find((u) => u.kind === "villager")!;
    const hall = g.hall(0)!;
    const spot = findSpot(g, "house", { x: hall.tx + 1.5, y: hall.ty + 1.5 }, 3, 8)!;
    const cap = g.popCap(0);
    expect(
      g.command(0, { type: "build", units: [v.id], kind: "house", tx: spot.x, ty: spot.y }),
    ).toBeNull();
    expect(g.players[0].stock.timber).toBe(200 - BUILDINGS.house.cost.timber!);
    run(g, 40);
    expect(g.popCap(0)).toBe(cap + 5);
  });

  it("refuses what it can't afford or isn't allowed yet", () => {
    const g = new Game({ seed: 2, mode: "skirmish", difficulty: "normal" });
    const v = unitsOf(g, 0).find((u) => u.kind === "villager")!;
    const hall = g.hall(0)!;
    expect(
      g.command(0, { type: "build", units: [v.id], kind: "fort", tx: hall.tx, ty: hall.ty + 6 }),
    ).toMatch(/era/);
    expect(
      g.command(0, { type: "build", units: [v.id], kind: "house", tx: hall.tx, ty: hall.ty }),
    ).toBe("Can't build there");
    g.players[0].stock.rice = 10;
    expect(g.command(0, { type: "train", building: hall.id, kind: "villager" })).toBe(
      "Not enough rice",
    );
    // Can't order the other side's units.
    const foe = unitsOf(g, 1)[0];
    g.command(0, { type: "move", units: [foe.id], x: 1, y: 1 });
    expect(foe.order.kind).not.toBe("move");
  });

  it("trains a villager and moves up an era", () => {
    const g = new Game({ seed: 4, mode: "skirmish", difficulty: "normal" });
    const hall = g.hall(0)!;
    const n = unitsOf(g, 0).length;
    expect(g.command(0, { type: "train", building: hall.id, kind: "villager" })).toBeNull();
    run(g, UNITS.villager.trainS + 0.5);
    expect(unitsOf(g, 0).length).toBe(n + 1);
    Object.assign(g.players[0].stock, { rice: 2000, timber: 2000, stone: 2000, salt: 0 });
    expect(g.command(0, { type: "advance", building: hall.id })).toBeNull();
    run(g, ERAS[2].researchS + 0.5);
    expect(g.players[0].era).toBe(2);
    expect(g.command(0, { type: "advance", building: hall.id })).toBe("Not enough salt");
  });

  it("cancelling training gives the cost back", () => {
    const g = new Game({ seed: 4, mode: "skirmish", difficulty: "normal" });
    const hall = g.hall(0)!;
    g.command(0, { type: "train", building: hall.id, kind: "villager" });
    expect(g.players[0].stock.rice).toBe(150);
    g.command(0, { type: "cancel", building: hall.id });
    expect(g.players[0].stock.rice).toBe(200);
  });
});

describe("whole games", () => {
  it("is deterministic: same seed and commands, same game", () => {
    const play = () => {
      const g = new Game({ seed: 5, mode: "skirmish", difficulty: "normal" });
      const ais = [new Ai(g, 0, "normal"), new Ai(g, 1, "normal")];
      run(g, 300, ais);
      return JSON.stringify({
        s: g.players,
        u: [...g.units.values()].map((u) => [u.id, u.x.toFixed(3), u.y.toFixed(3), u.hp]),
      });
    };
    expect(play()).toBe(play());
  });

  it("computer against computer always finishes a skirmish", () => {
    for (const seed of [1, 2, 3, 4]) {
      const g = new Game({ seed, mode: "skirmish", difficulty: "normal" });
      run(g, 3600, [new Ai(g, 0, "normal"), new Ai(g, 1, "normal")]);
      expect(g.outcome, `seed ${seed}`).not.toBeNull();
    }
  }, 15_000);

  it("an easy computer loses to a normal one more often than not", () => {
    let normalWins = 0;
    for (const seed of [1, 2, 3, 4, 5]) {
      const g = new Game({ seed, mode: "skirmish", difficulty: "normal" });
      run(g, 3600, [new Ai(g, 0, "normal"), new Ai(g, 1, "easy")]);
      if (g.outcome?.winner === 0) normalWins++;
    }
    expect(normalWins).toBeGreaterThanOrEqual(3);
  }, 15_000);

  it("mission: doing nothing loses, a careful defender holds the ridge on easy", () => {
    for (const seed of [1, 2, 3]) {
      const idle = new Game({ seed, mode: "mission", difficulty: "easy" });
      run(idle, 1500);
      expect(idle.outcome?.winner).toBe(1);

      const g = new Game({ seed, mode: "mission", difficulty: "easy" });
      run(g, 1500, [new Ai(g, 0, "normal", g.map.pass)]);
      expect(g.outcome?.winner, `seed ${seed}`).toBe(0);
      expect(g.waveIndex).toBe(MISSION_WAVES.length);
    }
  });
});
