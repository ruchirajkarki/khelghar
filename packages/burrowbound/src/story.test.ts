import { describe, expect, it } from "vitest";
import {
  CHAPTERS,
  DAILY_RADIUS,
  dailyDig,
  dailyKind,
  dailyNumber,
  dist,
  Game,
  type GameEvent,
  IDLE,
  LOOSE,
  len,
  MAT,
  Pilot,
  playThrough,
  SITE,
  SKILLS,
  storyFrom,
} from "./index";

/** Play a chapter with a simulated driver, through the same stick and buttons a player has. */
function play(chapter: number, who: keyof typeof SKILLS, seed = 1, most = 420) {
  const g = new Game(storyFrom(chapter));
  const seen: GameEvent[] = [];
  const done = playThrough(g, new Pilot(SKILLS[who], seed), chapter, most, () => {
    seen.push(...g.events.filter((e) => e.kind !== "steam"));
    g.events.length = 0;
  });
  return { g, done, seen };
}

describe("the story", () => {
  it("has eight chapters that lead into one another", () => {
    expect(CHAPTERS.map((c) => c.no)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    for (const c of CHAPTERS) {
      expect(c.steps.length).toBeGreaterThan(2);
      expect(c.par[0]).toBeLessThan(c.par[1]);
      expect(c.par[1]).toBeLessThan(c.par[2]);
      for (const s of c.steps) expect(s.text.length).toBeLessThan(62);
    }
  });

  it.each(CHAPTERS.map((c) => c.no))("chapter %i starts somewhere open, on this planet", (n) => {
    const g = new Game(storyFrom(n));
    expect(g.ground.solid(g.rig.p)).toBeLessThan(-0.7);
    expect(g.mark).not.toBeNull();
    expect(g.crew.filter((c) => c.aboard).length).toBe(Math.min(6, n - 1));
  });

  it.each(CHAPTERS.map((c) => c.no))(
    "chapter %i can be finished by an ordinary driver",
    (n) => {
      const { g, done } = play(n, "average");
      expect(done).toBe(true);
      if (n <= 6) expect(g.crew[n - 1].aboard).toBe(true);
    },
    240_000,
  );

  it("puts sixteen lost things in open places, two to a chapter", () => {
    const g = new Game(storyFrom(1));
    expect(g.finds.length).toBe(16);
    expect(new Set(g.finds.map((f) => f.id)).size).toBe(16);
    for (const f of g.finds) expect(g.ground.solid(f.at), f.id).toBeLessThan(1.6);
  });

  it("brings the machine back to the last lamp when the hull goes", () => {
    const g = new Game(storyFrom(1));
    const from = [...g.rig.p];
    for (let i = 0; i < 300; i++) g.advance({ ...IDLE, go: true });
    expect(dist(g.rig.p, from as never)).toBeGreaterThan(15);
    g.wound(500, "rock");
    let ticks = 0;
    g.advance(IDLE);
    while (g.towing > 0) {
      g.advance(IDLE);
      ticks++;
    }
    // Back in the seat within two seconds, whole, with the ground mended.
    expect(ticks).toBeLessThan(120);
    expect(dist(g.rig.p, from as never)).toBeLessThan(0.5);
    expect(g.rig.hull).toBe(100);
    expect(g.tows).toBe(1);
  });

  it("only hears what makes a noise", () => {
    const g = new Game(storyFrom(3));
    const d = g.diggers[0];
    g.rig.p = [d.p[0], d.p[1], d.p[2]];
    g.ground.carve(d.p, d.p, 8);
    // Fourteen metres off, engine idle: it sleeps on.
    g.rig.p = [d.p[0] + 7, d.p[1], d.p[2] + 9];
    g.ground.carve(g.rig.p, g.rig.p, 3);
    for (let i = 0; i < 240; i++) g.advance(IDLE);
    expect(d.mood).toBe("asleep");
    for (let i = 0; i < 240; i++) g.advance({ ...IDLE, hard: true, steer: [1, 0] });
    expect(d.mood).not.toBe("asleep");
  });

  it("fire goes out when the cold lake comes down on it", () => {
    const g = new Game(storyFrom(4));
    const lava = g.flow.amount(SITE.lava, 24, LOOSE.lava);
    expect(lava).toBeGreaterThan(300);
    g.ground.carve(SITE.coldLake, SITE.lava, 3);
    for (let i = 0; i < 900; i++) g.flow.step();
    expect(g.flow.amount(SITE.lava, 24, LOOSE.lava)).toBeLessThan(lava * 0.93);
  });

  it("worm cast is soft to dig and gas needs a spark", () => {
    const g = new Game(storyFrom(5));
    expect(g.gas[0].state).toBe("still");
    g.rig.p = [...g.gas[0].at];
    for (let i = 0; i < 60; i++) g.advance(IDLE);
    expect(g.gas[0].state).toBe("still");
    g.ground.fill(g.gas[0].at, 6, MAT.crystal);
    g.rig.hull = 1e6;
    for (let i = 0; i < 300 && g.gas[0].state !== "burnt"; i++) g.advance({ ...IDLE, go: true });
    expect(g.gas[0].state).toBe("burnt");
    expect(g.solids.get("jaw")?.gone).toBe(true);
  });
});

describe("the daily dig", () => {
  it("changes at midnight in Kathmandu", () => {
    const midnight = Date.UTC(2026, 11, 24, 18, 15);
    expect(dailyNumber(midnight)).toBe(dailyNumber(midnight - 1) + 1);
  });

  it("is the same for everyone and different every day", () => {
    const a = dailyDig(9).story.scene.items.map((i) => i.at);
    expect(dailyDig(9).story.scene.items.map((i) => i.at)).toEqual(a);
    expect(dailyDig(10).story.scene.items.map((i) => i.at)).not.toEqual(a);
    expect(new Set([1, 2, 3, 4, 5, 6, 7].map(dailyKind)).size).toBeGreaterThan(3);
  });

  it("always has three pods in the ground, apart, and par times that make sense", () => {
    for (let n = 1; n <= 400; n++) {
      const d = dailyDig(n);
      const p = d.story.scene.items.map((i) => i.at);
      expect(p.length).toBe(3);
      for (const x of p) {
        expect(len(x)).toBeGreaterThan(30);
        expect(len(x)).toBeLessThan(DAILY_RADIUS - 14);
      }
      expect(Math.min(dist(p[0], p[1]), dist(p[1], p[2]), dist(p[0], p[2]))).toBeGreaterThan(20);
      expect(d.par[0]).toBeGreaterThan(40);
      expect(d.par[2]).toBeLessThan(420);
    }
  });

  // One of each kind and then some: a year of them is played by `daily-year` below when asked for.
  const days = process.env.DIG_DAYS
    ? Array.from({ length: Number(process.env.DIG_DAYS) }, (_, i) => i + 1)
    : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  it.each(days)(
    "dig %i can be won",
    (n) => {
      const g = new Game(dailyDig(n).story);
      const done = playThrough(g, new Pilot(SKILLS.average, n), 1, 600, () => {
        g.events.length = 0;
      });
      expect(done).toBe(true);
    },
    240_000,
  );
});
