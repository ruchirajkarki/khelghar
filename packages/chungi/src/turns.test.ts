import { describe, expect, it } from "vitest";
import { TurnGame, cleanName, type RunResult } from "./index";

const run = (score: number, kicks = score / 10): RunResult => ({
  score,
  kicks,
  perfects: 0,
  tricks: 0,
  calledLanded: 0,
  bestPerfectStreak: 0,
  reason: "dropped",
});

describe("TurnGame", () => {
  it("takes turns in order for the chosen number of rounds", () => {
    const g = new TurnGame(["Asha", "Bikash", "Chandra"], 2);
    const order: string[] = [];
    let n = 0;
    while (!g.finished) {
      order.push(g.currentPlayer.name);
      g.record(run(10 * ++n));
    }
    expect(order).toEqual(["Asha", "Bikash", "Chandra", "Asha", "Bikash", "Chandra"]);
    expect(() => g.record(run(1))).toThrow();
  });

  it("ranks by total, then best run, then most kicks, and shares ties", () => {
    const g = new TurnGame(["A", "B", "C"], 2);
    // Round 1
    g.record(run(100));
    g.record(run(50));
    g.record(run(150));
    expect(g.winners()).toEqual([]);
    // Round 2: A 100+100=200, B 50+150=200 (best 150), C 150+50=200 (best 150, more kicks? equal)
    g.record(run(100));
    g.record(run(150));
    g.record(run(50));
    const s = g.standings();
    expect(s.map((r) => r.name)).toEqual(["B", "C", "A"]);
    expect(s.map((r) => r.rank)).toEqual([1, 1, 3]);
    expect(g.winners().map((w) => w.name)).toEqual(["B", "C"]);
  });

  it("checks player count and cleans names", () => {
    expect(() => new TurnGame(["solo"])).toThrow();
    expect(() => new TurnGame(["1", "2", "3", "4", "5", "6", "7"])).toThrow();
    expect(new TurnGame(["  ", "Bi  kash"]).players.map((p) => p.name)).toEqual(["Player 1", "Bi kash"]);
    expect(cleanName("x".repeat(40), "y")).toHaveLength(16);
  });

  it("reports the leader's total to beat", () => {
    const g = new TurnGame(["A", "B"]);
    expect(g.leaderTotal()).toBe(0);
    g.record(run(120));
    expect(g.leaderTotal()).toBe(120);
  });
});
