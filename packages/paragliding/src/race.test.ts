import { describe, expect, it } from "vitest";
import { GlideRace, type RaceHost, type RaceResult } from "./race";
import { CIRCLE, Flight, GLIDE, SPEED, STEP_MS } from "./flight";
import { makeSky } from "./sky";

function setup(opts: Partial<ConstructorParameters<typeof GlideRace>[1]> = {}) {
  let now = 1_000_000;
  let timers: { at: number; fn: () => void; dead: boolean }[] = [];
  const oops: string[] = [];
  let finished: RaceResult[] | null = null;
  let r = 0.25;
  const host: RaceHost = {
    now: () => now,
    later: (ms, fn) => {
      const t = { at: now + ms, fn, dead: false };
      timers.push(t);
      return () => (t.dead = true);
    },
    rng: () => (r = (r * 9301 + 49297) % 233280 / 233280),
    changed: () => {},
    oops: (_id, text) => oops.push(text),
    finished: (res) => (finished = res),
  };
  const race = new GlideRace(host, { code: "ABCD", ...opts });
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      timers = timers.filter((t) => !t.dead);
      const next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      now = next.at;
      next.dead = true;
      next.fn();
    }
    now = end;
  };
  return { race, advance, oops, getFinished: () => finished, nowRef: () => now };
}

describe("GlideRace", () => {
  it("lets only the host start and change the rules", () => {
    const { race, oops } = setup();
    race.join("a", "Asha");
    race.join("b", "Bikash");
    race.start("b");
    race.setOptions("b", { course: "long" });
    expect(oops).toEqual(["Only the host can start.", "Only the host can change the rules."]);
    race.setOptions("a", { course: "short", wind: "calm" });
    expect(race.viewFor("b").options.course).toBe("short");
    race.start("a");
    expect(race.phase).toBe("countdown");
    race.setOptions("a", { course: "long" });
    expect(race.options.course).toBe("short");
  });

  it("flies a race with bots to the end and ranks everyone", () => {
    const { race, advance, getFinished } = setup({ options: { course: "short", bots: 2 } });
    race.join("a", "Asha");
    race.start("a");
    const v = race.viewFor("a");
    expect(v.pilots.filter((p) => p.isBot)).toHaveLength(2);
    expect(v.pilots.find((p) => p.isBot)?.brain).toBeDefined();
    advance(10 * 60_000);
    expect(race.phase).toBe("results");
    const results = getFinished()!;
    expect(results).toHaveLength(3);
    expect(results[0].place).toBe(1);
    expect(results.every((r) => r.score.total >= 0)).toBe(true);
  });

  it("flies a human exactly as their browser did, from their inputs", () => {
    const { race, advance, nowRef } = setup({ options: { course: "short", wind: "calm" } });
    race.join("a", "Asha");
    race.start("a");
    const seed = race.viewFor("a").seed;
    // The browser's own copy, with the same controls at the same steps.
    const plan: [number, 0 | 1 | 2][] = [
      [0, GLIDE],
      [40, SPEED],
      [120, GLIDE],
      [300, CIRCLE],
      [340, GLIDE],
    ];
    const mine = new Flight(makeSky(seed, race.options));
    let control: 0 | 1 | 2 = GLIDE;
    while (!mine.landed) {
      const change = plan.find(([s]) => s === mine.step);
      if (change) control = change[1];
      mine.advance(control);
    }
    const startAt = nowRef() + race.timing.getReady;
    for (const [s, c] of plan) {
      // Send each input as the browser would: at its own step time.
      const at = startAt + s * STEP_MS;
      if (at > nowRef()) advance(at - nowRef());
      race.input("a", s, c);
    }
    advance(10 * 60_000);
    const me = race.viewFor("a").pilots[0];
    expect(me.score?.total).toBe(
      race.results()[0].score.total,
    );
    expect(me.x).toBeCloseTo(mine.x, 0);
    expect(me.landed).toBe(mine.landing!.kind);
  });

  it("refuses inputs from the future and bad values", () => {
    const { race, advance } = setup({ options: { course: "short" } });
    race.join("a", "Asha");
    race.start("a");
    advance(race.timing.getReady + 500);
    race.input("a", 5000, SPEED);
    race.input("a", 3, 7);
    race.input("a", -1, SPEED);
    race.input("a", 2.5, SPEED);
    advance(3000);
    expect(race.viewFor("a").pilots[0].control).toBe(GLIDE);
  });

  it("keeps a dropped pilot flying hands off and gives a friend a bot's place", () => {
    const { race, advance } = setup({ options: { course: "short", bots: 3 } });
    race.join("a", "Asha");
    race.join("b", "Bina");
    race.start("a");
    race.leave("b");
    expect(race.viewFor("a").pilots.find((p) => p.id === "b")?.connected).toBe(false);
    advance(10 * 60_000);
    expect(race.results().some((r) => r.id === "b")).toBe(true);
    // Next race: b is gone; quick-play style start fills to 4.
    race.startWithBots(4);
    expect(race.viewFor("a").pilots.filter((p) => p.isBot)).toHaveLength(3);
    expect(race.viewFor("a").pilots.some((p) => p.id === "b")).toBe(false);
  });

  it("names repeat players apart and passes the host on", () => {
    const { race } = setup();
    race.join("a", "Sita");
    race.join("b", "Sita");
    expect(race.viewFor("a").pilots.map((p) => p.name)).toEqual(["Sita", "Sita 2"]);
    race.leave("a");
    expect(race.viewFor("b").pilots[0].isHost).toBe(true);
  });
});
