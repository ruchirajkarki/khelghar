import { describe, expect, it, vi } from "vitest";
import { type Bot, knows, named, playNight, playWinter } from "./bots";
import { because, ENDINGS, type EndingId, endingOf, epilogue, morning } from "./endings";
import { FILLERS, factOf, JOINS, MISSING, NEEDS, NIGHTS, PARTY, reasons } from "./script";
import {
  act,
  away,
  BREATH,
  heardOn,
  hearing,
  lampLit,
  type Shift,
  speaking,
  speakTime,
  startShift,
  tick,
} from "./shift";
import { FACTS, LINES, type LineId, TOWN } from "./town";
import { copyWorld, type Flag, LAST_NIGHT, newWorld, readWorld, type World } from "./world";

// Whole winters take a while on a busy machine.
vi.setConfig({ testTimeout: 60_000 });

const EVERYONE: LineId[] = [
  "pithead",
  "bunk",
  "depot",
  "farm",
  "surgery",
  "crane",
  "bakery",
  "reed",
];
/** Does the job well, never listens, never meddles. */
const honest: Bot = { hands: 1.2, listen: "never", party: EVERYONE };
/** Has heard what's going on and acts on it, but only on things already heard. */
const wise: Bot = {
  hands: 1.2,
  listen: "careful",
  party: EVERYONE,
  divert: (s, from, ask) => {
    // Joe says so himself: he'd rather tell the foreman.
    if (from === "bunk" && /props/.test(ask)) return "pithead";
    if (from === "farm" && /creek/.test(ask) && knows(s, "brownCreek")) return "pithead";
    // It came out of his own bin, and he has his suitcases down.
    if (from === "school" && /Mr Crane/.test(ask) && knows(s, "letter"))
      if (knows(s, "binPaper") || knows(s, "leaving") || knows(s, "craneKnows")) return "pithead";
    return null;
  },
  join: (s) =>
    knows(s, "passCloses") && s.world.night <= 5 && !s.world.flags.includes("pellWarned")
      ? ["hut", "surgery"]
      : null,
};

const at = (night: number, flags: Flag[] = [], seed = 1): World => ({
  ...newWorld(seed),
  night,
  flags,
});
const run = (s: Shift, seconds: number) => {
  for (let i = 0; i < seconds * 20; i++) tick(s, 0.05);
};
const until = (s: Shift, ok: () => boolean, most = 200) => {
  for (let i = 0; i < most * 20 && !ok(); i++) tick(s, 0.05);
  expect(ok()).toBe(true);
};
const allCalls = [...NIGHTS.flatMap((n) => n.calls), ...FILLERS].filter((c) => c.ask);

describe("the script", () => {
  it("only ever asks for someone the caller then names by their label", () => {
    for (const c of allCalls) if (c.to) expect([c.id, named(c.nudge)]).toEqual([c.id, c.to]);
  });

  it("marks only real facts, and every fact can be overheard", () => {
    const talks = [
      ...allCalls.flatMap((c) => [...c.talk, ...Object.values(c.wrong ?? {}).flat()]),
      ...JOINS.flatMap((j) => j.talk),
    ];
    const found = new Set<string>();
    for (const t of talks)
      for (const row of t.says.trim().split("\n")) {
        expect(row).toMatch(/^[AB]: \S/);
        const f = factOf(row);
        if (row.includes("#")) expect(Object.keys(FACTS)).toContain(f);
        if (f) found.add(f);
        // Short enough to read while lamps are lighting.
        expect(row.length).toBeLessThan(112);
      }
    expect([...found].sort()).toEqual(Object.keys(FACTS).sort());
  });

  it("has unique ids, and nobody rings themselves", () => {
    const ids = allCalls.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of allCalls) expect(c.from).not.toBe(c.to);
    for (const p of LINES) expect(TOWN[p].label.length).toBeLessThanOrEqual(11);
  });

  it("gives everyone something to say on the last night", () => {
    for (const line of LINES)
      if (line !== "valley") expect(PARTY.some((p) => p.who === line)).toBe(true);
    for (const need of Object.keys(NEEDS)) expect(PARTY.some((p) => p.need === need)).toBe(true);
  });
});

