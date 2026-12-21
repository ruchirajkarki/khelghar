import { describe, expect, it } from "vitest";
import {
  allReady,
  canFixRope,
  cleanName,
  createGame,
  DEATH_ZONE_FROM,
  type GameState,
  isOver,
  MAX_STRENGTH,
  makeWeather,
  NAME_MAX,
  nextDay,
  nextStop,
  normalizeCode,
  type Plan,
  ROLES,
  ROUTE,
  RuleError,
  resolveDay,
  SUMMIT,
  scoreClimb,
  setChoice,
  setReady,
  steadyBot,
  tallyPlan,
  viewFor,
  type Weather,
} from "./index";

const team = () => ROLES.map((role, i) => ({ id: String(i), name: `C${i}`, role, isBot: false }));
const sunny = (n = 18): Weather[] => Array(n).fill("clear");
/** rng that always returns v: 0.99 = nothing bad happens, 0 = everything does. */
const always = (v: number) => () => v;
const OX = "0",
  ROPE = "1",
  MEDIC = "2",
  GUIDE = "3";

function allChoose(
  g: GameState,
  plan: Plan,
  extra: Record<string, Parameters<typeof setChoice>[2]> = {},
) {
  for (const c of g.climbers) {
    if (c.turnedBack !== null) continue;
    g = setChoice(g, c.id, extra[c.id] ?? { plan, action: null });
  }
  return g;
}

function at(position: number, weather: Weather[] = sunny()): GameState {
  const g = createGame(team(), weather);
  return { ...g, position, fixed: ROUTE.map((s) => s.hard) };
}

describe("the route", () => {
  it("climbs the South Col route in order", () => {
    expect(ROUTE.map((s) => s.name)).toEqual([
      "Base Camp",
      "Khumbu Icefall",
      "Camp 1",
      "Western Cwm",
      "Camp 2",
      "Lhotse Face",
      "Camp 3",
      "Yellow Band and Geneva Spur",
      "South Col (Camp 4)",
      "The Balcony",
      "South Summit",
      "Hillary Step",
      "Summit",
    ]);
    expect(ROUTE[SUMMIT].altitude).toBe(8849);
    for (let i = 1; i < ROUTE.length; i++)
      expect(ROUTE[i].altitude).toBeGreaterThan(ROUTE[i - 1].altitude);
    expect(ROUTE[DEATH_ZONE_FROM].id).toBe("south-col");
  });
});

describe("setting up", () => {
  it("needs one climber per role", () => {
    expect(() => createGame(team().slice(0, 3), sunny())).toThrow(RuleError);
    const twoMedics = team().map((c, i) => (i === 0 ? { ...c, role: "medic" as const } : c));
    expect(() => createGame(twoMedics, sunny())).toThrow(RuleError);
  });

  it("starts everyone fresh at Base Camp", () => {
    const g = createGame(team(), sunny());
    expect(g.position).toBe(0);
    expect(g.climbers.every((c) => c.strength === MAX_STRENGTH)).toBe(true);
    expect(g.phase).toBe("planning");
  });

  it("never starts with a storm", () => {
    for (let s = 0; s < 50; s++) expect(makeWeather(18, always(0))[0]).not.toBe("storm");
  });
});

