import { describe, expect, it } from "vitest";
import { makeTrail, placeAt, SafariTrip, type TripHost } from "./index";

function fakeHost() {
  let now = 1_000_000;
  const timers: { at: number; fn: () => void; dead: boolean }[] = [];
  const oops: string[] = [];
  let finished = 0;
  const host: TripHost = {
    now: () => now,
    later(ms, fn) {
      const t = { at: now + ms, fn, dead: false };
      timers.push(t);
      return () => (t.dead = true);
    },
    changed() {},
    oops: (_id, text) => oops.push(text),
    newSeed: () => "fixed-seed",
    today: () => "2026-12-19",
    finished: () => finished++,
  };
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      const next = timers.filter((t) => !t.dead && t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      next.dead = true;
      now = next.at;
      next.fn();
    }
    now = end;
  };
  return {
    host,
    advance,
    oops,
    get finished() {
      return finished;
    },
    get now() {
      return now;
    },
  };
}

describe("SafariTrip", () => {
  it("runs a ride with a friend and bots and ranks the albums", () => {
    const h = fakeHost();
    const trip = new SafariTrip(h.host, { code: "ABCD", rules: { length: 60, film: 8 } });
    trip.join("a", "Asha");
    trip.join("b", "Bimal");
    trip.handle("b", "start", {});
    expect(h.oops).toContain("Only the host can start.");
    trip.fillWithBots();
    expect(trip.size).toBe(4);
    trip.start("a");
    expect(trip.phase).toBe("countdown");
    const view = trip.viewFor("a");
    expect(view.seed).toBe("fixed-seed");

    // Asha photographs the first rhino at its best moment.
    const trail = makeTrail("fixed-seed", 60_000);
    const rhino = trail.sightings.find((s) => s.species === "rhino")!;
    h.advance(trip.timing.getReady + rhino.peakAt);
    expect(trip.phase).toBe("running");
    const at = placeAt(rhino, rhino.peakAt)!;
    trip.shot("a", { t: rhino.peakAt, x: at.x, y: at.y });
    expect(trip.viewFor("a").yourPhotos[0].species).toBe("rhino");

    // A shot from the future is refused.
    trip.shot("b", { t: rhino.peakAt + 10_000, x: 500, y: 300 });
    expect(trip.viewFor("b").yourPhotos).toHaveLength(0);

    h.advance(70_000);
    expect(trip.phase).toBe("results");
    expect(h.finished).toBe(1);
    const res = trip.viewFor("a");
    expect(res.players[0].place).toBe(1);
    expect(res.players.every((p) => Array.isArray(p.photos))).toBe(true);
    expect(res.players.find((p) => p.isBot)!.shotsTaken).toBeGreaterThan(0);
  });

  it("only the host changes rules, and not during a ride", () => {
    const h = fakeHost();
    const trip = new SafariTrip(h.host, { code: "ABCD" });
    trip.join("a", "A");
    trip.join("b", "B");
    trip.setRules("b", { length: 120 });
    expect(trip.rules.length).toBe(90);
    trip.setRules("a", { length: 120, trail: "daily" });
    expect(trip.rules).toMatchObject({ length: 120, trail: "daily" });
    trip.start("a");
    expect(trip.viewFor("a").seed).toBe("daily:2026-12-19");
    trip.setRules("a", { length: 60 });
    expect(trip.rules.length).toBe(120);
  });

  it("hands the host on when the host leaves", () => {
    const h = fakeHost();
    const trip = new SafariTrip(h.host, { code: "ABCD" });
    trip.join("a", "A");
    trip.join("b", "B");
    trip.leave("a");
    expect(trip.viewFor("b").players.find((p) => p.isYou)!.isHost).toBe(true);
  });
});