describe("the board", () => {
  it("answers, connects, and frees the cord", () => {
    const s = startShift(at(1));
    until(s, () => lampLit(s, "bakery"));
    expect(act(s, { type: "plug", pair: 0, end: 0, line: "bakery" })).toBe(true);
    expect(heardOn(s, 0)?.text).toMatch(/store/);
    expect(act(s, { type: "plug", pair: 0, end: 1, line: "store" })).toBe(true);
    expect(s.pairs[0].phase).toBe("ringing");
    until(s, () => s.pairs[0].phase === "talking");
    expect(heardOn(s, 0)).toBeNull();
    until(s, () => s.pairs[0].phase === "done");
    expect(s.world).toMatchObject({ calls: 1, missed: 0 });
    act(s, { type: "pull", pair: 0, end: 1 });
    expect(s.pairs[0]).toMatchObject({ phase: "free", ends: [null, null] });
  });

  it("brings a wrong number back to you, plainer, and gives up after three", () => {
    const s = startShift(at(1));
    until(s, () => lampLit(s, "bakery"));
    act(s, { type: "plug", pair: 0, end: 0, line: "bakery" });
    for (let n = 1; n <= 3; n++) {
      act(s, { type: "plug", pair: 0, end: 1, line: "church" });
      until(s, () => s.pairs[0].phase === (n < 3 ? "asking" : "done"));
      if (n < 3) expect(heardOn(s, 0)?.text).toMatch(/That wasn't it.*store/);
    }
    expect(s.world.missed).toBe(1);
    expect(s.report.missed).toEqual(["flour"]);
  });

  it("lets a caller who was cut off ring back", () => {
    const s = startShift(at(1));
    until(s, () => lampLit(s, "bakery"));
    act(s, { type: "plug", pair: 0, end: 0, line: "bakery" });
    act(s, { type: "pull", pair: 0, end: 0 });
    expect(s.pairs[0].phase).toBe("free");
    expect(lampLit(s, "bakery")).toBe(false);
    run(s, 3.2);
    expect(lampLit(s, "bakery")).toBe(true);
    // Pulling only the far plug leaves them on your ear.
    act(s, { type: "plug", pair: 1, end: 1, line: "bakery" });
    act(s, { type: "plug", pair: 1, end: 0, line: "store" });
    until(s, () => s.pairs[1].phase === "talking");
    act(s, { type: "pull", pair: 1, end: 0 });
    expect(s.pairs[1]).toMatchObject({ phase: "asking", ends: [null, "bakery"] });
  });

  it("has one hole per phone, but clears finished cords out of the way", () => {
    const s = startShift(at(1));
    until(s, () => lampLit(s, "bakery"));
    act(s, { type: "plug", pair: 0, end: 0, line: "bakery" });
    expect(act(s, { type: "plug", pair: 1, end: 0, line: "bakery" })).toBe(false);
    act(s, { type: "plug", pair: 0, end: 1, line: "store" });
    until(s, () => s.pairs[0].phase === "done");
    expect(act(s, { type: "plug", pair: 1, end: 0, line: "bakery" })).toBe(true);
    expect(s.pairs[0].phase).toBe("free");
  });

  it("answers by itself when your plug is already in", () => {
    const s = startShift(at(1));
    act(s, { type: "plug", pair: 2, end: 1, line: "bakery" });
    expect(s.pairs[2].phase).toBe("lone");
    until(s, () => s.pairs[2].phase === "asking");
  });

  it("does not let a word for you be plugged into anyone", () => {
    const s = startShift(at(2));
    until(s, () => lampLit(s, "valley"));
    act(s, { type: "plug", pair: 0, end: 0, line: "valley" });
    expect(act(s, { type: "plug", pair: 0, end: 1, line: "store" })).toBe(false);
    until(s, () => s.pairs[0].phase === "talking");
    expect(act(s, { type: "plug", pair: 0, end: 1, line: "store" })).toBe(false);
    expect(hearing(s.pairs[0])).toBe(true);
    until(s, () => s.pairs[0].phase === "done");
    expect(s.world.calls).toBe(0);
  });
});

describe("listening", () => {
  const talking = () => {
    const s = startShift(at(2));
    s.pending = s.pending.filter((c) => c.id === "oil");
    until(s, () => lampLit(s, "store"));
    act(s, { type: "plug", pair: 0, end: 0, line: "store" });
    // Nothing to hear while it rings: the key springs back.
    act(s, { type: "plug", pair: 0, end: 1, line: "farm" });
    expect(act(s, { type: "key", pair: 0 })).toBe(false);
    until(s, () => s.pairs[0].phase === "talking");
    return s;
  };

  it("is silent while somebody talks, and teaches you things", () => {
    const s = talking();
    expect(speaking(s, 0)).toBe(true);
    act(s, { type: "key", pair: 0 });
    expect(heardOn(s, 0)?.who).toBe("farm");
    until(s, () => s.pairs[0].phase === "done");
    expect(s.world).toMatchObject({ clicks: 0, heard: ["brownCreek"] });
  });

  it("clicks in a silence, and they stop talking", () => {
    const s = talking();
    until(s, () => !speaking(s, 0));
    act(s, { type: "key", pair: 0 });
    expect(s.world.clicks).toBe(1);
    until(s, () => s.pairs[0].phase === "done");
    expect(s.world.heard).toEqual([]);
    expect(s.world.missed).toBe(0);
  });

  it("closes when you pick somebody else up", () => {
    const s = talking();
    act(s, { type: "key", pair: 0 });
    s.rings.reed = {
      call: NIGHTS[0].calls[1],
      waited: 0,
      limit: 30,
      tries: 0,
      late: false,
      delay: 0,
    };
    act(s, { type: "plug", pair: 1, end: 0, line: "reed" });
    expect(s.pairs[0].key).toBe(false);
  });

  it("can hear every secret in town, if you go for that one", () => {
    const heard = new Set<string>();
    for (const line of LINES) {
      const w = playWinter({
        ...honest,
        listen: "careful",
        rapt: true,
        eavesdrop: (a, b) => a === line || b === line,
      });
      for (const f of w.heard) heard.add(f);
    }
    expect([...heard].sort()).toEqual(Object.keys(FACTS).sort());
  });

  it("leaves room to be quick: most of a line hides the click", () => {
    expect(speakTime("Goodnight.")).toBeGreaterThan(BREATH);
  });
});

describe("every night ends", () => {
  it("for someone who does nothing at all", () => {
    let w = newWorld(3);
    const lengths: number[] = [];
    while (w.night <= LAST_NIGHT) {
      const s = playNight(w, { hands: 1e9 });
      lengths.push(s.t);
      w = s.world;
    }
    expect(Math.max(...lengths)).toBeLessThan(420);
    expect(endingOf(w)).toBe("nobody");
  });

  it("for a child mashing the board, whatever they do", () => {
    let n = 12345;
    const random = (max: number) => {
      n = (n * 1103515245 + 12345) % 2 ** 31;
      return Math.floor((n / 2 ** 31) * max);
    };
    for (let game = 0; game < 24; game++) {
      let w = newWorld(game);
      while (w.night <= LAST_NIGHT) {
        const s = startShift(w, game % 2 ? "relaxed" : "normal");
        const calm = 1 + random(12);
        while (s.phase !== "over") {
          tick(s, 0.25);
          if (random(calm) === 0) {
            const pair = random(5);
            const end = random(2) as 0 | 1;
            const what = random(8);
            if (what < 4) act(s, { type: "plug", pair, end, line: LINES[random(LINES.length)] });
            else if (what < 6) act(s, { type: "pull", pair, end });
            else act(s, { type: "key", pair });
          }
          // One hole, one plug; and finished or free cords hold no caller.
          const used = s.pairs.flatMap((p) => p.ends).filter(Boolean);
          const broken =
            new Set(used).size !== used.length ||
            s.pairs.some((p) => p.phase === "free" && p.ends.some(Boolean)) ||
            s.pairs.some((p) => p.phase === "asking" && !p.ring);
          if (broken) throw new Error(`the board is in a knot on night ${w.night}`);
          if (s.t > 2400) throw new Error(`stuck on night ${w.night}`);
        }
        w = s.world;
      }
      expect(ENDINGS[endingOf(w)]).toBeTruthy();
      expect(readWorld(JSON.parse(JSON.stringify(w)))).toEqual(w);
    }
  });

  it("and takes a few minutes, not an evening", () => {
    let w = newWorld(1);
    let total = 0;
    while (w.night <= LAST_NIGHT) {
      const s = playNight(w, wise);
      expect(s.t).toBeGreaterThan(75);
      expect(s.t).toBeLessThan(330);
      total += s.t;
      w = s.world;
    }
    expect(total).toBeGreaterThan(15 * 60);
  });
});

describe("keeping up", () => {
  it("a newcomer who reads what they're told and is slow with their hands loses almost nobody", () => {
    for (let seed = 0; seed < 6; seed++) {
      const w = playWinter({ ...honest, hands: 2 }, seed);
      expect(w.calls).toBeGreaterThan(40);
      expect(w.missed).toBeLessThanOrEqual(2);
    }
  });

  it("someone who listens in on every call still can", () => {
    for (const seed of [0, 1, 2]) {
      const w = playWinter({ ...honest, listen: "careful" }, seed);
      expect(w.missed).toBeLessThanOrEqual(2);
      expect(w.clicks).toBe(0);
      expect(w.heard.length).toBeGreaterThan(6);
    }
  });

  it("the relaxed pace forgives four seconds a move", () => {
    const w = playWinter({ ...honest, hands: 4 }, 2, "relaxed");
    expect(w.missed).toBe(0);
    expect(endingOf(w)).toBe("long");
  });
});

describe("endings", () => {
  const winters: Record<EndingId, () => World> = {
    nobody: () => playWinter({ hands: 1e9 }),
    click: () => playWinter({ ...honest, listen: "clumsy" }),
    days: () => playWinter({ ...honest, party: ["pithead", "store"] }),
    long: () => playWinter(honest),
    // Two reasons, but the letter goes back to the man it accuses.
    dry: () =>
      playWinter({
        ...wise,
        divert: (s, from, ask) =>
          from === "school" ? null : (wise.divert?.(s, from, ask) ?? null),
      }),
    lit: () => playWinter(wise),
  };
  for (const id of Object.keys(ENDINGS) as EndingId[])
    it(`reaches “${ENDINGS[id].title}”, and says why`, () => {
      const w = winters[id]();
      expect(endingOf(w)).toBe(id);
      expect(because(w).length).toBeGreaterThan(0);
      expect(epilogue(w)).toHaveLength(6);
    });

  it("reaches the best one with any seed, using only things overheard first", () => {
    for (let seed = 0; seed < 8; seed++) expect(endingOf(playWinter(wise, seed))).toBe("lit");
    // The same hands without the listening don't get there.
    expect(endingOf(playWinter({ ...wise, listen: "never" }))).not.toBe("lit");
  });

  it("can still be put right late, from Friday", () => {
    let w = playWinterTo(5, honest);
    expect(reasons(w)).toBe(0);
    w = playNight(w, {
      ...wise,
      join: (s) => (knows(s, "wavering") ? ["farm", "pithead"] : null),
    }).world;
    w = playNight(w, wise).world;
    expect(reasons(w)).toBeGreaterThanOrEqual(2);
  });
});

function playWinterTo(night: number, bot: Bot): World {
  let w = newWorld(1);
  while (w.night < night) w = playNight(w, bot).world;
  return w;
}

describe("what connecting people does", () => {
  const during = (night: number, flags: Flag[], from: LineId, to: LineId) => {
    const s = playNight(at(night, flags), {
      ...honest,
      divert: (_, who) => (who === from ? to : null),
    });
    return s.world.flags;
  };

  it("the truck", () => {
    expect(during(6, [], "crane", "church")).toContain("truckGone");
    expect(during(6, ["courting"], "crane", "church")).not.toContain("truckGone");
  });
  it("Mr Crane stays if his wife knows the names", () => {
    const quick: Bot = { ...honest, ignore: (_, from) => from === "office" };
    expect(playNight(at(6, ["names"]), quick).world.flags).toContain("craneStays");
    expect(playNight(at(6), quick).world.flags).not.toContain("craneStays");
  });
  it("the doctor stays if she knows about the pass", () => {
    expect(playNight(at(6), honest).world.flags).toContain("pellAway");
    expect(playNight(at(6, ["pellWarned"]), honest).world.flags).not.toContain("pellAway");
    expect(during(4, [], "hut", "surgery")).toContain("pellWarned");
  });
  it("Joe can only read the letter if he had a lesson", () => {
    expect(playNight(at(4, ["lesson2"]), honest).world.flags).toContain("letterRead");
    expect(playNight(at(4), honest).world.flags).toContain("letterBurnt");
  });
  it("the letter can go to the foreman, the law or the man it accuses", () => {
    expect(during(5, ["letterRead"], "school", "pithead")).toContain("reasonLetter");
    expect(during(5, ["letterRead"], "school", "constable")).toContain("letterInBook");
    expect(during(5, ["letterRead"], "school", "office")).toContain("letterLost");
  });
  it("two people who won't ring each other can be joined, once a night", () => {
    let joins = 0;
    const s = playNight(at(3), {
      ...honest,
      join: (x) => {
        if (x.phase !== "quiet" || joins > 1) return null;
        joins++;
        return ["school", "bakery"];
      },
    });
    expect(s.world.flags).toContain("sistersMet");
    expect(s.world.flags).not.toContain("sisters");
    expect(playNight(s.world, honest).world.flags).toContain("sisters");
  });

  it("a joined pair cut off halfway can be joined again", () => {
    const s = startShift(at(3));
    s.pending = [];
    const join = () => {
      act(s, { type: "plug", pair: 0, end: 0, line: "bakery" });
      act(s, { type: "plug", pair: 0, end: 1, line: "school" });
      until(s, () => s.pairs[0].phase === "talking");
    };
    join();
    act(s, { type: "pull", pair: 0, end: 0 });
    expect(s.world.flags).toEqual([]);
    act(s, { type: "pull", pair: 0, end: 1 });
    join();
    until(s, () => s.pairs[0].phase === "done");
    expect(s.world.flags).toEqual(["sistersMet"]);
    // Twice in one night is once too many.
    join();
    expect(s.pairs[0].lines[0].text).toBe("You again.");
  });
});

describe("the last call", () => {
  it("can be made whoever is left in town", () => {
    const away2: Flag[][] = [[], ["pellAway"], ["truckGone"], ["pellAway", "truckGone"]];
    for (const flags of away2) {
      const s = playNight(at(7, flags), honest);
      expect(s.world.flags).toContain("rescued");
      expect(s.party?.met.length).toBe(5);
    }
  });
  it("needs every key open", () => {
    const s = startShift(at(7));
    s.pending = [];
    run(s, 1);
    expect(s.phase).toBe("party");
    act(s, { type: "plug", pair: 0, end: 0, line: "pithead" });
    run(s, 5);
    expect(s.party?.spoke).toEqual([]);
    act(s, { type: "key", pair: 0 });
    run(s, 0.2);
    expect(s.party?.spoke).toEqual(["pithead"]);
    expect(s.party?.begun).toBe(true);
  });
  it("tells you who is missing, by a name on the board", () => {
    for (const text of Object.values(MISSING)) expect(named(text)).toBeTruthy();
  });
  it("never needs someone who isn't there", () => {
    for (const p of PARTY) expect(p.who).not.toBe("valley");
    expect(away(at(7, ["pellAway"]), "surgery")).toBe(true);
    expect(away(at(7), "crane")).toBe(false);
  });
});

describe("the morning after", () => {
  it("always has something to say, and never too much", () => {
    let w = newWorld(4);
    while (w.night <= LAST_NIGHT) {
      const s = playNight(w, wise);
      const lines = morning(s.world, s.report.before, s.report.missed.length, s.report.clicks);
      expect(lines.length).toBeGreaterThan(0);
      expect(lines.length).toBeLessThanOrEqual(5);
      w = s.world;
    }
  });
});

describe("saves", () => {
  it("reads its own and refuses anything else", () => {
    const w = playNight(newWorld(9), honest).world;
    expect(readWorld(JSON.parse(JSON.stringify(w)))).toEqual(w);
    for (const bad of [
      null,
      7,
      "x",
      {},
      { ...w, night: 0 },
      { ...w, night: 9 },
      { ...w, night: 2.5 },
      { ...w, flags: "lesson1" },
      { ...w, missed: w.calls + 1 },
      { ...w, seed: Number.NaN },
    ])
      expect(readWorld(bad)).toBeNull();
    expect(
      readWorld({ ...w, flags: ["lesson1", "from-the-future"], heard: ["shy", 3] }),
    ).toBeNull();
    expect(readWorld({ ...w, flags: ["lesson1", "from-the-future"] })?.flags).toEqual(["lesson1"]);
  });
  it("starting a night never changes the save it came from", () => {
    const w = at(2, ["lesson1"]);
    const kept = copyWorld(w);
    playNight(w, wise);
    expect(w).toEqual(kept);
  });
});