describe("choices", () => {
  it("only allows camp at a camp", () => {
    const g = at(1);
    expect(() => setChoice(g, OX, { plan: "camp", action: null })).toThrow(/only set up camp/);
    expect(() => setChoice(at(2), OX, { plan: "camp", action: null })).not.toThrow();
  });

  it("keeps role actions to their role", () => {
    const g = createGame(team(), sunny());
    expect(() => setChoice(g, MEDIC, { plan: "push", action: { kind: "fixRope" } })).toThrow(
      /rope fixer/,
    );
    expect(() =>
      setChoice(g, ROPE, { plan: "push", action: { kind: "treat", target: OX } }),
    ).toThrow(/medic/);
    expect(() =>
      setChoice(g, GUIDE, { plan: "push", action: { kind: "giveBottle", to: OX } }),
    ).toThrow(/oxygen/);
    expect(() => setChoice(g, ROPE, { plan: "push", action: { kind: "fixRope" } })).not.toThrow();
  });

  it("only fixes ropes before a hard section", () => {
    const g = createGame(team(), sunny());
    expect(() =>
      setChoice({ ...g, position: 2 }, ROPE, { plan: "push", action: { kind: "fixRope" } }),
    ).toThrow(/doesn't need ropes/);
  });

  it("needs a choice before ready, and waits for everyone", () => {
    let g = createGame(team(), sunny());
    expect(() => setReady(g, OX, true)).toThrow(/Choose/);
    g = allChoose(g, "push");
    for (const id of [OX, ROPE, MEDIC]) g = setReady(g, id, true);
    expect(allReady(g)).toBe(false);
    expect(allReady(setReady(g, GUIDE, true))).toBe(true);
  });
});

describe("voting", () => {
  it("goes with the majority", () => {
    const g = allChoose(at(2), "push", { [OX]: { plan: "camp", action: null } });
    expect(tallyPlan(g)).toBe("push");
  });

  it("lets the guide break a tie", () => {
    const g = allChoose(at(2), "push", {
      [OX]: { plan: "rest", action: null },
      [ROPE]: { plan: "rest", action: null },
    });
    expect(tallyPlan(g)).toBe("push");
  });

  it("picks the safer plan on a tie without the guide's vote in it", () => {
    let g = at(2);
    g = {
      ...g,
      climbers: g.climbers.map((c) => (c.role === "guide" ? { ...c, turnedBack: 1 } : c)),
    };
    g = allChoose(g, "push", { [OX]: { plan: "camp", action: null } });
    // push 2 (rope, medic) vs camp 1: majority wins.
    expect(tallyPlan(g)).toBe("push");
    g = allChoose(g, "push", {
      [OX]: { plan: "camp", action: null },
      [ROPE]: { plan: "rest", action: null },
    });
    expect(tallyPlan(g)).toBe("camp");
  });
});

describe("a day on the mountain", () => {
  it("moves the team on a clear push", () => {
    const g = resolveDay(allChoose(at(2), "push"), always(0.99));
    expect(g.position).toBe(3);
    expect(g.phase).toBe("report");
    expect(nextDay(g).day).toBe(2);
  });

  it("doesn't move in a storm", () => {
    const weather: Weather[] = ["storm", ...sunny(17)];
    const g = resolveDay(allChoose(at(2, weather), "push"), always(0.99));
    expect(g.position).toBe(2);
    expect(g.climbers.every((c) => c.strength === MAX_STRENGTH - 1)).toBe(true);
  });

  it("makes unfixed hard sections risky, and fixed ones safe", () => {
    const fresh = createGame(team(), sunny());
    const stuck = resolveDay(allChoose(fresh, "push"), always(0));
    expect(stuck.position).toBe(0);
    expect(stuck.climbers.every((c) => c.strength < MAX_STRENGTH)).toBe(true);

    const roped = allChoose(fresh, "push", {
      [ROPE]: { plan: "push", action: { kind: "fixRope" } },
    });
    const g = resolveDay(roped, always(0.5));
    expect(g.position).toBe(1);
    expect(g.supplies.rope).toBe(3);
    expect(g.fixed[1]).toBe(true);
  });

  it("can't fix ropes in a storm", () => {
    const weather: Weather[] = ["storm", ...sunny(17)];
    const g0 = createGame(team(), weather);
    const g = resolveDay(
      allChoose(g0, "rest", { [ROPE]: { plan: "rest", action: { kind: "fixRope" } } }),
      always(0.99),
    );
    expect(g.fixed[1]).toBe(false);
    expect(g.supplies.rope).toBe(4);
  });

  it("heals more in camp than resting on the route", () => {
    const tired = (g: GameState) => ({
      ...g,
      climbers: g.climbers.map((c) => ({ ...c, strength: 3 })),
    });
    expect(resolveDay(allChoose(tired(at(2)), "camp"), always(0.99)).climbers[0].strength).toBe(5);
    expect(resolveDay(allChoose(tired(at(3)), "rest"), always(0.99)).climbers[0].strength).toBe(4);
  });

  it("lets the medic treat frostbite", () => {
    let g = at(2);
    g = {
      ...g,
      climbers: g.climbers.map((c) => (c.id === OX ? { ...c, frostbite: true, strength: 4 } : c)),
    };
    g = allChoose(g, "camp", { [MEDIC]: { plan: "camp", action: { kind: "treat", target: OX } } });
    const out = resolveDay(g, always(0.99));
    expect(out.climbers[0].frostbite).toBe(false);
    expect(out.supplies.medkit).toBe(3);
  });
});

describe("oxygen", () => {
  it("costs a bottle a day per climber from the South Col up", () => {
    const g = resolveDay(allChoose(at(DEATH_ZONE_FROM), "push"), always(0.99));
    expect(g.supplies.oxygen).toBe(20 - 4);
    expect(g.climbers.every((c) => c.strength === MAX_STRENGTH)).toBe(true);
  });

  it("hurts badly without oxygen", () => {
    let g = at(DEATH_ZONE_FROM);
    g = { ...g, supplies: { ...g.supplies, oxygen: 1 } };
    const out = resolveDay(allChoose(g, "push"), always(0.99));
    expect(out.climbers.filter((c) => c.strength === MAX_STRENGTH - 2)).toHaveLength(3);
  });

  it("loses the oxygen stock when the carrier turns back, but not handed-out bottles", () => {
    let g = at(DEATH_ZONE_FROM);
    g = {
      ...g,
      climbers: g.climbers.map((c) => (c.id === OX ? { ...c, strength: 1, frostbite: true } : c)),
    };
    g = allChoose(g, "push", { [OX]: { plan: "push", action: { kind: "giveBottle", to: MEDIC } } });
    const out = resolveDay(g, always(0.99));
    const carrier = out.climbers.find((c) => c.role === "oxygen")!;
    expect(carrier.turnedBack).toBe(1);
    expect(out.supplies.oxygen).toBe(0);
    expect(out.reports[0].lines.join(" ")).toMatch(/Oxygen bottles went down with them/);
    // The medic used the spare bottle tonight; the others had none tomorrow.
    let next = nextDay(out);
    next = allChoose(next, "push");
    const day2 = resolveDay(next, always(0.99));
    expect(day2.reports[1].lines.filter((l) => l.includes("no oxygen"))).toHaveLength(3);
  });
});

describe("the end", () => {
  it("wins on the summit", () => {
    const g = resolveDay(allChoose(at(SUMMIT - 1), "push"), always(0.99));
    expect(g.phase).toBe("won");
    expect(g.climbers.every((c) => c.summited)).toBe(true);
  });

  it("loses when the days run out", () => {
    let g = at(2);
    g = { ...g, day: g.maxDays };
    const out = resolveDay(allChoose(g, "camp"), always(0.99));
    expect(out.phase).toBe("lost");
    expect(out.lostReason).toBe("days");
  });

  it("loses when everyone has turned back", () => {
    let g = at(DEATH_ZONE_FROM + 1);
    g = {
      ...g,
      supplies: { ...g.supplies, oxygen: 0 },
      climbers: g.climbers.map((c) => ({ ...c, strength: 1 })),
    };
    const out = resolveDay(allChoose(g, "push"), always(0.99));
    expect(out.phase).toBe("lost");
    expect(out.lostReason).toBe("team");
  });
});

describe("what each climber sees", () => {
  it("shows today's weather to all, the forecast only to the guide", () => {
    const weather: Weather[] = ["clear", "storm", "windy", ...sunny(15)];
    const g = createGame(team(), weather);
    expect(viewFor(g, OX)).toMatchObject({ today: "clear", forecast: null });
    expect(viewFor(g, GUIDE).forecast).toEqual(["storm", "windy"]);
    expect("weather" in viewFor(g, GUIDE)).toBe(false);
  });

  it("loses the forecast when the guide turns back", () => {
    let g = createGame(team(), sunny());
    g = {
      ...g,
      climbers: g.climbers.map((c) => (c.role === "guide" ? { ...c, turnedBack: 1 } : c)),
    };
    expect(viewFor(g, GUIDE).forecast).toBeNull();
  });
});

describe("bots", () => {
  it("always make legal choices and finish a climb", () => {
    let seed = 7;
    const rng = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    for (let run = 0; run < 30; run++) {
      let g = createGame(team(), makeWeather(18, rng));
      while (!isOver(g)) {
        for (const c of g.climbers) {
          if (c.turnedBack !== null) continue;
          g = setChoice(g, c.id, steadyBot.chooseDay(viewFor(g, c.id), c.id, rng));
        }
        g = resolveDay(g, rng);
        if (g.phase === "report") g = nextDay(g);
      }
      expect(["won", "lost"]).toContain(g.phase);
    }
  });

  it("covers protocol helpers, scoreClimb, role-action guards, treatment variants, camp sickness recovery and over forecast", () => {
    expect(normalizeCode("ev-12abz")).toBe("EVAB");
    expect(cleanName("  Dorje   Sherpa ")).toBe("Dorje Sherpa");
    expect(cleanName("E".repeat(30))).toHaveLength(NAME_MAX);
    expect(cleanName(null)).toBe("");

    expect(() => createGame(team(), sunny(5), { maxDays: 10 })).toThrow(/weather/);
    const reversed = createGame([...team()].reverse(), sunny(20), { maxDays: 10 });
    expect(reversed.climbers.map((c) => c.role)).toEqual(ROLES);
    expect(reversed.weather).toHaveLength(10);
    expect(reversed.climbers.every((c) => !c.summited)).toBe(true);
    expect(nextStop(0)?.id).toBe(ROUTE[1].id);
    expect(nextStop(SUMMIT)).toBeNull();

    // Unchosen climbers default to rest in tallyPlan.
    expect(tallyPlan(reversed)).toBe("rest");

    // Choice and phase error guards.
    expect(() => nextDay(reversed)).toThrow(RuleError);
    expect(() => setChoice(reversed, "99", { plan: "rest", action: null })).toThrow(/No such/);
    expect(() => setChoice(reversed, OX, { plan: "fly" as Plan, action: null })).toThrow(
      /push, rest or camp/,
    );
    expect(() =>
      setChoice({ ...reversed, supplies: { ...reversed.supplies, oxygen: 0 } }, OX, {
        plan: "rest",
        action: { kind: "giveBottle", to: MEDIC },
      }),
    ).toThrow(/No oxygen/);
    expect(() =>
      setChoice({ ...reversed, supplies: { ...reversed.supplies, rope: 0 } }, ROPE, {
        plan: "rest",
        action: { kind: "fixRope" },
      }),
    ).toThrow(/No rope/);
    expect(canFixRope({ ...reversed, supplies: { ...reversed.supplies, rope: 0 } })).toBe(false);
    expect(() =>
      setChoice({ ...reversed, supplies: { ...reversed.supplies, medkit: 0 } }, MEDIC, {
        plan: "rest",
        action: { kind: "treat", target: OX },
      }),
    ).toThrow(/empty/);

    const withOut = {
      ...reversed,
      climbers: reversed.climbers.map((c) => (c.id === OX ? { ...c, turnedBack: 1 } : c)),
    };
    expect(() => setChoice(withOut, OX, { plan: "rest", action: null })).toThrow(/turned back/);
    expect(() =>
      setChoice(withOut, MEDIC, { plan: "rest", action: { kind: "treat", target: OX } }),
    ).toThrow(/turned back/);

    // Medic treating self with both frostbite & sick, and camp low on mountain clearing sickness.
    let campGame = at(2);
    campGame = {
      ...campGame,
      climbers: campGame.climbers.map((c) =>
        c.id === MEDIC
          ? { ...c, frostbite: true, sick: true, strength: 4 }
          : c.id === OX
            ? { ...c, sick: true, strength: 4 }
            : c,
      ),
    };
    campGame = allChoose(campGame, "camp", {
      [MEDIC]: { plan: "camp", action: { kind: "treat", target: MEDIC } },
      [OX]: { plan: "camp", action: { kind: "giveBottle", to: OX } },
    });
    const afterCamp = resolveDay(campGame, always(0.99));
    expect(afterCamp.reports[0].lines.join(" ")).toMatch(/their own frostbite and sickness/);
    expect(afterCamp.reports[0].lines.join(" ")).toMatch(/handed themselves/);
    expect(afterCamp.climbers.find((c) => c.id === OX)?.sick).toBe(false);
    expect(() => setReady(afterCamp, OX, true)).toThrow(RuleError);
    expect(() => resolveDay(afterCamp, always(0.99))).toThrow(RuleError);

    // Score climb for lost and 4/2/1 summited wins, and no forecast once over.
    expect(scoreClimb({ ...afterCamp, phase: "lost", day: 5, position: 4 })).toEqual({
      stars: 0,
      summited: 0,
      daysLeft: 13,
      points: 20,
    });
    const wonAll = resolveDay(allChoose(at(SUMMIT - 1), "push"), always(0.99));
    expect(scoreClimb(wonAll)).toEqual({
      stars: 3,
      summited: 4,
      daysLeft: 17,
      points: 100 + 200 + 170,
    });
    expect(viewFor(wonAll, GUIDE).forecast).toBeNull();
    expect(viewFor(wonAll, null).forecast).toBeNull();
    const wonTwo = {
      ...wonAll,
      climbers: wonAll.climbers.map((c, i) => ({ ...c, summited: i < 2 })),
    };
    expect(scoreClimb(wonTwo).stars).toBe(2);
    const wonOne = {
      ...wonAll,
      climbers: wonAll.climbers.map((c, i) => ({ ...c, summited: i < 1 })),
    };
    expect(scoreClimb(wonOne).stars).toBe(1);
  });
});
